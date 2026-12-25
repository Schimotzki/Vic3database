import { isChineseLocale } from "../locales-config";
import type {
  BuildingGroupRecord,
  BuildingRecord,
  CompanyRecord,
  CountryRecord,
  GoodRecord,
  Locale,
  NeedsDatasetSnapshot,
  ProductionMethodGroupRecord,
  ProductionMethodRecord,
  StateRegionRecord,
  StateTraitRecord,
  TechnologyRecord,
} from "../types";
import { entityText, formatNumber, type I18nRuntime, tLocale, translate } from "../i18n";
import type { XlsxSheetInput } from "../export/xlsx-exporter";
import { loadEconomyEngine, type BuildingMetricsResult, type EconomyCalcApi } from "./economy-engine";
import { normalizeNeedsSnapshot } from "./economy-boards-engine";
import { POP_STRATA_DEFAULT_BY_KEY } from "./pop-qualifications-engine";

export interface PlannerEntry {
  id: string;
  buildingKey: string;
  level: number;
  methodKeys: string[];
  localThroughput: number;
  localOutputBonus: number;
  localEmployeeBonus: number;
  locked: boolean;
  isAutoSubsistence?: boolean;
}

export interface PlannerCompanyThroughputConfig {
  companyKey: string;
  useAutoBonus: boolean;
  bonusPct: number | null;
  ownershipPct: number;
  selectedExtensions: string[];
}

export type PlannerAutomationPreset = "keep" | "off" | "era";
export type PlannerStateTraitsMode = "auto" | "on" | "off";
export type PlannerEntriesSortBy = "order" | "gdp" | "level" | "employment";
export type PlannerEfficiencySortBy = "gdp" | "gdpPer100Cp" | "productivity" | "employment";
export type PlannerGoodsFilter = "all" | "deficit" | "surplus";
export type PlannerAddGridMode = "square" | "grid";

export type PlannerPriceMode = "fixed" | "supply_demand";

export interface PlannerState {
  entries: PlannerEntry[];
  globalThroughput: number;
  globalOutputBonus: number;
  globalEmployeeBonus: number;
  economyOfScaleCap: number;
  selectedStateKeys: string[];
  priceOffsets: Record<string, number>;
  /** 2.0 Market pricing mode: fixed baseline/manual offsets vs simulated ±75% supply-demand equilibrium */
  priceMode?: PlannerPriceMode;
  /** 2.0 Base average wealth level (SoL) used to estimate Pop Needs domestic demand (default 15) */
  popWealthLevel?: number;
  /** 2.0 Whether simulated supply-demand prices also factor in Pop Needs domestic demand */
  includePopNeedsInPrice?: boolean;
  avgWeeklyWage: number;
  producerOverrides: Record<string, string>;
  importedCompanyKeys: string[];
  importedCompanyExtensions: Record<string, string[]>;
  importedCountryTag: string;
  techEraPreset: string;
  automationPreset: PlannerAutomationPreset;
  activeDecrees: string[];
  decreeTier: 20 | 25;
  countryRank: string;
  prestigeRank: number;
  activePrinciples: string[];
  companyThroughputConfigs: PlannerCompanyThroughputConfig[];
  companyProsperityKeys: string[];
  activeTechnologyKeys: string[];
  applyStateTraitsMode: PlannerStateTraitsMode;
  includeAutoSubsistence: boolean;
}

export interface PlannerThroughputModifiers {
  activeDecrees: string[];
  decreeTier: 20 | 25;
  countryRank: string;
  prestigeRank: number;
  rankedCountryCount: number;
  activePrinciples: string[];
  companyThroughputConfigs: PlannerCompanyThroughputConfig[];
  companyProsperityKeys: string[];
  companyByKey: Map<string, CompanyRecord>;
  selectedStateRegions: StateRegionRecord[];
  applyStateTraits: boolean;
  activeTechnologyKeys: string[];
  technologyByKey: Map<string, TechnologyRecord>;
}

export interface PlannerRowResult {
  entry: PlannerEntry;
  building: BuildingRecord;
  metrics: BuildingMetricsResult & {
    pureConsumptionWeeklyExpense: number;
    goodOutputMults?: Record<string, number>;
    goodOutputSources?: Record<string, string[]>;
    byproducts?: Record<string, number>;
  };
}

export interface PlannerGoodBalanceRow {
  goodKey: string;
  good: GoodRecord | null;
  input: number;
  output: number;
  net: number;
  basePrice: number;
  effectivePrice: number;
  netValue: number;
  isLocal: boolean;
  fixedPrice: boolean;
  category: string;
}

export interface PlannerPopEmploymentRow {
  popKey: string;
  count: number;
  share: number;
  isHighQualification: boolean;
}

export interface PlannerPlanTotals {
  annualGdp: number;
  weeklyOutputValue: number;
  weeklyInputValue: number;
  productiveWeeklyInputValue: number;
  productiveWeeklyNet: number;
  weeklyNetValue: number;
  pureConsumptionWeeklyExpense: number;
  totalEmployment: number;
  productiveEmployment: number;
  governmentEmployment: number;
  governmentWeeklyWage: number;
  governmentWeeklyTotalExpense: number;
  overallWeeklyBalance: number | null;
  highQualificationCount: number;
  highQualificationShare: number;
  totalConstructionPoints: number;
  gdpPer100Construction: number | null;
  gdpPerCapita: number | null;
  averageProductivity: number | null;
  overallProductivity: number | null;
  estimatedWeeklyProfit: number | null;
  totalConstructionOutput: number;
  estimatedConstructionWeeks: number | null;
  totalStateConstructionMult: number;
  totalInfrastructure: number;
  totalInfrastructureUsage: number;
  stateBaseInfrastructure: number;
  stateInfrastructureMult: number;
  totalInfrastructureSupply: number;
  netInfrastructure: number;
  totalPollution: number;
  totalBureaucracy: number;
  totalInnovation: number;
  totalMinting: number;
  totalPrestige: number;
}

export interface PlannerPlanSummary {
  rows: PlannerRowResult[];
  goodsBalance: PlannerGoodBalanceRow[];
  employmentByPop: PlannerPopEmploymentRow[];
  totals: PlannerPlanTotals;
}

export interface PlannerProducerCandidate {
  routeId: string;
  buildingKey: string;
  building: BuildingRecord;
  defaultMethodKeys: string[];
  switchedMethodKey?: string;
  netPerLevel: number;
  availableInStates?: boolean;
}

export interface PlannerLeontiefAddition {
  varKey?: string;
  buildingKey: string;
  building: BuildingRecord;
  methodKeys: string[];
  exactDelta: number;
  roundedDelta: number;
  currentLevel: number;
  targetLevelExact: number;
  targetLevelRounded: number;
  availableInStates?: boolean;
  reasonGoods: string[];
}

export interface PlannerUnresolvedDeficit {
  goodKey: string;
  deficit: number;
  reason: string;
}

export interface PlannerLeontiefResult {
  balanced: boolean;
  alreadyBalanced: boolean;
  additions: PlannerLeontiefAddition[];
  unresolvedDeficits: PlannerUnresolvedDeficit[];
  warnings: string[];
  iterations: number;
  previewRoundedTotals?: PlannerPlanTotals;
  previewRoundedDeficits?: PlannerUnresolvedDeficit[];
}

