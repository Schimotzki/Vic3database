import { isChineseLocale } from "../locales-config";
import { entityText, localizedCompare, translate, type I18nRuntime, tLocale, pickBilingualText } from "../i18n";
import { normalizeModChange } from "../site-manifest";
import { sortIgTraitKeysByApproval } from "./country-engine";
import type {
  CountryRecord,
  CultureEntityRef,
  CultureRecord,
  CultureStartingObsessionRef,
  CultureTraitRef,
  GoodRecord,
  InterestGroupRecord,
  InterestGroupTraitRecord,
  JournalEntryRecord,
  Locale,
  ReligionDevoutFlavorRecord,
  ReligionRecord,
  SiteId,
  StateRegionRecord,
} from "../types";

export const INDIGENOUS_HERITAGE_GROUP_KEYS = new Set([
  "heritage_group_indigenous_american",
  "heritage_group_indigenous_oceanic",
]);

export type CultureSortKey = "population" | "name" | "homelands" | "countries";
export type CultureSortDir = "asc" | "desc";
export type CultureConsumptionFilter = "" | "obsession" | "starting_obsession" | "taboo";
export type CultureVcFilter = "" | "changed" | "added" | "adjusted";

export interface CultureFilterState {
  query: string;
  heritageGroups: Set<string>;
  heritages: Set<string>;
  languageGroups: Set<string>;
  languages: Set<string>;
  tradition: string;
  strategicRegion: string;
  religion: string;
  good: string;
  consumption: CultureConsumptionFilter;
  vcChange: CultureVcFilter;
  omitIndigenous: boolean;
}

export interface CultureRelationResult {
  rank: 0 | 1 | 2 | 3 | 4 | 5;
  kind: "none" | "sameHeritageGroup" | "sameHeritage" | "sameLanguageGroup" | "sameLanguage" | "homeland";
  matchedCultureKey?: string;
}

export const CULTURE_RELATION_COLORS: Record<0 | 1 | 2 | 3 | 4 | 5, string> = {
  5: "#1f5f8b", // Homeland
  4: "#238a7d", // Same Language
  3: "#77b9a8", // Same Language Group
  2: "#8a5a9e", // Same Heritage
  1: "#cab6dc", // Same Heritage Group
  0: "#4c514f", // Unrelated land (dark theme calibrated fallback)
};

/** 1.x map palette for culture relation (preserves strong contrast on the 2.x map canvas) */
export const CULTURE_MAP_EMPTY_LAND_HEX = "#5c605c";
export const CULTURE_MAP_FILTER_MATCH_HEX = "#367f8c";

export function isIndigenousCulture(culture: CultureRecord | null | undefined): boolean {
  if (!culture) return false;
  const candidates = [culture.heritage_group?.key, culture.heritage?.group_key];
  return candidates.some((key) => Boolean(key && INDIGENOUS_HERITAGE_GROUP_KEYS.has(key)));
}

