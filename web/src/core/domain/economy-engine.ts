import type {
  BuildingGroupRecord,
  BuildingRecord,
  CompanyRecord,
  GoodRecord,
  ProductionMethodGroupRecord,
  ProductionMethodRecord,
  StateRegionRecord,
  TechnologyRecord,
} from "../types";

export interface OutputCalcScenario {
  id: string;
  buildingKey: string;
  level: number;
  methodKeys: string[];
  localThroughput: number;
  localOutputBonus: number;
  localEmployeeBonus: number;
  economyOfScaleCap: number;
  activeDecrees: string[];
  selectedStateKey: string;
  companyKey: string;
  companyUseAutoBonus: boolean;
  companyBonusPct: number | null;
  companyOwnershipPct: number;
  companyProsperityKeys: string[];
  activeTechnologyKeys: string[];
}

export interface OutputCalcState {
  scenarios: OutputCalcScenario[];
  priceOffsets: Record<string, number>;
  globalThroughput: number;
  globalOutputBonus: number;
  globalEmployeeBonus: number;
  avgWeeklyWage: number;
  decreeTier: 20 | 25;
  countryRank: string;
  prestigeRank: number;
  activePrinciples: string[];
  baselineIndex: number;
  activeIndex: number;
}

export interface BuildingMetricsResult {
  buildingKey: string;
  level: number;
  methodKeys: string[];
  supportsScale: boolean;
  scaleBonus: number;
  decreeBonus: number;
  companyOwnBonus: number;
  companyProsperityBonus: number;
  principleBonus: number;
  stateTraitBonus: number;
  stateTraitEmployeeBonus: number;
  companyProsperityEmployeeBonus: number;
  technologyEmployeeBonus: number;
  globalEmployeeBonus: number;
  localEmployeeBonus: number;
  totalEmployeeBonus: number;
  employmentMultiplier: number;
  globalOutputBonus: number;
  localOutputBonus: number;
  totalThroughputBonus: number;
  throughputMultiplier: number;
  inputs: Map<string, number>;
  outputs: Map<string, number>;
  employment: Map<string, number>;
  totalEmployment: number;
  weeklyInputValue: number;
  weeklyOutputValue: number;
  weeklyNetValue: number;
  hasGoodsOutput: boolean;
  annualGdp: number;
  productivity: number;
  unitConstructionCost: number;
  constructionPoints: number;
  gdpPer100Construction: number;
  estimatedWeeklyProfit: number | null;
  infrastructureUsage: number;
  [key: string]: unknown;
}

export interface ScenarioDiffResult {
  productivity: number | null;
  gdpPer100Construction: number | null;
  annualGdp: number | null;
  annualGdpPerLevel: number | null;
  weeklyOutputValue: number | null;
  weeklyInputValue: number | null;
  weeklyNetValue: number | null;
  estimatedWeeklyProfit: number | null;
  totalEmployment: number | null;
  constructionPoints: number | null;
  infrastructureUsage: number | null;
  totalThroughputBonus: number | null;
  totalEmployeeBonus?: number | null;
}

export interface ThresholdSolution {
  pct: number;
  inRange: boolean;
  slopePerPct: number;
}

export interface GoodThresholdResult {
  goodKey: string;
  useProfit: boolean;
  baseBreakEven: ThresholdSolution | null;
  crossoverProductivity: ThresholdSolution | null;
  crossoverGdpPer100Cp: ThresholdSolution | null;
  crossoverNetValue: ThresholdSolution | null;
}

export interface DualPriceGridCell {
  rowPct: number;
  colPct: number;
  metric: string;
  value?: number | null;
  baseValue?: number | null;
  targetValue?: number | null;
  delta?: number | null;
  winner: "pos" | "neg" | "tie" | "target" | "base";
}

export interface DualPriceGridResult {
  rowGoodKey: string;
  colGoodKey: string;
  steps: number[];
  hasTarget: boolean;
  useProfit: boolean;
  rows: Array<{
    rowPct: number;
    cells: DualPriceGridCell[];
  }>;
}