export interface PlannerResourceCheckRow {
  kind: string;
  buildingKey: string;
  used: number;
  limit: number;
  status: "ok" | "tight" | "over" | "unavailable";
}

export interface PlannerAvailableResourceRow {
  buildingKey: string;
  used: number;
  limit: number;
  remaining: number;
  status: "ok" | "tight" | "over";
  isDiscoverable: boolean;
}

export interface PlannerStateConstraints {
  stateCount: number;
  population: number;
  estimatedWorkforceCap: number;
  totalEmployment: number;
  populationStatus: "ok" | "tight" | "over";
  arableLand: number;
  arableUsed: number;
  arableStatus: "ok" | "tight" | "over";
  arableUnsupported: string[];
  availableArableBuildings: string[];
  availableResources: PlannerAvailableResourceRow[];
  resourceChecks: PlannerResourceCheckRow[];
  traits: StateTraitRecord[];
  hasViolation: boolean;
}

export interface PlannerAutoSubsistenceSummary {
  arableLand: number;
  arableUsed: number;
  arableFree: number;
  entries: PlannerEntry[];
  summary: PlannerPlanSummary | null;
}

export interface PlannerRailwayPlan {
  levelsNeeded: number;
  buildingKey: string;
  methodKeys: string[];
  netInfraPerLevel: number;
}

export interface PlannerCompanyProsperityMod {
  kind: "building" | "group" | "good_output" | "building_employee" | "group_employee";
  target: string;
  valuePct: number;
}

export interface PlannerCompareSnapshot {
  label: string;
  state: PlannerState;
  totals: PlannerPlanTotals;
}

export interface IndustryPlannerCalcApi extends EconomyCalcApi {
  DEFAULT_RANKED_COUNTRY_COUNT: number;
  NON_BALANCED_GOODS: Set<string>;
  PURE_SUBSISTENCE_GROUPS: Set<string>;
  SUBSISTENCE_BUILDING_GROUPS: Set<string>;
  isSpecialPlannerBuilding(building: BuildingRecord): boolean;
  computeCountryCompanyThroughputPct(args: {
    prestigeRank: number;
    activePrinciples: string[];
    rankedCountryCount?: number;
  }): {
    totalPct: number;
    basePct: number;
    rankPct: number;
    principlePct: number;
    rankedCountryCount: number;
  };
  effectiveEconomyOfScaleCap(economyOfScaleCap: number, throughputModifiers: unknown): number;
  extractStateTraitThroughputModifiers(regions: StateRegionRecord[]): unknown[];
  extractStateTraitGoodOutputModifiers(regions: StateRegionRecord[]): unknown[];
  extractStateTraitEmployeeModifiers(regions: StateRegionRecord[]): unknown[];
  extractStateTraitInfraAndConstructionModifiers(regions: StateRegionRecord[]): unknown[];
  extractCompanyProsperityThroughputModifiers(company: CompanyRecord | null | undefined): PlannerCompanyProsperityMod[];
  classifyProductionMethodGroup(
    groupKey: string,
    index: number,
    pmGroupByKey: Map<string, ProductionMethodGroupRecord>,
    pmByKey: Map<string, ProductionMethodRecord>,
  ): string;
  defaultMethodsForBuilding(
    building: BuildingRecord,
    pmGroupByKey: Map<string, ProductionMethodGroupRecord>,
    pmByKey: Map<string, ProductionMethodRecord>,
    techEraMax?: number | null,
    technologyByKey?: Map<string, TechnologyRecord> | null,
    options?: { scope?: string; activePrinciples?: string[] },
  ): string[];
  applyTechEraPresetToEntry(args: {
    building: BuildingRecord;
    currentMethodKeys: string[];
    techEraMax: number | null;
    automationMode: PlannerAutomationPreset;
    productionMethodGroupByKey: Map<string, ProductionMethodGroupRecord>;
    productionMethodByKey: Map<string, ProductionMethodRecord>;
    technologyByKey?: Map<string, TechnologyRecord> | null;
    activePrinciples?: string[];
  }): string[];
  computePlanSummary(args: Record<string, unknown>): PlannerPlanSummary;
  buildGoodProducerCatalog(args: Record<string, unknown>): Map<string, PlannerProducerCandidate[]>;
  solveLeontiefUpstream(args: Record<string, unknown>): PlannerLeontiefResult;
  applyAdditionsToEntries(
    entries: PlannerEntry[],
    additions: PlannerLeontiefAddition[],
    useRounded?: boolean,
  ): PlannerEntry[];
  computeSingleGoodTopUp(args: Record<string, unknown>): {
    addition: PlannerLeontiefAddition;
    entries: PlannerEntry[];
  } | null;
  computeRailwayLevelsForInfraDeficit(args: Record<string, unknown>): PlannerRailwayPlan | null;
  evaluateStateConstraints(args: {
    entries: PlannerEntry[];
    stateRegionsSelected: StateRegionRecord[];
    buildingByKey: Map<string, BuildingRecord>;
    totalEmployment: number;
  }): PlannerStateConstraints | null;
  computeAutoSubsistenceSummary(args: Record<string, unknown>): PlannerAutoSubsistenceSummary;
  encodePlannerStateToQuery(
    plannerState: PlannerState | Record<string, unknown> | object,
    ctx: {
      buildingByKey: Map<string, BuildingRecord>;
      productionMethodGroupByKey: Map<string, ProductionMethodGroupRecord>;
      productionMethodByKey: Map<string, ProductionMethodRecord>;
    },
  ): URLSearchParams;
  decodePlannerQuery(
    query: URLSearchParams | string,
    ctx: {
      buildingByKey: Map<string, BuildingRecord>;
      productionMethodGroupByKey: Map<string, ProductionMethodGroupRecord>;
      productionMethodByKey: Map<string, ProductionMethodRecord>;
      stateRegionByKey?: Map<string, StateRegionRecord> | null;
      goodByKey?: Map<string, GoodRecord> | null;
      technologyByKey?: Map<string, TechnologyRecord> | null;
    },
  ): PlannerState | null;
}

export async function loadIndustryPlannerEngine(): Promise<IndustryPlannerCalcApi> {
  const api = await loadEconomyEngine();
  return api as IndustryPlannerCalcApi;
}

export interface PlannerPresetItem {
  buildingKey: string;
  level: number;
  preferredMethods: string[];
  locked: boolean;
}

export interface PlannerPresetDef {
  id: string;
  labelZh: string;
  labelEn: string;
  items: PlannerPresetItem[];
}

