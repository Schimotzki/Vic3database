import {
  cleanVic3Markup,
  entityText,
  type I18nRuntime,
  localizedCompare,
  formatNumber,
  resolveModifierFallbackLabel,
} from "../i18n";
import { resolveLawModifierTone } from "./law-engine";
import type {
  BuildingRecord,
  CharacterTraitRecord,
  CompanyRecord,
  DecisionRecord,
  JournalEntryRecord,
  LawAmendmentRecord,
  LawRecord,
  Locale,
  ModifierEntry,
  ProductionMethodGroupRecord,
  ProductionMethodRecord,
  StateTraitRecord,
  TechnologyRecord,
} from "../types";

export interface ModifierReverseDatasetInput {
  laws?: LawRecord[];
  lawAmendments?: LawAmendmentRecord[];
  technologies?: TechnologyRecord[];
  companies?: CompanyRecord[];
  stateTraits?: StateTraitRecord[];
  characterTraits?: CharacterTraitRecord[];
}

// ============================================================================
// 1. Good -> Producing & Consuming Buildings + Production Methods Reverse Index
// ============================================================================

export interface GoodPmUsageEntry {
  pmKey: string;
  pm: ProductionMethodRecord;
  groupKey: string;
  amount: number;
  era: number; // 0 = no tech required (starting)
  unlockTechKeys: string[];
}

export interface GoodBuildingPmReverseEntry {
  buildingKey: string;
  building: BuildingRecord | null;
  categoryKey: string;
  minEra: number;
  maxAmount: number;
  pms: GoodPmUsageEntry[];
}

export interface GoodBuildingPmReverseIndex {
  producers: GoodBuildingPmReverseEntry[];
  consumers: GoodBuildingPmReverseEntry[];
  availableEras: number[];
  availableCategories: string[];
}

function parseEraNum(era?: string): number {
  if (!era) return 0;
  const m = /(\d+)/.exec(era);
  if (!m) return 0;
  const n = Number(m[1]);
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : 0;
}

function resolveUnlockTechKeys(
  raw: ReadonlyArray<string | { key?: string }> | undefined,
): string[] {
  if (!raw || raw.length === 0) return [];
  const out: string[] = [];
  for (const item of raw) {
    const k = typeof item === "string" ? item : item?.key || "";
    if (k && !out.includes(k)) out.push(k);
  }
  return out;
}

function getPmGroupMethodKeys(group: ProductionMethodGroupRecord | undefined): string[] {
  if (!group) return [];
  return group.production_method_keys || group.production_methods || group.method_keys || [];
}

