import { detectSaveModHint } from "./mod-detect";
import {
  createEmptyUnknownEntities,
  SaveParseError,
  type SaveBuildingSnapshot,
  type SaveCompanySnapshot,
  type SaveCountrySnapshot,
  type SaveFormatKind,
  type SaveMarketGoodSnapshot,
  type SaveMarketSnapshot,
  type SaveMilitarySummary,
  type SaveParseProgress,
  type SavePlayerCandidate,
  type SaveSnapshot,
  type SaveStateSnapshot,
  type SaveWarningItem,
} from "./types";

const utf8Decoder = new TextDecoder("utf-8", { fatal: false });

const WANTED_TOP_BLOCKS = new Set([
  "meta_data",
  "country_manager",
  "states",
  "building_manager",
  "market_manager",
  "technology",
  "laws",
  "companies",
  "military_formation_manager",
  "player_manager",
  "played_past_countries",
]);

const WANTED_TOP_SCALARS = new Set(["version", "date", "game_date"]);

// ---------- Fast byte-level top-level scanner (zero full-file string decode) ----------

function isAsciiSpace(b: number): boolean {
  return b === 0x20 || b === 0x09 || b === 0x0a || b === 0x0d;
}

function skipWsAndCommentsBytes(bytes: Uint8Array, pos: number): number {
  const len = bytes.length;
  while (pos < len) {
    const b = bytes[pos];
    if (isAsciiSpace(b)) {
      pos += 1;
      continue;
    }
    if (b === 0x23) {
      // '#' comment until newline
      pos += 1;
      while (pos < len && bytes[pos] !== 0x0a) pos += 1;
      continue;
    }
    break;
  }
  return pos;
}

function skipQuotedBytes(bytes: Uint8Array, pos: number): number {
  const len = bytes.length;
  pos += 1; // skip opening '"'
  while (pos < len) {
    const b = bytes[pos];
    if (b === 0x5c) {
      pos += 2;
      continue;
    }
    if (b === 0x22) return pos + 1;
    pos += 1;
  }
  return len;
}

function skipBareBytes(bytes: Uint8Array, pos: number): number {
  const len = bytes.length;
  while (pos < len) {
    const b = bytes[pos];
    if (isAsciiSpace(b) || b === 0x3d || b === 0x7b || b === 0x7d || b === 0x23 || b === 0x22) {
      break;
    }
    pos += 1;
  }
  return pos;
}

/**
 * Skips a `{ ... }` block directly over raw UTF-8 bytes without allocating strings or AST nodes.
 * `pos` must point at the opening `{` (0x7b). Returns index immediately after closing `}`.
 */
function skipBracedBlockBytes(bytes: Uint8Array, pos: number): number {
  const len = bytes.length;
  let depth = 0;
  while (pos < len) {
    const b = bytes[pos];
    if (b === 0x7b) {
      depth += 1;
      pos += 1;
    } else if (b === 0x7d) {
      depth -= 1;
      pos += 1;
      if (depth === 0) return pos;
    } else if (b === 0x22) {
      pos = skipQuotedBytes(bytes, pos);
    } else if (b === 0x23) {
      pos += 1;
      while (pos < len && bytes[pos] !== 0x0a) pos += 1;
    } else {
      pos += 1;
    }
  }
  throw new SaveParseError({
    code: "PARSE_FAILED",
    message: "Unclosed brace block while streaming Clausewitz text save.",
  });
}

function readTokenAsciiBytes(bytes: Uint8Array, start: number): { text: string; next: number } {
  if (bytes[start] === 0x22) {
    const end = skipQuotedBytes(bytes, start);
    const inner = utf8Decoder.decode(bytes.subarray(start + 1, Math.max(start + 1, end - 1)));
    return { text: inner, next: end };
  }
  const end = skipBareBytes(bytes, start);
  let hasNonAscii = false;
  for (let i = start; i < end; i += 1) {
    if (bytes[i] >= 0x80) {
      hasNonAscii = true;
      break;
    }
  }
  if (hasNonAscii) {
    return { text: utf8Decoder.decode(bytes.subarray(start, end)), next: end };
  }
  let text = "";
  for (let i = start; i < end; i += 1) text += String.fromCharCode(bytes[i]);
  return { text, next: end };
}

interface TopLevelScanResult {
  blocks: Map<string, Uint8Array>;
  scalars: Map<string, string>;
  skippedColdBlocks: string[];
}

