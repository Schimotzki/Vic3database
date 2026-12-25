import { entityText, formatNumber, localizedCompare, type I18nRuntime, tLocale } from "../i18n";
import { getSiteManifest } from "../site-manifest";
import type { XlsxCellValue, XlsxSheetInput } from "../export/xlsx-exporter";
import type {
  BuildingRecord,
  CountryRecord,
  GeographicRegionRecord,
  Locale,
  SiteId,
  StateRegionRecord,
  StrategicRegionRecord,
  VanillaRegionBaselineEntry,
} from "../types";
import {
  compareStateResourcesWithBaseline,
  getStateMapiBonus,
  hasStateMapiTrait,
  isSeaStateRegion,
  isSeaStrategicRegion,
  summarizeStateResources,
  type ResourceBreakdown,
  type ResourceDelta,
} from "./region-resource-engine";
import { buildingIconUrlByKey, getResourceDisplayName } from "../map/map-layers";

export type StateStatResourceGroupKey =
  | "mining"
  | "forest"
  | "fishing"
  | "oil"
  | "other"
  | "staples"
  | "ranching"
  | "plantations";

export const STATE_STAT_RESOURCE_GROUP_ORDER: readonly StateStatResourceGroupKey[] = [
  "mining",
  "forest",
  "fishing",
  "oil",
  "other",
  "staples",
  "ranching",
  "plantations",
];

const CORE_RESOURCE_PRIORITY: readonly string[] = [
  "building_coal_mine",
  "building_iron_mine",
  "building_sulfur_mine",
  "building_lead_mine",
  "building_copper_mine",
  "building_gold_mine",
  "building_gold_field",
  "building_oil_rig",
  "building_rubber_plantation",
  "building_logging_camp",
  "building_fishing_wharf",
  "building_whaling_station",
];

export type StateStatSplitMode = "all" | "split" | "whole";
export type StateStatDiffMode = "all" | "changed" | "increased" | "decreased";
export type StateStatSortDir = "asc" | "desc";

export interface StateStatisticsRow {
  state: StateRegionRecord;
  key: string;
  name: string;
  strategicRegionKey: string;
  strategicRegionName: string;
  geographicRegionKeys: string[];
  ownerTags: string[];
  ownerPopulation: Record<string, number>;
  isSplit: boolean;
  population: number;
  arableLand: number;
  hasMapi: boolean;
  mapiBonus: number;
  resources: Record<string, ResourceBreakdown>;
  arableResources: string[];
  totalResourceSlots: number;
  baselineDiff: {
    arable: ResourceDelta;
    resourcesByKey: Record<string, ResourceDelta>;
    totalResourceDelta: number;
    changedCount: number;
    hasAnyDiff: boolean;
    hasArableBaseline: boolean;
  } | null;
}

export interface StateStatisticsFilterCriteria {
  query?: string;
  strategicRegionKey?: string;
  geographicRegionKey?: string;
  ownerTag?: string;
  resourceKeys?: string[];
  resourceLogic?: "AND" | "OR";
  onlyMapi?: boolean;
  splitMode?: StateStatSplitMode;
  diffMode?: StateStatDiffMode;
}

export interface StateStatisticsTableResourceAggregate {
  key: string;
  group: StateStatResourceGroupKey;
  kind: "resource" | "discoverable" | "arable";
  amount: number;
  capped: number;
  discovered: number;
  undiscovered: number;
  baselineAmount: number;
  delta: number;
  hasDelta: boolean;
  regionCount: number;
  byRegion: Array<{ key: string; name: string; amount: number; discovered: number; undiscovered: number }>;
}

export interface StateStatisticsSplitRegionInfo {
  key: string;
  name: string;
  totalPopulation: number;
  owners: Array<{ tag: string; population: number; sharePct: number }>;
}

export interface StateStatisticsOwnerBreakdown {
  tag: string;
  population: number;
  sharePct: number;
  stateCount: number;
}