export function buildGoodBuildingPmReverseIndex(
  goodKey: string,
  refs: {
    buildings: readonly BuildingRecord[];
    pmGroupByKey: ReadonlyMap<string, ProductionMethodGroupRecord>;
    pmByKey: ReadonlyMap<string, ProductionMethodRecord>;
    techByKey?: ReadonlyMap<string, TechnologyRecord>;
    fallbackProducerRefs?: ReadonlyArray<{ key: string }>;
    fallbackConsumerRefs?: ReadonlyArray<{ key: string }>;
  },
): GoodBuildingPmReverseIndex {
  const outKey = `goods_output_${goodKey}_add`;
  const inKey = `goods_input_${goodKey}_add`;

  const producerMap = new Map<string, GoodBuildingPmReverseEntry>();
  const consumerMap = new Map<string, GoodBuildingPmReverseEntry>();
  const eraSet = new Set<number>();
  const catSet = new Set<string>();

  const buildingByKey = new Map<string, BuildingRecord>(refs.buildings.map((b) => [b.key, b]));

  const resolveEraForTechs = (techKeys: string[]): number => {
    let maxEra = 0;
    for (const tk of techKeys) {
      const e = parseEraNum(refs.techByKey?.get(tk)?.era);
      if (e > maxEra) maxEra = e;
    }
    return maxEra;
  };

  for (const building of refs.buildings) {
    const bTechKeys = resolveUnlockTechKeys(building.unlocking_technologies);
    const bEra = resolveEraForTechs(bTechKeys);
    const catKey =
      building.board_group?.key ||
      building.building_group?.category_key ||
      building.building_group?.key ||
      "other";

    const seenPmOut = new Set<string>();
    const seenPmIn = new Set<string>();

    for (const gk of building.production_method_group_keys || []) {
      const group = refs.pmGroupByKey.get(gk);
      const pmKeys = getPmGroupMethodKeys(group);
      for (const mk of pmKeys) {
        const pm = refs.pmByKey.get(mk);
        if (!pm?.effects?.length) continue;

        let outAmt = 0;
        let inAmt = 0;
        for (const eff of pm.effects) {
          const val = Number(eff.value);
          if (!Number.isFinite(val) || val <= 0) continue;
          if (eff.key === outKey) outAmt += val;
          else if (eff.key === inKey) inAmt += val;
        }

        if (outAmt > 0 && !seenPmOut.has(mk)) {
          seenPmOut.add(mk);
          const pmTechKeys = resolveUnlockTechKeys(pm.unlocking_technologies);
          const mergedTechs = [...new Set([...bTechKeys, ...pmTechKeys])];
          const era = Math.max(bEra, resolveEraForTechs(pmTechKeys));
          eraSet.add(era);
          catSet.add(catKey);
          let entry = producerMap.get(building.key);
          if (!entry) {
            entry = {
              buildingKey: building.key,
              building,
              categoryKey: catKey,
              minEra: era,
              maxAmount: outAmt,
              pms: [],
            };
            producerMap.set(building.key, entry);
          }
          entry.minEra = Math.min(entry.minEra, era);
          entry.maxAmount = Math.max(entry.maxAmount, outAmt);
          entry.pms.push({
            pmKey: mk,
            pm,
            groupKey: gk,
            amount: outAmt,
            era,
            unlockTechKeys: mergedTechs,
          });
        }

        if (inAmt > 0 && !seenPmIn.has(mk)) {
          seenPmIn.add(mk);
          const pmTechKeys = resolveUnlockTechKeys(pm.unlocking_technologies);
          const mergedTechs = [...new Set([...bTechKeys, ...pmTechKeys])];
          const era = Math.max(bEra, resolveEraForTechs(pmTechKeys));
          eraSet.add(era);
          catSet.add(catKey);
          let entry = consumerMap.get(building.key);
          if (!entry) {
            entry = {
              buildingKey: building.key,
              building,
              categoryKey: catKey,
              minEra: era,
              maxAmount: inAmt,
              pms: [],
            };
            consumerMap.set(building.key, entry);
          }
          entry.minEra = Math.min(entry.minEra, era);
          entry.maxAmount = Math.max(entry.maxAmount, inAmt);
          entry.pms.push({
            pmKey: mk,
            pm,
            groupKey: gk,
            amount: inAmt,
            era,
            unlockTechKeys: mergedTechs,
          });
        }
      }
    }
  }

  // Ensure any precomputed fallback building refs are never lost even if PM effects are conditional
  for (const ref of refs.fallbackProducerRefs || []) {
    if (!ref?.key || producerMap.has(ref.key)) continue;
    const b = buildingByKey.get(ref.key) || null;
    const catKey = b?.board_group?.key || b?.building_group?.category_key || "other";
    const era = resolveEraForTechs(resolveUnlockTechKeys(b?.unlocking_technologies));
    eraSet.add(era);
    catSet.add(catKey);
    producerMap.set(ref.key, {
      buildingKey: ref.key,
      building: b,
      categoryKey: catKey,
      minEra: era,
      maxAmount: 0,
      pms: [],
    });
  }
  for (const ref of refs.fallbackConsumerRefs || []) {
    if (!ref?.key || consumerMap.has(ref.key)) continue;
    const b = buildingByKey.get(ref.key) || null;
    const catKey = b?.board_group?.key || b?.building_group?.category_key || "other";
    const era = resolveEraForTechs(resolveUnlockTechKeys(b?.unlocking_technologies));
    eraSet.add(era);
    catSet.add(catKey);
    consumerMap.set(ref.key, {
      buildingKey: ref.key,
      building: b,
      categoryKey: catKey,
      minEra: era,
      maxAmount: 0,
      pms: [],
    });
  }

  const sortEntries = (map: Map<string, GoodBuildingPmReverseEntry>) =>
    [...map.values()]
      .map((entry) => ({
        ...entry,
        pms: [...entry.pms].sort((a, b) => a.era - b.era || b.amount - a.amount),
      }))
      .sort((a, b) => a.minEra - b.minEra || b.maxAmount - a.maxAmount || a.buildingKey.localeCompare(b.buildingKey));

  return {
    producers: sortEntries(producerMap),
    consumers: sortEntries(consumerMap),
    availableEras: [...eraSet].sort((a, b) => a - b),
    availableCategories: [...catSet].sort(),
  };
}

