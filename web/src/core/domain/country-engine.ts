import { entityText, fileBaseName, formatNumber, localizedCompare, preferWebpAssetUrl, type I18nRuntime } from "../i18n";
import { normalizeModChange } from "../site-manifest";
import type {
  CharacterPortraitEntry,
  CharacterRecord,
  CountryDynamicNameVariant,
  CountryFlagEntry,
  CountryFlagVariant,
  CountryInterestGroupEntry,
  CountryRecord,
  CultureRecord,
  CultureTraitRef,
  GeographicRegionRecord,
  InterestGroupConditionVariant,
  InterestGroupRecord,
  InterestGroupTraitRecord,
  LawRecord,
  ModifierEntry,
  SiteId,
  StateRegionRecord,
  StrategicRegionRecord,
} from "../types";
import {
  isSeaStateRegion,
  summarizeStateResources,
} from "./region-resource-engine";

export type CountryFlagFilterKey =
  | "existsAtStart"
  | "isReleasable"
  | "isMinorFormable"
  | "isMajorFormable"
  | "isDualHeritage"
  | "isSpecial"
  | "isCivilWar";

export type CountrySortKey = "rank" | "tag" | "name" | "tier" | "states" | "population";
export type CountrySortDir = "asc" | "desc";

export interface CountryFilterState {
  search: string;
  flags: ReadonlySet<CountryFlagFilterKey>;
  types: ReadonlySet<string>;
  tiers: ReadonlySet<string>;
  strategicRegions: ReadonlySet<string>;
  heritageGroups: ReadonlySet<string>;
  heritages: ReadonlySet<string>;
  languageGroups: ReadonlySet<string>;
  languages: ReadonlySet<string>;
  tradition: string;
  modChangeKinds: ReadonlySet<string>;
  omitDecentralized: boolean;
  sortBy: CountrySortKey;
  sortDir: CountrySortDir;
}

export interface CountryEngineContext {
  i18n: I18nRuntime;
  siteId: SiteId;
  byTag: ReadonlyMap<string, CountryRecord>;
  byStateRegion: ReadonlyMap<string, StateRegionRecord>;
  byStrategicRegion: ReadonlyMap<string, StrategicRegionRecord>;
  byGeographicRegion?: ReadonlyMap<string, GeographicRegionRecord>;
  byCulture: ReadonlyMap<string, CultureRecord>;
  byLaw?: ReadonlyMap<string, LawRecord>;
}

export const COUNTRY_TYPE_ORDER: readonly string[] = Object.freeze([
  "recognized",
  "unrecognized",
  "colonial",
  "company",
  "decentralized",
]);

export const COUNTRY_TIER_ORDER: readonly string[] = Object.freeze([
  "hegemony",
  "empire",
  "kingdom",
  "grand_principality",
  "principality",
  "city_state",
]);

export const COUNTRY_TIER_PRESTIGE_FALLBACK: Readonly<Record<string, number>> = Object.freeze({
  hegemony: 100,
  empire: 50,
  kingdom: 25,
  grand_principality: 15,
  principality: 10,
  city_state: 5,
});

export const COUNTRY_INTEREST_GROUP_ORDER: readonly string[] = Object.freeze([
  "ig_armed_forces",
  "ig_devout",
  "ig_industrialists",
  "ig_intelligentsia",
  "ig_landowners",
  "ig_petty_bourgeoisie",
  "ig_rural_folk",
  "ig_trade_unions",
]);

export const COUNTRY_FLAG_FILTERS: readonly CountryFlagFilterKey[] = Object.freeze([
  "existsAtStart",
  "isReleasable",
  "isMinorFormable",
  "isMajorFormable",
  "isDualHeritage",
  "isSpecial",
  "isCivilWar",
]);

/**
 * Known historical scripted civil-war / revolutionary uprising tags (exported under specialCountryMechanics
 * in 1.15.3 as 美国内战 / 巴黎公社 / 太平天国, plus explicit civil_war metadata).
 */
export const KNOWN_CIVIL_WAR_TAGS: ReadonlySet<string> = new Set([
  "CSA",
  "FSA",
  "PRC",
  "TPG",
]);

/**
 * Genuine Victoria 3 "Implausible & Fantasy Nations" verified directly against game source rules:
 * - common/country_formation/00_formable_countries.txt (`NOT = { has_game_rule = plausible_formable_nations }`):
 *   BYZ (Byzantium), HRE (Central Europe), CLI (Carolina)
 * - common/country_creation/00_releasable_countries.txt (`NOT = { has_game_rule = plausible_releasable_nations }`):
 *   SCN (Scania), JAN (Jan Mayen), UOM (Michigan), CNW (Cornwall), NCR (North Carolina),
 *   SCR (South Carolina), CLI (Carolina), GRG (Georgia), FLR (Florida)
 * - events/spooky_halloween_events.txt (`rule_fantastical_content` / `cu:promethean`):
 *   EDE (Eden)
 */
export const FANTASY_FORMABLE_TAGS: ReadonlySet<string> = new Set(["BYZ", "HRE", "CLI"]);
export const FANTASY_RELEASABLE_TAGS: ReadonlySet<string> = new Set([
  "SCN",
  "JAN",
  "UOM",
  "CNW",
  "NCR",
  "SCR",
  "CLI",
  "GRG",
  "FLR",
]);
export const FANTASY_CONTENT_TAGS: ReadonlySet<string> = new Set(["EDE"]);
export const KNOWN_FANTASY_COUNTRY_TAGS: ReadonlySet<string> = new Set([
  ...FANTASY_FORMABLE_TAGS,
  ...FANTASY_RELEASABLE_TAGS,
  ...FANTASY_CONTENT_TAGS,
]);

export interface StrategicRegionContinentGroup {
  key: "europe" | "asia" | "americas_oceania" | "africa";
  fallbackZh: string;
  fallbackEn: string;
  regions: readonly string[];
}

export const STRATEGIC_REGION_CONTINENT_GROUPS: readonly StrategicRegionContinentGroup[] = Object.freeze([
  {
    key: "europe",
    fallbackZh: "欧洲",
    fallbackEn: "Europe",
    regions: [
      "region_western_europe",
      "region_southern_europe",
      "region_central_europe",
      "region_northern_europe",
      "region_balkans",
      "region_eastern_europe",
      "region_russia",
    ],
  },
  {
    key: "asia",
    fallbackZh: "亚洲",
    fallbackEn: "Asia",
    regions: [
      "region_central_asia",
      "region_greater_persia",
      "region_near_east",
      "region_arabia",
      "region_india",
      "region_north_india",
      "region_south_india",
      "region_himalayas",
      "region_indochina",
      "region_indonesia",
      "region_south_china",
      "region_north_china",
      "region_northeast_asia",
      "region_siberia",
    ],
  },
  {
    key: "americas_oceania",
    fallbackZh: "美洲与大洋洲",
    fallbackEn: "Americas & Oceania",
    regions: [
      "region_canada",
      "region_atlantic_coast",
      "region_great_plains",
      "region_pacific_coast",
      "region_mexico",
      "region_central_america",
      "region_caribbean",
      "region_gran_colombia",
      "region_andes",
      "region_la_plata",
      "region_brazil",
      "region_oceania",
    ],
  },
  {
    key: "africa",
    fallbackZh: "非洲",
    fallbackEn: "Africa",
    regions: [
      "region_north_africa",
      "region_nile_basin",
      "region_west_africa",
      "region_niger",
      "region_equatorial_africa",
      "region_east_africa",
      "region_southern_africa",
    ],
  },
]);

