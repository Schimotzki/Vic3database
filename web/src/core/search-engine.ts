import type { EntityColorGroup } from "@/components/EntityPill";
import { getCountryDisplayName } from "./domain/country-engine";
import { formatReadableContentText } from "./domain/society-engine";
import type { I18nRuntime } from "./i18n";
import { isChineseLocale } from "./locales-config";
import { pinyinSearchTokens } from "./pinyin";
import type { LoadedDataset, Locale, SearchIndex, SearchIndexEntry, SiteManifest } from "./types";
import { normalizeChineseScript } from "./zh-search-normalize";

export const KIND_FALLBACK_ICON: Readonly<Record<string, string>> = {
  stateRegion: "/assets/concept-icons/state.png",
  region: "/assets/concept-icons/state.png",
  strategicRegion: "/assets/concept-icons/active_interest.png",
  geographicRegion: "/assets/concept-icons/active_interest.png",
  culture: "/assets/concept-icons/culture_icon.png",
  cultureTrait: "/assets/concept-icons/culture_icon.png",
  religion: "/assets/interest-groups/devout.webp",
  character: "/assets/concept-icons/character.png",
  namePool: "/assets/concept-icons/character.png",
  lawAmendment: "/assets/concept-icons/diplomatic_treaties.png",
  decision: "/assets/concept-icons/diplomatic_treaties.png",
  event: "/assets/home/event_default.png",
  journal: "/assets/home/event_default.png",
};

export const KIND_META: Readonly<
  Record<
    string,
    { color: EntityColorGroup; routePrefix: string; labelKey: string; fallback: string }
  >
> = {
  country: { color: 1, routePrefix: "/country", labelKey: "entity.country", fallback: "Country" },
  stateRegion: { color: 2, routePrefix: "/state-region", labelKey: "entity.stateRegion", fallback: "State Region" },
  region: { color: 2, routePrefix: "/state-region", labelKey: "entity.stateRegion", fallback: "State Region" },
  strategicRegion: { color: 2, routePrefix: "/strategic-region", labelKey: "entity.strategicRegion", fallback: "Strategic Region" },
  geographicRegion: { color: 2, routePrefix: "/region", labelKey: "entity.geographicRegion", fallback: "Geographic Region" },
  building: { color: 3, routePrefix: "/building", labelKey: "entity.building", fallback: "Building" },
  good: { color: 3, routePrefix: "/goods", labelKey: "entity.good", fallback: "Good" },
  goods: { color: 3, routePrefix: "/goods", labelKey: "entity.good", fallback: "Good" },
  prestigeGood: { color: 3, routePrefix: "/goods/prestige", labelKey: "entity.prestigeGood", fallback: "Prestige Good" },
  productionMethodGroup: { color: 3, routePrefix: "/building", labelKey: "v2.productionMethods", fallback: "Production Methods" },
  productionMethod: { color: 3, routePrefix: "/building", labelKey: "v2.productionMethods", fallback: "Production Method" },
  company: { color: 3, routePrefix: "/company", labelKey: "entity.company", fallback: "Company" },
  law: { color: 4, routePrefix: "/law", labelKey: "entity.law", fallback: "Law" },
  lawAmendment: { color: 4, routePrefix: "/law/amendments", labelKey: "board.law.tab.amendments", fallback: "Amendment" },
  interestGroup: { color: 5, routePrefix: "/interest-group", labelKey: "nav.interestGroup", fallback: "Interest Group" },
  interestGroupFlavor: { color: 5, routePrefix: "/interest-group", labelKey: "v2.entity.igFlavor", fallback: "IG Flavor" },
  interestGroupTrait: { color: 5, routePrefix: "/interest-group", labelKey: "v2.entity.igTrait", fallback: "IG Trait" },
  party: { color: 5, routePrefix: "/party", labelKey: "entity.party", fallback: "Party" },
  technology: { color: 7, routePrefix: "/technology", labelKey: "entity.technology", fallback: "Technology" },
  combatUnit: { color: 8, routePrefix: "/military/army/units", labelKey: "nav.militaryArmy", fallback: "Combat Unit" },
  mobilizationOption: { color: 8, routePrefix: "/military/army/mobilization", labelKey: "board.military.topic.mobilization", fallback: "Mobilization" },
  shipType: { color: 8, routePrefix: "/military/navy/ships", labelKey: "nav.militaryNavy", fallback: "Ship Type" },
  shipModification: { color: 8, routePrefix: "/military/navy/modifications", labelKey: "board.military.topic.modifications", fallback: "Ship Mod" },
  ideology: { color: 9, routePrefix: "/ideology", labelKey: "entity.ideology", fallback: "Ideology" },
  character: { color: 9, routePrefix: "/character", labelKey: "entity.character", fallback: "Character" },
  characterTrait: { color: 9, routePrefix: "/character/traits", labelKey: "entity.characterTrait", fallback: "Character Trait" },
  culture: { color: 10, routePrefix: "/culture", labelKey: "entity.culture", fallback: "Culture" },
  cultureTrait: { color: 10, routePrefix: "/culture", labelKey: "entity.culture", fallback: "Culture Trait" },
  namePool: { color: 10, routePrefix: "/character/name-pools", labelKey: "board.character.tab.namePools", fallback: "Name Pool" },
  religion: { color: 10, routePrefix: "/religion", labelKey: "entity.religion", fallback: "Religion" },
  journal: { color: 11, routePrefix: "/journal", labelKey: "entity.journal", fallback: "Journal" },
  event: { color: 11, routePrefix: "/event", labelKey: "entity.event", fallback: "Event" },
  decision: { color: 11, routePrefix: "/decision", labelKey: "entity.decision", fallback: "Decision" },
  achievement: { color: 11, routePrefix: "/achievement", labelKey: "entity.achievement", fallback: "Achievement" },
};