export function getCultureColorHex(culture: CultureRecord | null | undefined): string {
  const hex = culture?.color?.hex?.trim();
  if (hex && /^#[0-9a-f]{6}$/i.test(hex)) return hex;
  return "#8f8578";
}

export function getCultureReligionKey(culture: CultureRecord | null | undefined): string {
  if (!culture?.religion) return "";
  return typeof culture.religion === "string" ? culture.religion : culture.religion.key || "";
}

export function getCultureTraditionRefs(culture: CultureRecord | null | undefined): CultureTraitRef[] {
  const out: CultureTraitRef[] = [];
  for (const item of culture?.traditions || []) {
    if (typeof item === "string") {
      if (item) out.push({ key: item, type: "tradition", loc: { name: `culture_trait:${item}.name` } });
    } else if (item?.key) {
      out.push(item);
    }
  }
  return out;
}

export function getCultureHomelandStateKeys(culture: CultureRecord | null | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of culture?.homeland_state_regions || []) {
    const key = typeof item === "string" ? item : item?.key || "";
    if (key && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

export function getCultureObsessionKeys(culture: CultureRecord | null | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of culture?.obsessions || []) {
    const key = typeof item === "string" ? item : item?.key || "";
    if (key && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

export function getCultureTabooKeys(culture: CultureRecord | null | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of culture?.taboos || []) {
    const key = typeof item === "string" ? item : item?.key || "";
    if (key && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

export function extractCultureRefKey(ref: CultureEntityRef | string): string {
  return typeof ref === "string" ? ref : ref?.key || "";
}

/**
 * Computes the 5-tier cultural affinity relation between a selected culture and another culture.
 * Matches 1.x `cultureRelation()` priority:
 * 5 = Same culture (homeland), 4 = Same language, 3 = Same language group,
 * 2 = Same heritage, 1 = Same heritage group, 0 = None.
 */
export function getCultureRelation(
  selectedCulture: CultureRecord | null | undefined,
  otherCulture: CultureRecord | null | undefined,
): CultureRelationResult {
  if (!selectedCulture || !otherCulture) {
    return { rank: 0, kind: "none" };
  }
  if (selectedCulture.key === otherCulture.key) {
    return { rank: 5, kind: "homeland", matchedCultureKey: otherCulture.key };
  }
  const selLang = selectedCulture.language?.key || "";
  const othLang = otherCulture.language?.key || "";
  if (selLang && selLang === othLang) {
    return { rank: 4, kind: "sameLanguage", matchedCultureKey: otherCulture.key };
  }
  const selLangGrp = selectedCulture.language_group?.key || selectedCulture.language?.group_key || "";
  const othLangGrp = otherCulture.language_group?.key || otherCulture.language?.group_key || "";
  if (selLangGrp && selLangGrp === othLangGrp) {
    return { rank: 3, kind: "sameLanguageGroup", matchedCultureKey: otherCulture.key };
  }
  const selHer = selectedCulture.heritage?.key || "";
  const othHer = otherCulture.heritage?.key || "";
  if (selHer && selHer === othHer) {
    return { rank: 2, kind: "sameHeritage", matchedCultureKey: otherCulture.key };
  }
  const selHerGrp = selectedCulture.heritage_group?.key || selectedCulture.heritage?.group_key || "";
  const othHerGrp = otherCulture.heritage_group?.key || otherCulture.heritage?.group_key || "";
  if (selHerGrp && selHerGrp === othHerGrp) {
    return { rank: 1, kind: "sameHeritageGroup", matchedCultureKey: otherCulture.key };
  }
  return { rank: 0, kind: "none" };
}

export function getCultureRelationForState(
  stateRegion: StateRegionRecord,
  selectedCulture: CultureRecord | null | undefined,
  culturesByKey: ReadonlyMap<string, CultureRecord>,
): CultureRelationResult {
  if (!selectedCulture) return { rank: 0, kind: "none" };
  const homelands = stateRegion.homeland_cultures || [];
  let best: CultureRelationResult = { rank: 0, kind: "none" };
  for (const ref of homelands) {
    const key = typeof ref === "string" ? ref : ref?.key || "";
    if (!key) continue;
    if (key === selectedCulture.key) {
      return { rank: 5, kind: "homeland", matchedCultureKey: key };
    }
    const target = culturesByKey.get(key);
    if (!target) continue;
    const rel = getCultureRelation(selectedCulture, target);
    if (rel.rank > best.rank) {
      best = rel;
    }
  }
  return best;
}

export function formatCultureRelationLabel(
  relation: CultureRelationResult,
  selectedCulture: CultureRecord | null | undefined,
  culturesByKey: ReadonlyMap<string, CultureRecord>,
  i18n: I18nRuntime,
): string {
  if (relation.rank === 0 || !selectedCulture) {
    return tLocale(i18n.locale, "v2.ui.ed1d36a9", "Unrelated");
  }
  if (relation.rank === 5) {
    const name = entityText(i18n, selectedCulture, "name", selectedCulture.key);
    return translate(
      i18n,
      "map.cultureRelation.homeland",
      tLocale(i18n.locale, "v2.ui.68264306", "{v0} Homeland", { v0: name }),
      { culture: name },
    );
  }
  const matched = relation.matchedCultureKey ? culturesByKey.get(relation.matchedCultureKey) : null;
  const matchedName = matched ? entityText(i18n, matched, "name", matched.key) : relation.matchedCultureKey || "";
  if (relation.rank === 4) {
    return translate(
      i18n,
      "map.cultureRelation.sameLanguage",
      tLocale(i18n.locale, "v2.ui.7f7903b2", "Same language ({v0})", { v0: matchedName }),
      { culture: matchedName },
    );
  }
  if (relation.rank === 3) {
    return translate(
      i18n,
      "map.cultureRelation.sameLanguageGroup",
      tLocale(i18n.locale, "v2.ui.22006bc5", "Same language group ({v0})", { v0: matchedName }),
      { culture: matchedName },
    );
  }
  if (relation.rank === 2) {
    return translate(
      i18n,
      "map.cultureRelation.sameHeritage",
      tLocale(i18n.locale, "v2.ui.2ef30eb3", "Same heritage ({v0})", { v0: matchedName }),
      { culture: matchedName },
    );
  }
  return translate(
    i18n,
    "map.cultureRelation.sameHeritageGroup",
    tLocale(i18n.locale, "v2.ui.7fce2d40", "Same heritage group ({v0})", { v0: matchedName }),
    { culture: matchedName },
  );
}

export function buildCultureSearchBlob(culture: CultureRecord, i18n: I18nRuntime): string {
  const parts: string[] = [
    culture.key,
    entityText(i18n, culture, "name", culture.key),
    culture.heritage_group?.key || "",
    culture.heritage_group ? entityText(i18n, culture.heritage_group, "name", "") : "",
    culture.heritage?.key || "",
    culture.heritage ? entityText(i18n, culture.heritage, "name", "") : "",
    culture.language_group?.key || "",
    culture.language_group ? entityText(i18n, culture.language_group, "name", "") : "",
    culture.language?.key || "",
    culture.language ? entityText(i18n, culture.language, "name", "") : "",
  ];
  for (const tr of getCultureTraditionRefs(culture)) {
    parts.push(tr.key, entityText(i18n, tr, "name", ""));
  }
  for (const sr of culture.homeland_strategic_regions || []) {
    parts.push(sr.key, entityText(i18n, sr, "name", ""));
  }
  return parts.join(" ").toLowerCase();
}

export function matchesCultureFilters(
  culture: CultureRecord,
  filters: CultureFilterState,
  i18n: I18nRuntime,
  siteId: SiteId,
): boolean {
  if (filters.omitIndigenous && isIndigenousCulture(culture)) {
    return false;
  }

  if (filters.vcChange) {
    const mc = normalizeModChange(culture, siteId);
    if (!mc) return false;
    if (filters.vcChange === "added" && mc.kind !== "added") return false;
    if (filters.vcChange === "adjusted" && mc.kind === "added") return false;
  }

  if (filters.heritageGroups.size > 0) {
    const hg = culture.heritage_group?.key || culture.heritage?.group_key || "";
    if (!hg || !filters.heritageGroups.has(hg)) return false;
  }

  if (filters.heritages.size > 0) {
    const h = culture.heritage?.key || "";
    if (!h || !filters.heritages.has(h)) return false;
  }

  if (filters.languageGroups.size > 0) {
    const lg = culture.language_group?.key || culture.language?.group_key || "";
    if (!lg || !filters.languageGroups.has(lg)) return false;
  }

  if (filters.languages.size > 0) {
    const l = culture.language?.key || "";
    if (!l || !filters.languages.has(l)) return false;
  }

  if (filters.tradition) {
    const traditions = getCultureTraditionRefs(culture);
    if (!traditions.some((tr) => tr.key === filters.tradition)) return false;
  }

  if (filters.strategicRegion) {
    const srs = culture.homeland_strategic_regions || [];
    if (!srs.some((sr) => sr.key === filters.strategicRegion)) return false;
  }

  if (filters.religion) {
    if (getCultureReligionKey(culture) !== filters.religion) return false;
  }

  const obsKeys = getCultureObsessionKeys(culture);
  const startObsKeys = (culture.starting_obsessions || []).map((o) => o.key).filter(Boolean);
  const tabooKeys = getCultureTabooKeys(culture);

  if (filters.consumption === "obsession") {
    if (obsKeys.length === 0) return false;
    if (filters.good && !obsKeys.includes(filters.good)) return false;
  } else if (filters.consumption === "starting_obsession") {
    if (startObsKeys.length === 0) return false;
    if (filters.good && !startObsKeys.includes(filters.good)) return false;
  } else if (filters.consumption === "taboo") {
    if (tabooKeys.length === 0) return false;
    if (filters.good && !tabooKeys.includes(filters.good)) return false;
  } else if (filters.good) {
    if (
      !obsKeys.includes(filters.good) &&
      !startObsKeys.includes(filters.good) &&
      !tabooKeys.includes(filters.good)
    ) {
      return false;
    }
  }

  const q = filters.query.trim().toLowerCase();
  if (q) {
    const tokens = q.split(/\s+/).filter(Boolean);
    const blob = buildCultureSearchBlob(culture, i18n);
    for (const token of tokens) {
      if (!blob.includes(token)) return false;
    }
  }

  return true;
}

export function sortCultures(
  list: readonly CultureRecord[],
  sortKey: CultureSortKey,
  sortDir: CultureSortDir,
  i18n: I18nRuntime,
): CultureRecord[] {
  const dir = sortDir === "asc" ? 1 : -1;
  return [...list].sort((a, b) => {
    let cmp = 0;
    if (sortKey === "population") {
      cmp = Number(a.starting_population || 0) - Number(b.starting_population || 0);
    } else if (sortKey === "homelands") {
      cmp = (a.homeland_state_regions?.length || 0) - (b.homeland_state_regions?.length || 0);
    } else if (sortKey === "countries") {
      cmp = (a.related_countries?.length || 0) - (b.related_countries?.length || 0);
    } else {
      cmp = localizedCompare(
        entityText(i18n, a, "name", a.key),
        entityText(i18n, b, "name", b.key),
        i18n.locale,
      );
    }
    if (cmp !== 0) return cmp * dir;
    return localizedCompare(
      entityText(i18n, a, "name", a.key),
      entityText(i18n, b, "name", b.key),
      i18n.locale,
    );
  });
}

export interface CultureTraitFilterOption {
  key: string;
  label: string;
  count: number;
  groupKey?: string;
}

export interface CultureTraitFilterGroupOption {
  key: string;
  label: string;
  count: number;
  children: CultureTraitFilterOption[];
}

export interface CultureFilterCatalog {
  heritageTree: CultureTraitFilterGroupOption[];
  languageTree: CultureTraitFilterGroupOption[];
  traditions: CultureTraitFilterOption[];
  strategicRegions: CultureTraitFilterOption[];
  religions: CultureTraitFilterOption[];
  goods: CultureTraitFilterOption[];
  goodsByConsumption: {
    obsession: CultureTraitFilterOption[];
    starting_obsession: CultureTraitFilterOption[];
    taboo: CultureTraitFilterOption[];
  };
}

export function buildCultureFilterCatalog(
  cultures: readonly CultureRecord[],
  i18n: I18nRuntime,
  byReligion?: ReadonlyMap<string, ReligionRecord>,
  byGood?: ReadonlyMap<string, GoodRecord>,
): CultureFilterCatalog {
  const hgCount = new Map<string, { label: string; count: number }>();
  const hCount = new Map<string, { label: string; count: number; groupKey: string }>();
  const lgCount = new Map<string, { label: string; count: number }>();
  const lCount = new Map<string, { label: string; count: number; groupKey: string }>();
  const trCount = new Map<string, { label: string; count: number }>();
  const srCount = new Map<string, { label: string; count: number }>();
  const relCount = new Map<string, { label: string; count: number }>();
  const goodCount = new Map<string, { label: string; count: number }>();
  const obsGoodCount = new Map<string, { label: string; count: number }>();
  const startObsGoodCount = new Map<string, { label: string; count: number }>();
  const tabooGoodCount = new Map<string, { label: string; count: number }>();

  const bumpGood = (bucket: Map<string, { label: string; count: number }>, gKey: string) => {
    const prev = bucket.get(gKey);
    const gRec = byGood?.get(gKey);
    const gLabel = gRec
      ? entityText(i18n, gRec, "name", gKey)
      : i18n.dataMessages[`goods:${gKey}.name`] || gKey;
    bucket.set(gKey, {
      label: prev?.label || gLabel,
      count: (prev?.count || 0) + 1,
    });
  };

  for (const c of cultures) {
    if (c.heritage_group?.key) {
      const k = c.heritage_group.key;
      const prev = hgCount.get(k);
      hgCount.set(k, {
        label: prev?.label || entityText(i18n, c.heritage_group, "name", k),
        count: (prev?.count || 0) + 1,
      });
    }
    if (c.heritage?.key) {
      const k = c.heritage.key;
      const gKey = c.heritage.group_key || c.heritage_group?.key || "";
      const prev = hCount.get(k);
      hCount.set(k, {
        label: prev?.label || entityText(i18n, c.heritage, "name", k),
        count: (prev?.count || 0) + 1,
        groupKey: prev?.groupKey || gKey,
      });
    }
    if (c.language_group?.key) {
      const k = c.language_group.key;
      const prev = lgCount.get(k);
      lgCount.set(k, {
        label: prev?.label || entityText(i18n, c.language_group, "name", k),
        count: (prev?.count || 0) + 1,
      });
    }
    if (c.language?.key) {
      const k = c.language.key;
      const gKey = c.language.group_key || c.language_group?.key || "";
      const prev = lCount.get(k);
      lCount.set(k, {
        label: prev?.label || entityText(i18n, c.language, "name", k),
        count: (prev?.count || 0) + 1,
        groupKey: prev?.groupKey || gKey,
      });
    }
    for (const tr of getCultureTraditionRefs(c)) {
      const prev = trCount.get(tr.key);
      trCount.set(tr.key, {
        label: prev?.label || entityText(i18n, tr, "name", tr.key),
        count: (prev?.count || 0) + 1,
      });
    }
    for (const sr of c.homeland_strategic_regions || []) {
      if (!sr?.key) continue;
      const prev = srCount.get(sr.key);
      srCount.set(sr.key, {
        label: prev?.label || entityText(i18n, sr, "name", sr.key),
        count: (prev?.count || 0) + 1,
      });
    }
    const rKey = getCultureReligionKey(c);
    if (rKey) {
      const prev = relCount.get(rKey);
      const rRec = byReligion?.get(rKey);
      const rLabel = rRec
        ? getReligionDisplayName(rRec, i18n)
        : getReligionDisplayName({ key: rKey }, i18n);
      relCount.set(rKey, {
        label: prev?.label || rLabel,
        count: (prev?.count || 0) + 1,
      });
    }
    const obsKeys = getCultureObsessionKeys(c);
    const startObsKeys = (c.starting_obsessions || []).map((o) => o.key).filter(Boolean);
    const tabooKeys = getCultureTabooKeys(c);
    for (const gKey of new Set(obsKeys)) bumpGood(obsGoodCount, gKey);
    for (const gKey of new Set(startObsKeys)) bumpGood(startObsGoodCount, gKey);
    for (const gKey of new Set(tabooKeys)) bumpGood(tabooGoodCount, gKey);
    for (const gKey of new Set([...obsKeys, ...startObsKeys, ...tabooKeys])) {
      bumpGood(goodCount, gKey);
    }
  }

  const sortBucketByCount = (bucket: Map<string, { label: string; count: number }>) =>
    [...bucket.entries()]
      .map(([key, info]) => ({ key, label: info.label, count: info.count }))
      .sort((a, b) => b.count - a.count || localizedCompare(a.label, b.label, i18n.locale));

  const buildTree = (
    groups: Map<string, { label: string; count: number }>,
    items: Map<string, { label: string; count: number; groupKey: string }>,
  ): CultureTraitFilterGroupOption[] => {
    const byGroup = new Map<string, CultureTraitFilterOption[]>();
    for (const [key, info] of items.entries()) {
      const gKey = info.groupKey || "__ungrouped";
      const list = byGroup.get(gKey) || [];
      list.push({ key, label: info.label, count: info.count, groupKey: gKey });
      byGroup.set(gKey, list);
    }
    const out: CultureTraitFilterGroupOption[] = [];
    for (const [gKey, info] of groups.entries()) {
      const children = (byGroup.get(gKey) || []).sort((a, b) =>
        localizedCompare(a.label, b.label, i18n.locale),
      );
      out.push({ key: gKey, label: info.label, count: info.count, children });
    }
    return out.sort((a, b) => localizedCompare(a.label, b.label, i18n.locale));
  };

  return {
    heritageTree: buildTree(hgCount, hCount),
    languageTree: buildTree(lgCount, lCount),
    traditions: [...trCount.entries()]
      .map(([key, info]) => ({ key, label: info.label, count: info.count }))
      .sort((a, b) => localizedCompare(a.label, b.label, i18n.locale)),
    strategicRegions: [...srCount.entries()]
      .map(([key, info]) => ({ key, label: info.label, count: info.count }))
      .sort((a, b) => localizedCompare(a.label, b.label, i18n.locale)),
    religions: sortBucketByCount(relCount),
    goods: sortBucketByCount(goodCount),
    goodsByConsumption: {
      obsession: sortBucketByCount(obsGoodCount),
      starting_obsession: sortBucketByCount(startObsGoodCount),
      taboo: sortBucketByCount(tabooGoodCount),
    },
  };
}

/**
 * Normalizes `same_tradition_cultures` across both record-map and array export formats.
 */
export function normalizeSameTraditionGroups(
  culture: CultureRecord,
): Array<{ tradition: CultureTraitRef; cultureKeys: string[] }> {
  const traditions = getCultureTraditionRefs(culture);
  const raw = culture.same_tradition_cultures;
  if (!raw) return [];
  const out: Array<{ tradition: CultureTraitRef; cultureKeys: string[] }> = [];

  if (Array.isArray(raw)) {
    for (const entry of raw) {
      const trKey = entry.tradition?.key || entry.tradition_key || "";
      const trObj =
        entry.tradition ||
        traditions.find((t) => t.key === trKey) ||
        (trKey ? { key: trKey, type: "tradition", loc: { name: `culture_trait:${trKey}.name` } } : null);
      if (!trObj) continue;
      const keys = (entry.cultures || []).map(extractCultureRefKey).filter(Boolean);
      if (keys.length > 0) {
        out.push({ tradition: trObj, cultureKeys: keys });
      }
    }
    return out;
  }

  for (const tr of traditions) {
    const list = raw[tr.key];
    if (!Array.isArray(list) || list.length === 0) continue;
    const keys = list.map(extractCultureRefKey).filter(Boolean);
    if (keys.length > 0) {
      out.push({ tradition: tr, cultureKeys: keys });
    }
  }
  return out;
}

/* ==========================================================================
   Religion Hierarchy & Presentation Helpers (Aligned with 1.x boards.js)
   ========================================================================== */

export interface ReligionHeritageDef {
  key: string;
  parentKey: string;
  religions: readonly string[];
  fallbackZh: string;
  fallbackEn: string;
}

export interface ReligionParentGroupDef {
  key: string;
  nameKey: string;
  fallbackZh: string;
  fallbackEn: string;
  heritages: readonly string[];
}

export const RELIGION_HERITAGE_DEFS: readonly ReligionHeritageDef[] = Object.freeze([
  {
    key: "heritage_christian",
    parentKey: "heritage_group_abrahamic",
    religions: ["oriental_orthodox", "orthodox", "catholic", "protestant"],
    fallbackZh: "基督教",
    fallbackEn: "Christian",
  },
  {
    key: "heritage_islamic",
    parentKey: "heritage_group_abrahamic",
    religions: ["sunni", "shiite", "ibadi"],
    fallbackZh: "伊斯兰教",
    fallbackEn: "Islamic",
  },
  {
    key: "heritage_jewish",
    parentKey: "heritage_group_abrahamic",
    religions: ["jewish"],
    fallbackZh: "犹太教",
    fallbackEn: "Jewish",
  },
  {
    key: "heritage_dharmic",
    parentKey: "heritage_group_eastern",
    religions: ["theravada", "gelugpa", "mahayana", "sikh", "hindu"],
    fallbackZh: "达摩宗教",
    fallbackEn: "Dharmic",
  },
  {
    key: "heritage_taoic",
    parentKey: "heritage_group_eastern",
    religions: ["confucian", "shinto"],
    fallbackZh: "道",
    fallbackEn: "Taoic",
  },
  {
    key: "heritage_indigenous",
    parentKey: "heritage_group_naturalistic",
    religions: ["animist"],
    fallbackZh: "原生宗教",
    fallbackEn: "Indigenous",
  },
  {
    key: "heritage_materialist",
    parentKey: "heritage_group_non_spiritual",
    religions: ["atheist"],
    fallbackZh: "唯物主义",
    fallbackEn: "Materialist",
  },
]);

export const RELIGION_GROUP_DEFS: readonly ReligionParentGroupDef[] = Object.freeze([
  {
    key: "heritage_group_abrahamic",
    nameKey: "religion.group.abrahamic",
    fallbackZh: "亚伯拉罕宗教",
    fallbackEn: "Abrahamic",
    heritages: ["heritage_christian", "heritage_islamic", "heritage_jewish"],
  },
  {
    key: "heritage_group_eastern",
    nameKey: "religion.group.eastern",
    fallbackZh: "东方宗教",
    fallbackEn: "Eastern",
    heritages: ["heritage_dharmic", "heritage_taoic"],
  },
  {
    key: "heritage_group_naturalistic",
    nameKey: "religion.group.naturalistic",
    fallbackZh: "自然主义",
    fallbackEn: "Naturalistic",
    heritages: ["heritage_indigenous"],
  },
  {
    key: "heritage_group_non_spiritual",
    nameKey: "religion.group.nonSpiritual",
    fallbackZh: "非宗教",
    fallbackEn: "Non-Spiritual",
    heritages: ["heritage_materialist"],
  },
]);

const RELIGION_FALLBACK_ZH: Record<string, string> = {
  catholic: "天主教",
  protestant: "新教",
  orthodox: "东正教",
  oriental_orthodox: "东方正统教会",
  sunni: "逊尼派",
  shiite: "什叶派",
  ibadi: "伊巴德派",
  jewish: "犹太教",
  mahayana: "大乘佛教",
  gelugpa: "格鲁派",
  theravada: "上座部佛教",
  confucian: "儒教",
  hindu: "印度教",
  shinto: "神道教",
  sikh: "锡克教",
  animist: "泛灵论",
  atheist: "无神论",
};

export function getReligionIconUrl(
  religion: ReligionRecord | null | undefined,
  siteId?: SiteId,
): string {
  const raw = String(religion?.icon_source || religion?.icon || religion?.texture || "").trim();
  if (!raw) return "";
  const base = raw.split(/[\\/]/).at(-1)?.replace(/\.(dds|png|tga|webp)$/i, "") || "";
  if (!base) return "";
  const prefix = siteId === "realism-ai" ? "/ra" : "";
  return `${prefix}/assets/event-icons/religion_icons/${encodeURIComponent(`${base}.webp`)}`;
}

export function getReligionColorHex(religion: ReligionRecord | null | undefined): string {
  const hex = religion?.color?.hex?.trim();
  if (hex && /^#[0-9a-f]{6}$/i.test(hex)) return hex;
  if (religion?.key === "atheist") return "#87909a";
  return "#4aaab3";
}

export function getReligionDisplayName(
  religion: ReligionRecord | null | undefined,
  i18n: I18nRuntime,
): string {
  if (!religion) return "";
  const fromLoc = entityText(i18n, religion, "name", "");
  if (fromLoc && fromLoc !== religion.key) return fromLoc;
  const direct = i18n.dataMessages[`religion:${religion.key}.name`];
  if (direct) return direct;
  const uiKey = i18n.uiMessages[`religion.name.${religion.key}`];
  if (uiKey) return uiKey;
  if (isChineseLocale(i18n.locale) && RELIGION_FALLBACK_ZH[religion.key]) {
    return RELIGION_FALLBACK_ZH[religion.key];
  }
  return religion.name_zh || religion.key;
}

export function getReligionHeritageName(
  heritageKey: string | undefined,
  religion: ReligionRecord | null | undefined,
  i18n: I18nRuntime,
): string {
  const key = heritageKey || religion?.heritage_key || "";
  if (religion?.loc?.heritageName) {
    const val = i18n.dataMessages[religion.loc.heritageName];
    if (val) return val;
  }
  const def = RELIGION_HERITAGE_DEFS.find((d) => d.key === key);
  if (def) {
    return pickBilingualText(i18n.locale, def.fallbackZh, def.fallbackEn);
  }
  return key || translate(i18n, "religion.none", tLocale(i18n.locale, "religion.none", "None"));
}

export function getReligionParentGroupName(
  groupKey: string | undefined,
  religion: ReligionRecord | null | undefined,
  i18n: I18nRuntime,
): string {
  const key = groupKey || religion?.heritage_group_key || "";
  if (religion?.loc?.heritageGroupName) {
    const val = i18n.dataMessages[religion.loc.heritageGroupName];
    if (val) return val;
  }
  const def = RELIGION_GROUP_DEFS.find((d) => d.key === key);
  if (def) {
    return translate(i18n, def.nameKey, pickBilingualText(i18n.locale, def.fallbackZh, def.fallbackEn));
  }
  return key || translate(i18n, "religion.none", tLocale(i18n.locale, "religion.none", "None"));
}

export interface ReligionHierarchySection {
  groupKey: string;
  groupLabel: string;
  heritages: Array<{
    heritageKey: string;
    heritageLabel: string;
    religions: ReligionRecord[];
  }>;
}

export function groupReligionsByHierarchy(
  religions: readonly ReligionRecord[],
  i18n: I18nRuntime,
): ReligionHierarchySection[] {
  const byKey = new Map<string, ReligionRecord>(religions.map((r) => [r.key, r]));
  const placed = new Set<string>();
  const sections: ReligionHierarchySection[] = [];

  for (const groupDef of RELIGION_GROUP_DEFS) {
    const heritages: ReligionHierarchySection["heritages"] = [];
    for (const hKey of groupDef.heritages) {
      const hDef = RELIGION_HERITAGE_DEFS.find((h) => h.key === hKey);
      if (!hDef) continue;
      const items: ReligionRecord[] = [];
      for (const rKey of hDef.religions) {
        const rec = byKey.get(rKey);
        if (rec) {
          items.push(rec);
          placed.add(rKey);
        }
      }
      // Also pick up any mod-added religions sharing this heritage_key
      for (const rec of religions) {
        if (!placed.has(rec.key) && rec.heritage_key === hKey) {
          items.push(rec);
          placed.add(rec.key);
        }
      }
      if (items.length > 0) {
        heritages.push({
          heritageKey: hKey,
          heritageLabel: getReligionHeritageName(hKey, items[0], i18n),
          religions: items,
        });
      }
    }
    if (heritages.length > 0) {
      sections.push({
        groupKey: groupDef.key,
        groupLabel: getReligionParentGroupName(groupDef.key, heritages[0].religions[0], i18n),
        heritages,
      });
    }
  }

  // Fallback section for any mod-exclusive religions outside the 4 standard parent groups
  const unplaced = religions.filter((r) => !placed.has(r.key));
  if (unplaced.length > 0) {
    sections.push({
      groupKey: "other",
      groupLabel: tLocale(i18n.locale, "v2.ui.cd1073c3", "Other Religions"),
      heritages: [
        {
          heritageKey: "other",
          heritageLabel: tLocale(i18n.locale, "board.economy.group.other", "Other"),
          religions: unplaced,
        },
      ],
    });
  }

  return sections;
}

export function getReligionDevoutFlavorDisplayName(
  flavor: ReligionDevoutFlavorRecord,
  igDevout: InterestGroupRecord | null | undefined,
  i18n: I18nRuntime,
): string {
  const isEn = !isChineseLocale(i18n.locale);
  const baseKey = String(flavor.key || "").split(":")[0];
  if (baseKey === "ig_sunni_madrasahs_turkey") {
    const locVal = flavor.loc?.name ? i18n.dataMessages[flavor.loc.name] : "";
    if (!locVal) return tLocale(i18n.locale, "v2.ui.c3167fc9", "Sunni Ulema (Turkey)");
    if (/(?:turkey|ottoman|土耳其|奥斯曼)/i.test(locVal)) return locVal;
    return tLocale(i18n.locale, "v2.ui.94c791db", "{v0} (Turkey)", { v0: locVal });
  }
  const locVal = entityText(i18n, flavor, "name", "");
  if (locVal && locVal !== flavor.key && locVal !== baseKey) return locVal;

  const variants = [
    ...(igDevout?.condition_variants || []),
    ...(igDevout?.flavor_variants || []),
    ...(igDevout?.potential_flavors || []),
  ];
  const matched =
    variants.find((v) => v.key === flavor.key) ||
    (baseKey !== flavor.key ? variants.find((v) => v.key === baseKey) : undefined);
  if (matched) {
    const vName = entityText(i18n, matched, "name", "");
    if (vName && vName !== flavor.key && vName !== baseKey) return vName;
  }

  // Fallback direct lookup in dataMessages by stripped baseKey
  const directCandidates = [
    `interest_group_flavor:${baseKey}.name`,
    `interest_group:${baseKey}.name`,
    baseKey,
  ];
  for (const k of directCandidates) {
    const msg = i18n.dataMessages[k];
    if (msg && msg !== baseKey) return msg;
  }

  if (!isEn && flavor.name_zh) return flavor.name_zh;
  return baseKey || flavor.key;
}

export function sortReligionDevoutFlavors(
  flavors: readonly ReligionDevoutFlavorRecord[],
  igDevout: InterestGroupRecord | null | undefined,
  i18n: I18nRuntime,
): ReligionDevoutFlavorRecord[] {
  return [...flavors].sort((a, b) => {
    const usedDiff = Number(Boolean(b.is_used_by_country)) - Number(Boolean(a.is_used_by_country));
    if (usedDiff !== 0) return usedDiff;
    const countDiff = (b.country_tags?.length || 0) - (a.country_tags?.length || 0);
    if (countDiff !== 0) return countDiff;
    return localizedCompare(
      getReligionDevoutFlavorDisplayName(a, igDevout, i18n),
      getReligionDevoutFlavorDisplayName(b, igDevout, i18n),
      i18n.locale,
    );
  });
}

export interface ReligionFlavorScriptSection {
  key: string;
  title: string;
  raw: string;
  scope: string;
  mode: "trigger" | "effect";
}

export interface ReligionFlavorScriptGroup {
  key: string;
  title: string;
  sections: ReligionFlavorScriptSection[];
}

export interface ReligionFlavorScriptTrace {
  sourceFiles: string[];
  triggerEventIds: string[];
  usesDefaultTraitsFallback: boolean;
  sections: ReligionFlavorScriptSection[];
  groups: ReligionFlavorScriptGroup[];
}

function unwrapSingleOwnerBlock(raw: string): string | null {
  let text = String(raw || "").trim();
  if (!text) return null;
  if (text.startsWith("{") && text.endsWith("}")) {
    const inner = text.slice(1, -1).trim();
    if (inner.startsWith("owner")) {
      text = inner;
    }
  }
  const m = /^owner\s*=\s*\{([\s\S]*)\}$/.exec(text);
  if (!m) return null;
  const openPos = text.indexOf("{");
  let depth = 0;
  let inQuotes = false;
  for (let i = openPos; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "#" && !inQuotes) {
      while (i < text.length && text[i] !== "\n") i += 1;
      continue;
    }
    if (ch === '"' && text[i - 1] !== "\\") {
      inQuotes = !inQuotes;
      continue;
    }
    if (inQuotes) continue;
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        if (i !== text.length - 1) return null;
        return m[1].trim();
      }
    }
  }
  return null;
}

function stripOuterBraces(raw: string): string {
  const text = String(raw || "").trim();
  if (!text.startsWith("{") || !text.endsWith("}")) return text;
  let depth = 0;
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "#" && !inQuotes) {
      while (i < text.length && text[i] !== "\n") i += 1;
      continue;
    }
    if (ch === '"' && text[i - 1] !== "\\") {
      inQuotes = !inQuotes;
      continue;
    }
    if (inQuotes) continue;
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        if (i === text.length - 1) return text.slice(1, -1).trim();
        return text;
      }
    }
  }
  return text;
}

/**
 * Splits exporter-flattened nested conditions like `{ outer }\n{ inner }` or `{ outer }\nelse`
 * into ordered top-level pieces so multi-block triggers never lose their second block.
 */
function splitFlattenedConditionPieces(raw: string): string[] {
  const text = String(raw || "").trim();
  if (!text) return [];
  const pieces: string[] = [];
  let i = 0;
  while (i < text.length) {
    while (i < text.length && /\s/.test(text[i])) i += 1;
    if (i >= text.length) break;
    if (text[i] === "{") {
      const start = i;
      let depth = 0;
      let inQuotes = false;
      for (; i < text.length; i += 1) {
        const ch = text[i];
        if (ch === "#" && !inQuotes) {
          while (i < text.length && text[i] !== "\n") i += 1;
          continue;
        }
        if (ch === '"' && text[i - 1] !== "\\") {
          inQuotes = !inQuotes;
          continue;
        }
        if (inQuotes) continue;
        if (ch === "{") depth += 1;
        else if (ch === "}") {
          depth -= 1;
          if (depth === 0) {
            i += 1;
            pieces.push(text.slice(start, i).trim());
            break;
          }
        }
      }
    } else {
      const start = i;
      while (i < text.length && text[i] !== "\n" && text[i] !== "{") i += 1;
      const token = text.slice(start, i).trim();
      if (token) pieces.push(token);
    }
  }
  return pieces;
}

function normalizeFlattenedCondition(
  raw: string,
  siblingInnerByOuter?: ReadonlyMap<string, string[]>,
): string {
  const pieces = splitFlattenedConditionPieces(raw);
  if (pieces.length === 0) return "";
  if (pieces.length === 1) {
    const single = pieces[0];
    return unwrapSingleOwnerBlock(single) || stripOuterBraces(single);
  }
  const normalizedParts: string[] = [];
  const outerKey = unwrapSingleOwnerBlock(pieces[0]) || stripOuterBraces(pieces[0]);
  for (let idx = 0; idx < pieces.length; idx += 1) {
    const p = pieces[idx];
    if (p.toLowerCase() === "else" && idx > 0) {
      const siblingInners = siblingInnerByOuter?.get(outerKey) || [];
      if (siblingInners.length === 1) {
        normalizedParts.push(`NOT = {\n\t${siblingInners[0].replace(/\n/g, "\n\t")}\n}`);
      } else if (siblingInners.length > 1) {
        normalizedParts.push(
          `NOR = {\n${siblingInners.map((s) => `\t${s.replace(/\n/g, "\n\t")}`).join("\n")}\n}`,
        );
      } else {
        normalizedParts.push("else");
      }
      continue;
    }
    const clean = unwrapSingleOwnerBlock(p) || stripOuterBraces(p);
    if (clean && !normalizedParts.includes(clean)) {
      normalizedParts.push(clean);
    }
  }
  return normalizedParts.join("\n");
}

function extractRuleKeys(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object" && "key" in item) {
        return String((item as { key?: unknown }).key || "");
      }
      return "";
    })
    .filter(Boolean);
}

