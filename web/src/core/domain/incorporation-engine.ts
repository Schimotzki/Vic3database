import { tLocale } from "../i18n";
import type { CountryRecord, CultureRecord, Locale, StateRegionRecord } from "../types";

export type IncorporationYears = 2 | 5 | 10 | 15 | 25;

export type IncorporationReason =
  | "incorporated"
  | "homeland"
  | "heritage_and_language"
  | "heritage_or_language"
  | "group_or_tradition"
  | "none";

export interface IncorporationEvaluation {
  years: IncorporationYears;
  ownedAtStart: boolean;
  incorporatedAtStart: boolean;
  reason: IncorporationReason;
  matchedCultureKey: string | null;
  /** Sort rank: 0 = incorporated at start, owned non-homeland = years - 0.5, otherwise years */
  sortRank: number;
}

export const INCORPORATION_TIERS: readonly IncorporationYears[] = Object.freeze([2, 5, 10, 15, 25]);

/**
 * Verified 1.x incorporation color ramp + distinct emerald for starting incorporated states.
 */
export const INCORPORATION_COLOR_INCORPORATED = "#2d8c68";
export const INCORPORATION_COLOR_BY_YEARS: Record<IncorporationYears, string> = Object.freeze({
  2: "#7f2704",
  5: "#b84a05",
  10: "#e27a16",
  15: "#f5bd68",
  25: "#6f7679",
});

function extractTraditionKeys(culture: CultureRecord | null | undefined): string[] {
  if (!culture || !Array.isArray(culture.traditions)) return [];
  return culture.traditions
    .map((item) => (typeof item === "string" ? item : item?.key || ""))
    .filter(Boolean);
}

/**
 * Exact Victoria 3 incorporation duration rule (aligned with 1.x `countryIncorporationYearsForCulture`):
 * - 2y: Homeland of any primary culture
 * - 5y: Shares BOTH heritage AND language with a primary culture
 * - 10y: Shares EITHER heritage OR language with a primary culture
 * - 15y: Shares heritage_group, language_group, OR any tradition with a primary culture
 * - 25y: None of the above
 */
export function evaluateCulturePairIncorporation(
  primaryCultures: CultureRecord[],
  homelandCulture: CultureRecord | null | undefined,
): { years: IncorporationYears; reason: Exclude<IncorporationReason, "incorporated"> } {
  if (!homelandCulture || primaryCultures.length === 0) {
    return { years: 25, reason: "none" };
  }
  const hKey = homelandCulture.key || "";
  for (const primary of primaryCultures) {
    if (hKey && hKey === primary.key) {
      return { years: 2, reason: "homeland" };
    }
  }
  const hHeritage = homelandCulture.heritage?.key || "";
  const hLanguage = homelandCulture.language?.key || "";
  for (const primary of primaryCultures) {
    const sameHeritage = Boolean(hHeritage && hHeritage === primary.heritage?.key);
    const sameLanguage = Boolean(hLanguage && hLanguage === primary.language?.key);
    if (sameHeritage && sameLanguage) {
      return { years: 5, reason: "heritage_and_language" };
    }
  }
  for (const primary of primaryCultures) {
    const sameHeritage = Boolean(hHeritage && hHeritage === primary.heritage?.key);
    const sameLanguage = Boolean(hLanguage && hLanguage === primary.language?.key);
    if (sameHeritage || sameLanguage) {
      return { years: 10, reason: "heritage_or_language" };
    }
  }
  const hHeritageGroup = homelandCulture.heritage?.group_key || "";
  const hLanguageGroup = homelandCulture.language?.group_key || "";
  const hTraditions = new Set(extractTraditionKeys(homelandCulture));
  for (const primary of primaryCultures) {
    const sameHeritageGroup = Boolean(
      hHeritageGroup && hHeritageGroup === primary.heritage?.group_key,
    );
    const sameLanguageGroup = Boolean(
      hLanguageGroup && hLanguageGroup === primary.language?.group_key,
    );
    const sameTradition =
      hTraditions.size > 0 &&
      extractTraditionKeys(primary).some((tr) => hTraditions.has(tr));
    if (sameHeritageGroup || sameLanguageGroup || sameTradition) {
      return { years: 15, reason: "group_or_tradition" };
    }
  }
  return { years: 25, reason: "none" };
}