export const PLANNER_PRESETS: readonly PlannerPresetDef[] = Object.freeze([
  {
    id: "ironConstruction",
    labelZh: "铁架建造起步",
    labelEn: "Iron-Frame Construction",
    items: [
      {
        buildingKey: "building_construction_sector",
        level: 20,
        preferredMethods: ["pm_iron_frame_buildings"],
        locked: true,
      },
    ],
  },
  {
    id: "steelHeavy",
    labelZh: "钢架重工业链",
    labelEn: "Steel Heavy Industry",
    items: [
      {
        buildingKey: "building_construction_sector",
        level: 10,
        preferredMethods: ["pm_steel_frame_buildings"],
        locked: true,
      },
      {
        buildingKey: "building_steel_mill",
        level: 10,
        preferredMethods: ["pm_bessemer_process"],
        locked: false,
      },
      {
        buildingKey: "building_tooling_workshop",
        level: 10,
        preferredMethods: ["pm_steel"],
        locked: false,
      },
      {
        buildingKey: "building_motor_industry",
        level: 10,
        preferredMethods: [],
        locked: false,
      },
    ],
  },
  {
    id: "electricModern",
    labelZh: "电气化现代工业",
    labelEn: "Electrified Modern Industry",
    items: [
      { buildingKey: "building_automotive_industry", level: 10, preferredMethods: [], locked: false },
      { buildingKey: "building_electrics_industry", level: 10, preferredMethods: [], locked: false },
      { buildingKey: "building_power_plant", level: 5, preferredMethods: [], locked: false },
      { buildingKey: "building_railway", level: 5, preferredMethods: [], locked: false },
    ],
  },
]);

/**
 * Strictly aligned with Victoria 3 official `concepts_l_simp_chinese.yml` country ranks.
 */
export const OFFICIAL_COUNTRY_RANK_LABELS: Record<string, { zh: string; en: string }> = Object.freeze({
  great_power: { zh: "列强", en: "Great Power" },
  major_power: { zh: "主要政权", en: "Major Power" },
  minor_power: { zh: "次要政权", en: "Minor Power" },
  insignificant_power: { zh: "弱小政权", en: "Insignificant Power" },
  unrecognized_major_power: { zh: "未受认可的主要政权", en: "Unrecognized Major Power" },
  unrecognized_regional_power: { zh: "未受认可的区域政权", en: "Unrecognized Regional Power" },
  unrecognized_power: { zh: "未受认可国家", en: "Unrecognized Power" },
});

export const PLANNER_PRINCIPLE_META: Record<
  string,
  { zh: string; en: string; descZh: string; descEn: string }
> = Object.freeze({
  companies: {
    zh: "公司",
    en: "Companies",
    descZh: "公司自身吞吐 +10%（1~3级）",
    descEn: "Company throughput +10% (Tier 1–3)",
  },
  internal_trade: {
    zh: "内部贸易",
    en: "Internal Trade",
    descZh: "公司 +5% · 港口 +10% · 基建 +10%",
    descEn: "Company +5% · Ports +10% · Infra +10%",
  },
  transport: {
    zh: "交通基础设施",
    en: "Transport",
    descZh: "规模上限 +10%（非 0 时）· 港口 +20% · 铁路原则 PM",
    descEn: "EoS cap +10% (if >0) · Ports +20% · Railway PM",
  },
  food_standardization: {
    zh: "食品标准化",
    en: "Food Standardization",
    descZh: "农业吞吐 +10% · 解锁食品厂原则 3 PM",
    descEn: "Agriculture +10% · Unlocks Tier 3 Food PM",
  },
  military_industry: {
    zh: "军工业",
    en: "Military Industry",
    descZh: "军工与汽车/造船吞吐 +10%",
    descEn: "Arms, Automotive & Shipyards +10%",
  },
  construction: {
    zh: "建造",
    en: "Construction",
    descZh: "州建造效率 +10% · 建造部门基建消耗 -75%",
    descEn: "State Construction +10% · Construction Sector infra -75%",
  },
});

export const PLANNER_DECREE_META: readonly {
  id: string;
  zh: string;
  en: string;
  scopeZh: string;
  scopeEn: string;
}[] = Object.freeze([
  {
    id: "manufacturing",
    zh: "鼓励制造业",
    en: "Encourage Manufacturing Industry",
    scopeZh: "工业（轻/重/军工）",
    scopeEn: "Light, Heavy & Military Industry",
  },
  {
    id: "agriculture",
    zh: "鼓励农业",
    en: "Encourage Agricultural Industry",
    scopeZh: "农业/种植园/畜牧",
    scopeEn: "Farms, Plantations & Ranches",
  },
  {
    id: "resources",
    zh: "鼓励资源开采",
    en: "Encourage Resource Industry",
    scopeZh: "矿/林/渔/鲸/油/胶",
    scopeEn: "Mines, Logging, Fishing, Oil & Rubber",
  },
]);

export const PLANNER_GROUP_DISPLAY_ORDER: Record<string, number> = Object.freeze({
  industry: 1,
  infrastructure: 2,
  resources: 3,
  agriculture: 4,
});

export function createEmptyPlannerState(): PlannerState {
  return {
    entries: [],
    globalThroughput: 0,
    globalOutputBonus: 0,
    globalEmployeeBonus: 0,
    economyOfScaleCap: 20,
    selectedStateKeys: [],
    priceOffsets: {},
    priceMode: "fixed",
    popWealthLevel: 15,
    includePopNeedsInPrice: false,
    avgWeeklyWage: 0,
    producerOverrides: {},
    importedCompanyKeys: [],
    importedCompanyExtensions: {},
    importedCountryTag: "",
    techEraPreset: "",
    automationPreset: "keep",
    activeDecrees: [],
    decreeTier: 20,
    countryRank: "great_power",
    prestigeRank: 1,
    activePrinciples: [],
    companyThroughputConfigs: [],
    companyProsperityKeys: [],
    activeTechnologyKeys: [],
    applyStateTraitsMode: "auto",
    includeAutoSubsistence: false,
  };
}

export function createPlannerEntry(params: {
  calc: IndustryPlannerCalcApi;
  building: BuildingRecord;
  level?: number;
  customMethods?: string[] | null;
  localThroughput?: number;
  localOutputBonus?: number;
  localEmployeeBonus?: number;
  locked?: boolean;
  seq: number;
  techEraPreset?: string;
  automationPreset?: PlannerAutomationPreset;
  activePrinciples?: string[];
  pmGroupByKey: Map<string, ProductionMethodGroupRecord>;
  pmByKey: Map<string, ProductionMethodRecord>;
  technologyByKey?: Map<string, TechnologyRecord> | null;
}): PlannerEntry {
  const {
    calc,
    building,
    level = 1,
    customMethods = null,
    localThroughput = 0,
    localOutputBonus = 0,
    localEmployeeBonus = 0,
    locked = false,
    seq,
    techEraPreset = "",
    automationPreset = "keep",
    activePrinciples = [],
    pmGroupByKey,
    pmByKey,
    technologyByKey = null,
  } = params;

  const eraMax = techEraPreset ? Number(techEraPreset) : null;
  let methodKeys: string[];
  if (customMethods && customMethods.length > 0) {
    methodKeys = calc.normalizeMethodKeysForBuilding(building, customMethods, pmGroupByKey);
  } else {
    const base = calc.defaultMethodsForBuilding(
      building,
      pmGroupByKey,
      pmByKey,
      eraMax,
      technologyByKey,
      { scope: "base_only", activePrinciples },
    );
    methodKeys = calc.applyTechEraPresetToEntry({
      building,
      currentMethodKeys: base,
      techEraMax: eraMax,
      automationMode: automationPreset,
      productionMethodGroupByKey: pmGroupByKey,
      productionMethodByKey: pmByKey,
      technologyByKey,
      activePrinciples,
    });
  }

  return {
    id: `planner_${building.key}_${seq}`,
    buildingKey: building.key,
    level: Math.max(0.01, Number(level) || 1),
    methodKeys,
    localThroughput: Number(localThroughput) || 0,
    localOutputBonus: Number(localOutputBonus) || 0,
    localEmployeeBonus: calc.normalizeEmployeeBonusPct(localEmployeeBonus),
    locked: Boolean(locked),
  };
}

