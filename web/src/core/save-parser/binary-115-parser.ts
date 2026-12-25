import { detectSaveModHint } from "./mod-detect";
import {
  createEmptyUnknownEntities,
  SaveParseError,
  type SaveBuildingSnapshot,
  type SaveCompanySnapshot,
  type SaveCountrySnapshot,
  type SaveFormatKind,
  type SaveMarketSnapshot,
  type SaveParseProgress,
  type SavePlayerCandidate,
  type SaveSnapshot,
  type SaveStateSnapshot,
  type SaveWarningItem,
} from "./types";

// Victoria 3 1.15.3 binary primitives & verified field IDs (migrated from feat/save-import prototype).
// Token widths reference: rakaly/jomini crates/{jomini/src/binary/lexer.rs,vic3save/src/flavor.rs}.
const utf8 = new TextDecoder("utf-8", { fatal: true });
const MAX_DEPTH = 512;

export const SUPPORTED_BINARY_VERSION = "1.15.3";

type BinaryScalar = number | string | boolean;
interface BinaryBlockEntry {
  key?: BinaryScalar;
  value: BinaryScalar | BinaryBlockEntry[];
}
interface BinaryFieldEntry {
  key: BinaryScalar;
  value: BinaryScalar | null;
  tokenId: number;
  isBlock: boolean;
  offset: number;
  end: number;
}
interface TopLevelSpan {
  key: BinaryScalar;
  offset: number;
  byteLength: number;
}

class SaveBinaryReader {
  bytes: Uint8Array;
  view: DataView;
  position = 0;
  id = 0;
  offset = 0;
  payloadOffset = 0;
  payloadSize = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  require(size: number): void {
    if (this.position + size > this.bytes.length) {
      throw new Error(`Truncated binary token at byte ${this.offset}`);
    }
  }

  next(): boolean {
    if (this.position === this.bytes.length) return false;
    this.offset = this.position;
    this.require(2);
    this.id = this.view.getUint16(this.position, true);
    this.position += 2;
    if (this.id === 0x000f || this.id === 0x0017) {
      this.require(2);
      this.payloadSize = this.view.getUint16(this.position, true);
      this.position += 2;
    } else {
      switch (this.id) {
        case 0x000c:
        case 0x000d:
        case 0x0014:
          this.payloadSize = 4;
          break;
        case 0x0167:
        case 0x029c:
        case 0x0317:
          this.payloadSize = 8;
          break;
        case 0x000e:
          this.payloadSize = 1;
          break;
        default:
          this.payloadSize = 0;
      }
    }
    this.require(this.payloadSize);
    this.payloadOffset = this.position;
    this.position += this.payloadSize;
    return true;
  }

  value(): BinaryScalar {
    const position = this.payloadOffset;
    switch (this.id) {
      case 0x000c:
        return this.view.getInt32(position, true);
      case 0x0014:
        return this.view.getUint32(position, true);
      case 0x000d:
        return this.view.getFloat32(position, true);
      case 0x000e:
        return this.bytes[position] !== 0;
      case 0x000f:
      case 0x0017:
        return utf8.decode(this.bytes.subarray(position, position + this.payloadSize));
      case 0x0167:
        return Number(this.view.getBigInt64(position, true)) / 100000;
      case 0x029c:
      case 0x0317: {
        const val =
          this.id === 0x029c
            ? this.view.getBigUint64(position, true)
            : this.view.getBigInt64(position, true);
        return val <= BigInt(Number.MAX_SAFE_INTEGER) && val >= BigInt(Number.MIN_SAFE_INTEGER)
          ? Number(val)
          : val.toString();
      }
      default:
        return `0x${this.id.toString(16).padStart(4, "0")}`;
    }
  }
}

function readBinaryBlock(bytes: Uint8Array): BinaryBlockEntry[] {
  const reader = new SaveBinaryReader(bytes);
  let hasToken = reader.next();
  let items = 0;

  function readVal(depth: number): BinaryScalar | BinaryBlockEntry[] {
    if (depth > MAX_DEPTH) throw new Error("Binary block nesting limit exceeded");
    if (!hasToken || reader.id === 1 || reader.id === 4) {
      throw new Error(`Expected binary value at byte ${reader.offset}`);
    }
    if (++items > 100000) throw new Error("Selected binary block is too large");
    if (reader.id !== 3) {
      const result = reader.value();
      hasToken = reader.next();
      return result;
    }
    hasToken = reader.next();
    return readBlock(depth + 1, true);
  }

  function readBlock(depth: number, nested: boolean): BinaryBlockEntry[] {
    const entries: BinaryBlockEntry[] = [];
    while (hasToken && reader.id !== 4) {
      const first = readVal(depth);
      if (hasToken && reader.id === 1) {
        hasToken = reader.next();
        entries.push({ key: first as BinaryScalar, value: readVal(depth) });
      } else {
        entries.push({ value: first });
      }
    }
    if (nested) {
      if (!hasToken) throw new Error("Unclosed binary block");
      hasToken = reader.next();
    }
    return entries;
  }

  const result = readBlock(0, false);
  if (hasToken) throw new Error(`Unexpected closing binary brace at byte ${reader.offset}`);
  return result;
}