/**
 * Resolves the complete Paradox script trace (naming condition + naming/ideology effect +
 * trait assignment condition + trait effect + source file paths) explaining why countries
 * receive a given Devout flavor and its exact set of traits on the Religion detail page.
 */
export function resolveReligionFlavorScriptTrace(
  religionKey: string,
  flavor: ReligionDevoutFlavorRecord,
  igDevout: InterestGroupRecord | null | undefined,
  byCountry: ReadonlyMap<string, CountryRecord>,
  localeOrIsEn: Locale | boolean,
  byIgTrait?: ReadonlyMap<string, InterestGroupTraitRecord> | null,
): ReligionFlavorScriptTrace {
  const locale: Locale =
    typeof localeOrIsEn === "boolean" ? (localeOrIsEn ? "en" : "zh-Hans") : localeOrIsEn;
  const sections: ReligionFlavorScriptSection[] = [];
  const groups: ReligionFlavorScriptGroup[] = [];
  const sourceFileSet = new Set<string>();
  const triggerEventSet = new Set<string>();
  const seenKeys = new Set<string>();
  let usesDefaultTraitsFallback = false;

  const pushSectionTo = (
    target: ReligionFlavorScriptSection[],
    key: string,
    title: string,
    raw: unknown,
    mode: "trigger" | "effect",
    scope = "country",
    dedupGroup = "",
  ) => {
    const clean = String(raw || "").trim();
    if (!clean || clean === "{}" || clean === "{\n}") return;
    const dedup = `${dedupGroup || key}:${mode}:${scope}:${clean}`;
    if (seenKeys.has(dedup)) return;
    seenKeys.add(dedup);
    const sec: ReligionFlavorScriptSection = { key, title, raw: clean, scope, mode };
    target.push(sec);
    sections.push(sec);
  };

  const commitGroup = (key: string, title: string, grpSections: ReligionFlavorScriptSection[]) => {
    if (grpSections.length > 0) {
      groups.push({ key, title, sections: grpSections });
    }
  };

  const addSourceFile = (rawPath: unknown) => {
    const norm = normalizeGameRelativePath(String(rawPath || ""));
    if (norm) sourceFileSet.add(norm);
  };

  const baseKey = flavor.key.split(":")[0];
  const targetTraitKeys = sortIgTraitKeysByApproval((flavor.traits || []).filter(Boolean), byIgTrait);
  const targetTraitSet = new Set(targetTraitKeys);

  // Collect applied_rules across this flavor's applicable countries (deduplicated by condition + outcome)
  const nameRules: Array<{
    condRaw: string;
    names: string[];
    addedIdeologies: string[];
    removedIdeologies: string[];
  }> = [];
  const traitRules: Array<{
    condRaw: string;
    traits: string[];
    isElse: boolean;
  }> = [];
  const ideologyOnlyRules: Array<{
    condRaw: string;
    addedIdeologies: string[];
    removedIdeologies: string[];
  }> = [];

  const seenNameSig = new Set<string>();
  const seenTraitSig = new Set<string>();
  const seenIdeoSig = new Set<string>();

  for (const tg of flavor.country_tags || []) {
    const c = byCountry.get(tg);
    const dig = (c?.interestGroups || []).find((g) => g.key === "ig_devout");
    for (const rule of dig?.applied_rules || []) {
      const rec = rule as Record<string, unknown>;
      const condRaw = String(rec.condition_raw || "").trim();
      const rNames = extractRuleKeys(rec.names);
      const rTraits = extractRuleKeys(rec.traits);
      const rAddIdeo = extractRuleKeys(rec.added_ideologies);
      const rRemIdeo = extractRuleKeys(rec.removed_ideologies);

      if (rNames.includes(baseKey)) {
        addSourceFile(rec.source_file);
        const sig = `${condRaw}|${rNames.join(",")}|${rAddIdeo.join(",")}|${rRemIdeo.join(",")}`;
        if (!seenNameSig.has(sig)) {
          seenNameSig.add(sig);
          nameRules.push({
            condRaw,
            names: rNames,
            addedIdeologies: rAddIdeo,
            removedIdeologies: rRemIdeo,
          });
        }
      }

      if (rTraits.length > 0 && (targetTraitSet.size === 0 || rTraits.some((tk) => targetTraitSet.has(tk)))) {
        addSourceFile(rec.source_file);
        const isElse = condRaw.toLowerCase() === "else";
        const sig = `${condRaw}|${rTraits.join(",")}`;
        if (!seenTraitSig.has(sig)) {
          seenTraitSig.add(sig);
          traitRules.push({ condRaw, traits: rTraits, isElse });
        }
      }

      if (rNames.length === 0 && rTraits.length === 0 && (rAddIdeo.length > 0 || rRemIdeo.length > 0)) {
        addSourceFile(rec.source_file);
        const sig = `${condRaw}|${rAddIdeo.join(",")}|${rRemIdeo.join(",")}`;
        if (!seenIdeoSig.has(sig)) {
          seenIdeoSig.add(sig);
          ideologyOnlyRules.push({
            condRaw,
            addedIdeologies: rAddIdeo,
            removedIdeologies: rRemIdeo,
          });
        }
      }
    }
  }

  // 1. Flavor naming condition + effect (prefer applied_rules from applicable countries; fallback to ig_devout.potential_flavors)
  //    Also detect when naming condition & single trait condition are identical (e.g. Sikh / Gelugpa)
  //    so we can present one unified trigger cleanly without duplicating or dropping the trait condition.
  const singleUnifiedTraitCond =
    nameRules.length === 1 &&
    traitRules.length === 1 &&
    !traitRules[0].isElse &&
    normalizeFlattenedCondition(nameRules[0].condRaw) ===
      normalizeFlattenedCondition(traitRules[0].condRaw);

  const unifiedGroupSections: ReligionFlavorScriptSection[] = [];

  if (nameRules.length > 0) {
    nameRules.forEach((nr, i) => {
      const grpSections = singleUnifiedTraitCond ? unifiedGroupSections : [];
      const suffix = nameRules.length > 1 ? ` ${i + 1}` : "";
      const cleanCond = normalizeFlattenedCondition(nr.condRaw);
      pushSectionTo(
        grpSections,
        `name-cond-${i}`,
        singleUnifiedTraitCond
          ? tLocale(locale, "v2.ui.5a6960b2", "Flavor & Trait Condition")
          : tLocale(locale, "v2.ui.07942952", "Flavor Name Condition{v0}", { v0: suffix }),
        cleanCond,
        "trigger",
        "country",
        `name-cond-${i}`,
      );
      const effectLines = [
        ...nr.names.map((n) => `set_interest_group_name = ${n}`),
        ...nr.removedIdeologies.map((id) => `remove_ideology = ${id}`),
        ...nr.addedIdeologies.map((id) => `add_ideology = ${id}`),
      ];
      const hasIdeo = nr.removedIdeologies.length > 0 || nr.addedIdeologies.length > 0;
      if (effectLines.length > 0) {
        pushSectionTo(
          grpSections,
          `name-eff-${i}`,
          hasIdeo
            ? tLocale(locale, "v2.ui.8418dbab", "Naming & Ideology Effect{v0}", { v0: suffix })
            : tLocale(locale, "v2.ui.b54811a3", "Flavor Name Effect{v0}", { v0: suffix }),
          effectLines.join("\n"),
          "effect",
          "interest_group",
          `name-eff-${i}`,
        );
      }
      if (!singleUnifiedTraitCond) {
        commitGroup(
          `grp-name-${i}`,
          hasIdeo
            ? tLocale(locale, "v2.ui.1cef8b9f", "Flavor Naming & Ideology{v0}", { v0: suffix })
            : tLocale(locale, "v2.ui.332d1d60", "Flavor Naming{v0}", { v0: suffix }),
          grpSections,
        );
      }
    });
  } else {
    // Fallback when no country currently uses this flavor (e.g. Shinto Monks, Taiping God-Worshipping Society):
    // inspect ig_devout.potential_flavors including event-triggered rules with empty `{}` conditions.
    const pf = (igDevout?.potential_flavors || []).find((v) => v.key === baseKey);
    if (pf) {
      for (const evId of pf.trigger_event_ids || []) {
        if (evId) triggerEventSet.add(evId);
      }
      const parsedRules: Array<{
        idx: number;
        raw: string;
        isCanonicalIg: boolean;
        srcFile: string;
        names: string[];
        addedIdeologies: string[];
        removedIdeologies: string[];
      }> = [];
      (pf.rules || []).forEach((rule, idx) => {
        const rec = rule as Record<string, unknown>;
        const condRaw = String(rec.condition_raw || "").trim();
        const finalRaw =
          !condRaw || condRaw === "{}" || condRaw === "{\n}"
            ? ""
            : normalizeFlattenedCondition(condRaw);
        const srcFile = normalizeGameRelativePath(String(rec.source_file || ""));
        const rNames = extractRuleKeys(rec.names);
        const rAddIdeo = extractRuleKeys(rec.added_ideologies);
        const rRemIdeo = extractRuleKeys(rec.removed_ideologies);
        if (!finalRaw && rNames.length === 0 && rAddIdeo.length === 0 && rRemIdeo.length === 0) {
          return;
        }
        parsedRules.push({
          idx,
          raw: finalRaw,
          isCanonicalIg: srcFile.includes("interest_groups"),
          srcFile,
          names: rNames,
          addedIdeologies: rAddIdeo,
          removedIdeologies: rRemIdeo,
        });
      });
      const canonical = parsedRules.filter((r) => r.isCanonicalIg);
      const selected = canonical.length > 0 ? canonical : parsedRules;
      const pfGroupSections: ReligionFlavorScriptSection[] = [];
      const condItems = selected.filter((item) => Boolean(item.raw));
      condItems.forEach((item, i) => {
        addSourceFile(item.srcFile);
        const suffix = condItems.length > 1 ? ` ${i + 1}` : "";
        pushSectionTo(
          pfGroupSections,
          `pf-${baseKey}-${item.idx}`,
          item.isCanonicalIg
            ? tLocale(locale, "v2.ui.07942952", "Flavor Name Condition{v0}", { v0: suffix })
            : tLocale(locale, "v2.ui.8dd683e7", "Dynamic Event Condition{v0}", { v0: suffix }),
          item.raw,
          "trigger",
          "country",
          "pf-cond",
        );
      });
      const mergedNames = new Set<string>();
      const mergedRem = new Set<string>();
      const mergedAdd = new Set<string>();
      selected.forEach((item) => {
        addSourceFile(item.srcFile);
        item.names.forEach((n) => mergedNames.add(n));
        item.removedIdeologies.forEach((id) => mergedRem.add(id));
        item.addedIdeologies.forEach((id) => mergedAdd.add(id));
      });
      if (mergedNames.size === 0 && selected.length > 0) mergedNames.add(baseKey);
      const effLines = [
        ...[...mergedNames].map((n) => `set_interest_group_name = ${n}`),
        ...[...mergedRem].map((id) => `remove_ideology = ${id}`),
        ...[...mergedAdd].map((id) => `add_ideology = ${id}`),
      ];
      if (effLines.length > 0) {
        const hasIdeo = mergedRem.size > 0 || mergedAdd.size > 0;
        pushSectionTo(
          pfGroupSections,
          `pf-eff-${baseKey}`,
          hasIdeo
            ? tLocale(locale, "v2.ui.449b37ee", "Naming & Ideology Effect")
            : tLocale(locale, "v2.ui.cc4d2c26", "Flavor Name Effect"),
          effLines.join("\n"),
          "effect",
          "interest_group",
          "pf-eff",
        );
      }
      const hasIdeo = mergedRem.size > 0 || mergedAdd.size > 0;
      commitGroup(
        `grp-pf-${baseKey}`,
        hasIdeo
          ? tLocale(locale, "v2.ui.ae7ac8e1", "Flavor Naming & Ideology")
          : tLocale(locale, "v2.ui.54a08349", "Flavor Naming"),
        pfGroupSections,
      );
    }
  }

  // 2. Trait assignment condition + effect (for ALL flavors, including standard and variant flavors)
  //    Group trait rules by identical trait set so e.g. Hindu + BIC share one effect block cleanly
  //    without leaving an orphan condition row.
  if (traitRules.length > 0) {
    const groupedByTraits = new Map<
      string,
      { traits: string[]; conds: Array<{ raw: string; scope: string }>; isElse: boolean }
    >();
    for (const tr of traitRules) {
      const tSig = tr.traits.join(",");
      let bucket = groupedByTraits.get(tSig);
      if (!bucket) {
        bucket = { traits: tr.traits, conds: [], isElse: tr.isElse };
        groupedByTraits.set(tSig, bucket);
      }
      if (tr.isElse) {
        bucket.isElse = true;
        usesDefaultTraitsFallback = true;
      } else {
        const unwrapped = unwrapSingleOwnerBlock(tr.condRaw);
        const cleanCond = normalizeFlattenedCondition(tr.condRaw);
        if (cleanCond && !bucket.conds.some((c) => c.raw === cleanCond)) {
          bucket.conds.push({ raw: cleanCond, scope: unwrapped ? "country" : "country" });
        }
      }
    }

    let bucketIdx = 0;
    for (const [, bucket] of groupedByTraits.entries()) {
      bucketIdx += 1;
      const grpSections = singleUnifiedTraitCond ? unifiedGroupSections : [];
      const groupSuffix = groupedByTraits.size > 1 ? ` ${bucketIdx}` : "";
      if (!bucket.isElse && !singleUnifiedTraitCond) {
        bucket.conds.forEach((cond, cIdx) => {
          const condSuffix =
            bucket.conds.length > 1
              ? tLocale(locale, "v2.ui.d9d4ccca", " (Branch {v0})", { v0: cIdx + 1 })
              : groupSuffix;
          pushSectionTo(
            grpSections,
            `trait-cond-${bucketIdx}-${cIdx}`,
            tLocale(locale, "v2.ui.9bc62f29", "Trait Assignment Condition{v0}", { v0: condSuffix }),
            cond.raw,
            "trigger",
            cond.scope,
            `trait-cond-${bucketIdx}`,
          );
        });
      }
      const traitEffectLines = sortIgTraitKeysByApproval(bucket.traits, byIgTrait).map(
        (tk) => `set_ig_trait = ig_trait:${tk}`,
      );
      if (traitEffectLines.length > 0) {
        pushSectionTo(
          grpSections,
          `trait-eff-${bucketIdx}`,
          bucket.isElse
            ? tLocale(locale, "v2.ui.24a46a52", "Default Traits (else branch){v0}", { v0: groupSuffix })
            : tLocale(locale, "v2.ui.f5668549", "Trait Assignment Effect{v0}", { v0: groupSuffix }),
          traitEffectLines.join("\n"),
          "effect",
          "interest_group",
          `trait-eff-${bucketIdx}`,
        );
      }
      if (singleUnifiedTraitCond) {
        commitGroup(
          "grp-unified",
          tLocale(locale, "v2.ui.1ff704ef", "Flavor Naming & Trait Assignment"),
          grpSections,
        );
      } else {
        commitGroup(
          `grp-trait-${bucketIdx}`,
          bucket.isElse
            ? tLocale(locale, "v2.ui.2f9598cc", "Default Traits{v0}", { v0: groupSuffix })
            : tLocale(locale, "v2.ui.7d7ddde6", "Trait Assignment{v0}", { v0: groupSuffix }),
          grpSections,
        );
      }
    }
  } else {
    // Fallback to ig_devout.condition_variants when no country applied_rules exist (e.g. Jewish / Animist / Shinto / Taiping)
    const cvGroupSections: ReligionFlavorScriptSection[] = [];
    const cv = (igDevout?.condition_variants || []).find(
      (v) => v.key === baseKey || v.key === religionKey,
    );
    if (cv) {
      addSourceFile((cv as Record<string, unknown>).source_file);
      const condRaw = String((cv as Record<string, unknown>).condition_raw || "").trim();
      pushSectionTo(
        cvGroupSections,
        `cv-${cv.key}`,
        tLocale(locale, "v2.ui.29c4fd64", "Trait Assignment Condition"),
        normalizeFlattenedCondition(condRaw),
        "trigger",
        "country",
        "cv-cond",
      );
    }
    if (targetTraitKeys.length > 0) {
      pushSectionTo(
        cvGroupSections,
        `cv-eff-${baseKey}`,
        tLocale(locale, "v2.ui.37d72e41", "Trait Assignment Effect"),
        targetTraitKeys.map((tk) => `set_ig_trait = ig_trait:${tk}`).join("\n"),
        "effect",
        "interest_group",
        "cv-eff",
      );
    }
    commitGroup(
      `grp-cv-${baseKey}`,
      tLocale(locale, "v2.ui.c4bbc9c8", "Trait Assignment"),
      cvGroupSections,
    );
  }

  // 3. Standalone ideology override rules (e.g. Hindu normal vs BIC Hindu Moralist override)
  //    Build sibling inner-condition index so `{ outer }\nelse` cleanly resolves to `outer + NOT = { inner }`.
  const siblingInnerByOuter = new Map<string, string[]>();
  for (const ir of ideologyOnlyRules) {
    const pieces = splitFlattenedConditionPieces(ir.condRaw);
    if (pieces.length >= 2 && pieces[1].toLowerCase() !== "else") {
      const outer = unwrapSingleOwnerBlock(pieces[0]) || stripOuterBraces(pieces[0]);
      const inner = unwrapSingleOwnerBlock(pieces[1]) || stripOuterBraces(pieces[1]);
      if (outer && inner) {
        const list = siblingInnerByOuter.get(outer) || [];
        if (!list.includes(inner)) list.push(inner);
        siblingInnerByOuter.set(outer, list);
      }
    }
  }

  ideologyOnlyRules.forEach((ir, i) => {
    const ideoGroupSections: ReligionFlavorScriptSection[] = [];
    const suffix = ideologyOnlyRules.length > 1 ? ` ${i + 1}` : "";
    const cleanCond = normalizeFlattenedCondition(ir.condRaw, siblingInnerByOuter);
    pushSectionTo(
      ideoGroupSections,
      `ideo-cond-${i}`,
      tLocale(locale, "v2.ui.d2e52b25", "Ideology Change Condition{v0}", { v0: suffix }),
      cleanCond,
      "trigger",
      "country",
      `ideo-cond-${i}`,
    );
    const effLines = [
      ...ir.removedIdeologies.map((id) => `remove_ideology = ${id}`),
      ...ir.addedIdeologies.map((id) => `add_ideology = ${id}`),
    ];
    if (effLines.length > 0) {
      pushSectionTo(
        ideoGroupSections,
        `ideo-eff-${i}`,
        tLocale(locale, "v2.ui.378bb341", "Ideology Change Effect{v0}", { v0: suffix }),
        effLines.join("\n"),
        "effect",
        "interest_group",
        `ideo-eff-${i}`,
      );
    }
    commitGroup(
      `grp-ideo-${i}`,
      tLocale(locale, "v2.ui.ddd60583", "Ideology Change{v0}", { v0: suffix }),
      ideoGroupSections,
    );
  });

  if (sourceFileSet.size === 0 && igDevout?.source_file) {
    addSourceFile(igDevout.source_file);
  }

  return {
    sourceFiles: [...sourceFileSet],
    triggerEventIds: [...triggerEventSet],
    usesDefaultTraitsFallback,
    sections,
    groups,
  };
}

