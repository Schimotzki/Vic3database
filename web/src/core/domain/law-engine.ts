import type { ScriptSectionGroupInput, ScriptSectionInput } from "@/components/PdxScriptCard";
import { entityText, localizedCompare, type I18nRuntime, tLocale, pickBilingualText } from "../i18n";
import type {
  CountryRecord,
  IdeologyRecord,
  LawAmendmentRecord,
  LawGroupRecord,
  LawRecord,
  Locale,
  ModifierEntry,
  StateRegionRecord,
} from "../types";
import { sortCountries } from "./country-engine";
import { getIdeologyTypeKey } from "./politics-engine";
import { getModifierEffectTone, type ModifierEffectTone } from "./state-trait-engine";

export type LawStanceLevel =
  | "strongly_approve"
  | "approve"
  | "neutral"
  | "disapprove"
  | "strongly_disapprove";

export const LAW_STANCE_ORDER: LawStanceLevel[] = [
  "strongly_approve",
  "approve",
  "neutral",
  "disapprove",
  "strongly_disapprove",
];

export const LAW_STANCE_META: Record<LawStanceLevel, { zh: string; en: string; cls: string }> = {
  strongly_approve: { zh: "坚决支持", en: "Strongly Endorse", cls: "is-strongly-approve" },
  approve: { zh: "支持", en: "Endorse", cls: "is-approve" },
  neutral: { zh: "不在意", en: "Neutral", cls: "is-neutral" },
  disapprove: { zh: "反对", en: "Oppose", cls: "is-disapprove" },
  strongly_disapprove: { zh: "坚决反对", en: "Strongly Oppose", cls: "is-strongly-disapprove" },
};

export const LAW_CATEGORY_ORDER = ["power_structure", "economy", "human_rights"] as const;

export const LAW_CATEGORY_META: Record<string, { zh: string; en: string }> = {
  power_structure: { zh: "权力结构", en: "Power Structure" },
  economy: { zh: "经济", en: "Economy" },
  human_rights: { zh: "人权", en: "Human Rights" },
  generic: { zh: "通用修正案", en: "Generic Amendments" },
  uncategorized: { zh: "其他", en: "Other" },
};

export type LawAmendmentFeatureKey =
  | "starting"
  | "sponsorModifier"
  | "taxModifier"
  | "scriptEffect";

export const AMENDMENT_TAX_LEVELS: ReadonlyArray<{
  key: "very_low" | "low" | "medium" | "high" | "very_high";
  zh: string;
  en: string;
}> = [
  { key: "very_low", zh: "极低税率", en: "Very Low Taxes" },
  { key: "low", zh: "低税率", en: "Low Taxes" },
  { key: "medium", zh: "中等税率", en: "Medium Taxes" },
  { key: "high", zh: "高税率", en: "High Taxes" },
  { key: "very_high", zh: "极高税率", en: "Very High Taxes" },
];

export function extractLawRefKey(ref: { key: string } | string | null | undefined): string {
  if (!ref) return "";
  return typeof ref === "string" ? ref : ref.key || "";
}

export function getLawCategoryOrder(category: string | undefined): number {
  if (!category) return 80;
  if (category === "generic") return 99;
  const idx = (LAW_CATEGORY_ORDER as readonly string[]).indexOf(category);
  return idx >= 0 ? idx : 50;
}

export function getLawCategoryLabel(category: string | undefined, locale: Locale): string {
  const key = category || "uncategorized";
  const meta = LAW_CATEGORY_META[key];
  if (meta) {
    return tLocale(locale, `enum.lawCategory.${key}`, pickBilingualText(locale, meta.zh, meta.en));
  }
  return key;
}

export function sortLawGroupsByGameOrder(a: LawGroupRecord, b: LawGroupRecord): number {
  const catDiff = getLawCategoryOrder(a.category) - getLawCategoryOrder(b.category);
  if (catDiff !== 0) return catDiff;
  const orderDiff = (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER);
  if (orderDiff !== 0) return orderDiff;
  return a.key.localeCompare(b.key);
}