export function decodeBinarySaveDate(raw: number): string {
  if (!Number.isInteger(raw) || raw < 0) throw new Error("Invalid binary game date");
  const hoursPerYear = 365 * 24;
  const year = Math.floor(raw / hoursPerYear) - 5000;
  let days = Math.floor((raw % hoursPerYear) / 24);
  const hour = raw % 24;
  if (year < 1 || year > 9999 || ![0, 6, 12, 18].includes(hour)) {
    throw new Error("Unsupported binary game date");
  }
  const months = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let month = 0;
  while (days >= months[month]) days -= months[month++];
  return `${year}.${String(month + 1).padStart(2, "0")}.${String(days + 1).padStart(2, "0")}`;
}

function collectMetaStrings(entries: BinaryBlockEntry[], out: string[]): void {
  for (const e of entries) {
    if (typeof e.value === "string") out.push(e.value);
    else if (Array.isArray(e.value)) collectMetaStrings(e.value, out);
  }
}

export interface BinarySaveMetadata {
  gameVersion: string;
  date: string;
  rawDate: number;
  countryName: string | null;
  metaStrings: string[];
}

export function readBinarySaveMetadata(bytes: Uint8Array): BinarySaveMetadata {
  const root = readBinaryBlock(bytes);
  const metadata = root.find((entry) => entry.key === "0x55ad")?.value;
  if (!Array.isArray(metadata)) {
    throw new Error("Victoria 3 meta_data block (0x55ad) not found");
  }
  const field = (key: string) => metadata.find((entry) => entry.key === key)?.value;
  const gameVersion = field("0x00ee");
  const rawDate = field("0x3245");
  const countryName = field("0x001b");
  if (typeof gameVersion !== "string" || typeof rawDate !== "number" || !Number.isInteger(rawDate)) {
    throw new Error("Missing binary save version or date");
  }
  const metaStrings: string[] = [];
  collectMetaStrings(metadata, metaStrings);
  return {
    gameVersion,
    date: decodeBinarySaveDate(rawDate),
    rawDate,
    countryName: typeof countryName === "string" ? countryName : null,
    metaStrings,
  };
}

function scanBinaryTopLevel(
  bytes: Uint8Array,
  onProgress?: (p: SaveParseProgress) => void,
): TopLevelSpan[] {
  const reader = new SaveBinaryReader(bytes);
  let depth = 0;
  let topTokens = 0;
  const topLevel: TopLevelSpan[] = [];
  let start = 0;
  let key: BinaryScalar = "";
  let lastPct = -1;
  const len = bytes.length;

  while (reader.next()) {
    if (depth === 0) {
      if (topTokens === 0) {
        if (reader.id === 1 || reader.id === 3 || reader.id === 4) {
          throw new Error(`Expected top-level key at byte ${reader.offset}`);
        }
        start = reader.offset;
        key = reader.value();
      } else if (topTokens === 1 && reader.id !== 1) {
        throw new Error(`Expected top-level '=' at byte ${reader.offset}`);
      } else if (topTokens === 2 && (reader.id === 1 || reader.id === 4)) {
        throw new Error(`Expected top-level value at byte ${reader.offset}`);
      }
      topTokens += 1;
    }
    if (reader.id === 3) {
      depth += 1;
      if (depth > MAX_DEPTH) throw new Error("Binary block nesting limit exceeded");
    } else if (reader.id === 4) {
      depth -= 1;
      if (depth < 0) throw new Error(`Unexpected binary close at byte ${reader.offset}`);
    }
    if (depth === 0 && topTokens === 3) {
      topLevel.push({ key, offset: start, byteLength: reader.position - start });
      topTokens = 0;
      if (onProgress && len > 0) {
        const pct = Math.min(72, Math.floor((reader.position / len) * 52) + 20);
        if (pct >= lastPct + 10) {
          lastPct = pct;
          onProgress({ stage: "parsing", percent: pct });
        }
      }
    }
  }
  if (depth !== 0 || topTokens !== 0) throw new Error("Incomplete binary save");
  return topLevel;
}