function scanTopLevelBlocks(
  bytes: Uint8Array,
  onProgress?: (p: SaveParseProgress) => void,
): TopLevelScanResult {
  const blocks = new Map<string, Uint8Array>();
  const scalars = new Map<string, string>();
  const skippedSet = new Set<string>();

  let pos = 0;
  // Skip UTF-8 BOM
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    pos = 3;
  }

  const len = bytes.length;
  let lastReportedPct = -1;

  while (pos < len) {
    pos = skipWsAndCommentsBytes(bytes, pos);
    if (pos >= len) break;

    if (bytes[pos] === 0x7d) {
      pos += 1;
      continue;
    }

    const keyTok = readTokenAsciiBytes(bytes, pos);
    const key = keyTok.text;
    pos = skipWsAndCommentsBytes(bytes, keyTok.next);
    if (pos >= len) break;

    if (bytes[pos] !== 0x3d) {
      // Bare stray token at root; advance safely
      if (bytes[pos] === 0x7b) {
        pos = skipBracedBlockBytes(bytes, pos);
      }
      continue;
    }
    pos = skipWsAndCommentsBytes(bytes, pos + 1); // after '='
    if (pos >= len) break;

    // Handle typed blocks like `rgb { ... }` or `hsv { ... }`
    let valueStart = pos;
    if (bytes[pos] !== 0x7b && bytes[pos] !== 0x22) {
      const lookEnd = skipBareBytes(bytes, pos);
      const afterLook = skipWsAndCommentsBytes(bytes, lookEnd);
      if (afterLook < len && bytes[afterLook] === 0x7b) {
        pos = afterLook;
        valueStart = afterLook;
      }
    }

    if (bytes[pos] === 0x7b) {
      const blockEnd = skipBracedBlockBytes(bytes, pos);
      if (WANTED_TOP_BLOCKS.has(key) && !blocks.has(key)) {
        blocks.set(key, bytes.subarray(valueStart, blockEnd));
      } else if (!WANTED_TOP_BLOCKS.has(key) && key) {
        skippedSet.add(key);
      }
      pos = blockEnd;
    } else {
      const valTok = readTokenAsciiBytes(bytes, pos);
      if (WANTED_TOP_SCALARS.has(key) && !scalars.has(key)) {
        scalars.set(key, valTok.text);
      }
      pos = valTok.next;
    }

    if (onProgress && len > 0) {
      const pct = Math.min(85, Math.floor((pos / len) * 65) + 20);
      if (pct >= lastReportedPct + 8) {
        lastReportedPct = pct;
        onProgress({ stage: "parsing", percent: pct, detail: key });
      }
    }
  }

  return {
    blocks,
    scalars,
    skippedColdBlocks: Array.from(skippedSet),
  };
}

// ---------- Lightweight Clausewitz text parser for selected hot blocks ----------

type PdxScalar = string | number | boolean;
interface PdxEntry {
  key: string | null;
  value: PdxValue;
}
type PdxValue = PdxScalar | PdxEntry[];

interface StringCursor {
  text: string;
  pos: number;
  len: number;
}

function skipWsStr(c: StringCursor): void {
  const { text, len } = c;
  while (c.pos < len) {
    const ch = text.charCodeAt(c.pos);
    if (ch === 32 || ch === 9 || ch === 10 || ch === 13) {
      c.pos += 1;
      continue;
    }
    if (ch === 35) {
      c.pos += 1;
      while (c.pos < len && text.charCodeAt(c.pos) !== 10) c.pos += 1;
      continue;
    }
    break;
  }
}

function readTokenStr(c: StringCursor): { raw: string; quoted: boolean } | null {
  skipWsStr(c);
  if (c.pos >= c.len) return null;
  const ch = c.text.charCodeAt(c.pos);
  if (ch === 123 || ch === 125 || ch === 61) {
    c.pos += 1;
    return { raw: String.fromCharCode(ch), quoted: false };
  }
  if (ch === 34) {
    c.pos += 1;
    let out = "";
    while (c.pos < c.len) {
      const cur = c.text.charCodeAt(c.pos);
      if (cur === 92 && c.pos + 1 < c.len) {
        out += c.text[c.pos + 1];
        c.pos += 2;
        continue;
      }
      if (cur === 34) {
        c.pos += 1;
        return { raw: out, quoted: true };
      }
      out += c.text[c.pos];
      c.pos += 1;
    }
    return { raw: out, quoted: true };
  }
  const start = c.pos;
  while (c.pos < c.len) {
    const cur = c.text.charCodeAt(c.pos);
    if (
      cur === 32 ||
      cur === 9 ||
      cur === 10 ||
      cur === 13 ||
      cur === 123 ||
      cur === 125 ||
      cur === 61 ||
      cur === 35 ||
      cur === 34
    ) {
      break;
    }
    c.pos += 1;
  }
  return { raw: c.text.slice(start, c.pos), quoted: false };
}

function coerceScalar(tok: { raw: string; quoted: boolean }): PdxScalar {
  if (tok.quoted) return tok.raw;
  if (tok.raw === "yes") return true;
  if (tok.raw === "no") return false;
  if (/^-?(?:\d+|\d+\.\d+)$/.test(tok.raw)) {
    const n = Number(tok.raw);
    if (Number.isFinite(n)) return n;
  }
  return tok.raw;
}

