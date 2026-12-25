import type {
  BuildingRecord,
  CombatUnitGroupRecord,
  CombatUnitTypeRecord,
  CompanyRecord,
  CountryRecord,
  GoodRecord,
  LawRecord,
  MobilizationOptionRecord,
  ProductionMethodGroupRecord,
  ProductionMethodRecord,
  ShipModificationRecord,
  ShipTypeRecord,
  StateRegionRecord,
  TechnologyRecord,
} from "../types";
import type {
  PlannerCompanyThroughputConfig,
  PlannerEntry,
} from "../domain/industry-planner-engine";
import {
  buildShipConfigForPreset,
  type ArmyUnitEntry,
  type FleetShipEntry,
} from "../domain/military-calc";
import { POP_SOCIAL_HIERARCHY_LAWS, type PopCalcState } from "../domain/pop-qualifications-engine";
import { isNonProductiveBuildingKey } from "./audit";
import type { SaveBuildingSnapshot, SaveCompanySnapshot, SaveCountrySnapshot, SaveSnapshot } from "./types";

// ---------- Shared Helpers ----------

function extractEraNumber(era?: string): number | null {
  if (!era) return null;
  const m = /(\d+)/.exec(era);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : null;
}

function getPmGroupMethodKeys(group: ProductionMethodGroupRecord | undefined): string[] {
  if (!group) return [];
  return group.production_method_keys || group.production_methods || group.method_keys || [];
}

function estimateCompanySlots(
  country: SaveCountrySnapshot,
  techByKey?: ReadonlyMap<string, TechnologyRecord>,
  lawByKey?: ReadonlyMap<string, LawRecord>,
): { estimatedTotalSlots: number; usedSlots: number; availableSlots: number } {
  // Victoria 3 base company slot starts at 1 + modifier `country_max_companies_add` from researched techs & active laws
  let totalSlots = 1;
  if (country.technologies && techByKey) {
    for (const tk of country.technologies) {
      const rec = techByKey.get(tk);
      if (!rec?.modifiers) continue;
      for (const mod of rec.modifiers) {
        if (mod.key === "country_max_companies_add") {
          const v = Number(mod.value);
          if (Number.isFinite(v)) totalSlots += v;
        }
      }
    }
  }
  if (lawByKey) {
    for (const lk of country.laws) {
      const rec = lawByKey.get(lk);
      if (!rec?.modifiers) continue;
      for (const mod of rec.modifiers) {
        if (mod.key === "country_max_companies_add") {
          const v = Number(mod.value);
          if (Number.isFinite(v)) totalSlots += v;
        }
      }
    }
  }
  const usedSlots = country.companyIds.length;
  const safeTotal = Math.max(usedSlots, Math.round(totalSlots));
  return {
    estimatedTotalSlots: safeTotal,
    usedSlots,
    availableSlots: Math.max(0, safeTotal - usedSlots),
  };
}

function estimateTechEra(
  country: SaveCountrySnapshot,
  techByKey?: ReadonlyMap<string, TechnologyRecord>,
): number | null {
  if (!country.technologies || !techByKey || country.technologies.length === 0) return null;
  let maxEra = 1;
  let matched = 0;
  for (const tk of country.technologies) {
    const rec = techByKey.get(tk);
    const era = extractEraNumber(rec?.era);
    if (era !== null) {
      matched += 1;
      if (era > maxEra) maxEra = era;
    }
  }
  return matched > 0 ? Math.min(5, maxEra) : null;
}

// ---------- 1. Company Solver Adapter (/company/solver) ----------

export interface SaveCompanySolverPreset {
  countryId: number;
  countryTag: string;
  matchedCountryTag: string;
  ownedStateRegionKeys: string[];
  incorporatedStateRegionKeys: string[];
  unknownRegionKeys: string[];
  unlockedTechKeys: string[];
  knownExistingCompanyKeys: string[];
  unknownExistingCompanyKeys: string[];
  duplicateExistingCompanyKeys: string[];
  existingCompanies: SaveCompanySnapshot[];
  estimatedTotalSlots: number;
  usedSlots: number;
  availableSlots: number;
  warnings: string[];
}

export function buildSaveCompanySolverPreset(
  snapshot: SaveSnapshot,
  countryId: number,
  refs: {
    countryByTag: ReadonlyMap<string, CountryRecord>;
    stateByKey: ReadonlyMap<string, StateRegionRecord>;
    companyByKey: ReadonlyMap<string, CompanyRecord>;
    techByKey?: ReadonlyMap<string, TechnologyRecord>;
    lawByKey?: ReadonlyMap<string, LawRecord>;
  },
): SaveCompanySolverPreset | null {
  const country = snapshot.countries[countryId];
  if (!country) return null;

  const warnings: string[] = [];
  const matchedCountryTag = refs.countryByTag.has(country.tag) ? country.tag : "";
  if (!matchedCountryTag) {
    warnings.push(`Country TAG ${country.tag} is not present in the active database.`);
  }

  const ownedStateRegionKeys: string[] = [];
  const unknownRegionKeys: string[] = [];
  for (const rk of country.ownedRegionKeys) {
    if (refs.stateByKey.has(rk)) ownedStateRegionKeys.push(rk);
    else unknownRegionKeys.push(rk);
  }

  const incorporatedStateRegionKeys: string[] = [];
  if (country.incorporatedRegionKeys) {
    for (const rk of country.incorporatedRegionKeys) {
      if (refs.stateByKey.has(rk)) incorporatedStateRegionKeys.push(rk);
    }
  } else {
    // When some states lack explicit incorporation progress, still list states explicitly confirmed as incorporated
    const confirmed = new Set<string>();
    for (const sid of country.ownedStateIds) {
      const st = snapshot.states[sid];
      if (st && st.incorporated === true && refs.stateByKey.has(st.regionKey)) {
        confirmed.add(st.regionKey);
      }
    }
    incorporatedStateRegionKeys.push(...confirmed);
  }

  const existingCompanies = snapshot.companies.filter((c) => c.countryId === countryId);
  const knownExistingCompanyKeys: string[] = [];
  const unknownExistingCompanyKeys: string[] = [];
  const duplicateExistingCompanyKeys: string[] = [];
  const seenKnown = new Set<string>();

  for (const comp of existingCompanies) {
    if (!refs.companyByKey.has(comp.key)) {
      if (!unknownExistingCompanyKeys.includes(comp.key)) {
        unknownExistingCompanyKeys.push(comp.key);
      }
      continue;
    }
    if (seenKnown.has(comp.key)) {
      if (!duplicateExistingCompanyKeys.includes(comp.key)) {
        duplicateExistingCompanyKeys.push(comp.key);
      }
      continue;
    }
    seenKnown.add(comp.key);
    knownExistingCompanyKeys.push(comp.key);
  }

  if (unknownExistingCompanyKeys.length > 0) {
    warnings.push(
      `Skipped ${unknownExistingCompanyKeys.length} unknown/Mod company definitions: ${unknownExistingCompanyKeys.slice(0, 4).join(", ")}.`,
    );
  }

  const slots = estimateCompanySlots(country, refs.techByKey, refs.lawByKey);

  return {
    countryId,
    countryTag: country.tag,
    matchedCountryTag,
    ownedStateRegionKeys,
    incorporatedStateRegionKeys,
    unknownRegionKeys,
    unlockedTechKeys: country.technologies ? [...country.technologies] : [],
    knownExistingCompanyKeys,
    unknownExistingCompanyKeys,
    duplicateExistingCompanyKeys,
    existingCompanies,
    estimatedTotalSlots: slots.estimatedTotalSlots,
    usedSlots: slots.usedSlots,
    availableSlots: slots.availableSlots,
    warnings,
  };
}