export function buildPresetEntries(params: {
  calc: IndustryPlannerCalcApi;
  presetId: string;
  buildings: BuildingRecord[];
  buildingByKey: Map<string, BuildingRecord>;
  pmGroupByKey: Map<string, ProductionMethodGroupRecord>;
  pmByKey: Map<string, ProductionMethodRecord>;
  activePrinciples?: string[];
  startSeq?: number;
}): { entries: PlannerEntry[]; nextSeq: number } {
  const {
    calc,
    presetId,
    buildings,
    buildingByKey,
    pmGroupByKey,
    pmByKey,
    activePrinciples = [],
    startSeq = 1,
  } = params;
  const preset = PLANNER_PRESETS.find((item) => item.id === presetId) ?? PLANNER_PRESETS[0];
  const entries: PlannerEntry[] = [];
  let seq = startSeq;

  for (const spec of preset.items) {
    const building = buildingByKey.get(spec.buildingKey);
    if (!building) continue;
    let methods = calc.defaultMethodsForBuilding(building, pmGroupByKey, pmByKey, null, null, {
      activePrinciples,
    });
    if (spec.preferredMethods.length > 0) {
      const prefSet = new Set(spec.preferredMethods);
      methods = (building.production_method_group_keys || [])
        .map((gk, idx) => {
          const opts = pmGroupByKey.get(gk)?.production_method_keys || [];
          return opts.find((mk) => prefSet.has(mk)) || methods[idx] || opts[0];
        })
        .filter((mk): mk is string => Boolean(mk));
    }
    entries.push(
      createPlannerEntry({
        calc,
        building,
        level: spec.level,
        customMethods: methods,
        locked: spec.locked,
        seq,
        activePrinciples,
        pmGroupByKey,
        pmByKey,
      }),
    );
    seq += 1;
  }

  if (entries.length === 0) {
    const fallbackPool = buildings.filter(
      (b) => !calc.isExcludedPlannerBuilding(b) && !calc.isSpecialPlannerBuilding(b),
    );
    const preferred = fallbackPool.filter((b) =>
      ["industry", "infrastructure", "resources"].includes(b.board_group?.key || ""),
    );
    for (const fb of (preferred.length ? preferred : fallbackPool).slice(0, 2)) {
      entries.push(
        createPlannerEntry({
          calc,
          building: fb,
          level: 5,
          seq,
          activePrinciples,
          pmGroupByKey,
          pmByKey,
        }),
      );
      seq += 1;
    }
  }

  return { entries, nextSeq: seq };
}

export function shouldApplyPlannerStateTraits(
  mode: PlannerStateTraitsMode,
  selectedRegions: StateRegionRecord[],
): boolean {
  if (!selectedRegions.length) return false;
  if (mode === "on") return true;
  if (mode === "off") return false;
  return selectedRegions.length === 1;
}

export function countRankedCountries(
  countries: CountryRecord[],
  fallbackCount = 291,
): number {
  let count = 0;
  for (const c of countries) {
    if (Number(c.startingStateCount || 0) > 0 && c.countryType !== "decentralized") {
      count += 1;
    }
  }
  return count >= 20 ? count : fallbackCount;
}

export interface PlannerPopNeedGoodRow {
  goodKey: string;
  good: GoodRecord | null;
  demandUnits: number;
  demandValue: number;
  planNetSupply: number;
  selfConsumedUnits: number;
  selfSufficiencyRate: number;
  digestionRate: number | null;
  deficitUnits: number;
}

export interface PlannerPopNeedsSummary {
  baseWealthLevel: number;
  workforceTotal: number;
  estimatedTotalPop: number;
  totalWeeklyDemandValue: number;
  totalSelfConsumedValue: number;
  overallSelfSufficiencyRate: number;
  consumerOutputValue: number;
  overallDigestionRate: number | null;
  rows: PlannerPopNeedGoodRow[];
}

export interface PlannerComputedBundle {
  summary: PlannerPlanSummary;
  stateCheck: PlannerStateConstraints | null;
  selectedRegions: StateRegionRecord[];
  autoSubsistence: PlannerAutoSubsistenceSummary | null;
  effectiveEntries: PlannerEntry[];
  railwayPlan: PlannerRailwayPlan | null;
  throughputModifiers: PlannerThroughputModifiers;
  priceMode: PlannerPriceMode;
  effectivePriceOffsets: Record<string, number>;
  simulatedPriceOffsets: Record<string, number>;
  popNeedsSummary: PlannerPopNeedsSummary | null;
}

/**
 * Victoria 3 market price deviation formula (capped at ±75%):
 *   offset = clamp(0.75 * (buy - sell) / min(buy, sell), -0.75, +0.75)
 * Pure deficit (sell=0, buy>0) => +75%; pure surplus (buy=0, sell>0) => -75%.
 * Fixed-price goods always stay at 0%.
 */
export function computeSupplyDemandPriceOffsetPct(
  buyOrders: number,
  sellOrders: number,
  fixedPrice = false,
): number {
  if (fixedPrice) return 0;
  const buy = Math.max(0, Number(buyOrders) || 0);
  const sell = Math.max(0, Number(sellOrders) || 0);
  if (buy <= 1e-6 && sell <= 1e-6) return 0;
  if (sell <= 1e-6) return 75;
  if (buy <= 1e-6) return -75;
  const minVal = Math.min(buy, sell);
  const ratio = (0.75 * (buy - sell)) / minVal;
  const clamped = Math.max(-0.75, Math.min(0.75, ratio));
  return Math.round(clamped * 100);
}

/**
 * Estimates weekly consumer goods demand generated by the planned workforce
 * using Victoria 3 `buy_packages` (per 10,000 consumption units, where standard 25% workforce
 * ratio yields 1 workforce + 3 dependents = 2.5 consumption units per worker, 4x total pop).
 */