export interface EconomyCalcApi {
  COUNTRY_RANK_PRESETS: Record<string, { label?: string; defaultPrestigeRank: number }>;
  POWER_BLOC_PRINCIPLES: Record<string, { throughputPct?: number; categories?: string[] }>;
  THROUGHPUT_DECREES: Record<string, { categories?: string[] }>;
  MAX_POWER_BLOC_PRINCIPLES: number;
  normalizeEmployeeBonusPct(raw: unknown): number;
  isExcludedPlannerBuilding(building: BuildingRecord): boolean;
  buildingBelongsToGroup(
    building: BuildingRecord,
    targetGroupKey: string,
    buildingGroupByKey?: Map<string, BuildingGroupRecord> | null,
  ): boolean;
  extractCompanyProsperityThroughputModifiers(company: CompanyRecord | null | undefined): Array<{
    kind: string;
    target: string;
    goodKey?: string;
    valueRatio?: number;
    valuePct: number;
    key?: string;
  }>;
  extractTechnologyEmployeeModifiers(tech: TechnologyRecord | null | undefined): Array<{
    kind: "group_employee" | "building_employee";
    target: string;
    valueRatio: number;
    valuePct: number;
    key?: string;
  }>;
  computeExtraEmployeeMultForBuilding(args: {
    building: BuildingRecord;
    buildingGroupByKey?: Map<string, BuildingGroupRecord> | null;
    throughputModifiers?: Record<string, unknown> | null;
  }): {
    totalRatio: number;
    companyProsperityRatio: number;
    stateTraitRatio: number;
    technologyRatio: number;
    totalPct: number;
    companyProsperityPct: number;
    stateTraitPct: number;
    technologyPct: number;
  };
  defaultMethodsForBuilding(
    building: BuildingRecord,
    pmGroupByKey: Map<string, ProductionMethodGroupRecord>,
    pmByKey: Map<string, ProductionMethodRecord>,
  ): string[];
  normalizeMethodKeysForBuilding(
    building: BuildingRecord,
    methodKeys: string[],
    pmGroupByKey: Map<string, ProductionMethodGroupRecord>,
  ): string[];
  effectiveGoodPrice(good: GoodRecord, offsetPct?: number): number;
  computeBuildingMetrics(args: Record<string, unknown>): BuildingMetricsResult;
  computeScenarioDiff(
    baseMetrics: BuildingMetricsResult,
    targetMetrics: BuildingMetricsResult,
  ): ScenarioDiffResult | null;
  computeGoodPriceThresholds(args: {
    baseArgs: Record<string, unknown>;
    targetArgs?: Record<string, unknown> | null;
    goodKey: string;
  }): GoodThresholdResult | null;
  computeDualGoodPriceGrid(args: {
    baseArgs: Record<string, unknown>;
    targetArgs?: Record<string, unknown> | null;
    rowGoodKey: string;
    colGoodKey: string;
    steps?: number[];
  }): DualPriceGridResult | null;
  encodePlannerStateToQuery(
    plannerState: object,
    ctx: {
      buildingByKey: Map<string, BuildingRecord>;
      productionMethodGroupByKey: Map<string, ProductionMethodGroupRecord>;
      productionMethodByKey: Map<string, ProductionMethodRecord>;
    },
  ): URLSearchParams;
  encodeOutputCalcStateToQuery(
    state: OutputCalcState,
    ctx: {
      buildingByKey: Map<string, BuildingRecord>;
      productionMethodGroupByKey: Map<string, ProductionMethodGroupRecord>;
      productionMethodByKey: Map<string, ProductionMethodRecord>;
    },
  ): URLSearchParams;
  decodeOutputCalcQuery(
    query: URLSearchParams | string,
    ctx: {
      buildingByKey: Map<string, BuildingRecord>;
      productionMethodGroupByKey: Map<string, ProductionMethodGroupRecord>;
      productionMethodByKey: Map<string, ProductionMethodRecord>;
      goodByKey?: Map<string, GoodRecord>;
      stateRegionByKey?: Map<string, StateRegionRecord> | null;
      companyByKey?: Map<string, CompanyRecord> | null;
      technologyByKey?: Map<string, TechnologyRecord> | null;
    },
  ): OutputCalcState;
}

let enginePromise: Promise<EconomyCalcApi> | null = null;

/**
 * Lazily imports the proven 1.x `economy-calc.js` pure calculation kernel
 * as a dedicated Vite async chunk — zero algorithm duplication, zero initial bundle cost.
 */
export async function loadEconomyEngine(): Promise<EconomyCalcApi> {
  const existing = (globalThis as Record<string, unknown>).ECONOMY_CALC as EconomyCalcApi | undefined;
  if (existing) return existing;

  if (!enginePromise) {
    enginePromise = import("@legacy-app/economy-calc.js").then((mod) => {
      const api =
        ((mod as Record<string, unknown>).default as EconomyCalcApi | undefined) ??
        ((globalThis as Record<string, unknown>).ECONOMY_CALC as EconomyCalcApi | undefined);
      if (!api) {
        throw new Error("Failed to initialize ECONOMY_CALC engine.");
      }
      return api;
    });
  }
  return enginePromise;
}