const STRATEGIC_REGION_CONTINENT_MAP = new Map<string, StrategicRegionContinentGroup["key"]>(
  STRATEGIC_REGION_CONTINENT_GROUPS.flatMap((g) => g.regions.map((rk) => [rk, g.key] as const)),
);

export function getStrategicRegionContinentKey(regionKey: string): StrategicRegionContinentGroup["key"] | "other" {
  return STRATEGIC_REGION_CONTINENT_MAP.get(regionKey) || "other";
}

// ============================================================================
// Multi-site Field Normalizers (Vanilla 1.15.x / VC / ERWR / TR-RR / RA)
// ============================================================================

export function isCountryFlagTrue(value: unknown): boolean {
  return value === true || value === "是" || value === "yes";
}

export function getCountryCapitalKey(country: CountryRecord | null | undefined): string {
  if (!country?.capital) return "";
  if (typeof country.capital === "string") return country.capital;
  return country.capital.key || "";
}

export function getCountryPrimaryCultureKeys(country: CountryRecord | null | undefined): string[] {
  if (!country) return [];
  const raw = country.primaryCultures ?? country.primary_cultures ?? [];
  const out: string[] = [];
  for (const item of raw) {
    const key = typeof item === "string" ? item : item?.key || "";
    if (key && !out.includes(key)) out.push(key);
  }
  return out;
}

export function getCountryColorHex(country: CountryRecord | null | undefined): string {
  if (!country) return "";
  return country.colorHex || country.map_color?.hex || "";
}

export function getCountryColorRgb(country: CountryRecord | null | undefined): number[] | null {
  if (!country) return null;
  if (Array.isArray(country.colorRgb) && country.colorRgb.length >= 3) {
    return country.colorRgb;
  }
  if (Array.isArray(country.map_color?.rgb) && country.map_color.rgb.length >= 3) {
    return country.map_color.rgb;
  }
  return null;
}

export function getCountryStartingStateKeys(country: CountryRecord | null | undefined): string[] {
  if (!country || !Array.isArray(country.startingStates)) return [];
  return country.startingStates.filter(Boolean);
}

export function getCountryStartingStateCount(country: CountryRecord | null | undefined): number {
  if (!country) return 0;
  if (typeof country.startingStateCount === "number" && Number.isFinite(country.startingStateCount)) {
    return country.startingStateCount;
  }
  return getCountryStartingStateKeys(country).length;
}

function getStatePopulationForOwner(state: StateRegionRecord, tag: string): number {
  const byOwner = state.starting_population_by_owner;
  if (Array.isArray(byOwner) && byOwner.length > 0) {
    const hit = byOwner.find((row) => row.tag === tag);
    if (hit && Number.isFinite(hit.population)) return hit.population;
  }
  const owners = state.starting_owners || [];
  if (owners.length <= 1) {
    return typeof state.starting_population === "number" && Number.isFinite(state.starting_population)
      ? state.starting_population
      : 0;
  }
  return 0;
}

export function getCountryStartingPopulation(
  country: CountryRecord | null | undefined,
  byStateRegion?: ReadonlyMap<string, StateRegionRecord>,
): number {
  if (!country) return 0;
  if (typeof country.startingPopulation === "number" && Number.isFinite(country.startingPopulation)) {
    return country.startingPopulation;
  }
  if (!byStateRegion) return 0;
  let total = 0;
  for (const key of getCountryStartingStateKeys(country)) {
    const st = byStateRegion.get(key);
    if (!st || isSeaStateRegion(st)) continue;
    total += getStatePopulationForOwner(st, country.tag);
  }
  return total;
}

export function getCountryTierPrestige(country: CountryRecord | null | undefined): number {
  if (!country) return 0;
  const raw = Number(country.tierPrestige);
  if (Number.isFinite(raw) && raw > 0) return raw;
  return COUNTRY_TIER_PRESTIGE_FALLBACK[country.tier || ""] ?? 0;
}

export function isCivilWarCountry(country: CountryRecord, i18n?: I18nRuntime): boolean {
  if (
    isCountryFlagTrue(country.isCivilWar) ||
    country.is_civil_war ||
    country.civil_war ||
    KNOWN_CIVIL_WAR_TAGS.has(country.tag)
  ) {
    return true;
  }
  const name = i18n ? entityText(i18n, country) : "";
  return /civil_war/i.test([country.tag, name, country.key].filter(Boolean).join(" "));
}

export function isFantasyCountry(country: CountryRecord, i18n?: I18nRuntime): boolean {
  if (KNOWN_FANTASY_COUNTRY_TAGS.has(country.tag)) return true;
  if (isCivilWarCountry(country, i18n)) return false;
  if (getCountryPrimaryCultureKeys(country).includes("promethean")) return true;
  return isCountryFlagTrue(country.isSpecial) && !KNOWN_CIVIL_WAR_TAGS.has(country.tag);
}

/** Alias retained for backward compatibility with existing callers/tests */
export const isEasterEggCountry = isFantasyCountry;

const COUNTRY_TYPE_RANK_WEIGHT: Readonly<Record<string, number>> = Object.freeze({
  recognized: 4,
  colonial: 3,
  company: 3,
  unrecognized: 2,
  decentralized: 1,
});

const TIER_STRICT_ORDER: Readonly<Record<string, number>> = Object.freeze({
  hegemony: 6,
  empire: 5,
  kingdom: 4,
  grand_principality: 3,
  principality: 2,
  city_state: 1,
});

/**
 * Estimates 1836 opening rank strength for starting countries when explicit engine-computed
 * `startingRank` is not present in the static dataset export.
 */
function startingPowerScore(
  country: CountryRecord,
  byStateRegion: ReadonlyMap<string, StateRegionRecord>,
): number {
  const typeWeight = COUNTRY_TYPE_RANK_WEIGHT[country.countryType || ""] ?? 1;
  const independentBonus = country.startingOverlordTag ? 0 : 1;
  const tierScore = getCountryTierPrestige(country);
  const states = getCountryStartingStateCount(country);
  const pop = getCountryStartingPopulation(country, byStateRegion);
  const popScore = pop > 0 ? Math.log10(pop + 1) * 18 : 0;
  // Hierarchical weight: Recognized > Colonial/Company > Unrecognized > Decentralized,
  // then tier prestige, independence, state count & log-population.
  return (
    typeWeight * 1_000_000 +
    independentBonus * 120_000 +
    tierScore * 4_000 +
    states * 900 +
    popScore * 200
  );
}

export interface CountryMapTerritoryResult {
  keys: string[];
  kind: "starting" | "formation" | "release" | "none";
}

/**
 * Resolves the territory state keys to highlight on the map when a country is selected
 * (matches 1.x `countryMapStateKeys`: formation states/region first for formables, then starting/release states).
 */
