import { unzipSync } from "fflate";
import { SaveParseError, type SaveFormatKind, type SaveHeaderInfo } from "./types";

export const MAX_SAVE_FILE_BYTES = 200 * 1024 * 1024; // 200 MiB raw .v3 cap
export const MAX_GAMESTATE_BYTES = 320 * 1024 * 1024; // 320 MiB decompressed gamestate cap
export const MAX_META_BYTES = 8 * 1024 * 1024; // 8 MiB meta cap

const SAV_HEADER_RE = /^SAV(01|02)([0-9a-fA-F]{2})([0-9a-fA-F]{8})([0-9a-fA-F]{8})$/;

function isZipSignature(bytes: Uint8Array, offset: number): boolean {
  return (
    offset + 4 <= bytes.length &&
    bytes[offset] === 0x50 &&
    bytes[offset + 1] === 0x4b &&
    bytes[offset + 2] === 0x03 &&
    bytes[offset + 3] === 0x04
  );
}

function isLikelyPlainClausewitzText(bytes: Uint8Array, startOffset: number): boolean {
  let offset = startOffset;
  // Skip UTF-8 BOM if present
  if (
    offset + 3 <= bytes.length &&
    bytes[offset] === 0xef &&
    bytes[offset + 1] === 0xbb &&
    bytes[offset + 2] === 0xbf
  ) {
    offset += 3;
  }
  const sampleEnd = Math.min(bytes.length, offset + 256);
  if (sampleEnd <= offset) return false;
  let nonText = 0;
  for (let i = offset; i < sampleEnd; i += 1) {
    const b = bytes[i];
    if (b === 0) return false;
    if (b < 9 || (b > 13 && b < 32)) nonText += 1;
  }
  if (nonText > 4) return false;
  const head = new TextDecoder("utf-8", { fatal: false }).decode(
    bytes.subarray(offset, sampleEnd),
  );
  return /(?:meta_data|version|game_date|country_manager|states)\s*=/.test(head);
}

function mapTypeCodeToFormat(codeHex: string): SaveFormatKind {
  switch (codeHex.toLowerCase()) {
    case "00":
      return "text";
    case "01":
      return "binary";
    case "02":
      return "zip_text_split";
    case "03":
      return "zip_binary_split";
    case "04":
      return "zip_text_all";
    case "05":
      return "zip_binary_all";
    default:
      return "unknown";
  }
}

/**
 * Probes the .v3 file header without decompressing the payload.
 * Supports SAV01xx / SAV02xx headers, raw ZIP archives, and bare Clausewitz UTF-8 text saves.
 */
export function probeSaveHeader(input: Uint8Array | ArrayBuffer): SaveHeaderInfo {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length === 0) {
    return {
      format: "unknown",
      savVersion: null,
      typeCode: null,
      metaLength: 0,
      headerByteLength: 0,
      zipOffset: null,
      isBinary: false,
      isCompressed: false,
    };
  }

  // 1. Standard Paradox SAV01/SAV02 23-byte header + LF (or CRLF)
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x53 && // S
    bytes[1] === 0x41 && // A
    bytes[2] === 0x56 // V
  ) {
    let lineEnd = -1;
    const scanMax = Math.min(bytes.length, 64);
    for (let i = 20; i < scanMax; i += 1) {
      if (bytes[i] === 0x0a) {
        lineEnd = i;
        break;
      }
    }
    if (lineEnd >= 23) {
      const trimEnd = lineEnd > 0 && bytes[lineEnd - 1] === 0x0d ? lineEnd - 1 : lineEnd;
      let ascii = "";
      for (let i = 0; i < trimEnd; i += 1) ascii += String.fromCharCode(bytes[i]);
      const match = SAV_HEADER_RE.exec(ascii);
      if (match) {
        const savVersion = match[1];
        const typeCode = match[2].toLowerCase();
        const metaLength = Number.parseInt(match[4], 16) || 0;
        const headerByteLength = lineEnd + 1;
        const format = mapTypeCodeToFormat(typeCode);
        const isBinary =
          format === "binary" || format === "zip_binary_split" || format === "zip_binary_all";
        const isCompressed =
          format === "zip_text_split" ||
          format === "zip_text_all" ||
          format === "zip_binary_split" ||
          format === "zip_binary_all";
        let zipOffset: number | null = null;
        if (format === "zip_text_all" || format === "zip_binary_all") {
          zipOffset = headerByteLength;
        } else if (format === "zip_text_split" || format === "zip_binary_split") {
          const candidate = headerByteLength + metaLength;
          zipOffset = isZipSignature(bytes, candidate) ? candidate : null;
        }
        return {
          format,
          savVersion,
          typeCode,
          metaLength,
          headerByteLength,
          zipOffset,
          isBinary,
          isCompressed,
        };
      }
    }
  }

  // 2. Raw ZIP container without SAV header (some community tools / manual re-zips)
  if (isZipSignature(bytes, 0)) {
    return {
      format: "zip_text_all",
      savVersion: null,
      typeCode: null,
      metaLength: 0,
      headerByteLength: 0,
      zipOffset: 0,
      isBinary: false,
      isCompressed: true,
    };
  }

  // 3. Bare UTF-8 Clausewitz text save
  if (isLikelyPlainClausewitzText(bytes, 0)) {
    return {
      format: "text",
      savVersion: null,
      typeCode: null,
      metaLength: 0,
      headerByteLength: 0,
      zipOffset: null,
      isBinary: false,
      isCompressed: false,
    };
  }

  return {
    format: "unknown",
    savVersion: null,
    typeCode: null,
    metaLength: 0,
    headerByteLength: 0,
    zipOffset: null,
    isBinary: false,
    isCompressed: false,
  };
}