export interface SearchScoredResult {
  entry: SearchIndexEntry;
  score: number;
  matchedAlias?: string;
}

export interface SearchAuxiliaryMaps {
  dynamicCountryNames: Map<string, string>;
  countryVariantSearchText: Map<string, string>;
  traitOwnerByKey: Map<string, string>;
  cleanedSocietyNames: Map<string, { localized: string; en: string }>;
}

export function resolveEntryRoute(
  entry: SearchIndexEntry,
  traitOwnerByKey?: ReadonlyMap<string, string>,
): { routePath: string; query?: URLSearchParams } {
  const meta = KIND_META[entry.kind];
  if (!meta) return { routePath: "/" };
  if (entry.kind === "lawAmendment") {
    return { routePath: `/law/amendments/${encodeURIComponent(entry.key)}` };
  }
  if (entry.kind === "shipModification") {
    const query = new URLSearchParams();
    query.set("focus", entry.key);
    return { routePath: "/military/navy/modifications", query };
  }
  if (entry.kind === "interestGroupFlavor") {
    const igKey =
      entry.interestGroupKey ||
      (entry.navigationKey && entry.navigationKey.includes(":")
        ? entry.navigationKey.split(":", 1)[0]
        : "");
    if (igKey) {
      return { routePath: `/interest-group/${encodeURIComponent(igKey)}/flavor/${encodeURIComponent(entry.key)}` };
    }
    return { routePath: "/interest-group" };
  }
  if (entry.kind === "interestGroupTrait") {
    const ownerIg =
      entry.interestGroupKey ||
      (entry.navigationKey && entry.navigationKey.includes(":")
        ? entry.navigationKey.split(":", 1)[0]
        : "") ||
      traitOwnerByKey?.get(entry.key);
    if (ownerIg) {
      return { routePath: `/interest-group/${encodeURIComponent(ownerIg)}` };
    }
    return { routePath: "/interest-group" };
  }
  if (entry.kind === "productionMethod" || entry.kind === "productionMethodGroup" || entry.kind === "cultureTrait" || entry.kind === "geographicRegion") {
    return { routePath: meta.routePrefix };
  }
  return { routePath: `${meta.routePrefix}/${encodeURIComponent(entry.key)}` };
}