export interface StateStatisticsSelectionSummary {
  stateCount: number;
  population: number;
  populationSharePct: number;
  arableLand: number;
  arableSharePct: number;
  arableDelta: number;
  hasArableBaseline: boolean;
  totalResourceSlots: number;
  totalResourceDelta: number;
  splitStateCount: number;
  splitResourceExcluded: boolean;
  splitRegions: StateStatisticsSplitRegionInfo[];
  ownerBreakdown: StateStatisticsOwnerBreakdown[];
  groupedResources: Array<{
    group: StateStatResourceGroupKey;
    items: StateStatisticsTableResourceAggregate[];
  }>;
}

export function classifyStateStatResourceGroup(key: string): StateStatResourceGroupKey {
  if (
    [
      "building_coal_mine",
      "building_iron_mine",
      "building_copper_mine",
      "building_lead_mine",
      "building_sulfur_mine",
      "building_gold_mine",
      "building_gold_field",
      "building_uranium_mine",
      "building_bauxite_mine",
      "building_rare_earths_mine",
      "building_commonores_mine",
      "building_advancedores_mine",
    ].includes(key) ||
    /_mine$/i.test(key)
  ) {
    return "mining";
  }
  if (["building_logging_camp", "building_rubber_plantation"].includes(key)) return "forest";
  if (["building_fishing_wharf", "building_whaling_station"].includes(key)) return "fishing";
  if (["building_oil_rig", "building_natural_gas_rig"].includes(key) || /_rig$/i.test(key)) return "oil";
  if (
    [
      "building_wheat_farm",
      "building_rye_farm",
      "building_rice_farm",
      "building_maize_farm",
      "building_millet_farm",
    ].includes(key)
  ) {
    return "staples";
  }
  if (["building_livestock_ranch", "building_vineyard"].includes(key)) return "ranching";
  if (
    [
      "building_coffee_plantation",
      "building_tea_plantation",
      "building_tobacco_plantation",
      "building_opium_plantation",
      "building_banana_plantation",
      "building_sugar_plantation",
      "building_silk_plantation",
      "building_cotton_plantation",
      "building_dye_plantation",
    ].includes(key) ||
    /_plantation$/i.test(key)
  ) {
    return "plantations";
  }
  return "other";
}

export function getStateStatResourceGroupLabel(
  group: StateStatResourceGroupKey,
  locale: Locale,
): string {
  switch (group) {
    case "mining":
      return tLocale(locale, "v2.ui.236e3090", "Mining & Minerals");
    case "forest":
      return tLocale(locale, "board.stateStatistics.group.forest", "Forestry & Rubber");
    case "fishing":
      return tLocale(locale, "board.stateStatistics.group.fishing", "Fishing & Whaling");
    case "oil":
      return tLocale(locale, "v2.ui.9422d825", "Oil & Gas");
    case "other":
      return tLocale(locale, "v2.ui.d0231386", "Other Resources");
    case "staples":
      return tLocale(locale, "v2.ui.05c1d44e", "Staple Farms");
    case "ranching":
      return tLocale(locale, "v2.ui.09bb7a9a", "Ranches & Vineyards");
    case "plantations":
      return tLocale(locale, "v2.ui.91435ae0", "Plantations");
  }
}

export function resolveStateStatResourceIconUrl(
  resourceKey: string,
  buildingsByKey: ReadonlyMap<string, BuildingRecord>,
  siteId: SiteId,
): string {
  const builtin = buildingIconUrlByKey(resourceKey);
  if (builtin) return builtin;
  const b = buildingsByKey.get(resourceKey);
  const icon = b?.icon;
  const rawPath = typeof icon === "string" ? icon : icon?.site_path || "";
  if (!rawPath) return "";
  if (/^(?:https?:|data:|\/)/i.test(rawPath)) return rawPath;
  const manifest = getSiteManifest(siteId);
  const clean = rawPath.replace(/^\/+/, "");
  return manifest.slug ? `/${manifest.slug}/${clean}` : `/${clean}`;
}