// ---------- 2. Industry Planner Adapter (/building/planner) ----------

export interface SavePlannerExcludedBuilding {
  buildingId: number;
  buildingKey: string;
  stateId: number | null;
  regionKey: string | null;
  levels: number;
  reason: "non_productive_building" | "unknown_building" | "missing_pms" | "incompatible_pms";
}

export interface SavePlannerStateOption {
  stateId: number;
  regionKey: string;
  buildingCount: number;
  totalLevels: number;
  incorporated: boolean | null;
}

export interface SaveIndustryPlannerPreset {
  countryId: number;
  countryTag: string;
  matchedCountryTag: string;
  targetStateId: number | "all";
  selectedStateKeys: string[];
  entries: PlannerEntry[];
  excludedBuildings: SavePlannerExcludedBuilding[];
  inactiveBuildingCount: number;
  techEraPreset: string;
  unlockedTechCount: number;
  priceOffsets: Record<string, number>;
  hasLiveMarketPrices: boolean;
  companyThroughputConfigs: PlannerCompanyThroughputConfig[];
  companyProsperityKeys: string[];
  stateOptions: SavePlannerStateOption[];
  warnings: string[];
}

export function buildSaveIndustryPlannerPreset(
  snapshot: SaveSnapshot,
  countryId: number,
  refs: {
    countryByTag: ReadonlyMap<string, CountryRecord>;
    stateByKey: ReadonlyMap<string, StateRegionRecord>;
    buildingByKey: ReadonlyMap<string, BuildingRecord>;
    pmGroupByKey: ReadonlyMap<string, ProductionMethodGroupRecord>;
    pmByKey: ReadonlyMap<string, ProductionMethodRecord>;
    goodByKey: ReadonlyMap<string, GoodRecord>;
    companyByKey: ReadonlyMap<string, CompanyRecord>;
    techByKey?: ReadonlyMap<string, TechnologyRecord>;
  },
  options: {
    targetStateId?: number | "all";
  } = {},
): SaveIndustryPlannerPreset | null {
  const country = snapshot.countries[countryId];
  if (!country) return null;

  const warnings: string[] = [];
  const requestedStateId = options.targetStateId ?? "all";
  const targetStateId: number | "all" =
    requestedStateId === "all" || country.ownedStateIds.includes(requestedStateId)
      ? requestedStateId
      : "all";
  const matchedCountryTag = refs.countryByTag.has(country.tag) ? country.tag : "";

  // Build available state options for the state picker inside the planner preset bar
  const stateOptions: SavePlannerStateOption[] = [];
  for (const sid of country.ownedStateIds) {
    const st = snapshot.states[sid];
    if (!st) continue;
    let bCount = 0;
    let totalLevels = 0;
    for (const bid of st.buildingIds) {
      const b = snapshot.buildings[bid];
      if (b && b.levels > 0) {
        bCount += 1;
        totalLevels += b.levels;
      }
    }
    stateOptions.push({
      stateId: sid,
      regionKey: st.regionKey,
      buildingCount: bCount,
      totalLevels,
      incorporated: st.incorporated,
    });
  }
  stateOptions.sort((a, b) => b.totalLevels - a.totalLevels);

  const scopeStateIds =
    targetStateId === "all"
      ? country.ownedStateIds
      : country.ownedStateIds.includes(targetStateId)
        ? [targetStateId]
        : [];

  const selectedStateKeysSet = new Set<string>();
  const entries: PlannerEntry[] = [];
  const excludedBuildings: SavePlannerExcludedBuilding[] = [];
  let inactiveBuildingCount = 0;

  for (const sid of scopeStateIds) {
    const st = snapshot.states[sid];
    if (!st) continue;
    if (refs.stateByKey.has(st.regionKey)) {
      selectedStateKeysSet.add(st.regionKey);
    }

    for (const bid of st.buildingIds) {
      const b: SaveBuildingSnapshot | undefined = snapshot.buildings[bid];
      if (!b) continue;
      if (b.levels <= 0) {
        inactiveBuildingCount += 1;
        continue;
      }
      const bDef = refs.buildingByKey.get(b.key);
      if (!bDef) {
        excludedBuildings.push({
          buildingId: b.id,
          buildingKey: b.key,
          stateId: sid,
          regionKey: st.regionKey,
          levels: b.levels,
          reason: isNonProductiveBuildingKey(b.key)
            ? "non_productive_building"
            : "unknown_building",
        });
        continue;
      }
      if (b.productionMethods === null) {
        excludedBuildings.push({
          buildingId: b.id,
          buildingKey: b.key,
          stateId: sid,
          regionKey: st.regionKey,
          levels: b.levels,
          reason: "missing_pms",
        });
        continue;
      }

      // Validate PMs strictly against building's PM groups (never silently fabricate missing PMs)
      const groupKeys = bDef.production_method_group_keys || [];
      const pmSet = new Set(b.productionMethods);
      const orderedMethods: string[] = [];
      let incompatible = false;

      for (const gk of groupKeys) {
        const gDef = refs.pmGroupByKey.get(gk);
        const allowed = getPmGroupMethodKeys(gDef);
        if (allowed.length === 0) continue;
        const matched = allowed.filter((mk) => pmSet.has(mk) && refs.pmByKey.has(mk));
        if (matched.length === 1) {
          orderedMethods.push(matched[0]);
        } else {
          incompatible = true;
          break;
        }
      }

      if (incompatible) {
        excludedBuildings.push({
          buildingId: b.id,
          buildingKey: b.key,
          stateId: sid,
          regionKey: st.regionKey,
          levels: b.levels,
          reason: "incompatible_pms",
        });
        continue;
      }

      entries.push({
        id: `save_b_${b.id}`,
        buildingKey: b.key,
        level: b.levels,
        methodKeys: orderedMethods,
        localThroughput: 0,
        localOutputBonus: 0,
        localEmployeeBonus: 0,
        locked: false,
      });
    }
  }

  // Merge duplicate (buildingKey + methodKeys) rows only when importing nationwide (> 80 rows)
  // to keep the planner responsive while preserving exact totals; single-state keeps 1:1 entries.
  const finalEntries: PlannerEntry[] = [];
  if (targetStateId === "all" && entries.length > 80) {
    const mergedMap = new Map<string, PlannerEntry>();
    for (const row of entries) {
      const sig = `${row.buildingKey}::${row.methodKeys.join(",")}`;
      const existing = mergedMap.get(sig);
      if (existing) {
        existing.level += row.level;
      } else {
        mergedMap.set(sig, { ...row, methodKeys: [...row.methodKeys] });
      }
    }
    finalEntries.push(...mergedMap.values());
  } else {
    finalEntries.push(...entries);
  }

  // Market price offsets from text save (when available)
  const priceOffsets: Record<string, number> = {};
  let hasLiveMarketPrices = false;
  const market = country.marketId !== null ? snapshot.markets[country.marketId] : undefined;
  if (market?.goods) {
    for (const [gk, gSnap] of Object.entries(market.goods)) {
      const gDef = refs.goodByKey.get(gk);
      if (!gDef) continue;
      let offsetPct = gSnap.priceOffsetPct;
      const defBase = gDef.cost ?? gDef.price ?? null;
      if (offsetPct === null && gSnap.price !== null && defBase && defBase > 0) {
        offsetPct = Math.round(((gSnap.price - defBase) / defBase) * 100);
      }
      if (offsetPct !== null && Number.isFinite(offsetPct)) {
        const clamped = Math.max(-75, Math.min(75, Math.round(offsetPct)));
        if (clamped !== 0) priceOffsets[gk] = clamped;
        hasLiveMarketPrices = true;
      }
    }
  }

  // Existing companies -> planner company throughput & prosperity configs
  const companyThroughputConfigs: PlannerCompanyThroughputConfig[] = [];
  const companyProsperityKeys: string[] = [];
  const seenComp = new Set<string>();
  for (const comp of snapshot.companies) {
    if (comp.countryId !== countryId) continue;
    if (!refs.companyByKey.has(comp.key) || seenComp.has(comp.key)) continue;
    seenComp.add(comp.key);
    companyThroughputConfigs.push({
      companyKey: comp.key,
      useAutoBonus: true,
      bonusPct: null,
      ownershipPct: 100,
      selectedExtensions: [],
    });
    if (comp.prosperity === null || comp.prosperity >= 100) {
      companyProsperityKeys.push(comp.key);
    }
  }

  const eraNum = estimateTechEra(country, refs.techByKey);
  if (!hasLiveMarketPrices) {
    warnings.push("Live market prices were not present in this save; price offsets remain at 0% baseline.");
  }
  if (excludedBuildings.length > 0) {
    warnings.push(`${excludedBuildings.length} save buildings were excluded due to unknown/Mod definitions or incompatible PMs.`);
  }

  return {
    countryId,
    countryTag: country.tag,
    matchedCountryTag,
    targetStateId,
    selectedStateKeys: Array.from(selectedStateKeysSet),
    entries: finalEntries,
    excludedBuildings,
    inactiveBuildingCount,
    techEraPreset: eraNum ? String(eraNum) : "",
    unlockedTechCount: country.technologies ? country.technologies.length : 0,
    priceOffsets,
    hasLiveMarketPrices,
    companyThroughputConfigs,
    companyProsperityKeys,
    stateOptions,
    warnings,
  };
}