export function getCountryMapTerritory(
  country: CountryRecord | null | undefined,
  byGeographicRegion?: ReadonlyMap<string, GeographicRegionRecord>,
): CountryMapTerritoryResult {
  if (!country) return { keys: [], kind: "none" };
  const startingKeys = getCountryStartingStateKeys(country);
  const formationKeys = Array.from(
    new Set([
      ...(country.formationStateRegions || []).map((r) => r.key).filter(Boolean),
      ...(country.formationStates || []).filter(Boolean),
    ]),
  );
  // If country exists at start, highlight its actual 1836 starting territory first;
  // for non-starting formable countries (e.g., HRE Central Europe, GER, ITA), highlight formation states.
  if (startingKeys.length > 0 && isCountryFlagTrue(country.existsAtStart)) {
    return { keys: startingKeys, kind: "starting" };
  }
  if (formationKeys.length > 0) {
    return { keys: formationKeys, kind: "formation" };
  }
  if (country.formationRegion && byGeographicRegion) {
    const geo = byGeographicRegion.get(country.formationRegion);
    const geoKeys = (geo?.state_regions || []).map((r) => r.key).filter(Boolean);
    if (geoKeys.length > 0) {
      return { keys: Array.from(new Set(geoKeys)), kind: "formation" };
    }
  }
  const releaseKeys = (country.releaseStates || []).filter(Boolean);
  if (releaseKeys.length > 0) {
    return { keys: Array.from(new Set(releaseKeys)), kind: "release" };
  }
  if (startingKeys.length > 0) {
    return { keys: startingKeys, kind: "starting" };
  }
  return { keys: [], kind: "none" };
}

export function getCountryLocationStrategicRegions(
  country: CountryRecord,
  byStateRegion: ReadonlyMap<string, StateRegionRecord>,
  byStrategicRegion: ReadonlyMap<string, StrategicRegionRecord>,
): StrategicRegionRecord[] {
  const rawRefs = country.locationStrategicRegions ?? country.location_strategic_regions;
  if (Array.isArray(rawRefs) && rawRefs.length > 0) {
    const seen = new Set<string>();
    const out: StrategicRegionRecord[] = [];
    for (const ref of rawRefs) {
      const key = ref?.key || "";
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(byStrategicRegion.get(key) || { key, id: ref.id, loc: ref.loc });
    }
    return out;
  }
  // Fallback for minimal datasets (ERWR / TR-RR): derive from starting states or capital
  const seen = new Set<string>();
  const out: StrategicRegionRecord[] = [];
  const stateKeys = getCountryStartingStateKeys(country);
  const capital = getCountryCapitalKey(country);
  const keysToInspect = stateKeys.length > 0 ? stateKeys : capital ? [capital] : [];
  for (const stKey of keysToInspect) {
    const st = byStateRegion.get(stKey);
    if (!st) continue;
    const srKeys = [
      ...(st.strategic_regions || []).map((r) => r.key),
      ...(st.strategic_region_key ? [st.strategic_region_key] : []),
    ];
    for (const srKey of srKeys) {
      if (!srKey || seen.has(srKey)) continue;
      seen.add(srKey);
      const sr = byStrategicRegion.get(srKey);
      if (sr) out.push(sr);
      else out.push({ key: srKey, loc: { name: `strategic_region:${srKey}.name` } });
    }
  }
  return out;
}

export interface CountryCultureTraitSummary {
  heritageGroups: CultureTraitRef[];
  heritages: CultureTraitRef[];
  languageGroups: CultureTraitRef[];
  languages: CultureTraitRef[];
  traditions: CultureTraitRef[];
}

function dedupeTraitRefs(list: Array<CultureTraitRef | string | null | undefined>): CultureTraitRef[] {
  const seen = new Set<string>();
  const out: CultureTraitRef[] = [];
  for (const item of list) {
    if (!item) continue;
    const ref: CultureTraitRef = typeof item === "string" ? { key: item } : item;
    if (!ref.key || seen.has(ref.key)) continue;
    seen.add(ref.key);
    out.push(ref);
  }
  return out;
}

export function getCountryCultureTraits(
  country: CountryRecord,
  byCulture: ReadonlyMap<string, CultureRecord>,
): CountryCultureTraitSummary {
  const hasExplicit =
    (country.primaryCultureHeritages && country.primaryCultureHeritages.length > 0) ||
    (country.primaryCultureLanguages && country.primaryCultureLanguages.length > 0) ||
    (country.primaryCultureTraditions && country.primaryCultureTraditions.length > 0);

  if (hasExplicit) {
    return {
      heritageGroups: dedupeTraitRefs(country.primaryCultureHeritageGroups || []),
      heritages: dedupeTraitRefs(country.primaryCultureHeritages || []),
      languageGroups: dedupeTraitRefs(country.primaryCultureLanguageGroups || []),
      languages: dedupeTraitRefs(country.primaryCultureLanguages || []),
      traditions: dedupeTraitRefs(country.primaryCultureTraditions || []),
    };
  }

  // Fallback for minimal datasets (ERWR / TR-RR / RA): derive from primary cultures
  const heritageGroups: CultureTraitRef[] = [];
  const heritages: CultureTraitRef[] = [];
  const languageGroups: CultureTraitRef[] = [];
  const languages: CultureTraitRef[] = [];
  const traditions: CultureTraitRef[] = [];

  for (const cKey of getCountryPrimaryCultureKeys(country)) {
    const culture = byCulture.get(cKey);
    if (!culture) continue;
    if (culture.heritage) {
      heritages.push(culture.heritage);
      if (culture.heritage_group) {
        heritageGroups.push(culture.heritage_group);
      } else if (culture.heritage.group_key) {
        heritageGroups.push({
          key: culture.heritage.group_key,
          type: "heritage",
          loc: { name: `culture_trait_group:${culture.heritage.group_key}.name` },
        });
      }
    }
    if (culture.language) {
      languages.push(culture.language);
      if (culture.language_group) {
        languageGroups.push(culture.language_group);
      } else if (culture.language.group_key) {
        languageGroups.push({
          key: culture.language.group_key,
          type: "language",
          loc: { name: `culture_trait_group:${culture.language.group_key}.name` },
        });
      }
    }
    for (const tr of culture.traditions || []) {
      if (typeof tr === "string") {
        traditions.push({ key: tr, type: "tradition", loc: { name: `culture_trait:${tr}.name` } });
      } else if (tr?.key) {
        traditions.push(tr);
      }
    }
  }

  return {
    heritageGroups: dedupeTraitRefs(heritageGroups),
    heritages: dedupeTraitRefs(heritages),
    languageGroups: dedupeTraitRefs(languageGroups),
    languages: dedupeTraitRefs(languages),
    traditions: dedupeTraitRefs(traditions),
  };
}

// ============================================================================
// 1836 Starting Dynamic Country Name Engine (aligned with 1.x country-start-name.js)
// ============================================================================

const COUNTRY_START_DATE_NUM = 18360101;

const COUNTRY_START_NAME_ENSIGN_TAGS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  american: ["USA"],
  british: ["GBR", "ENG"],
  finnish: ["FIN"],
  french: ["FRA"],
  german: ["GER"],
  prussian: ["PRU"],
  spanish: ["SPA"],
  mexican: ["MEX"],
  swedish: ["SWE"],
  russian: ["RUS"],
});