// ============================================================================
// 2. Technology -> Reverse Journals, Decisions, and Company Conditions
// ============================================================================

export interface TechReverseEntityRef {
  key: string;
  kind: "journal" | "decision" | "company";
  relation: "required" | "condition" | "prestige" | "script";
  record: JournalEntryRecord | DecisionRecord | CompanyRecord;
}

export interface TechReverseAssociations {
  journals: TechReverseEntityRef[];
  decisions: TechReverseEntityRef[];
  companies: TechReverseEntityRef[];
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function collectRecordScriptStrings(rec: Record<string, unknown>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(rec)) {
    if (typeof v === "string" && (k.endsWith("_raw") || k === "raw" || k === "script" || k.includes("trigger"))) {
      parts.push(v);
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      const nested = v as Record<string, unknown>;
      for (const [nk, nv] of Object.entries(nested)) {
        if (typeof nv === "string" && (nk.endsWith("_raw") || nk === "raw" || nk === "script")) {
          parts.push(nv);
        }
      }
    }
  }
  return parts.join("\n");
}

export function buildTechReverseAssociations(
  techKey: string,
  refs: {
    journalEntries?: readonly JournalEntryRecord[];
    decisions?: readonly DecisionRecord[];
    companies?: readonly CompanyRecord[];
  },
): TechReverseAssociations {
  if (!techKey) return { journals: [], decisions: [], companies: [] };
  const exactTokenRe = new RegExp(`(?:has_technology_researched\\s*=\\s*|\\btech_)${escapeRegExp(techKey)}\\b|\\b${escapeRegExp(techKey)}\\b`);
  const strictTechRe = new RegExp(
    `(?:has_technology_researched\\s*=\\s*${escapeRegExp(techKey)}\\b|add_technology_researched\\s*=\\s*${escapeRegExp(techKey)}\\b|can_research\\s*=\\s*${escapeRegExp(techKey)}\\b|technology\\s*=\\s*${escapeRegExp(techKey)}\\b)`,
  );

  const journals: TechReverseEntityRef[] = [];
  const seenJournals = new Set<string>();
  for (const je of refs.journalEntries || []) {
    if ((je as { is_test?: boolean; is_debug?: boolean }).is_test || (je as { is_debug?: boolean }).is_debug) continue;
    const key = String((je as { script_key?: string }).script_key || je.id || je.key || "");
    if (!key || seenJournals.has(key)) continue;
    const blob = collectRecordScriptStrings(je as Record<string, unknown>);
    if (blob && strictTechRe.test(blob)) {
      seenJournals.add(key);
      journals.push({ key, kind: "journal", relation: "script", record: je });
    }
  }

  const decisions: TechReverseEntityRef[] = [];
  const seenDecisions = new Set<string>();
  for (const dec of refs.decisions || []) {
    if ((dec as { is_test?: boolean; is_debug?: boolean }).is_test || (dec as { is_debug?: boolean }).is_debug) continue;
    const key = String((dec as { script_key?: string }).script_key || dec.id || dec.key || "");
    if (!key || seenDecisions.has(key)) continue;
    const blob = collectRecordScriptStrings(dec as Record<string, unknown>);
    if (blob && strictTechRe.test(blob)) {
      seenDecisions.add(key);
      decisions.push({ key, kind: "decision", relation: "script", record: dec });
    }
  }

  const companies: TechReverseEntityRef[] = [];
  const seenCompanies = new Set<string>();
  for (const co of refs.companies || []) {
    const key = String(co.key || co.id || "");
    if (!key || seenCompanies.has(key)) continue;

    const reqTechs = resolveUnlockTechKeys(co.required_technologies);
    if (reqTechs.includes(techKey)) {
      seenCompanies.add(key);
      companies.push({ key, kind: "company", relation: "required", record: co });
      continue;
    }

    const condBlob = [co.potential_raw, co.attainable_raw, co.possible_raw].filter(Boolean).join("\n");
    if (condBlob && exactTokenRe.test(condBlob)) {
      seenCompanies.add(key);
      companies.push({ key, kind: "company", relation: "condition", record: co });
      continue;
    }

    if (co.prestige_goods_trigger_raw && exactTokenRe.test(co.prestige_goods_trigger_raw)) {
      seenCompanies.add(key);
      companies.push({ key, kind: "company", relation: "prestige", record: co });
    }
  }

  return { journals, decisions, companies };
}