// ---------- 3. Incorporation Calculator Adapter (/culture/incorporation) ----------

export interface SaveIncorporationPreset {
  countryId: number;
  countryTag: string;
  matchedCountryTag: string;
  ownedStateKeys: string[];
  incorporatedStateKeys: string[];
  unincorporatedStateKeys: string[];
  unknownRegionKeys: string[];
}

export function buildSaveIncorporationPreset(
  snapshot: SaveSnapshot,
  countryId: number,
  refs: {
    countryByTag: ReadonlyMap<string, CountryRecord>;
    stateByKey: ReadonlyMap<string, StateRegionRecord>;
  },
): SaveIncorporationPreset | null {
  const country = snapshot.countries[countryId];
  if (!country) return null;

  const matchedCountryTag = refs.countryByTag.has(country.tag) ? country.tag : "";
  const ownedSet = new Set<string>();
  const incSet = new Set<string>();
  const unincSet = new Set<string>();
  const unknownSet = new Set<string>();

  for (const sid of country.ownedStateIds) {
    const st = snapshot.states[sid];
    if (!st) continue;
    if (!refs.stateByKey.has(st.regionKey)) {
      unknownSet.add(st.regionKey);
      continue;
    }
    ownedSet.add(st.regionKey);
    if (st.incorporated === true) {
      incSet.add(st.regionKey);
    } else {
      unincSet.add(st.regionKey);
    }
  }

  return {
    countryId,
    countryTag: country.tag,
    matchedCountryTag,
    ownedStateKeys: Array.from(ownedSet),
    incorporatedStateKeys: Array.from(incSet),
    unincorporatedStateKeys: Array.from(unincSet),
    unknownRegionKeys: Array.from(unknownSet),
  };
}

// ---------- 4. State Statistics Adapter (/region/statistics) ----------

export interface SaveStateStatisticsPreset {
  countryId: number;
  countryTag: string;
  matchedCountryTag: string;
  selectedStateKeys: string[];
  splitRegionCount: number;
  unknownRegionKeys: string[];
}

export function buildSaveStateStatisticsPreset(
  snapshot: SaveSnapshot,
  countryId: number,
  refs: {
    countryByTag: ReadonlyMap<string, CountryRecord>;
    landStateKeySet: ReadonlySet<string>;
  },
): SaveStateStatisticsPreset | null {
  const country = snapshot.countries[countryId];
  if (!country) return null;

  const matchedCountryTag = refs.countryByTag.has(country.tag) ? country.tag : "";
  const selectedSet = new Set<string>();
  const unknownSet = new Set<string>();
  const regionCounter = new Map<string, number>();

  for (const sid of country.ownedStateIds) {
    const st = snapshot.states[sid];
    if (!st) continue;
    regionCounter.set(st.regionKey, (regionCounter.get(st.regionKey) || 0) + 1);
    if (refs.landStateKeySet.has(st.regionKey)) {
      selectedSet.add(st.regionKey);
    } else {
      unknownSet.add(st.regionKey);
    }
  }

  let splitRegionCount = 0;
  for (const count of regionCounter.values()) {
    if (count > 1) splitRegionCount += 1;
  }

  return {
    countryId,
    countryTag: country.tag,
    matchedCountryTag,
    selectedStateKeys: Array.from(selectedSet),
    splitRegionCount,
    unknownRegionKeys: Array.from(unknownSet),
  };
}