export function computePlannerPopNeedsSummary(params: {
  employmentByPop: PlannerPopEmploymentRow[];
  goodsBalance: PlannerGoodBalanceRow[];
  goodByKey: Map<string, GoodRecord>;
  needsSnapshot: NeedsDatasetSnapshot | null | undefined;
  baseWealthLevel: number;
}): PlannerPopNeedsSummary | null {
  const { employmentByPop, goodsBalance, goodByKey, needsSnapshot, baseWealthLevel } = params;
  const normalized = normalizeNeedsSnapshot(needsSnapshot);
  if (!normalized || normalized.packages.length === 0 || normalized.needs.length === 0) {
    return null;
  }

  const clampedBase = Math.max(1, Math.min(99, Math.round(Number(baseWealthLevel) || 15)));
  const pkgByLevel = new Map(normalized.packages.map((p) => [p.level, p]));
  const getPkg = (lv: number) => {
    const safeLv = Math.max(1, Math.min(99, Math.round(lv)));
    return (
      pkgByLevel.get(safeLv) ||
      normalized.packages.reduce((best, cur) =>
        Math.abs(cur.level - safeLv) < Math.abs(best.level - safeLv) ? cur : best,
      )
    );
  };

  let lowerWf = 0;
  let middleWf = 0;
  let upperWf = 0;
  for (const row of employmentByPop) {
    const strata = POP_STRATA_DEFAULT_BY_KEY[row.popKey] || "lower";
    if (strata === "upper") upperWf += row.count;
    else if (strata === "middle") middleWf += row.count;
    else lowerWf += row.count;
  }
  const workforceTotal = lowerWf + middleWf + upperWf;
  if (workforceTotal <= 0) {
    return {
      baseWealthLevel: clampedBase,
      workforceTotal: 0,
      estimatedTotalPop: 0,
      totalWeeklyDemandValue: 0,
      totalSelfConsumedValue: 0,
      overallSelfSufficiencyRate: 0,
      consumerOutputValue: 0,
      overallDigestionRate: null,
      rows: [],
    };
  }

  const CONSUMPTION_UNITS_PER_WORKER = 2.5;
  const POP_PACKAGE_BASE = 10000;
  const strataGroups = [
    { wf: lowerWf, wealth: clampedBase },
    { wf: middleWf, wealth: Math.min(99, clampedBase + 4) },
    { wf: upperWf, wealth: Math.min(99, clampedBase + 10) },
  ];

  const needSpendMap = new Map<string, number>();
  for (const grp of strataGroups) {
    if (grp.wf <= 0) continue;
    const pkg = getPkg(grp.wealth);
    if (!pkg?.values) continue;
    const packageMult = (grp.wf * CONSUMPTION_UNITS_PER_WORKER) / POP_PACKAGE_BASE;
    for (const [needKey, spendPer10k] of Object.entries(pkg.values)) {
      const val = Number(spendPer10k) || 0;
      if (val <= 0) continue;
      needSpendMap.set(needKey, (needSpendMap.get(needKey) || 0) + val * packageMult);
    }
  }

  const planOutputByGood = new Map<string, number>();
  const planNetSupplyByGood = new Map<string, number>();
  for (const gb of goodsBalance) {
    if (gb.output > 0) planOutputByGood.set(gb.goodKey, gb.output);
    planNetSupplyByGood.set(gb.goodKey, Math.max(0, gb.output - gb.input));
  }

  const demandUnitsByGood = new Map<string, number>();
  for (const need of normalized.needs) {
    const totalSpend = needSpendMap.get(need.key) || 0;
    if (totalSpend <= 1e-6) continue;
    const entries = (need.entries || []).filter((e) => e.goods_key && goodByKey.has(e.goods_key));
    if (entries.length === 0) {
      if (need.default_good_key && goodByKey.has(need.default_good_key)) {
        const g = goodByKey.get(need.default_good_key)!;
        const bp = Math.max(1, Number(g.cost ?? g.price ?? 20));
        demandUnitsByGood.set(
          need.default_good_key,
          (demandUnitsByGood.get(need.default_good_key) || 0) + totalSpend / bp,
        );
      }
      continue;
    }

    const producedEntries = entries.filter((e) => (planOutputByGood.get(e.goods_key) || 0) > 0);
    const activeEntries = producedEntries.length > 0 ? producedEntries : entries;
    const rawWeights = activeEntries.map((e) => {
      const w = Math.max(0.05, Number(e.weight) || 1);
      const sup = planOutputByGood.get(e.goods_key) || 0;
      const isDefault = e.goods_key === need.default_good_key ? 1.5 : 1;
      return {
        entry: e,
        score: producedEntries.length > 0 ? w * Math.sqrt(Math.max(1, sup)) : w * isDefault,
      };
    });
    const totalScore = rawWeights.reduce((s, r) => s + r.score, 0) || 1;

    let remainingSpend = totalSpend;
    const allocatedMap = new Map<string, number>();
    for (const item of rawWeights) {
      const maxShare =
        typeof item.entry.max_supply_share === "number" && item.entry.max_supply_share > 0
          ? item.entry.max_supply_share
          : 1;
      const share = Math.min(maxShare, item.score / totalScore);
      const spend = Math.min(remainingSpend, totalSpend * share);
      allocatedMap.set(item.entry.goods_key, (allocatedMap.get(item.entry.goods_key) || 0) + spend);
      remainingSpend -= spend;
    }
    if (remainingSpend > 1e-4) {
      const fallbackKey =
        (need.default_good_key && goodByKey.has(need.default_good_key) && need.default_good_key) ||
        entries[0].goods_key;
      allocatedMap.set(fallbackKey, (allocatedMap.get(fallbackKey) || 0) + remainingSpend);
    }

    for (const [gk, spend] of allocatedMap.entries()) {
      const g = goodByKey.get(gk);
      const bp = Math.max(1, Number(g?.cost ?? g?.price ?? 20));
      demandUnitsByGood.set(gk, (demandUnitsByGood.get(gk) || 0) + spend / bp);
    }
  }

  let totalWeeklyDemandValue = 0;
  let totalSelfConsumedValue = 0;
  let consumerOutputValue = 0;
  const rows: PlannerPopNeedGoodRow[] = [];

  for (const [goodKey, demandUnits] of demandUnitsByGood.entries()) {
    if (demandUnits <= 0.05) continue;
    const good = goodByKey.get(goodKey) || null;
    const basePrice = Math.max(1, Number(good?.cost ?? good?.price ?? 20));
    const planNetSupply = planNetSupplyByGood.get(goodKey) || 0;
    const selfConsumedUnits = Math.min(demandUnits, planNetSupply);
    const demandValue = demandUnits * basePrice;
    const selfConsumedValue = selfConsumedUnits * basePrice;
    const planSupplyValue = planNetSupply * basePrice;

    totalWeeklyDemandValue += demandValue;
    totalSelfConsumedValue += selfConsumedValue;
    consumerOutputValue += planSupplyValue;

    rows.push({
      goodKey,
      good,
      demandUnits,
      demandValue,
      planNetSupply,
      selfConsumedUnits,
      selfSufficiencyRate: demandUnits > 0 ? selfConsumedUnits / demandUnits : 0,
      digestionRate: planNetSupply > 1e-6 ? Math.min(1, demandUnits / planNetSupply) : null,
      deficitUnits: Math.max(0, demandUnits - planNetSupply),
    });
  }

  rows.sort((a, b) => b.demandValue - a.demandValue);

  return {
    baseWealthLevel: clampedBase,
    workforceTotal,
    estimatedTotalPop: Math.round(workforceTotal * 4),
    totalWeeklyDemandValue,
    totalSelfConsumedValue,
    overallSelfSufficiencyRate:
      totalWeeklyDemandValue > 0 ? totalSelfConsumedValue / totalWeeklyDemandValue : 0,
    consumerOutputValue,
    overallDigestionRate:
      consumerOutputValue > 0 ? Math.min(1, totalSelfConsumedValue / consumerOutputValue) : null,
    rows,
  };
}