function parseBracedTextEntries(
  text: string,
  wantedKeys?: ReadonlySet<string>,
  maxDepth = 16,
): PdxEntry[] {
  const c: StringCursor = { text, pos: 0, len: text.length };
  skipWsStr(c);
  const startsBraced = c.pos < c.len && c.text.charCodeAt(c.pos) === 123;
  if (startsBraced) c.pos += 1;

  function skipBlockStr(): void {
    let depth = 1;
    while (c.pos < c.len && depth > 0) {
      const ch = c.text.charCodeAt(c.pos);
      if (ch === 123) {
        depth += 1;
        c.pos += 1;
      } else if (ch === 125) {
        depth -= 1;
        c.pos += 1;
      } else if (ch === 34) {
        c.pos += 1;
        while (c.pos < c.len) {
          const inner = c.text.charCodeAt(c.pos);
          if (inner === 92) {
            c.pos += 2;
            continue;
          }
          if (inner === 34) {
            c.pos += 1;
            break;
          }
          c.pos += 1;
        }
      } else if (ch === 35) {
        c.pos += 1;
        while (c.pos < c.len && c.text.charCodeAt(c.pos) !== 10) c.pos += 1;
      } else {
        c.pos += 1;
      }
    }
  }

  function parseBlock(depth: number, filterKeys?: ReadonlySet<string>): PdxEntry[] {
    const out: PdxEntry[] = [];
    while (c.pos < c.len) {
      skipWsStr(c);
      if (c.pos >= c.len) break;
      if (c.text.charCodeAt(c.pos) === 125) {
        c.pos += 1;
        break;
      }

      const first = readTokenStr(c);
      if (!first) break;
      if (first.raw === "{" && !first.quoted) {
        if (depth >= maxDepth) {
          skipBlockStr();
        } else {
          out.push({ key: null, value: parseBlock(depth + 1) });
        }
        continue;
      }

      skipWsStr(c);
      if (c.pos < c.len && c.text.charCodeAt(c.pos) === 61) {
        c.pos += 1; // consume '='
        skipWsStr(c);
        const keep = !filterKeys || filterKeys.has(first.raw);

        // Handle typed color blocks like `rgb { 10 20 30 }` or `hsv360 { ... }`
        let nextIsBrace = c.pos < c.len && c.text.charCodeAt(c.pos) === 123;
        if (!nextIsBrace && c.pos < c.len && c.text.charCodeAt(c.pos) !== 34) {
          const saved = c.pos;
          const maybeType = readTokenStr(c);
          skipWsStr(c);
          if (maybeType && !maybeType.quoted && c.pos < c.len && c.text.charCodeAt(c.pos) === 123) {
            nextIsBrace = true;
          } else {
            c.pos = saved;
          }
        }

        if (nextIsBrace) {
          c.pos += 1; // consume '{'
          if (!keep || depth >= maxDepth) {
            skipBlockStr();
          } else {
            out.push({ key: first.raw, value: parseBlock(depth + 1) });
          }
        } else {
          const valTok = readTokenStr(c);
          if (valTok && keep) {
            out.push({ key: first.raw, value: coerceScalar(valTok) });
          }
        }
      } else {
        // Positional list value
        if (!filterKeys) {
          out.push({ key: null, value: coerceScalar(first) });
        }
      }
    }
    return out;
  }

  return parseBlock(0, wantedKeys);
}

/**
 * Streams a `database = { <id> = { ... } ... }` block directly over raw bytes so even large
 * `building_manager` or `states` databases only decode individual records with field filtering.
 */
function forEachDatabaseRecord(
  blockBytes: Uint8Array,
  wantedRecordFields: ReadonlySet<string> | undefined,
  onRecord: (id: number, entries: PdxEntry[]) => void,
): void {
  const len = blockBytes.length;
  let pos = skipWsAndCommentsBytes(blockBytes, 0);
  if (pos < len && blockBytes[pos] === 0x7b) pos += 1;

  // Locate `database = { ... }` inside manager block; if not wrapped in `database`, iterate directly
  let dbStart = -1;
  let dbEnd = -1;
  let scanPos = pos;
  while (scanPos < len) {
    scanPos = skipWsAndCommentsBytes(blockBytes, scanPos);
    if (scanPos >= len || blockBytes[scanPos] === 0x7d) break;
    const tok = readTokenAsciiBytes(blockBytes, scanPos);
    scanPos = skipWsAndCommentsBytes(blockBytes, tok.next);
    if (scanPos < len && blockBytes[scanPos] === 0x3d) {
      scanPos = skipWsAndCommentsBytes(blockBytes, scanPos + 1);
      if (scanPos < len && blockBytes[scanPos] === 0x7b) {
        const end = skipBracedBlockBytes(blockBytes, scanPos);
        if (tok.text === "database") {
          dbStart = scanPos + 1;
          dbEnd = end - 1;
          break;
        }
        scanPos = end;
      } else {
        const val = readTokenAsciiBytes(blockBytes, scanPos);
        scanPos = val.next;
      }
    } else if (scanPos < len && blockBytes[scanPos] === 0x7b) {
      scanPos = skipBracedBlockBytes(blockBytes, scanPos);
    }
  }

  const iterStart = dbStart >= 0 ? dbStart : pos;
  const iterEnd = dbEnd >= 0 ? dbEnd : len - 1;
  let cur = iterStart;

  while (cur < iterEnd) {
    cur = skipWsAndCommentsBytes(blockBytes, cur);
    if (cur >= iterEnd || blockBytes[cur] === 0x7d) break;
    const idTok = readTokenAsciiBytes(blockBytes, cur);
    cur = skipWsAndCommentsBytes(blockBytes, idTok.next);
    if (cur >= iterEnd || blockBytes[cur] !== 0x3d) {
      if (cur < iterEnd && blockBytes[cur] === 0x7b) {
        cur = skipBracedBlockBytes(blockBytes, cur);
      }
      continue;
    }
    cur = skipWsAndCommentsBytes(blockBytes, cur + 1);
    if (cur >= iterEnd) break;

    if (blockBytes[cur] === 0x7b) {
      const recEnd = skipBracedBlockBytes(blockBytes, cur);
      if (/^\d+$/.test(idTok.text)) {
        const numericId = Number(idTok.text);
        if (Number.isSafeInteger(numericId)) {
          const recText = utf8Decoder.decode(blockBytes.subarray(cur, recEnd));
          const entries = parseBracedTextEntries(recText, wantedRecordFields, 6);
          onRecord(numericId, entries);
        }
      }
      cur = recEnd;
    } else {
      // Tombstones like `123 = none`
      const valTok = readTokenAsciiBytes(blockBytes, cur);
      cur = valTok.next;
    }
  }
}