export function collectDatasetResourceKeys(
  stateRegions: StateRegionRecord[],
  strategicRegions: StrategicRegionRecord[],
): string[] {
  const seaSrKeys = new Set(strategicRegions.filter(isSeaStrategicRegion).map((sr) => sr.key));
  const seen = new Set<string>();
  for (const st of stateRegions) {
    if (isSeaStateRegion(st, seaSrKeys)) continue;
    const summary = summarizeStateResources(st);
    for (const k of Object.keys(summary.resources)) {
      if ((summary.resources[k]?.totalPotential ?? 0) > 0) seen.add(k);
    }
  }
  const priorityMap = new Map(CORE_RESOURCE_PRIORITY.map((k, idx) => [k, idx]));
  return [...seen].sort((a, b) => {
    const pa = priorityMap.has(a) ? priorityMap.get(a)! : 999;
    const pb = priorityMap.has(b) ? priorityMap.get(b)! : 999;
    if (pa !== pb) return pa - pb;
    return a.localeCompare(b);
  });
}

export function buildGeographicStateLookup(
  geographicRegions: GeographicRegionRecord[],
  strategicRegions: StrategicRegionRecord[],
): Map<string, Set<string>> {
  const srStates = new Map<string, string[]>();
  for (const sr of strategicRegions) {
    srStates.set(
      sr.key,
      (sr.states || []).map((s) => s.key).filter(Boolean),
    );
  }
  const map = new Map<string, Set<string>>();
  for (const gr of geographicRegions) {
    const keys = new Set<string>();
    for (const s of gr.state_regions || []) {
      if (s?.key) keys.add(s.key);
    }
    for (const sr of gr.strategic_regions || []) {
      for (const stKey of srStates.get(sr.key) || []) {
        keys.add(stKey);
      }
    }
    map.set(gr.key, keys);
  }
  return map;
}