// ---------- 5. Technology Simulator Adapter (/technology/simulator) ----------

export interface SaveTechSimulatorPreset {
  countryId: number;
  countryTag: string;
  matchedCountryTag: string;
  unlockedTechKeys: string[];
  unknownTechKeys: string[];
  totalTechCount: number;
}

export function buildSaveTechSimulatorPreset(
  snapshot: SaveSnapshot,
  countryId: number,
  refs: {
    countryByTag: ReadonlyMap<string, CountryRecord>;
    techByKey: ReadonlyMap<string, TechnologyRecord>;
  },
): SaveTechSimulatorPreset | null {
  const country = snapshot.countries[countryId];
  if (!country) return null;

  const matchedCountryTag = refs.countryByTag.has(country.tag) ? country.tag : "";
  const unlockedTechKeys: string[] = [];
  const unknownTechKeys: string[] = [];

  for (const tk of country.technologies || []) {
    if (refs.techByKey.has(tk)) unlockedTechKeys.push(tk);
    else unknownTechKeys.push(tk);
  }

  return {
    countryId,
    countryTag: country.tag,
    matchedCountryTag,
    unlockedTechKeys,
    unknownTechKeys,
    totalTechCount: refs.techByKey.size,
  };
}

// ---------- 6. Multi-Save Snapshot Comparison (Timeline Diff) ----------

export interface SaveTimelineComparison {
  countryTag: string;
  fromDate: string;
  toDate: string;
  fromFileName: string;
  toFileName: string;
  matchedInBaseline: boolean;
  stateDelta: number;
  gainedRegions: string[];
  lostRegions: string[];
  techDelta: number;
  gainedTechs: string[];
  companyDelta: number;
  gainedCompanies: string[];
  buildingLevelDelta: number;
  fromBuildingLevels: number;
  toBuildingLevels: number;
}

function sumCountryBuildingLevels(snapshot: SaveSnapshot, country: SaveCountrySnapshot): number {
  let total = 0;
  for (const sid of country.ownedStateIds) {
    const st = snapshot.states[sid];
    if (!st) continue;
    for (const bid of st.buildingIds) {
      const b = snapshot.buildings[bid];
      if (b && b.levels > 0) total += b.levels;
    }
  }
  return total;
}

export function compareSaveSnapshots(
  currentSnap: SaveSnapshot,
  baselineSnap: SaveSnapshot,
  currentCountryId: number,
): SaveTimelineComparison | null {
  const curCountry = currentSnap.countries[currentCountryId];
  if (!curCountry) return null;

  const baseCandidates = Object.values(baselineSnap.countries)
    .filter((c) => c.tag === curCountry.tag)
    .sort((a, b) => b.ownedStateIds.length - a.ownedStateIds.length);
  const baseCountry =
    baselineSnap.countries[currentCountryId]?.tag === curCountry.tag
      ? baselineSnap.countries[currentCountryId]
      : baseCandidates[0] ?? null;

  const curRegions = new Set(curCountry.ownedRegionKeys);
  const baseRegions = new Set(baseCountry?.ownedRegionKeys ?? []);
  const gainedRegions = [...curRegions].filter((r) => !baseRegions.has(r));
  const lostRegions = [...baseRegions].filter((r) => !curRegions.has(r));

  const curTechs = new Set(curCountry.technologies ?? []);
  const baseTechs = new Set(baseCountry?.technologies ?? []);
  const gainedTechs = [...curTechs].filter((t) => !baseTechs.has(t));

  const curCompKeys = new Set(
    currentSnap.companies.filter((c) => c.countryId === curCountry.id).map((c) => c.key),
  );
  const baseCompKeys = new Set(
    baseCountry
      ? baselineSnap.companies.filter((c) => c.countryId === baseCountry.id).map((c) => c.key)
      : [],
  );
  const gainedCompanies = [...curCompKeys].filter((k) => !baseCompKeys.has(k));

  const toBuildingLevels = sumCountryBuildingLevels(currentSnap, curCountry);
  const fromBuildingLevels = baseCountry ? sumCountryBuildingLevels(baselineSnap, baseCountry) : 0;

  return {
    countryTag: curCountry.tag,
    fromDate: baselineSnap.date,
    toDate: currentSnap.date,
    fromFileName: baselineSnap.source.fileName,
    toFileName: currentSnap.source.fileName,
    matchedInBaseline: Boolean(baseCountry),
    stateDelta: curCountry.ownedStateIds.length - (baseCountry?.ownedStateIds.length ?? 0),
    gainedRegions,
    lostRegions,
    techDelta: curTechs.size - baseTechs.size,
    gainedTechs,
    companyDelta: curCountry.companyIds.length - (baseCountry?.companyIds.length ?? 0),
    gainedCompanies,
    buildingLevelDelta: toBuildingLevels - fromBuildingLevels,
    fromBuildingLevels,
    toBuildingLevels,
  };
}

// ---------- Shared Market Price Offset Extraction ----------

function extractSaveMarketPriceOffsets(
  snapshot: SaveSnapshot,
  country: SaveCountrySnapshot,
  goodByKey: ReadonlyMap<string, GoodRecord>,
): { priceOffsets: Record<string, number>; hasLiveMarketPrices: boolean } {
  const priceOffsets: Record<string, number> = {};
  let hasLiveMarketPrices = false;
  const market = country.marketId !== null ? snapshot.markets[country.marketId] : undefined;
  if (market?.goods) {
    for (const [gk, gSnap] of Object.entries(market.goods)) {
      const gDef = goodByKey.get(gk);
      if (!gDef) continue;
      if (gDef.fixed_price) continue;
      let offsetPct = gSnap.priceOffsetPct;
      const defBase = gDef.cost ?? gDef.price ?? null;
      if (offsetPct === null && gSnap.price !== null && defBase && defBase > 0) {
        offsetPct = Math.round(((gSnap.price - defBase) / defBase) * 100);
      }
      if (offsetPct !== null && Number.isFinite(offsetPct)) {
        const clamped = Math.max(-75, Math.min(75, Math.round(offsetPct)));
        if (clamped !== 0) priceOffsets[gk] = clamped;
        hasLiveMarketPrices = true;
      }
    }
  }
  return { priceOffsets, hasLiveMarketPrices };
}