export function computePlannerBundle(params: {
  calc: IndustryPlannerCalcApi;
  state: PlannerState;
  buildingByKey: Map<string, BuildingRecord>;
  buildingGroupByKey: Map<string, BuildingGroupRecord>;
  pmGroupByKey: Map<string, ProductionMethodGroupRecord>;
  pmByKey: Map<string, ProductionMethodRecord>;
  goodByKey: Map<string, GoodRecord>;
  stateByKey: Map<string, StateRegionRecord>;
  companyByKey: Map<string, CompanyRecord>;
  technologyByKey: Map<string, TechnologyRecord>;
  countries: CountryRecord[];
  needsSnapshot?: NeedsDatasetSnapshot | null;
}): PlannerComputedBundle {
  const {
    calc,
    state,
    buildingByKey,
    buildingGroupByKey,
    pmGroupByKey,
    pmByKey,
    goodByKey,
    stateByKey,
    companyByKey,
    technologyByKey,
    countries,
    needsSnapshot,
  } = params;

  const priceMode: PlannerPriceMode = state.priceMode === "supply_demand" ? "supply_demand" : "fixed";
  const popWealthLevel = Math.max(1, Math.min(99, Math.round(Number(state.popWealthLevel) || 15)));
  const includePopNeedsInPrice = Boolean(state.includePopNeedsInPrice);

  const selectedRegions = state.selectedStateKeys
    .map((key) => stateByKey.get(key))
    .filter((sr): sr is StateRegionRecord => Boolean(sr));

  const rankedCountryCount = countRankedCountries(countries, calc.DEFAULT_RANKED_COUNTRY_COUNT || 291);
  const globalEmployeeBonus = calc.normalizeEmployeeBonusPct(state.globalEmployeeBonus);
  const throughputModifiers: PlannerThroughputModifiers = {
    activeDecrees: state.activeDecrees,
    decreeTier: state.decreeTier,
    countryRank: state.countryRank,
    prestigeRank: state.prestigeRank,
    rankedCountryCount,
    activePrinciples: state.activePrinciples,
    companyThroughputConfigs: state.companyThroughputConfigs,
    companyProsperityKeys: state.companyProsperityKeys,
    companyByKey,
    selectedStateRegions: selectedRegions,
    applyStateTraits: shouldApplyPlannerStateTraits(state.applyStateTraitsMode, selectedRegions),
    activeTechnologyKeys: Array.isArray(state.activeTechnologyKeys) ? state.activeTechnologyKeys : [],
    technologyByKey,
  };

  const autoSubsistence =
    selectedRegions.length > 0
      ? calc.computeAutoSubsistenceSummary({
          entries: state.entries,
          stateRegionsSelected: selectedRegions,
          buildingByKey,
          productionMethodGroupByKey: pmGroupByKey,
          productionMethodByKey: pmByKey,
          goodByKey,
          buildingGroupByKey,
          priceOffsets: state.priceOffsets,
          globalThroughput: state.globalThroughput,
          globalOutputBonus: state.globalOutputBonus,
          globalEmployeeBonus,
          economyOfScaleCap: state.economyOfScaleCap,
          avgWeeklyWage: state.avgWeeklyWage,
          throughputModifiers,
        })
      : null;

  const effectiveEntries =
    state.includeAutoSubsistence && autoSubsistence?.entries?.length
      ? [...state.entries, ...autoSubsistence.entries]
      : state.entries;

  const baseSummary = calc.computePlanSummary({
    entries: effectiveEntries,
    buildingByKey,
    productionMethodGroupByKey: pmGroupByKey,
    productionMethodByKey: pmByKey,
    goodByKey,
    buildingGroupByKey,
    priceOffsets: state.priceOffsets,
    globalThroughput: state.globalThroughput,
    globalOutputBonus: state.globalOutputBonus,
    globalEmployeeBonus,
    economyOfScaleCap: state.economyOfScaleCap,
    avgWeeklyWage: state.avgWeeklyWage,
    throughputModifiers,
  });

  const popNeedsSummary = computePlannerPopNeedsSummary({
    employmentByPop: baseSummary.employmentByPop,
    goodsBalance: baseSummary.goodsBalance,
    goodByKey,
    needsSnapshot,
    baseWealthLevel: popWealthLevel,
  });

  const simulatedPriceOffsets: Record<string, number> = {};
  if (priceMode === "supply_demand") {
    const popDemandByGood = new Map<string, number>();
    if (includePopNeedsInPrice && popNeedsSummary) {
      for (const r of popNeedsSummary.rows) {
        popDemandByGood.set(r.goodKey, r.demandUnits);
      }
    }
    const touchedGoods = new Set<string>([
      ...baseSummary.goodsBalance.map((g) => g.goodKey),
      ...popDemandByGood.keys(),
    ]);
    const balanceByGood = new Map(baseSummary.goodsBalance.map((g) => [g.goodKey, g]));
    for (const gk of touchedGoods) {
      const gb = balanceByGood.get(gk);
      const goodRec = gb?.good || goodByKey.get(gk);
      const buy = (gb?.input || 0) + (popDemandByGood.get(gk) || 0);
      const sell = gb?.output || 0;
      const offset = computeSupplyDemandPriceOffsetPct(
        buy,
        sell,
        Boolean(gb?.fixedPrice || goodRec?.fixed_price),
      );
      if (offset !== 0) simulatedPriceOffsets[gk] = offset;
    }
  }

  const effectivePriceOffsets =
    priceMode === "supply_demand" ? simulatedPriceOffsets : state.priceOffsets;

  const summary =
    priceMode === "supply_demand"
      ? calc.computePlanSummary({
          entries: effectiveEntries,
          buildingByKey,
          productionMethodGroupByKey: pmGroupByKey,
          productionMethodByKey: pmByKey,
          goodByKey,
          buildingGroupByKey,
          priceOffsets: effectivePriceOffsets,
          globalThroughput: state.globalThroughput,
          globalOutputBonus: state.globalOutputBonus,
          globalEmployeeBonus,
          economyOfScaleCap: state.economyOfScaleCap,
          avgWeeklyWage: state.avgWeeklyWage,
          throughputModifiers,
        })
      : baseSummary;

  const stateCheck = calc.evaluateStateConstraints({
    entries: state.entries,
    stateRegionsSelected: selectedRegions,
    buildingByKey,
    totalEmployment: summary.totals.totalEmployment,
  });

  const railwayPlan =
    summary.totals.netInfrastructure < -1e-4
      ? calc.computeRailwayLevelsForInfraDeficit({
          deficitInfra: -summary.totals.netInfrastructure,
          buildingByKey,
          productionMethodGroupByKey: pmGroupByKey,
          productionMethodByKey: pmByKey,
          buildingGroupByKey,
          technologyByKey,
          techEraMax: state.techEraPreset ? Number(state.techEraPreset) : null,
          automationMode: state.automationPreset,
          activePrinciples: state.activePrinciples,
          stateInfrastructureMult: summary.totals.stateInfrastructureMult || 0,
          entries: state.entries,
        })
      : null;

  return {
    summary,
    stateCheck,
    selectedRegions,
    autoSubsistence,
    effectiveEntries,
    railwayPlan,
    throughputModifiers,
    priceMode,
    effectivePriceOffsets,
    simulatedPriceOffsets,
    popNeedsSummary,
  };
}

