import type {
  StateRegionRecord,
  StateTraitRecord,
  StrategicRegionRecord,
  VanillaRegionBaselineEntry,
} from "../types";
import {
  traitHasCategory,
  traitHasSubtype,
  traitMatchesDimension,
} from "./state-trait-engine";
import type { I18nRuntime } from "../i18n";

export interface ResourceBreakdown {
  key: string;
  capped: number;
  discovered: number;
  undiscovered: number;
  totalPotential: number;
}

export interface StateResourceSummary {
  stateKey: string;
  arableLand: number;
  resources: Record<string, ResourceBreakdown>;
}

export interface ResourceDelta {
  key: string;
  current: number;
  baseline: number;
  delta: number;
  status: "unchanged" | "increased" | "decreased" | "added" | "removed";
}

export interface MultiStateAggregate {
  stateCount: number;
  stateKeys: string[];
  totalPopulation: number;
  totalArableLand: number;
  resources: Record<string, ResourceBreakdown>;
  traitCounts: Record<string, number>;
  mapiStateCount: number;
}

export interface RegionFilterCriteria {
  query?: string;
  resourceKeys?: string[];
  traitKeys?: string[];
  traitCategoryKeys?: string[];
  traitSubtypeKeys?: string[];
  traitModifierDimensions?: string[];
  strategicRegionKey?: string;
  ownerTag?: string;
  onlyMapi?: boolean;
  logic?: "AND" | "OR";
  i18n?: I18nRuntime;
}