export interface ExtractedSavePayload {
  header: SaveHeaderInfo;
  metaBytes: Uint8Array | null;
  gamestateBytes: Uint8Array;
  effectiveFormat: SaveFormatKind;
}

/**
 * Extracts meta and gamestate buffers from a .v3 file using fflate (strictly local, zero upload).
 */
export function extractSavePayload(input: Uint8Array | ArrayBuffer): ExtractedSavePayload {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength > MAX_SAVE_FILE_BYTES) {
    throw new SaveParseError({
      code: "FILE_TOO_LARGE",
      message: `Save file exceeds the ${Math.round(MAX_SAVE_FILE_BYTES / (1024 * 1024))} MiB local browser limit.`,
    });
  }

  const header = probeSaveHeader(bytes);
  if (header.format === "unknown") {
    throw new SaveParseError({
      code: "INVALID_HEADER",
      message: "Unrecognized .v3 save header. Please select a valid Victoria 3 save file.",
      format: "unknown",
    });
  }

  // Uncompressed text or binary
  if (!header.isCompressed) {
    const payload = bytes.subarray(header.headerByteLength);
    if (payload.byteLength === 0) {
      throw new SaveParseError({
        code: "CORRUPT_ARCHIVE",
        message: "Save file payload is empty.",
        format: header.format,
      });
    }
    return {
      header,
      metaBytes: null,
      gamestateBytes: payload,
      effectiveFormat: header.format,
    };
  }

  // Compressed ZIP variants
  const zipOffset = header.zipOffset;
  if (zipOffset === null || zipOffset < 0 || zipOffset >= bytes.byteLength) {
    throw new SaveParseError({
      code: "CORRUPT_ARCHIVE",
      message: "Compressed save archive ZIP header could not be located.",
      format: header.format,
    });
  }

  let splitMetaBytes: Uint8Array | null = null;
  if (header.format === "zip_text_split" || header.format === "zip_binary_split") {
    if (header.metaLength > MAX_META_BYTES) {
      throw new SaveParseError({
        code: "CORRUPT_ARCHIVE",
        message: "Save metadata section exceeds safety limit.",
        format: header.format,
      });
    }
    splitMetaBytes = bytes.subarray(header.headerByteLength, zipOffset);
  }

  const zipSlice = bytes.subarray(zipOffset);
  let unpacked: Record<string, Uint8Array>;
  try {
    unpacked = unzipSync(zipSlice, {
      filter(file) {
        if (file.name !== "meta" && file.name !== "gamestate") return false;
        if (file.name === "meta" && file.originalSize > MAX_META_BYTES) {
          throw new Error("Save meta entry exceeds 8 MiB limit");
        }
        if (file.name === "gamestate" && file.originalSize > MAX_GAMESTATE_BYTES) {
          throw new Error("Save gamestate entry exceeds 320 MiB limit");
        }
        return true;
      },
    });
  } catch (err) {
    throw new SaveParseError({
      code: "CORRUPT_ARCHIVE",
      message: err instanceof Error ? err.message : "Failed to decompress ZIP save archive.",
      format: header.format,
    });
  }

  const gamestateBytes = unpacked.gamestate;
  if (!gamestateBytes || gamestateBytes.byteLength === 0) {
    throw new SaveParseError({
      code: "CORRUPT_ARCHIVE",
      message: "Save ZIP archive is missing the gamestate entry.",
      format: header.format,
    });
  }
  const metaBytes = splitMetaBytes ?? unpacked.meta ?? null;

  // Verify whether a raw-ZIP archive (no SAV header) actually contains binary tokens vs text
  let effectiveFormat = header.format;
  if (!header.savVersion && effectiveFormat === "zip_text_all") {
    const sample = metaBytes ?? gamestateBytes;
    if (!isLikelyPlainClausewitzText(sample, 0)) {
      effectiveFormat = "zip_binary_all";
    }
  }

  return {
    header: {
      ...header,
      format: effectiveFormat,
      isBinary:
        effectiveFormat === "binary" ||
        effectiveFormat === "zip_binary_split" ||
        effectiveFormat === "zip_binary_all",
    },
    metaBytes,
    gamestateBytes,
    effectiveFormat,
  };
}