/**
 * Convenience wrapper returning the resolved script sections for a Devout flavor.
 */
export function resolveReligionFlavorScripts(
  religionKey: string,
  flavor: ReligionDevoutFlavorRecord,
  igDevout: InterestGroupRecord | null | undefined,
  byCountry: ReadonlyMap<string, CountryRecord>,
  localeOrIsEn: Locale | boolean,
): ReligionFlavorScriptSection[] {
  return resolveReligionFlavorScriptTrace(religionKey, flavor, igDevout, byCountry, localeOrIsEn).sections;
}

/**
 * Extracts a top-level balanced `blockName = { ... }` block from raw Paradox script text.
 */
export function extractPdxNamedBlock(raw: string, blockName: string): string {
  const source = String(raw || "");
  if (!source) return "";
  const re = new RegExp(`(^|[\\r\\n\\t ])(${blockName})\\s*=\\s*\\{`, "m");
  const match = re.exec(source);
  if (!match) return "";
  const openIdx = source.indexOf("{", match.index + match[1].length);
  if (openIdx < 0) return "";
  let depth = 0;
  let inQuotes = false;
  for (let i = openIdx; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === "#" && !inQuotes) {
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (ch === '"' && source[i - 1] !== "\\") {
      inQuotes = !inQuotes;
      continue;
    }
    if (inQuotes) continue;
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return source.slice(openIdx, i + 1).trim();
      }
    }
  }
  return "";
}

