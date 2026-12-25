import type { SaveWorkerRequest, SaveWorkerResponse } from "./save-parser.worker";
import {
  SaveParseError,
  type SaveParseProgress,
  type SaveSnapshot,
} from "./types";

let reqSeq = 0;

export interface ParseSaveInWorkerOptions {
  signal?: AbortSignal;
  onProgress?: (progress: SaveParseProgress) => void;
}

/**
 * Parses a local .v3 File inside a dedicated lazy-loaded Web Worker.
 * Uses Transferable ArrayBuffer (zero-copy) and never issues any network request.
 */
export async function parseSaveFileInWorker(
  file: File,
  options: ParseSaveInWorkerOptions = {},
): Promise<SaveSnapshot> {
  const { signal, onProgress } = options;

  if (signal?.aborted) {
    throw new SaveParseError({ code: "CANCELLED", message: "Save import cancelled." });
  }

  onProgress?.({ stage: "reading", percent: 4 });
  const buffer = await file.arrayBuffer();

  if (signal?.aborted) {
    throw new SaveParseError({ code: "CANCELLED", message: "Save import cancelled." });
  }

  // Fallback for non-Worker environments (e.g. JSDOM tests)
  if (typeof Worker === "undefined") {
    const { parseSaveBytes } = await import("./parser-core");
    return parseSaveBytes({
      bytes: new Uint8Array(buffer),
      fileName: file.name,
      onProgress,
    });
  }

  const requestId = `save_req_${++reqSeq}_${Date.now().toString(36)}`;

  return new Promise<SaveSnapshot>((resolve, reject) => {
    const worker = new Worker(new URL("./save-parser.worker.ts", import.meta.url), {
      type: "module",
    });

    let settled = false;
    const cleanup = () => {
      if (signal) signal.removeEventListener("abort", onAbort);
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      worker.terminate();
    };

    const fail = (err: SaveParseError) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const onAbort = () => {
      fail(new SaveParseError({ code: "CANCELLED", message: "Save import cancelled." }));
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }

    worker.onmessage = (event: MessageEvent<SaveWorkerResponse>) => {
      const data = event.data;
      if (!data || data.requestId !== requestId) return;
      if (data.type === "progress") {
        onProgress?.(data.progress);
      } else if (data.type === "result") {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(data.snapshot);
      } else if (data.type === "error") {
        fail(new SaveParseError(data.error));
      }
    };

    worker.onerror = (ev) => {
      fail(
        new SaveParseError({
          code: "PARSE_FAILED",
          message: ev.message || "Save parser worker crashed unexpectedly.",
        }),
      );
    };

    worker.onmessageerror = () => {
      fail(
        new SaveParseError({
          code: "PARSE_FAILED",
          message: "Failed to deserialize save snapshot from worker.",
        }),
      );
    };

    const req: SaveWorkerRequest = {
      type: "parse",
      requestId,
      fileName: file.name,
      buffer,
    };
    worker.postMessage(req, [buffer]);
  });
}
