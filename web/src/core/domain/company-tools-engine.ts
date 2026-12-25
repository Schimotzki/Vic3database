import { isChineseLocale } from "../locales-config";
import {
  companyMatchesBuildingFilter,
  formatEconomyModifierValue,
  getCompanyDlcKey,
  getCompanyKindKey,
  getCompanyOwnershipCategoryKey,
  getCompanyPrestigeKindKey,
  companyHasCultureOrCountryRestriction,
  companyRequiresIncorporation,
  resolveCompanyLocationStates,
} from "./economy-boards-engine";
import { entityText, type I18nRuntime, tLocale } from "../i18n";
import type { XlsxSheetInput } from "../export/xlsx-exporter";
import { evaluateCulturePairIncorporation } from "./incorporation-engine";
import { normalizeModChange } from "../site-manifest";
import type {
  BuildingRecord,
  CompanyRecord,
  CountryRecord,
  CultureRecord,
  GeographicRegionRecord,
  Locale,
  ModifierEntry,
  PrestigeGoodRecord,
  SiteId,
  StateRegionRecord,
  StrategicRegionRecord,
} from "../types";

export const DEFAULT_MAX_SOLVER_RESULTS = 5000;
export const COMPANY_SOLVER_PAGE_SIZE = 20;
export const COMPANY_SOLVER_PRESET_MAX = 7;
export const COMPANY_SOLVER_MAX_COMPANIES = 30;
export const UNKNOWN_INCORPORATION_YEARS = 999;

export type CompanySolverSortBy =
  | "default"
  | "prestige"
  | "unrestricted"
  | "no_extension"
  | "incorporation";

export const COMPANY_SOLVER_SORT_OPTIONS: readonly CompanySolverSortBy[] = Object.freeze([
  "default",
  "prestige",
  "unrestricted",
  "no_extension",
  "incorporation",
]);

export interface CompanyChoiceGroup {
  min: number;
  max: number;
  options: string[];
}

export interface SolverCompanyInput {
  key: string;
  name?: string;
  building_types?: Array<{ key?: string; id?: string } | string>;
  buildingTypes?: Array<{ key?: string; id?: string } | string>;
  extension_building_types?: Array<{ key?: string; id?: string } | string>;
  extensionBuildingTypes?: Array<{ key?: string; id?: string } | string>;
  choice_groups?: Array<{ min?: number; max?: number; options?: Array<{ key?: string; id?: string } | string> }>;
  choiceGroups?: Array<{ min?: number; max?: number; options?: Array<{ key?: string; id?: string } | string> }>;
  possible_prestige_goods?: Array<{ key?: string } | string>;
  _hasRestriction?: boolean;
  _prestigeKeys?: string[];
  _specialPrestigeKeys?: string[];
  _requiresStateIncorporation?: boolean;
  _incorporationYears?: number | null;
}

export interface SolverCompanyMeta {
  _hasRestriction: boolean;
  _prestigeKeys: string[];
  _specialPrestigeKeys: string[];
  _requiresStateIncorporation: boolean;
  _incorporationYears: number | null;
}

export interface NormalizedSolverCompany extends SolverCompanyInput {
  key: string;
  name: string;
  fixedKeys: string[];
  extensionKeys: string[];
  optionStates: string[][];
}

export interface SolverCompanyStateOption {
  selected: Array<{ key: string }>;
  selectedKeys: string[];
  coverageKeys: string[];
  coverageMask: bigint;
  fixedExtraKeys: string[];
}

export interface CompanySolverModel {
  companies: NormalizedSolverCompany[];
  states: SolverCompanyStateOption[][];
  targetKeys: string[];
  targetIndex: Map<string, number>;
  targetMask: bigint;
  candidatesByTarget: Array<Array<{ companyIndex: number; stateIndex: number }>>;
  requiredCompanyKeys: string[];
  requiredCompanyIndices: number[];
  missingRequiredCompanyKeys: string[];
}

export interface CompanySolverSolution {
  companyKeys: string[];
  companyNames: string[];
  selectedExtensions: Array<{ key: string } | null>;
  selectedExtensionKeys: string[][];
  extraCoverageKeys: string[];
  coveredMask?: bigint;
  ordinal?: number;
}

export interface CompanyUsageEntry {
  companyKey: string;
  count: number;
}

export interface CompanySolverResult {
  total: number;
  solutions: CompanySolverSolution[];
  visited: number;
  truncated: boolean;
  maxResults: number;
  companyUsage: CompanyUsageEntry[];
}

export interface CompanySolverProgress {
  visited: number;
  solutions: number;
  complete?: boolean;
  truncated?: boolean;
}

export interface CompanyToolBuildingGroup {
  key: string;
  labelKey: string;
  labelZh: string;
  labelEn: string;
  filters: string[];
  items: Array<{ buildingKey: string }>;
}

const COMPANY_SOLVER_BUILDING_GROUP_TEMPLATES: readonly {
  key: string;
  labelKey: string;
  labelZh: string;
  labelEn: string;
  filters: string[];
}[] = Object.freeze([
  {
    key: "resources",
    labelKey: "board.company.solverGroup.resources",
    labelZh: "资源与采矿",
    labelEn: "Resources & Mining",
    filters: [
      "building_coal_mine",
      "building_iron_mine",
      "building_copper_mine",
      "building_lead_mine",
      "building_sulfur_mine",
      "building_gold_mine",
      "building_fishing_wharf",
      "building_whaling_station",
      "building_logging_camp",
      "building_rubber_plantation",
      "building_oil_rig",
    ],
  },
  {
    key: "agriculture",
    labelKey: "board.company.solverGroup.agriculture",
    labelZh: "农业与种植园",
    labelEn: "Agriculture & Plantations",
    filters: [
      "building_wheat_farm",
      "building_rye_farm",
      "building_rice_farm",
      "building_maize_farm",
      "building_millet_farm",
      "building_livestock_ranch",
      "building_vineyard",
      "building_coffee_plantation",
      "building_tea_plantation",
      "building_tobacco_plantation",
      "building_opium_plantation",
      "building_banana_plantation",
      "building_sugar_plantation",
      "building_silk_plantation",
      "building_cotton_plantation",
      "building_dye_plantation",
    ],
  },
  {
    key: "light_industry",
    labelKey: "board.company.solverGroup.lightIndustry",
    labelZh: "轻工业",
    labelEn: "Light Industry",
    filters: [
      "building_glassworks",
      "building_textile_mill",
      "building_tooling_workshop",
      "building_furniture_manufactory",
      "building_food_industry",
      "building_shipyard",
      "building_paper_mill",
    ],
  },
  {
    key: "heavy_military",
    labelKey: "board.company.solverGroup.heavyMilitary",
    labelZh: "重工业与军工",
    labelEn: "Heavy & Military Industry",
    filters: [
      "building_electrics_industry",
      "building_motor_industry",
      "building_chemical_plant",
      "building_synthetics_plant",
      "building_steel_mill",
      "building_automotive_industry",
      "building_explosives_factory",
      "building_munition_plant",
      "building_artillery_foundry",
      "building_arms_industry",
    ],
  },
  {
    key: "infrastructure",
    labelKey: "board.company.solverGroup.infrastructure",
    labelZh: "基建与服务",
    labelEn: "Infrastructure & Urban",
    filters: [
      "building_power_plant",
      "building_port",
      "building_trade_center",
      "building_railway",
      "building_art_academy",
    ],
  },
]);

export const COMPANY_SOLVER_BUILDING_GROUPS: readonly CompanyToolBuildingGroup[] = Object.freeze(
  COMPANY_SOLVER_BUILDING_GROUP_TEMPLATES.map((g) => ({
    ...g,
    items: g.filters.map((buildingKey) => ({ buildingKey })),
  })),
);

const DEFAULT_GROUP_BY_BUILDING_KEY = new Map<
  string,
  { groupKey: string; order: number; groupIndex: number }
>(
  COMPANY_SOLVER_BUILDING_GROUP_TEMPLATES.flatMap((group, groupIndex) =>
    group.filters.map((buildingKey, itemIndex) => [
      buildingKey,
      { groupKey: group.key, order: itemIndex, groupIndex },
    ]),
  ),
);

export const COMPANY_KIND_OPTIONS = Object.freeze([
  { key: "historical", zh: "史实公司", en: "Historical" },
  { key: "easter_egg", zh: "彩蛋公司", en: "Easter Egg" },
  { key: "generic", zh: "通用公司", en: "Generic" },
]);

export const COMPANY_CATEGORY_OPTIONS = Object.freeze([
  { key: "capitalist_owned", zh: "资本家完全控股", en: "Capitalist Full Ownership" },
  { key: "bureaucrat_owned", zh: "官僚部分控股", en: "Partial Bureaucrat Ownership" },
  { key: "aristocrat_owned", zh: "贵族部分控股", en: "Partial Aristocratic Ownership" },
  { key: "shopkeeper_owned", zh: "店主部分控股", en: "Partial Shopkeeper Ownership" },
  { key: "academic_owned", zh: "学者部分控股", en: "Partial Academic Ownership" },
]);

export const COMPANY_PRESTIGE_OPTIONS = Object.freeze([
  { key: "none", zh: "无名贵商品", en: "No Prestige Goods" },
  { key: "any", zh: "有名贵商品", en: "Any Prestige Goods" },
  { key: "generic_only", zh: "仅通用名贵商品", en: "Generic Prestige Only" },
  { key: "special_only", zh: "仅特殊名贵商品", en: "Special Prestige Only" },
]);

export const COMPANY_DLC_OPTIONS = Object.freeze([
  { key: "base", zh: "本体", en: "Base Game", title: "Victoria 3", icon: "v3.webp" },
  { key: "dlc008", zh: "Colossus of the South", en: "Colossus of the South", title: "Colossus of the South", icon: "dlc008.webp" },
  { key: "dlc010", zh: "Sphere of Influence", en: "Sphere of Influence", title: "Sphere of Influence", icon: "dlc010.webp" },
  { key: "dlc011", zh: "Pivot of Empire", en: "Pivot of Empire", title: "Pivot of Empire", icon: "dlc011.webp" },
  { key: "dlc013", zh: "Charters of Commerce", en: "Charters of Commerce", title: "Charters of Commerce", icon: "dlc013.webp" },
  { key: "dlc014", zh: "National Awakening", en: "National Awakening", title: "National Awakening", icon: "dlc014.webp" },
  { key: "dlc016", zh: "Iberian Twilight", en: "Iberian Twilight", title: "Iberian Twilight", icon: "dlc016.webp" },
  { key: "dlc018", zh: "The Great Wave", en: "The Great Wave", title: "The Great Wave", icon: "dlc018.webp" },
  { key: "dlc019", zh: "State and Revolution", en: "State and Revolution", title: "State and Revolution", icon: "dlc019.webp" },
]);

const GEOGRAPHIC_REGION_STRATEGIC_FALLBACK: Record<string, string[]> = Object.freeze({
  geographic_region_nile_basin: ["region_nile_basin"],
  geographic_region_indonesia: ["region_indonesia"],
});

export function refKey(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const rec = value as { key?: string; id?: string };
    return rec.key || (rec.id ? rec.id.replace(/^building:/, "") : "") || "";
  }
  return "";
}

function combinations(values: string[], limit: number): string[][] {
  if (limit >= values.length) return [values.slice()];
  const output: string[][] = [];
  const visit = (start: number, picked: string[]) => {
    if (picked.length === limit) {
      output.push(picked.slice());
      return;
    }
    for (let index = start; index < values.length; index += 1) {
      picked.push(values[index]);
      visit(index + 1, picked);
      picked.pop();
    }
  };
  visit(0, []);
  return output;
}