export interface StartingObsessionScriptSection {
  key: string;
  title: string;
  raw: string;
  mode: "trigger" | "effect";
  scope: string;
}

/**
 * Strips host-local absolute Steam/workshop prefixes down to clean game-relative paths
 * like `common/journal_entries/british_empire.txt`.
 */
export function normalizeGameRelativePath(rawPath?: string | null): string {
  const clean = String(rawPath || "").replace(/\\/g, "/").trim();
  if (!clean) return "";
  const afterGame = /\/game\/((?:common|events|localization|gfx)\/.+)$/i.exec(clean);
  if (afterGame) return afterGame[1];
  const match = /(?:^|.*\/)((?:common|events|localization|gfx)\/.+)$/i.exec(clean);
  return match ? match[1] : clean;
}

/**
 * Extracts all balanced `cu:<cultureKey> = { ... }` blocks from a raw effect block
 * along with their 0-based line range inside `parentRaw` for accurate source line reporting.
 */
function extractCultureEffectBlocks(
  raw: string,
  cultureKey: string,
): { code: string; startOffset: number; endOffset: number } {
  const source = String(raw || "");
  if (!source || !cultureKey) return { code: "", startOffset: -1, endOffset: -1 };
  const escaped = cultureKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`cu:${escaped}\\s*=\\s*\\{`, "g");
  const blocks: string[] = [];
  let firstStart = -1;
  let lastEnd = -1;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    const openIdx = source.indexOf("{", match.index);
    if (openIdx < 0) continue;
    let depth = 0;
    let inQuotes = false;
    for (let i = openIdx; i < source.length; i += 1) {
      const ch = source[i];
      if (ch === "#" && !inQuotes) {
        while (i < source.length && source[i] !== "\n") i += 1;
        continue;
      }
      if (ch === '"' && source[i - 1] !== "\\") {
        inQuotes = !inQuotes;
        continue;
      }
      if (inQuotes) continue;
      if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          if (firstStart < 0) firstStart = match.index;
          lastEnd = i + 1;
          blocks.push(source.slice(match.index, i + 1).trim());
          re.lastIndex = i + 1;
          break;
        }
      }
    }
  }
  return { code: blocks.join("\n"), startOffset: firstStart, endOffset: lastEnd };
}