function* binaryEntries(
  bytes: Uint8Array,
  start = 0,
  end = bytes.length,
  braced = false,
): Generator<BinaryFieldEntry> {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || end > bytes.length) {
    throw new Error("Invalid binary field range");
  }
  const reader = new SaveBinaryReader(bytes.subarray(start, end));
  let present = reader.next();
  if (braced) {
    if (!present || reader.id !== 3) throw new Error("Expected binary field block");
    present = reader.next();
  }
  while (present && reader.id !== 4) {
    if (reader.id === 1 || reader.id === 3) {
      throw new Error(`Invalid binary field key at ${start + reader.offset}`);
    }
    const key = reader.value();
    if (!reader.next() || (reader.id as number) !== 1 || !reader.next()) {
      throw new Error(`Incomplete binary field ${key}`);
    }
    const tokenId: number = reader.id;
    // RGB typed block (0x0243 { r g b })
    if (tokenId === 0x0243 && (!reader.next() || (reader.id as number) !== 3)) {
      throw new Error("Invalid binary RGB value");
    }
    const valueOffset = start + reader.offset;
    const curId: number = reader.id;
    const isBlock = curId === 3;
    if (curId === 1 || curId === 4) {
      throw new Error(`Missing binary field value: ${key}`);
    }
    const value = isBlock ? null : reader.value();
    if (isBlock) {
      let depth = 1;
      while (depth) {
        if (!reader.next()) throw new Error(`Unclosed binary field: ${key}`);
        if (reader.id === 3 && ++depth > MAX_DEPTH) {
          throw new Error("Binary field nesting limit exceeded");
        }
        if (reader.id === 4) depth -= 1;
      }
    }
    yield { key, value, tokenId, isBlock, offset: valueOffset, end: start + reader.position };
    present = reader.next();
  }
  if (braced) {
    if (!present || reader.id !== 4 || reader.next()) {
      throw new Error("Invalid binary block boundary");
    }
  } else if (present) {
    throw new Error("Unexpected binary block close");
  }
}

function readScalarList(bytes: Uint8Array, entry: BinaryFieldEntry | undefined): BinaryScalar[] {
  if (!entry?.isBlock) throw new Error("Expected scalar list block");
  const reader = new SaveBinaryReader(bytes.subarray(entry.offset, entry.end));
  reader.next();
  const result: BinaryScalar[] = [];
  while (reader.next() && reader.id !== 4) {
    if (reader.id === 1 || reader.id === 3) throw new Error("Expected a scalar list item");
    result.push(reader.value());
  }
  if (reader.id !== 4 || reader.next()) throw new Error("Invalid scalar list boundary");
  return result;
}

function fieldMap(
  bytes: Uint8Array,
  entry: BinaryFieldEntry | undefined,
  wanted: ReadonlySet<string>,
): Map<BinaryScalar, BinaryFieldEntry> {
  if (!entry?.isBlock) throw new Error("Expected object field block");
  const fields = new Map<BinaryScalar, BinaryFieldEntry>();
  for (const child of binaryEntries(bytes, entry.offset, entry.end, true)) {
    if (!wanted.has(String(child.key))) continue;
    if (fields.has(child.key)) throw new Error(`Ambiguous duplicate object field: ${child.key}`);
    fields.set(child.key, child);
  }
  return fields;
}

const ID = {
  metaData: "0x55ad",
  database: "0x05ab",
  countries: "0x31bf",
  states: "0x09cd",
  laws: "0x5705",
  technologies: "0x31a9",
  players: "0x5941",
  country: "0x2840",
  tag: "0x07dd",
  ownedStates: "0x09cd",
  region: "0x06bc",
  lawType: "0x2b0a",
  active: "0x2ab2",
  researched: "0x5bad",
  companies: "0x5c81",
  companyType: "0x5c80",
  headquartersRegion: "0x3a54",
  headquartersBuilding: "0x27f8",
  buildings: "0x337c",
  buildingType: "0x27f8",
  buildingState: "0x01b7",
  buildingLevels: "0x3a52",
  productionMethods: "0x5925",
  incorporationProgress: "0x3368",
  markets: "0x3151",
  marketOwner: "0x27e6",
  countryMarket: "0x30ba",
  provinces: "0x06b7",
  provinceState: "0x01b7",
  provinceControl: "0x2d29",
  controlIndex: "0x4359",
} as const;