export function normalizeCompanyChoiceGroups(
  company: SolverCompanyInput | CompanyRecord | null | undefined,
): CompanyChoiceGroup[] {
  if (!company) return [];
  const rec = company as SolverCompanyInput;
  const rawGroups = Array.isArray(rec.choice_groups)
    ? rec.choice_groups
    : Array.isArray(rec.choiceGroups)
      ? rec.choiceGroups
      : null;
  if (rawGroups) {
    return rawGroups
      .map((group) => ({
        min: Number.isFinite(group?.min) ? Number(group.min) : 0,
        max: Number.isFinite(group?.max) ? Number(group.max) : 1,
        options: [...new Set((group?.options || []).map(refKey).filter(Boolean))],
      }))
      .filter((group) => group.options.length > 0);
  }
  const fallbackOptions = [
    ...new Set(
      (rec.extension_building_types || rec.extensionBuildingTypes || [])
        .map(refKey)
        .filter(Boolean),
    ),
  ];
  return fallbackOptions.length ? [{ min: 0, max: 1, options: fallbackOptions }] : [];
}

function normalizeSolverCompany(company: SolverCompanyInput): NormalizedSolverCompany {
  const fixed = (company.building_types || company.buildingTypes || [])
    .map(refKey)
    .filter(Boolean);
  const groups = normalizeCompanyChoiceGroups(company);
  const extensionKeys = [...new Set(groups.flatMap((group) => group.options))];
  const optionStates: string[][] = [[]];
  for (const group of groups) {
    const next: string[][] = [];
    const max = Math.max(0, Math.min(group.max, group.options.length));
    const min = Math.max(0, Math.min(group.min, max));
    const choices: string[][] = [];
    for (let count = min; count <= max; count += 1) {
      if (count === 0) choices.push([]);
      else choices.push(...combinations(group.options, count));
    }
    for (const existing of optionStates) {
      for (const choice of choices) next.push(existing.concat(choice));
    }
    optionStates.splice(0, optionStates.length, ...next);
  }
  const rawLocName = (company as unknown as { loc?: { name?: string } }).loc?.name;
  return {
    ...company,
    key: company.key || "",
    name: company.name || rawLocName || company.key || "",
    fixedKeys: [...new Set(fixed)],
    extensionKeys,
    optionStates: optionStates.map((keys) => [...new Set(keys)]),
  };
}

function stableCompanyName(company: { name?: string; key: string }): string {
  return String(company.name || company.key).toLocaleLowerCase();
}

export function solutionKey(solution: Pick<CompanySolverSolution, "companyKeys">): string {
  return solution.companyKeys.join("|");
}

function solutionUsedExtensionCount(solution: CompanySolverSolution): number {
  return (solution?.selectedExtensionKeys || []).reduce(
    (sum, keys) => sum + (Array.isArray(keys) ? keys.length : 0),
    0,
  );
}

function solutionExtensionSignature(solution: CompanySolverSolution): string {
  return (solution?.selectedExtensionKeys || [])
    .map((keys) => (Array.isArray(keys) ? keys.join(",") : ""))
    .join("|");
}

function isBetterDuplicateSolution(
  candidate: CompanySolverSolution,
  existing: CompanySolverSolution,
): boolean {
  const candExt = solutionUsedExtensionCount(candidate);
  const prevExt = solutionUsedExtensionCount(existing);
  if (candExt !== prevExt) return candExt < prevExt;
  return solutionExtensionSignature(candidate) < solutionExtensionSignature(existing);
}

function compareSolutions(left: CompanySolverSolution, right: CompanySolverSolution): number {
  if (left.companyKeys.length !== right.companyKeys.length) {
    return left.companyKeys.length - right.companyKeys.length;
  }
  if (right.extraCoverageKeys.length !== left.extraCoverageKeys.length) {
    return right.extraCoverageKeys.length - left.extraCoverageKeys.length;
  }
  return left.companyNames
    .join("\u0000")
    .localeCompare(right.companyNames.join("\u0000"), undefined, { sensitivity: "base" });
}