function toSafeNumber(val: unknown): number {
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

export function isSeaStrategicRegion(region: StrategicRegionRecord | null | undefined): boolean {
  if (!region) return false;
  if (String(region.source_file || "").includes("water_strategic_regions")) return true;
  return /_sea$/i.test(region.key || "");
}

export function isSeaStateRegion(
  state: StateRegionRecord | null | undefined,
  seaStrategicKeys?: ReadonlySet<string>,
): boolean {
  if (!state) return false;
  if (state.is_sea) return true;
  if (seaStrategicKeys && Array.isArray(state.strategic_regions) && state.strategic_regions.length > 0) {
    if (state.strategic_regions.every((sr) => seaStrategicKeys.has(sr.key))) {
      return true;
    }
  }
  const hasLandSignals =
    toSafeNumber(state.arable_land) > 0 ||
    (Array.isArray(state.starting_owners) && state.starting_owners.length > 0) ||
    (Array.isArray(state.arable_resources) && state.arable_resources.length > 0) ||
    Boolean(state.subsistence_building);
  if (hasLandSignals) return false;
  if (Array.isArray(state.strategic_regions) && state.strategic_regions.some((sr) => /_sea$/i.test(sr.key))) {
    return true;
  }
  return /^STATE_.*_SEA$/i.test(state.key) || /_OCEAN$|_GULF$|_STRAITS$|_CHANNEL$|_BAY$/i.test(state.key);
}

/**
 * 2.x Unified RegionResourceEngine.
 * Supports both real `data-regions.js` array format (`capped_resources: [{ key, amount }]`)
 * and legacy/test dictionary format (`capped_resources: { [key]: amount }`),
 * plus `discoverable_resources` (`amount` / `discovered_amount` / `undiscovered_amount`).
 */
export function summarizeStateResources(state: StateRegionRecord): StateResourceSummary {
  const resources: Record<string, ResourceBreakdown> = {};

  const ensure = (key: string): ResourceBreakdown => {
    if (!resources[key]) {
      resources[key] = { key, capped: 0, discovered: 0, undiscovered: 0, totalPotential: 0 };
    }
    return resources[key];
  };

  if (Array.isArray(state.capped_resources)) {
    for (const item of state.capped_resources) {
      const key = String(item?.key || "").trim();
      const amount = toSafeNumber(item?.amount);
      if (!key || amount <= 0) continue;
      const entry = ensure(key);
      entry.capped += amount;
      entry.totalPotential = entry.capped + entry.discovered + entry.undiscovered;
    }
  } else if (state.capped_resources && typeof state.capped_resources === "object") {
    for (const [key, rawAmount] of Object.entries(state.capped_resources)) {
      const amount = toSafeNumber(rawAmount);
      if (!key || amount <= 0) continue;
      const entry = ensure(key);
      entry.capped += amount;
      entry.totalPotential = entry.capped + entry.discovered + entry.undiscovered;
    }
  }

  if (Array.isArray(state.discoverable_resources)) {
    for (const item of state.discoverable_resources) {
      const key = String(item?.key || item?.type || item?.resource_type || "").trim();
      if (!key) continue;
      const discovered = toSafeNumber(item.discovered_amount);
      const undiscovered = toSafeNumber(item.undiscovered_amount);
      const fallbackAmount = discovered === 0 && undiscovered === 0 ? toSafeNumber(item.amount) : 0;
      const effectiveUndiscovered = undiscovered + fallbackAmount;
      if (discovered <= 0 && effectiveUndiscovered <= 0) continue;
      const entry = ensure(key);
      entry.discovered += discovered;
      entry.undiscovered += effectiveUndiscovered;
      entry.totalPotential = entry.capped + entry.discovered + entry.undiscovered;
    }
  }

  return {
    stateKey: state.key,
    arableLand: toSafeNumber(state.arable_land),
    resources,
  };
}

export function getResourceAmount(
  state: StateRegionRecord,
  resourceKey: string,
  mode: "totalPotential" | "capped" | "discovered" | "undiscovered" = "totalPotential",
): number {
  const summary = summarizeStateResources(state);
  if (resourceKey === "arable_land") return summary.arableLand;
  // Support arable building check (e.g. building_wheat_farm) returning arable_land when buildable
  if (
    Array.isArray(state.arable_resources) &&
    state.arable_resources.some((r) => (typeof r === "string" ? r : r.key) === resourceKey)
  ) {
    return summary.arableLand;
  }
  return summary.resources[resourceKey]?.[mode] ?? 0;
}

export function hasPositiveResource(state: StateRegionRecord, resourceKey: string): boolean {
  return getResourceAmount(state, resourceKey, "totalPotential") > 0;
}

export function getStateTraitRecords(state: StateRegionRecord): StateTraitRecord[] {
  if (!Array.isArray(state.traits)) return [];
  return state.traits.map((trait) => (typeof trait === "string" ? { key: trait } : trait));
}

export function getStateMapiBonus(state: StateRegionRecord): number {
  let total = 0;
  for (const trait of getStateTraitRecords(state)) {
    for (const mod of trait.modifiers || []) {
      if (mod.key === "state_market_access_price_impact") {
        const val = Number(mod.value);
        if (Number.isFinite(val)) total += val;
      }
    }
  }
  return Math.round(total * 1_000_000) / 1_000_000;
}

export function hasStateMapiTrait(state: StateRegionRecord): boolean {
  if (getStateMapiBonus(state) !== 0) return true;
  return getStateTraitRecords(state).some((t) => Boolean(t.has_mapi));
}

export function normalizeVanillaBaselineEntry(
  stateKey: string,
  entry: VanillaRegionBaselineEntry | StateRegionRecord | null | undefined,
): StateResourceSummary {
  if (!entry) {
    return { stateKey, arableLand: 0, resources: {} };
  }
  // If already shaped like StateRegionRecord
  if ("capped_resources" in entry || "discoverable_resources" in entry) {
    return summarizeStateResources(entry as StateRegionRecord);
  }
  const vanilla = entry as VanillaRegionBaselineEntry;
  const resources: Record<string, ResourceBreakdown> = {};
  const ensure = (key: string): ResourceBreakdown => {
    if (!resources[key]) {
      resources[key] = { key, capped: 0, discovered: 0, undiscovered: 0, totalPotential: 0 };
    }
    return resources[key];
  };

  if (vanilla.capped && typeof vanilla.capped === "object") {
    for (const [key, rawAmount] of Object.entries(vanilla.capped)) {
      const amount = toSafeNumber(rawAmount);
      if (amount <= 0) continue;
      const item = ensure(key);
      item.capped += amount;
      item.totalPotential = item.capped + item.discovered + item.undiscovered;
    }
  }

  if (vanilla.discoverable && typeof vanilla.discoverable === "object") {
    for (const [key, raw] of Object.entries(vanilla.discoverable)) {
      if (typeof raw === "number") {
        const amount = toSafeNumber(raw);
        if (amount <= 0) continue;
        const item = ensure(key);
        item.undiscovered += amount;
        item.totalPotential = item.capped + item.discovered + item.undiscovered;
      } else if (raw && typeof raw === "object") {
        const discovered = toSafeNumber(raw.discovered_amount);
        const undiscovered = toSafeNumber(raw.undiscovered_amount);
        const fallback = discovered === 0 && undiscovered === 0 ? toSafeNumber(raw.amount) : 0;
        if (discovered <= 0 && undiscovered + fallback <= 0) continue;
        const item = ensure(key);
        item.discovered += discovered;
        item.undiscovered += undiscovered + fallback;
        item.totalPotential = item.capped + item.discovered + item.undiscovered;
      }
    }
  }

  return {
    stateKey,
    arableLand: toSafeNumber(vanilla.arable_land ?? vanilla.arable),
    resources,
  };
}

/**
 * Native data-layer diff between a mod state and a vanilla baseline state (or compact `VIC3_VANILLA_REGIONS` entry).
 * Replaces the 1.x 730-line MutationObserver DOM diff scripts in ERWR / TR-RR Compat.
 */
export function compareStateResourcesWithBaseline(
  currentState: StateRegionRecord,
  baselineEntry: StateRegionRecord | VanillaRegionBaselineEntry | null | undefined,
): { arable: ResourceDelta; resources: ResourceDelta[]; hasArableBaseline: boolean } {
  const cur = summarizeStateResources(currentState);
  const base = normalizeVanillaBaselineEntry(currentState.key, baselineEntry);
  const hasArableBaseline = Boolean(
    baselineEntry &&
      (("arable_land" in baselineEntry && baselineEntry.arable_land != null) ||
        ("arable" in baselineEntry && baselineEntry.arable != null)),
  );

  const makeDelta = (key: string, current: number, baseline: number): ResourceDelta => {
    const delta = current - baseline;
    let status: ResourceDelta["status"] = "unchanged";
    if (baseline === 0 && current > 0) status = "added";
    else if (baseline > 0 && current === 0) status = "removed";
    else if (delta > 0) status = "increased";
    else if (delta < 0) status = "decreased";
    return { key, current, baseline, delta, status };
  };

  const keys = new Set([...Object.keys(cur.resources), ...Object.keys(base.resources)]);
  const resources = [...keys]
    .sort()
    .map((key) =>
      makeDelta(
        key,
        cur.resources[key]?.totalPotential ?? 0,
        base.resources[key]?.totalPotential ?? 0,
      ),
    );

  return {
    arable: makeDelta("arable_land", cur.arableLand, hasArableBaseline ? base.arableLand : cur.arableLand),
    resources,
    hasArableBaseline,
  };
}

/**
 * Multi-condition AND / OR intersection filter for state regions.
 * Never mutates or hijacks caller sorting order.
 */
export function matchesRegionFilter(
  state: StateRegionRecord,
  criteria: RegionFilterCriteria,
  searchHaystack?: string,
): boolean {
  const q = (criteria.query || "").trim().toLowerCase();
  if (q) {
    const hay = (searchHaystack ?? state.key).toLowerCase();
    if (!hay.includes(q)) return false;
  }

  if (criteria.strategicRegionKey) {
    const srKeys = (state.strategic_regions || []).map((r) => r.key);
    if (state.strategic_region_key) srKeys.push(state.strategic_region_key);
    if (!srKeys.includes(criteria.strategicRegionKey)) return false;
  }

  if (criteria.ownerTag) {
    const targetTag = criteria.ownerTag.toUpperCase();
    const hasOwner = (state.starting_owners || []).some(
      (o) => String(o.tag || "").toUpperCase() === targetTag,
    );
    if (!hasOwner) return false;
  }

  const predicates: boolean[] = [];
  if (criteria.onlyMapi) {
    predicates.push(hasStateMapiTrait(state));
  }

  if (criteria.resourceKeys && criteria.resourceKeys.length > 0) {
    for (const rKey of criteria.resourceKeys) {
      predicates.push(hasPositiveResource(state, rKey));
    }
  }

  const stateTraits =
    (criteria.traitKeys && criteria.traitKeys.length > 0) ||
    (criteria.traitCategoryKeys && criteria.traitCategoryKeys.length > 0) ||
    (criteria.traitSubtypeKeys && criteria.traitSubtypeKeys.length > 0) ||
    (criteria.traitModifierDimensions && criteria.traitModifierDimensions.length > 0)
      ? getStateTraitRecords(state)
      : null;

  if (criteria.traitKeys && criteria.traitKeys.length > 0 && stateTraits) {
    const stateTraitKeys = new Set(stateTraits.map((t) => t.key));
    for (const tKey of criteria.traitKeys) {
      predicates.push(stateTraitKeys.has(tKey));
    }
  }

  if (criteria.traitCategoryKeys && criteria.traitCategoryKeys.length > 0 && stateTraits) {
    for (const catKey of criteria.traitCategoryKeys) {
      predicates.push(stateTraits.some((tr) => traitHasCategory(tr, catKey)));
    }
  }

  if (criteria.traitSubtypeKeys && criteria.traitSubtypeKeys.length > 0 && stateTraits) {
    for (const subKey of criteria.traitSubtypeKeys) {
      predicates.push(stateTraits.some((tr) => traitHasSubtype(tr, subKey, criteria.i18n)));
    }
  }

  if (
    criteria.traitModifierDimensions &&
    criteria.traitModifierDimensions.length > 0 &&
    stateTraits
  ) {
    for (const dimKey of criteria.traitModifierDimensions) {
      predicates.push(stateTraits.some((tr) => traitMatchesDimension(tr, dimKey)));
    }
  }

  if (predicates.length === 0) return true;
  return (criteria.logic || "AND") === "OR"
    ? predicates.some(Boolean)
    : predicates.every(Boolean);
}

/**
 * Aggregates population, arable land, resources, and traits across multiple selected states
 * (used by click multi-select & Shift+drag box selection on the 2.x interactive map).
 */
export function aggregateStates(states: StateRegionRecord[]): MultiStateAggregate {
  const resources: Record<string, ResourceBreakdown> = {};
  const traitCounts: Record<string, number> = {};
  let totalPopulation = 0;
  let totalArableLand = 0;
  let mapiStateCount = 0;

  for (const state of states) {
    totalPopulation += toSafeNumber(state.starting_population);
    const summary = summarizeStateResources(state);
    totalArableLand += summary.arableLand;
    if (hasStateMapiTrait(state)) mapiStateCount += 1;

    for (const [key, item] of Object.entries(summary.resources)) {
      if (!resources[key]) {
        resources[key] = { key, capped: 0, discovered: 0, undiscovered: 0, totalPotential: 0 };
      }
      resources[key].capped += item.capped;
      resources[key].discovered += item.discovered;
      resources[key].undiscovered += item.undiscovered;
      resources[key].totalPotential += item.totalPotential;
    }

    for (const trait of getStateTraitRecords(state)) {
      if (!trait.key) continue;
      traitCounts[trait.key] = (traitCounts[trait.key] || 0) + 1;
    }
  }

  return {
    stateCount: states.length,
    stateKeys: states.map((s) => s.key),
    totalPopulation,
    totalArableLand,
    resources,
    traitCounts,
    mapiStateCount,
  };
}