function getTechEraOrder(
  techKeys: ReadonlyArray<string | { key?: string }> | undefined,
  techByKey: ReadonlyMap<string, TechnologyRecord>,
): number {
  if (!techKeys || techKeys.length === 0) return 0;
  let maxEra = 0;
  for (const item of techKeys) {
    const tk = typeof item === "string" ? item : item?.key || "";
    if (!tk) continue;
    const era = extractEraNumber(techByKey.get(tk)?.era) ?? 1;
    if (era > maxEra) maxEra = era;
  }
  return maxEra;
}

function areTechsUnlocked(
  required: ReadonlyArray<string | { key?: string }> | undefined,
  unlockedTechSet: ReadonlySet<string>,
): boolean {
  if (!required || required.length === 0) return true;
  for (const item of required) {
    const tk = typeof item === "string" ? item : item?.key || "";
    if (tk && !unlockedTechSet.has(tk)) return false;
  }
  return true;
}

// ---------- 7. Army Composer Adapter (/military/army/composer) ----------

export interface SaveArmyComposerPreset {
  countryId: number;
  countryTag: string;
  techEra: number;
  unlockedTechCount: number;
  unlockedUnitKeys: string[];
  unlockedMobKeys: string[];
  suggestedEntries: ArmyUnitEntry[];
  suggestedMobilizationKeys: string[];
  saveArmyFormations: number | null;
  saveArmyUnits: number | null;
  priceOffsets: Record<string, number>;
  hasLiveMarketPrices: boolean;
}

export function buildSaveArmyComposerPreset(
  snapshot: SaveSnapshot,
  countryId: number,
  refs: {
    combatUnitTypes: readonly CombatUnitTypeRecord[];
    byUnitGroup: ReadonlyMap<string, CombatUnitGroupRecord>;
    mobilizationOptions: readonly MobilizationOptionRecord[];
    byTech: ReadonlyMap<string, TechnologyRecord>;
    byGood: ReadonlyMap<string, GoodRecord>;
  },
): SaveArmyComposerPreset | null {
  const country = snapshot.countries[countryId];
  if (!country) return null;

  const hasTechList = Array.isArray(country.technologies) && country.technologies.length > 0;
  const unlockedTechSet = new Set(country.technologies || []);
  const techEra = estimateTechEra(country, refs.byTech) ?? 1;

  const unlockedUnits = refs.combatUnitTypes.filter((u) =>
    hasTechList ? areTechsUnlocked(u.unlocking_technologies, unlockedTechSet) : true,
  );
  const unlockedMobs = refs.mobilizationOptions.filter((m) =>
    hasTechList ? areTechsUnlocked(m.unlocking_technologies, unlockedTechSet) : true,
  );

  // Pick strongest unlocked infantry, artillery, and cavalry representatives
  const unitScore = (u: CombatUnitTypeRecord): number => {
    const era = getTechEraOrder(u.unlocking_technologies, refs.byTech);
    const offense = Number(
      u.battle_modifiers?.find((m) => m.key === "unit_offense_add")?.value ?? 0,
    );
    const defense = Number(
      u.battle_modifiers?.find((m) => m.key === "unit_defense_add")?.value ?? 0,
    );
    return era * 1000 + offense + defense;
  };

  const pickBestForRole = (predicate: (u: CombatUnitTypeRecord) => boolean): CombatUnitTypeRecord | null => {
    const list = unlockedUnits.filter(predicate);
    if (list.length === 0) return null;
    return list.sort((a, b) => unitScore(b) - unitScore(a))[0];
  };

  const bestInf = pickBestForRole(
    (u) => u.group === "combat_unit_group_infantry" && !u.key.includes("marine"),
  );
  const bestArt = pickBestForRole((u) => u.group === "combat_unit_group_artillery");
  const bestCav = pickBestForRole((u) => u.group === "combat_unit_group_cavalry");

  const saveArmyUnits = country.militarySummary?.armyUnits ?? null;
  const saveArmyFormations = country.militarySummary?.armyFormations ?? null;
  const targetTotal =
    saveArmyUnits && saveArmyUnits > 0 ? Math.min(500, Math.max(10, saveArmyUnits)) : 60;

  const suggestedEntries: ArmyUnitEntry[] = [];
  if (bestInf && bestArt && bestCav) {
    const infCount = Math.max(1, Math.ceil(targetTotal * 0.55));
    const artCount = Math.max(1, Math.round(targetTotal * 0.3));
    const cavCount = Math.max(1, targetTotal - infCount - artCount);
    suggestedEntries.push(
      { unitKey: bestInf.key, regularCount: infCount, conscriptCount: 0 },
      { unitKey: bestArt.key, regularCount: artCount, conscriptCount: 0 },
      { unitKey: bestCav.key, regularCount: cavCount, conscriptCount: 0 },
    );
  } else if (bestInf && bestArt) {
    const infCount = Math.max(1, Math.ceil(targetTotal * 0.6));
    const artCount = Math.max(1, targetTotal - infCount);
    suggestedEntries.push(
      { unitKey: bestInf.key, regularCount: infCount, conscriptCount: 0 },
      { unitKey: bestArt.key, regularCount: artCount, conscriptCount: 0 },
    );
  } else if (bestInf) {
    suggestedEntries.push({ unitKey: bestInf.key, regularCount: targetTotal, conscriptCount: 0 });
  } else if (unlockedUnits[0]) {
    suggestedEntries.push({ unitKey: unlockedUnits[0].key, regularCount: targetTotal, conscriptCount: 0 });
  }

  const unlockedMobKeySet = new Set(unlockedMobs.map((m) => m.key));
  const lockedBase = refs.mobilizationOptions
    .filter((m) => m.can_be_turned_off === false)
    .map((m) => m.key);
  const preferredMobs = [
    "mobilization_option_extra_supplies",
    "mobilization_option_field_hospitals",
    "mobilization_option_rail_transport",
    "mobilization_option_motorized_recon",
  ].filter((k) => unlockedMobKeySet.has(k));
  const suggestedMobilizationKeys = [...new Set([...lockedBase, ...preferredMobs])];

  const { priceOffsets, hasLiveMarketPrices } = extractSaveMarketPriceOffsets(
    snapshot,
    country,
    refs.byGood,
  );

  return {
    countryId,
    countryTag: country.tag,
    techEra,
    unlockedTechCount: unlockedTechSet.size,
    unlockedUnitKeys: unlockedUnits.map((u) => u.key),
    unlockedMobKeys: unlockedMobs.map((m) => m.key),
    suggestedEntries,
    suggestedMobilizationKeys,
    saveArmyFormations,
    saveArmyUnits,
    priceOffsets,
    hasLiveMarketPrices,
  };
}