const COUNTRY_START_NAME_LAW_PARENTS: Readonly<Record<string, string>> = Object.freeze({
  law_askeri_tax: "law_per_capita_based_taxation",
  law_bakufu: "law_autocracy",
  law_caesaropapism: "law_state_religion",
  law_canton_system: "law_isolationism",
  law_chiefs_distribute_aid: "law_no_social_security",
  law_classical_learning: "law_private_schools",
  law_colonial_administration: "law_monarchy",
  law_crownland_diets: "law_hereditary_bureaucrats",
  law_expanded_latifundias: "law_tenant_farmers",
  law_gram_swaraj: "law_agrarianism",
  law_homesteading: "law_peasant_proprietorship",
  law_imperial_examination: "law_appointed_bureaucrats",
  law_imperial_preference: "law_protectionism",
  law_latifundias: "law_tenant_farmers",
  law_madrasa: "law_religious_schools",
  law_manorialism: "law_serfdom",
  law_millet_system: "law_state_religion",
  law_neo_absolutism: "law_autocracy",
  law_official_nationality: "law_subjecthood",
  law_okhrana: "law_secret_police",
  law_organic_regulation: "law_oligarchy",
  law_pan_islamism: "law_ethnostate",
  law_people_of_the_book: "law_state_religion",
  law_sakoku: "law_isolationism",
  law_scotland_yard: "law_dedicated_police",
  law_shinsengumi: "law_secret_police",
  law_sublime_porte_absolutism: "law_autocracy",
  law_terakoya: "law_private_schools",
  law_third_section: "law_secret_police",
  law_warrior_caste: "law_peasant_levies",
  law_women_in_the_fields: "law_no_womens_rights",
});

interface PdxNode {
  key: string;
  op: string;
  value: string | PdxNode[];
}

function parsePdxTrigger(source: string | undefined): PdxNode[] {
  const tokens =
    String(source || "")
      .replace(/#[^\n]*/g, " ")
      .match(/\?=|<=|>=|[{}=<>]|"[^"]*"|[^\s{}=<>?"]+/g) || [];
  let pos = 0;
  const parseBlock = (): PdxNode[] => {
    const entries: PdxNode[] = [];
    while (pos < tokens.length && tokens[pos] !== "}") {
      const key = tokens[pos++];
      if (key === "{") {
        entries.push({ key: "AND", op: "=", value: parseBlock() });
        continue;
      }
      const op = tokens[pos];
      if (!["=", "?=", "<", ">", "<=", ">="].includes(op)) {
        entries.push({ key, op: "", value: "" });
        continue;
      }
      pos += 1;
      if (tokens[pos] === "{") {
        pos += 1;
        entries.push({ key, op, value: parseBlock() });
      } else {
        entries.push({ key, op, value: tokens[pos++] || "" });
      }
    }
    pos += 1;
    return entries;
  };
  if (tokens[0] === "{") pos = 1;
  return parseBlock();
}

type TriBool = boolean | null;

function triAnd(values: TriBool[]): TriBool {
  let unknown = false;
  for (const v of values) {
    if (v === false) return false;
    if (v === null) unknown = true;
  }
  return unknown ? null : true;
}

function triOr(values: TriBool[]): TriBool {
  let unknown = false;
  for (const v of values) {
    if (v === true) return true;
    if (v === null) unknown = true;
  }
  return unknown ? null : false;
}

function triNot(v: TriBool): TriBool {
  return v === null ? null : !v;
}

function compareStartDate(op: string, rawDate: string): TriBool {
  const match = /^(\d{1,4})\.(\d{1,2})\.(\d{1,2})$/.exec(String(rawDate || "").trim());
  if (!match) return null;
  const target = Number(match[1]) * 10000 + Number(match[2]) * 100 + Number(match[3]);
  if (!Number.isFinite(target)) return null;
  if (op === "<") return COUNTRY_START_DATE_NUM < target;
  if (op === "<=") return COUNTRY_START_DATE_NUM <= target;
  if (op === ">") return COUNTRY_START_DATE_NUM > target;
  if (op === ">=") return COUNTRY_START_DATE_NUM >= target;
  if (op === "=" || op === "?=") return COUNTRY_START_DATE_NUM === target;
  return null;
}

interface StartNameEvalScope {
  actor: CountryRecord;
  country: CountryRecord | null;
  state: StateRegionRecord | null;
}

function getStartCountry(
  tag: string,
  byTag: ReadonlyMap<string, CountryRecord>,
): CountryRecord | null {
  const c = byTag.get(tag);
  if (!c || !isCountryFlagTrue(c.existsAtStart)) return null;
  return c;
}

function getOverlordChain(
  country: CountryRecord,
  byTag: ReadonlyMap<string, CountryRecord>,
): CountryRecord[] {
  const chain: CountryRecord[] = [];
  const seen = new Set<string>();
  let current: CountryRecord | null = country;
  while (current?.startingOverlordTag && !seen.has(current.startingOverlordTag)) {
    seen.add(current.startingOverlordTag);
    const next = getStartCountry(current.startingOverlordTag, byTag);
    if (!next) break;
    chain.push(next);
    current = next;
  }
  return chain;
}

function hasLawOrVariant(
  laws: ReadonlySet<string>,
  targetLawKey: string,
  byLaw?: ReadonlyMap<string, LawRecord>,
): boolean {
  if (!targetLawKey) return false;
  if (laws.has(targetLawKey)) return true;
  for (const lawKey of laws) {
    let current = lawKey;
    const seen = new Set<string>();
    while (current && !seen.has(current)) {
      seen.add(current);
      const record = byLaw?.get(current) as (LawRecord & { parent?: string }) | undefined;
      const parent = record?.parent || COUNTRY_START_NAME_LAW_PARENTS[current] || "";
      if (!parent) break;
      if (parent === targetLawKey) return true;
      current = parent;
    }
  }
  return false;
}

function evalStartNameBlock(
  entries: PdxNode[],
  scope: StartNameEvalScope,
  ctx: Pick<CountryEngineContext, "byTag" | "byStateRegion" | "byGeographicRegion" | "byLaw">,
): TriBool {
  return triAnd(entries.map((entry) => evalStartNameEntry(entry, scope, ctx)));
}