// ---------- Field extraction helpers ----------

function findEntry(entries: PdxEntry[], key: string): PdxValue | undefined {
  for (let i = 0; i < entries.length; i += 1) {
    if (entries[i].key === key) return entries[i].value;
  }
  return undefined;
}

function asString(v: PdxValue | undefined): string | null {
  if (typeof v === "string" && v.length > 0) return v;
  return null;
}

function asNumber(v: PdxValue | undefined): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && /^-?(?:\d+|\d+\.\d+)$/.test(v)) {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function asInteger(v: PdxValue | undefined): number | null {
  const n = asNumber(v);
  if (n === null || !Number.isSafeInteger(n) || n < 0 || n >= 0xffffffff) return null;
  return n;
}

function asStringList(v: PdxValue | undefined): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const item of v) {
    if (item.key === null && typeof item.value === "string" && item.value.length > 0) {
      out.push(item.value);
    }
  }
  return out;
}

function asIntegerList(v: PdxValue | undefined): number[] {
  if (!Array.isArray(v)) return [];
  const out: number[] = [];
  for (const item of v) {
    if (item.key === null) {
      const n = asInteger(item.value);
      if (n !== null) out.push(n);
    }
  }
  return out;
}

function uniqueStrings(list: string[]): string[] {
  return Array.from(new Set(list));
}

function normalizeDateString(raw: string | null): string {
  if (!raw) return "1836.01.01";
  const m = /^(\d{4})\.(\d{1,2})\.(\d{1,2})/.exec(raw.trim());
  if (!m) return raw.trim();
  return `${m[1]}.${m[2].padStart(2, "0")}.${m[3].padStart(2, "0")}`;
}

function pickDefaultCountryId(
  players: SavePlayerCandidate[],
  countries: Record<number, SaveCountrySnapshot>,
): number | null {
  if (players.length > 0 && countries[players[0].countryId]) {
    return players[0].countryId;
  }
  let bestId: number | null = null;
  let bestStates = -1;
  for (const c of Object.values(countries)) {
    if (c.ownedStateIds.length > bestStates) {
      bestStates = c.ownedStateIds.length;
      bestId = c.id;
    }
  }
  return bestId;
}

// ---------- Main streaming text parser ----------

const COUNTRY_REC_FIELDS = new Set(["definition", "states", "market"]);
const STATE_REC_FIELDS = new Set([
  "region",
  "country",
  "incorporation",
  "incorporation_progress",
  "market",
  "arable_land",
  "controller",
  "pop_statistics",
  "population",
  "literacy",
]);
const BUILDING_REC_FIELDS = new Set([
  "building",
  "state",
  "levels",
  "active_production_methods",
]);
const TECH_REC_FIELDS = new Set([
  "country",
  "acquired_technologies",
  "researched_technologies",
]);
const LAW_REC_FIELDS = new Set(["country", "law", "active"]);
const COMPANY_REC_FIELDS = new Set([
  "country",
  "type",
  "company_type",
  "state_region",
  "headquarters",
  "building",
  "headquarters_building",
  "prosperity",
]);
const MARKET_REC_FIELDS = new Set([
  "owner",
  "market_goods",
  "goods",
  "prices",
  "buy_orders",
  "sell_orders",
  "base_prices",
]);
const MILITARY_REC_FIELDS = new Set([
  "country",
  "type",
  "combat_units",
  "num_units",
  "units",
]);
const PLAYER_REC_FIELDS = new Set(["country", "played"]);

