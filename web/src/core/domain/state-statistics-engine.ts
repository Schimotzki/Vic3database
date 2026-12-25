import { isChineseLocale } from "../locales-config";
import type { XlsxSheetInput } from "../export/xlsx-exporter";
import { entityText, formatNumber, type I18nRuntime, tLocale } from "../i18n";
import { isSeaStateRegion } from "./region-resource-engine";
import type { BuildingRecord, Locale, StateRegionRecord } from "../types";

export interface StateStatisticsResourceAggregate {
  key: string;
  kind: "capped" | "discoverable";
  amount: number;
  discoveredAmount: number;
  undiscoveredAmount: number;
  regionCount: number;
  byRegion: Array<{
    key: string;
    amount: number;
    discovered?: number;
    undiscovered?: number;
  }>;
}

export interface StateStatisticsArableAggregate {
  key: string;
  arableLand: number;
  regionCount: number;
}

export interface StateStatisticsRegionRow {
  key: string;
  population: number;
  arableLand: number;
  isSplit: boolean;
}

export interface StateStatisticsSummary {
  stateCount: number;
  population: number;
  arableLand: number;
  totalResourceSlots: number;
  splitStateCount: number;
  splitResourceExcluded: boolean;
  regionRows: StateStatisticsRegionRow[];
  resources: StateStatisticsResourceAggregate[];
  arableResources: StateStatisticsArableAggregate[];
}

function discoverableDeposit(item: {
  amount?: number | null;
  discovered_amount?: number | null;
  undiscovered_amount?: number | null;
}): number {
  const discovered = Number(item.discovered_amount) || 0;
  const undiscovered = Number(item.undiscovered_amount) || 0;
  return discovered + undiscovered || Number(item.amount) || 0;
}

/**
 * 100% aligned with 1.x `site/app/state-statistics.js` `summarizeStateRegions`.
 * Handles split states (分属地区) and per-country starting population attribution.
 */
export function summarizeStateRegions(
  stateRegions: StateRegionRecord[],
  selectedCountryTag = "",
  options: { includeSplitResources?: boolean } = {},
): StateStatisticsSummary {
  const includeSplitResources = Boolean(options.includeSplitResources);
  const cappedMap = new Map<string, StateStatisticsResourceAggregate>();
  const discoverableMap = new Map<string, StateStatisticsResourceAggregate>();
  const arableMap = new Map<string, StateStatisticsArableAggregate>();
  const regionRows: StateStatisticsRegionRow[] = [];

  let stateCount = 0;
  let population = 0;
  let arableLand = 0;
  let totalResourceSlots = 0;
  let splitStateCount = 0;
  let splitResourceExcluded = false;

  for (const sr of stateRegions || []) {
    if (!sr?.key || isSeaStateRegion(sr)) continue;
    stateCount += 1;

    const ownerPop = new Map<string, number>(
      (sr.starting_population_by_owner || []).map((item) => [
        item.tag,
        Number(item.population) || 0,
      ]),
    );
    const ownerTags = new Set<string>([
      ...ownerPop.keys(),
      ...(sr.starting_owners || []).map((o) => o?.tag).filter((t): t is string => Boolean(t)),
    ]);
    const isSplit = ownerTags.size > 1;
    const regionPop = selectedCountryTag
      ? ownerPop.get(selectedCountryTag) || 0
      : Number(sr.starting_population) || 0;
    population += regionPop;

    if (isSplit) {
      splitStateCount += 1;
      if (selectedCountryTag && !includeSplitResources) {
        splitResourceExcluded = true;
      }
    }

    const excludeSplit = Boolean(selectedCountryTag && isSplit && !includeSplitResources);
    const arable = excludeSplit ? 0 : Number(sr.arable_land) || 0;
    if (!excludeSplit) arableLand += arable;

    regionRows.push({
      key: sr.key,
      population: regionPop,
      arableLand: arable,
      isSplit,
    });

    if (excludeSplit) continue;

    const cappedEntries: Array<{ key: string; amount: number }> = Array.isArray(sr.capped_resources)
      ? sr.capped_resources
          .filter((item) => Boolean(item?.key))
          .map((item) => ({ key: item.key, amount: Number(item.amount) || 0 }))
      : sr.capped_resources && typeof sr.capped_resources === "object"
        ? Object.entries(sr.capped_resources).map(([key, val]) => ({
            key,
            amount: Number(val) || 0,
          }))
        : [];

    for (const item of cappedEntries) {
      const amt = item.amount;
      const current: StateStatisticsResourceAggregate = cappedMap.get(item.key) || {
        key: item.key,
        kind: "capped",
        amount: 0,
        discoveredAmount: 0,
        undiscoveredAmount: 0,
        regionCount: 0,
        byRegion: [],
      };
      current.amount += amt;
      current.regionCount += 1;
      if (amt > 0) {
        current.byRegion.push({ key: sr.key, amount: amt });
        totalResourceSlots += amt;
      }
      cappedMap.set(item.key, current);
    }

    for (const item of sr.discoverable_resources || []) {
      if (!item?.key) continue;
      const discovered = Number(item.discovered_amount) || 0;
      const undiscovered = Number(item.undiscovered_amount) || 0;
      const deposit = discoverableDeposit(item);
      const current: StateStatisticsResourceAggregate = discoverableMap.get(item.key) || {
        key: item.key,
        kind: "discoverable",
        amount: 0,
        discoveredAmount: 0,
        undiscoveredAmount: 0,
        regionCount: 0,
        byRegion: [],
      };
      current.amount += deposit;
      current.discoveredAmount += discovered;
      current.undiscoveredAmount += undiscovered;
      current.regionCount += 1;
      if (deposit > 0) {
        current.byRegion.push({ key: sr.key, amount: deposit, discovered, undiscovered });
        totalResourceSlots += deposit;
      }
      discoverableMap.set(item.key, current);
    }

    for (const item of sr.arable_resources || []) {
      const arableKey = typeof item === "string" ? item : item?.key;
      if (!arableKey) continue;
      const current: StateStatisticsArableAggregate = arableMap.get(arableKey) || {
        key: arableKey,
        arableLand: 0,
        regionCount: 0,
      };
      current.arableLand += Number(sr.arable_land) || 0;
      current.regionCount += 1;
      arableMap.set(arableKey, current);
    }
  }

  const resources = [...cappedMap.values(), ...discoverableMap.values()].sort(
    (a, b) => b.amount - a.amount || a.key.localeCompare(b.key),
  );
  const arableResources = [...arableMap.values()].sort(
    (a, b) => b.arableLand - a.arableLand || a.key.localeCompare(b.key),
  );

  return {
    stateCount,
    population,
    arableLand,
    totalResourceSlots,
    splitStateCount,
    splitResourceExcluded,
    regionRows: regionRows.sort((a, b) => b.population - a.population || a.key.localeCompare(b.key)),
    resources,
    arableResources,
  };
}