function evalStartNameEntry(
  entry: PdxNode,
  scope: StartNameEvalScope,
  ctx: Pick<CountryEngineContext, "byTag" | "byStateRegion" | "byGeographicRegion" | "byLaw">,
): TriBool {
  const { key, op, value } = entry;
  const country = scope.country;
  const laws = new Set((country?.startingLaws || []).map((l) => l.key));
  const cleanLaw = (text: string) => String(text || "").replace(/^law_type:/, "");
  const wantYes = (res: TriBool) => (String(value) === "yes" ? res : triNot(res));

  if (Array.isArray(value)) {
    if (key === "AND") return evalStartNameBlock(value, scope, ctx);
    if (key === "OR") return triOr(value.map((item) => evalStartNameEntry(item, scope, ctx)));
    if (key === "NOT") return triNot(evalStartNameBlock(value, scope, ctx));
    if (key === "NOR") return triNot(triOr(value.map((item) => evalStartNameEntry(item, scope, ctx))));
    if (key === "scope:actor") {
      return evalStartNameBlock(value, { ...scope, country: scope.actor, state: null }, ctx);
    }
    if (/^c:[A-Z0-9]+$/.test(key)) {
      const target = getStartCountry(key.slice(2), ctx.byTag);
      return target ? evalStartNameBlock(value, { ...scope, country: target, state: null }, ctx) : false;
    }
    if (key === "capital") {
      const capKey = getCountryCapitalKey(country);
      const cap = capKey ? ctx.byStateRegion.get(capKey) || null : null;
      return cap ? evalStartNameBlock(value, { ...scope, state: cap }, ctx) : false;
    }
    if (key === "any_overlord_or_above") {
      const chain = country ? getOverlordChain(country, ctx.byTag) : [];
      return triOr(chain.map((ov) => evalStartNameBlock(value, { ...scope, country: ov, state: null }, ctx)));
    }
    if (key === "any_primary_culture") {
      const cultureKeys = getCountryPrimaryCultureKeys(country);
      return triOr(
        cultureKeys.map((cKey) =>
          triAnd(
            value.map((item) => {
              if (/^cu:/.test(item.key) && item.value === "this") return item.key.slice(3) === cKey;
              return null;
            }),
          ),
        ),
      );
    }
    if (key === "any_scope_state") {
      if (value.some((item) => item.key === "count")) return null;
      const rows = getCountryStartingStateKeys(country)
        .map((sKey) => ctx.byStateRegion.get(sKey))
        .filter((s): s is StateRegionRecord => Boolean(s));
      return triOr(rows.map((row) => evalStartNameBlock(value, { ...scope, state: row }, ctx)));
    }
    if (key === "has_diplomatic_pact") {
      const who = value.find((item) => item.key === "who")?.value;
      const type = value.find((item) => item.key === "type")?.value;
      if (who !== "scope:actor") return null;
      return scope.actor.startingOverlordTag === country?.tag && scope.actor.startingSubjectType === type;
    }
    return null;
  }

  const strVal = String(value || "");
  switch (key) {
    case "exists":
      if (strVal === "scope:actor") return Boolean(scope.actor);
      if (strVal === "capital") return Boolean(getCountryCapitalKey(country));
      if (/^c:[A-Z0-9]+$/.test(strVal)) return Boolean(getStartCountry(strVal.slice(2), ctx.byTag));
      return null;
    case "has_law":
      return laws.has(cleanLaw(strVal));
    case "has_law_or_variant":
      return hasLawOrVariant(laws, cleanLaw(strVal), ctx.byLaw);
    case "country_has_monarchy_law":
      return wantYes(laws.has("law_monarchy") || laws.has("law_social_monarchy"));
    case "country_has_primary_culture":
      return getCountryPrimaryCultureKeys(country).includes(strVal.replace(/^cu:/, ""));
    case "is_subject":
      return wantYes(Boolean(country?.startingOverlordTag));
    case "is_subject_of": {
      const tag = strVal.replace(/^c:/, "");
      return Boolean(country && getOverlordChain(country, ctx.byTag).some((item) => item.tag === tag));
    }
    case "is_direct_subject_of":
      return country?.startingOverlordTag === strVal.replace(/^c:/, "");
    case "is_subject_type":
      return country?.startingSubjectType === strVal.replace(/^subject_type_/, "");
    case "has_government_type":
      return strVal === "gov_chartered_company" ? country?.startingSubjectType === "chartered_company" : null;
    case "is_country_type":
      return country ? String(country.countryType || "") === strVal : null;
    case "owns_entire_state_region": {
      const row = ctx.byStateRegion.get(strVal);
      if (!country || !row) return false;
      const owners = row.starting_owners || [];
      return (
        getCountryStartingStateKeys(country).includes(strVal) &&
        owners.every((owner) => owner.tag === country.tag)
      );
    }
    case "state_region":
      return scope.state ? `s:${scope.state.key}` === strVal : null;
    case "has_variable":
    case "has_journal_entry":
    case "is_diplomatic_play_enemy_of":
    case "is_insurrectionary":
      return false;
    case "has_game_rule":
      return strVal === "no_subject_flags" ? false : null;
    case "game_date":
      return compareStartDate(op, strVal);
    case "is_in_geographic_region": {
      const region = ctx.byGeographicRegion?.get(strVal);
      const holder =
        scope.state || (country ? ctx.byStateRegion.get(getCountryCapitalKey(country)) || null : null);
      if (!region || !holder) return null;
      return (region.state_regions || []).some((sr) => sr.key === holder.key);
    }
    case "country_is_taikunate": {
      if (!country) return null;
      const hasTaikunate =
        Array.isArray(country.startingAmendments) &&
        country.startingAmendments.some((item) => (typeof item === "string" ? item : item?.key) === "amendment_taikunate");
      return wantYes(hasTaikunate);
    }
    case "country_has_state_religion":
      return country?.religion ? String(country.religion) === strVal.replace(/^rel:/, "") : null;
    default:
      break;
  }

  if (/^c:[A-Z0-9]+$/.test(key) && strVal === "this") {
    return country?.tag === key.slice(2);
  }

  const direct = /^coa_(monarchy|republic|communist|theocracy|autocracy|oligarchy)_trigger$/.exec(key);
  if (direct) {
    if (!country) return null;
    const monarchy = laws.has("law_chiefdom") || laws.has("law_monarchy") || laws.has("law_social_monarchy");
    const republic = [
      "law_corporate_state",
      "law_presidential_republic",
      "law_parliamentary_republic",
      "law_council_republic",
    ].some((law) => laws.has(law));
    const map: Record<string, boolean> = {
      monarchy,
      republic,
      communist: laws.has("law_council_republic"),
      theocracy: laws.has("law_theocracy"),
      autocracy: laws.has("law_autocracy"),
      oligarchy: republic && laws.has("law_oligarchy"),
    };
    return wantYes(map[direct[1]]);
  }

  const coa = /^coa_def_(\w+?)_(?:flag_)?trigger$/.exec(key);
  if (coa) {
    const name = coa[1];
    const actor = scope.actor;
    const lawsOf = new Set((actor.startingLaws || []).map((l) => l.key));
    const monarchy =
      lawsOf.has("law_chiefdom") || lawsOf.has("law_monarchy") || lawsOf.has("law_social_monarchy");
    const republic = [
      "law_corporate_state",
      "law_presidential_republic",
      "law_parliamentary_republic",
      "law_council_republic",
    ].some((law) => lawsOf.has(law));
    let res: TriBool = null;
    if (name === "independent") res = !actor.startingOverlordTag;
    else if (name === "subject") res = Boolean(actor.startingOverlordTag);
    else if (name === "monarchy") res = monarchy;
    else if (name === "absolute_monarchy") res = monarchy && lawsOf.has("law_autocracy");
    else if (name === "republic") res = republic;
    else if (name === "communist") res = lawsOf.has("law_council_republic");
    else if (name === "theocracy") res = lawsOf.has("law_theocracy");
    else if (name === "dictatorship")
      res = republic && (lawsOf.has("law_autocracy") || lawsOf.has("law_single_party_state"));
    else if (name === "oligarchy") res = republic && lawsOf.has("law_oligarchy");
    else if (name === "multicultural") res = lawsOf.has("law_multicultural");
    else if (name === "autocracy") res = lawsOf.has("law_autocracy");
    else if (/_ensign$/.test(name)) {
      const ensignTags = COUNTRY_START_NAME_ENSIGN_TAGS[name.replace(/_ensign$/, "")];
      if (ensignTags) {
        res = getOverlordChain(actor, ctx.byTag).some((item) => ensignTags.includes(item.tag));
      }
    }
    if (res === null) return null;
    return wantYes(res);
  }

  return null;
}

