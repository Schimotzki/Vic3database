import { extractSavePayload } from "./archive";
import { auditSnapshotUnknownEntities } from "./audit";
import { parseBinary115Save, probeBinaryGameVersion } from "./binary-115-parser";
import { parseTextSaveStream } from "./text-stream-parser";
import {
  SaveParseError,
  type SaveBinaryDecoderPlugin,
  type SaveParseProgress,
  type SaveSnapshot,
} from "./types";

export { auditSnapshotUnknownEntities };

const registeredBinaryPlugins: SaveBinaryDecoderPlugin[] = [];

/**
 * Registers an external binary decoder plugin (e.g., Phase 2 Rust + jomini WASM).
 */
export function registerBinaryDecoderPlugin(plugin: SaveBinaryDecoderPlugin): void {
  const idx = registeredBinaryPlugins.findIndex((p) => p.name === plugin.name);
  if (idx >= 0) registeredBinaryPlugins[idx] = plugin;
  else registeredBinaryPlugins.push(plugin);
}

export function clearBinaryDecoderPlugins(): void {
  registeredBinaryPlugins.length = 0;
}

export function listBinaryDecoderPlugins(): readonly SaveBinaryDecoderPlugin[] {
  return registeredBinaryPlugins;
}

export async function parseSaveBytes(input: {
  bytes: Uint8Array | ArrayBuffer;
  fileName: string;
  onProgress?: (progress: SaveParseProgress) => void;
}): Promise<SaveSnapshot> {
  const rawBytes = input.bytes instanceof Uint8Array ? input.bytes : new Uint8Array(input.bytes);
  input.onProgress?.({ stage: "extracting", percent: 10 });

  const extracted = extractSavePayload(rawBytes);
  input.onProgress?.({ stage: "parsing", percent: 18, detail: extracted.effectiveFormat });

  if (!extracted.header.isBinary) {
    return parseTextSaveStream({
      metaBytes: extracted.metaBytes,
      gamestateBytes: extracted.gamestateBytes,
      fileName: input.fileName,
      fileSizeBytes: rawBytes.byteLength,
      format: extracted.effectiveFormat,
      onProgress: input.onProgress,
    });
  }

  // Binary save branch: 1) Check Phase 2 WASM decoder plugins first
  const probedMeta = probeBinaryGameVersion(extracted.metaBytes, extracted.gamestateBytes);
  const detectedVersion = probedMeta?.gameVersion ?? "";
  for (const plugin of registeredBinaryPlugins) {
    if (detectedVersion && plugin.supportsVersion(detectedVersion)) {
      const snap = await plugin.decode({
        metaBytes: extracted.metaBytes,
        gamestateBytes: extracted.gamestateBytes,
        header: extracted.header,
        fileName: input.fileName,
        fileSizeBytes: rawBytes.byteLength,
      });
      return snap;
    }
  }

  // 2) Built-in verified 1.15.3 binary decoder (supports both SAV0105 zip_binary_all & SAV0103 zip_binary_split)
  try {
    return parseBinary115Save({
      metaBytes: extracted.metaBytes,
      gamestateBytes: extracted.gamestateBytes,
      fileName: input.fileName,
      fileSizeBytes: rawBytes.byteLength,
      format: extracted.effectiveFormat,
      onProgress: input.onProgress,
    });
  } catch (err) {
    if (err instanceof SaveParseError) throw err;
    throw new SaveParseError({
      code: "BINARY_UNSUPPORTED",
      message:
        err instanceof Error
          ? err.message
          : "This binary .v3 save could not be decoded. Please convert it to text format.",
      format: extracted.effectiveFormat,
      gameVersion: detectedVersion || null,
    });
  }
}