function lineNumberAtOffset(text: string, offset: number, baseLine: number): number {
  if (offset <= 0) return baseLine;
  let lines = 0;
  const limit = Math.min(offset, text.length);
  for (let i = 0; i < limit; i += 1) {
    if (text.charCodeAt(i) === 10) lines += 1;
  }
  return baseLine + lines;
}

export interface StartingObsessionSourceLocation {
  journalKey: string;
  journalName: string;
  countryTags: string[];
  journalFile: string;
  journalLineRange: string;
  effectLineRange: string;
  scriptFile: string;
  scriptKey: string;
}

export interface StartingObsessionTrace {
  locations: StartingObsessionSourceLocation[];
  sections: StartingObsessionScriptSection[];
}

/**
 * Resolves exact file paths, line ranges, journal links, and Paradox script sections
 * explaining how a VC 1836 starting obsession is granted at game start.
 */
export function resolveStartingObsessionTrace(
  cultureKey: string,
  obsession: CultureStartingObsessionRef,
  journalEntries: readonly JournalEntryRecord[],
  i18n: I18nRuntime,
): StartingObsessionTrace {
  const byJeKey = new Map<string, JournalEntryRecord>();
  for (const je of journalEntries) {
    const id = String(je.id || "");
    const key = String(je.key || "");
    const scriptKey = String((je as Record<string, unknown>).script_key || "");
    if (id) byJeKey.set(id, je);
    if (key) byJeKey.set(key, je);
    if (scriptKey) byJeKey.set(scriptKey, je);
  }

  const locations: StartingObsessionSourceLocation[] = [];
  const sections: StartingObsessionScriptSection[] = [];
  const seen = new Set<string>();
  const push = (
    key: string,
    title: string,
    raw: unknown,
    mode: "trigger" | "effect",
    scope = "country",
  ) => {
    const clean = String(raw || "").trim();
    if (!clean || clean === "{}" || clean === "{\n}" || seen.has(clean)) return;
    seen.add(clean);
    sections.push({ key, title, raw: clean, mode, scope });
  };

  for (const src of obsession.sources || []) {
    if (!src?.key) continue;
    const je = byJeKey.get(src.key);
    const jeName = entityText(i18n, src, "name", src.key);
    const raw = je ? String((je as Record<string, unknown>).raw || "") : "";
    const baseLine = Number((je as Record<string, unknown>)?.source_line || 0);
    const journalFile = normalizeGameRelativePath(
      String((je as Record<string, unknown>)?.source_file || src.journal_file || ""),
    );
    const scriptFile = normalizeGameRelativePath(src.script_file || "");
    const scriptKey = String(src.script_key || "").trim();

    let journalLineRange = "";
    if (baseLine > 0 && raw) {
      const endLine = lineNumberAtOffset(raw, raw.length - 1, baseLine);
      journalLineRange = `L${baseLine}–L${endLine}`;
    } else if (baseLine > 0) {
      journalLineRange = `L${baseLine}`;
    }

    const shownRaw = je
      ? String((je as Record<string, unknown>).is_shown_when_inactive_raw || "").trim() ||
        extractPdxNamedBlock(raw, "is_shown_in_lobby") ||
        extractPdxNamedBlock(raw, "is_shown_when_inactive")
      : "";
    const possibleRaw = je
      ? String((je as Record<string, unknown>).possible_raw || "").trim() ||
        extractPdxNamedBlock(raw, "possible")
      : "";
    const immediateRaw = je ? extractPdxNamedBlock(raw, "immediate") : "";

    // Compute exact line range of either the cu:<culture> block or the script_key call inside the journal
    let effectLineRange = "";
    if (baseLine > 0 && raw) {
      const directMatch = extractCultureEffectBlocks(raw, cultureKey);
      if (directMatch.startOffset >= 0) {
        const sLine = lineNumberAtOffset(raw, directMatch.startOffset, baseLine);
        const eLine = lineNumberAtOffset(raw, Math.max(directMatch.startOffset, directMatch.endOffset - 1), baseLine);
        effectLineRange = sLine === eLine ? `L${sLine}` : `L${sLine}–L${eLine}`;
      } else if (scriptKey) {
        const callIdx = raw.indexOf(scriptKey);
        if (callIdx >= 0) {
          const cLine = lineNumberAtOffset(raw, callIdx, baseLine);
          effectLineRange = `L${cLine}`;
        }
      }
    }

    locations.push({
      journalKey: src.key,
      journalName: jeName,
      countryTags: src.country_tags || [],
      journalFile,
      journalLineRange,
      effectLineRange,
      scriptFile,
      scriptKey,
    });

    if (shownRaw) {
      push(
        `so-shown-${src.key}`,
        tLocale(i18n.locale, "v2.ui.d1907439", "Journal \"{v0}\" Visibility", { v0: jeName }),
        shownRaw,
        "trigger",
      );
    }
    if (possibleRaw) {
      push(
        `so-possible-${src.key}`,
        tLocale(i18n.locale, "v2.ui.60cb4478", "Journal \"{v0}\" Activation", { v0: jeName }),
        possibleRaw,
        "trigger",
      );
    }

    const directCultureBlocks = extractCultureEffectBlocks(immediateRaw, cultureKey);
    if (directCultureBlocks.code) {
      push(
        `so-direct-${src.key}-${cultureKey}`,
        tLocale(i18n.locale, "v2.ui.aec305d3", "Starting Obsession Effect"),
        directCultureBlocks.code,
        "effect",
      );
    } else if (scriptKey) {
      const chainComment = scriptFile
        ? `# ${journalFile}${effectLineRange ? `:${effectLineRange}` : ""} -> ${scriptFile} (${scriptKey})`
        : `# ${src.key} (immediate) -> ${scriptKey}`;
      const expandedRaw = `${chainComment}\ncu:${cultureKey} = {\n\tadd_cultural_obsession = ${obsession.key}\n}`;
      push(
        `so-expanded-${scriptKey}-${cultureKey}-${obsession.key}`,
        tLocale(i18n.locale, "v2.ui.aec305d3", "Starting Obsession Effect"),
        expandedRaw,
        "effect",
      );
    } else if (immediateRaw) {
      push(
        `so-immediate-${src.key}`,
        tLocale(i18n.locale, "v2.ui.aec305d3", "Starting Obsession Effect"),
        immediateRaw,
        "effect",
      );
    }
  }

  return { locations, sections };
}