export function formatPlannerCompactMoney(value: number | null | undefined, locale: Locale): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${sign}${formatNumber(abs / 1e9, locale, 2)}B`;
  if (abs >= 1e6) return `${sign}${formatNumber(abs / 1e6, locale, 2)}M`;
  if (abs >= 1e4) return `${sign}${formatNumber(abs / 1e3, locale, 1)}K`;
  return `${sign}${formatNumber(abs, locale, abs >= 100 ? 0 : 1)}`;
}

export function formatPlannerSigned(value: number | null | undefined, locale: Locale, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  if (Math.abs(value) < 1e-6) return "0";
  const sign = value > 0 ? "+" : "-";
  return `${sign}${formatNumber(Math.abs(value), locale, digits)}`;
}

export function formatPlannerPercent(ratio: number | null | undefined, locale: Locale, digits = 1): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "—";
  return `${formatNumber(ratio * 100, locale, digits)}%`;
}

export function buildPlannerEntryDuplicateBadges(entries: PlannerEntry[]): Map<string, string> {
  const totalsByKey = new Map<string, number>();
  for (const e of entries) {
    totalsByKey.set(e.buildingKey, (totalsByKey.get(e.buildingKey) || 0) + 1);
  }
  const seenByKey = new Map<string, number>();
  const badges = new Map<string, string>();
  for (const e of entries) {
    if ((totalsByKey.get(e.buildingKey) || 0) <= 1) {
      badges.set(e.id, "");
      continue;
    }
    const idx = (seenByKey.get(e.buildingKey) || 0) + 1;
    seenByKey.set(e.buildingKey, idx);
    badges.set(e.id, `#${idx}`);
  }
  return badges;
}

export function collectPlannerEntryMatchSets(
  entries: PlannerEntry[],
  buildingByKey: Map<string, BuildingRecord>,
  pmByKey: Map<string, ProductionMethodRecord>,
): {
  entryBuildingKeys: Set<string>;
  entryGroupKeys: Set<string>;
  entryOutputGoodKeys: Set<string>;
} {
  const entryBuildingKeys = new Set<string>();
  const entryGroupKeys = new Set<string>();
  const entryOutputGoodKeys = new Set<string>();
  for (const entry of entries) {
    if (!entry.buildingKey) continue;
    entryBuildingKeys.add(entry.buildingKey);
    const b = buildingByKey.get(entry.buildingKey);
    if (b?.building_group?.key) entryGroupKeys.add(b.building_group.key);
    for (const mk of entry.methodKeys || []) {
      const pm = pmByKey.get(mk);
      for (const eff of pm?.effects || []) {
        if (eff.condition || eff.scaling !== "workforce_scaled") continue;
        const m = String(eff.key || "").match(/^goods_output_([a-z0-9_]+)_add$/);
        if (m && Number(eff.value) > 0) entryOutputGoodKeys.add(m[1]);
      }
    }
  }
  return { entryBuildingKeys, entryGroupKeys, entryOutputGoodKeys };
}

export function buildPlannerMarkdownSummary(params: {
  computed: PlannerComputedBundle;
  state: PlannerState;
  i18n: I18nRuntime;
  locale: Locale;
  pmByKey: Map<string, ProductionMethodRecord>;
  goodByKey: Map<string, GoodRecord>;
  stateByKey: Map<string, StateRegionRecord>;
}): string {
  const { computed, state, i18n, locale, pmByKey, goodByKey, stateByKey } = params;
  const tot = computed.summary.totals;
  const sep = tLocale(locale, "ui.listSeparator", ", ");
  const lines: string[] = [];

  lines.push(`# ${tLocale(locale, "v2.ui.68e200ed", "Industry Planner")}`);
  lines.push("");
  lines.push(
    `- **${tLocale(locale, "v2.ui.56b37532", "Annual Base GDP")}**: £${formatPlannerCompactMoney(tot.annualGdp, locale)}`,
  );
  lines.push(
    `- **${tLocale(locale, "board.economy.planner.kpiGdpPer100Cp", "GDP per 100 Construction")}**: £${formatPlannerCompactMoney(tot.gdpPer100Construction, locale)} | **${tLocale(locale, "v2.ui.2af9aa77", "Avg. Productivity")}**: £${tot.averageProductivity !== null ? formatNumber(tot.averageProductivity, locale, 1) : "—"}`,
  );
  lines.push(
    `- **${tLocale(locale, "board.economy.outputCalc.metricEmployment", "Total Employment")}**: ${formatNumber(tot.totalEmployment, locale, 0)} | **${tLocale(locale, "v2.ui.6b7b9a21", "Construction Points")}**: ${formatNumber(tot.totalConstructionPoints, locale, 0)}`,
  );
  lines.push(
    `- **${tLocale(locale, "v2.ui.97acb3e4", "Net Infrastructure")}**: ${formatNumber(tot.totalInfrastructureSupply, locale, 1)} / ${formatNumber(tot.totalInfrastructureUsage, locale, 1)} (${formatPlannerSigned(tot.netInfrastructure, locale, 1)})`,
  );
  if (state.selectedStateKeys.length > 0) {
    const stateNames = state.selectedStateKeys
      .map((sk) => entityText(i18n, stateByKey.get(sk) || { key: sk }, "name", sk))
      .join(sep);
    lines.push(`- **${tLocale(locale, "v2.ui.7512b185", "Bound States")}**: ${stateNames}`);
  }
  lines.push("");
  lines.push(`## ${tLocale(locale, "v2.ui.2bb2b2e6", "Building Roster ({v0})", { v0: computed.summary.rows.length })}`);
  for (const row of computed.summary.rows) {
    const bName = entityText(i18n, row.building, "name", row.building.key);
    const pmNames = (row.metrics.methodKeys || [])
      .map((mk) => entityText(i18n, pmByKey.get(mk) || { key: mk }, "name", mk))
      .join(" / ");
    const tpPct = Math.round((row.metrics.totalThroughputBonus || 0) * 100);
    lines.push(
      `- ${bName} × ${formatNumber(row.entry.level, locale, 1)} (${pmNames || "-"}) | ${tpPct >= 0 ? "+" : ""}${tpPct}% | GDP £${formatPlannerCompactMoney(row.metrics.annualGdp, locale)}`,
    );
  }
  const keyGoods = computed.summary.goodsBalance.filter((g) => Math.abs(g.net) > 1e-4).slice(0, 12);
  if (keyGoods.length > 0) {
    lines.push("");
    lines.push(`## ${tLocale(locale, "board.economy.planner.goodsBalanceTitle", "Net Goods Balance")}`);
    for (const g of keyGoods) {
      const gName = entityText(i18n, goodByKey.get(g.goodKey) || { key: g.goodKey }, "name", g.goodKey);
      lines.push(
        `- ${gName}: ${formatPlannerSigned(g.net, locale, 1)} (£${formatPlannerSigned(g.netValue, locale, 0)})`,
      );
    }
  }
  return lines.join("\n");
}