// ---------- 8. Navy Composer Adapter (/military/navy/composer) ----------

export interface SaveNavyComposerPreset {
  countryId: number;
  countryTag: string;
  techEra: number;
  unlockedTechCount: number;
  unlockedShipKeys: string[];
  unlockedShipModKeys: string[];
  suggestedEntries: FleetShipEntry[];
  saveNavyFormations: number | null;
  saveNavyUnits: number | null;
  priceOffsets: Record<string, number>;
  hasLiveMarketPrices: boolean;
}

export function buildSaveNavyComposerPreset(
  snapshot: SaveSnapshot,
  countryId: number,
  refs: {
    shipTypes: readonly ShipTypeRecord[];
    byShipMod: ReadonlyMap<string, ShipModificationRecord>;
    byTech: ReadonlyMap<string, TechnologyRecord>;
    byGood: ReadonlyMap<string, GoodRecord>;
  },
): SaveNavyComposerPreset | null {
  const country = snapshot.countries[countryId];
  if (!country) return null;

  const hasTechList = Array.isArray(country.technologies) && country.technologies.length > 0;
  const unlockedTechSet = new Set(country.technologies || []);
  const techEra = estimateTechEra(country, refs.byTech) ?? 1;

  const selectableShips = refs.shipTypes.filter((s) => s.key !== "ship_type_supply_ship");
  const unlockedShips = selectableShips.filter((s) =>
    hasTechList ? areTechsUnlocked(s.unlocking_technologies, unlockedTechSet) : true,
  );
  const unlockedShipModMap = new Map<string, ShipModificationRecord>();
  for (const [k, mod] of refs.byShipMod.entries()) {
    if (!hasTechList || areTechsUnlocked(mod.unlocking_technologies, unlockedTechSet)) {
      unlockedShipModMap.set(k, mod);
    }
  }

  const shipScore = (s: ShipTypeRecord): number => {
    const era = getTechEraOrder(s.unlocking_technologies, refs.byTech);
    const pp = Number(
      s.modifiers?.find((m) => m.key === "country_navy_power_projection_add")?.value ?? 0,
    );
    const hull = Number(
      s.modifiers?.find(
        (m) => m.key === "unit_navy_offense_add" || m.key === "ship_hull_damage_add",
      )?.value ?? 0,
    );
    return era * 1000 + pp * 10 + hull;
  };

  const pickBestShip = (predicate: (s: ShipTypeRecord) => boolean): ShipTypeRecord | null => {
    const list = unlockedShips.filter(predicate);
    if (list.length === 0) return null;
    return list.sort((a, b) => shipScore(b) - shipScore(a))[0];
  };

  const bestCapital = pickBestShip(
    (s) =>
      s.ship_group === "ship_group_capital" ||
      s.ship_group === "ship_group_capital_ships" ||
      s.key.includes("dreadnought") ||
      s.key.includes("ship_of_the_line") ||
      s.key.includes("battleship") ||
      s.key.includes("ironclad"),
  );
  const bestCruiser = pickBestShip(
    (s) =>
      s.ship_group === "ship_group_cruiser" ||
      s.ship_group === "ship_group_cruisers" ||
      s.key.includes("cruiser") ||
      s.key.includes("frigate"),
  );
  const bestScreen = pickBestShip(
    (s) =>
      s.key !== bestCapital?.key &&
      s.key !== bestCruiser?.key &&
      (s.key.includes("destroyer") ||
        s.key.includes("torpedo_boat") ||
        s.key.includes("corvette") ||
        s.ship_group === "ship_group_light" ||
        s.ship_group === "ship_group_escort" ||
        s.ship_group === "ship_group_torpedo_sub"),
  );

  const saveNavyUnits = country.militarySummary?.navyUnits ?? null;
  const saveNavyFormations = country.militarySummary?.navyFormations ?? null;
  const targetTotal =
    saveNavyUnits && saveNavyUnits > 0 ? Math.min(300, Math.max(6, saveNavyUnits)) : 24;

  const suggestedEntries: FleetShipEntry[] = [];
  const pushShip = (ship: ShipTypeRecord, count: number, idx: number) => {
    if (count <= 0) return;
    suggestedEntries.push({
      id: `save_ship_${idx}_${ship.key}`,
      shipKey: ship.key,
      count,
      config: buildShipConfigForPreset(ship, "medium", unlockedShipModMap, refs.byTech, techEra),
    });
  };

  if (bestCapital && bestCruiser && bestScreen) {
    const capCount = Math.max(1, Math.round(targetTotal * 0.2));
    const cruCount = Math.max(1, Math.round(targetTotal * 0.35));
    const scrCount = Math.max(1, targetTotal - capCount - cruCount);
    pushShip(bestCapital, capCount, 1);
    pushShip(bestCruiser, cruCount, 2);
    pushShip(bestScreen, scrCount, 3);
  } else if (bestCapital && bestCruiser) {
    const capCount = Math.max(1, Math.round(targetTotal * 0.35));
    const cruCount = Math.max(1, targetTotal - capCount);
    pushShip(bestCapital, capCount, 1);
    pushShip(bestCruiser, cruCount, 2);
  } else if (unlockedShips[0]) {
    pushShip(unlockedShips[0], targetTotal, 1);
  }

  const { priceOffsets, hasLiveMarketPrices } = extractSaveMarketPriceOffsets(
    snapshot,
    country,
    refs.byGood,
  );

  return {
    countryId,
    countryTag: country.tag,
    techEra,
    unlockedTechCount: unlockedTechSet.size,
    unlockedShipKeys: unlockedShips.map((s) => s.key),
    unlockedShipModKeys: [...unlockedShipModMap.keys()],
    suggestedEntries,
    saveNavyFormations,
    saveNavyUnits,
    priceOffsets,
    hasLiveMarketPrices,
  };
}

// ---------- 9. Output Calculator Adapter (/building/output) ----------

export interface SaveOutputCalcStateOption {
  stateId: number;
  regionKey: string;
  hasActiveBuilding: boolean;
  activeBuildingLevels: number;
  totalLevels: number;
}