export function sortLawsByGameOrder(a: LawRecord, b: LawRecord): number {
  const orderDiff = (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER);
  if (orderDiff !== 0) return orderDiff;
  return a.key.localeCompare(b.key);
}

export function sortLawAmendmentsByGameOrder(
  a: LawAmendmentRecord,
  b: LawAmendmentRecord,
  i18n: I18nRuntime,
): number {
  const orderDiff = (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER);
  if (orderDiff !== 0) return orderDiff;
  return localizedCompare(
    entityText(i18n, a, "name", a.key),
    entityText(i18n, b, "name", b.key),
    i18n.locale,
  );
}

/**
 * Walks `law.parent` upward (cycle-safe) to resolve the base law key from which
 * a variant law inherits ideology stances (mirrors 1.x `lawStanceSourceKey`).
 */
export function resolveLawStanceSourceKey(
  law: LawRecord | null | undefined,
  lawByKey: Map<string, LawRecord>,
): string {
  if (!law) return "";
  const visited = new Set<string>();
  let current: LawRecord | undefined = law;
  while (current?.parent && !visited.has(current.key)) {
    visited.add(current.key);
    const parent = lawByKey.get(current.parent);
    if (!parent) return current.parent;
    current = parent;
  }
  return current?.key || law.key || "";
}

export function buildLawVariantChildrenMap(laws: LawRecord[]): Map<string, LawRecord[]> {
  const map = new Map<string, LawRecord[]>();
  for (const law of laws) {
    if (!law.parent) continue;
    const list = map.get(law.parent) || [];
    list.push(law);
    map.set(law.parent, list);
  }
  for (const list of map.values()) {
    list.sort(sortLawsByGameOrder);
  }
  return map;
}

export interface LawStanceBucket {
  stance: LawStanceLevel;
  interestGroup: IdeologyRecord[];
  character: IdeologyRecord[];
  total: number;
}

export function buildLawIdeologyStances(
  law: LawRecord | null | undefined,
  ideologies: IdeologyRecord[],
  lawByKey: Map<string, LawRecord>,
  i18n: I18nRuntime,
): { sourceLawKey: string; inheritedFromParent: boolean; buckets: LawStanceBucket[] } {
  const emptyBuckets = LAW_STANCE_ORDER.map((stance) => ({
    stance,
    interestGroup: [] as IdeologyRecord[],
    character: [] as IdeologyRecord[],
    total: 0,
  }));
  if (!law) {
    return { sourceLawKey: "", inheritedFromParent: false, buckets: emptyBuckets };
  }
  const sourceLawKey = resolveLawStanceSourceKey(law, lawByKey);
  const sourceLaw = lawByKey.get(sourceLawKey) || law;
  const inheritedFromParent = Boolean(sourceLawKey && sourceLawKey !== law.key);

  const byLevel = new Map<LawStanceLevel, LawStanceBucket>(
    emptyBuckets.map((b) => [b.stance, b]),
  );

  for (const ideo of ideologies) {
    let stance: string | undefined;
    if (Array.isArray(ideo.law_stances)) {
      const hit = ideo.law_stances.find((s) => s.law_key === sourceLawKey);
      if (hit) stance = hit.stance;
    } else if (ideo.lawgroup_stances?.[sourceLaw.group_key]?.[sourceLawKey]) {
      stance = ideo.lawgroup_stances[sourceLaw.group_key][sourceLawKey];
    } else if (Array.isArray(ideo.stances)) {
      const hit = ideo.stances.find((s) => s.law_key === sourceLawKey);
      if (hit) stance = hit.stance;
    }
    if (!stance || !byLevel.has(stance as LawStanceLevel)) continue;
    const bucket = byLevel.get(stance as LawStanceLevel)!;
    if (getIdeologyTypeKey(ideo) === "character") {
      bucket.character.push(ideo);
    } else {
      bucket.interestGroup.push(ideo);
    }
    bucket.total += 1;
  }

  const cmp = (a: IdeologyRecord, b: IdeologyRecord) =>
    localizedCompare(entityText(i18n, a, "name", a.key), entityText(i18n, b, "name", b.key), i18n.locale);

  for (const b of emptyBuckets) {
    b.interestGroup.sort(cmp);
    b.character.sort(cmp);
  }

  return {
    sourceLawKey,
    inheritedFromParent,
    buckets: emptyBuckets.filter((b) => b.total > 0),
  };
}