export interface GroupedStartingObsessionEntry {
  groupKey: string;
  obsessions: CultureStartingObsessionRef[];
  firstCountryTag: string;
  trace: StartingObsessionTrace;
}

/**
 * Groups 1836 additional starting obsessions that share the exact same journal / scripted-effect
 * sources (e.g. VC Han gaining both porcelain & tea from `grand_council`) so the source path and
 * Paradox script interpreter are never duplicated.
 */
export function resolveGroupedStartingObsessionTraces(
  cultureKey: string,
  obsessions: readonly CultureStartingObsessionRef[],
  journalEntries: readonly JournalEntryRecord[],
  i18n: I18nRuntime,
): GroupedStartingObsessionEntry[] {
  const groups: GroupedStartingObsessionEntry[] = [];
  const bySignature = new Map<string, GroupedStartingObsessionEntry>();

  for (const obs of obsessions) {
    if (!obs?.key) continue;
    const sources = obs.sources || [];
    const sig =
      sources.length > 0
        ? sources
            .map((s) => `${s.key || ""}|${s.script_key || ""}`)
            .sort()
            .join(";")
        : `good:${obs.key}`;

    const existing = bySignature.get(sig);
    if (existing) {
      if (!existing.obsessions.some((item) => item.key === obs.key)) {
        existing.obsessions.push(obs);
      }
      continue;
    }

    const trace = resolveStartingObsessionTrace(cultureKey, obs, journalEntries, i18n);
    const entry: GroupedStartingObsessionEntry = {
      groupKey: sig,
      obsessions: [obs],
      firstCountryTag: sources[0]?.country_tags?.[0] || "",
      trace,
    };
    bySignature.set(sig, entry);
    groups.push(entry);
  }

  // If a grouped entry uses a macro expansion (script_key without inline cu:<culture> block)
  // and covers multiple goods, combine all `add_cultural_obsession = ...` lines into one block.
  for (const group of groups) {
    if (group.obsessions.length <= 1) continue;
    for (const sec of group.trace.sections) {
      if (sec.key.startsWith("so-expanded-")) {
        const lines = sec.raw.split("\n");
        const commentLine = lines[0]?.startsWith("#") ? `${lines[0]}\n` : "";
        const effectLines = group.obsessions
          .map((o) => `\tadd_cultural_obsession = ${o.key}`)
          .join("\n");
        sec.raw = `${commentLine}cu:${cultureKey} = {\n${effectLines}\n}`;
      }
    }
  }

  return groups;
}

export function resolveStartingObsessionScripts(
  cultureKey: string,
  obsession: CultureStartingObsessionRef,
  journalEntries: readonly JournalEntryRecord[],
  i18n: I18nRuntime,
): StartingObsessionScriptSection[] {
  return resolveStartingObsessionTrace(cultureKey, obsession, journalEntries, i18n).sections;
}