export interface SaveOutputCalculatorPreset {
  countryId: number;
  countryTag: string;
  techEra: number;
  unlockedTechCount: number;
  priceOffsets: Record<string, number>;
  hasLiveMarketPrices: boolean;
  selectedStateId: number | null;
  selectedStateKey: string;
  matchedLevel: number | null;
  recommendedMethodKeys: string[];
  methodSource: "save_building" | "unlocked_tech" | "default";
  matchedCompanyKey: string;
  companyProsperityKeys: string[];
  stateOptions: SaveOutputCalcStateOption[];
}

export function buildSaveOutputCalculatorPreset(
  snapshot: SaveSnapshot,
  countryId: number,
  refs: {
    stateByKey: ReadonlyMap<string, StateRegionRecord>;
    buildingByKey: ReadonlyMap<string, BuildingRecord>;
    pmGroupByKey: ReadonlyMap<string, ProductionMethodGroupRecord>;
    pmByKey: ReadonlyMap<string, ProductionMethodRecord>;
    goodByKey: ReadonlyMap<string, GoodRecord>;
    companyByKey: ReadonlyMap<string, CompanyRecord>;
    techByKey?: ReadonlyMap<string, TechnologyRecord>;
  },
  options: {
    buildingKey?: string;
    targetStateId?: number | null;
  } = {},
): SaveOutputCalculatorPreset | null {
  const country = snapshot.countries[countryId];
  if (!country) return null;

  const hasTechList = Array.isArray(country.technologies) && country.technologies.length > 0;
  const unlockedTechSet = new Set(country.technologies || []);
  const techEra = estimateTechEra(country, refs.techByKey) ?? 1;
  const bKey = options.buildingKey || "";
  const bDef = bKey ? refs.buildingByKey.get(bKey) : undefined;

  const stateOptions: SaveOutputCalcStateOption[] = [];
  for (const sid of country.ownedStateIds) {
    const st = snapshot.states[sid];
    if (!st || !refs.stateByKey.has(st.regionKey)) continue;
    let totalLevels = 0;
    let activeLevels = 0;
    for (const bid of st.buildingIds) {
      const b = snapshot.buildings[bid];
      if (!b || b.levels <= 0) continue;
      totalLevels += b.levels;
      if (bKey && b.key === bKey) activeLevels += b.levels;
    }
    stateOptions.push({
      stateId: sid,
      regionKey: st.regionKey,
      hasActiveBuilding: activeLevels > 0,
      activeBuildingLevels: activeLevels,
      totalLevels,
    });
  }
  stateOptions.sort(
    (a, b) =>
      b.activeBuildingLevels - a.activeBuildingLevels || b.totalLevels - a.totalLevels,
  );

  const chosenStateOpt =
    (options.targetStateId != null
      ? stateOptions.find((s) => s.stateId === options.targetStateId)
      : undefined) || stateOptions[0] || null;

  let matchedLevel: number | null = null;
  let recommendedMethodKeys: string[] = [];
  let methodSource: "save_building" | "unlocked_tech" | "default" = "default";

  // 1) Prefer actual building PMs from the chosen save state (or any owned state with that building)
  if (bDef) {
    const candidateStates = chosenStateOpt
      ? [chosenStateOpt.stateId, ...stateOptions.map((s) => s.stateId).filter((id) => id !== chosenStateOpt.stateId)]
      : stateOptions.map((s) => s.stateId);

    for (const sid of candidateStates) {
      const st = snapshot.states[sid];
      if (!st) continue;
      const found = st.buildingIds
        .map((bid) => snapshot.buildings[bid])
        .find((b) => b && b.key === bKey && b.levels > 0 && Array.isArray(b.productionMethods));
      if (!found || !found.productionMethods) continue;
      const pmSet = new Set(found.productionMethods);
      const ordered: string[] = [];
      for (const gk of bDef.production_method_group_keys || []) {
        const allowed = getPmGroupMethodKeys(refs.pmGroupByKey.get(gk));
        const hit = allowed.find((mk) => pmSet.has(mk) && refs.pmByKey.has(mk));
        if (hit) ordered.push(hit);
        else if (allowed[0]) ordered.push(allowed[0]);
      }
      if (ordered.length > 0) {
        recommendedMethodKeys = ordered;
        matchedLevel = found.levels;
        methodSource = "save_building";
        break;
      }
    }

    // 2) Otherwise choose highest unlocked PM per group
    if (recommendedMethodKeys.length === 0) {
      for (const gk of bDef.production_method_group_keys || []) {
        const allowed = getPmGroupMethodKeys(refs.pmGroupByKey.get(gk));
        if (allowed.length === 0) continue;
        if (hasTechList) {
          const unlockedInGroup = allowed.filter((mk) => {
            const pm = refs.pmByKey.get(mk);
            return pm ? areTechsUnlocked(pm.unlocking_technologies, unlockedTechSet) : true;
          });
          recommendedMethodKeys.push(unlockedInGroup[unlockedInGroup.length - 1] || allowed[0]);
          methodSource = "unlocked_tech";
        } else {
          recommendedMethodKeys.push(allowed[0]);
        }
      }
    }
  }

  // Match country's active companies covering this building + all prosperous companies
  let matchedCompanyKey = "";
  const companyProsperityKeys: string[] = [];
  const seenComp = new Set<string>();
  for (const comp of snapshot.companies) {
    if (comp.countryId !== countryId) continue;
    const cDef = refs.companyByKey.get(comp.key);
    if (!cDef || seenComp.has(comp.key)) continue;
    seenComp.add(comp.key);
    if (comp.prosperity === null || comp.prosperity >= 100) {
      companyProsperityKeys.push(comp.key);
    }
    if (!matchedCompanyKey && bKey) {
      const covered = [
        ...(cDef.building_types || []),
        ...(cDef.extension_building_types || []),
      ].map((x) => (typeof x === "string" ? x : x?.key || ""));
      if (covered.includes(bKey)) {
        matchedCompanyKey = comp.key;
      }
    }
  }

  const { priceOffsets, hasLiveMarketPrices } = extractSaveMarketPriceOffsets(
    snapshot,
    country,
    refs.goodByKey,
  );

  return {
    countryId,
    countryTag: country.tag,
    techEra,
    unlockedTechCount: unlockedTechSet.size,
    priceOffsets,
    hasLiveMarketPrices,
    selectedStateId: chosenStateOpt?.stateId ?? null,
    selectedStateKey: chosenStateOpt?.regionKey ?? "",
    matchedLevel,
    recommendedMethodKeys,
    methodSource,
    matchedCompanyKey,
    companyProsperityKeys,
    stateOptions,
  };
}

// ---------- 10. Pop Qualifications Adapter (/pops/calculator) ----------

export interface SavePopQualStateOption {
  stateId: number;
  regionKey: string;
  incorporated: boolean | null;
  population: number;
  populationSource: "save" | "baseline";
  literacy: number;
  literacySource: "save" | "baseline";
  isHomeland: boolean;
}