export function buildSearchAuxiliaryMaps(
  dataset: LoadedDataset | null,
  searchIndex: SearchIndex | null,
  i18n: I18nRuntime,
  locale: Locale,
): SearchAuxiliaryMaps {
  const dynamicCountryNames = new Map<string, string>();
  const countryVariantSearchText = new Map<string, string>();
  const countries = dataset?.countries;
  if (countries && countries.length > 0) {
    const byTag = new Map(countries.map((c) => [c.tag, c]));
    const byStateRegion = new Map((dataset?.stateRegions || []).map((s) => [s.key, s]));
    const byGeographicRegion = new Map((dataset?.geographicRegions || []).map((g) => [g.key, g]));
    const byLaw = new Map((dataset?.laws || []).map((l) => [l.key, l]));
    for (const c of countries) {
      const res = getCountryDisplayName(c, {
        i18n,
        byTag,
        byStateRegion,
        byGeographicRegion,
        byLaw,
      });
      if (res.displayName) dynamicCountryNames.set(c.tag, res.displayName);
      const variantTokens: string[] = [];
      for (const v of c.dynamicNameVariants || []) {
        const nk = v.loc?.name;
        const localized = nk ? i18n.dataMessages[nk] : "";
        if (localized) variantTokens.push(localized);
        if (v.name_key) variantTokens.push(v.name_key);
      }
      if (variantTokens.length > 0) {
        countryVariantSearchText.set(c.tag, variantTokens.join(" ").toLowerCase());
      }
    }
  }

  const traitOwnerByKey = new Map<string, string>();
  for (const ig of dataset?.interestGroups || []) {
    const rawTraits = ig.traits;
    const traitList = Array.isArray(rawTraits)
      ? rawTraits
      : rawTraits && typeof rawTraits === "object"
        ? Object.values(rawTraits as Record<string, string>)
        : [];
    for (const tk of traitList) {
      if (typeof tk === "string" && tk && !traitOwnerByKey.has(tk)) {
        traitOwnerByKey.set(tk, ig.key);
      }
    }
  }

  const cleanedSocietyNames = new Map<string, { localized: string; en: string }>();
  if (searchIndex) {
    const macroRe = /\[[^\]]+\]|\$[^$]+\$|#[a-zA-Z_]/;
    for (const entry of searchIndex.entries) {
      if (entry.kind !== "journal" && entry.kind !== "event" && entry.kind !== "decision") continue;
      const rawLoc = entry.names?.[locale] || (locale === "zh-Hant" ? entry.names?.["zh-Hans"] : "") || "";
      const rawEn = entry.names?.en || "";
      if (!macroRe.test(rawLoc) && !macroRe.test(rawEn)) continue;
      cleanedSocietyNames.set(`${entry.kind}:${entry.id}`, {
        localized: rawLoc ? formatReadableContentText(rawLoc, locale, i18n.dataMessages) || rawLoc : "",
        en: rawEn ? formatReadableContentText(rawEn, "en", i18n.dataMessages) || rawEn : "",
      });
    }
  }

  return {
    dynamicCountryNames,
    countryVariantSearchText,
    traitOwnerByKey,
    cleanedSocietyNames,
  };
}