export interface LawTreeGroupNode {
  group: LawGroupRecord;
  laws: LawRecord[];
}

export interface LawTreeCategoryNode {
  category: string;
  groups: LawTreeGroupNode[];
  totalLaws: number;
}

export function buildLawTree(
  laws: LawRecord[],
  lawGroupByKey: Map<string, LawGroupRecord>,
): LawTreeCategoryNode[] {
  const catMap = new Map<string, Map<string, LawTreeGroupNode>>();
  for (const law of laws) {
    const groupKey = law.group_key || "uncategorized";
    const group: LawGroupRecord = lawGroupByKey.get(groupKey) || {
      id: `law_group:${groupKey}`,
      key: groupKey,
      category: "uncategorized",
      sort_order: 999,
    };
    const category = group.category || "uncategorized";
    let gMap = catMap.get(category);
    if (!gMap) {
      gMap = new Map();
      catMap.set(category, gMap);
    }
    let gNode = gMap.get(groupKey);
    if (!gNode) {
      gNode = { group, laws: [] };
      gMap.set(groupKey, gNode);
    }
    gNode.laws.push(law);
  }

  return [...catMap.entries()]
    .map(([category, gMap]) => {
      const groups = [...gMap.values()]
        .map((g) => ({
          ...g,
          laws: [...g.laws].sort(sortLawsByGameOrder),
        }))
        .sort((a, b) => sortLawGroupsByGameOrder(a.group, b.group));
      return {
        category,
        groups,
        totalLaws: groups.reduce((acc, g) => acc + g.laws.length, 0),
      };
    })
    .sort((a, b) => getLawCategoryOrder(a.category) - getLawCategoryOrder(b.category));
}

export interface AmendmentTreeGroupNode {
  groupKey: string;
  group: LawGroupRecord | null;
  isGeneric: boolean;
  amendments: LawAmendmentRecord[];
}

export interface AmendmentTreeCategoryNode {
  category: string;
  groups: AmendmentTreeGroupNode[];
  totalAmendments: number;
}