// ============================================================================
// 3. Cross-Entity Modifier Reverse Lookup Index (/modifiers)
// ============================================================================

export type ModifierSourceKind =
  | "law"
  | "amendment"
  | "technology"
  | "company"
  | "state_trait"
  | "character_trait";

export interface ModifierSourceOccurrence {
  id: string;
  modifierKey: string;
  sourceKind: ModifierSourceKind;
  entityKey: string;
  entityName: string;
  routePath: string;
  colorGroup: 2 | 3 | 4 | 7 | 9;
  value: number | null;
  valueText: string;
  tone: "positive" | "negative" | "neutral";
  isPercent: boolean;
  isBoolean: boolean;
  subLabel?: string;
}

export interface ModifierAggregateEntry {
  key: string;
  displayName: string;
  isPercent: boolean;
  isBoolean: boolean;
  totalSources: number;
  byKindCounts: Partial<Record<ModifierSourceKind, number>>;
  occurrences: ModifierSourceOccurrence[];
}

function inferIsPercent(key: string, entry?: { is_percent?: boolean; value_raw?: string }): boolean {
  if (typeof entry?.is_percent === "boolean") return entry.is_percent;
  if (entry?.value_raw && String(entry.value_raw).includes("%")) return true;
  return /(_mult|_pct|_rate|_ratio|_share|_chance)$/i.test(key);
}

function formatModValue(
  value: number | string | boolean | undefined,
  isPercent: boolean,
  isBoolean: boolean,
  locale: Locale,
): { num: number | null; text: string } {
  if (isBoolean || typeof value === "boolean") {
    const truthy = value === true || value === "yes" || value === 1;
    return { num: truthy ? 1 : 0, text: truthy ? "Yes" : "No" };
  }
  const n = Number(value);
  if (!Number.isFinite(n)) {
    return { num: null, text: value != null ? String(value) : "—" };
  }
  if (isPercent) {
    const pct = n * 100;
    const sign = pct > 0 ? "+" : "";
    const digits = Math.abs(pct % 1) < 1e-4 ? 0 : 1;
    return { num: n, text: `${sign}${formatNumber(pct, locale, digits)}%` };
  }
  const sign = n > 0 ? "+" : "";
  const digits = Math.abs(n % 1) < 1e-4 ? 0 : 2;
  return { num: n, text: `${sign}${formatNumber(n, locale, digits)}` };
}

function resolveModifierLabel(
  modKey: string,
  entry: { loc?: Record<string, string | undefined>; name?: string } | undefined,
  i18n: I18nRuntime,
): string {
  if (entry) {
    const resolved = entityText(i18n, { key: modKey, loc: entry.loc }, "name", "");
    if (resolved && resolved !== modKey) return resolved;
  }
  const directLoc = i18n.dataMessages[modKey] || i18n.dataMessages[`modifier_${modKey}`];
  if (directLoc) {
    const cleaned = cleanVic3Markup(directLoc, i18n.locale);
    if (cleaned && cleaned !== modKey) return cleaned;
  }
  const modFb = resolveModifierFallbackLabel(modKey, i18n.locale);
  if (modFb) return modFb;
  return modKey;
}