export function executeGlobalSearch(params: {
  searchIndex: SearchIndex | null;
  query: string;
  locale: Locale;
  manifest: SiteManifest;
  pinyinReady: boolean;
  aux: SearchAuxiliaryMaps;
  kindFilter?: string;
}): {
  allMatches: SearchScoredResult[];
  filteredMatches: SearchScoredResult[];
  kindCounts: Array<{ kind: string; count: number }>;
} {
  const { searchIndex, query, locale, manifest, pinyinReady, aux, kindFilter = "all" } = params;
  const trimmed = query.trim().toLowerCase();
  if (!searchIndex || !trimmed) {
    return { allMatches: [], filteredMatches: [], kindCounts: [] };
  }

  const isZh = isChineseLocale(locale);
  const allowedKinds = manifest.search.kinds;
  const normalizedQuery = isZh ? normalizeChineseScript(trimmed) : trimmed;
  const isAsciiQuery = /^[a-z0-9\s_-]+$/i.test(trimmed);
  const kindBonus: Record<string, number> = {
    country: 36,
    law: 28,
    building: 24,
    good: 24,
    goods: 24,
    prestigeGood: 22,
    technology: 22,
    company: 22,
    interestGroup: 20,
    ideology: 18,
    party: 18,
    stateRegion: 16,
    region: 16,
    culture: 14,
    religion: 14,
    character: 12,
    journal: 10,
    achievement: 10,
    decision: 8,
    event: 2,
  };

  const scored: SearchScoredResult[] = [];
  const countByKind = new Map<string, number>();

  for (const entry of searchIndex.entries) {
    if (allowedKinds !== "*" && !allowedKinds.includes(entry.kind)) continue;
    const cleaned = aux.cleanedSocietyNames.get(`${entry.kind}:${entry.id}`);
    const primaryRaw =
      cleaned?.localized ||
      entry.names?.[locale] ||
      (locale === "zh-Hant" ? entry.names?.["zh-Hans"] : "") ||
      entry.names?.en ||
      "";
    const primaryLower = primaryRaw.toLowerCase();
    const primaryNorm = isZh ? normalizeChineseScript(primaryLower) : primaryLower;
    const enLower = (cleaned?.en || entry.names?.en || "").toLowerCase();
    const key = (entry.key || "").toLowerCase();
    const dynRaw = entry.kind === "country" ? aux.dynamicCountryNames.get(entry.key) || "" : "";
    const dynLower = dynRaw.toLowerCase();
    const dynNorm = isZh ? normalizeChineseScript(dynLower) : dynLower;
    const variants =
      entry.kind === "country" ? aux.countryVariantSearchText.get(entry.key) || "" : "";
    const aliasList = [
      ...(entry.aliases?.[locale] || []),
      ...(locale === "zh-Hant" ? entry.aliases?.["zh-Hans"] || [] : []),
      ...(entry.aliases?.en || []),
    ];

    let score = 0;
    let matchedAlias = "";
    if (key === trimmed) score = 1000;
    else if (primaryNorm === normalizedQuery || enLower === trimmed) score = 920;
    else if (dynNorm && dynNorm === normalizedQuery) score = 910;
    else if (key.startsWith(trimmed)) score = 740;
    else if (primaryNorm.startsWith(normalizedQuery) || enLower.startsWith(trimmed)) score = 680;
    else if (dynNorm && dynNorm.startsWith(normalizedQuery)) score = 660;
    else if (
      primaryNorm.includes(normalizedQuery) ||
      enLower.includes(trimmed) ||
      key.includes(trimmed) ||
      (dynNorm && dynNorm.includes(normalizedQuery))
    ) {
      score = 320;
    } else if (aliasList.length > 0) {
      const matchFn = (a: string) => (isZh ? normalizeChineseScript(a.toLowerCase()) : a.toLowerCase());
      const exactAlias = aliasList.find((a) => matchFn(a) === normalizedQuery);
      const prefixAlias = !exactAlias
        ? aliasList.find((a) => matchFn(a).startsWith(normalizedQuery))
        : undefined;
      const partialAlias = !exactAlias && !prefixAlias
        ? aliasList.find((a) => matchFn(a).includes(normalizedQuery))
        : undefined;
      if (exactAlias) {
        score = 840;
        matchedAlias = exactAlias;
      } else if (prefixAlias) {
        score = 540;
        matchedAlias = prefixAlias;
      } else if (partialAlias) {
        score = 290;
        matchedAlias = partialAlias;
      }
    } else if (
      variants &&
      (variants.includes(trimmed) || (isZh && normalizeChineseScript(variants).includes(normalizedQuery)))
    ) {
      score = 260;
    } else if (isZh && pinyinReady && isAsciiQuery && primaryNorm) {
      const py = pinyinSearchTokens(primaryNorm);
      if (py && py.includes(trimmed)) {
        score = 240;
      }
    }

    if (score > 0) {
      scored.push({ entry, score: score + (kindBonus[entry.kind] || 0), matchedAlias });
      countByKind.set(entry.kind, (countByKind.get(entry.kind) || 0) + 1);
    }
  }

  scored.sort((a, b) => b.score - a.score || a.entry.key.localeCompare(b.entry.key));
  const kindCounts = Array.from(countByKind.entries())
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind));

  const filteredMatches =
    !kindFilter || kindFilter === "all"
      ? scored
      : scored.filter((item) => item.entry.kind === kindFilter);

  return { allMatches: scored, filteredMatches, kindCounts };
}

export function resolveSearchEntryPresentation(
  item: SearchScoredResult,
  aux: SearchAuxiliaryMaps,
  locale: Locale,
) {
  const { entry, matchedAlias } = item;
  const meta = KIND_META[entry.kind] || {
    color: 11 as EntityColorGroup,
    routePrefix: "/",
    labelKey: "",
    fallback: entry.kind,
  };
  const cleaned = aux.cleanedSocietyNames.get(`${entry.kind}:${entry.id}`);
  const dynLabel = entry.kind === "country" ? aux.dynamicCountryNames.get(entry.key) || "" : "";
  const baseLabel =
    cleaned?.localized ||
    entry.names?.[locale] ||
    (locale === "zh-Hant" ? entry.names?.["zh-Hans"] : "") ||
    cleaned?.en ||
    entry.names?.en ||
    entry.key;
  const label = dynLabel || baseLabel;
  const enName = cleaned?.en || entry.names?.en || entry.key;
  const otherName = locale === "en" ? entry.key : enName;
  const secondary = matchedAlias
    ? `${matchedAlias} · ${entry.key}`
    : dynLabel && dynLabel !== baseLabel
      ? `${baseLabel} · ${entry.key}`
      : otherName && otherName !== label && otherName !== entry.key
        ? `${otherName} · ${entry.key}`
        : entry.key;
  const iconSrc = entry.icon || KIND_FALLBACK_ICON[entry.kind];
  const tagPrefix = entry.kind === "country" ? entry.key : undefined;
  return { meta, label, secondary, iconSrc, tagPrefix };
}
