import { parseSaveBytes } from "./parser-core";
import {
  SaveParseError,
  type SaveParseErrorPayload,
  type SaveParseProgress,
  type SaveSnapshot,
} from "./types";

export interface SaveWorkerRequest {
  type: "parse";
  requestId: string;
  fileName: string;
  buffer: ArrayBuffer;
}

export type SaveWorkerResponse =
  | { type: "progress"; requestId: string; progress: SaveParseProgress }
  | { type: "result"; requestId: string; snapshot: SaveSnapshot }
  | { type: "error"; requestId: string; error: SaveParseErrorPayload };

const ctx = self as unknown as {
  onmessage: ((event: MessageEvent<SaveWorkerRequest>) => void) | null;
  postMessage: (message: SaveWorkerResponse) => void;
};

ctx.onmessage = async (event: MessageEvent<SaveWorkerRequest>) => {
  const msg = event.data;
  if (!msg || msg.type !== "parse") return;
  const { requestId, fileName, buffer } = msg;

  try {
    const snapshot = await parseSaveBytes({
      bytes: new Uint8Array(buffer),
      fileName,
      onProgress(progress) {
        ctx.postMessage({ type: "progress", requestId, progress });
      },
    });
    ctx.postMessage({ type: "result", requestId, snapshot });
  } catch (err) {
    const payload: SaveParseErrorPayload =
      err instanceof SaveParseError
        ? err.toPayload()
        : {
            code: "PARSE_FAILED",
            message: err instanceof Error ? err.message : "Failed to parse save file.",
          };
    ctx.postMessage({ type: "error", requestId, error: payload });
  }
};