/**
 * Evaluates incorporation status & duration for a state region given either a target CountryRecord
 * and/or an explicit set of primary culture keys.
 */
export function evaluateStateIncorporation(options: {
  state: StateRegionRecord;
  country?: CountryRecord | null;
  primaryCultureKeys: string[];
  culturesByKey: Map<string, CultureRecord>;
}): IncorporationEvaluation {
  const { state, country, primaryCultureKeys, culturesByKey } = options;
  const primaryCultures = primaryCultureKeys
    .map((key) => culturesByKey.get(key) || ({ key } as CultureRecord))
    .filter((c) => Boolean(c.key));

  const homelandCultures = (state.homeland_cultures || [])
    .map((ref) => {
      const key = typeof ref === "string" ? ref : ref.key;
      return culturesByKey.get(key) || ({ key } as CultureRecord);
    })
    .filter((c) => Boolean(c.key));

  let bestYears: IncorporationYears = 25;
  let bestReason: Exclude<IncorporationReason, "incorporated"> = "none";
  let matchedCultureKey: string | null = null;

  for (const homeland of homelandCultures) {
    const res = evaluateCulturePairIncorporation(primaryCultures, homeland);
    if (matchedCultureKey === null || res.years < bestYears) {
      bestYears = res.years;
      bestReason = res.reason;
      matchedCultureKey = homeland.key;
      if (bestYears === 2) break;
    }
  }

  let ownedAtStart = false;
  let incorporatedAtStart = false;

  if (country?.tag) {
    const tag = country.tag;
    ownedAtStart =
      Boolean(country.startingStates?.includes(state.key)) ||
      Boolean((state.starting_owners || []).some((o) => o.tag === tag));

    if (Array.isArray(country.incorporatedStates)) {
      incorporatedAtStart = country.incorporatedStates.includes(state.key);
    } else if (ownedAtStart) {
      const capKey = typeof country.capital === "string" ? country.capital : country.capital?.key || "";
      const isCapital = Boolean(capKey && capKey === state.key);
      // In Victoria 3, starting homeland states & capital start incorporated; non-homeland holdings may start unincorporated
      incorporatedAtStart = isCapital || bestYears === 2;
    }
  }

  const reason: IncorporationReason = incorporatedAtStart ? "incorporated" : bestReason;
  const sortRank = incorporatedAtStart ? 0 : ownedAtStart ? bestYears - 0.5 : bestYears;

  return {
    years: bestYears,
    ownedAtStart,
    incorporatedAtStart,
    reason,
    matchedCultureKey,
    sortRank,
  };
}

export function formatIncorporationShortLabel(
  evalResult: IncorporationEvaluation,
  locale: Locale,
): string {
  if (evalResult.incorporatedAtStart) {
    return tLocale(locale, "v2.ui.1085b6f7", "Incorporated");
  }
  const suffix =
    evalResult.reason === "homeland"
      ? tLocale(locale, "v2.ui.1644f96f", "Homeland")
      : evalResult.reason === "heritage_and_language"
        ? tLocale(locale, "v2.ui.7bf7ab08", "Heritage+Lang")
        : evalResult.reason === "heritage_or_language"
          ? tLocale(locale, "v2.ui.5d1462f4", "Heritage/Lang")
          : evalResult.reason === "group_or_tradition"
            ? tLocale(locale, "v2.ui.d16b06a8", "Group/Tradition")
            : tLocale(locale, "v2.ui.72323722", "No Shared Trait");

  const base = tLocale(locale, "v2.ui.d80406e0", "{v0}y · {v1}", { v0: evalResult.years, v1: suffix });
  if (evalResult.ownedAtStart) {
    return tLocale(locale, "v2.ui.cc89d78e", "Owned · {v0}", { v0: base });
  }
  return base;
}

export function collectCountryCandidateCultures(country: CountryRecord | null | undefined): string[] {
  if (!country) return [];
  const set = new Set<string>();
  for (const k of country.primaryCultures || country.primary_cultures || []) {
    const key = typeof k === "string" ? k : k?.key || "";
    if (key) set.add(key);
  }
  for (const p of country.primaryCultureExpansionPaths || []) {
    if (p?.culture) set.add(p.culture);
  }
  for (const p of country.primaryCultureConditionalPaths || []) {
    if (p?.culture) set.add(p.culture);
  }
  return [...set];
}