export function encodeStateStatisticsQuery(params: {
  selectedStateKeys: string[];
  selectedCountryTag: string;
  includeSplitResources: boolean;
}): URLSearchParams {
  const query = new URLSearchParams();
  if (params.selectedStateKeys.length > 0) {
    query.set("states", params.selectedStateKeys.join(","));
  }
  if (params.selectedCountryTag) {
    query.set("ctry", params.selectedCountryTag);
  }
  if (params.includeSplitResources) {
    query.set("split", "1");
  }
  return query;
}

export function decodeStateStatisticsQuery(
  query: URLSearchParams,
  validLandStateKeys: Set<string>,
): {
  selectedStateKeys: string[];
  selectedCountryTag: string;
  includeSplitResources: boolean;
} | null {
  if (!query.has("states") && !query.has("ctry") && !query.has("split")) return null;
  const rawStates = (query.get("states") || "")
    .split(",")
    .map((s) => s.trim())
    .filter((k) => Boolean(k) && (validLandStateKeys.size === 0 || validLandStateKeys.has(k)));
  return {
    selectedStateKeys: [...new Set(rawStates)],
    selectedCountryTag: String(query.get("ctry") || "").trim().toUpperCase(),
    includeSplitResources: query.get("split") === "1",
  };
}

export function buildStateStatisticsXlsxSheets(params: {
  summary: StateStatisticsSummary;
  globalSummary: StateStatisticsSummary;
  i18n: I18nRuntime;
  locale: Locale;
  buildingByKey: Map<string, BuildingRecord>;
  stateByKey: Map<string, StateRegionRecord>;
}): XlsxSheetInput[] {
  const { summary, globalSummary, i18n, locale, buildingByKey, stateByKey } = params;
  const isEn = !isChineseLocale(locale);
  const globalResByKey = new Map(globalSummary.resources.map((r) => [`${r.kind}:${r.key}`, r.amount]));

  const overviewSheet: XlsxSheetInput = {
    name: tLocale(locale, "v2.ui.a1c79427", "Overview"),
    headers: isEn ? ["Metric", "Selected", "Global", "Share %"] : ["指标", "已选统计", "全球总计", "全球占比(%)"],
    rows: [
      [
        tLocale(locale, "v2.ui.1f2078da", "State Regions"),
        summary.stateCount,
        globalSummary.stateCount,
        globalSummary.stateCount > 0
          ? Math.round((summary.stateCount / globalSummary.stateCount) * 1000) / 10
          : 0,
      ],
      [
        tLocale(locale, "v2.ui.e5b0a466", "Starting Population"),
        summary.population,
        globalSummary.population,
        globalSummary.population > 0
          ? Math.round((summary.population / globalSummary.population) * 1000) / 10
          : 0,
      ],
      [
        tLocale(locale, "v2.ui.af03b606", "Arable Land"),
        summary.arableLand,
        globalSummary.arableLand,
        globalSummary.arableLand > 0
          ? Math.round((summary.arableLand / globalSummary.arableLand) * 1000) / 10
          : 0,
      ],
      [
        tLocale(locale, "v2.ui.fc192c2e", "Total Resource Slots"),
        summary.totalResourceSlots,
        globalSummary.totalResourceSlots,
        globalSummary.totalResourceSlots > 0
          ? Math.round((summary.totalResourceSlots / globalSummary.totalResourceSlots) * 1000) / 10
          : 0,
      ],
    ],
  };

  const resourceSheet: XlsxSheetInput = {
    name: tLocale(locale, "v2.ui.9aadaf67", "Resources"),
    headers: isEn
      ? ["Resource", "Key", "Type", "Total", "Discovered", "Undiscovered", "Global Share %", "States"]
      : ["资源", "Key", "类型", "总储量", "已发现", "待勘探", "全球占比(%)", "分布州数"],
    rows: summary.resources.map((r) => {
      const globalAmt = globalResByKey.get(`${r.kind}:${r.key}`) || 0;
      const share = globalAmt > 0 ? Math.round((r.amount / globalAmt) * 1000) / 10 : 0;
      return [
        entityText(i18n, buildingByKey.get(r.key) || { key: r.key }, "name", r.key),
        r.key,
        r.kind === "discoverable" ? (tLocale(locale, "v2.ui.df88ca49", "Discoverable")) : tLocale(locale, "v2.ui.f1beef72", "Capped"),
        r.amount,
        r.kind === "discoverable" ? r.discoveredAmount : r.amount,
        r.kind === "discoverable" ? r.undiscoveredAmount : 0,
        share,
        r.regionCount,
      ];
    }),
  };

  const statesSheet: XlsxSheetInput = {
    name: tLocale(locale, "v2.ui.d1058c51", "Selected States"),
    headers: isEn
      ? ["State Region", "Key", "Population", "Arable Land", "Split State"]
      : ["地域", "Key", "人口", "可耕地", "分属地区"],
    rows: summary.regionRows.map((row) => [
      entityText(i18n, stateByKey.get(row.key) || { key: row.key }, "name", row.key),
      row.key,
      row.population,
      row.arableLand,
      row.isSplit ? (tLocale(locale, "ui.yes", "Yes")) : tLocale(locale, "ui.no", "No"),
    ]),
  };

  return [overviewSheet, resourceSheet, statesSheet];
}