export interface PlannerSavedSlot {
  id: string;
  name: string;
  savedAt: number;
  state: PlannerState;
  totals: PlannerPlanTotals;
}

const PLANNER_SLOTS_STORAGE_PREFIX = "vic3db_v2_planner_slots_";
export const MAX_PLANNER_SAVED_SLOTS = 5;

export function loadSavedPlannerSlots(siteId: string): PlannerSavedSlot[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(`${PLANNER_SLOTS_STORAGE_PREFIX}${siteId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is PlannerSavedSlot => Boolean(item?.id && item?.state && item?.totals))
      .slice(0, MAX_PLANNER_SAVED_SLOTS)
      .map((slot) => ({
        ...slot,
        state: {
          ...createEmptyPlannerState(),
          ...slot.state,
          globalEmployeeBonus: Number.isFinite(Number(slot.state.globalEmployeeBonus))
            ? Number(slot.state.globalEmployeeBonus)
            : 0,
          activeTechnologyKeys: Array.isArray(slot.state.activeTechnologyKeys)
            ? slot.state.activeTechnologyKeys.slice()
            : [],
          entries: Array.isArray(slot.state.entries)
            ? slot.state.entries.map((entry) => ({
                ...entry,
                localEmployeeBonus: Number.isFinite(Number(entry.localEmployeeBonus))
                  ? Number(entry.localEmployeeBonus)
                  : 0,
                methodKeys: Array.isArray(entry.methodKeys) ? entry.methodKeys.slice() : [],
              }))
            : [],
        },
      }));
  } catch {
    return [];
  }
}

export function persistSavedPlannerSlots(siteId: string, slots: PlannerSavedSlot[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${PLANNER_SLOTS_STORAGE_PREFIX}${siteId}`,
      JSON.stringify(slots.slice(0, MAX_PLANNER_SAVED_SLOTS)),
    );
  } catch {
    // Ignore storage quota or restricted context errors
  }
}

export function buildPlannerXlsxSheets(params: {
  computed: PlannerComputedBundle;
  state: PlannerState;
  i18n: I18nRuntime;
  locale: Locale;
  pmByKey: Map<string, ProductionMethodRecord>;
  goodByKey: Map<string, GoodRecord>;
  stateByKey: Map<string, StateRegionRecord>;
}): XlsxSheetInput[] {
  const { computed, state, i18n, locale, pmByKey, goodByKey, stateByKey } = params;
  const tot = computed.summary.totals;
  const isEn = !isChineseLocale(locale);

  const summarySheet: XlsxSheetInput = {
    name: tLocale(locale, "v2.ui.c6485c9b", "Summary"),
    headers: isEn ? ["Metric", "Value"] : ["指标", "数值"],
    rows: [
      [tLocale(locale, "v2.ui.e6086f10", "Annual GDP (£)"), Math.round(tot.annualGdp)],
      [tLocale(locale, "v2.ui.3d8e6a78", "Weekly Output (£)"), Math.round(tot.weeklyOutputValue)],
      [tLocale(locale, "v2.ui.a77d611e", "Weekly Input (£)"), Math.round(tot.weeklyInputValue)],
      [
        tLocale(locale, "v2.ui.e6f0b518", "GDP per 100 Construction (£)"),
        tot.gdpPer100Construction !== null ? Math.round(tot.gdpPer100Construction) : "",
      ],
      [
        tLocale(locale, "v2.ui.ede0684c", "Avg. Productivity (£/pop/yr)"),
        tot.averageProductivity !== null ? Math.round(tot.averageProductivity * 10) / 10 : "",
      ],
      [tLocale(locale, "board.economy.outputCalc.metricEmployment", "Total Employment"), Math.round(tot.totalEmployment)],
      [tLocale(locale, "v2.ui.dc15b15e", "Total Construction Points"), Math.round(tot.totalConstructionPoints)],
      [tLocale(locale, "v2.ui.97acb3e4", "Net Infrastructure"), tot.netInfrastructure],
      [
        tLocale(locale, "v2.ui.7512b185", "Bound States"),
        state.selectedStateKeys
          .map((sk) => entityText(i18n, stateByKey.get(sk) || { key: sk }, "name", sk))
          .join(tLocale(locale, "ui.listSeparator", ", ")),
      ],
    ],
  };

  const rosterSheet: XlsxSheetInput = {
    name: tLocale(locale, "v2.ui.439482b3", "Buildings"),
    headers: isEn
      ? ["Building", "Key", "Level", "Production Methods", "Throughput %", "Annual GDP (£)", "Employment", "Construction"]
      : ["建筑", "Key", "等级", "生产方式", "总吞吐(%)", "年化 GDP (£)", "雇佣人数", "建造力"],
    rows: computed.summary.rows.map((row) => [
      entityText(i18n, row.building, "name", row.building.key),
      row.building.key,
      row.entry.level,
      (row.metrics.methodKeys || [])
        .map((mk) => entityText(i18n, pmByKey.get(mk) || { key: mk }, "name", mk))
        .join(" / "),
      Math.round((row.metrics.totalThroughputBonus || 0) * 100),
      Math.round(row.metrics.annualGdp),
      Math.round(row.metrics.totalEmployment),
      Math.round(row.metrics.constructionPoints),
    ]),
  };

  const goodsSheet: XlsxSheetInput = {
    name: tLocale(locale, "v2.ui.46f347fd", "Goods Balance"),
    headers: isEn
      ? ["Good", "Key", "Input", "Output", "Net", "Effective Price (£)", "Weekly Net Value (£)"]
      : ["商品", "Key", "消耗", "产出", "净供需", "当前价格 (£)", "周净价值 (£)"],
    rows: computed.summary.goodsBalance.map((g) => [
      entityText(i18n, goodByKey.get(g.goodKey) || { key: g.goodKey }, "name", g.goodKey),
      g.goodKey,
      Math.round(g.input * 100) / 100,
      Math.round(g.output * 100) / 100,
      Math.round(g.net * 100) / 100,
      Math.round(g.effectivePrice * 10) / 10,
      Math.round(g.netValue),
    ]),
  };

  const popsSheet: XlsxSheetInput = {
    name: tLocale(locale, "v2.ui.07b5607f", "Workforce"),
    headers: isEn ? ["Profession", "Count", "Share %"] : ["职业", "人数", "占比(%)"],
    rows: computed.summary.employmentByPop.map((p) => {
      const popFallback = entityText(
        i18n,
        { key: p.popKey, loc: { name: `pop:${p.popKey}.name` } },
        "name",
        p.popKey,
      );
      const popLabel = translate(i18n, `enum.popType.${p.popKey}`, popFallback);
      return [popLabel, Math.round(p.count), Math.round(p.share * 1000) / 10];
    }),
  };

  return [summarySheet, rosterSheet, goodsSheet, popsSheet];
}