export function buildModifierReverseIndex(
  dataset: ModifierReverseDatasetInput | null | undefined,
  i18n: I18nRuntime,
  locale: Locale,
): ModifierAggregateEntry[] {
  if (!dataset) return [];
  const aggMap = new Map<string, ModifierAggregateEntry>();

  const recordOccurrence = (
    modKey: string,
    rawEntry: {
      value?: number | string | boolean;
      value_raw?: string;
      is_percent?: boolean;
      is_boolean?: boolean;
      loc?: Record<string, string | undefined>;
      name?: string;
    },
    meta: {
      sourceKind: ModifierSourceKind;
      entityKey: string;
      entityName: string;
      routePath: string;
      colorGroup: 2 | 3 | 4 | 7 | 9;
      subLabel?: string;
    },
  ) => {
    const key = String(modKey || "").trim();
    if (!key) return;
    const isBoolean = Boolean(rawEntry.is_boolean) || typeof rawEntry.value === "boolean";
    const isPercent = !isBoolean && inferIsPercent(key, rawEntry);
    const { num, text } = formatModValue(rawEntry.value, isPercent, isBoolean, locale);
    const label = resolveModifierLabel(key, rawEntry, i18n);

    let bucket = aggMap.get(key);
    if (!bucket) {
      bucket = {
        key,
        displayName: label,
        isPercent,
        isBoolean,
        totalSources: 0,
        byKindCounts: {},
        occurrences: [],
      };
      aggMap.set(key, bucket);
    } else if (bucket.displayName === bucket.key && label !== key) {
      bucket.displayName = label;
    }

    const occId = `${meta.sourceKind}:${meta.entityKey}:${meta.subLabel || ""}:${key}`;
    if (bucket.occurrences.some((o) => o.id === occId)) return;

    const tone = resolveLawModifierTone({
      key,
      value: num ?? undefined,
      value_raw: rawEntry.value_raw,
    });

    bucket.occurrences.push({
      id: occId,
      modifierKey: key,
      sourceKind: meta.sourceKind,
      entityKey: meta.entityKey,
      entityName: meta.entityName,
      routePath: meta.routePath,
      colorGroup: meta.colorGroup,
      value: num,
      valueText: text,
      tone,
      isPercent,
      isBoolean,
      subLabel: meta.subLabel,
    });
    bucket.totalSources = bucket.occurrences.length;
    bucket.byKindCounts[meta.sourceKind] = (bucket.byKindCounts[meta.sourceKind] || 0) + 1;
  };

  // 1. Laws
  for (const law of (dataset.laws || []) as LawRecord[]) {
    const name = entityText(i18n, law, "name", law.key);
    const routePath = `/law/${encodeURIComponent(law.key)}`;
    for (const mod of (law.modifiers || []) as ModifierEntry[]) {
      recordOccurrence(mod.key, mod, {
        sourceKind: "law",
        entityKey: law.key,
        entityName: name,
        routePath,
        colorGroup: 4,
      });
    }
    for (const mod of (law.institution_modifiers || []) as ModifierEntry[]) {
      recordOccurrence(mod.key, mod, {
        sourceKind: "law",
        entityKey: law.key,
        entityName: name,
        routePath,
        colorGroup: 4,
        subLabel: "institution",
      });
    }
  }

  // 1b. Law Amendments
  for (const amend of (dataset.lawAmendments || []) as LawAmendmentRecord[]) {
    const name = entityText(i18n, amend, "name", amend.key);
    const routePath = `/law/amendments/${encodeURIComponent(amend.key)}`;
    for (const mod of (amend.modifiers || []) as ModifierEntry[]) {
      recordOccurrence(mod.key, mod, {
        sourceKind: "amendment",
        entityKey: amend.key,
        entityName: name,
        routePath,
        colorGroup: 4,
      });
    }
    for (const mod of (amend.sponsor_modifiers || []) as ModifierEntry[]) {
      recordOccurrence(mod.key, mod, {
        sourceKind: "amendment",
        entityKey: amend.key,
        entityName: name,
        routePath,
        colorGroup: 4,
        subLabel: "sponsor",
      });
    }
  }

  // 2. Technologies
  for (const tech of (dataset.technologies || []) as TechnologyRecord[]) {
    const name = entityText(i18n, tech, "name", tech.key);
    const routePath = `/technology/${encodeURIComponent(tech.key)}`;
    for (const mod of tech.modifiers || []) {
      recordOccurrence(mod.key, mod, {
        sourceKind: "technology",
        entityKey: tech.key,
        entityName: name,
        routePath,
        colorGroup: 7,
      });
    }
  }

  // 3. Companies (Prosperity Modifiers)
  for (const co of (dataset.companies || []) as CompanyRecord[]) {
    const name = entityText(i18n, co, "name", co.key);
    const routePath = `/company/${encodeURIComponent(co.key)}`;
    const mods = [...(co.prosperity_modifiers || []), ...(co.prosperity_modifier || [])];
    for (const mod of mods) {
      recordOccurrence(mod.key, mod, {
        sourceKind: "company",
        entityKey: co.key,
        entityName: name,
        routePath,
        colorGroup: 3,
        subLabel: "prosperity",
      });
    }
  }

  // 4. State Traits
  for (const st of (dataset.stateTraits || []) as StateTraitRecord[]) {
    const name = entityText(i18n, st, "name", st.key);
    const routePath = `/region?trait=${encodeURIComponent(st.key)}`;
    for (const mod of st.modifiers || []) {
      recordOccurrence(mod.key, mod, {
        sourceKind: "state_trait",
        entityKey: st.key,
        entityName: name,
        routePath,
        colorGroup: 2,
      });
    }
    for (const tm of st.technology_modifiers || []) {
      const tmTechKey =
        typeof tm.technology === "string"
          ? tm.technology
          : tm.technology?.key || "tech";
      for (const mod of tm.modifiers || []) {
        recordOccurrence(mod.key, mod, {
          sourceKind: "state_trait",
          entityKey: st.key,
          entityName: name,
          routePath,
          colorGroup: 2,
          subLabel: tmTechKey,
        });
      }
    }
  }

  // 5. Character Traits
  for (const ct of (dataset.characterTraits || []) as CharacterTraitRecord[]) {
    const name = entityText(i18n, ct, "name", ct.key);
    const routePath = `/character/traits/${encodeURIComponent(ct.key)}`;
    const modGroups = ct.modifiers || {};
    for (const [scopeName, list] of Object.entries(modGroups)) {
      if (!Array.isArray(list)) continue;
      for (const mod of list) {
        recordOccurrence(mod.key, mod, {
          sourceKind: "character_trait",
          entityKey: ct.key,
          entityName: name,
          routePath,
          colorGroup: 9,
          subLabel: scopeName,
        });
      }
    }
  }

  const result = [...aggMap.values()];
  for (const entry of result) {
    entry.occurrences.sort(
      (a, b) =>
        Math.abs(b.value ?? 0) - Math.abs(a.value ?? 0) ||
        a.sourceKind.localeCompare(b.sourceKind) ||
        localizedCompare(a.entityName, b.entityName, locale),
    );
  }

  result.sort(
    (a, b) =>
      b.totalSources - a.totalSources ||
      localizedCompare(a.displayName, b.displayName, locale),
  );
  return result;
}

export function filterModifierReverseIndex(
  entries: readonly ModifierAggregateEntry[],
  options: {
    query?: string;
    sourceKind?: ModifierSourceKind | "all";
  },
): ModifierAggregateEntry[] {
  const q = (options.query || "").trim().toLowerCase();
  const kind = options.sourceKind || "all";
  return entries.filter((entry) => {
    if (kind !== "all" && !(entry.byKindCounts[kind] && entry.byKindCounts[kind]! > 0)) {
      return false;
    }
    if (!q) return true;
    if (entry.key.toLowerCase().includes(q) || entry.displayName.toLowerCase().includes(q)) {
      return true;
    }
    return entry.occurrences.some(
      (occ) =>
        occ.entityName.toLowerCase().includes(q) || occ.entityKey.toLowerCase().includes(q),
    );
  });
}