export function parseTextSaveStream(input: {
  metaBytes: Uint8Array | null;
  gamestateBytes: Uint8Array;
  fileName: string;
  fileSizeBytes: number;
  format: SaveFormatKind;
  onProgress?: (p: SaveParseProgress) => void;
}): SaveSnapshot {
  const t0 = performance.now();
  const warnings: string[] = [];
  const warningItems: SaveWarningItem[] = [];
  const pushWarn = (item: SaveWarningItem) => {
    warnings.push(item.fallback);
    warningItems.push(item);
  };

  input.onProgress?.({ stage: "parsing", percent: 20, detail: "scan" });
  const scanned = scanTopLevelBlocks(input.gamestateBytes, input.onProgress);

  // Parse meta_data from dedicated meta file (preferred) or gamestate meta_data block
  let metaEntries: PdxEntry[] = [];
  if (input.metaBytes && input.metaBytes.byteLength > 0) {
    const metaText = utf8Decoder.decode(input.metaBytes);
    const rootMeta = parseBracedTextEntries(metaText, new Set(["meta_data", "version", "game_date", "name", "mods"]), 4);
    const inner = findEntry(rootMeta, "meta_data");
    metaEntries = Array.isArray(inner) ? inner : rootMeta;
  } else if (scanned.blocks.has("meta_data")) {
    metaEntries = parseBracedTextEntries(utf8Decoder.decode(scanned.blocks.get("meta_data")!), undefined, 4);
  }

  const gameVersion =
    asString(findEntry(metaEntries, "version")) ||
    scanned.scalars.get("version") ||
    "unknown";
  const rawDate =
    asString(findEntry(metaEntries, "game_date")) ||
    scanned.scalars.get("game_date") ||
    scanned.scalars.get("date") ||
    null;
  const date = normalizeDateString(rawDate);
  const countryName = asString(findEntry(metaEntries, "name"));
  const metaMods = asStringList(findEntry(metaEntries, "mods"));

  const countries: Record<number, SaveCountrySnapshot> = {};
  const states: Record<number, SaveStateSnapshot> = {};
  const buildings: Record<number, SaveBuildingSnapshot> = {};
  const companies: SaveCompanySnapshot[] = [];
  const markets: Record<number, SaveMarketSnapshot> = {};
  const players: SavePlayerCandidate[] = [];
  const supportedSections: string[] = [];
  const unsupportedSections: string[] = [];

  // 1. Countries
  const countryBlock = scanned.blocks.get("country_manager");
  if (countryBlock) {
    supportedSections.push("countries", "ownedStates");
    forEachDatabaseRecord(countryBlock, COUNTRY_REC_FIELDS, (id, rec) => {
      const tag = asString(findEntry(rec, "definition"));
      if (!tag) return;
      const ownedStateIds = asIntegerList(findEntry(rec, "states"));
      const marketId = asInteger(findEntry(rec, "market"));
      countries[id] = {
        id,
        tag,
        ownedStateIds,
        ownedRegionKeys: [],
        incorporatedStateIds: null,
        incorporatedRegionKeys: null,
        controlledStateIds: [],
        partiallyControlledStateIds: [],
        laws: [],
        technologies: null,
        marketId,
        companyIds: [],
        militarySummary: null,
      };
    });
  } else {
    pushWarn({
      code: "MISSING_COUNTRY_MANAGER",
      fallback: "Missing country_manager block in text save.",
    });
  }

  // 2. States
  const statesBlock = scanned.blocks.get("states");
  let sawStateIncorporation = false;
  let sawStateMarket = false;
  if (statesBlock) {
    supportedSections.push("states", "stateRegionKeys");
    forEachDatabaseRecord(statesBlock, STATE_REC_FIELDS, (id, rec) => {
      const regionKey = asString(findEntry(rec, "region"));
      if (!regionKey) return;
      const ownerId = asInteger(findEntry(rec, "country"));
      const owner = ownerId !== null ? countries[ownerId] : undefined;
      const controllerId = asInteger(findEntry(rec, "controller"));
      const controller = controllerId !== null ? countries[controllerId] : undefined;
      const rawInc =
        asNumber(findEntry(rec, "incorporation")) ??
        asNumber(findEntry(rec, "incorporation_progress"));
      const incorporationProgress =
        rawInc !== null && rawInc >= 0 && rawInc <= 1 ? rawInc : null;
      if (incorporationProgress !== null) sawStateIncorporation = true;
      const marketId = asInteger(findEntry(rec, "market"));
      if (marketId !== null) sawStateMarket = true;
      const arableLand = asNumber(findEntry(rec, "arable_land"));
      let statePop = asNumber(findEntry(rec, "population"));
      let stateLit = asNumber(findEntry(rec, "literacy"));
      const popStatsVal = findEntry(rec, "pop_statistics");
      if (Array.isArray(popStatsVal)) {
        if (statePop === null) {
          const lower = asNumber(findEntry(popStatsVal, "population_lower")) ?? 0;
          const middle = asNumber(findEntry(popStatsVal, "population_middle")) ?? 0;
          const upper = asNumber(findEntry(popStatsVal, "population_upper")) ?? 0;
          const directPop = asNumber(findEntry(popStatsVal, "population"));
          if (directPop !== null && directPop > 0) statePop = Math.round(directPop);
          else if (lower + middle + upper > 0) statePop = Math.round(lower + middle + upper);
        }
        if (stateLit === null) {
          const litRaw =
            asNumber(findEntry(popStatsVal, "literacy")) ??
            asNumber(findEntry(popStatsVal, "average_literacy"));
          if (litRaw !== null && Number.isFinite(litRaw)) {
            stateLit = litRaw <= 1 ? Math.round(litRaw * 1000) / 10 : Math.round(litRaw * 10) / 10;
          }
        }
      } else if (stateLit !== null && stateLit <= 1) {
        stateLit = Math.round(stateLit * 1000) / 10;
      }

      states[id] = {
        id,
        regionKey,
        ownerId: owner ? owner.id : ownerId,
        ownerTag: owner ? owner.tag : null,
        controllerId: controller ? controller.id : null,
        controllerTag: controller ? controller.tag : null,
        controllerIds: controller ? [controller.id] : null,
        controlStatus: controller ? "uniform" : "unknown",
        incorporationProgress,
        incorporated: incorporationProgress === null ? null : incorporationProgress >= 1,
        marketId,
        buildingIds: [],
        arableLand,
        population: statePop !== null && statePop > 0 ? Math.round(statePop) : null,
        literacy: stateLit !== null ? Math.max(0, Math.min(100, stateLit)) : null,
      };

      if (owner && !owner.ownedStateIds.includes(id)) {
        owner.ownedStateIds.push(id);
      }
      if (controller) {
        controller.controlledStateIds.push(id);
      }
    });
  } else {
    pushWarn({
      code: "MISSING_STATES",
      fallback: "Missing states block in text save.",
    });
  }

  if (sawStateIncorporation) {
    supportedSections.push("stateIncorporationProgress", "incorporatedStates");
  }
  if (sawStateMarket) {
    supportedSections.push("stateMarkets");
  }

  // Hydrate ownedRegionKeys & incorporatedStateIds on each country
  for (const country of Object.values(countries)) {
    const regionKeys: string[] = [];
    const incStateIds: number[] = [];
    const incRegionKeys: string[] = [];
    let allIncKnown = country.ownedStateIds.length > 0;
    for (const sid of country.ownedStateIds) {
      const st = states[sid];
      if (!st) continue;
      regionKeys.push(st.regionKey);
      if (st.incorporated === true) {
        incStateIds.push(sid);
        incRegionKeys.push(st.regionKey);
      } else if (st.incorporated === null) {
        allIncKnown = false;
      }
    }
    country.ownedRegionKeys = uniqueStrings(regionKeys);
    if (allIncKnown && sawStateIncorporation) {
      country.incorporatedStateIds = incStateIds;
      country.incorporatedRegionKeys = uniqueStrings(incRegionKeys);
    }
  }

  // 3. Buildings
  const buildingBlock = scanned.blocks.get("building_manager");
  if (buildingBlock) {
    supportedSections.push("buildings", "buildingLevels", "productionMethods");
    forEachDatabaseRecord(buildingBlock, BUILDING_REC_FIELDS, (id, rec) => {
      const key = asString(findEntry(rec, "building"));
      if (!key) return;
      const stateId = asInteger(findEntry(rec, "state"));
      const levels = asInteger(findEntry(rec, "levels")) ?? 0;
      const pmsRaw = findEntry(rec, "active_production_methods");
      const productionMethods = pmsRaw !== undefined ? uniqueStrings(asStringList(pmsRaw)) : null;

      buildings[id] = {
        id,
        key,
        stateId,
        levels,
        productionMethods,
      };
      if (stateId !== null && states[stateId]) {
        states[stateId].buildingIds.push(id);
      }
    });
  }

  // 4. Technologies
  const techBlock = scanned.blocks.get("technology");
  if (techBlock) {
    supportedSections.push("technologies");
    forEachDatabaseRecord(techBlock, TECH_REC_FIELDS, (_id, rec) => {
      const countryId = asInteger(findEntry(rec, "country"));
      if (countryId === null || !countries[countryId]) return;
      const listVal =
        findEntry(rec, "acquired_technologies") ??
        findEntry(rec, "researched_technologies");
      const techs = uniqueStrings(asStringList(listVal));
      countries[countryId].technologies = techs;
    });
  }

  // 5. Laws
  const lawsBlock = scanned.blocks.get("laws");
  if (lawsBlock) {
    supportedSections.push("laws");
    forEachDatabaseRecord(lawsBlock, LAW_REC_FIELDS, (_id, rec) => {
      const active = findEntry(rec, "active");
      if (active !== true) return;
      const countryId = asInteger(findEntry(rec, "country"));
      const lawKey = asString(findEntry(rec, "law"));
      if (countryId === null || !lawKey || !countries[countryId]) return;
      if (!countries[countryId].laws.includes(lawKey)) {
        countries[countryId].laws.push(lawKey);
      }
    });
  }

  // 6. Companies
  const companiesBlock = scanned.blocks.get("companies");
  if (companiesBlock) {
    supportedSections.push("companies", "companyHeadquarters");
    forEachDatabaseRecord(companiesBlock, COMPANY_REC_FIELDS, (id, rec) => {
      const countryId = asInteger(findEntry(rec, "country"));
      const key = asString(findEntry(rec, "type")) ?? asString(findEntry(rec, "company_type"));
      if (countryId === null || !key || !countries[countryId]) return;
      const hqBuildingId =
        asInteger(findEntry(rec, "building")) ??
        asInteger(findEntry(rec, "headquarters_building"));
      const hqBuilding = hqBuildingId !== null ? buildings[hqBuildingId] : undefined;
      const hqStateId = hqBuilding?.stateId ?? null;
      const hqRegionKey =
        asString(findEntry(rec, "state_region")) ??
        asString(findEntry(rec, "headquarters")) ??
        (hqStateId !== null ? states[hqStateId]?.regionKey ?? null : null);
      const prosperity = asNumber(findEntry(rec, "prosperity"));

      companies.push({
        id,
        key,
        countryId,
        countryTag: countries[countryId].tag,
        headquartersRegionKey: hqRegionKey,
        headquartersBuildingId: hqBuildingId,
        headquartersBuildingKey: hqBuilding?.key ?? null,
        headquartersStateId: hqStateId,
        prosperity,
      });
      countries[countryId].companyIds.push(id);
    });
  }

  // 7. Markets (with real market prices when present in text save)
  const marketsBlock = scanned.blocks.get("market_manager");
  let sawMarketPrices = false;
  if (marketsBlock) {
    supportedSections.push("marketInstances", "marketOwners", "explicitCountryMarkets");
    forEachDatabaseRecord(marketsBlock, MARKET_REC_FIELDS, (id, rec) => {
      const ownerId = asInteger(findEntry(rec, "owner"));
      const ownerTag = ownerId !== null ? countries[ownerId]?.tag ?? null : null;

      const goodsMap: Record<string, SaveMarketGoodSnapshot> = {};

      // Pattern A: `market_goods = { grain = { price = 24 base_price = 20 buy_orders = 100 sell_orders = 80 } }`
      const marketGoodsVal = findEntry(rec, "market_goods") ?? findEntry(rec, "goods");
      if (Array.isArray(marketGoodsVal)) {
        for (const item of marketGoodsVal) {
          if (!item.key || !Array.isArray(item.value)) continue;
          const price = asNumber(findEntry(item.value, "price"));
          const basePrice = asNumber(findEntry(item.value, "base_price"));
          const buyOrders = asNumber(findEntry(item.value, "buy_orders"));
          const sellOrders = asNumber(findEntry(item.value, "sell_orders"));
          const explicitDiff = asNumber(findEntry(item.value, "price_offset_pct"));
          let priceOffsetPct: number | null = explicitDiff;
          if (priceOffsetPct === null && price !== null && basePrice !== null && basePrice > 0) {
            priceOffsetPct = Math.round(((price - basePrice) / basePrice) * 100);
          }
          if (price !== null || buyOrders !== null || sellOrders !== null) {
            goodsMap[item.key] = {
              goodKey: item.key,
              price,
              basePrice,
              priceOffsetPct,
              buyOrders,
              sellOrders,
            };
            sawMarketPrices = true;
          }
        }
      }

      // Pattern B: parallel maps `prices = { grain = 24 ... }`, `buy_orders = { ... }`, `sell_orders = { ... }`
      const pricesVal = findEntry(rec, "prices");
      const basePricesVal = findEntry(rec, "base_prices");
      const buyVal = findEntry(rec, "buy_orders");
      const sellVal = findEntry(rec, "sell_orders");
      const mergeScalarMap = (
        val: PdxValue | undefined,
        field: "price" | "basePrice" | "buyOrders" | "sellOrders",
      ) => {
        if (!Array.isArray(val)) return;
        for (const item of val) {
          if (!item.key) continue;
          const n = asNumber(item.value);
          if (n === null) continue;
          if (!goodsMap[item.key]) {
            goodsMap[item.key] = {
              goodKey: item.key,
              price: null,
              basePrice: null,
              priceOffsetPct: null,
              buyOrders: null,
              sellOrders: null,
            };
          }
          goodsMap[item.key][field] = n;
          sawMarketPrices = true;
        }
      };
      mergeScalarMap(pricesVal, "price");
      mergeScalarMap(basePricesVal, "basePrice");
      mergeScalarMap(buyVal, "buyOrders");
      mergeScalarMap(sellVal, "sellOrders");

      for (const g of Object.values(goodsMap)) {
        if (g.priceOffsetPct === null && g.price !== null && g.basePrice !== null && g.basePrice > 0) {
          g.priceOffsetPct = Math.round(((g.price - g.basePrice) / g.basePrice) * 100);
        }
      }

      markets[id] = {
        id,
        ownerId,
        ownerTag,
        countryIds: [],
        goods: Object.keys(goodsMap).length > 0 ? goodsMap : null,
      };
    });

    for (const c of Object.values(countries)) {
      if (c.marketId !== null && markets[c.marketId]) {
        markets[c.marketId].countryIds.push(c.id);
      }
    }
  }
  if (sawMarketPrices) {
    supportedSections.push("marketPrices");
  } else {
    unsupportedSections.push("marketEconomics");
  }

  // 8. Military formation summary
  const milBlock = scanned.blocks.get("military_formation_manager");
  if (milBlock) {
    supportedSections.push("militaryFormations");
    const summaries = new Map<number, SaveMilitarySummary>();
    forEachDatabaseRecord(milBlock, MILITARY_REC_FIELDS, (_id, rec) => {
      const countryId = asInteger(findEntry(rec, "country"));
      if (countryId === null || !countries[countryId]) return;
      const typeStr = (asString(findEntry(rec, "type")) || "army").toLowerCase();
      const isNavy = typeStr === "fleet" || typeStr === "navy";
      const explicitUnits = asInteger(findEntry(rec, "num_units"));
      const unitsVal = findEntry(rec, "combat_units") ?? findEntry(rec, "units");
      const unitCount = explicitUnits ?? (Array.isArray(unitsVal) ? unitsVal.length : 0);

      let sum = summaries.get(countryId);
      if (!sum) {
        sum = { armyFormations: 0, navyFormations: 0, armyUnits: 0, navyUnits: 0 };
        summaries.set(countryId, sum);
      }
      if (isNavy) {
        sum.navyFormations += 1;
        sum.navyUnits += unitCount;
      } else {
        sum.armyFormations += 1;
        sum.armyUnits += unitCount;
      }
    });
    for (const [cid, sum] of summaries.entries()) {
      countries[cid].militarySummary = sum;
    }
  }

  // 9. Player candidates
  const playerBlock = scanned.blocks.get("player_manager");
  if (playerBlock) {
    supportedSections.push("playerCountry");
    forEachDatabaseRecord(playerBlock, PLAYER_REC_FIELDS, (id, rec) => {
      const countryId = asInteger(findEntry(rec, "country"));
      if (countryId === null || !countries[countryId]) return;
      if (!players.some((p) => p.countryId === countryId)) {
        players.push({ id, countryId, countryTag: countries[countryId].tag });
      }
    });
  }
  if (players.length === 0 && scanned.blocks.has("played_past_countries")) {
    const pastEntries = parseBracedTextEntries(
      utf8Decoder.decode(scanned.blocks.get("played_past_countries")!),
      undefined,
      3,
    );
    for (const cid of asIntegerList(pastEntries)) {
      if (countries[cid] && !players.some((p) => p.countryId === cid)) {
        players.push({ id: cid, countryId: cid, countryTag: countries[cid].tag });
      }
    }
  }

  const defaultCountryId = pickDefaultCountryId(players, countries);
  if (players.length > 1) {
    pushWarn({
      code: "MULTIPLE_PLAYERS",
      fallback: "Multiple player candidates detected; you can switch the active country at any time.",
    });
  }

  const entityKeysForModDetect = [
    ...Object.values(buildings).map((b) => b.key),
    ...companies.map((c) => c.key),
    ...Object.values(countries).flatMap((c) => c.laws),
  ];
  const modHint = detectSaveModHint({
    detectedMods: metaMods,
    entityKeys: entityKeysForModDetect,
  });

  if (!sawStateMarket) unsupportedSections.push("stateMarkets");
  unsupportedSections.push("population");

  input.onProgress?.({ stage: "finalizing", percent: 98 });

  const elapsedMs = Math.max(1, Math.round(performance.now() - t0));
  return {
    schemaVersion: 2,
    id: `save_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    importedAt: Date.now(),
    source: {
      fileName: input.fileName,
      fileSizeBytes: input.fileSizeBytes,
      format: input.format,
      gameVersion,
      countryName,
      isModded: metaMods.length > 0 ? true : modHint.recommendedSiteId ? true : null,
    },
    date,
    players,
    defaultCountryId,
    countries,
    states,
    buildings,
    companies,
    markets,
    modHint,
    report: {
      parserMode: "text-stream",
      elapsedMs,
      fileSizeBytes: input.fileSizeBytes,
      gamestateBytes: input.gamestateBytes.byteLength,
      skippedColdBlocks: scanned.skippedColdBlocks,
      supportedSections: uniqueStrings(supportedSections),
      unsupportedSections: uniqueStrings(unsupportedSections),
      warnings,
      warningItems,
      unknownEntities: createEmptyUnknownEntities(),
    },
  };
}