const COUNTRY_FIELDS = new Set<string>([ID.tag, ID.ownedStates, ID.countryMarket]);
const STATE_FIELDS = new Set<string>([ID.country, ID.region, ID.incorporationProgress, ID.provinces]);
const LAW_FIELDS = new Set<string>([ID.country, ID.lawType, ID.active]);
const TECH_FIELDS = new Set<string>([ID.country, ID.researched]);
const PLAYER_FIELDS = new Set<string>([ID.country]);
const COMPANY_FIELDS = new Set<string>([
  ID.country,
  ID.companyType,
  ID.headquartersRegion,
  ID.headquartersBuilding,
]);
const BUILDING_FIELDS = new Set<string>([
  ID.buildingType,
  ID.buildingState,
  ID.buildingLevels,
  ID.productionMethods,
]);
const MARKET_FIELDS = new Set<string>([ID.marketOwner]);
const PROVINCE_FIELDS = new Set<string>([ID.provinceState]);
const PROVINCE_RANGE_FIELDS = new Set<string>([ID.provinces]);
const DATABASE_FIELD = new Set<string>([ID.database]);
const CONTROL_INDEX_FIELD = new Set<string>([ID.controlIndex]);
const CONTROL_FIELDS = new Set<string>([ID.country, ID.provinces]);

function reqInt(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value >= 0xffffffff) {
    throw new Error(`Invalid ${label}: ${String(value)}`);
  }
  return value;
}

function optHandleInt(value: unknown, label: string): number | null {
  if (value === undefined || value === null || value === 0xffffffff || value === -1) {
    return null;
  }
  return reqInt(value, label);
}

function reqDef(value: unknown, label: string): string {
  if (typeof value !== "string" || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(value)) {
    throw new Error(`Invalid ${label}: ${String(value)}`);
  }
  return value;
}

function rootField(bytes: Uint8Array, span: TopLevelSpan): BinaryFieldEntry {
  const entries = [...binaryEntries(bytes, span.offset, span.offset + span.byteLength)];
  if (entries.length !== 1 || !entries[0].isBlock) {
    throw new Error(`Invalid binary manager ${span.key}`);
  }
  return entries[0];
}

export function probeBinaryGameVersion(
  metaBytes: Uint8Array | null,
  gamestateBytes: Uint8Array,
): BinarySaveMetadata | null {
  try {
    if (metaBytes && metaBytes.byteLength > 0) {
      return readBinarySaveMetadata(metaBytes);
    }
    // Uncompressed binary save: meta_data is the very first top-level block
    const reader = new SaveBinaryReader(gamestateBytes);
    if (!reader.next() || reader.value() !== ID.metaData) return null;
    if (!reader.next() || (reader.id as number) !== 1) return null;
    if (!reader.next() || (reader.id as number) !== 3) return null;
    let depth = 1;
    while (depth > 0 && reader.next()) {
      if (reader.id === 3) depth += 1;
      else if (reader.id === 4) depth -= 1;
    }
    if (depth !== 0) return null;
    return readBinarySaveMetadata(gamestateBytes.subarray(0, reader.position));
  } catch {
    return null;
  }
}