export function evaluateCountryStartNameVariant(
  country: CountryRecord | null | undefined,
  ctx: Pick<CountryEngineContext, "byTag" | "byStateRegion" | "byGeographicRegion" | "byLaw">,
): CountryDynamicNameVariant | null {
  if (!country?.tag || !isCountryFlagTrue(country.existsAtStart)) return null;
  const variants = country.dynamicNameVariants || [];
  if (variants.length === 0) return null;

  const winners: Array<{ variant: CountryDynamicNameVariant; priority: number; order: number }> = [];
  for (const variant of variants) {
    if (!variant.trigger_raw) continue;
    try {
      const entries = parsePdxTrigger(variant.trigger_raw);
      const res = evalStartNameBlock(entries, { actor: country, country: null, state: null }, ctx);
      if (res === true) {
        winners.push({
          variant,
          priority: Number(variant.priority) || 0,
          order: Number(variant.order) || 0,
        });
      }
    } catch {
      // Skip malformed trigger script gracefully
    }
  }
  winners.sort((a, b) => b.priority - a.priority || a.order - b.order);
  return winners[0]?.variant ?? null;
}

export function getCountryDisplayName(
  country: CountryRecord | null | undefined,
  ctx: Pick<CountryEngineContext, "i18n" | "byTag" | "byStateRegion" | "byGeographicRegion" | "byLaw">,
): { displayName: string; baseName: string; startVariant: CountryDynamicNameVariant | null } {
  if (!country) return { displayName: "", baseName: "", startVariant: null };
  const baseName = entityText(ctx.i18n, country, "name", country.tag) || country.tag;
  const startVariant = evaluateCountryStartNameVariant(country, ctx);
  if (startVariant) {
    const variantName = entityText(ctx.i18n, startVariant, "name", "");
    if (variantName && variantName !== startVariant.name_key) {
      return { displayName: variantName, baseName, startVariant };
    }
  }
  return { displayName: baseName, baseName, startVariant: null };
}

// ============================================================================
// Country Filtering & Sorting Engine
// ============================================================================

export function matchesCountryFilters(
  country: CountryRecord,
  filters: CountryFilterState,
  ctx: CountryEngineContext,
  displayNameMap?: ReadonlyMap<string, { displayName: string; baseName: string }>,
): boolean {
  if (filters.modChangeKinds.size > 0) {
    const mc = normalizeModChange(country, ctx.siteId);
    if (!mc || !filters.modChangeKinds.has(mc.kind)) return false;
  }

  if (filters.omitDecentralized && country.countryType === "decentralized") {
    return false;
  }

  if (filters.flags.size > 0) {
    for (const flagKey of filters.flags) {
      if (flagKey === "isCivilWar") {
        if (!isCivilWarCountry(country, ctx.i18n)) return false;
      } else if (flagKey === "isSpecial") {
        if (!isEasterEggCountry(country, ctx.i18n)) return false;
      } else if (!isCountryFlagTrue(country[flagKey])) {
        return false;
      }
    }
  }

  if (filters.types.size > 0 && !filters.types.has(country.countryType || "")) {
    return false;
  }

  if (filters.tiers.size > 0 && !filters.tiers.has(country.tier || "")) {
    return false;
  }

  if (filters.strategicRegions.size > 0) {
    const srs = getCountryLocationStrategicRegions(country, ctx.byStateRegion, ctx.byStrategicRegion);
    if (!srs.some((sr) => filters.strategicRegions.has(sr.key))) return false;
  }

  if (
    filters.heritageGroups.size > 0 ||
    filters.heritages.size > 0 ||
    filters.languageGroups.size > 0 ||
    filters.languages.size > 0 ||
    Boolean(filters.tradition)
  ) {
    const traits = getCountryCultureTraits(country, ctx.byCulture);
    if (
      filters.heritageGroups.size > 0 &&
      !traits.heritageGroups.some((g) => filters.heritageGroups.has(g.key))
    ) {
      return false;
    }
    if (filters.heritages.size > 0 && !traits.heritages.some((h) => filters.heritages.has(h.key))) {
      return false;
    }
    if (
      filters.languageGroups.size > 0 &&
      !traits.languageGroups.some((g) => filters.languageGroups.has(g.key))
    ) {
      return false;
    }
    if (filters.languages.size > 0 && !traits.languages.some((l) => filters.languages.has(l.key))) {
      return false;
    }
    if (filters.tradition && !traits.traditions.some((tr) => tr.key === filters.tradition)) {
      return false;
    }
  }

  const q = filters.search.trim().toLowerCase();
  if (q) {
    const names = displayNameMap?.get(country.tag);
    const displayName = names?.displayName || entityText(ctx.i18n, country);
    const baseName = names?.baseName || displayName;
    const capKey = getCountryCapitalKey(country);
    const capName = capKey ? entityText(ctx.i18n, ctx.byStateRegion.get(capKey) || { key: capKey }) : "";
    const cultureNames = getCountryPrimaryCultureKeys(country)
      .map((k) => entityText(ctx.i18n, ctx.byCulture.get(k) || { key: k }))
      .join(" ");
    const traits = getCountryCultureTraits(country, ctx.byCulture);
    const traitNames = [
      ...traits.heritageGroups,
      ...traits.heritages,
      ...traits.languageGroups,
      ...traits.languages,
      ...traits.traditions,
    ]
      .map((tr) => `${tr.key} ${entityText(ctx.i18n, tr, "name", "")}`)
      .join(" ");
    const variantNames = (country.dynamicNameVariants || [])
      .map((v) => {
        const vn = entityText(ctx.i18n, v, "name", "");
        const va = entityText(ctx.i18n, v, "adjective", "");
        return `${v.name_key || ""} ${v.adjective_key || ""} ${vn} ${va}`;
      })
      .join(" ");
    const specialMech = country.specialMechanic
      ? ctx.i18n.dataMessages[country.specialMechanic] || country.specialMechanic
      : "";
    const blob = [
      country.tag,
      displayName,
      baseName,
      capKey,
      capName,
      cultureNames,
      traitNames,
      variantNames,
      specialMech,
      country.colorHex || "",
    ]
      .join(" ")
      .toLowerCase();
    const terms = q.split(/\s+/).filter(Boolean);
    if (!terms.every((term) => blob.includes(term))) return false;
  }

  return true;
}