export function summarizeCompanyUsage(solutions: CompanySolverSolution[]): CompanyUsageEntry[] {
  const counts = new Map<string, number>();
  for (const solution of solutions || []) {
    for (const companyKey of new Set(solution.companyKeys || [])) {
      counts.set(companyKey, (counts.get(companyKey) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([companyKey, count]) => ({ companyKey, count }))
    .sort((left, right) => right.count - left.count || left.companyKey.localeCompare(right.companyKey));
}

function popcount(value: bigint): number {
  let count = 0;
  for (let bits = value; bits; bits >>= 1n) count += Number(bits & 1n);
  return count;
}

export function createCompanySolverModel(
  companies: SolverCompanyInput[],
  targetKeys: Array<string | { key?: string; id?: string }>,
  options: {
    requiredCompanyKeys?: string[];
    excludedCompanyKeys?: string[];
    requiredPrestigeGroups?: string[][];
  } = {},
): CompanySolverModel {
  const normalizedTargets = [...new Set((targetKeys || []).map(refKey).filter(Boolean))];
  if (normalizedTargets.length > 62) {
    throw new Error("Company solver supports at most 62 target buildings");
  }
  const targetIndex = new Map(normalizedTargets.map((key, index) => [key, index]));
  const targetMask = normalizedTargets.reduce(
    (mask, _key, index) => mask | (1n << BigInt(index)),
    0n,
  );

  const excludedSet = new Set((options.excludedCompanyKeys || []).filter(Boolean));
  const requiredKeys = [...new Set((options.requiredCompanyKeys || []).filter(Boolean))];
  const requiredSet = new Set(requiredKeys);
  const requiredPrestigeKeys = new Set((options.requiredPrestigeGroups || []).flat().filter(Boolean));

  const normalizedRows = (companies || [])
    .map(normalizeSolverCompany)
    .filter((company) => company.key && !excludedSet.has(company.key))
    .map((company) => {
      const isRequired = requiredSet.has(company.key);
      const hasRequiredPrestige = (company.possible_prestige_goods || []).some((item) =>
        requiredPrestigeKeys.has(refKey(item)),
      );
      const allowZeroCoverage = isRequired || hasRequiredPrestige;
      const stateByTargetMask = new Map<string, SolverCompanyStateOption>();

      for (const rawSelectedKeys of company.optionStates) {
        const selectedKeys = rawSelectedKeys.filter((key) => targetIndex.has(key));
        const coverageKeys = [...new Set(company.fixedKeys.concat(selectedKeys))];
        const coverageMask = coverageKeys.reduce((mask, key) => {
          const index = targetIndex.get(key);
          return index === undefined ? mask : mask | (1n << BigInt(index));
        }, 0n);
        const fixedExtraKeys = company.fixedKeys.filter((key) => !targetIndex.has(key));
        const stateObj: SolverCompanyStateOption = {
          selected: selectedKeys.map((key) => ({ key })),
          selectedKeys,
          coverageKeys,
          coverageMask,
          fixedExtraKeys,
        };
        const previous = stateByTargetMask.get(coverageMask.toString());
        if (
          !previous ||
          stateObj.selectedKeys.length < previous.selectedKeys.length ||
          (stateObj.selectedKeys.length === previous.selectedKeys.length &&
            stateObj.selectedKeys.join("|") < previous.selectedKeys.join("|"))
        ) {
          stateByTargetMask.set(coverageMask.toString(), stateObj);
        }
      }

      const companyStates = [...stateByTargetMask.values()].filter(
        (stateObj) => allowZeroCoverage || stateObj.coverageMask !== 0n,
      );
      return { company, states: companyStates };
    })
    .filter((row) => row.states.length > 0);

  const normalizedCompanies = normalizedRows.map((row) => row.company);
  const companyIndexByKey = new Map(
    normalizedCompanies.map((company, index) => [company.key, index]),
  );
  const states = normalizedRows.map((row) => row.states);
  const candidatesByTarget = normalizedTargets.map((_key, targetIndexValue) => {
    const bit = 1n << BigInt(targetIndexValue);
    const candidates: Array<{ companyIndex: number; stateIndex: number }> = [];
    states.forEach((companyStates, companyIndex) => {
      companyStates.forEach((stateObj, stateIndex) => {
        if (stateObj.coverageMask & bit) candidates.push({ companyIndex, stateIndex });
      });
    });
    return candidates;
  });

  const requiredCompanyIndices: number[] = [];
  const missingRequiredCompanyKeys: string[] = [];
  for (const key of requiredKeys) {
    const idx = companyIndexByKey.get(key);
    if (excludedSet.has(key) || idx === undefined) {
      missingRequiredCompanyKeys.push(key);
    } else {
      requiredCompanyIndices.push(idx);
    }
  }

  return {
    companies: normalizedCompanies,
    states,
    targetKeys: normalizedTargets,
    targetIndex,
    targetMask,
    candidatesByTarget,
    requiredCompanyKeys: requiredKeys,
    requiredCompanyIndices,
    missingRequiredCompanyKeys,
  };
}

function resolveMaxResults(rawMaxResults?: number): number {
  if (rawMaxResults === Infinity) return Infinity;
  if (typeof rawMaxResults === "number" && Number.isFinite(rawMaxResults) && rawMaxResults > 0) {
    return Math.floor(rawMaxResults);
  }
  return DEFAULT_MAX_SOLVER_RESULTS;
}

function createSolverContext(
  model: CompanySolverModel,
  options: {
    maxResults?: number;
    companyCount?: number | null;
    requiredCompanyKeys?: string[];
    requiredPrestigeGroups?: string[][];
    onProgress?: (progress: CompanySolverProgress) => void;
  } = {},
) {
  const maxResults = resolveMaxResults(options.maxResults);
  const companyCount =
    typeof options.companyCount === "number" &&
    Number.isInteger(options.companyCount) &&
    options.companyCount > 0
      ? options.companyCount
      : null;
  const requiredPrestigeGroups = (options.requiredPrestigeGroups || [])
    .map((group) => new Set(group || []))
    .filter((group) => group.size > 0);
  const onProgress = typeof options.onProgress === "function" ? options.onProgress : () => {};

  const companyIndexByKey = new Map(
    model.companies.map((company, index) => [company.key, index]),
  );
  const requiredIndices = new Set<number>(model.requiredCompanyIndices || []);
  const missingRequiredKeys = [...(model.missingRequiredCompanyKeys || [])];
  for (const key of options.requiredCompanyKeys || []) {
    if (!key) continue;
    const idx = companyIndexByKey.get(key);
    if (idx !== undefined) requiredIndices.add(idx);
    else if (!missingRequiredKeys.includes(key)) missingRequiredKeys.push(key);
  }

  const requiredCompanyIndexList = [...requiredIndices].sort((a, b) => a - b);
  const impossible =
    missingRequiredKeys.length > 0 ||
    (companyCount !== null && requiredCompanyIndexList.length > companyCount);

  const companyPrestigeKeys = model.companies.map(
    (company) => new Set((company.possible_prestige_goods || []).map(refKey).filter(Boolean)),
  );
  const results = new Map<string, CompanySolverSolution>();
  const selected = new Map<number, number>();
  const state = { visited: 0, truncated: false };

  const selectedPrestigeKeys = (excludedCompanyIndex = -1): Set<string> => {
    const keys = new Set<string>();
    for (const companyIndex of selected.keys()) {
      if (companyIndex === excludedCompanyIndex) continue;
      for (const key of companyPrestigeKeys[companyIndex]) keys.add(key);
    }
    return keys;
  };

  const prestigeGroupsSatisfied = (keys: Set<string>): boolean =>
    requiredPrestigeGroups.every((group) => [...group].some((key) => keys.has(key)));

  const unsatisfiedPrestigeGroups = (): Array<Set<string>> => {
    const keys = selectedPrestigeKeys();
    return requiredPrestigeGroups.filter((group) => ![...group].some((key) => keys.has(key)));
  };

  const buildSolution = (coveredMask: bigint): CompanySolverSolution | null => {
    const selectedRows = [...selected.entries()]
      .map(([companyIndex, stateIndex]) => ({
        companyIndex,
        company: model.companies[companyIndex],
        solverState: model.states[companyIndex][stateIndex],
      }))
      .sort(
        (left, right) =>
          stableCompanyName(left.company).localeCompare(stableCompanyName(right.company), undefined, {
            sensitivity: "base",
          }) || left.company.key.localeCompare(right.company.key),
      );
    if (companyCount !== null && selectedRows.length !== companyCount) return null;
    if ((model.targetMask ^ coveredMask) !== 0n) return null;
    for (const idx of requiredCompanyIndexList) {
      if (!selected.has(idx)) return null;
    }
    for (const row of selectedRows) {
      if (requiredIndices.has(row.companyIndex)) continue;
      let without = 0n;
      for (const other of selectedRows) {
        if (other !== row) without |= other.solverState.coverageMask;
      }
      if (
        (without & model.targetMask) === model.targetMask &&
        prestigeGroupsSatisfied(selectedPrestigeKeys(row.companyIndex))
      ) {
        return null;
      }
    }
    if (!prestigeGroupsSatisfied(selectedPrestigeKeys())) return null;
    const extraCoverageKeys = [
      ...new Set(selectedRows.flatMap((row) => row.solverState.fixedExtraKeys)),
    ].sort();
    return {
      companyKeys: selectedRows.map((row) => row.company.key),
      companyNames: selectedRows.map((row) => row.company.name || row.company.key),
      selectedExtensions: selectedRows.map((row) => row.solverState.selected[0] || null),
      selectedExtensionKeys: selectedRows.map((row) => row.solverState.selectedKeys),
      extraCoverageKeys,
      coveredMask,
    };
  };

  const sortCandidates = (
    candidates: Array<{ companyIndex: number; stateIndex: number }>,
    coveredMask: bigint,
  ) =>
    candidates.slice().sort((left, right) => {
      const leftState = model.states[left.companyIndex][left.stateIndex];
      const rightState = model.states[right.companyIndex][right.stateIndex];
      const leftGain = popcount(leftState.coverageMask & model.targetMask & ~coveredMask);
      const rightGain = popcount(rightState.coverageMask & model.targetMask & ~coveredMask);
      return (
        rightGain - leftGain ||
        leftState.selectedKeys.length - rightState.selectedKeys.length ||
        stableCompanyName(model.companies[left.companyIndex]).localeCompare(
          stableCompanyName(model.companies[right.companyIndex]),
          undefined,
          { sensitivity: "base" },
        )
      );
    });

  const nextStep = (
    coveredMask: bigint,
  ):
    | { kind: "leaf" }
    | { kind: "dead" }
    | { kind: "branch"; candidates: Array<{ companyIndex: number; stateIndex: number }> } => {
    for (const reqIdx of requiredCompanyIndexList) {
      if (selected.has(reqIdx)) continue;
      const candidates = model.states[reqIdx].map((_, stateIndex) => ({
        companyIndex: reqIdx,
        stateIndex,
      }));
      return candidates.length
        ? { kind: "branch", candidates: sortCandidates(candidates, coveredMask) }
        : { kind: "dead" };
    }

    const missingPrestigeGroups = unsatisfiedPrestigeGroups();
    if (coveredMask === model.targetMask && !missingPrestigeGroups.length) {
      return { kind: "leaf" };
    }
    if (companyCount !== null && selected.size >= companyCount) {
      return { kind: "dead" };
    }

    let availableCoverage = coveredMask;
    for (let companyIndex = 0; companyIndex < model.states.length; companyIndex += 1) {
      if (selected.has(companyIndex)) continue;
      for (const stateObj of model.states[companyIndex]) availableCoverage |= stateObj.coverageMask;
    }
    if ((availableCoverage & model.targetMask) !== model.targetMask) {
      return { kind: "dead" };
    }

    if (missingPrestigeGroups.length) {
      let bestPrestigeCandidates: Array<{ companyIndex: number; stateIndex: number }> | null = null;
      for (const group of missingPrestigeGroups) {
        const candidates: Array<{ companyIndex: number; stateIndex: number }> = [];
        for (let companyIndex = 0; companyIndex < model.companies.length; companyIndex += 1) {
          if (
            selected.has(companyIndex) ||
            ![...group].some((key) => companyPrestigeKeys[companyIndex].has(key))
          ) {
            continue;
          }
          model.states[companyIndex].forEach((_, stateIndex) => {
            candidates.push({ companyIndex, stateIndex });
          });
        }
        if (!candidates.length) return { kind: "dead" };
        if (!bestPrestigeCandidates || candidates.length < bestPrestigeCandidates.length) {
          bestPrestigeCandidates = candidates;
        }
      }
      return bestPrestigeCandidates
        ? { kind: "branch", candidates: sortCandidates(bestPrestigeCandidates, coveredMask) }
        : { kind: "dead" };
    }

    let bestCandidates: Array<{ companyIndex: number; stateIndex: number }> | null = null;
    for (let index = 0; index < model.targetKeys.length; index += 1) {
      const bit = 1n << BigInt(index);
      if (coveredMask & bit) continue;
      const candidates = model.candidatesByTarget[index].filter(
        (candidate) => !selected.has(candidate.companyIndex),
      );
      if (!candidates.length) return { kind: "dead" };
      if (!bestCandidates || candidates.length < bestCandidates.length) {
        bestCandidates = candidates;
      }
    }
    if (!bestCandidates) return { kind: "dead" };
    return { kind: "branch", candidates: sortCandidates(bestCandidates, coveredMask) };
  };

  const recordLeaf = (coveredMask: bigint) => {
    const solution = buildSolution(coveredMask);
    if (!solution) return;
    const key = solutionKey(solution);
    const existing = results.get(key);
    if (existing) {
      if (isBetterDuplicateSolution(solution, existing)) {
        results.set(key, solution);
      }
      return;
    }
    if (results.size >= maxResults) {
      state.truncated = true;
      return;
    }
    results.set(key, solution);
  };

  const finalize = (): CompanySolverResult => {
    const solutions = [...results.values()].sort(compareSolutions);
    onProgress({
      visited: state.visited,
      solutions: solutions.length,
      complete: true,
      truncated: state.truncated,
    });
    return {
      total: solutions.length,
      solutions,
      visited: state.visited,
      truncated: state.truncated,
      maxResults,
      companyUsage: summarizeCompanyUsage(solutions),
    };
  };

  return {
    impossible,
    maxResults,
    onProgress,
    selected,
    state,
    getResultCount: () => results.size,
    nextStep,
    recordLeaf,
    finalize,
  };
}

export function solveCompanyCombinations(
  model: CompanySolverModel,
  options: {
    maxResults?: number;
    companyCount?: number | null;
    requiredCompanyKeys?: string[];
    requiredPrestigeGroups?: string[][];
    onProgress?: (progress: CompanySolverProgress) => void;
  } = {},
): CompanySolverResult {
  const ctx = createSolverContext(model, options);
  if (ctx.impossible) return ctx.finalize();

  const visit = (coveredMask: bigint) => {
    if (ctx.state.truncated) return;
    ctx.state.visited += 1;
    if (ctx.state.visited % 1024 === 0) {
      ctx.onProgress({ visited: ctx.state.visited, solutions: ctx.getResultCount() });
    }
    const step = ctx.nextStep(coveredMask);
    if (step.kind === "leaf") {
      ctx.recordLeaf(coveredMask);
      return;
    }
    if (step.kind !== "branch") return;
    for (const candidate of step.candidates) {
      if (ctx.state.truncated) return;
      ctx.selected.set(candidate.companyIndex, candidate.stateIndex);
      visit(coveredMask | model.states[candidate.companyIndex][candidate.stateIndex].coverageMask);
      ctx.selected.delete(candidate.companyIndex);
    }
  };

  visit(0n);
  return ctx.finalize();
}

function pauseTurn(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function solveCompanyCombinationsAsync(
  model: CompanySolverModel,
  options: {
    maxResults?: number;
    companyCount?: number | null;
    requiredCompanyKeys?: string[];
    requiredPrestigeGroups?: string[][];
    onProgress?: (progress: CompanySolverProgress) => void;
    isCancelled?: () => boolean;
  } = {},
): Promise<CompanySolverResult> {
  const ctx = createSolverContext(model, options);
  if (ctx.impossible) return ctx.finalize();

  const visit = async (coveredMask: bigint): Promise<void> => {
    if (ctx.state.truncated || options.isCancelled?.()) return;
    ctx.state.visited += 1;
    if (ctx.state.visited % 1024 === 0) {
      ctx.onProgress({ visited: ctx.state.visited, solutions: ctx.getResultCount() });
      await pauseTurn();
      if (options.isCancelled?.()) return;
    }
    const step = ctx.nextStep(coveredMask);
    if (step.kind === "leaf") {
      ctx.recordLeaf(coveredMask);
      return;
    }
    if (step.kind !== "branch") return;
    for (const candidate of step.candidates) {
      if (ctx.state.truncated || options.isCancelled?.()) return;
      ctx.selected.set(candidate.companyIndex, candidate.stateIndex);
      await visit(
        coveredMask | model.states[candidate.companyIndex][candidate.stateIndex].coverageMask,
      );
      ctx.selected.delete(candidate.companyIndex);
    }
  };

  await visit(0n);
  return ctx.finalize();
}

export function sortCompanySolutions(
  solutions: CompanySolverSolution[],
  sortBy: CompanySolverSortBy = "default",
  companyMetaByKey: Map<string, SolverCompanyMeta> | Record<string, SolverCompanyMeta> | null = null,
): CompanySolverSolution[] {
  const list = Array.isArray(solutions) ? solutions.slice() : [];
  if (!sortBy || sortBy === "default") {
    return list.sort(compareSolutions);
  }
  const readMeta = (companyKey: string): SolverCompanyMeta | null => {
    if (!companyMetaByKey) return null;
    return companyMetaByKey instanceof Map
      ? companyMetaByKey.get(companyKey) || null
      : companyMetaByKey[companyKey] || null;
  };
  const metricCache = new Map<
    string,
    {
      prestigeCount: number;
      specialPrestigeCount: number;
      restrictedCount: number;
      usedExtensionCount: number;
      maxIncorporationYears: number;
      totalIncorporationYears: number;
      incorporationCompanyCount: number;
    }
  >();

  const metricsOf = (solution: CompanySolverSolution) => {
    const cacheKey = solutionKey(solution);
    const cached = metricCache.get(cacheKey);
    if (cached) return cached;
    const prestigeSet = new Set<string>();
    const specialPrestigeSet = new Set<string>();
    let restrictedCount = 0;
    let maxIncorporationYears = 0;
    let totalIncorporationYears = 0;
    let incorporationCompanyCount = 0;
    for (const companyKey of solution.companyKeys || []) {
      const meta = readMeta(companyKey);
      if (!meta) continue;
      if (meta._hasRestriction) restrictedCount += 1;
      for (const pKey of meta._prestigeKeys || []) prestigeSet.add(pKey);
      for (const sKey of meta._specialPrestigeKeys || []) specialPrestigeSet.add(sKey);
      if (typeof meta._incorporationYears === "number") {
        maxIncorporationYears = Math.max(maxIncorporationYears, meta._incorporationYears);
        totalIncorporationYears += meta._incorporationYears;
        if (meta._incorporationYears > 0 || meta._requiresStateIncorporation) {
          incorporationCompanyCount += 1;
        }
      } else if (meta._requiresStateIncorporation) {
        maxIncorporationYears = Math.max(maxIncorporationYears, UNKNOWN_INCORPORATION_YEARS);
        totalIncorporationYears += UNKNOWN_INCORPORATION_YEARS;
        incorporationCompanyCount += 1;
      }
    }
    const result = {
      prestigeCount: prestigeSet.size,
      specialPrestigeCount: specialPrestigeSet.size,
      restrictedCount,
      usedExtensionCount: solutionUsedExtensionCount(solution),
      maxIncorporationYears,
      totalIncorporationYears,
      incorporationCompanyCount,
    };
    metricCache.set(cacheKey, result);
    return result;
  };

  return list.sort((left, right) => {
    if (left.companyKeys.length !== right.companyKeys.length) {
      return left.companyKeys.length - right.companyKeys.length;
    }
    const lm = metricsOf(left);
    const rm = metricsOf(right);
    if (sortBy === "prestige") {
      if (rm.specialPrestigeCount !== lm.specialPrestigeCount) {
        return rm.specialPrestigeCount - lm.specialPrestigeCount;
      }
      if (rm.prestigeCount !== lm.prestigeCount) {
        return rm.prestigeCount - lm.prestigeCount;
      }
    } else if (sortBy === "unrestricted") {
      if (lm.restrictedCount !== rm.restrictedCount) {
        return lm.restrictedCount - rm.restrictedCount;
      }
    } else if (sortBy === "no_extension") {
      if (lm.usedExtensionCount !== rm.usedExtensionCount) {
        return lm.usedExtensionCount - rm.usedExtensionCount;
      }
    } else if (sortBy === "incorporation") {
      if (lm.maxIncorporationYears !== rm.maxIncorporationYears) {
        return lm.maxIncorporationYears - rm.maxIncorporationYears;
      }
      if (lm.totalIncorporationYears !== rm.totalIncorporationYears) {
        return lm.totalIncorporationYears - rm.totalIncorporationYears;
      }
      if (lm.incorporationCompanyCount !== rm.incorporationCompanyCount) {
        return lm.incorporationCompanyCount - rm.incorporationCompanyCount;
      }
    }
    return compareSolutions(left, right);
  });
}

// ============================================================================
// Company Composer Core (100% aligned with site/app/company-composer-core.js)
// ============================================================================

export interface ComposedRestrictionRef {
  key: string;
  tag?: string;
  isTrait?: boolean;
  loc?: { name?: string };
}

export interface ComposedProsperityModifier extends ModifierEntry {
  sourceCompanyKeys?: string[];
  sourceCompanyKey?: string;
  _originalValueLocKey?: string;
  _originalValueRaw?: string;
  _stackedCount?: number;
}

export interface ComposedProsperityGroup {
  key: string;
  category: { key?: string; loc?: { name?: string } };
  modifiers: ComposedProsperityModifier[];
}

export interface CompanyCompositionResult {
  selectedCompanies: CompanyRecord[];
  buildingGroups: Array<{ key: string; buildingKeys: string[] }>;
  unclassifiedBuildingKeys: string[];
  buildingSources: Record<string, string[]>;
  extensionRows: Array<{
    companyKey: string;
    optionKeys: string[];
    selectedExtensionKey: string;
  }>;
  choiceGroupRows: Array<{
    companyKey: string;
    groups: CompanyChoiceGroup[];
    selectedExtensionKeys: string[];
  }>;
  selectedExtensionKeysByCompany: Record<string, string[]>;
  prestigeGoods: Array<{ key: string; loc?: { name?: string } }>;
  prestigeGoodSources: Record<string, string[]>;
  cultures: ComposedRestrictionRef[];
  countries: ComposedRestrictionRef[];
  prosperityGroups: ComposedProsperityGroup[];
}

function roundModifierValue(value: number): number {
  return Math.round((value + Number.EPSILON) * 1e12) / 1e12;
}

export function composeCompanyBuildings(params: {
  companies: CompanyRecord[];
  selectedCompanyKeys: string[];
  selectedExtensions: Record<string, string | string[]>;
  buildingGroups?: Array<{ key: string; buildingKeys: string[] }>;
  extractRestrictions?: ((company: CompanyRecord) => {
    cultures: ComposedRestrictionRef[];
    countries: ComposedRestrictionRef[];
  }) | null;
}): CompanyCompositionResult {
  const {
    companies = [],
    selectedCompanyKeys = [],
    selectedExtensions = {},
    buildingGroups = [],
    extractRestrictions = null,
  } = params;

  const companyByKey = new Map(
    companies.filter((c) => Boolean(c?.key)).map((c) => [c.key, c]),
  );

  // Unique existing companies
  const seenComp = new Set<string>();
  const selectedCompanies: CompanyRecord[] = [];
  for (const key of selectedCompanyKeys) {
    if (!key || seenComp.has(key)) continue;
    const comp = companyByKey.get(key);
    if (!comp) continue;
    seenComp.add(key);
    selectedCompanies.push(comp);
  }

  // Normalize selected extensions per choice group max
  const normalizedExtensions: Record<string, string[]> = {};
  for (const company of selectedCompanies) {
    const rawValue = selectedExtensions[company.key];
    const candidateKeys = Array.isArray(rawValue) ? rawValue : rawValue ? [rawValue] : [];
    const groups = normalizeCompanyChoiceGroups(company);
    if (!groups.length || !candidateKeys.length) continue;

    const remainingAllowance = groups.map((group) => ({
      max: Math.max(0, Math.min(group.max, group.options.length)),
      optionSet: new Set(group.options),
      picked: 0,
    }));
    const accepted: string[] = [];
    const seen = new Set<string>();
    for (const key of candidateKeys) {
      if (!key || seen.has(key)) continue;
      const targetGroup = remainingAllowance.find(
        (group) => group.optionSet.has(key) && group.picked < group.max,
      );
      if (!targetGroup) continue;
      seen.add(key);
      targetGroup.picked += 1;
      accepted.push(key);
    }
    if (accepted.length) normalizedExtensions[company.key] = accepted;
  }

  // Summarize buildings
  const selectedKeys = new Set<string>();
  const buildingSources: Record<string, string[]> = {};
  for (const company of selectedCompanies) {
    const companyBuildingKeys = new Set<string>(
      (company.building_types || []).map((item) => refKey(item)).filter(Boolean),
    );
    for (const extKey of normalizedExtensions[company.key] || []) {
      if (extKey) companyBuildingKeys.add(extKey);
    }
    for (const key of companyBuildingKeys) {
      selectedKeys.add(key);
      if (!buildingSources[key]) buildingSources[key] = [];
      buildingSources[key].push(company.key);
    }
  }
  const classifiedKeys = new Set<string>();
  const groupsOut: Array<{ key: string; buildingKeys: string[] }> = [];
  for (const group of buildingGroups) {
    const buildingKeys = (group.buildingKeys || []).filter((key) => selectedKeys.has(key));
    for (const key of buildingKeys) classifiedKeys.add(key);
    if (buildingKeys.length) groupsOut.push({ key: group.key, buildingKeys });
  }
  const unclassifiedBuildingKeys = [...selectedKeys].filter((key) => !classifiedKeys.has(key));

  // Extension & choice group rows
  const extensionRows = selectedCompanies.flatMap((company) => {
    const optionKeys = [
      ...new Set(normalizeCompanyChoiceGroups(company).flatMap((group) => group.options)),
    ];
    const selectedList = normalizedExtensions[company.key] || [];
    return optionKeys.length
      ? [{ companyKey: company.key, optionKeys, selectedExtensionKey: selectedList[0] || "" }]
      : [];
  });

  const choiceGroupRows = selectedCompanies.flatMap((company) => {
    const groups = normalizeCompanyChoiceGroups(company);
    if (!groups.length) return [];
    return [
      {
        companyKey: company.key,
        groups,
        selectedExtensionKeys: normalizedExtensions[company.key] || [],
      },
    ];
  });

  // Prestige goods & sources
  const seenPrestige = new Set<string>();
  const prestigeGoods: Array<{ key: string; loc?: { name?: string } }> = [];
  const prestigeGoodSources: Record<string, string[]> = {};
  for (const company of selectedCompanies) {
    for (const item of company.possible_prestige_goods || []) {
      const k = refKey(item);
      if (!k) continue;
      if (!prestigeGoodSources[k]) prestigeGoodSources[k] = [];
      if (!prestigeGoodSources[k].includes(company.key)) {
        prestigeGoodSources[k].push(company.key);
      }
      if (!seenPrestige.has(k)) {
        seenPrestige.add(k);
        prestigeGoods.push(typeof item === "string" ? { key: k } : { key: k, loc: item.loc });
      }
    }
  }

  // Restrictions
  const cultureMap = new Map<string, ComposedRestrictionRef>();
  const countryMap = new Map<string, ComposedRestrictionRef>();
  for (const company of selectedCompanies) {
    const refs = extractRestrictions
      ? extractRestrictions(company)
      : {
          cultures: (company.referenced_cultures || []).map((c) => ({
            key: c.key,
            loc: c.loc,
          })),
          countries: (company.referenced_countries || []).map((c) => ({
            key: c.tag || c.key || "",
            tag: c.tag || c.key || "",
            loc: c.loc,
          })),
        };
    for (const item of refs.cultures || []) {
      if (item?.key && !cultureMap.has(item.key)) cultureMap.set(item.key, item);
    }
    for (const item of refs.countries || []) {
      const k = item?.tag || item?.key;
      if (k && !countryMap.has(k)) countryMap.set(k, item);
    }
  }

  // Aggregate prosperity modifiers
  const modGroups = new Map<
    string,
    {
      key: string;
      category: { key?: string; loc?: { name?: string } };
      numeric: Map<string, ComposedProsperityModifier>;
      nonNumeric: ComposedProsperityModifier[];
    }
  >();
  for (const company of selectedCompanies) {
    for (const modifier of company.prosperity_modifiers || []) {
      if (!modifier?.key) continue;
      const categoryKey = modifier.category?.key || "other";
      if (!modGroups.has(categoryKey)) {
        modGroups.set(categoryKey, {
          key: categoryKey,
          category: modifier.category || { key: categoryKey },
          numeric: new Map(),
          nonNumeric: [],
        });
      }
      const group = modGroups.get(categoryKey)!;
      const numericValue =
        typeof modifier.value === "number" && Number.isFinite(modifier.value)
          ? modifier.value
          : null;
      if (numericValue === null) {
        group.nonNumeric.push({ ...modifier, sourceCompanyKey: company.key });
        continue;
      }
      if (!group.numeric.has(modifier.key)) {
        group.numeric.set(modifier.key, {
          ...modifier,
          value: numericValue,
          sourceCompanyKeys: [company.key],
          _originalValueLocKey: modifier.loc?.value,
          _originalValueRaw: modifier.value_raw,
          _stackedCount: 1,
        });
      } else {
        const aggregate = group.numeric.get(modifier.key)!;
        const nextVal = roundModifierValue((Number(aggregate.value) || 0) + numericValue);
        aggregate.value = nextVal;
        aggregate._stackedCount = (aggregate._stackedCount || 1) + 1;
        delete aggregate.value_raw;
        if (aggregate.loc) {
          aggregate.loc = { ...aggregate.loc, value: undefined, summary: undefined };
        }
        if (!aggregate.sourceCompanyKeys!.includes(company.key)) {
          aggregate.sourceCompanyKeys!.push(company.key);
        }
      }
    }
  }
  const prosperityGroups: ComposedProsperityGroup[] = [...modGroups.values()].map((g) => ({
    key: g.key,
    category: g.category,
    modifiers: [...g.numeric.values(), ...g.nonNumeric],
  }));

  return {
    selectedCompanies,
    buildingGroups: groupsOut,
    unclassifiedBuildingKeys,
    buildingSources,
    extensionRows,
    choiceGroupRows,
    selectedExtensionKeysByCompany: normalizedExtensions,
    prestigeGoods,
    prestigeGoodSources,
    cultures: [...cultureMap.values()],
    countries: [...countryMap.values()],
    prosperityGroups,
  };
}

// ============================================================================
// Dynamic Building Groups, Country Perspective, Incorporation & Prerequisites
// ============================================================================

function classifyDynamicCompanyBuildingGroup(
  buildingKey: string,
  buildingRecord?: BuildingRecord | null,
): string {
  const mapped = DEFAULT_GROUP_BY_BUILDING_KEY.get(buildingKey);
  if (mapped) return mapped.groupKey;
  const boardGroupKey = String(buildingRecord?.board_group?.key || "").toLowerCase();
  const categoryKey = String(buildingRecord?.building_group?.category_key || "").toLowerCase();
  const bgKey = String(buildingRecord?.building_group?.key || "").toLowerCase();
  const key = String(buildingKey || "").toLowerCase();
  if (
    /mine|resource|extract|logging|fishing|whal|oil|rubber/.test(boardGroupKey) ||
    /mine|resource|extract/.test(bgKey) ||
    /_mine$|_oil_rig$|_logging_camp$/.test(key)
  ) {
    return "resources";
  }
  if (
    /agri|farm|ranch|plantation|agro/.test(boardGroupKey) ||
    /agri|agro|plantation/.test(bgKey) ||
    /_farm$|_ranch$|_plantation$|_vineyard$/.test(key)
  ) {
    return "agriculture";
  }
  if (
    /light/.test(boardGroupKey) ||
    /textile|glass|tooling|furniture|food|shipyard|paper/.test(key)
  ) {
    return "light_industry";
  }
  if (
    /heavy|military|defense|munition/.test(boardGroupKey) ||
    /military/.test(categoryKey) ||
    /steel|motor|chemical|synthetic|electric|automotive|explosive|munition|artillery|arms/.test(key)
  ) {
    return "heavy_military";
  }
  return "infrastructure";
}

export function buildCompanyToolBuildingGroups(
  companyList: CompanyRecord[],
  buildingByKey?: Map<string, BuildingRecord> | null,
): CompanyToolBuildingGroup[] {
  if (!Array.isArray(companyList) || companyList.length === 0) {
    return [...COMPANY_SOLVER_BUILDING_GROUPS];
  }
  const referencedKeys = new Set<string>();
  for (const company of companyList) {
    for (const item of company.building_types || []) {
      const k = refKey(item);
      if (k) referencedKeys.add(k);
    }
    for (const item of company.extension_building_types || []) {
      const k = refKey(item);
      if (k) referencedKeys.add(k);
    }
    for (const group of normalizeCompanyChoiceGroups(company)) {
      for (const k of group.options) {
        if (k) referencedKeys.add(k);
      }
    }
  }
  if (!referencedKeys.size) return [...COMPANY_SOLVER_BUILDING_GROUPS];

  const groupedKeys = new Map<string, string[]>(
    COMPANY_SOLVER_BUILDING_GROUP_TEMPLATES.map((g) => [g.key, []]),
  );
  for (const buildingKey of referencedKeys) {
    const record = buildingByKey?.get(buildingKey) || null;
    const groupKey = classifyDynamicCompanyBuildingGroup(buildingKey, record);
    if (!groupedKeys.has(groupKey)) groupedKeys.set(groupKey, []);
    groupedKeys.get(groupKey)!.push(buildingKey);
  }

  return COMPANY_SOLVER_BUILDING_GROUP_TEMPLATES.map((template) => {
    const keys = (groupedKeys.get(template.key) || []).slice().sort((left, right) => {
      const leftOrder = DEFAULT_GROUP_BY_BUILDING_KEY.get(left)?.order ?? Number.MAX_SAFE_INTEGER;
      const rightOrder = DEFAULT_GROUP_BY_BUILDING_KEY.get(right)?.order ?? Number.MAX_SAFE_INTEGER;
      if (leftOrder !== rightOrder) return leftOrder - rightOrder;
      const leftRecord = buildingByKey?.get(left);
      const rightRecord = buildingByKey?.get(right);
      const leftBoardOrder = Number(leftRecord?.board_group?.item_order ?? Number.MAX_SAFE_INTEGER);
      const rightBoardOrder = Number(rightRecord?.board_group?.item_order ?? Number.MAX_SAFE_INTEGER);
      if (leftBoardOrder !== rightBoardOrder) return leftBoardOrder - rightBoardOrder;
      return left.localeCompare(right);
    });
    return {
      ...template,
      filters: keys,
      items: keys.map((buildingKey) => ({ buildingKey })),
    };
  }).filter((group) => group.items.length > 0);
}

export interface CompanyRuleContext {
  countryByTag?: Map<string, CountryRecord>;
  cultureByKey?: Map<string, CultureRecord>;
  stateByKey?: Map<string, StateRegionRecord>;
  stateRegions?: StateRegionRecord[];
  strategicByKey?: Map<string, StrategicRegionRecord>;
  geographicByKey?: Map<string, GeographicRegionRecord>;
}

export function extractCompanyRestrictionRefs(
  company: CompanyRecord | null | undefined,
  ctx: CompanyRuleContext = {},
): { cultures: ComposedRestrictionRef[]; countries: ComposedRestrictionRef[] } {
  if (!company || !companyHasCultureOrCountryRestriction(company)) {
    return { cultures: [], countries: [] };
  }
  const hasRaw = Boolean(company.potential_raw || company.attainable_raw || company.possible_raw);
  if (!hasRaw) {
    return {
      cultures: (company.referenced_cultures || []).map((c) => ({ key: c.key, loc: c.loc })),
      countries: (company.referenced_countries || []).map((c) => ({
        key: c.tag || c.key || "",
        tag: c.tag || c.key || "",
        loc: c.loc,
      })),
    };
  }

  const scripts = [company.potential_raw, company.attainable_raw, company.possible_raw]
    .filter(Boolean)
    .join("\n");
  const refCultureMap = new Map(
    (company.referenced_cultures || []).filter((item) => item?.key).map((item) => [item.key, item]),
  );
  const refCountryMap = new Map(
    (company.referenced_countries || [])
      .filter((item) => item?.tag || item?.key)
      .map((item) => [item.tag || item.key || "", item]),
  );

  const cultureKeys = new Set<string>();
  const countryTags = new Set<string>();
  const traitKeys = new Set<string>();

  for (const match of scripts.matchAll(/\bcountry_has_primary_culture\s*=\s*cu:([a-z0-9_]+)/gi)) {
    cultureKeys.add(match[1]);
  }
  for (const match of scripts.matchAll(
    /\bcultural_acceptance_base\s*=\s*\{[^}]*\btarget\s*=\s*cu:([a-z0-9_]+)/gi,
  )) {
    cultureKeys.add(match[1]);
  }
  for (const match of scripts.matchAll(/\bany_primary_culture\s*=\s*\{([\s\S]*?)\}/gi)) {
    const block = match[1] || "";
    for (const traitMatch of block.matchAll(/\bhas_discrimination_trait\s*=\s*([a-z0-9_]+)/gi)) {
      traitKeys.add(traitMatch[1]);
    }
    for (const cuMatch of block.matchAll(/\bcu:([a-z0-9_]+)/gi)) {
      cultureKeys.add(cuMatch[1]);
    }
  }
  for (const match of scripts.matchAll(
    /\bc:([A-Z0-9_]+)\s*\?=\s*(?:this|root)\b|\b(?:this|root)\s*\?=\s*c:([A-Z0-9_]+)\b|\bwas_formed_from\s*=\s*([A-Z0-9_]+)\b/gi,
  )) {
    const tag = (match[1] || match[2] || match[3] || "").toUpperCase();
    if (tag) countryTags.add(tag);
  }

  const resolvedCultures: ComposedRestrictionRef[] = [...cultureKeys].map((key) => {
    const ref = refCultureMap.get(key) || ctx.cultureByKey?.get(key);
    return ref ? { key, loc: ref.loc } : { key, loc: { name: `culture:${key}.name` } };
  });
  for (const traitKey of traitKeys) {
    resolvedCultures.push({
      key: traitKey,
      isTrait: true,
      loc: { name: `culture_trait:${traitKey}.name` },
    });
  }
  if (!resolvedCultures.length && /\bany_primary_culture\b/i.test(scripts)) {
    for (const item of company.referenced_cultures || []) {
      if (item?.key) resolvedCultures.push({ key: item.key, loc: item.loc });
    }
  }

  const resolvedCountries: ComposedRestrictionRef[] = [...countryTags].map((tag) => {
    const ref = refCountryMap.get(tag) || ctx.countryByTag?.get(tag);
    return ref ? { key: tag, tag, loc: ref.loc } : { key: tag, tag };
  });

  return { cultures: resolvedCultures, countries: resolvedCountries };
}

export function companyMatchesCountryPerspective(
  company: CompanyRecord,
  country: CountryRecord | null | undefined,
  ctx: CompanyRuleContext = {},
): boolean {
  if (!country) return true;
  if (!companyHasCultureOrCountryRestriction(company)) return true;
  const refs = extractCompanyRestrictionRefs(company, ctx);
  const hasCountries = refs.countries.length > 0;
  const hasCultures = refs.cultures.length > 0;
  if (!hasCountries && !hasCultures) return true;

  const allowedTags = new Set([country.tag, ...(country.canFormTags || [])].filter(Boolean));
  const allowedCulturesAndTraits = new Set<string>();

  const addCultureKey = (key: string) => {
    if (!key) return;
    allowedCulturesAndTraits.add(key);
    const c = ctx.cultureByKey?.get(key);
    if (!c) return;
    if (c.heritage?.key) allowedCulturesAndTraits.add(c.heritage.key);
    if (c.heritage?.group_key) allowedCulturesAndTraits.add(c.heritage.group_key);
    if (c.language?.key) allowedCulturesAndTraits.add(c.language.key);
    if (c.language?.group_key) allowedCulturesAndTraits.add(c.language.group_key);
    for (const tr of c.traditions || []) {
      const tk = typeof tr === "string" ? tr : tr?.key;
      if (tk) allowedCulturesAndTraits.add(tk);
    }
  };

  for (const item of country.primaryCultures || country.primary_cultures || []) {
    const key = typeof item === "string" ? item : item?.key || "";
    addCultureKey(key);
  }
  const extraTraitLists = [
    country.primaryCultureTraits,
    country.primaryCultureHeritages,
    country.primaryCultureLanguages,
    country.primaryCultureTraditions,
  ];
  for (const list of extraTraitLists) {
    for (const tr of list || []) {
      if (typeof tr === "string") {
        allowedCulturesAndTraits.add(tr);
      } else if (tr && typeof tr === "object") {
        const rec = tr as { key?: string; group_key?: string };
        if (rec.key) allowedCulturesAndTraits.add(rec.key);
        if (rec.group_key) allowedCulturesAndTraits.add(rec.group_key);
      }
    }
  }

  const countryHit =
    hasCountries && refs.countries.some((item) => allowedTags.has(item.tag || item.key));
  const cultureHit =
    hasCultures && refs.cultures.some((item) => allowedCulturesAndTraits.has(item.key));
  if (hasCountries && hasCultures) return countryHit || cultureHit;
  return hasCountries ? countryHit : cultureHit;
}

interface TriggerNode {
  key: string;
  children: TriggerNode[];
  bodyStart: number;
  body: string;
}

function parseCompanyTriggerBlocks(raw: string): TriggerNode[] {
  const roots: TriggerNode[] = [];
  const stack: TriggerNode[] = [{ key: "ROOT", children: roots, bodyStart: 0, body: "" }];
  const tokenPattern = /([a-zA-Z0-9_:]+)\s*\??=\s*\{|\}/g;
  let match: RegExpExecArray | null;
  while ((match = tokenPattern.exec(raw)) !== null) {
    if (match[0] === "}") {
      if (stack.length > 1) {
        const node = stack.pop()!;
        node.body = raw.slice(node.bodyStart, match.index);
      }
      continue;
    }
    const node: TriggerNode = {
      key: match[1],
      children: [],
      bodyStart: match.index + match[0].length,
      body: "",
    };
    stack[stack.length - 1].children.push(node);
    stack.push(node);
  }
  return roots;
}

function extractIncorporationStateKeysFromBody(body: string, ctx: CompanyRuleContext): string[] {
  const keys = new Set<string>();
  const addStateKey = (stateKey?: string) => {
    if (!stateKey) return;
    const sr = ctx.stateByKey?.get(stateKey);
    if (sr?.is_sea) return;
    keys.add(stateKey);
  };
  for (const m of body.matchAll(/\b(?:state_region\s*=\s*s:|region\s*=\s*)(STATE_[A-Z0-9_]+)\b/g)) {
    addStateKey(m[1]);
  }
  if (ctx.strategicByKey) {
    for (const m of body.matchAll(/\bregion\s*=\s*sr:(region_[a-z0-9_]+)\b/g)) {
      const sr = ctx.strategicByKey.get(m[1]);
      for (const ref of sr?.states || []) addStateKey(ref?.key);
    }
  }
  for (const m of body.matchAll(/\bis_in_geographic_region\s*=\s*(geographic_region_[a-z0-9_]+)\b/g)) {
    const geoKey = m[1];
    const gr = ctx.geographicByKey?.get(geoKey);
    for (const ref of gr?.state_regions || []) addStateKey(ref?.key);
    if (ctx.strategicByKey) {
      for (const srKey of GEOGRAPHIC_REGION_STRATEGIC_FALLBACK[geoKey] || []) {
        const sr = ctx.strategicByKey.get(srKey);
        for (const ref of sr?.states || []) addStateKey(ref?.key);
      }
    }
  }
  if (ctx.stateRegions?.length) {
    const homelandCultures = new Set(
      [...body.matchAll(/\bis_homeland\s*=\s*cu:([a-z0-9_]+)\b/g)].map((m) => m[1]),
    );
    if (homelandCultures.size) {
      for (const sr of ctx.stateRegions) {
        if ((sr.homeland_cultures || []).some((c) => homelandCultures.has(refKey(c)))) {
          addStateKey(sr.key);
        }
      }
    }
    const traits = new Set(
      [...body.matchAll(/\bhas_state_trait\s*=\s*(state_trait_[a-z0-9_]+)\b/g)].map((m) => m[1]),
    );
    if (traits.size) {
      for (const sr of ctx.stateRegions) {
        if ((sr.traits || []).some((tr) => traits.has(refKey(tr)))) {
          addStateKey(sr.key);
        }
      }
    }
  }
  return [...keys];
}

function companyIncorporationRequirementGroups(
  company: CompanyRecord,
  ctx: CompanyRuleContext,
): Array<{ stateKeys: string[]; count: number }> {
  if (!companyRequiresIncorporation(company)) return [];
  const raw = [company.potential_raw, company.attainable_raw, company.possible_raw]
    .filter(Boolean)
    .join("\n");
  const incPattern = /\bis_incorporated\s*=\s*yes\b/;
  const groups: Array<{ stateKeys: string[]; count: number }> = [];
  const seenSignatures = new Set<string>();
  const pushGroup = (stateKeys: string[], count = 1) => {
    const uniqueKeys = [...new Set(stateKeys)].filter(Boolean).sort();
    if (!uniqueKeys.length) return;
    const normalizedCount = Math.max(1, Number(count) || 1);
    const sig = `${normalizedCount}:${uniqueKeys.join(",")}`;
    if (seenSignatures.has(sig)) return;
    seenSignatures.add(sig);
    groups.push({ stateKeys: uniqueKeys, count: normalizedCount });
  };

  const collectFromNodes = (nodes: TriggerNode[]) => {
    for (const node of nodes) {
      if (!incPattern.test(node.body)) continue;
      if (node.key === "OR") {
        const branches = node.children || [];
        if (branches.length > 0 && branches.every((branch) => incPattern.test(branch.body))) {
          const branchGroups: Array<{ stateKeys: string[]; count: number }> = [];
          for (const branch of branches) {
            const prevLen = groups.length;
            collectFromNodes([branch]);
            while (groups.length > prevLen) branchGroups.push(groups.pop()!);
          }
          pushGroup(branchGroups.flatMap((g) => g.stateKeys), 1);
        }
        continue;
      }
      if (/^s:(STATE_[A-Z0-9_]+)$/.test(node.key)) {
        const stateKey = node.key.slice(2);
        if (!ctx.stateByKey?.get(stateKey)?.is_sea) {
          pushGroup([stateKey], 1);
        }
        continue;
      }
      if (
        node.key === "any_scope_state" ||
        node.key === "any_state" ||
        node.key === "has_building_levels_in_state_region"
      ) {
        const stateKeys = extractIncorporationStateKeysFromBody(node.body, ctx);
        if (stateKeys.length) {
          const countMatch = node.body.match(/\bcount\s*>=\s*(\d+)/);
          pushGroup(stateKeys, countMatch ? Number(countMatch[1]) : 1);
        }
        continue;
      }
      if (node.children.length) {
        collectFromNodes(node.children);
      }
    }
  };

  collectFromNodes(parseCompanyTriggerBlocks(raw));
  return groups;
}

export interface CompanyIncorporationInfo {
  requiresIncorporation: boolean;
  years: number | null;
  startingOwned: boolean;
}

export function evaluateCompanyIncorporationForCountry(
  company: CompanyRecord,
  country: CountryRecord | null | undefined,
  ctx: CompanyRuleContext,
): CompanyIncorporationInfo {
  const groups = companyIncorporationRequirementGroups(company, ctx);
  if (!groups.length) return { requiresIncorporation: false, years: 0, startingOwned: false };
  if (!country) return { requiresIncorporation: true, years: null, startingOwned: false };

  const primaryCultureKeys = (country.primaryCultures || country.primary_cultures || [])
    .map((item) => (typeof item === "string" ? item : item?.key || ""))
    .filter(Boolean);
  const primarySet = new Set(primaryCultureKeys);
  const primaryCultures = primaryCultureKeys
    .map((k) => ctx.cultureByKey?.get(k) || ({ key: k } as CultureRecord));

  // Starting core states (homeland of primary culture)
  const startingCoreStates = new Set<string>();
  for (const stateKey of country.startingStates || []) {
    const sr = ctx.stateByKey?.get(stateKey);
    const homelands = (sr?.homeland_cultures || []).map(refKey).filter(Boolean);
    if (homelands.some((ck) => primarySet.has(ck))) {
      startingCoreStates.add(stateKey);
    }
  }

  let maxYears = 0;
  for (const group of groups) {
    const candidateYears: number[] = [];
    for (const stateKey of group.stateKeys) {
      const sr = ctx.stateByKey?.get(stateKey);
      if (!sr) continue;
      if (startingCoreStates.has(stateKey)) {
        candidateYears.push(0);
      } else {
        const homelands = (sr.homeland_cultures || [])
          .map((ref) => {
            const k = refKey(ref);
            return ctx.cultureByKey?.get(k) || ({ key: k } as CultureRecord);
          })
          .filter((c) => Boolean(c.key));
        let best = 25;
        for (const h of homelands) {
          const res = evaluateCulturePairIncorporation(primaryCultures, h);
          if (res.years < best) best = res.years;
        }
        candidateYears.push(best);
      }
    }
    if (!candidateYears.length) {
      maxYears = Math.max(maxYears, 25);
      continue;
    }
    candidateYears.sort((a, b) => a - b);
    const neededIndex = Math.min(group.count, candidateYears.length) - 1;
    maxYears = Math.max(maxYears, candidateYears[neededIndex]);
  }
  return { requiresIncorporation: true, years: maxYears, startingOwned: maxYears === 0 };
}

const COMPANY_SPECIAL_PREREQUISITE_PATTERNS: readonly [string, RegExp][] = Object.freeze([
  ["power_bloc", /\bis_in_power_bloc\s*=\s*yes\b/],
  ["meiji_restoration", /\bhas_variable\s*=\s*japan_restoration_complete\b/],
  ["recognized", /\b(?:NOT|NOR)\s*=\s*\{[^}]*\bis_country_type\s*=\s*unrecognized\b/],
  ["no_sick_man", /\b(?:NOT|NOR)\s*=\s*\{[^}]*\bhas_modifier\s*=\s*sick_man_of_europe\b/],
  [
    "no_laissez_faire",
    /\b(?:NOT|NOR)\s*=\s*\{[^}]*\bhas_law_or_variant\s*=\s*law_type:law_laissez_faire\b/,
  ],
]);

export const COMPANY_PREREQ_LABELS: Record<string, { zh: string; en: string }> = Object.freeze({
  power_bloc: { zh: "需国家集团", en: "Requires Power Bloc" },
  meiji_restoration: { zh: "需明治维新", en: "Requires Meiji Restoration" },
  recognized: { zh: "需受认可国家", en: "Requires Recognized" },
  no_sick_man: { zh: "需消欧洲病夫", en: "No Sick Man of Europe" },
  no_laissez_faire: { zh: "禁自由放任", en: "Not Laissez-Faire" },
});

export function getCompanySpecialPrerequisiteBadges(company: CompanyRecord): string[] {
  const raw = [company.potential_raw, company.attainable_raw, company.possible_raw]
    .filter(Boolean)
    .join("\n");
  if (!raw) return [];
  const badges: string[] = [];
  for (const [key, pattern] of COMPANY_SPECIAL_PREREQUISITE_PATTERNS) {
    if (pattern.test(raw)) badges.push(key);
  }
  return badges;
}

export function companyMatchesModChangeFilter(
  company: CompanyRecord,
  selectedChanges: Set<string>,
  siteId: SiteId,
): boolean {
  if (selectedChanges.size === 0) return true;
  const info = normalizeModChange(company, siteId);
  if (!info) return false;
  const normalizedKind = info.kind === "modified" ? "adjusted" : info.kind;
  return selectedChanges.has(normalizedKind);
}

export function resolveCompanyToolKindKey(company: CompanyRecord): "historical" | "generic" | "easter_egg" {
  if (company.company_kind === "historical" || company.company_kind === "generic" || company.company_kind === "easter_egg") {
    return company.company_kind;
  }
  const boardKind = getCompanyKindKey(company);
  if (boardKind === "easter_egg") return "easter_egg";
  if (boardKind === "basic") return "generic";
  return "historical";
}

export function companyMatchesComposerFilters(params: {
  company: CompanyRecord;
  searchQuery: string;
  companyName: string;
  selectedCountry: CountryRecord | null;
  selectedKinds: Set<string>;
  selectedCategories: Set<string>;
  selectedPrestigeFilter: string;
  selectedDlcs: Set<string>;
  selectedModChanges: Set<string>;
  restrictionFilter: "all" | "restricted" | "unrestricted";
  unincorporatedOnly: boolean;
  selectedBuildings?: ReadonlySet<string>;
  includeIndustryCharter?: boolean;
  siteId: SiteId;
  ruleCtx: CompanyRuleContext;
}): boolean {
  const {
    company,
    searchQuery,
    companyName,
    selectedCountry,
    selectedKinds,
    selectedCategories,
    selectedPrestigeFilter,
    selectedDlcs,
    selectedModChanges,
    restrictionFilter,
    unincorporatedOnly,
    selectedBuildings,
    includeIndustryCharter = false,
    siteId,
    ruleCtx,
  } = params;

  if (selectedCountry && !companyMatchesCountryPerspective(company, selectedCountry, ruleCtx)) {
    return false;
  }
  if (
    selectedBuildings &&
    selectedBuildings.size > 0 &&
    !companyMatchesBuildingFilter(company, selectedBuildings, includeIndustryCharter)
  ) {
    return false;
  }
  if (!companyMatchesModChangeFilter(company, selectedModChanges, siteId)) return false;
  if (selectedKinds.size > 0 && !selectedKinds.has(resolveCompanyToolKindKey(company))) return false;
  if (selectedCategories.size > 0 && !selectedCategories.has(getCompanyOwnershipCategoryKey(company))) {
    return false;
  }
  if (selectedDlcs.size > 0 && !selectedDlcs.has(getCompanyDlcKey(company))) return false;
  if (selectedPrestigeFilter && selectedPrestigeFilter !== "all") {
    const pKind = getCompanyPrestigeKindKey(company);
    if (selectedPrestigeFilter === "any" && pKind === "none") return false;
    if (selectedPrestigeFilter === "none" && pKind !== "none") return false;
    if (selectedPrestigeFilter === "generic_only" && pKind !== "generic_only") return false;
    if (selectedPrestigeFilter === "special_only" && pKind !== "special_only") return false;
  }
  if (restrictionFilter === "restricted" && !companyHasCultureOrCountryRestriction(company)) {
    return false;
  }
  if (restrictionFilter === "unrestricted" && companyHasCultureOrCountryRestriction(company)) {
    return false;
  }
  if (unincorporatedOnly && companyRequiresIncorporation(company)) return false;

  const q = searchQuery.trim().toLowerCase();
  if (q) {
    const blob = `${companyName} ${company.key}`.toLowerCase();
    if (!blob.includes(q)) return false;
  }
  return true;
}

// ============================================================================
// URL Query Serialization (100% compatible with 1.x /company/solver & /composer)
// ============================================================================

export function companyMatchesLocationFilter(
  company: CompanyRecord,
  allowedStateKeySet: ReadonlySet<string>,
  ctx: CompanyRuleContext,
  strictLocationOnly = false,
): boolean {
  if (allowedStateKeySet.size === 0) return true;
  if (!ctx.stateRegions?.length) return true;
  const resolved = resolveCompanyLocationStates(company, {
    stateRegions: ctx.stateRegions,
    stateByKey: ctx.stateByKey || new Map(),
    strategicByKey: ctx.strategicByKey || new Map(),
    geographicByKey: ctx.geographicByKey || new Map(),
  });
  // Companies with no specific geographic/state HQ constraint can be founded anywhere unless strictLocationOnly is checked
  if (!resolved.enabled || !resolved.allKeys.length) return !strictLocationOnly;
  return resolved.allKeys.some((sk) => allowedStateKeySet.has(sk));
}

export interface CompanySolverFilterState {
  selectedBuildings: string[];
  autoCompanyCount: boolean;
  companyCount: number;
  selectedPrestigeGoods: string[];
  unrestrictedOnly: boolean;
  excludeConstructionCompany: boolean;
  excludeGenericCompanies: boolean;
  excludeEasterEggCompanies: boolean;
  selectedCountryTag: string;
  selectedStrategicRegions: string[];
  selectedStateRegions: string[];
  strictLocationOnly?: boolean;
  sortBy: CompanySolverSortBy;
  requiredCompanies: string[];
  excludedCompanies: string[];
  selectedKinds: string[];
  selectedDlcs: string[];
  selectedModChanges: string[];
}

export function createDefaultSolverFilterState(): CompanySolverFilterState {
  return {
    selectedBuildings: [],
    autoCompanyCount: true,
    companyCount: 1,
    selectedPrestigeGoods: [],
    unrestrictedOnly: false,
    excludeConstructionCompany: false,
    excludeGenericCompanies: false,
    excludeEasterEggCompanies: false,
    selectedCountryTag: "",
    selectedStrategicRegions: [],
    selectedStateRegions: [],
    strictLocationOnly: false,
    sortBy: "default",
    requiredCompanies: [],
    excludedCompanies: [],
    selectedKinds: [],
    selectedDlcs: [],
    selectedModChanges: [],
  };
}

export function encodeSolverStateToQuery(state: CompanySolverFilterState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.selectedBuildings.length) params.set("b", state.selectedBuildings.join(","));
  if (!state.autoCompanyCount && Number.isInteger(state.companyCount)) {
    params.set("n", String(state.companyCount));
  }
  if (state.selectedPrestigeGoods.length) params.set("p", state.selectedPrestigeGoods.join(","));
  if (state.unrestrictedOnly) params.set("u", "1");
  if (state.excludeConstructionCompany) params.set("ec", "1");
  if (state.excludeGenericCompanies) params.set("eg", "1");
  if (state.excludeEasterEggCompanies) params.set("ee", "1");
  if (state.selectedCountryTag) params.set("ctry", state.selectedCountryTag);
  if (state.selectedStrategicRegions?.length) params.set("sr", state.selectedStrategicRegions.join(","));
  if (state.selectedStateRegions?.length) params.set("st", state.selectedStateRegions.join(","));
  if (
    state.strictLocationOnly &&
    ((state.selectedStrategicRegions?.length || 0) > 0 || (state.selectedStateRegions?.length || 0) > 0)
  ) {
    params.set("sro", "1");
  }
  if (state.sortBy && state.sortBy !== "default") params.set("sort", state.sortBy);
  if (state.requiredCompanies.length) params.set("req", state.requiredCompanies.join(","));
  if (state.excludedCompanies.length) params.set("exc", state.excludedCompanies.join(","));
  if (state.selectedKinds.length) params.set("kind", state.selectedKinds.join(","));
  if (state.selectedDlcs.length) params.set("dlc", state.selectedDlcs.join(","));
  if (state.selectedModChanges.length) params.set("vc", state.selectedModChanges.join(","));
  return params;
}

function parseCsvParam(params: URLSearchParams, key: string): string[] {
  const raw = params.get(key) || "";
  if (!raw) return [];
  return [...new Set(raw.split(",").map((s) => s.trim()).filter(Boolean))];
}

export function decodeSolverQueryToState(
  query: URLSearchParams,
  ctx: {
    validBuildingKeys: Set<string>;
    companyByKey: Map<string, CompanyRecord>;
    countryByTag: Map<string, CountryRecord>;
  },
): CompanySolverFilterState | null {
  const keys = ["b", "n", "p", "u", "ec", "eg", "ee", "ctry", "sr", "st", "sro", "sort", "req", "exc", "kind", "dlc", "vc"];
  if (!keys.some((k) => query.has(k))) return null;

  const base = createDefaultSolverFilterState();
  base.selectedBuildings = parseCsvParam(query, "b").filter(
    (k) => ctx.validBuildingKeys.size === 0 || ctx.validBuildingKeys.has(k),
  );
  base.selectedPrestigeGoods = parseCsvParam(query, "p");
  base.unrestrictedOnly = query.get("u") === "1";
  base.excludeConstructionCompany = query.get("ec") === "1";
  base.excludeGenericCompanies = query.get("eg") === "1";
  base.excludeEasterEggCompanies = query.get("ee") === "1";
  const rawCtry = String(query.get("ctry") || "").trim().toUpperCase();
  base.selectedCountryTag = rawCtry && ctx.countryByTag.has(rawCtry) ? rawCtry : "";
  if (base.selectedCountryTag) base.unrestrictedOnly = false;
  base.selectedStrategicRegions = parseCsvParam(query, "sr");
  base.selectedStateRegions = parseCsvParam(query, "st");
  base.strictLocationOnly = query.get("sro") === "1";
  const rawSort = String(query.get("sort") || "default").trim() as CompanySolverSortBy;
  base.sortBy = COMPANY_SOLVER_SORT_OPTIONS.includes(rawSort) ? rawSort : "default";
  base.requiredCompanies = parseCsvParam(query, "req").filter((k) => ctx.companyByKey.has(k));
  const reqSet = new Set(base.requiredCompanies);
  base.excludedCompanies = parseCsvParam(query, "exc").filter(
    (k) => ctx.companyByKey.has(k) && !reqSet.has(k),
  );
  base.selectedKinds = parseCsvParam(query, "kind").filter(
    (k) =>
      !(base.excludeGenericCompanies && k === "generic") &&
      !(base.excludeEasterEggCompanies && k === "easter_egg"),
  );
  base.selectedDlcs = parseCsvParam(query, "dlc");
  base.selectedModChanges = parseCsvParam(query, "vc").filter(
    (k) => k === "added" || k === "adjusted",
  );

  const rawN = Number(query.get("n"));
  if (Number.isInteger(rawN) && rawN >= 1 && rawN <= COMPANY_SOLVER_MAX_COMPANIES) {
    base.companyCount = rawN;
    base.autoCompanyCount = false;
  } else {
    base.companyCount = Math.max(1, base.requiredCompanies.length || 1);
    base.autoCompanyCount = true;
  }
  return base;
}

export interface CompanyComposerUrlState {
  selectedCompanyKeys: string[];
  selectedExtensions: Record<string, string[]>;
  selectedCountryTag: string;
}

export function encodeComposerStateToQuery(state: CompanyComposerUrlState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.selectedCompanyKeys.length) {
    params.set("c", state.selectedCompanyKeys.join(","));
  }
  const extEntries: string[] = [];
  for (const ck of state.selectedCompanyKeys) {
    const list = (state.selectedExtensions[ck] || []).filter(Boolean);
    if (list.length) extEntries.push(`${ck}:${list.join("+")}`);
  }
  if (extEntries.length) params.set("e", extEntries.join(","));
  if (state.selectedCountryTag) params.set("ctry", state.selectedCountryTag);
  return params;
}

export function decodeComposerQueryToState(
  query: URLSearchParams,
  ctx: {
    companyByKey: Map<string, CompanyRecord>;
    countryByTag: Map<string, CountryRecord>;
  },
): CompanyComposerUrlState | null {
  if (!query.has("c") && !query.has("e") && !query.has("ctry")) return null;
  const selectedCompanyKeys = parseCsvParam(query, "c").filter((k) => ctx.companyByKey.has(k));
  const selectedExtensions: Record<string, string[]> = {};
  for (const part of (query.get("e") || "").split(",")) {
    const idx = part.indexOf(":");
    if (idx <= 0) continue;
    const ck = part.slice(0, idx).trim();
    const list = part
      .slice(idx + 1)
      .split("+")
      .map((s) => s.trim())
      .filter(Boolean);
    if (ck && list.length) selectedExtensions[ck] = list;
  }
  const rawCtry = String(query.get("ctry") || "").trim().toUpperCase();
  const selectedCountryTag = rawCtry && ctx.countryByTag.has(rawCtry) ? rawCtry : "";
  return { selectedCompanyKeys, selectedExtensions, selectedCountryTag };
}

export function formatComposedProsperityModifierValue(
  mod: ComposedProsperityModifier,
  i18n: I18nRuntime,
): string {
  // Single-company unmodified modifier: keep official localized value verbatim
  if (!mod._stackedCount || mod._stackedCount <= 1) {
    return formatEconomyModifierValue(mod, i18n);
  }
  const num = Number(mod.value);
  if (!Number.isFinite(num)) return formatEconomyModifierValue(mod, i18n);

  const origLocVal = mod._originalValueLocKey
    ? entityText(i18n, { loc: { value: mod._originalValueLocKey } }, "value", "")
    : "";
  const origRaw = String(mod._originalValueRaw || "");
  const looksPercent =
    origLocVal.includes("%") ||
    origRaw.includes("%") ||
    /_mult$|_impact$|_throughput_add$|_efficiency_add$|_rate_add$|_chance_add$|_ratio_add$/i.test(
      mod.key,
    );

  if (looksPercent) {
    const pct = Math.round(num * 10000) / 100;
    return `${pct > 0 ? "+" : ""}${pct}%`;
  }
  const rounded = Math.round(num * 100) / 100;
  return `${rounded > 0 ? "+" : ""}${rounded}`;
}

export function solutionToComposerExtensions(
  solution: CompanySolverSolution,
): Record<string, string[]> {
  const extensions: Record<string, string[]> = {};
  (solution.companyKeys || []).forEach((companyKey, index) => {
    const picked = (solution.selectedExtensionKeys?.[index] || []).filter(Boolean);
    if (picked.length > 0) extensions[companyKey] = picked;
  });
  return extensions;
}

export function buildSolverSolutionsXlsxSheets(params: {
  solutions: CompanySolverSolution[];
  targetBuildingKeys: string[];
  companyByKey: Map<string, CompanyRecord>;
  buildingByKey: Map<string, BuildingRecord>;
  prestigeByKey: Map<string, PrestigeGoodRecord>;
  metaByKey: Map<string, SolverCompanyMeta>;
  i18n: I18nRuntime;
  locale: Locale;
}): XlsxSheetInput[] {
  const { solutions, targetBuildingKeys, companyByKey, buildingByKey, prestigeByKey, metaByKey, i18n, locale } =
    params;
  const isEn = !isChineseLocale(locale);
  const targetNames = targetBuildingKeys.map((bk) =>
    entityText(i18n, buildingByKey.get(bk) || { key: bk }, "name", bk),
  );

  const summaryRows = solutions.map((sol, idx) => {
    const comps = sol.companyKeys.map((ck) => companyByKey.get(ck)).filter(Boolean) as CompanyRecord[];
    const compNames = comps.map((c) => entityText(i18n, c, "name", c.key)).join(" + ");
    const extNames = (sol.selectedExtensionKeys || [])
      .flat()
      .filter(Boolean)
      .map((bk) => entityText(i18n, buildingByKey.get(bk) || { key: bk }, "name", bk));
    const prestigeKeys = [...new Set(sol.companyKeys.flatMap((ck) => metaByKey.get(ck)?._prestigeKeys || []))];
    const prestigeNames = prestigeKeys.map((pk) =>
      entityText(i18n, prestigeByKey.get(pk) || { key: pk }, "name", pk),
    );
    const maxYears = sol.companyKeys.reduce((acc, ck) => {
      const m = metaByKey.get(ck);
      if (!m?._requiresStateIncorporation) return acc;
      const y = Number(m._incorporationYears);
      return Number.isFinite(y) ? Math.max(acc, y) : acc;
    }, 0);
    return [
      idx + 1,
      sol.companyKeys.length,
      compNames,
      extNames.join(", "),
      (sol.extraCoverageKeys || []).length,
      prestigeNames.length,
      prestigeNames.join(", "),
      maxYears >= UNKNOWN_INCORPORATION_YEARS ? (tLocale(locale, "ui.unknown", "Unknown")) : maxYears,
    ];
  });

  const targetSheet: XlsxSheetInput = {
    name: tLocale(locale, "v2.ui.2cddb78f", "Targets"),
    headers: isEn ? ["Target Building", "Key"] : ["目标建筑", "Key"],
    rows: targetBuildingKeys.map((bk, i) => [targetNames[i], bk]),
  };

  const solutionsSheet: XlsxSheetInput = {
    name: tLocale(locale, "v2.ui.617babe5", "Solutions"),
    headers: isEn
      ? ["#", "Slots", "Companies", "Extensions Used", "Extra Buildings", "Prestige Count", "Prestige Goods", "Max Incorp. Years"]
      : ["序号", "公司数", "公司组合", "使用扩展建筑", "额外建筑数", "名贵商品数", "名贵商品", "最长整合年限"],
    rows: summaryRows,
  };

  return [solutionsSheet, targetSheet];
}

export function buildSolverSolutionsMarkdown(params: {
  solutions: CompanySolverSolution[];
  targetBuildingKeys: string[];
  companyByKey: Map<string, CompanyRecord>;
  buildingByKey: Map<string, BuildingRecord>;
  prestigeByKey: Map<string, PrestigeGoodRecord>;
  metaByKey: Map<string, SolverCompanyMeta>;
  i18n: I18nRuntime;
  locale: Locale;
  total: number;
}): string {
  const { solutions, targetBuildingKeys, companyByKey, buildingByKey, prestigeByKey, metaByKey, i18n, locale, total } =
    params;
  const targets = targetBuildingKeys
    .map((bk) => entityText(i18n, buildingByKey.get(bk) || { key: bk }, "name", bk))
    .join(", ");
  const lines = [
    `# ${tLocale(locale, "v2.ui.183600b7", "Company Solver Solutions")}`,
    `- ${tLocale(locale, "v2.ui.ff3d6b32", "Target Buildings")}: ${targets}`,
    `- ${tLocale(locale, "v2.ui.01bdb96b", "Total Solutions")}: ${total} (${tLocale(locale, "v2.ui.770a56ed", "exported")} ${solutions.length})`,
    "",
  ];
  solutions.slice(0, 30).forEach((sol, idx) => {
    const compNames = sol.companyKeys
      .map((ck) => entityText(i18n, companyByKey.get(ck) || { key: ck }, "name", ck))
      .join(" + ");
    const prestigeKeys = [...new Set(sol.companyKeys.flatMap((ck) => metaByKey.get(ck)?._prestigeKeys || []))];
    const pText = prestigeKeys
      .map((pk) => entityText(i18n, prestigeByKey.get(pk) || { key: pk }, "name", pk))
      .join(", ");
    lines.push(
      `${idx + 1}. **${compNames}** (${tLocale(locale, "v2.ui.0c014cf2", "Extra")}: ${(sol.extraCoverageKeys || []).length}${pText ? ` · ${tLocale(locale, "v2.ui.443533e4", "Prestige")}: ${pText}` : ""})`,
    );
  });
  return lines.join("\n");
}

export function buildComposerSummaryXlsxSheets(params: {
  summary: CompanyCompositionResult;
  buildingByKey: Map<string, BuildingRecord>;
  prestigeByKey: Map<string, PrestigeGoodRecord>;
  i18n: I18nRuntime;
  locale: Locale;
}): XlsxSheetInput[] {
  const { summary, buildingByKey, prestigeByKey, i18n, locale } = params;
  const isEn = !isChineseLocale(locale);

  const companiesSheet: XlsxSheetInput = {
    name: tLocale(locale, "v2.ui.182c5870", "Companies"),
    headers: isEn
      ? ["Company", "Key", "Fixed Buildings", "Selected Extensions", "Prestige Goods"]
      : ["公司", "Key", "主营建筑", "已选扩展建筑", "名贵商品"],
    rows: summary.selectedCompanies.map((c) => {
      const fixed = (c.building_types || [])
        .map((item) => (typeof item === "string" ? item : item?.key || ""))
        .filter(Boolean)
        .map((bk) => entityText(i18n, buildingByKey.get(bk) || { key: bk }, "name", bk))
        .join(", ");
      const exts = (summary.selectedExtensionKeysByCompany[c.key] || [])
        .map((bk) => entityText(i18n, buildingByKey.get(bk) || { key: bk }, "name", bk))
        .join(", ");
      const pg = (c.possible_prestige_goods || [])
        .map((item) => (typeof item === "string" ? item : item?.key || ""))
        .filter(Boolean)
        .map((pk) => entityText(i18n, prestigeByKey.get(pk) || { key: pk }, "name", pk))
        .join(", ");
      return [entityText(i18n, c, "name", c.key), c.key, fixed, exts, pg];
    }),
  };

  const coveredKeys = Object.keys(summary.buildingSources);
  const buildingsSheet: XlsxSheetInput = {
    name: tLocale(locale, "v2.ui.ceec8660", "Covered Buildings"),
    headers: isEn ? ["Building", "Key", "Covered By Companies", "Overlap Count"] : ["建筑", "Key", "覆盖公司", "重叠数"],
    rows: coveredKeys.map((bk) => {
      const sources = (summary.buildingSources[bk] || []).map((ck) => {
        const comp = summary.selectedCompanies.find((c) => c.key === ck);
        return entityText(i18n, comp || { key: ck }, "name", ck);
      });
      return [
        entityText(i18n, buildingByKey.get(bk) || { key: bk }, "name", bk),
        bk,
        sources.join(", "),
        sources.length,
      ];
    }),
  };

  const prosperitySheet: XlsxSheetInput = {
    name: tLocale(locale, "v2.ui.934a2a92", "Prosperity Effects"),
    headers: isEn ? ["Category", "Modifier", "Value", "Sources"] : ["类别", "效果", "叠加数值", "来源公司"],
    rows: summary.prosperityGroups.flatMap((g) =>
      g.modifiers.map((m) => [
        g.key,
        entityText(i18n, m, "name", m.key),
        formatComposedProsperityModifierValue(m, i18n),
        (m.sourceCompanyKeys || [])
          .map((ck) => {
            const comp = summary.selectedCompanies.find((c) => c.key === ck);
            return entityText(i18n, comp || { key: ck }, "name", ck);
          })
          .join(", "),
      ]),
    ),
  };

  return [companiesSheet, buildingsSheet, prosperitySheet];
}

export function buildComposerSummaryMarkdown(params: {
  summary: CompanyCompositionResult;
  buildingByKey: Map<string, BuildingRecord>;
  prestigeByKey: Map<string, PrestigeGoodRecord>;
  i18n: I18nRuntime;
  locale: Locale;
}): string {
  const { summary, buildingByKey, prestigeByKey, i18n, locale } = params;
  const compNames = summary.selectedCompanies.map((c) => entityText(i18n, c, "name", c.key));
  const bNames = Object.keys(summary.buildingSources).map((bk) =>
    entityText(i18n, buildingByKey.get(bk) || { key: bk }, "name", bk),
  );
  const pNames = summary.prestigeGoods.map((pg) =>
    entityText(i18n, prestigeByKey.get(pg.key) || pg, "name", pg.key),
  );
  const lines = [
    `# ${tLocale(locale, "v2.ui.fbc4cc9b", "Company Composer Summary")}`,
    `- ${tLocale(locale, "v2.ui.182c5870", "Companies")} (${compNames.length}): ${compNames.join(" + ")}`,
    `- ${tLocale(locale, "v2.ui.ceec8660", "Covered Buildings")} (${bNames.length}): ${bNames.join(", ")}`,
    ...(pNames.length ? [`- ${tLocale(locale, "nav.prestigeGoods", "Prestige Goods")} (${pNames.length}): ${pNames.join(", ")}`] : []),
    "",
    `## ${tLocale(locale, "v2.ui.b02900e1", "Stacked Prosperity Effects")}`,
    ...summary.prosperityGroups.flatMap((g) =>
      g.modifiers.map(
        (m) => `- ${entityText(i18n, m, "name", m.key)}: ${formatComposedProsperityModifierValue(m, i18n)}`,
      ),
    ),
  ];
  return lines.join("\n");
}