export function getAmendmentRelatedLawKeys(amendment: LawAmendmentRecord | null | undefined): string[] {
  if (!amendment) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (k: string) => {
    if (k && !seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  };
  if (amendment.parent_law) push(amendment.parent_law);
  for (const ref of amendment.allowed_laws || []) {
    push(extractLawRefKey(ref));
  }
  for (const ref of amendment.parent_laws || []) {
    push(extractLawRefKey(ref));
  }
  return out;
}

export function getAmendmentTaxModifierRows(
  amendment: LawAmendmentRecord | null | undefined,
): Array<{ level: "very_low" | "low" | "medium" | "high" | "very_high"; zh: string; en: string; modifiers: ModifierEntry[] }> {
  if (!amendment) return [];
  const out: Array<{
    level: "very_low" | "low" | "medium" | "high" | "very_high";
    zh: string;
    en: string;
    modifiers: ModifierEntry[];
  }> = [];
  for (const lv of AMENDMENT_TAX_LEVELS) {
    const fromNested = amendment.tax_modifiers?.[lv.key];
    const legacyKey = `tax_modifier_${lv.key}` as keyof LawAmendmentRecord;
    const fromLegacy = amendment[legacyKey] as ModifierEntry[] | undefined;
    const list = (Array.isArray(fromNested) && fromNested.length > 0 ? fromNested : fromLegacy) || [];
    if (list.length > 0) {
      out.push({ level: lv.key, zh: lv.zh, en: lv.en, modifiers: list });
    }
  }
  return out;
}

export function buildAmendmentTree(
  amendments: LawAmendmentRecord[],
  lawByKey: Map<string, LawRecord>,
  lawGroupByKey: Map<string, LawGroupRecord>,
  i18n: I18nRuntime,
): AmendmentTreeCategoryNode[] {
  const catMap = new Map<string, Map<string, AmendmentTreeGroupNode>>();
  for (const amd of amendments) {
    const firstAllowed = extractLawRefKey(amd.allowed_laws?.[0]);
    const primaryLawKey = amd.parent_law || firstAllowed || "";
    const primaryLaw = primaryLawKey ? lawByKey.get(primaryLawKey) : undefined;
    const isGeneric = !primaryLawKey;
    const groupKey = isGeneric ? "__generic__" : primaryLaw?.group_key || "uncategorized";
    const group = isGeneric ? null : lawGroupByKey.get(groupKey) || null;
    const category = isGeneric ? "generic" : group?.category || "uncategorized";

    let gMap = catMap.get(category);
    if (!gMap) {
      gMap = new Map();
      catMap.set(category, gMap);
    }
    let gNode = gMap.get(groupKey);
    if (!gNode) {
      gNode = { groupKey, group, isGeneric, amendments: [] };
      gMap.set(groupKey, gNode);
    }
    gNode.amendments.push(amd);
  }

  return [...catMap.entries()]
    .map(([category, gMap]) => {
      const groups = [...gMap.values()]
        .map((g) => ({
          ...g,
          amendments: [...g.amendments].sort((a, b) => sortLawAmendmentsByGameOrder(a, b, i18n)),
        }))
        .sort((a, b) => {
          if (a.isGeneric !== b.isGeneric) return a.isGeneric ? 1 : -1;
          if (a.group && b.group) return sortLawGroupsByGameOrder(a.group, b.group);
          return a.groupKey.localeCompare(b.groupKey);
        });
      return {
        category,
        groups,
        totalAmendments: groups.reduce((acc, g) => acc + g.amendments.length, 0),
      };
    })
    .sort((a, b) => getLawCategoryOrder(a.category) - getLawCategoryOrder(b.category));
}

export interface AmendmentStartingCountryRef {
  country: CountryRecord;
  lawKey: string;
}

function countryRankValue(country: CountryRecord): number {
  const rank = country.startRank;
  if (typeof rank === "number" && Number.isFinite(rank)) return rank;
  if (rank && typeof rank === "object" && "rank" in rank) {
    const n = Number((rank as { rank?: unknown }).rank);
    if (Number.isFinite(n)) return n;
  }
  return 99999;
}

export function buildLawStartingCountriesMap(
  countries: CountryRecord[],
  ctx?: { i18n: I18nRuntime; byStateRegion: ReadonlyMap<string, StateRegionRecord> },
): Map<string, CountryRecord[]> {
  const map = new Map<string, CountryRecord[]>();
  const sorted = ctx
    ? sortCountries(countries, "rank", "asc", ctx)
    : [...countries].sort(
        (a, b) => countryRankValue(a) - countryRankValue(b) || a.tag.localeCompare(b.tag),
      );
  for (const country of sorted) {
    const seen = new Set<string>();
    for (const sl of country.startingLaws || []) {
      if (!sl?.key || seen.has(sl.key)) continue;
      seen.add(sl.key);
      const list = map.get(sl.key) || [];
      list.push(country);
      map.set(sl.key, list);
    }
  }
  return map;
}

export function buildAmendmentStartingCountriesMap(
  countries: CountryRecord[],
  ctx?: { i18n: I18nRuntime; byStateRegion: ReadonlyMap<string, StateRegionRecord> },
): Map<string, AmendmentStartingCountryRef[]> {
  const map = new Map<string, AmendmentStartingCountryRef[]>();
  const sorted = ctx
    ? sortCountries(countries, "rank", "asc", ctx)
    : [...countries].sort(
        (a, b) => countryRankValue(a) - countryRankValue(b) || a.tag.localeCompare(b.tag),
      );
  for (const country of sorted) {
    const seen = new Set<string>();
    for (const sl of country.startingLaws || []) {
      for (const am of sl.starting_amendments || []) {
        if (!am?.key || seen.has(am.key)) continue;
        seen.add(am.key);
        const list = map.get(am.key) || [];
        list.push({ country, lawKey: sl.key });
        map.set(am.key, list);
      }
    }
  }
  return map;
}

export function lawAmendmentHasFeature(
  amendment: LawAmendmentRecord,
  feature: LawAmendmentFeatureKey,
  startingMap: Map<string, AmendmentStartingCountryRef[]>,
): boolean {
  if (feature === "starting") {
    return (startingMap.get(amendment.key)?.length || 0) > 0;
  }
  if (feature === "sponsorModifier") {
    return (amendment.sponsor_modifiers?.length || 0) > 0;
  }
  if (feature === "taxModifier") {
    return getAmendmentTaxModifierRows(amendment).length > 0;
  }
  if (feature === "scriptEffect") {
    return Boolean(
      (amendment.on_activate_raw || amendment.on_activate?.raw || "").trim() ||
        (amendment.on_deactivate_raw || amendment.on_deactivate?.raw || "").trim(),
    );
  }
  return false;
}

const LAW_INVERSE_MODIFIER_RE =
  /(?:radicals|mortality|turmoil|bureaucracy_cost|enactment_time|cost_mult|cost_add|infamy|expenses|pollution|devastation|starvation|tax_waste|decay|unrest|illiteracy|liberty_desire_weekly_add|revolution)/i;

const LAW_NEUTRAL_MODIFIER_RE =
  /(?:^tax_|_tax_|_rate_add$|_pol_str_|_voting_power_|_investment_pool_transfer_|_reinvestment_|_attraction_mult$|_minimum_expected_sol|_political_strength|allow_|min_subsistence|subsistence_land|suppression.*attraction|political_movement_.*attraction)/i;

export interface AmendmentDisambiguatorContext {
  lawByKey?: ReadonlyMap<string, LawRecord>;
  startingMap?: ReadonlyMap<string, AmendmentStartingCountryRef[]>;
  getCountryName?: (country: CountryRecord) => string;
}

function formatDisambiguatorJoin(labels: string[]): string {
  const unique = [...new Set(labels.filter(Boolean))];
  if (unique.length === 0) return "";
  if (unique.length <= 2) return unique.join(" / ");
  return `${unique.slice(0, 2).join(" / ")} …`;
}

/**
 * Computes friendly disambiguator suffixes for law amendments sharing the exact
 * same localized display name. Priority:
 * 1. Localized allowed/parent law name(s), if unique across the conflict group;
 * 2. Localized 1836 starting country name(s), if unique across the conflict group;
 * 3. Neutral index "#1", "#2", ... (zero fabricated terms, never raw key tails).
 */
export function buildAmendmentDisambiguatorMap(
  amendments: LawAmendmentRecord[],
  i18n: I18nRuntime,
  context?: AmendmentDisambiguatorContext,
): Map<string, string> {
  const byName = new Map<string, LawAmendmentRecord[]>();
  for (const amd of amendments) {
    const name = entityText(i18n, amd, "name", amd.key);
    const list = byName.get(name) || [];
    list.push(amd);
    byName.set(name, list);
  }

  const result = new Map<string, string>();
  for (const rawList of byName.values()) {
    if (rawList.length <= 1) continue;
    const list = [...rawList].sort((a, b) => sortLawAmendmentsByGameOrder(a, b, i18n));

    // Priority 1: related/allowed law localized official names
    if (context?.lawByKey) {
      const fullKeys: string[] = [];
      const shortLabels: string[] = [];
      let allHaveLaw = true;
      for (const amd of list) {
        const lawKeys = getAmendmentRelatedLawKeys(amd);
        const lawNames: string[] = [];
        for (const lk of lawKeys) {
          const law = context.lawByKey.get(lk);
          if (!law) continue;
          const localized = entityText(i18n, law, "name", "").trim();
          if (localized) lawNames.push(localized);
        }
        const uniqueNames = [...new Set(lawNames)];
        if (uniqueNames.length === 0) {
          allHaveLaw = false;
          break;
        }
        fullKeys.push(uniqueNames.join(" | "));
        shortLabels.push(formatDisambiguatorJoin(uniqueNames));
      }
      if (allHaveLaw && new Set(fullKeys).size === list.length) {
        const useShort = new Set(shortLabels).size === list.length;
        list.forEach((amd, idx) => {
          result.set(amd.key, useShort ? shortLabels[idx] : fullKeys[idx]);
        });
        continue;
      }
    }

    // Priority 2: 1836 starting country localized official names
    if (context?.startingMap) {
      const fullKeys: string[] = [];
      const shortLabels: string[] = [];
      let allHaveCountry = true;
      for (const amd of list) {
        const refs = context.startingMap.get(amd.key) || [];
        const countryNames: string[] = [];
        for (const ref of refs) {
          const localized = context.getCountryName
            ? context.getCountryName(ref.country).trim()
            : entityText(i18n, ref.country, "name", "").trim();
          if (localized) countryNames.push(localized);
        }
        const uniqueNames = [...new Set(countryNames)];
        if (uniqueNames.length === 0) {
          allHaveCountry = false;
          break;
        }
        fullKeys.push(uniqueNames.join(" | "));
        shortLabels.push(formatDisambiguatorJoin(uniqueNames));
      }
      if (allHaveCountry && new Set(fullKeys).size === list.length) {
        const useShort = new Set(shortLabels).size === list.length;
        list.forEach((amd, idx) => {
          result.set(amd.key, useShort ? shortLabels[idx] : fullKeys[idx]);
        });
        continue;
      }
    }

    // Priority 3: neutral index when objective metadata cannot uniquely distinguish
    list.forEach((amd, idx) => {
      result.set(amd.key, `#${idx + 1}`);
    });
  }
  return result;
}

/**
 * Computes minimal disambiguator suffixes for ideologies that share the exact same
 * localized display name (e.g. multiple "Carlist" / "Tsarist" / "Reactionary" variants).
 */
export function buildIdeologyDisambiguatorMap(
  ideologies: IdeologyRecord[],
  i18n: I18nRuntime,
): Map<string, string> {
  const byName = new Map<string, IdeologyRecord[]>();
  for (const ideo of ideologies) {
    const name = entityText(i18n, ideo, "name", ideo.key);
    const list = byName.get(name) || [];
    list.push(ideo);
    byName.set(name, list);
  }

  const result = new Map<string, string>();
  for (const list of byName.values()) {
    if (list.length <= 1) continue;
    const cleanedKeys = list.map((x) => x.key.replace(/^ideology_/, ""));
    const tokenLists = cleanedKeys.map((k) => k.split("_").filter(Boolean));
    let prefixLen = 0;
    const minLen = Math.min(...tokenLists.map((t) => t.length));
    while (
      prefixLen < minLen - 1 &&
      tokenLists.every((t) => t[prefixLen] === tokenLists[0][prefixLen])
    ) {
      prefixLen += 1;
    }
    const rawSuffixes = tokenLists.map(
      (t, i) => t.slice(prefixLen).join("_") || cleanedKeys[i],
    );
    const allRawUnique = new Set(rawSuffixes).size === list.length;
    list.forEach((ideo, idx) => {
      result.set(ideo.key, allRawUnique ? rawSuffixes[idx] : cleanedKeys[idx]);
    });
  }
  return result;
}

export function resolveLawModifierTone(entry: ModifierEntry): ModifierEffectTone {
  const num = Number(entry.value);
  if (!Number.isFinite(num) || num === 0) return "neutral";
  const baseTone = getModifierEffectTone(entry);
  if (baseTone !== "neutral") return baseTone;
  const key = String(entry.key || "");
  if (LAW_NEUTRAL_MODIFIER_RE.test(key)) return "neutral";
  if (LAW_INVERSE_MODIFIER_RE.test(key)) return num > 0 ? "negative" : "positive";
  return num > 0 ? "positive" : "negative";
}

export function buildLawScriptSections(
  law: LawRecord | null | undefined,
  group: LawGroupRecord | null | undefined,
  locale: Locale,
): ScriptSectionInput[] {
  if (!law) return [];
  const sections: ScriptSectionInput[] = [];
  const pushCond = (
    key: string,
    titleZh: string,
    titleEn: string,
    raw: string | undefined,
    mode: "trigger" | "effect" = "trigger",
    unwrap?: string,
  ) => {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return;
    sections.push({
      key,
      title: pickBilingualText(locale, titleZh, titleEn),
      raw: trimmed,
      scope: "country",
      mode,
      ...(unwrap ? { unwrap } : {}),
    });
  };
  pushCond("is_visible", "可见条件", "Visible condition", law.is_visible?.raw, "trigger", "is_visible");
  pushCond("can_enact", "颁布条件", "Enact condition", law.can_enact?.raw, "trigger", "can_enact");
  pushCond("enable", "法律组启用条件", "Law group enable", group?.enable?.raw, "trigger", "enable");
  pushCond(
    "change_allowed_trigger",
    "法律组变更条件",
    "Law group change",
    group?.change_allowed_trigger?.raw,
    "trigger",
    "change_allowed_trigger",
  );
  pushCond("on_enact", "颁布时效果", "On enact", law.on_enact?.raw, "effect");
  pushCond("on_activate", "生效时效果", "On activate", law.on_activate?.raw, "effect");
  pushCond("on_deactivate", "失效时效果", "On deactivate", law.on_deactivate?.raw, "effect");
  return sections;
}

export function buildAmendmentScriptGroups(
  amendment: LawAmendmentRecord | null | undefined,
  locale: Locale,
): ScriptSectionGroupInput[] {
  if (!amendment) return [];
  const condSections: ScriptSectionInput[] = [];
  const pushCond = (
    key: string,
    titleZh: string,
    titleEn: string,
    raw: string | undefined,
    scope: "country" | "ig" = "country",
    mode: "trigger" | "weight" = "trigger",
    unwrap?: string,
  ) => {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return;
    condSections.push({
      key,
      title: pickBilingualText(locale, titleZh, titleEn),
      raw: trimmed,
      scope,
      mode,
      ...(unwrap ? { unwrap } : {}),
    });
  };

  pushCond("possible", "可用条件", "Possible conditions", amendment.possible?.raw || amendment.can_enact?.raw, "country");
  pushCond("would_sponsor", "利益集团发起条件", "Sponsor conditions", amendment.would_sponsor?.raw, "ig");
  pushCond("can_repeal", "废除条件", "Repeal conditions", amendment.can_repeal?.raw, "country");
  pushCond("ai_will_revoke", "AI 废除意愿", "AI revoke conditions", amendment.ai_will_revoke?.raw, "country");
  pushCond(
    "ai_revoke_weight_modifier",
    "AI 废除权重修正",
    "AI revoke weight",
    amendment.ai_revoke_weight_modifier_raw,
    "country",
    "weight",
    "ai_revoke_weight_modifier",
  );

  const effectSections: ScriptSectionInput[] = [];
  const onActivate = String(amendment.on_activate_raw || amendment.on_activate?.raw || "").trim();
  if (onActivate) {
    effectSections.push({
      key: "on_activate",
      title: tLocale(locale, "board.law.amendments.onActivate", "On activate"),
      raw: onActivate,
      scope: "country",
      mode: "effect",
    });
  }
  const onDeactivate = String(amendment.on_deactivate_raw || amendment.on_deactivate?.raw || "").trim();
  if (onDeactivate) {
    effectSections.push({
      key: "on_deactivate",
      title: tLocale(locale, "board.law.amendments.onDeactivate", "On deactivate"),
      raw: onDeactivate,
      scope: "country",
      mode: "effect",
    });
  }

  const groups: ScriptSectionGroupInput[] = [];
  if (condSections.length > 0) {
    groups.push({
      key: "conditions",
      title: tLocale(locale, "board.law.amendments.conditionsAndRules", "Conditions & Rules"),
      sections: condSections,
    });
  }
  if (effectSections.length > 0) {
    groups.push({
      key: "lifecycle",
      title: tLocale(locale, "v2.ui.7745e0b0", "Activation & Repeal Effects"),
      sections: effectSections,
    });
  }
  return groups;
}