export function sortCountries(
  countries: CountryRecord[],
  sortBy: CountrySortKey,
  sortDir: CountrySortDir,
  ctx: Pick<CountryEngineContext, "i18n" | "byStateRegion">,
  displayNameMap?: ReadonlyMap<string, { displayName: string; baseName: string }>,
): CountryRecord[] {
  const factor = sortDir === "desc" ? -1 : 1;
  return [...countries].sort((a, b) => {
    let diff = 0;
    if (sortBy === "rank") {
      const aStart = isCountryFlagTrue(a.existsAtStart);
      const bStart = isCountryFlagTrue(b.existsAtStart);
      if (aStart !== bStart) {
        // Opening countries always come before non-starting countries in natural rank order (asc)
        diff = aStart ? -1 : 1;
      } else if (aStart && bStart) {
        const aExplicit = Number((a as { startingRank?: number }).startingRank);
        const bExplicit = Number((b as { startingRank?: number }).startingRank);
        if (Number.isFinite(aExplicit) && aExplicit > 0 && Number.isFinite(bExplicit) && bExplicit > 0) {
          diff = aExplicit - bExplicit;
        } else {
          diff = startingPowerScore(b, ctx.byStateRegion) - startingPowerScore(a, ctx.byStateRegion);
        }
      } else {
        // Non-starting countries: strictly by country tier (hegemony -> city_state), then alphabetical TAG
        const aTier = TIER_STRICT_ORDER[a.tier || ""] ?? 0;
        const bTier = TIER_STRICT_ORDER[b.tier || ""] ?? 0;
        if (aTier !== bTier) {
          diff = bTier - aTier;
        } else {
          diff = a.tag.localeCompare(b.tag);
        }
      }
      return (diff !== 0 ? diff : a.tag.localeCompare(b.tag)) * (sortDir === "asc" ? 1 : -1);
    } else if (sortBy === "name") {
      const na = displayNameMap?.get(a.tag)?.displayName || entityText(ctx.i18n, a);
      const nb = displayNameMap?.get(b.tag)?.displayName || entityText(ctx.i18n, b);
      diff = localizedCompare(na, nb, ctx.i18n.locale);
    } else if (sortBy === "tier") {
      diff = getCountryTierPrestige(a) - getCountryTierPrestige(b);
    } else if (sortBy === "states") {
      diff = getCountryStartingStateCount(a) - getCountryStartingStateCount(b);
    } else if (sortBy === "population") {
      diff =
        getCountryStartingPopulation(a, ctx.byStateRegion) -
        getCountryStartingPopulation(b, ctx.byStateRegion);
    } else {
      diff = a.tag.localeCompare(b.tag);
    }
    if (diff !== 0) return diff * factor;
    return a.tag.localeCompare(b.tag);
  });
}

// ============================================================================
// Flags, Icons & Interest Group Helpers
// ============================================================================

export { getCountryDefaultFlagUrl } from "../country-flag-url";

export function getSortedCountryFlagVariants(
  tag: string,
  flagMap: Readonly<Record<string, CountryFlagEntry>>,
): CountryFlagVariant[] {
  const variants = flagMap[tag]?.variants || [];
  return [...variants]
    .sort((a, b) => Number(b.priority ?? 0) - Number(a.priority ?? 0))
    .map((v) => (v.image ? { ...v, image: preferWebpAssetUrl(v.image) } : v));
}

export function technologyIconUrl(icon?: { site_path?: string; source?: string } | string | null): string {
  if (!icon) return "";
  if (typeof icon === "object" && icon.site_path) {
    return icon.site_path.startsWith("/") ? icon.site_path : `/${icon.site_path}`;
  }
  const raw = typeof icon === "string" ? icon : icon.source || "";
  const base = fileBaseName(raw);
  if (!base) return "";
  const replaced = base.replace(/\.(dds|png|tga|webp)$/i, ".webp");
  return `/assets/technologies/${encodeURIComponent(replaced)}`;
}

export function interestGroupIconUrl(texture?: string | null): string {
  const base = fileBaseName(texture);
  if (!base) return "";
  const replaced = base.replace(/\.(dds|png|tga|webp)$/i, ".webp");
  return `/assets/interest-groups/${encodeURIComponent(replaced)}`;
}

export function interestGroupTraitIconUrl(icon?: string | null): string {
  const base = fileBaseName(icon);
  if (!base) return "";
  const replaced = base.replace(/\.(dds|png|tga|webp)$/i, ".webp");
  return `/assets/interest-group-traits/${encodeURIComponent(replaced)}`;
}

export function ideologyIconUrl(icon?: string | null, siteId: SiteId = "vic3"): string {
  const base = fileBaseName(icon);
  if (!base) return "/assets/ideologies/no_ideology.png";
  const replaced = base.replace(/\.(dds|png|tga|webp)$/i, ".png");
  if (siteId === "victorian-century") {
    return `/vc/assets/ideologies/${encodeURIComponent(replaced)}`;
  }
  if (siteId === "realism-ai") {
    return `/ra/assets/ideologies/${encodeURIComponent(replaced)}`;
  }
  return `/assets/ideologies/${encodeURIComponent(replaced)}`;
}

