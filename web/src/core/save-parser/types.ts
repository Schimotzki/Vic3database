import type { SiteId } from "../types";

export type SaveFormatKind =
  | "text"
  | "zip_text_split"
  | "zip_text_all"
  | "binary"
  | "zip_binary_split"
  | "zip_binary_all"
  | "unknown";

export type SaveParserMode = "text-stream" | "binary-115" | "wasm-plugin";

export type SaveParseErrorCode =
  | "BINARY_UNSUPPORTED"
  | "INVALID_HEADER"
  | "CORRUPT_ARCHIVE"
  | "FILE_TOO_LARGE"
  | "PARSE_FAILED"
  | "CANCELLED";

export interface SaveHeaderInfo {
  format: SaveFormatKind;
  savVersion: string | null;
  typeCode: string | null;
  metaLength: number;
  headerByteLength: number;
  zipOffset: number | null;
  isBinary: boolean;
  isCompressed: boolean;
}

export interface SaveSourceMeta {
  fileName: string;
  fileSizeBytes: number;
  format: SaveFormatKind;
  gameVersion: string;
  countryName: string | null;
  isModded: boolean | null;
}

export interface SaveMilitarySummary {
  armyFormations: number;
  navyFormations: number;
  armyUnits: number;
  navyUnits: number;
}

export interface SaveCountrySnapshot {
  id: number;
  tag: string;
  ownedStateIds: number[];
  ownedRegionKeys: string[];
  incorporatedStateIds: number[] | null;
  incorporatedRegionKeys: string[] | null;
  controlledStateIds: number[];
  partiallyControlledStateIds: number[];
  laws: string[];
  technologies: string[] | null;
  marketId: number | null;
  companyIds: number[];
  militarySummary: SaveMilitarySummary | null;
}

export interface SaveStateSnapshot {
  id: number;
  regionKey: string;
  ownerId: number | null;
  ownerTag: string | null;
  controllerId: number | null;
  controllerTag: string | null;
  controllerIds: number[] | null;
  controlStatus: "uniform" | "split" | "unknown";
  incorporationProgress: number | null;
  incorporated: boolean | null;
  marketId: number | null;
  buildingIds: number[];
  arableLand: number | null;
  population?: number | null;
  literacy?: number | null;
}

export interface SaveBuildingSnapshot {
  id: number;
  key: string;
  stateId: number | null;
  levels: number;
  productionMethods: string[] | null;
}

export interface SaveCompanySnapshot {
  id: number;
  key: string;
  countryId: number;
  countryTag: string;
  headquartersRegionKey: string | null;
  headquartersBuildingId: number | null;
  headquartersBuildingKey: string | null;
  headquartersStateId: number | null;
  prosperity: number | null;
}

export interface SaveMarketGoodSnapshot {
  goodKey: string;
  price: number | null;
  basePrice: number | null;
  priceOffsetPct: number | null;
  buyOrders: number | null;
  sellOrders: number | null;
}

export interface SaveMarketSnapshot {
  id: number;
  ownerId: number | null;
  ownerTag: string | null;
  countryIds: number[];
  goods: Record<string, SaveMarketGoodSnapshot> | null;
}

export interface SavePlayerCandidate {
  id: number;
  countryId: number;
  countryTag: string;
}

export interface SaveModHint {
  detectedMods: string[];
  recommendedSiteId: SiteId | null;
  matchedReasons: string[];
}

export interface SaveUnknownEntities {
  buildings: string[];
  nonProductiveBuildings: string[];
  productionMethods: string[];
  companies: string[];
  technologies: string[];
  laws: string[];
  regions: string[];
  goods: string[];
}

export type SaveWarningCode =
  | "MULTIPLE_PLAYERS"
  | "MISSING_COUNTRY_MANAGER"
  | "MISSING_STATES"
  | "UNKNOWN_COUNTRY_MARKETS"
  | "UNKNOWN_INCORPORATION"
  | "BINARY_NO_LIVE_PRICES";

export interface SaveWarningItem {
  code: SaveWarningCode;
  args?: Record<string, string | number>;
  fallback: string;
}

export interface SaveImportReport {
  parserMode: SaveParserMode;
  elapsedMs: number;
  fileSizeBytes: number;
  gamestateBytes: number;
  skippedColdBlocks: string[];
  supportedSections: string[];
  unsupportedSections: string[];
  warnings: string[];
  warningItems?: SaveWarningItem[];
  unknownEntities: SaveUnknownEntities;
}

export interface SaveSnapshot {
  schemaVersion: 2;
  id: string;
  importedAt: number;
  source: SaveSourceMeta;
  date: string;
  players: SavePlayerCandidate[];
  defaultCountryId: number | null;
  countries: Record<number, SaveCountrySnapshot>;
  states: Record<number, SaveStateSnapshot>;
  buildings: Record<number, SaveBuildingSnapshot>;
  companies: SaveCompanySnapshot[];
  markets: Record<number, SaveMarketSnapshot>;
  modHint: SaveModHint;
  report: SaveImportReport;
}

export interface SaveParseProgress {
  stage: "reading" | "extracting" | "parsing" | "finalizing";
  percent: number;
  detail?: string;
}

export interface SaveParseErrorPayload {
  code: SaveParseErrorCode;
  message: string;
  format?: SaveFormatKind;
  gameVersion?: string | null;
  details?: string[];
}

export class SaveParseError extends Error {
  readonly code: SaveParseErrorCode;
  readonly format?: SaveFormatKind;
  readonly gameVersion?: string | null;
  readonly details?: string[];

  constructor(payload: SaveParseErrorPayload) {
    super(payload.message);
    this.name = "SaveParseError";
    this.code = payload.code;
    this.format = payload.format;
    this.gameVersion = payload.gameVersion;
    this.details = payload.details;
  }

  toPayload(): SaveParseErrorPayload {
    return {
      code: this.code,
      message: this.message,
      format: this.format,
      gameVersion: this.gameVersion,
      details: this.details,
    };
  }
}

/**
 * Extension point reserved for Milestone 4 Phase 2 (Rust + jomini WASM decoder).
 * Registered plugins are queried before falling back to BINARY_UNSUPPORTED.
 */
export interface SaveBinaryDecoderPlugin {
  readonly name: string;
  supportsVersion(gameVersion: string): boolean;
  decode(input: {
    metaBytes: Uint8Array | null;
    gamestateBytes: Uint8Array;
    header: SaveHeaderInfo;
    fileName: string;
    fileSizeBytes: number;
  }): Promise<SaveSnapshot> | SaveSnapshot;
}

export interface SaveKnownEntitySets {
  buildings?: ReadonlySet<string>;
  productionMethods?: ReadonlySet<string>;
  companies?: ReadonlySet<string>;
  technologies?: ReadonlySet<string>;
  laws?: ReadonlySet<string>;
  regions?: ReadonlySet<string>;
  goods?: ReadonlySet<string>;
}

export function createEmptyUnknownEntities(): SaveUnknownEntities {
  return {
    buildings: [],
    nonProductiveBuildings: [],
    productionMethods: [],
    companies: [],
    technologies: [],
    laws: [],
    regions: [],
    goods: [],
  };
}