export function buildStateStatisticsRows(options: {
  stateRegions: StateRegionRecord[];
  strategicRegions: StrategicRegionRecord[];
  geographicRegions: GeographicRegionRecord[];
  vanillaBaseline: Record<string, VanillaRegionBaselineEntry> | null;
  i18n: I18nRuntime;
  countryPerspectiveTag?: string;
}): StateStatisticsRow[] {
  const {
    stateRegions,
    strategicRegions,
    geographicRegions,
    vanillaBaseline,
    i18n,
    countryPerspectiveTag = "",
  } = options;

  const seaSrKeys = new Set(strategicRegions.filter(isSeaStrategicRegion).map((sr) => sr.key));
  const srByKey = new Map(strategicRegions.map((sr) => [sr.key, sr]));
  const geoLookup = buildGeographicStateLookup(geographicRegions, strategicRegions);
  const geoKeysByState = new Map<string, string[]>();
  for (const [gKey, stSet] of geoLookup.entries()) {
    for (const stKey of stSet) {
      const list = geoKeysByState.get(stKey) || [];
      list.push(gKey);
      geoKeysByState.set(stKey, list);
    }
  }

  const perspectiveUpper = countryPerspectiveTag.trim().toUpperCase();
  const rows: StateStatisticsRow[] = [];

  for (const st of stateRegions) {
    if (!st?.key || isSeaStateRegion(st, seaSrKeys)) continue;
    const summary = summarizeStateResources(st);
    const ownerPop: Record<string, number> = {};
    for (const entry of st.starting_population_by_owner || []) {
      if (!entry?.tag) continue;
      const tag = String(entry.tag).toUpperCase();
      ownerPop[tag] = (ownerPop[tag] || 0) + Math.max(0, Number(entry.population) || 0);
    }
    const ownerTagSet = new Set<string>([
      ...Object.keys(ownerPop),
      ...(st.starting_owners || []).map((o) => String(o?.tag || "").toUpperCase()).filter(Boolean),
    ]);
    const ownerTags = [...ownerTagSet];
    const isSplit = ownerTags.length > 1;
    const population = perspectiveUpper
      ? ownerPop[perspectiveUpper] || 0
      : Math.max(0, Number(st.starting_population) || 0);

    const srKey = st.strategic_region_key || st.strategic_regions?.[0]?.key || "";
    const srObj = srByKey.get(srKey) || st.strategic_regions?.[0] || null;
    const strategicRegionName = srObj ? entityText(i18n, srObj, "name", srKey) : srKey;

    const totalResourceSlots = Object.values(summary.resources).reduce(
      (sum, item) => sum + item.totalPotential,
      0,
    );
    const arableResources = (st.arable_resources || [])
      .map((item) => (typeof item === "string" ? item : item?.key || ""))
      .filter(Boolean);

    let baselineDiff: StateStatisticsRow["baselineDiff"] = null;
    if (vanillaBaseline && vanillaBaseline[st.key]) {
      const cmp = compareStateResourcesWithBaseline(st, vanillaBaseline[st.key]);
      const resourcesByKey: Record<string, ResourceDelta> = {};
      let totalResourceDelta = 0;
      let changedCount = cmp.arable.delta !== 0 ? 1 : 0;
      for (const d of cmp.resources) {
        resourcesByKey[d.key] = d;
        totalResourceDelta += d.delta;
        if (d.delta !== 0) changedCount += 1;
      }
      baselineDiff = {
        arable: cmp.arable,
        resourcesByKey,
        totalResourceDelta,
        changedCount,
        hasAnyDiff: changedCount > 0,
        hasArableBaseline: cmp.hasArableBaseline,
      };
    }

    rows.push({
      state: st,
      key: st.key,
      name: entityText(i18n, st, "name", st.key),
      strategicRegionKey: srKey,
      strategicRegionName,
      geographicRegionKeys: geoKeysByState.get(st.key) || [],
      ownerTags,
      ownerPopulation: ownerPop,
      isSplit,
      population,
      arableLand: summary.arableLand,
      hasMapi: hasStateMapiTrait(st),
      mapiBonus: getStateMapiBonus(st),
      resources: summary.resources,
      arableResources,
      totalResourceSlots,
      baselineDiff,
    });
  }

  return rows;
}