export function buildStateStatisticsSummaryText(params: {
  summary: StateStatisticsSummary;
  globalSummary: StateStatisticsSummary;
  i18n: I18nRuntime;
  locale: Locale;
  buildingByKey: Map<string, BuildingRecord>;
}): string {
  const { summary, globalSummary, i18n, locale, buildingByKey } = params;
  const popPct =
    globalSummary.population > 0
      ? ((summary.population / globalSummary.population) * 100).toFixed(1)
      : "0.0";
  const arablePct =
    globalSummary.arableLand > 0
      ? ((summary.arableLand / globalSummary.arableLand) * 100).toFixed(1)
      : "0.0";
  const lines = [
    `# ${tLocale(locale, "v2.ui.be124e15", "State Resource & Population Statistics")}`,
    `- ${tLocale(locale, "v2.ui.e2308d92", "States")}: ${summary.stateCount}`,
    `- ${tLocale(locale, "v2.ui.0cf8703b", "Population")}: ${formatNumber(summary.population, locale, 0)} (${popPct}%)`,
    `- ${tLocale(locale, "v2.ui.d32f1ac5", "Arable Land")}: ${formatNumber(summary.arableLand, locale, 0)} (${arablePct}%)`,
    `- ${tLocale(locale, "v2.ui.d2e9dfeb", "Resource Slots")}: ${formatNumber(summary.totalResourceSlots, locale, 0)}`,
    "",
    ...summary.resources.slice(0, 15).map((r) => {
      const name = entityText(i18n, buildingByKey.get(r.key) || { key: r.key }, "name", r.key);
      return `- ${name}: ${formatNumber(r.amount, locale, 0)}`;
    }),
  ];
  return lines.join("\n");
}

export * from "./state-statistics-table-engine";