export interface SavePopQualificationsPreset {
  countryId: number;
  countryTag: string;
  matchedCountryTag: string;
  selectedStateId: number | null;
  selectedStateKey: string;
  stateOptions: SavePopQualStateOption[];
  lawPatch: Partial<PopCalcState>;
  activeLawCount: number;
  educationLawKey: string;
  citizenshipLawKey: string;
  churchLawKey: string;
}

const CITIZENSHIP_LAW_KEYS = new Set([
  "law_ethnostate",
  "law_national_supremacy",
  "law_racial_segregation",
  "law_cultural_exclusion",
  "law_multicultural",
  "law_subjecthood",
  "law_official_nationality",
]);

const CHURCH_LAW_KEYS = new Set([
  "law_state_religion",
  "law_freedom_of_conscience",
  "law_total_separation",
  "law_state_atheism",
]);

const EDUCATION_LAW_KEYS = new Set([
  "law_no_schools",
  "law_religious_schools",
  "law_private_schools",
  "law_public_schools",
]);

export function buildSavePopQualificationsPreset(
  snapshot: SaveSnapshot,
  countryId: number,
  refs: {
    countryByTag: ReadonlyMap<string, CountryRecord>;
    stateByKey: ReadonlyMap<string, StateRegionRecord>;
    lawByKey: ReadonlyMap<string, LawRecord>;
  },
  options: {
    targetStateId?: number | null;
  } = {},
): SavePopQualificationsPreset | null {
  const country = snapshot.countries[countryId];
  if (!country) return null;

  const matchedCountry = refs.countryByTag.get(country.tag);
  const matchedCountryTag = matchedCountry ? country.tag : "";
  const hierSet = new Set<string>(POP_SOCIAL_HIERARCHY_LAWS.map((h) => h.key));

  let citizenshipLaw = "law_national_supremacy";
  let churchLaw = "law_freedom_of_conscience";
  let socialHierarchyLaw = "";
  let educationLawKey = "";
  const acceptanceBonusIds: string[] = [];

  for (const lk of country.laws) {
    const rec = refs.lawByKey.get(lk);
    if (rec?.group_key === "lawgroup_citizenship" || CITIZENSHIP_LAW_KEYS.has(lk)) {
      citizenshipLaw = lk;
    } else if (rec?.group_key === "lawgroup_church_and_state" || CHURCH_LAW_KEYS.has(lk)) {
      churchLaw = lk;
    } else if (hierSet.has(lk)) {
      socialHierarchyLaw = lk;
    } else if (rec?.group_key === "lawgroup_education_system" || EDUCATION_LAW_KEYS.has(lk)) {
      educationLawKey = lk;
    } else if (lk === "law_no_colonial_affairs") {
      acceptanceBonusIds.push(lk);
    }
  }

  const primaryCultureKey =
    (matchedCountry?.primaryCultures && matchedCountry.primaryCultures[0]) ||
    (Array.isArray(matchedCountry?.primary_cultures) && matchedCountry.primary_cultures[0]
      ? typeof matchedCountry.primary_cultures[0] === "string"
        ? matchedCountry.primary_cultures[0]
        : matchedCountry.primary_cultures[0].key || ""
      : "");
  const stateReligionKey = String(matchedCountry?.religion || "").trim();
  const hasSerfdom = country.laws.includes("law_serfdom");

  // Estimate baseline literacy from education law when save doesn't expose per-state literacy
  const baselineLitByEdu: Record<string, number> = {
    law_public_schools: 55,
    law_private_schools: 42,
    law_religious_schools: 34,
    law_no_schools: 20,
  };
  const fallbackLit = baselineLitByEdu[educationLawKey] ?? 30;

  const stateOptions: SavePopQualStateOption[] = [];
  for (const sid of country.ownedStateIds) {
    const st = snapshot.states[sid];
    if (!st) continue;
    const regionRec = refs.stateByKey.get(st.regionKey);
    const hasSavePop = typeof st.population === "number" && st.population > 0;
    const basePop = Number(regionRec?.starting_population || 0);
    const population = hasSavePop ? Math.round(st.population!) : basePop > 0 ? Math.round(basePop) : 250000;
    const hasSaveLit = typeof st.literacy === "number" && Number.isFinite(st.literacy);
    const literacy = hasSaveLit ? Math.round(st.literacy!) : fallbackLit;
    const homelands = (regionRec?.homeland_cultures || []).map((h) =>
      typeof h === "string" ? h : h?.key || "",
    );
    const isHomeland = primaryCultureKey ? homelands.includes(primaryCultureKey) : true;
    stateOptions.push({
      stateId: sid,
      regionKey: st.regionKey,
      incorporated: st.incorporated,
      population,
      populationSource: hasSavePop ? "save" : "baseline",
      literacy,
      literacySource: hasSaveLit ? "save" : "baseline",
      isHomeland,
    });
  }
  stateOptions.sort((a, b) => b.population - a.population);

  const chosenState =
    (options.targetStateId != null
      ? stateOptions.find((s) => s.stateId === options.targetStateId)
      : undefined) || stateOptions[0] || null;

  // Approximate workable pop segment (~20% of state total population as realistic single-profession pool, clamped)
  const workforce = chosenState
    ? Math.max(5000, Math.min(2000000, Math.round((chosenState.population * 0.2) / 500) * 500))
    : 50000;

  const lawPatch: Partial<PopCalcState> = {
    citizenshipLaw,
    churchLaw,
    socialHierarchyLaw,
    acceptanceBonusIds: [...new Set(acceptanceBonusIds)],
    isSerfdomPeasant: hasSerfdom,
    sourcePop: hasSerfdom ? "peasants" : "laborers",
    totalSeparation: churchLaw === "law_total_separation",
    peasantLevies: country.laws.includes("law_peasant_levies"),
    warriorCaste: country.laws.includes("law_warrior_caste"),
    primaryCultureKey,
    stateReligionKey: churchLaw === "law_state_atheism" ? "atheist" : stateReligionKey,
    workforce,
    literacy: chosenState ? chosenState.literacy : fallbackLit,
    isHomeland: chosenState ? chosenState.isHomeland : true,
  };

  return {
    countryId,
    countryTag: country.tag,
    matchedCountryTag,
    selectedStateId: chosenState?.stateId ?? null,
    selectedStateKey: chosenState?.regionKey ?? "",
    stateOptions,
    lawPatch,
    activeLawCount: country.laws.length,
    educationLawKey,
    citizenshipLawKey: citizenshipLaw,
    churchLawKey: churchLaw,
  };
}