export function characterPortraitUrl(
  character: CharacterRecord,
  portraitsMap: Readonly<Record<string, CharacterPortraitEntry | string>>,
  siteId: SiteId,
): string {
  const mapEntry =
    (character.dna_key ? portraitsMap[character.dna_key] : undefined) ||
    portraitsMap[character.key];
  const entryPath =
    typeof mapEntry === "string"
      ? mapEntry
      : mapEntry?.thumb || mapEntry?.portrait || "";
  const raw =
    entryPath ||
    character.portrait_path ||
    character.portrait ||
    character.image ||
    "";
  if (!raw) return "";
  if (/^(?:https?:|data:|\/)/i.test(raw)) return raw;
  const clean = raw.replace(/^\.?\//, "");
  if (siteId === "victorian-century" && clean.startsWith("assets/")) {
    return `/vc/${clean}`;
  }
  if (siteId === "realism-ai" && clean.startsWith("assets/")) {
    return `/ra/${clean}`;
  }
  return `/${clean}`;
}

const PERCENT_MODIFIER_KEY_RE =
  /(?:_mult|_bonus_add|_throughput_add|_efficiency_add|_access_add|_rate_add|_chance_add|_impact|_mortality_add|_literacy_add|_birthrate_add|_attraction_mult|_clout_add|_strength_add)$/i;

export function formatIgTraitModifierValue(
  mod: ModifierEntry,
  i18n: I18nRuntime,
): string {
  const locVal = mod.loc?.value ? i18n.dataMessages[mod.loc.value] || "" : "";
  if (locVal && locVal.includes("%")) {
    return locVal;
  }
  const num = Number(mod.value ?? mod.value_raw);
  if (Number.isFinite(num)) {
    const looksPercent =
      PERCENT_MODIFIER_KEY_RE.test(mod.key) ||
      (Math.abs(num) > 0 && Math.abs(num) < 1);
    if (looksPercent) {
      const pct = Math.round(num * 10000) / 100;
      return `${pct > 0 ? "+" : ""}${formatNumber(pct, i18n.locale, 2)}%`;
    }
    if (locVal) return locVal;
    return `${num > 0 ? "+" : ""}${formatNumber(num, i18n.locale, 2)}`;
  }
  if (locVal) return locVal;
  return mod.value_raw != null ? String(mod.value_raw) : "";
}

export type IgTraitSlotKey = "loyal" | "happy" | "unhappy";

export function getIgTraitSlotKey(trait: InterestGroupTraitRecord | null | undefined): IgTraitSlotKey | null {
  if (!trait) return null;
  if (trait.max_approval === "unhappy") return "unhappy";
  if (trait.min_approval === "happy") return "happy";
  if (trait.min_approval === "loyal") return "loyal";
  return null;
}

export const IG_TRAIT_APPROVAL_ORDER: Record<IgTraitSlotKey, number> = {
  unhappy: 1,
  happy: 2,
  loyal: 3,
};

/**
 * Returns interest group traits strictly ordered from red -> green -> gold:
 * unhappy (negative red) -> happy (positive green) -> loyal (amber gold).
 */
export function sortIgTraitsForCountry(
  traits: InterestGroupTraitRecord[] | undefined,
): Array<{ slot: IgTraitSlotKey; trait: InterestGroupTraitRecord }> {
  const result: Array<{ slot: IgTraitSlotKey; trait: InterestGroupTraitRecord }> = [];
  for (const trait of traits || []) {
    const slot = getIgTraitSlotKey(trait);
    if (slot) result.push({ slot, trait });
  }
  result.sort((a, b) => IG_TRAIT_APPROVAL_ORDER[a.slot] - IG_TRAIT_APPROVAL_ORDER[b.slot]);
  return result;
}

/**
 * Sorts an array of interest group trait keys strictly in red -> green -> gold order
 * (unhappy -> happy -> loyal), preserving relative order for any unknown keys at the end.
 */
export function sortIgTraitKeysByApproval(
  traitKeys: readonly string[] | undefined,
  byIgTrait: ReadonlyMap<string, InterestGroupTraitRecord> | null | undefined,
): string[] {
  const list = (traitKeys || []).filter(Boolean);
  if (!byIgTrait || list.length <= 1) return [...list];
  return list
    .map((key, idx) => {
      const slot = getIgTraitSlotKey(byIgTrait.get(key));
      const rank = slot ? IG_TRAIT_APPROVAL_ORDER[slot] : 9;
      return { key, rank, idx };
    })
    .sort((a, b) => a.rank - b.rank || a.idx - b.idx)
    .map((item) => item.key);
}

export interface ResolvedCountryIgTab {
  key: string;
  countryEntry: CountryInterestGroupEntry | null;
  baseRecord: InterestGroupRecord | null;
  hasStartingFlavor: boolean;
  hasVcChange: boolean;
  potentialFlavors: InterestGroupConditionVariant[];
}

export function resolveCountryInterestGroupTabs(
  country: CountryRecord,
  byInterestGroup: ReadonlyMap<string, InterestGroupRecord>,
  siteId: SiteId,
): ResolvedCountryIgTab[] {
  const byKey = new Map<string, CountryInterestGroupEntry>();
  for (const entry of country.interestGroups || []) {
    if (entry?.key) byKey.set(entry.key, entry);
  }
  const orderedKeys = [...COUNTRY_INTEREST_GROUP_ORDER];
  for (const k of byKey.keys()) {
    if (!orderedKeys.includes(k)) orderedKeys.push(k);
  }

  return orderedKeys.map((key) => {
    const countryEntry = byKey.get(key) || null;
    const baseRecord = byInterestGroup.get(key) || null;
    const activeFlavorKey = countryEntry?.display_name?.is_flavored
      ? countryEntry.display_name.key || ""
      : "";
    const candidates = [
      ...(baseRecord?.potential_flavors || []),
      ...(baseRecord?.condition_variants || []),
      ...(baseRecord?.flavor_variants || []),
    ];
    const seenKeys = new Set<string>();
    const potentialFlavors: InterestGroupConditionVariant[] = [];
    for (const v of candidates) {
      if (!v?.key || v.key === activeFlavorKey || seenKeys.has(v.key)) continue;
      const tags = v.country_tags || v.countryTags || [];
      if (tags.includes(country.tag)) {
        seenKeys.add(v.key);
        potentialFlavors.push(v);
      }
    }

    // Mod-change attribution rule (AGENTS.md): the badge on a country's IG tab may only reflect the
    // country-specific IG entry itself. A mod editing the global interest-group definition (baseRecord)
    // must NOT bubble into every country's tab.
    const mc = siteId !== "vic3" ? normalizeModChange(countryEntry, siteId) : null;

    return {
      key,
      countryEntry,
      baseRecord,
      hasStartingFlavor: Boolean(countryEntry?.display_name?.is_flavored),
      hasVcChange: Boolean(mc),
      potentialFlavors,
    };
  });
}

// ============================================================================
// Country Starting Resource Aggregation (reuses region-resource-engine)
// ============================================================================

export interface CountryResourceEntry {
  key: string;
  amount: number;
  discoveredAmount?: number;
  undiscoveredAmount?: number;
}

export interface CountryResourceSummary {
  stateCount: number;
  population: number;
  arableLand: number;
  splitResourceExcluded: boolean;
  cappedResources: CountryResourceEntry[];
  discoverableResources: CountryResourceEntry[];
  arableResources: Array<{ key: string; stateCount: number }>;
}

export function summarizeCountryStartingResources(
  country: CountryRecord,
  byStateRegion: ReadonlyMap<string, StateRegionRecord>,
): CountryResourceSummary {
  const stateKeys = getCountryStartingStateKeys(country);
  let stateCount = 0;
  let population = 0;
  let arableLand = 0;
  let splitResourceExcluded = false;

  const cappedMap = new Map<string, CountryResourceEntry>();
  const discoverableMap = new Map<string, CountryResourceEntry>();
  const arableMap = new Map<string, number>();

  for (const key of stateKeys) {
    const state = byStateRegion.get(key);
    if (!state || isSeaStateRegion(state)) continue;
    stateCount += 1;
    population += getStatePopulationForOwner(state, country.tag);

    const owners = state.starting_owners || [];
    if (owners.length > 1) {
      splitResourceExcluded = true;
    }

    const resSummary = summarizeStateResources(state);
    arableLand += resSummary.arableLand;

    for (const [resKey, br] of Object.entries(resSummary.resources)) {
      if (br.capped > 0) {
        const prev = cappedMap.get(resKey);
        if (prev) prev.amount += br.capped;
        else cappedMap.set(resKey, { key: resKey, amount: br.capped });
      }
      if (br.discovered > 0 || br.undiscovered > 0) {
        const discTotal = br.discovered + br.undiscovered;
        const prev = discoverableMap.get(resKey);
        if (prev) {
          prev.amount += discTotal;
          prev.discoveredAmount = (prev.discoveredAmount || 0) + br.discovered;
          prev.undiscoveredAmount = (prev.undiscoveredAmount || 0) + br.undiscovered;
        } else {
          discoverableMap.set(resKey, {
            key: resKey,
            amount: discTotal,
            discoveredAmount: br.discovered,
            undiscoveredAmount: br.undiscovered,
          });
        }
      }
    }

    for (const ar of state.arable_resources || []) {
      const arKey = typeof ar === "string" ? ar : ar?.key || "";
      if (arKey) arableMap.set(arKey, (arableMap.get(arKey) || 0) + 1);
    }
  }

  return {
    stateCount,
    population,
    arableLand,
    splitResourceExcluded,
    cappedResources: [...cappedMap.values()].sort((a, b) => b.amount - a.amount || a.key.localeCompare(b.key)),
    discoverableResources: [...discoverableMap.values()].sort(
      (a, b) => b.amount - a.amount || a.key.localeCompare(b.key),
    ),
    arableResources: [...arableMap.entries()]
      .map(([key, count]) => ({ key, stateCount: count }))
      .sort((a, b) => b.stateCount - a.stateCount || a.key.localeCompare(b.key)),
  };
}