export function filterStateStatisticsRows(
  rows: readonly StateStatisticsRow[],
  criteria: StateStatisticsFilterCriteria,
  countryNameByTag?: ReadonlyMap<string, string>,
): StateStatisticsRow[] {
  const q = (criteria.query || "").trim().toLowerCase();
  const ownerUpper = (criteria.ownerTag || "").trim().toUpperCase();
  const resKeys = (criteria.resourceKeys || []).filter(Boolean);
  const logic = criteria.resourceLogic || "AND";
  const splitMode = criteria.splitMode || "all";
  const diffMode = criteria.diffMode || "all";

  return rows.filter((row) => {
    if (criteria.strategicRegionKey && row.strategicRegionKey !== criteria.strategicRegionKey) {
      return false;
    }
    if (
      criteria.geographicRegionKey &&
      !row.geographicRegionKeys.includes(criteria.geographicRegionKey)
    ) {
      return false;
    }
    if (ownerUpper && !row.ownerTags.includes(ownerUpper)) {
      return false;
    }
    if (criteria.onlyMapi && !row.hasMapi) {
      return false;
    }
    if (splitMode === "split" && !row.isSplit) return false;
    if (splitMode === "whole" && row.isSplit) return false;

    if (diffMode !== "all" && row.baselineDiff) {
      if (diffMode === "changed" && !row.baselineDiff.hasAnyDiff) return false;
      const net = row.baselineDiff.totalResourceDelta + row.baselineDiff.arable.delta;
      if (diffMode === "increased" && net <= 0) return false;
      if (diffMode === "decreased" && net >= 0) return false;
    }

    if (resKeys.length > 0) {
      const check = (rk: string) =>
        (row.resources[rk]?.totalPotential ?? 0) > 0 || row.arableResources.includes(rk);
      const passed = logic === "OR" ? resKeys.some(check) : resKeys.every(check);
      if (!passed) return false;
    }

    if (q) {
      const ownerNames = row.ownerTags
        .map((tag) => `${tag} ${countryNameByTag?.get(tag) || ""}`)
        .join(" ");
      const hay = `${row.name} ${row.key} ${row.strategicRegionName} ${row.strategicRegionKey} ${ownerNames}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
}

export function sortStateStatisticsRows(
  rows: readonly StateStatisticsRow[],
  sortBy: string,
  sortDir: StateStatSortDir,
  locale: Locale,
): StateStatisticsRow[] {
  const dir = sortDir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    let cmp = 0;
    if (sortBy === "name") {
      cmp = localizedCompare(a.name, b.name, locale);
    } else if (sortBy === "population") {
      cmp = a.population - b.population;
    } else if (sortBy === "arableLand") {
      cmp = a.arableLand - b.arableLand;
    } else if (sortBy === "totalResourceSlots") {
      cmp = a.totalResourceSlots - b.totalResourceSlots;
    } else if (sortBy === "mapiBonus") {
      cmp = a.mapiBonus - b.mapiBonus;
    } else if (sortBy === "arableDelta") {
      cmp = (a.baselineDiff?.arable.delta ?? 0) - (b.baselineDiff?.arable.delta ?? 0);
    } else if (sortBy === "totalResourceDelta") {
      cmp = (a.baselineDiff?.totalResourceDelta ?? 0) - (b.baselineDiff?.totalResourceDelta ?? 0);
    } else if (sortBy.startsWith("resource:")) {
      const rKey = sortBy.slice("resource:".length);
      const av = a.resources[rKey]?.totalPotential ?? 0;
      const bv = b.resources[rKey]?.totalPotential ?? 0;
      cmp = av - bv;
    }
    if (cmp !== 0) return cmp * dir;
    return localizedCompare(a.name, b.name, locale);
  });
}

export function summarizeStateStatisticsSelection(options: {
  selectedRows: readonly StateStatisticsRow[];
  allLandRows: readonly StateStatisticsRow[];
  countryPerspectiveTag?: string;
  includeSplitResources?: boolean;
}): StateStatisticsSelectionSummary {
  const {
    selectedRows,
    allLandRows,
    countryPerspectiveTag = "",
    includeSplitResources = false,
  } = options;

  const perspectiveUpper = countryPerspectiveTag.trim().toUpperCase();
  const globalPopulation = allLandRows.reduce(
    (sum, r) => sum + Math.max(0, Number(r.state.starting_population) || 0),
    0,
  );
  const globalArable = allLandRows.reduce((sum, r) => sum + r.arableLand, 0);

  let population = 0;
  let arableLand = 0;
  let arableDelta = 0;
  let hasArableBaseline = false;
  let totalResourceSlots = 0;
  let totalResourceDelta = 0;
  let splitStateCount = 0;
  let splitResourceExcluded = false;

  const splitRegions: StateStatisticsSplitRegionInfo[] = [];
  const ownerPopTotals = new Map<string, { pop: number; states: number }>();
  const resAgg = new Map<string, StateStatisticsTableResourceAggregate>();

  for (const row of selectedRows) {
    const rowPop = perspectiveUpper
      ? row.ownerPopulation[perspectiveUpper] || 0
      : Math.max(0, Number(row.state.starting_population) || 0);
    population += rowPop;

    if (row.isSplit) {
      splitStateCount += 1;
      if (perspectiveUpper && !includeSplitResources) {
        splitResourceExcluded = true;
      }
      const totalSplitPop = Object.values(row.ownerPopulation).reduce((s, v) => s + v, 0);
      const denom = totalSplitPop > 0 ? totalSplitPop : 1;
      splitRegions.push({
        key: row.key,
        name: row.name,
        totalPopulation: totalSplitPop,
        owners: row.ownerTags
          .map((tag) => {
            const p = row.ownerPopulation[tag] || 0;
            return { tag, population: p, sharePct: (p / denom) * 100 };
          })
          .sort((a, b) => b.population - a.population),
      });
    }

    for (const tag of row.ownerTags) {
      const p = row.ownerPopulation[tag] || 0;
      const prev = ownerPopTotals.get(tag) || { pop: 0, states: 0 };
      prev.pop += p;
      prev.states += 1;
      ownerPopTotals.set(tag, prev);
    }

    const excludeResources = Boolean(perspectiveUpper && row.isSplit && !includeSplitResources);
    if (excludeResources) continue;

    arableLand += row.arableLand;
    if (row.baselineDiff?.hasArableBaseline) {
      hasArableBaseline = true;
      arableDelta += row.baselineDiff.arable.delta;
    }

    for (const [rKey, item] of Object.entries(row.resources)) {
      if (item.totalPotential <= 0) continue;
      totalResourceSlots += item.totalPotential;
      const existing = resAgg.get(rKey) || {
        key: rKey,
        group: classifyStateStatResourceGroup(rKey),
        kind: item.discovered > 0 || item.undiscovered > 0 ? "discoverable" : "resource",
        amount: 0,
        capped: 0,
        discovered: 0,
        undiscovered: 0,
        baselineAmount: 0,
        delta: 0,
        hasDelta: false,
        regionCount: 0,
        byRegion: [],
      };
      if (item.discovered > 0 || item.undiscovered > 0) existing.kind = "discoverable";
      existing.amount += item.totalPotential;
      existing.capped += item.capped;
      existing.discovered += item.discovered;
      existing.undiscovered += item.undiscovered;
      existing.regionCount += 1;
      existing.byRegion.push({
        key: row.key,
        name: row.name,
        amount: item.totalPotential,
        discovered: item.discovered,
        undiscovered: item.undiscovered,
      });
      if (row.baselineDiff?.resourcesByKey[rKey]) {
        const d = row.baselineDiff.resourcesByKey[rKey];
        existing.baselineAmount += d.baseline;
        existing.delta += d.delta;
        existing.hasDelta = true;
        totalResourceDelta += d.delta;
      }
      resAgg.set(rKey, existing);
    }

    // Track resources that existed in vanilla baseline but were removed in mod
    if (row.baselineDiff) {
      for (const [rKey, d] of Object.entries(row.baselineDiff.resourcesByKey)) {
        if (row.resources[rKey] || d.delta === 0) continue;
        const existing = resAgg.get(rKey) || {
          key: rKey,
          group: classifyStateStatResourceGroup(rKey),
          kind: "resource",
          amount: 0,
          capped: 0,
          discovered: 0,
          undiscovered: 0,
          baselineAmount: 0,
          delta: 0,
          hasDelta: true,
          regionCount: 0,
          byRegion: [],
        };
        existing.baselineAmount += d.baseline;
        existing.delta += d.delta;
        existing.hasDelta = true;
        totalResourceDelta += d.delta;
        resAgg.set(rKey, existing);
      }
    }
  }

  for (const agg of resAgg.values()) {
    agg.byRegion.sort((a, b) => b.amount - a.amount);
  }

  const groupedResources = STATE_STAT_RESOURCE_GROUP_ORDER.map((group) => ({
    group,
    items: [...resAgg.values()]
      .filter((item) => item.group === group)
      .sort((a, b) => b.amount - a.amount || a.key.localeCompare(b.key)),
  })).filter((g) => g.items.length > 0);

  const totalOwnerPop = [...ownerPopTotals.values()].reduce((s, v) => s + v.pop, 0);
  const ownerDenom = totalOwnerPop > 0 ? totalOwnerPop : 1;
  const ownerBreakdown: StateStatisticsOwnerBreakdown[] = [...ownerPopTotals.entries()]
    .map(([tag, v]) => ({
      tag,
      population: v.pop,
      sharePct: (v.pop / ownerDenom) * 100,
      stateCount: v.states,
    }))
    .filter((o) => o.population > 0)
    .sort((a, b) => b.population - a.population);

  return {
    stateCount: selectedRows.length,
    population,
    populationSharePct: globalPopulation > 0 ? (population / globalPopulation) * 100 : 0,
    arableLand,
    arableSharePct: globalArable > 0 ? (arableLand / globalArable) * 100 : 0,
    arableDelta,
    hasArableBaseline,
    totalResourceSlots,
    totalResourceDelta,
    splitStateCount,
    splitResourceExcluded,
    splitRegions,
    ownerBreakdown,
    groupedResources,
  };
}

export function buildStateStatisticsXlsxSheet(options: {
  rows: readonly StateStatisticsRow[];
  resourceColumns: readonly string[];
  showDelta: boolean;
  i18n: I18nRuntime;
  buildingsByKey: ReadonlyMap<string, BuildingRecord>;
  countryNameByTag?: ReadonlyMap<string, string>;
  sheetName?: string;
}): XlsxSheetInput {
  const { rows, resourceColumns, showDelta, i18n, buildingsByKey, countryNameByTag, sheetName } = options;

  const headers: string[] = [
    tLocale(i18n.locale, "entity.stateRegion", "State Region"),
    tLocale(i18n.locale, "v2.ui.1db75350", "Key"),
    tLocale(i18n.locale, "entity.strategicRegion", "Strategic Region"),
    tLocale(i18n.locale, "v2.ui.1f9145ff", "Starting Owners"),
    tLocale(i18n.locale, "v2.ui.04ce64cb", "Split State"),
    tLocale(i18n.locale, "v2.ui.c8c8bb8d", "1836 Population"),
    tLocale(i18n.locale, "v2.ui.6ca1ce47", "Arable Land"),
  ];
  if (showDelta) {
    headers.push(tLocale(i18n.locale, "v2.ui.c6ea4b9f", "Arable Delta"));
  }
  headers.push(tLocale(i18n.locale, "v2.ui.a4888bcc", "MAPI Bonus (%)"));
  headers.push(tLocale(i18n.locale, "v2.ui.2f50f195", "Total Resource Slots"));
  if (showDelta) {
    headers.push(tLocale(i18n.locale, "v2.ui.dd067fee", "Resource Net Delta"));
  }
  for (const rKey of resourceColumns) {
    const label = getResourceDisplayName(rKey, i18n, buildingsByKey);
    headers.push(label);
    if (showDelta) {
      headers.push(`${label} Δ`);
    }
  }

  const xlsxRows: XlsxCellValue[][] = rows.map((row) => {
    const ownersText = row.ownerTags
      .map((tag) => {
        const name = countryNameByTag?.get(tag);
        return name ? `${name} (${tag})` : tag;
      })
      .join(", ");

    const cells: XlsxCellValue[] = [
      row.name,
      row.key,
      row.strategicRegionName,
      ownersText,
      row.isSplit ? (tLocale(i18n.locale, "ui.yes", "Yes")) : tLocale(i18n.locale, "ui.no", "No"),
      row.population,
      row.arableLand,
    ];
    if (showDelta) {
      cells.push(row.baselineDiff?.hasArableBaseline ? row.baselineDiff.arable.delta : 0);
    }
    cells.push(Math.round(row.mapiBonus * 1000) / 10);
    cells.push(row.totalResourceSlots);
    if (showDelta) {
      cells.push(row.baselineDiff?.totalResourceDelta ?? 0);
    }
    for (const rKey of resourceColumns) {
      cells.push(row.resources[rKey]?.totalPotential ?? 0);
      if (showDelta) {
        cells.push(row.baselineDiff?.resourcesByKey[rKey]?.delta ?? 0);
      }
    }
    return cells;
  });

  return {
    name: sheetName || (tLocale(i18n.locale, "v2.ui.47fbff75", "State Statistics")),
    headers,
    rows: xlsxRows,
  };
}

export function buildStateStatisticsMarkdownSummary(options: {
  summary: StateStatisticsSelectionSummary;
  i18n: I18nRuntime;
  buildingsByKey: ReadonlyMap<string, BuildingRecord>;
  title: string;
}): string {
  const { summary, i18n, buildingsByKey, title } = options;
  const lines = [
    `### ${title}`,
    `- ${tLocale(i18n.locale, "v2.ui.d1058c51", "Selected States")}: ${formatNumber(summary.stateCount, i18n.locale, 0)}`,
    `- ${tLocale(i18n.locale, "v2.ui.84a3086a", "1836 Population")}: ${formatNumber(summary.population, i18n.locale, 0)} (${summary.populationSharePct.toFixed(1)}%)`,
    `- ${tLocale(i18n.locale, "v2.ui.6ca1ce47", "Arable Land")}: ${formatNumber(summary.arableLand, i18n.locale, 0)} (${summary.arableSharePct.toFixed(1)}%)`,
  ];
  for (const grp of summary.groupedResources) {
    for (const item of grp.items) {
      const label = getResourceDisplayName(item.key, i18n, buildingsByKey);
      const deltaStr = item.hasDelta && item.delta !== 0 ? ` (${item.delta > 0 ? "+" : ""}${item.delta})` : "";
      lines.push(`- ${label}: ${formatNumber(item.amount, i18n.locale, 0)}${deltaStr}`);
    }
  }
  return lines.join("\n");
}

export function parseStateStatisticsQuery(query: URLSearchParams): {
  countryTag: string;
  stateKeys: string[];
  includeSplit: boolean;
  strategicRegionKey: string;
  geographicRegionKey: string;
} {
  const countryTag = (query.get("country") || "").trim().toUpperCase();
  const stateKeys = (query.get("states") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const includeSplit = query.get("split") === "1";
  const strategicRegionKey = (query.get("sr") || "").trim();
  const geographicRegionKey = (query.get("gr") || "").trim();
  return { countryTag, stateKeys, includeSplit, strategicRegionKey, geographicRegionKey };
}

export function serializeStateStatisticsQuery(options: {
  countryTag?: string;
  stateKeys?: readonly string[];
  countryDefaultStates?: readonly string[];
  includeSplit?: boolean;
}): Record<string, string> {
  const out: Record<string, string> = {};
  const tag = (options.countryTag || "").trim().toUpperCase();
  const keys = (options.stateKeys || []).filter(Boolean);
  if (tag) {
    out.country = tag;
    if (options.countryDefaultStates && options.countryDefaultStates.length > 0) {
      const defSet = new Set(options.countryDefaultStates);
      const same = defSet.size === keys.length && keys.every((k) => defSet.has(k));
      if (!same && keys.length > 0) out.states = keys.join(",");
    }
  } else if (keys.length > 0 && keys.length <= 120) {
    out.states = keys.join(",");
  }
  if (options.includeSplit) out.split = "1";
  return out;
}

export function formatSignedDelta(value: number, locale: Locale): string {
  if (!Number.isFinite(value) || value === 0) return "0";
  const prefix = value > 0 ? "+" : "";
  return `${prefix}${formatNumber(value, locale, 0)}`;
}

export function buildCountryDisplayNameLookup(
  countries: readonly CountryRecord[],
  i18n: I18nRuntime,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const c of countries) {
    if (!c?.tag) continue;
    const tag = c.tag.toUpperCase();
    const name = entityText(i18n, c, "name", tag);
    map.set(tag, name);
  }
  return map;
}