export function parseBinary115Save(input: {
  metaBytes: Uint8Array | null;
  gamestateBytes: Uint8Array;
  fileName: string;
  fileSizeBytes: number;
  format: SaveFormatKind;
  onProgress?: (p: SaveParseProgress) => void;
}): SaveSnapshot {
  const t0 = performance.now();
  const metadata = probeBinaryGameVersion(input.metaBytes, input.gamestateBytes);
  if (!metadata) {
    throw new SaveParseError({
      code: "BINARY_UNSUPPORTED",
      message: "Binary save metadata could not be decoded. Please convert the save to text format.",
      format: input.format,
      gameVersion: null,
    });
  }
  if (metadata.gameVersion !== SUPPORTED_BINARY_VERSION) {
    throw new SaveParseError({
      code: "BINARY_UNSUPPORTED",
      message: `Binary save version ${metadata.gameVersion} is not supported by the built-in 1.15.3 binary reader. Please save in text format.`,
      format: input.format,
      gameVersion: metadata.gameVersion,
    });
  }

  const bytes = input.gamestateBytes;
  const topLevel = scanBinaryTopLevel(bytes, input.onProgress);
  const roots = new Map<string, TopLevelSpan>();
  const skippedColdBlocks: string[] = [];
  const wantedRoots = new Set<string>([
    ID.metaData,
    ID.countries,
    ID.states,
    ID.laws,
    ID.technologies,
    ID.players,
    ID.companies,
    ID.buildings,
    ID.markets,
    ID.provinces,
    ID.provinceControl,
  ]);
  for (const span of topLevel) {
    const k = String(span.key);
    if (!roots.has(k)) roots.set(k, span);
    if (!wantedRoots.has(k)) skippedColdBlocks.push(k);
  }

  function* records(manager: string, tombstones?: Set<number>): Generator<BinaryFieldEntry> {
    const span = roots.get(manager);
    if (!span) throw new Error(`Missing required binary save manager: ${manager}`);
    const root = rootField(bytes, span);
    const db =
      manager === ID.provinces
        ? root
        : fieldMap(bytes, root, DATABASE_FIELD).get(ID.database);
    if (!db?.isBlock) throw new Error(`Missing binary save database: ${manager}`);
    const seen = new Set<number>();
    for (const record of binaryEntries(bytes, db.offset, db.end, true)) {
      const recId = reqInt(record.key, "object ID");
      if (seen.has(recId)) throw new Error(`Duplicate object ID in ${manager}: ${recId}`);
      seen.add(recId);
      if (!record.isBlock && record.tokenId === 0x0165) {
        tombstones?.add(recId);
        continue; // EMPTY tombstone
      }
      if (!record.isBlock) throw new Error(`Unsupported database record in ${manager}: ${recId}`);
      yield record;
    }
  }

  const countries: Record<number, SaveCountrySnapshot> = {};
  const states: Record<number, SaveStateSnapshot> = {};
  const buildings: Record<number, SaveBuildingSnapshot> = {};
  const companies: SaveCompanySnapshot[] = [];
  const markets: Record<number, SaveMarketSnapshot> = {};
  const provinces = new Map<number, { id: number; stateId: number | null; controllerId: number | null }>();
  const countryTombstones = new Set<number>();
  const marketTombstones = new Set<number>();
  const stateTombstones = new Set<number>();
  const buildingTombstones = new Set<number>();
  const controlTombstones = new Set<number>();
  let hasHighCountryKeys = false;
  let hasHighMarketKeys = false;
  let hasHighStateKeys = false;
  let hasHighBuildingKeys = false;
  let hasHighControlKeys = false;

  const resolveTableRef = <T>(
    table: Record<number, T>,
    tombstones: Set<number>,
    hasHighKeys: boolean,
    rawId: unknown,
    label: string,
  ): T | null => {
    const id = optHandleInt(rawId, label);
    if (id === null) return null;
    if (table[id] !== undefined) return table[id];
    if (tombstones.has(id)) return null;
    if (!hasHighKeys && (id >>> 24) > 0) {
      const slot = id & 0x00ffffff;
      if (table[slot] !== undefined && !tombstones.has(slot)) return table[slot];
    }
    return null;
  };

  const warnings: string[] = [];
  const warningItems: SaveWarningItem[] = [];
  const pushWarn = (item: SaveWarningItem) => {
    warnings.push(item.fallback);
    warningItems.push(item);
  };

  input.onProgress?.({ stage: "finalizing", percent: 78 });

  // 1. Countries
  for (const record of records(ID.countries, countryTombstones)) {
    const recId = record.key as number;
    if (recId > 0x00ffffff) hasHighCountryKeys = true;
    const fields = fieldMap(bytes, record, COUNTRY_FIELDS);
    const tag = reqDef(fields.get(ID.tag)?.value, "country tag");
    const statesField = fields.get(ID.ownedStates);
    const owned = statesField
      ? readScalarList(bytes, statesField)
          .map((id) => optHandleInt(id, "owned state ID"))
          .filter((id): id is number => id !== null)
      : [];
    const marketField = fields.get(ID.countryMarket);
    const marketId = marketField ? optHandleInt(marketField.value, "country market reference") : null;
    countries[recId] = {
      id: recId,
      tag,
      ownedStateIds: owned,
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
  }
  for (const tid of countryTombstones) {
    if (tid > 0x00ffffff) hasHighCountryKeys = true;
  }

  const countryOpt = (rawId: unknown): SaveCountrySnapshot | null =>
    resolveTableRef(countries, countryTombstones, hasHighCountryKeys, rawId, "country reference");

  // 2. Markets
  for (const record of records(ID.markets, marketTombstones)) {
    const recId = record.key as number;
    if (recId > 0x00ffffff) hasHighMarketKeys = true;
    const fields = fieldMap(bytes, record, MARKET_FIELDS);
    const owner = countryOpt(fields.get(ID.marketOwner)?.value);
    markets[recId] = {
      id: recId,
      ownerId: owner?.id ?? null,
      ownerTag: owner?.tag ?? null,
      countryIds: [],
      goods: null,
    };
  }
  for (const tid of marketTombstones) {
    if (tid > 0x00ffffff) hasHighMarketKeys = true;
  }

  let unknownCountryMarkets = 0;
  for (const country of Object.values(countries)) {
    if (country.marketId === null) {
      unknownCountryMarkets += 1;
      continue;
    }
    const market = resolveTableRef(
      markets,
      marketTombstones,
      hasHighMarketKeys,
      country.marketId,
      "country market reference",
    );
    if (market) {
      country.marketId = market.id;
      market.countryIds.push(country.id);
    } else {
      country.marketId = null;
      unknownCountryMarkets += 1;
    }
  }

  // 3. States
  let unknownIncorporation = 0;
  const stateProvinceIds = new Map<number, number[]>();
  for (const record of records(ID.states, stateTombstones)) {
    const recId = record.key as number;
    if (recId > 0x00ffffff) hasHighStateKeys = true;
    const fields = fieldMap(bytes, record, STATE_FIELDS);
    const owner = fields.has(ID.country) ? countryOpt(fields.get(ID.country)!.value) : null;
    const regionKey = reqDef(fields.get(ID.region)?.value, "state region key");
    const progressField = fields.get(ID.incorporationProgress);
    const progress = progressField ? progressField.value : null;
    const incorporationProgress =
      typeof progress === "number" && Number.isFinite(progress) && progress >= 0 && progress <= 1
        ? progress
        : null;
    if (!progressField) unknownIncorporation += 1;

    states[recId] = {
      id: recId,
      regionKey,
      ownerId: owner?.id ?? null,
      ownerTag: owner?.tag ?? null,
      controllerId: null,
      controllerTag: null,
      controllerIds: null,
      controlStatus: "unknown",
      incorporationProgress,
      incorporated: incorporationProgress === null ? null : incorporationProgress === 1,
      marketId: null,
      buildingIds: [],
      arableLand: null,
    };
    stateProvinceIds.set(recId, []);
  }
  for (const tid of stateTombstones) {
    if (tid > 0x00ffffff) hasHighStateKeys = true;
  }

  const stateOpt = (rawId: unknown, label = "state ID"): SaveStateSnapshot | null =>
    resolveTableRef(states, stateTombstones, hasHighStateKeys, rawId, label);

  // 4. Provinces & province-level controllers (best-effort; skipped cleanly if absent)
  if (roots.has(ID.provinces)) {
    for (const record of records(ID.provinces)) {
      const recId = record.key as number;
      const fields = fieldMap(bytes, record, PROVINCE_FIELDS);
      const stateField = fields.get(ID.provinceState);
      const resolvedState = stateField ? stateOpt(stateField.value, "province state ID") : null;
      const stateId = resolvedState?.id ?? null;
      provinces.set(recId, { id: recId, stateId, controllerId: null });
      if (stateId !== null && stateProvinceIds.has(stateId)) {
        stateProvinceIds.get(stateId)!.push(recId);
      }
    }

    if (roots.has(ID.provinceControl)) {
      const controlRecords = new Map<number, BinaryFieldEntry>();
      for (const record of records(ID.provinceControl, controlTombstones)) {
        const cid = record.key as number;
        if (cid > 0x00ffffff) hasHighControlKeys = true;
        controlRecords.set(cid, record);
      }
      for (const tid of controlTombstones) {
        if (tid > 0x00ffffff) hasHighControlKeys = true;
      }
      const controlRoot = rootField(bytes, roots.get(ID.provinceControl)!);
      const controlIndex = fieldMap(bytes, controlRoot, CONTROL_INDEX_FIELD).get(ID.controlIndex);
      if (controlIndex?.isBlock) {
        const provinceCount = provinces.size;
        for (const entry of binaryEntries(bytes, controlIndex.offset, controlIndex.end, true)) {
          if (entry.key === "0x02a4" && !entry.isBlock) continue;
          const country = countryOpt(entry.key);
          if (!country) continue;
          for (const rawRecId of readScalarList(bytes, entry)) {
            const recId = optHandleInt(rawRecId, "province control record ID");
            if (recId === null) continue;
            const rec =
              controlRecords.get(recId) ??
              (!hasHighControlKeys && (recId >>> 24) > 0 && !controlTombstones.has(recId & 0x00ffffff)
                ? controlRecords.get(recId & 0x00ffffff)
                : undefined);
            if (!rec) continue;
            const fields = fieldMap(bytes, rec, CONTROL_FIELDS);
            const inner = fieldMap(bytes, fields.get(ID.provinces), PROVINCE_RANGE_FIELDS).get(
              ID.provinces,
            );
            const ranges = inner ? readScalarList(bytes, inner) : [];
            for (let i = 0; i + 1 < ranges.length; i += 2) {
              const start = reqInt(ranges[i], "province range start");
              const span = reqInt(ranges[i + 1], "province range span");
              if (span + 1 > provinceCount) continue;
              const end = start + span;
              for (let pid = start; pid <= end; pid += 1) {
                const prov = provinces.get(pid);
                if (prov && prov.stateId !== null) prov.controllerId = country.id;
              }
            }
          }
        }
      }

      for (const state of Object.values(states)) {
        const pids = stateProvinceIds.get(state.id) || [];
        if (pids.length === 0) continue;
        const controllers = new Set<number>();
        for (const pid of pids) {
          const cid = provinces.get(pid)?.controllerId;
          if (cid !== null && cid !== undefined) controllers.add(cid);
        }
        if (controllers.size === 0) continue;
        state.controllerIds = [...controllers].sort((a, b) => a - b);
        if (state.controllerIds.length === 1) {
          const c = countries[state.controllerIds[0]];
          if (c) {
            state.controlStatus = "uniform";
            state.controllerId = c.id;
            state.controllerTag = c.tag;
            c.controlledStateIds.push(state.id);
          }
        } else {
          state.controlStatus = "split";
          for (const cid of state.controllerIds) {
            countries[cid]?.partiallyControlledStateIds.push(state.id);
          }
        }
      }
    }
  }

  // Hydrate ownedRegionKeys & incorporatedStates (resolving generation-packed state handles)
  for (const country of Object.values(countries)) {
    const normalizedStateIds: number[] = [];
    const seenStateIds = new Set<number>();
    const ownedRegions: string[] = [];
    const incIds: number[] = [];
    const incRegions: string[] = [];
    let complete = true;
    for (const rawSid of country.ownedStateIds) {
      const st = stateOpt(rawSid, "owned state ID");
      if (!st) continue;
      if (!seenStateIds.has(st.id)) {
        seenStateIds.add(st.id);
        normalizedStateIds.push(st.id);
      }
      ownedRegions.push(st.regionKey);
      if (st.incorporated === true) {
        incIds.push(st.id);
        incRegions.push(st.regionKey);
      } else if (st.incorporated === null) {
        complete = false;
      }
    }
    country.ownedStateIds = normalizedStateIds;
    country.ownedRegionKeys = Array.from(new Set(ownedRegions));
    if (complete) {
      country.incorporatedStateIds = incIds;
      country.incorporatedRegionKeys = Array.from(new Set(incRegions));
    }
  }

  // 5. Laws
  for (const record of records(ID.laws)) {
    const fields = fieldMap(bytes, record, LAW_FIELDS);
    if (fields.get(ID.active)?.value !== true) continue;
    const country = countryOpt(fields.get(ID.country)?.value);
    if (!country) continue;
    const law = reqDef(fields.get(ID.lawType)?.value, "law key");
    if (!country.laws.includes(law)) country.laws.push(law);
  }

  // 6. Technologies
  for (const record of records(ID.technologies)) {
    const fields = fieldMap(bytes, record, TECH_FIELDS);
    const country = countryOpt(fields.get(ID.country)?.value);
    if (!country) continue;
    country.technologies = Array.from(
      new Set(
        readScalarList(bytes, fields.get(ID.researched)).map((k) => reqDef(k, "technology key")),
      ),
    );
  }

  // 7. Buildings
  for (const record of records(ID.buildings, buildingTombstones)) {
    const recId = record.key as number;
    if (recId > 0x00ffffff) hasHighBuildingKeys = true;
    const fields = fieldMap(bytes, record, BUILDING_FIELDS);
    const levels = reqInt(fields.get(ID.buildingLevels)?.value, "building levels");
    const rawRef = fields.get(ID.buildingState)?.value;
    const resolvedState = stateOpt(rawRef, "building state ID");
    const stateId = resolvedState?.id ?? null;
    const methodsField = fields.get(ID.productionMethods);
    const productionMethods = methodsField
      ? Array.from(
          new Set(
            readScalarList(bytes, methodsField).map((k) => reqDef(k, "production method key")),
          ),
        )
      : null;

    buildings[recId] = {
      id: recId,
      key: reqDef(fields.get(ID.buildingType)?.value, "building key"),
      stateId,
      levels,
      productionMethods,
    };
    if (resolvedState) {
      resolvedState.buildingIds.push(recId);
    }
  }
  for (const tid of buildingTombstones) {
    if (tid > 0x00ffffff) hasHighBuildingKeys = true;
  }

  // 8. Companies
  for (const record of records(ID.companies)) {
    const recId = record.key as number;
    const fields = fieldMap(bytes, record, COMPANY_FIELDS);
    const country = countryOpt(fields.get(ID.country)?.value);
    if (!country) continue;
    const hqBuilding = resolveTableRef(
      buildings,
      buildingTombstones,
      hasHighBuildingKeys,
      fields.get(ID.headquartersBuilding)?.value,
      "hq building ID",
    );
    const hqBuildingId = hqBuilding?.id ?? optHandleInt(fields.get(ID.headquartersBuilding)?.value, "hq building ID");
    const hqStateId = hqBuilding?.stateId ?? null;
    const rawHqRegion = fields.get(ID.headquartersRegion)?.value;
    const hqRegionKey =
      typeof rawHqRegion === "string" && /^[A-Za-z][A-Za-z0-9_-]*$/.test(rawHqRegion)
        ? rawHqRegion
        : hqStateId !== null
          ? states[hqStateId]?.regionKey ?? null
          : null;
    companies.push({
      id: recId,
      key: reqDef(fields.get(ID.companyType)?.value, "company key"),
      countryId: country.id,
      countryTag: country.tag,
      headquartersRegionKey: hqRegionKey,
      headquartersBuildingId: hqBuildingId,
      headquartersBuildingKey: hqBuilding?.key ?? null,
      headquartersStateId: hqStateId,
      prosperity: null,
    });
    country.companyIds.push(recId);
  }

  // 9. Players
  const players: SavePlayerCandidate[] = [];
  for (const record of records(ID.players)) {
    const recId = record.key as number;
    const fields = fieldMap(bytes, record, PLAYER_FIELDS);
    const country = countryOpt(fields.get(ID.country)?.value);
    if (!country) continue;
    players.push({ id: recId, countryId: country.id, countryTag: country.tag });
  }

  let defaultCountryId: number | null = null;
  if (players.length === 1) {
    defaultCountryId = players[0].countryId;
  } else if (players.length > 1) {
    defaultCountryId = players[0].countryId;
    pushWarn({
      code: "MULTIPLE_PLAYERS",
      fallback: "Multiple player records detected; you can switch the active country in the status bar.",
    });
  } else {
    const sorted = Object.values(countries).sort(
      (a, b) => b.ownedStateIds.length - a.ownedStateIds.length,
    );
    defaultCountryId = sorted[0]?.id ?? null;
  }

  if (unknownCountryMarkets > 0) {
    pushWarn({
      code: "UNKNOWN_COUNTRY_MARKETS",
      args: { count: unknownCountryMarkets },
      fallback: `${unknownCountryMarkets} countries have no explicit market reference.`,
    });
  }
  if (unknownIncorporation > 0) {
    pushWarn({
      code: "UNKNOWN_INCORPORATION",
      args: { count: unknownIncorporation },
      fallback: `${unknownIncorporation} states omit explicit incorporation progress (typically unincorporated).`,
    });
  }
  pushWarn({
    code: "BINARY_NO_LIVE_PRICES",
    fallback: "Binary 1.15.3 reader does not decode live market prices; market price offsets default to 0%.",
  });

  const entityKeysForModDetect = [
    ...Object.values(buildings).map((b) => b.key),
    ...companies.map((c) => c.key),
    ...Object.values(countries).flatMap((c) => c.laws),
  ];
  const modHint = detectSaveModHint({
    rawMetaStrings: metadata.metaStrings,
    entityKeys: entityKeysForModDetect,
  });

  input.onProgress?.({ stage: "finalizing", percent: 98 });

  return {
    schemaVersion: 2,
    id: `save_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    importedAt: Date.now(),
    source: {
      fileName: input.fileName,
      fileSizeBytes: input.fileSizeBytes,
      format: input.format,
      gameVersion: metadata.gameVersion,
      countryName: metadata.countryName,
      isModded: modHint.recommendedSiteId ? true : null,
    },
    date: metadata.date,
    players,
    defaultCountryId,
    countries,
    states,
    buildings,
    companies,
    markets,
    modHint,
    report: {
      parserMode: "binary-115",
      elapsedMs: Math.max(1, Math.round(performance.now() - t0)),
      fileSizeBytes: input.fileSizeBytes,
      gamestateBytes: bytes.byteLength,
      skippedColdBlocks,
      supportedSections: [
        "playerCountry",
        "countries",
        "ownedStates",
        "stateRegionKeys",
        "laws",
        "technologies",
        "companies",
        "companyHeadquarters",
        "buildings",
        "buildingLevels",
        "productionMethods",
        "stateIncorporationProgress",
        "incorporatedStates",
        "marketInstances",
        "marketOwners",
        "explicitCountryMarkets",
        "stateControlSummary",
      ],
      unsupportedSections: [
        "marketEconomics",
        "stateMarkets",
        "companyEconomics",
        "militaryFormations",
        "population",
      ],
      warnings,
      warningItems,
      unknownEntities: createEmptyUnknownEntities(),
    },
  };
}
