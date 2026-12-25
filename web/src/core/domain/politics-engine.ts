import { isChineseLocale } from "../locales-config";
import {
  entityText,
  fileBaseName,
  lawIconUrl,
  localizedCompare,
  translate,
  type I18nRuntime,
  tLocale,
  pickBilingualText,
  resolveKnownGameDefine,
} from "../i18n";
import { normalizeModChange } from "../site-manifest";
import type {
  CountryRecord,
  GeographicRegionRecord,
  IdeologyLawStanceEntry,
  IdeologyRecord,
  IdeologyUnlockSourceEntry,
  InterestGroupConditionVariant,
  InterestGroupPopAttractionEntry,
  InterestGroupRecord,
  InterestGroupTraitRecord,
  InterestGroupVariantRule,
  LawGroupRecord,
  LawRecord,
  Locale,
  PartyNameVariantRecord,
  PartyRecord,
  SiteId,
} from "../types";
import {
  getIgTraitSlotKey,
  sortIgTraitsForCountry,
  type IgTraitSlotKey,
} from "./country-engine";

// ============================================================================
// Shared Localization / Icon Helpers
// ============================================================================

const HARVEST_CONDITION_NAMES: Record<string, [string, string]> = {
  drought: ["干旱", "Drought"],
  flood: ["洪水", "Flood"],
  frost: ["霜冻", "Frost"],
  wildfire: ["野火", "Wildfire"],
  hailstorm: ["雹暴", "Hailstorm"],
  locust_swarm: ["蝗群", "Locust Swarm"],
  heatwave: ["热浪", "Heatwave"],
  disease_outbreak: ["疫病爆发", "Disease Outbreak"],
  extreme_winds: ["强风", "Extreme Winds"],
  torrential_rains: ["暴雨", "Torrential Rains"],
  pollinator_surge: ["授粉昆虫激增", "Pollinator Surge"],
  optimal_sunlight: ["阳光极佳", "Optimal Sunlight"],
  moderate_rainfall: ["降雨适中", "Moderate Rainfall"],
  tsunami: ["海啸", "Tsunami"],
  earthquake: ["地震", "Earthquake"],
};

function humanizeLocKey(key: string, titleCase: boolean): string {
  const words = String(key || "")
    .replace(/[_:.]+/g, " ")
    .trim();
  if (!titleCase) return words.toLocaleLowerCase();
  return words.replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase());
}

export interface TextCleanLookup {
  byInterestGroup?: ReadonlyMap<string, InterestGroupRecord>;
  byIdeology?: ReadonlyMap<string, IdeologyRecord>;
  byLaw?: ReadonlyMap<string, LawRecord>;
  byTechnology?: ReadonlyMap<string, { key: string; loc?: Record<string, string | undefined> }>;
  byBuilding?: ReadonlyMap<string, { key: string; loc?: Record<string, string | undefined> }>;
  byGood?: ReadonlyMap<string, { key: string; loc?: Record<string, string | undefined> }>;
}

/**
 * Cleans Victoria 3 localization markup (#tags#, [Concept(...)], $refs$, @icons!, [Nbsp])
 * into clean human-readable prose while resolving known game entity names.
 */
export function cleanGameDescriptionText(
  raw: string | null | undefined,
  i18n: I18nRuntime,
  lookup?: TextCleanLookup,
): string {
  const isEn = !isChineseLocale(i18n.locale);
  const resolveRef = (rawKey: string): string => {
    const k = String(rawKey || "").replace(/^\$|\$$/g, "");
    if (!k) return "";
    const entity =
      lookup?.byBuilding?.get(k) ||
      lookup?.byGood?.get(k) ||
      lookup?.byInterestGroup?.get(k) ||
      lookup?.byIdeology?.get(k) ||
      lookup?.byLaw?.get(k) ||
      lookup?.byTechnology?.get(k);
    if (entity) return entityText(i18n, entity, "name", k);
    if (i18n.dataMessages[k]) return i18n.dataMessages[k];
    if (k.startsWith("concept_")) {
      const stripped = k.slice("concept_".length);
      return i18n.dataMessages[k] || humanizeLocKey(stripped, false);
    }
    if (k.startsWith("ship_group_")) return humanizeLocKey(k.slice("ship_group_".length), true);
    if (k.startsWith("ig_variant_")) return humanizeLocKey(k.slice("ig_variant_".length), true);
    return humanizeLocKey(k, true);
  };

  const cleaned = String(raw || "")
    .replace(/\\_/g, "_")
    .replace(
      /\[GetDefine\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\)(?:\|([^\]]+))?\]/g,
      (_, group: string, key: string, fmt?: string) =>
        resolveKnownGameDefine(group, key, fmt) ??
        tLocale(i18n.locale, "v2.ui.b081c61d", "[Game runtime value: {v0}.{v1}]", { v0: group, v1: key }),
    )
    .replace(
      /\[GetStaticModifier\(\s*['"]([^'"]+)['"]\s*\)\.GetDesc\]/g,
      (_, key: string) =>
        tLocale(i18n.locale, "v2.ui.8e49c3e6", "[Modifier evaluated in game: {v0}]", { v0: humanizeLocKey(key, false) }),
    )
    .replace(/@([A-Za-z0-9_]+)!/g, (_, key: string) => {
      const aliases: Record<string, string> = {
        aut: "authority",
        inf: "influence",
        bur: "bureaucracy",
      };
      return ` ${resolveRef(`concept_${aliases[key] || key}`)} `;
    })
    .replace(/\[GetHarvestConditionType\(\s*['"]([A-Za-z0-9_]+)['"]\s*\)\.GetName\]/g, (_, key: string) =>
      HARVEST_CONDITION_NAMES[key]?.[isEn ? 1 : 0] || humanizeLocKey(key, true),
    )
    .replace(/\[THIS\.GetCountry\.GetName(?:NoFormatting)?\]/gi, tLocale(i18n.locale, "v2.ui.33b10f31", "Target country"))
    .replace(
      /\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetAdjective(?:NoFormatting)?\]/gi,
      tLocale(i18n.locale, "v2.ui.382abf72", "this country's"),
    )
    .replace(
      /\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetName(?:NoFormatting)?\]/gi,
      tLocale(i18n.locale, "v2.ui.507e055b", "this country"),
    )
    .replace(/\[Concept\(\s*'([^']+)'\s*,\s*'([^']+)'\s*\)\]/gi, (_, conceptKey: string, displayKey: string) =>
      resolveRef(displayKey.replace(/^\$|\$$/g, "") || conceptKey),
    )
    .replace(/\[Nbsp\]/gi, " ")
    .replace(/\[(concept_[A-Za-z0-9_]+)\]/gi, (_, key: string) => resolveRef(key))
    .replace(/\$([A-Za-z0-9_:.]+)(?:\|[^$]+)?\$/g, (_, key: string) => resolveRef(key))
    .replace(/#!/g, "")
    .replace(/#[A-Za-z0-9_]+(?::\d+)?\s*/g, "")
    .replace(/#$/g, "")
    .replace(/@[A-Za-z0-9_]+!|!(?=[\p{L},.;:，。；：])|!+$/gu, (match) => (match.startsWith("@") ? match : ""))
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return isEn ? cleaned.replace(/[\u2018\u2019]/g, "'") : cleaned;
}

/**
 * Extracts a concise game-relative source file path (e.g. `common/interest_groups/00_landowners.txt`
 * or `common/history/countries/aus - austria.txt`) from an exported absolute path.
 */
export function formatGameSourcePath(rawPath?: string | null): string {
  const norm = String(rawPath || "").replace(/\\/g, "/").trim();
  if (!norm) return "";
  const lower = norm.toLowerCase();
  const gameIdx = lower.lastIndexOf("/game/");
  if (gameIdx >= 0) {
    return norm.slice(gameIdx + "/game/".length);
  }
  const match = norm.match(/(?:^|\/)((?:common|events|localization|gui|gfx)\/[^/].*)$/i);
  if (match?.[1]) return match[1];
  return fileBaseName(norm);
}

export function resolveIdeologyIconUrl(icon?: string | null, siteId: SiteId = "vic3"): string {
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

export function resolvePartyIconUrl(
  icon?: { site_path?: string; source?: string } | string | null,
): string {
  const raw = typeof icon === "string" ? icon : icon?.site_path || icon?.source || "";
  const base = fileBaseName(raw);
  if (!base) return "";
  const replaced = base.replace(/\.(dds|png|tga)$/i, ".webp");
  return `/assets/political-parties/${encodeURIComponent(replaced)}`;
}

export function resolveLawIconUrl(icon?: string | null, siteId: SiteId = "vic3"): string {
  return lawIconUrl(icon, siteId);
}

// ============================================================================
// 1. INTEREST GROUPS DOMAIN ENGINE
// ============================================================================

export const INTEREST_GROUP_BOARD_ORDER: readonly string[] = [
  "ig_landowners",
  "ig_petty_bourgeoisie",
  "ig_devout",
  "ig_rural_folk",
  "ig_intelligentsia",
  "ig_industrialists",
  "ig_armed_forces",
  "ig_trade_unions",
];

export interface IgPalette {
  standard: string;
  background: string;
  text: string;
}

export const INTEREST_GROUP_PALETTE: Record<string, IgPalette> = {
  ig_landowners: { standard: "#7B7BC4", background: "#1B1B2C", text: "#C8C8F2" },
  ig_petty_bourgeoisie: { standard: "#7866D9", background: "#120E30", text: "#CFC6F7" },
  ig_devout: { standard: "#4FAFB8", background: "#132B2D", text: "#A3DDE2" },
  ig_rural_folk: { standard: "#4FA682", background: "#11261E", text: "#9ED9BF" },
  ig_intelligentsia: { standard: "#E49A2A", background: "#392303", text: "#F5C97B" },
  ig_industrialists: { standard: "#E4864F", background: "#391E0E", text: "#F5BC98" },
  ig_armed_forces: { standard: "#9A7A70", background: "#1D1513", text: "#E0CCB6" },
  ig_trade_unions: { standard: "#C45252", background: "#270C0C", text: "#F0B6B6" },
};

export function getInterestGroupPalette(group: InterestGroupRecord | null | undefined): IgPalette {
  if (!group) {
    return { standard: "var(--vic-accent)", background: "var(--vic-bg-card)", text: "var(--vic-accent)" };
  }
  return (
    INTEREST_GROUP_PALETTE[group.key] || {
      standard: group.color?.hex || "var(--vic-accent)",
      background: "var(--vic-bg-card)",
      text: group.color?.hex || "var(--vic-accent)",
    }
  );
}

const COUNTRY_TIER_ORDER = [
  "hegemony",
  "empire",
  "kingdom",
  "grand_principality",
  "principality",
  "city_state",
];

const IG_CONDITION_FLAVOR_DEF: Record<string, { nameZh: string; nameEn: string; order: number }> = {
  "ig_armed_forces:latin_spanish": {
    nameZh: "军队（加勒比、加利福尼亚）",
    nameEn: "Armed Forces (Caribbean & California)",
    order: 10,
  },
  "ig_armed_forces:caudillo_cultures": {
    nameZh: "军队（普拉塔/南安第斯/北安第斯/中美/墨西哥）",
    nameEn: "Armed Forces (Platinean / Andean / Central American / Mexican)",
    order: 20,
  },
  "ig_landowners:latin_spanish": {
    nameZh: "地主（拉美西语）",
    nameEn: "Landowners (Hispanic Latin America)",
    order: 10,
  },
  "ig_landowners:boer": {
    nameZh: "地主（布尔）",
    nameEn: "Landowners (Boer)",
    order: 20,
  },
  "ig_landowners:polish": {
    nameZh: "地主（波兰）",
    nameEn: "Landowners (Polish)",
    order: 30,
  },
  "ig_intelligentsia:constitutionalists": {
    nameZh: "知识分子（立宪派）",
    nameEn: "Intelligentsia (Constitutionalists)",
    order: 10,
  },
  "ig_industrialists:colonial": {
    nameZh: "实业家（殖民）",
    nameEn: "Industrialists (Colonial)",
    order: 10,
  },
  "ig_petty_bourgeoisie:mercantile": {
    nameZh: "小市民（重商派）",
    nameEn: "Petite Bourgeoisie (Mercantile)",
    order: 10,
  },
};

const ARMED_FORCES_CAUDILLO_CULTURES = new Set([
  "platinean",
  "south_andean",
  "north_andean",
  "central_american",
  "mexican",
]);

const IG_COUNTRY_VARIANT_DEF: Record<
  string,
  { nameKey: string; order: number; conditionVariant?: string }
> = {
  "ig_armed_forces:ig_trait_el_buen_jefe|ig_trait_materiel_waste|ig_trait_veteran_consultation:ideology_caudillismo|ideology_jingoist|ideology_loyalist|ideology_patriotic":
    { nameKey: "interestGroup.variant.armedForces.latinSpanish", order: 10, conditionVariant: "caudillo_cultures" },
  "ig_armed_forces:ig_trait_clube_militar|ig_trait_coronelismo|ig_trait_el_buen_jefe:ideology_jingoist|ideology_loyalist|ideology_patriotic":
    { nameKey: "interestGroup.variant.armedForces.brazilSpain", order: 20 },
  "ig_armed_forces:ig_trait_do_his_duty|ig_trait_heart_of_oak|ig_trait_refuse_imperialism:ideology_jingoist|ideology_loyalist|ideology_patriotic":
    { nameKey: "interestGroup.variant.armedForces.englandBritain", order: 30 },
  "ig_armed_forces:ig_trait_elan_vital|ig_trait_materiel_waste|ig_trait_veteran_consultation:ideology_jingoist|ideology_loyalist|ideology_patriotic":
    { nameKey: "interestGroup.variant.armedForces.franceParisCommune", order: 40 },
  "ig_armed_forces:ig_trait_army_hasastate|ig_trait_ironcross|ig_trait_shadow_government:ideology_jingoist|ideology_loyalist|ideology_patriotic":
    { nameKey: "interestGroup.variant.armedForces.northGermanGermany", order: 50 },
  "ig_armed_forces:ig_trait_loyal_to_nations|ig_trait_mountain_hunter|ig_trait_unavis:ideology_jingoist|ideology_loyalist|ideology_patriotic":
    { nameKey: "interestGroup.variant.armedForces.italy", order: 60 },
  "ig_industrialists:ig_trait_chinese_boycott|ig_trait_government_cooperation|ig_trait_national_industry:ideology_individualist|ideology_laissez_faire|ideology_plutocratic":
    { nameKey: "interestGroup.variant.industrialists.china", order: 10 },
  "ig_industrialists:ig_trait_made_in_germany|ig_trait_national_enterprise|ig_trait_tax_avoidance:ideology_economic_statism|ideology_individualist|ideology_plutocratic":
    { nameKey: "interestGroup.variant.industrialists.german", order: 20 },
  "ig_industrialists:ig_trait_free_trade_policy|ig_trait_technological_laziness|ig_trait_textile_monopoly:ideology_british_capitalism|ideology_laissez_faire|ideology_malthusian":
    { nameKey: "interestGroup.variant.industrialists.englandBritain", order: 30 },
  "ig_industrialists:ig_shipping_magnates|ig_trait_job_creators|ig_trait_tax_avoidance:ideology_individualist|ideology_laissez_faire|ideology_plutocratic":
    { nameKey: "interestGroup.variant.industrialists.greeceNorway", order: 40 },
  "ig_industrialists:ig_trait_engines_of_risorgimento|ig_trait_land_of_chimneys|ig_trait_tax_avoidance:ideology_individualist|ideology_laissez_faire|ideology_plutocratic":
    { nameKey: "interestGroup.variant.industrialists.italy", order: 50 },
  "ig_industrialists:ig_trait_capital_in_chains|ig_trait_forges_of_tigris|ig_trait_modernists_of_sublime:ideology_individualist|ideology_laissez_faire|ideology_plutocratic":
    { nameKey: "interestGroup.variant.industrialists.turkeyRome", order: 60 },
  "ig_intelligentsia:ig_trait_avant_garde|ig_trait_propagandists|ig_trait_social_criticism:ideology_anti_clerical|ideology_anti_slavery|ideology_constitutionalist|ideology_liberal":
    { nameKey: "interestGroup.variant.intelligentsia.constitutionalists", order: 5, conditionVariant: "constitutionalists" },
  "ig_intelligentsia:ig_trait_leopoldina|ig_trait_rationalismus|ig_trait_revolutionsfuhrer:ideology_anti_clerical|ideology_anti_slavery|ideology_constitutionalist|ideology_liberal":
    { nameKey: "interestGroup.variant.intelligentsia.germanConstitutionalists", order: 20 },
  "ig_intelligentsia:ig_trait_leopoldina|ig_trait_rationalismus|ig_trait_revolutionsfuhrer:ideology_anti_clerical|ideology_anti_slavery|ideology_liberal|ideology_republican":
    { nameKey: "interestGroup.variant.intelligentsia.german", order: 10 },
  "ig_intelligentsia:ig_trait_crisis_of_language|ig_trait_liberal_sovereignty|ig_trait_popular_writers:ideology_anti_clerical|ideology_anti_slavery|ideology_constitutionalist|ideology_liberal":
    { nameKey: "interestGroup.variant.intelligentsia.belgiumNetherlands", order: 30 },
  "ig_intelligentsia:ig_trait_camicie_rosse|ig_trait_realists|ig_trait_risorgimento:ideology_anti_clerical|ideology_anti_slavery|ideology_liberal|ideology_republican":
    { nameKey: "interestGroup.variant.intelligentsia.italy", order: 40 },
  "ig_landowners:ig_trait_benevolence_and_righteousness|ig_trait_local_emperor|ig_trait_wise_ruler:ideology_hierarchic|ideology_paternalistic|ideology_patriarchal":
    { nameKey: "interestGroup.variant.landowners.hanCulture", order: 10 },
  "ig_landowners:ig_trait_adm_expert|ig_trait_bad_boyars|ig_trait_owner_of_land:ideology_hierarchic|ideology_paternalistic|ideology_patriarchal":
    { nameKey: "interestGroup.variant.landowners.russian", order: 20 },
  "ig_landowners:ig_trait_family_ties|ig_trait_noble_privileges|ig_trait_noblesse_oblige:ideology_german_nobles|ideology_paternalistic|ideology_patriarchal":
    { nameKey: "interestGroup.variant.landowners.german", order: 30 },
  "ig_landowners:ig_trait_family_ties|ig_trait_noble_privileges|ig_trait_patrician_philanthropy:ideology_hierarchic|ideology_paternalistic|ideology_patriarchal":
    { nameKey: "interestGroup.variant.landowners.yankee", order: 40 },
  "ig_landowners:ig_trait_junkerdom|ig_trait_offizierskorps|ig_trait_reactionary_enthusiasm:ideology_german_nobles|ideology_paternalistic|ideology_patriarchal":
    { nameKey: "interestGroup.variant.landowners.northGermanGermany", order: 50 },
  "ig_petty_bourgeoisie:ig_trait_middle_managers|ig_trait_treasury_bonds|ig_trait_xenophobia:ideology_meritocratic|ideology_modernizer|ideology_patriotic":
    { nameKey: "interestGroup.variant.pettyBourgeoisie.southAsian", order: 10 },
  "ig_petty_bourgeoisie:ig_trait_conning_commoner|ig_trait_following_its_natural|ig_trait_pragmatism:ideology_meritocratic|ideology_patriotic|ideology_reactionary":
    { nameKey: "interestGroup.variant.pettyBourgeoisie.china", order: 20 },
  "ig_petty_bourgeoisie:ig_trait_master_of_city|ig_trait_rus_westernlism|ig_trait_spread_of_dissent:ideology_meritocratic|ideology_patriotic|ideology_reactionary":
    { nameKey: "interestGroup.variant.pettyBourgeoisie.russian", order: 30 },
  "ig_petty_bourgeoisie:ig_trait_municipality|ig_trait_patriot|ig_trait_xenophobia:ideology_meritocratic|ideology_patriotic|ideology_reactionary":
    { nameKey: "interestGroup.variant.pettyBourgeoisie.belgiumNetherlands", order: 40 },
  "ig_petty_bourgeoisie:ig_trait_civic_watchmen|ig_trait_people_of_procedure|ig_trait_stabbed_in_the_back:ideology_meritocratic|ideology_reactionary|ideology_revivalism":
    { nameKey: "interestGroup.variant.pettyBourgeoisie.italy", order: 50 },
  "ig_rural_folk:ig_trait_catch_a_fire|ig_trait_peaceful_times|ig_trait_rule_of_etiquette:ideology_agrarian|ideology_isolationist|ideology_particularist":
    { nameKey: "interestGroup.variant.ruralFolk.china", order: 10 },
  "ig_rural_folk:ig_trait_efficient_cultivation|ig_trait_old_ways|ig_trait_urban_suppliers:ideology_agrarian|ideology_isolationist|ideology_particularist":
    { nameKey: "interestGroup.variant.ruralFolk.lowCountries", order: 20 },
  "ig_trade_unions:ig_trait_worker_forces|ig_trait_worker_revolution|ig_trait_worker_soviet:ideology_anti_slavery|ideology_egalitarian|ideology_populist|ideology_proletarian":
    { nameKey: "interestGroup.variant.tradeUnions.russian", order: 10 },
  "ig_trade_unions:ig_trait_organize_strike|ig_trait_rigorous_work|ig_trait_social_justice:ideology_anti_slavery|ideology_egalitarian|ideology_populist|ideology_proletarian":
    { nameKey: "interestGroup.variant.tradeUnions.german", order: 20 },
  "ig_trade_unions:ig_trait_labor_value|ig_trait_work_to_rule|ig_trait_workers_community:ideology_anti_slavery|ideology_egalitarian|ideology_populist|ideology_proletarian":
    { nameKey: "interestGroup.variant.tradeUnions.englandBritain", order: 30 },
  "ig_landowners:ig_trait_family_ties|ig_trait_noble_privileges|ig_trait_wiener_walzer:ideology_hierarchic|ideology_paternalistic|ideology_patriarchal":
    { nameKey: "interestGroup.variant.landowners.austria", order: 60 },
  "ig_landowners:ig_trait_fazenda_ibicaba|ig_trait_latifundios|ig_trait_noble_privileges:ideology_hierarchic|ideology_paternalistic|ideology_patriarchal":
    { nameKey: "interestGroup.variant.landowners.brazil", order: 70 },
  "ig_landowners:ig_trait_family_ties|ig_trait_noble_privileges|ig_trait_patrician_philanthropy:ideology_hierarchic|ideology_patriarchal|ideology_republican_paternalistic":
    { nameKey: "interestGroup.variant.landowners.california", order: 80 },
  "ig_landowners:ig_trait_family_ties|ig_trait_noble_privileges|ig_trait_noblesse_oblige:ideology_hierarchic|ideology_patriarchal|ideology_republican_paternalistic":
    { nameKey: "interestGroup.variant.landowners.latinAmericaBoer", order: 90 },
  "ig_landowners:ig_trait_family_ties|ig_trait_junkerdom|ig_trait_noble_privileges:ideology_hierarchic|ideology_paternalistic|ideology_patriarchal":
    { nameKey: "interestGroup.variant.landowners.germanyNorthGermanFederation", order: 100 },
  "ig_landowners:ig_trait_family_ties|ig_trait_noble_privileges|ig_trait_noblesse_oblige:ideology_hierarchic|ideology_magnatial|ideology_patriarchal":
    { nameKey: "interestGroup.variant.landowners.polish", order: 110 },
  "ig_landowners:ig_trait_family_ties|ig_trait_noble_privileges|ig_trait_noblesse_oblige:ideology_carlist_ig|ideology_hierarchic|ideology_patriarchal":
    { nameKey: "interestGroup.variant.landowners.carlistSpain", order: 120 },
  "ig_trade_unions:ig_trait_bourse_du_travail|ig_trait_industrial_organizers|ig_trait_work_to_rule:ideology_anti_slavery|ideology_egalitarian|ideology_populist|ideology_proletarian":
    { nameKey: "interestGroup.variant.tradeUnions.france", order: 40 },
  "ig_armed_forces:ig_trait_clube_militar|ig_trait_coronelismo|ig_trait_patriotic_fervor:ideology_jingoist|ideology_loyalist|ideology_patriotic":
    { nameKey: "interestGroup.variant.armedForces.brazil", order: 70 },
  "ig_armed_forces:ig_trait_newly_created_army|ig_trait_parochial_leadership|ig_trait_self_strengthening:ideology_jingoist|ideology_loyalist|ideology_patriotic":
    { nameKey: "interestGroup.variant.armedForces.china", order: 80 },
  "ig_armed_forces:ig_trait_el_buen_jefe|ig_trait_materiel_waste|ig_trait_veteran_consultation:ideology_jingoist|ideology_loyalist|ideology_patriotic":
    { nameKey: "interestGroup.variant.armedForces.spanishLatinAmerica", order: 90 },
  "ig_devout:ig_trait_the_best_revenge|ig_trait_traditsye|ig_trait_yeshivot:ideology_moralist|ideology_patriarchal|ideology_pious":
    { nameKey: "interestGroup.variant.devout.judaism", order: 10 },
  "ig_industrialists:ig_trait_engines_of_progress|ig_trait_job_creators|ig_trait_tax_avoidance:ideology_colonialist|ideology_individualist|ideology_plutocratic":
    { nameKey: "interestGroup.variant.industrialists.colonialCompanies", order: 70 },
  "ig_industrialists:ig_trait_job_creators|ig_trait_tax_avoidance|ig_trait_the_goods_must_flow:ideology_individualist|ideology_laissez_faire|ideology_plutocratic":
    { nameKey: "interestGroup.variant.industrialists.brazil", order: 80 },
  "ig_industrialists:ig_trait_engines_of_progress|ig_trait_tax_avoidance|ig_trait_ventilate_unify_beautify:ideology_individualist|ideology_laissez_faire|ideology_plutocratic":
    { nameKey: "interestGroup.variant.industrialists.france", order: 90 },
  "ig_industrialists:ig_trait_engines_of_progress|ig_trait_kommerskollegium|ig_trait_tax_avoidance:ideology_individualist|ideology_laissez_faire|ideology_plutocratic":
    { nameKey: "interestGroup.variant.industrialists.sweden", order: 100 },
  "ig_rural_folk:ig_trait_nucleos_coloniais|ig_trait_old_ways|ig_trait_plantation_work:ideology_agrarian|ideology_isolationist|ideology_particularist":
    { nameKey: "interestGroup.variant.ruralFolk.brazil", order: 30 },
  "ig_rural_folk:ig_trait_honest_work|ig_trait_obshchina|ig_trait_old_ways:ideology_agrarian|ideology_isolationist|ideology_particularist":
    { nameKey: "interestGroup.variant.ruralFolk.russia", order: 40 },
  "ig_petty_bourgeoisie:ig_trait_effendi|ig_trait_treasury_bonds|ig_trait_xenophobia:ideology_meritocratic|ideology_patriotic|ideology_reactionary":
    { nameKey: "interestGroup.variant.pettyBourgeoisie.egypt", order: 60 },
  "ig_petty_bourgeoisie:ig_trait_haute_finance|ig_trait_master_of_the_house|ig_trait_xenophobia:ideology_meritocratic|ideology_patriotic|ideology_reactionary":
    { nameKey: "interestGroup.variant.pettyBourgeoisie.france", order: 70 },
  "ig_petty_bourgeoisie:ig_trait_bah_humbug|ig_trait_civil_service|ig_trait_old_lady_of_threadneedle_street:ideology_meritocratic|ideology_patriotic|ideology_reactionary":
    { nameKey: "interestGroup.variant.pettyBourgeoisie.greatBritain", order: 80 },
  "ig_petty_bourgeoisie:ig_trait_middle_managers|ig_trait_treasury_bonds|ig_trait_xenophobia:ideology_cartist|ideology_patriotic|ideology_reactionary":
    { nameKey: "interestGroup.variant.pettyBourgeoisie.portugal", order: 90 },
  "ig_petty_bourgeoisie:ig_trait_bergsbrukens_valdistrikten|ig_trait_treasury_bonds|ig_trait_xenophobia:ideology_meritocratic|ideology_patriotic|ideology_reactionary":
    { nameKey: "interestGroup.variant.pettyBourgeoisie.sweden", order: 100 },
  "ig_petty_bourgeoisie:ig_trait_effendi|ig_trait_reorganization|ig_trait_xenophobia:ideology_meritocratic|ideology_patriotic|ideology_reactionary":
    { nameKey: "interestGroup.variant.pettyBourgeoisie.turkey", order: 110 },
  "ig_intelligentsia:ig_trait_avant_garde|ig_trait_bachareis|ig_trait_brasilidade|ig_trait_propagandists|ig_trait_social_criticism:ideology_anti_clerical|ideology_anti_slavery|ideology_constitutionalist|ideology_liberal":
    { nameKey: "interestGroup.variant.intelligentsia.brazil", order: 50 },
  "ig_intelligentsia:ig_trait_avant_garde|ig_trait_les_beaux_arts|ig_trait_social_criticism:ideology_anti_clerical|ideology_anti_slavery|ideology_liberal|ideology_republican":
    { nameKey: "interestGroup.variant.intelligentsia.france", order: 60 },
  "ig_intelligentsia:ig_trait_avant_garde|ig_trait_propagandists|ig_trait_social_criticism:ideology_anti_slavery|ideology_liberal|ideology_republican":
    { nameKey: "interestGroup.variant.intelligentsia.rome", order: 70 },
  "ig_intelligentsia:ig_trait_avant_garde|ig_trait_crisis_of_identity|ig_trait_propagandists:ideology_anti_clerical|ideology_anti_slavery|ideology_liberal|ideology_republican":
    { nameKey: "interestGroup.variant.intelligentsia.russiaTurkey", order: 80 },
};

export const IG_DEVOUT_RELIGION_ORDER: readonly string[] = [
  "oriental_orthodox",
  "orthodox",
  "catholic",
  "protestant",
  "sunni",
  "shiite",
  "ibadi",
  "jewish",
  "mahayana",
  "gelugpa",
  "theravada",
  "hindu",
  "confucian",
  "shinto",
  "animist",
  "sikh",
];

const IG_DEVOUT_RELIGION_MAP: Record<string, string> = {
  jewish: "jewish",
  animist: "animist",
  ig_oriental_orthodox_church: "oriental_orthodox",
  ig_orthodox_church: "orthodox",
  ig_catholic_church: "catholic",
  ig_roman_curia: "catholic",
  ig_anglican_church: "protestant",
  ig_church_of_denmark: "protestant",
  ig_church_of_norway: "protestant",
  ig_church_of_finland: "protestant",
  ig_church_of_sweden: "protestant",
  ig_evangelicals: "protestant",
  ig_evangelical_church: "protestant",
  ig_christian_missionaries: "protestant",
  ig_london_missionary_society: "protestant",
  ig_taiping_god_worshippers: "protestant",
  ig_sunni_madrasahs: "sunni",
  ig_sunni_madrasahs_turkey: "sunni",
  ig_shia_madrasahs: "shiite",
  ig_ibadi_madrasahs: "ibadi",
  ig_hindu_priesthood: "hindu",
  ig_confucian: "confucian",
  ig_shinto_monks: "shinto",
  ig_jisha: "mahayana",
  ig_theravada_monks: "theravada",
  ig_vajrayana_monks: "gelugpa",
  ig_granthis: "sikh",
};

const IG_DEVOUT_RELIGION_ICON: Record<string, string> = {
  oriental_orthodox: "coptic",
  orthodox: "orthodox",
  catholic: "catholic",
  protestant: "protestant",
  sunni: "sunni",
  shiite: "shiite",
  ibadi: "ibadi",
  jewish: "jewish",
  mahayana: "mahayana",
  gelugpa: "gelugpa",
  theravada: "theravada",
  hindu: "hindu",
  confucian: "confucianism",
  shinto: "shinto",
  animist: "animist",
  sikh: "sikh",
  atheist: "atheist",
};

const IG_DEVOUT_RELIGION_NAMES_ZH: Record<string, string> = {
  oriental_orthodox: "东方正统教会",
  orthodox: "东正教",
  catholic: "天主教",
  protestant: "新教",
  sunni: "逊尼派",
  shiite: "什叶派",
  ibadi: "伊巴德派",
  jewish: "犹太教",
  mahayana: "大乘佛教",
  gelugpa: "格鲁派",
  theravada: "上座部佛教",
  hindu: "印度教",
  confucian: "儒教",
  shinto: "神道教",
  animist: "泛灵论",
  sikh: "锡克教",
};

export const IG_DEVOUT_RELIGION_GROUPS: ReadonlyArray<{
  key: string;
  nameKey: string;
  religions: readonly string[];
}> = [
  { key: "christian", nameKey: "religion.heritage.christian", religions: ["oriental_orthodox", "orthodox", "catholic", "protestant"] },
  { key: "islamic", nameKey: "religion.heritage.islamic", religions: ["sunni", "shiite", "ibadi"] },
  { key: "jewish", nameKey: "religion.heritage.jewish", religions: ["jewish"] },
  { key: "dharmic", nameKey: "religion.heritage.dharmic", religions: ["mahayana", "gelugpa", "theravada", "hindu", "sikh"] },
  { key: "taoic", nameKey: "religion.heritage.taoic", religions: ["confucian", "shinto"] },
  { key: "indigenous", nameKey: "religion.heritage.indigenous", religions: ["animist"] },
];

export const IG_DEVOUT_RELIGION_PARENT_GROUPS: ReadonlyArray<{
  key: string;
  nameKey: string;
  groups: readonly string[];
}> = [
  { key: "abrahamic", nameKey: "religion.group.abrahamic", groups: ["christian", "islamic", "jewish"] },
  { key: "eastern", nameKey: "religion.group.eastern", groups: ["dharmic", "taoic"] },
  { key: "naturalistic", nameKey: "religion.group.naturalistic", groups: ["indigenous"] },
];

export function getDevoutReligionKeyForVariant(variantKey: string): string {
  const k = String(variantKey || "");
  return IG_DEVOUT_RELIGION_MAP[k] || IG_DEVOUT_RELIGION_MAP[k.split(":", 1)[0]] || "";
}

export function getDevoutReligionIconUrl(religionKey: string): string {
  const icon = IG_DEVOUT_RELIGION_ICON[religionKey];
  return icon ? `/assets/event-icons/religion_icons/${encodeURIComponent(icon)}.webp` : "";
}

export function getDevoutReligionLabel(religionKey: string, i18n: I18nRuntime): string {
  return translate(i18n, `religion.name.${religionKey}`, IG_DEVOUT_RELIGION_NAMES_ZH[religionKey] || religionKey);
}

export type IgFlavorCategory = "base" | "religion" | "condition" | "country" | "scripted" | "named";

export interface ResolvedIgIdeologyRef {
  key: string;
  icon?: string;
  loc?: Record<string, string | undefined>;
}

export interface ResolvedIgVariant {
  key: string;
  name: string;
  countries: string[];
  countryTags: string[];
  rules: InterestGroupVariantRule[];
  traits: InterestGroupTraitRecord[];
  ideologies: ResolvedIgIdeologyRef[];
  addedIdeologies: ResolvedIgIdeologyRef[];
  removedIdeologies: ResolvedIgIdeologyRef[];
  category: IgFlavorCategory;
  religion: string;
  isBase: boolean;
  isPotential: boolean;
  isTraitOnly: boolean;
  isConditionVariant: boolean;
  triggerEventIds: string[];
  triggerEventTitle: string;
  triggerContentKind: string;
  triggerContentId: string;
  triggerContentTitle: string;
  triggerInterestGroupKey: string;
  triggerInterestGroupFlavorKey: string;
  triggerContentSources: NonNullable<InterestGroupConditionVariant["trigger_content_sources"]>;
}

function igTraitSignature(traits: Array<{ key?: string } | null | undefined> | undefined): string {
  return (traits || [])
    .map((t) => t?.key || "")
    .filter(Boolean)
    .sort()
    .join("|");
}

function igIdeologySignature(
  ideologies: Array<{ key?: string } | string | null | undefined> | undefined,
): string {
  return (ideologies || [])
    .map((item) => (typeof item === "string" ? item : item?.key || ""))
    .filter(Boolean)
    .sort()
    .join("|");
}

function igConditionSignature(condition?: unknown): string {
  return String(condition || "")
    .replace(/\s+/g, "")
    .toLowerCase();
}

function igRuleSignature(rule: InterestGroupVariantRule): string {
  const names = Array.isArray(rule.names)
    ? (rule.names as Array<{ key?: string }>).map((x) => x?.key || "")
    : [];
  const traits = Array.isArray(rule.traits)
    ? (rule.traits as Array<{ key?: string }>).map((x) => x?.key || "")
    : [];
  const added = Array.isArray(rule.added_ideologies)
    ? (rule.added_ideologies as Array<{ key?: string }>).map((x) => x?.key || "")
    : [];
  const removed = Array.isArray(rule.removed_ideologies)
    ? (rule.removed_ideologies as Array<{ key?: string }>).map((x) => x?.key || "")
    : [];
  return JSON.stringify({
    condition: typeof rule.condition_raw === "string" ? rule.condition_raw : rule.trigger_raw || "",
    names,
    traits,
    added,
    removed,
  });
}

function normalizeIdeologyRef(item: { key: string; icon?: string; loc?: Record<string, string | undefined> } | string): ResolvedIgIdeologyRef {
  return typeof item === "string" ? { key: item } : { key: item.key, icon: item.icon, loc: item.loc };
}

function sortCountryTagsByTier(
  tags: Iterable<string>,
  byTag: ReadonlyMap<string, CountryRecord>,
  i18n: I18nRuntime,
): string[] {
  const tierIdx = (tier?: string): number => {
    const idx = COUNTRY_TIER_ORDER.indexOf(String(tier || ""));
    return idx < 0 ? 99 : idx;
  };
  return [...new Set([...tags].filter(Boolean))].sort((a, b) => {
    const ca = byTag.get(a);
    const cb = byTag.get(b);
    return (
      tierIdx(ca?.tier) - tierIdx(cb?.tier) ||
      localizedCompare(
        ca ? entityText(i18n, ca, "name", a) : a,
        cb ? entityText(i18n, cb, "name", b) : b,
        i18n.locale,
      ) ||
      a.localeCompare(b)
    );
  });
}

function mergeFlavorTraitsWithBase(
  baseTraits: InterestGroupTraitRecord[] | undefined,
  variantTraits: InterestGroupTraitRecord[] | undefined,
): InterestGroupTraitRecord[] {
  const bySlot = new Map<IgTraitSlotKey, InterestGroupTraitRecord>();
  for (const trait of baseTraits || []) {
    const slot = getIgTraitSlotKey(trait);
    if (slot && !bySlot.has(slot)) bySlot.set(slot, trait);
  }
  for (const trait of variantTraits || []) {
    const slot = getIgTraitSlotKey(trait);
    if (slot) bySlot.set(slot, trait);
  }
  return sortIgTraitsForCountry([...bySlot.values()]).map((entry) => entry.trait);
}

/**
 * Full 2.x port of 1.x `interestGroupVariants(group)` with multi-site (Vanilla / VC) fidelity.
 * Aggregates starting flavored IGs, condition variants, Caudillo subdivision, trait-only country variants,
 * potential event/journal/decision variants, and disambiguates duplicate names (_2, _3...).
 */
export function buildInterestGroupVariants(
  group: InterestGroupRecord,
  options: {
    countries: readonly CountryRecord[];
    byTag: ReadonlyMap<string, CountryRecord>;
    byGeoRegion: ReadonlyMap<string, GeographicRegionRecord>;
    i18n: I18nRuntime;
    siteId: SiteId;
  },
): ResolvedIgVariant[] {
  const { countries, byTag, byGeoRegion, i18n, siteId } = options;
  const isVc = siteId === "victorian-century";
  const groupKey = group.key;
  const baseTraitSig = igTraitSignature(group.base_traits);
  const baseIdeologySig = igIdeologySignature(group.ideologies);

  interface MutableVariant {
    key: string;
    name: string;
    countries: Set<string>;
    countryTags: Set<string>;
    rules: Map<string, InterestGroupVariantRule>;
    traits: Map<string, InterestGroupTraitRecord>;
    ideologies: Map<string, ResolvedIgIdeologyRef>;
    addedIdeologies: Map<string, ResolvedIgIdeologyRef>;
    removedIdeologies: Map<string, ResolvedIgIdeologyRef>;
    isPotential: boolean;
    isTraitOnly: boolean;
    isConditionVariant: boolean;
    definitionKey: string;
    triggerEventIds: string[];
    triggerEventTitle: string;
    triggerContentKind: string;
    triggerContentId: string;
    triggerContentTitle: string;
    triggerInterestGroupKey: string;
    triggerInterestGroupFlavorKey: string;
    triggerContentSources: NonNullable<InterestGroupConditionVariant["trigger_content_sources"]>;
  }

  const variants = new Map<string, MutableVariant>();
  const flavoredDisplaySignatures = new Map<string, Set<string>>();
  const flavoredDisplayCanonicalSig = new Map<string, string>();
  const flavoredDisplayTraitIdeoSigs = new Map<string, Map<string, Set<string>>>();

  const countryVariantSig = (
    traits: InterestGroupTraitRecord[],
    ideologies: Array<{ key: string } | string>,
  ) => `${groupKey}:${igTraitSignature(traits)}:${igIdeologySignature(ideologies)}`;

  for (const country of countries) {
    for (const cg of country.interestGroups || []) {
      if (cg.key !== groupKey || !cg.display_name?.is_flavored) continue;
      const displayKey = cg.display_name.key || cg.key;
      const sig = countryVariantSig(cg.active_traits || [], cg.active_ideologies || []);
      const sigSet = flavoredDisplaySignatures.get(displayKey) || new Set<string>();
      sigSet.add(sig);
      flavoredDisplaySignatures.set(displayKey, sigSet);
      if (!flavoredDisplayCanonicalSig.has(displayKey)) flavoredDisplayCanonicalSig.set(displayKey, sig);
      const tSig = igTraitSignature(cg.active_traits || []);
      const mapByTrait = flavoredDisplayTraitIdeoSigs.get(displayKey) || new Map<string, Set<string>>();
      const iSet = mapByTrait.get(tSig) || new Set<string>();
      iSet.add(igIdeologySignature(cg.active_ideologies || []));
      mapByTrait.set(tSig, iSet);
      flavoredDisplayTraitIdeoSigs.set(displayKey, mapByTrait);
    }
  }

  const resolveFlavoredKey = (
    display: { key?: string; is_flavored?: boolean } | undefined,
    activeTraits: InterestGroupTraitRecord[],
    activeIdeologies: Array<{ key: string } | string>,
  ): string => {
    const displayKey = display?.key || groupKey;
    const sigs = flavoredDisplaySignatures.get(displayKey);
    if (!display?.is_flavored || !sigs || sigs.size <= 1) return displayKey;
    const tSig = igTraitSignature(activeTraits);
    const iSig = igIdeologySignature(activeIdeologies);
    if (countryVariantSig(activeTraits, activeIdeologies) === flavoredDisplayCanonicalSig.get(displayKey)) {
      return displayKey;
    }
    const devoutIdeoSigs = flavoredDisplayTraitIdeoSigs.get(displayKey)?.get(tSig);
    return groupKey === "ig_devout"
      ? `${displayKey}:${tSig}${devoutIdeoSigs && devoutIdeoSigs.size > 1 ? `:${iSig}` : ""}`
      : `${displayKey}:${tSig}:${iSig}`;
  };

  const ensureVariant = (source: {
    key?: string;
    name?: string;
    loc?: Record<string, string | undefined>;
    trigger_event_ids?: string[];
    trigger_content_kind?: string;
    trigger_content_id?: string;
    trigger_content_title?: string;
    trigger_event_title?: string;
    trigger_interest_group_key?: string;
    trigger_interest_group_flavor_key?: string;
    trigger_content_sources?: InterestGroupConditionVariant["trigger_content_sources"];
  }): MutableVariant | null => {
    const key = source.key || "";
    if (!key) return null;
    let v = variants.get(key);
    if (!v) {
      v = {
        key,
        name: source.name || entityText(i18n, source, "name", ""),
        countries: new Set(),
        countryTags: new Set(),
        rules: new Map(),
        traits: new Map(),
        ideologies: new Map(),
        addedIdeologies: new Map(),
        removedIdeologies: new Map(),
        isPotential: false,
        isTraitOnly: false,
        isConditionVariant: false,
        definitionKey: "",
        triggerEventIds: [],
        triggerEventTitle: "",
        triggerContentKind: "",
        triggerContentId: "",
        triggerContentTitle: "",
        triggerInterestGroupKey: "",
        triggerInterestGroupFlavorKey: "",
        triggerContentSources: [],
      };
      variants.set(key, v);
    }
    if (source.trigger_event_ids?.length) {
      v.triggerEventIds = [...new Set([...v.triggerEventIds, ...source.trigger_event_ids])];
    }
    const evTitle = (source.loc?.triggerEventTitle ? i18n.dataMessages[source.loc.triggerEventTitle] : "") || source.trigger_event_title || "";
    if (evTitle && !v.triggerEventTitle) v.triggerEventTitle = evTitle;
    if (source.trigger_content_kind && !v.triggerContentKind) v.triggerContentKind = source.trigger_content_kind;
    if (source.trigger_content_id && !v.triggerContentId) v.triggerContentId = source.trigger_content_id;
    const cTitle = (source.loc?.triggerContentTitle ? i18n.dataMessages[source.loc.triggerContentTitle] : "") || source.trigger_content_title || "";
    if (cTitle && !v.triggerContentTitle) v.triggerContentTitle = cTitle;
    if (source.trigger_interest_group_key && !v.triggerInterestGroupKey) {
      v.triggerInterestGroupKey = source.trigger_interest_group_key;
    }
    if (source.trigger_interest_group_flavor_key && !v.triggerInterestGroupFlavorKey) {
      v.triggerInterestGroupFlavorKey = source.trigger_interest_group_flavor_key;
    }
    if (source.trigger_content_sources?.length && v.triggerContentSources.length === 0) {
      v.triggerContentSources = source.trigger_content_sources;
    }
    return v;
  };

  // 1. Condition variants defined directly on the interest group
  const conditionVariantsBySig = new Map<string, MutableVariant>();
  for (const cv of group.condition_variants || []) {
    const v = ensureVariant(cv);
    if (!v) continue;
    v.isConditionVariant = true;
    const condDef = IG_CONDITION_FLAVOR_DEF[`${groupKey}:${cv.key}`];
    v.name = (condDef ? (pickBilingualText(i18n.locale, condDef.nameZh, condDef.nameEn)) : "") || v.name || cv.key;
    const rawTraits = (cv.traits || [])
      .map((item) => ("trait" in item && item.trait ? item.trait : (item as InterestGroupTraitRecord)))
      .filter((t): t is InterestGroupTraitRecord => Boolean(t?.key));
    const rule: InterestGroupVariantRule = {
      condition_summary_zh: typeof cv.condition_summary_zh === "string" ? cv.condition_summary_zh : "",
      condition_raw: typeof cv.condition_raw === "string" ? cv.condition_raw : "",
      source_file: group.source_file || "",
      names: [],
      traits: rawTraits,
      added_ideologies: cv.added_ideologies || [],
      removed_ideologies: cv.removed_ideologies || [],
    };
    v.rules.set(igRuleSignature(rule), rule);
    for (const tr of rawTraits) v.traits.set(tr.key, tr);
    const sig = igConditionSignature(cv.condition_raw);
    if (sig) conditionVariantsBySig.set(sig, v);
  }

  // 2. Starting country interest group entries
  for (const country of countries) {
    for (const cg of country.interestGroups || []) {
      if (cg.key !== groupKey) continue;
      const display = cg.display_name;
      const activeTraits = cg.active_traits || [];
      const activeIdeologies = cg.active_ideologies || [];
      const appliedRules = cg.applied_rules || [];

      const matchedCondVariants = new Set<MutableVariant>();
      for (const r of appliedRules) {
        const hit = conditionVariantsBySig.get(igConditionSignature(r.condition_raw));
        if (hit) matchedCondVariants.add(hit);
      }
      const hasOtherExplicitRule = appliedRules.some((r) => {
        const sig = igConditionSignature(r.condition_raw);
        return Boolean(sig && sig !== "else" && !conditionVariantsBySig.has(sig));
      });
      for (const mv of matchedCondVariants) mv.countries.add(country.tag);

      const defKey = countryVariantSig(activeTraits, activeIdeologies);
      const def = IG_COUNTRY_VARIANT_DEF[defKey];
      const mappedCondVariant = def?.conditionVariant ? variants.get(def.conditionVariant) : undefined;
      if (mappedCondVariant) {
        mappedCondVariant.countries.add(country.tag);
        continue;
      }
      if (!display?.is_flavored && matchedCondVariants.size > 0 && !hasOtherExplicitRule) {
        continue;
      }

      const isTraitOnly = !display?.is_flavored && igTraitSignature(activeTraits) !== baseTraitSig;
      const isIdeologyOnly =
        !display?.is_flavored && !isTraitOnly && igIdeologySignature(activeIdeologies) !== baseIdeologySig;
      if (!display?.is_flavored && !isTraitOnly && !isIdeologyOnly) continue;

      const isTurkeySunni =
        groupKey === "ig_devout" && country.tag === "TUR" && display?.key === "ig_sunni_madrasahs";
      const displaySource = isTurkeySunni
        ? {
            ...display,
            key: "ig_sunni_madrasahs_turkey",
            name: tLocale(i18n.locale, "v2.ui.1459fa95", "Sunni Ulema (Ottoman Empire)"),
          }
        : display;

      const variant = ensureVariant(
        displaySource?.is_flavored
          ? {
              ...displaySource,
              key: resolveFlavoredKey(displaySource, activeTraits, activeIdeologies),
            }
          : {
              key: `country-variant:${defKey}`,
              name: "",
            },
      );
      if (!variant) continue;
      if (isTurkeySunni) {
        variant.name = tLocale(i18n.locale, "v2.ui.1459fa95", "Sunni Ulema (Ottoman Empire)");
      }
      variant.isTraitOnly = variant.isTraitOnly || isTraitOnly || isIdeologyOnly;
      variant.definitionKey = variant.definitionKey || defKey;
      variant.countries.add(country.tag);
      for (const r of appliedRules) variant.rules.set(igRuleSignature(r), r);
      for (const tr of activeTraits) {
        if (tr?.key) variant.traits.set(tr.key, tr);
      }
      for (const ideo of activeIdeologies) {
        if (ideo?.key) variant.ideologies.set(ideo.key, normalizeIdeologyRef(ideo));
      }
      for (const ideo of cg.added_ideologies || []) {
        if (ideo?.key) variant.addedIdeologies.set(ideo.key, normalizeIdeologyRef(ideo));
      }
      for (const ideo of cg.removed_ideologies || []) {
        if (ideo?.key) variant.removedIdeologies.set(ideo.key, normalizeIdeologyRef(ideo));
      }
    }
  }

  // 3. Armed Forces Caudillo subdivision
  if (groupKey === "ig_armed_forces") {
    const latinSpanish = variants.get("latin_spanish");
    const caudillo = variants.get("caudillo_cultures");
    if (latinSpanish && caudillo) {
      const latinAmerica = byGeoRegion.get("geographic_region_latin_america");
      const latinStates = new Set((latinAmerica?.state_regions || []).map((s) => s.key));
      const caudilloTags = countries
        .filter((c) => {
          const cultures = c.primaryCultures || [];
          if (!cultures.some((k) => ARMED_FORCES_CAUDILLO_CULTURES.has(k))) return false;
          return (c.locationStateRegions || []).some((sr) => latinStates.has(sr.key));
        })
        .map((c) => c.tag)
        .filter((tag) => latinSpanish.countries.has(tag));

      caudillo.countries.clear();
      for (const tag of caudilloTags) {
        latinSpanish.countries.delete(tag);
        caudillo.countries.add(tag);
      }
      for (const [tk, tr] of latinSpanish.traits) caudillo.traits.set(tk, tr);
      for (const [rk, r] of latinSpanish.rules) caudillo.rules.set(rk, r);
    }
  }

  // 4. Potential flavors (event / journal / decision / post-start)
  for (const pf of group.potential_flavors || []) {
    const rawTraits = (pf.traits || [])
      .map((item) => ("trait" in item && item.trait ? item.trait : (item as InterestGroupTraitRecord)))
      .filter((t): t is InterestGroupTraitRecord => Boolean(t?.key));
    const potTraitSig = igTraitSignature(rawTraits);
    const potIdeoSig = igIdeologySignature(pf.ideologies);

    const existing =
      variants.get(pf.key) ||
      [...variants.values()].find(
        (cand) =>
          cand.key.startsWith(`${pf.key}:`) &&
          igTraitSignature([...cand.traits.values()]) === potTraitSig &&
          igIdeologySignature([...cand.ideologies.values()]) === potIdeoSig,
      ) ||
      ensureVariant(pf);
    if (!existing) continue;
    existing.isPotential = true;
    const sourceVar = existing.triggerInterestGroupFlavorKey
      ? variants.get(existing.triggerInterestGroupFlavorKey)
      : undefined;
    if (sourceVar) {
      for (const [k, ideo] of sourceVar.ideologies) existing.ideologies.set(k, ideo);
      for (const [k, ideo] of sourceVar.addedIdeologies) existing.addedIdeologies.set(k, ideo);
      for (const [k, ideo] of sourceVar.removedIdeologies) existing.removedIdeologies.set(k, ideo);
    }
    if (pf.trigger_content_kind) {
      existing.ideologies.clear();
      existing.addedIdeologies.clear();
      existing.removedIdeologies.clear();
    }
    for (const ideo of pf.ideologies || []) {
      const ref = normalizeIdeologyRef(ideo);
      if (ref.key) existing.ideologies.set(ref.key, ref);
    }
    for (const ideo of pf.added_ideologies || []) {
      const ref = normalizeIdeologyRef(ideo);
      if (ref.key) existing.addedIdeologies.set(ref.key, ref);
    }
    for (const ideo of pf.removed_ideologies || []) {
      const ref = normalizeIdeologyRef(ideo);
      if (ref.key) existing.removedIdeologies.set(ref.key, ref);
    }
    for (const tag of pf.country_tags || pf.countryTags || []) existing.countryTags.add(tag);
    for (const r of pf.rules || []) existing.rules.set(igRuleSignature(r), r);
    for (const tr of rawTraits) existing.traits.set(tr.key, tr);
  }

  // 5. Finalize names, categories, ordering, and duplicate name disambiguation
  const isScriptedRename = (rules: InterestGroupVariantRule[]): boolean => {
    const files = rules.map((r) => String(r.source_file || "").replaceAll("\\", "/"));
    return (
      files.some((f) => Boolean(f) && !f.includes("/common/interest_groups/")) &&
      !files.some((f) => f.includes("/common/interest_groups/"))
    );
  };

  const resolveCategory = (v: MutableVariant, rules: InterestGroupVariantRule[]): IgFlavorCategory => {
    if (groupKey === "ig_devout" && getDevoutReligionKeyForVariant(v.key)) return "religion";
    if (v.isConditionVariant) return "condition";
    if (v.isTraitOnly) return "country";
    if (isVc && isScriptedRename(rules)) return "scripted";
    return "named";
  };

  const flavorOrder = (v: MutableVariant): number => {
    if (groupKey === "ig_devout") {
      const rel = getDevoutReligionKeyForVariant(v.key);
      const idx = IG_DEVOUT_RELIGION_ORDER.indexOf(rel);
      return idx < 0 ? Number.MAX_SAFE_INTEGER : idx;
    }
    if (v.isConditionVariant) {
      return IG_CONDITION_FLAVOR_DEF[`${groupKey}:${v.key}`]?.order || Number.MAX_SAFE_INTEGER;
    }
    if (v.isTraitOnly) {
      return IG_COUNTRY_VARIANT_DEF[v.definitionKey]?.order || Number.MAX_SAFE_INTEGER;
    }
    return Number.MAX_SAFE_INTEGER;
  };

  const groupDisplayName = entityText(i18n, group, "name", groupKey);

  const finalized = [...variants.values()]
    .map((v): ResolvedIgVariant & { _order: number } => {
      const sortedCountries = sortCountryTagsByTier(v.countries, byTag, i18n);
      const sortedCountryTags = sortCountryTagsByTier(v.countryTags, byTag, i18n);
      const rules = [...v.rules.values()];
      const category = resolveCategory(v, rules);

      let displayName = v.name || v.key;
      if (v.isConditionVariant && groupKey !== "ig_devout") {
        const condDef = IG_CONDITION_FLAVOR_DEF[`${groupKey}:${v.key}`];
        displayName = (condDef ? (pickBilingualText(i18n.locale, condDef.nameZh, condDef.nameEn)) : "") || v.name || v.key;
      } else if (v.isTraitOnly) {
        const def = IG_COUNTRY_VARIANT_DEF[v.definitionKey];
        if (def?.nameKey) {
          displayName = translate(i18n, def.nameKey, v.key);
        } else if (sortedCountries.length === 1) {
          const c = byTag.get(sortedCountries[0]);
          const cName = c ? entityText(i18n, c, "name", sortedCountries[0]) : sortedCountries[0];
          displayName = translate(
            i18n,
            "interestGroup.singleCountryTraitVariant",
            `${groupDisplayName}（${cName}）`,
            { group: groupDisplayName, country: cName },
          );
        } else if (sortedCountries.length > 0) {
          const c = byTag.get(sortedCountries[0]);
          const cName = c ? entityText(i18n, c, "name", sortedCountries[0]) : sortedCountries[0];
          displayName = `${cName} ${translate(i18n, "interestGroup.traitFlavor", tLocale(i18n.locale, "interestGroup.traitFlavor", "Flavor"))}`;
        }
      }

      return {
        key: v.key,
        name: displayName,
        countries: sortedCountries,
        countryTags: sortedCountryTags,
        rules,
        traits: mergeFlavorTraitsWithBase(group.base_traits, [...v.traits.values()]),
        ideologies: [...v.ideologies.values()],
        addedIdeologies: [...v.addedIdeologies.values()],
        removedIdeologies: [...v.removedIdeologies.values()],
        category,
        religion: groupKey === "ig_devout" ? getDevoutReligionKeyForVariant(v.key) : "",
        isBase: false,
        isPotential: v.isPotential,
        isTraitOnly: v.isTraitOnly,
        isConditionVariant: v.isConditionVariant,
        triggerEventIds: v.triggerEventIds,
        triggerEventTitle: v.triggerEventTitle,
        triggerContentKind: v.triggerContentKind,
        triggerContentId: v.triggerContentId,
        triggerContentTitle: v.triggerContentTitle,
        triggerInterestGroupKey: v.triggerInterestGroupKey,
        triggerInterestGroupFlavorKey: v.triggerInterestGroupFlavorKey,
        triggerContentSources: v.triggerContentSources,
        _order: flavorOrder(v),
      };
    })
    .sort((a, b) => a._order - b._order || localizedCompare(a.name, b.name, i18n.locale));

  // Disambiguate duplicate display names using representative country name instead of raw `_2`/`_3`
  const nameTotals = new Map<string, number>();
  for (const item of finalized) {
    nameTotals.set(item.name, (nameTotals.get(item.name) || 0) + 1);
  }
  const usedFinalNames = new Set<string>();
  const seenNameCount = new Map<string, number>();
  return finalized.map(({ _order: _unused, ...item }) => {
    const total = nameTotals.get(item.name) || 1;
    const count = seenNameCount.get(item.name) || 0;
    seenNameCount.set(item.name, count + 1);
    if (total === 1 || count === 0) {
      usedFinalNames.add(item.name);
      return item;
    }
    const tags = item.countries.length > 0 ? item.countries : item.countryTags;
    const repTag = tags[0];
    if (repTag) {
      const c = byTag.get(repTag);
      const repName = c ? entityText(i18n, c, "name", repTag) : repTag;
      const suffix = tags.length > 1 ? (tLocale(i18n.locale, "v2.ui.473952d9", "{v0} etc.", { v0: repName })) : repName;
      const candidate = tLocale(i18n.locale, "v2.ui.79e387cc", "{v0} ({v1})", { v0: item.name, v1: suffix });
      if (!usedFinalNames.has(candidate)) {
        usedFinalNames.add(candidate);
        return { ...item, name: candidate };
      }
    }
    const fallback = tLocale(i18n.locale, "v2.ui.bc47bddb", "{v0} ({v1})", { v0: item.name, v1: count + 1 });
    usedFinalNames.add(fallback);
    return { ...item, name: fallback };
  });
}

export function resolveIgFlavorIdeologies(
  group: InterestGroupRecord,
  flavor: Pick<ResolvedIgVariant, "ideologies" | "rules"> | null | undefined,
): ResolvedIgIdeologyRef[] {
  if (flavor?.ideologies && flavor.ideologies.length > 0) return flavor.ideologies;
  const map = new Map<string, ResolvedIgIdeologyRef>();
  for (const item of group.ideologies || []) {
    const ref = normalizeIdeologyRef(item);
    if (ref.key) map.set(ref.key, ref);
  }
  for (const rule of flavor?.rules || []) {
    const removed = Array.isArray(rule.removed_ideologies)
      ? (rule.removed_ideologies as Array<{ key?: string }>)
      : [];
    const added = Array.isArray(rule.added_ideologies)
      ? (rule.added_ideologies as Array<{ key: string; icon?: string; loc?: Record<string, string | undefined> }>)
      : [];
    for (const r of removed) if (r?.key) map.delete(r.key);
    for (const a of added) if (a?.key) map.set(a.key, normalizeIdeologyRef(a));
  }
  return [...map.values()];
}

export interface GroupedPopAttraction {
  labelKey: string;
  label: string;
  entries: InterestGroupPopAttractionEntry[];
}

export interface PopAttractionBaseItem {
  key: string;
  popKey: string | null;
  label: string;
  values: string[];
}

export interface PopAttractionConditionalItem {
  key: string;
  labelKey: string;
  groupLabel: string;
  valueLabel: string;
  isOtherwise: boolean;
  normalizedRaw: string;
  entry: InterestGroupPopAttractionEntry;
}

export interface PartitionedPopAttraction {
  baseItems: PopAttractionBaseItem[];
  conditionalItems: PopAttractionConditionalItem[];
}

export function groupPopAttractionEntries(
  entries: InterestGroupPopAttractionEntry[] | undefined,
  i18n: I18nRuntime,
): GroupedPopAttraction[] {
  const map = new Map<string, GroupedPopAttraction>();
  for (const entry of entries || []) {
    if (!entry?.label_key) continue;
    let bucket = map.get(entry.label_key);
    if (!bucket) {
      bucket = {
        labelKey: entry.label_key,
        label: entityText(i18n, entry, "label", entry.label_key),
        entries: [],
      };
      map.set(entry.label_key, bucket);
    }
    bucket.entries.push(entry);
  }
  return [...map.values()];
}

const EN_POP_ATTRACTION_LABEL_FALLBACK: Record<string, string> = {
  POP_NOT_DISCRIMINATED: "Not Discriminated",
  POP_SOLDIERS: "Servicemen Profession",
  POP_ARISTOCRATS: "Aristocrats Profession",
  POP_OFFICERS: "Officers Profession",
  POP_CLERGYMEN: "Clergymen Profession",
  POP_PEASANTS: "Peasants Profession",
  POP_CAPITALISTS: "Capitalists Profession",
  POP_ENGINEERS: "Engineers Profession",
  POP_SHOPKEEPERS: "Shopkeepers Profession",
  POP_ACADEMICS: "Academics Profession",
  POP_BUREAUCRATS: "Bureaucrats Profession",
  POP_CLERKS: "Clerks Profession",
  POP_FARMERS: "Farmers Profession",
  POP_MACHINISTS: "Machinists Profession",
  POP_LABORERS: "Laborers Profession",
  POP_BUREAUCRATS_MANAGERIAL: "Bureaucrats & Managerial",
  POP_BUREAUCRATS_ELECTED: "Elected Bureaucrats",
  HOMESTEADING_LAW: "Homesteading Law",
};

function resolvePopAttractionGroupLabel(
  entry: InterestGroupPopAttractionEntry,
  i18n: I18nRuntime,
): string {
  const localized = cleanGameDescriptionText(
    entityText(i18n, entry, "label", "").replace(/@[A-Za-z0-9_]+!/g, ""),
    i18n,
  ).trim();
  if (localized) return localized;

  const key = String(entry.label_key || "").trim();
  if (!isChineseLocale(i18n.locale)) {
    if (EN_POP_ATTRACTION_LABEL_FALLBACK[key]) {
      return EN_POP_ATTRACTION_LABEL_FALLBACK[key];
    }
    if (/^[A-Z0-9_]+$/.test(key)) {
      return key
        .replace(/^POP_/, "")
        .split("_")
        .filter(Boolean)
        .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
        .join(" ");
    }
  }
  return key;
}

/**
 * Partitions pop attraction rules into:
 * 1) `baseItems`: unconditional or pure single-pop-type weights (e.g. `is_pop_type = aristocrats`),
 *    merged per pop type so multi-part base weights (e.g. `25 + Standard of Living`) render in one compact row.
 * 2) `conditionalItems`: rules with genuine script conditions (laws, strata, culture, building groups,
 *    thresholds, or `is_otherwise` branches) intended for a single shared `PdxScriptCard`.
 */
export function partitionPopAttractionEntries(
  entries: InterestGroupPopAttractionEntry[] | undefined,
  i18n: I18nRuntime,
): PartitionedPopAttraction {
  const baseMap = new Map<string, PopAttractionBaseItem>();
  const conditionalItems: PopAttractionConditionalItem[] = [];

  (entries || []).forEach((entry, idx) => {
    if (!entry?.label_key) return;
    const normalizedRaw = normalizeMultiBlockTriggerRaw(entry.condition_raw);
    const valueLabel = formatPopAttractionValue(entry, i18n);
    const groupLabel = resolvePopAttractionGroupLabel(entry, i18n);
    const hasBgs = (entry.employment_building_groups || []).length > 0;
    const summary = entityText(i18n, entry, "conditionSummary", "").trim();

    const purePopMatch = !entry.is_otherwise && !hasBgs && !summary
      ? normalizedRaw.match(/^is_pop_type\s*=\s*([a-z0-9_]+)$/i)
      : null;
    const isUnconditionalBase =
      !entry.is_otherwise &&
      !normalizedRaw &&
      !hasBgs &&
      !summary &&
      (entry.pop_types || []).length === 0;

    if (purePopMatch) {
      const popKey = purePopMatch[1].toLowerCase();
      const popRef = (entry.pop_types || []).find((p) => !p.negated && p.key === popKey) || entry.pop_types?.[0];
      const popLabel = popRef
        ? cleanGameDescriptionText(
            entityText(i18n, popRef, "name", popRef.key).replace(/@[A-Za-z0-9_]+!/g, ""),
            i18n,
          )
        : groupLabel;
      const bucketKey = `pop:${popKey}`;
      let bucket = baseMap.get(bucketKey);
      if (!bucket) {
        bucket = {
          key: bucketKey,
          popKey,
          label: popLabel || popKey,
          values: [],
        };
        baseMap.set(bucketKey, bucket);
      }
      if (valueLabel && !bucket.values.includes(valueLabel)) {
        bucket.values.push(valueLabel);
      }
      return;
    }

    if (isUnconditionalBase) {
      const bucketKey = `base:${entry.label_key}`;
      let bucket = baseMap.get(bucketKey);
      if (!bucket) {
        bucket = {
          key: bucketKey,
          popKey: null,
          label: groupLabel || entry.label_key,
          values: [],
        };
        baseMap.set(bucketKey, bucket);
      }
      if (valueLabel && !bucket.values.includes(valueLabel)) {
        bucket.values.push(valueLabel);
      }
      return;
    }

    conditionalItems.push({
      key: `${entry.label_key}:${idx}`,
      labelKey: entry.label_key,
      groupLabel: groupLabel || entry.label_key,
      valueLabel,
      isOtherwise: Boolean(entry.is_otherwise),
      normalizedRaw,
      entry,
    });
  });

  return {
    baseItems: [...baseMap.values()],
    conditionalItems,
  };
}

/**
 * Normalizes one or more adjacent top-level `{ ... }` trigger blocks exported in
 * `pop_attraction[].condition_raw` into a single flat trigger body that the Paradox
 * script interpreter can parse cleanly under `scope = "pop"`.
 */
export function normalizeMultiBlockTriggerRaw(raw: string | null | undefined): string {
  const src = String(raw || "").trim();
  if (!src) return "";
  const parts: string[] = [];
  let depth = 0;
  let blockStart = -1;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === "{") {
      if (depth === 0) blockStart = i;
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0 && blockStart >= 0) {
        const inner = src.slice(blockStart + 1, i).trim();
        if (inner) parts.push(inner);
        blockStart = -1;
      }
    }
  }
  if (parts.length > 0 && depth === 0) {
    return parts.join("\n");
  }
  return src;
}

/**
 * Builds a standard Victoria 3 Effect script block for an interest group flavor rule.
 * Prefers native exported `rule.effects_raw` when present; otherwise reconstructs the
 * exact `ig:<key> ?= { ... }` effect statements from structured names / ideologies / traits
 * so `PdxScriptCard` renders both Trigger and Effect side-by-side in one interpreter card.
 */
export function buildIgRuleEffectScriptRaw(
  igKey: string,
  rule: InterestGroupVariantRule | null | undefined,
): string {
  if (!rule) return "";
  const nativeRaw = typeof rule.effects_raw === "string" ? rule.effects_raw.trim() : "";
  if (nativeRaw) return nativeRaw;

  const lines: string[] = [];
  const names = Array.isArray(rule.names) ? rule.names : [];
  for (const n of names) {
    const k = typeof n === "string" ? n : n?.key || "";
    if (k) lines.push(`  set_interest_group_name = ${k}`);
  }
  const removed = Array.isArray(rule.removed_ideologies) ? rule.removed_ideologies : [];
  for (const r of removed) {
    const k = typeof r === "string" ? r : r?.key || "";
    if (k) lines.push(`  remove_ideology = ${k}`);
  }
  const added = Array.isArray(rule.added_ideologies) ? rule.added_ideologies : [];
  for (const a of added) {
    const k = typeof a === "string" ? a : a?.key || "";
    if (k) lines.push(`  add_ideology = ${k}`);
  }
  const traits = Array.isArray(rule.traits) ? rule.traits : [];
  for (const tr of traits) {
    const k = typeof tr === "string" ? tr : tr?.key || "";
    if (k) lines.push(`  set_ig_trait = ig_trait:${k}`);
  }
  if (lines.length === 0) return "";
  if (!igKey) return lines.map((l) => l.trim()).join("\n");
  return `ig:${igKey} ?= {\n${lines.join("\n")}\n}`;
}

export function formatPopAttractionValue(
  entry: InterestGroupPopAttractionEntry,
  i18n: I18nRuntime,
): string {
  const value = String(entry.value_raw ?? "").replace(/^"|"$/g, "");
  const multiplier = String(entry.multiplier_raw ?? "");
  let dynamic = value;
  if (value === "literacy_rate") {
    dynamic = translate(i18n, "interestGroup.populationValue.literacyRate", tLocale(i18n.locale, "board.pop.qual.calc.literacy", "Literacy"));
  } else if (value === "standard_of_living" || value === "this.standard_of_living") {
    dynamic = translate(
      i18n,
      "interestGroup.populationValue.standardOfLiving",
      tLocale(i18n.locale, "v2.ui.9809dead", "Standard of Living"),
    );
  } else if (/^workplace\.num_(?:shares|building_assets)_of_group\(([^)]+)\)$/i.test(value)) {
    const grpKey = value.match(/\(([^)]+)\)/)?.[1] || "";
    const grpLabel =
      i18n.dataMessages[`building_group:${grpKey}.name`] ||
      i18n.dataMessages[grpKey] ||
      (grpKey === "bg_military_industry" ? (tLocale(i18n.locale, "v2.ui.224649c6", "Military Industry")) : grpKey);
    dynamic = tLocale(i18n.locale, "v2.ui.95e79d84", "{v0} Shares", { v0: grpLabel });
  }
  if (!multiplier) return dynamic;
  return translate(
    i18n,
    "interestGroup.populationValue.multiplied",
    `${dynamic} × ${multiplier}`,
    { value: dynamic, multiplier },
  );
}

/**
 * Extracts top positively weighted pop types attracted to an interest group
 * for compact overview display on the Interest Group Board.
 * Prefers universal base POP_* attraction entries over culture/law-specific edge rules,
 * and strips Victoria 3 inline icon macros (e.g. `@aristocrats!`) present in mods like VC.
 */
export function summarizeIgTopPopTypes(
  entries: InterestGroupPopAttractionEntry[] | undefined,
  i18n: I18nRuntime,
  limit = 3,
): string[] {
  const collect = (strictBaseOnly: boolean) => {
    const scores = new Map<string, { name: string; score: number }>();
    for (const entry of entries || []) {
      if (!entry || entry.is_otherwise) continue;
      const rawNum = Number(entry.value_raw);
      const multNum = Number(entry.multiplier_raw);
      if (Number.isFinite(rawNum) && rawNum <= 0) continue;
      const weight = Number.isFinite(rawNum)
        ? rawNum * (Number.isFinite(multNum) && multNum > 0 ? multNum : 1)
        : 35;
      const labelUpper = String(entry.label_key || "").toUpperCase();
      for (const pop of entry.pop_types || []) {
        if (!pop?.key || pop.negated) continue;
        if (strictBaseOnly) {
          const expected = `POP_${pop.key.toUpperCase()}`;
          if (labelUpper !== expected) continue;
          if (Number.isFinite(rawNum) && rawNum < 25) continue;
        }
        const strippedRaw = entityText(i18n, pop, "name", pop.key).replace(/@[A-Za-z0-9_]+!/g, "");
        const cleanedName = cleanGameDescriptionText(strippedRaw, i18n);
        if (!cleanedName) continue;
        const prev = scores.get(pop.key);
        if (!prev || weight > prev.score) {
          scores.set(pop.key, { name: cleanedName, score: weight });
        }
      }
    }
    return [...scores.values()]
      .sort((a, b) => b.score - a.score || localizedCompare(a.name, b.name, i18n.locale))
      .slice(0, limit)
      .map((item) => item.name);
  };

  const base = collect(true);
  return base.length > 0 ? base : collect(false);
}

// ============================================================================
// 2. IDEOLOGIES DOMAIN ENGINE
// ============================================================================

export type IdeologyTypeKey = "interestGroup" | "movement" | "character";

export const IDEOLOGY_TYPE_ORDER: readonly IdeologyTypeKey[] = [
  "interestGroup",
  "movement",
  "character",
];

export function getIdeologyTypeKey(ideology: IdeologyRecord | null | undefined): IdeologyTypeKey {
  const source = fileBaseName(ideology?.source_file).toLowerCase();
  if (source === "03_ig_ideologies_movement.txt") return "movement";
  if (source.includes("character") || ideology?.character_ideology === true) return "character";
  return "interestGroup";
}

export type LawStanceKey =
  | "strongly_approve"
  | "approve"
  | "neutral"
  | "disapprove"
  | "strongly_disapprove";

export const LAW_STANCE_ORDER: readonly LawStanceKey[] = [
  "strongly_approve",
  "approve",
  "neutral",
  "disapprove",
  "strongly_disapprove",
];

const LAW_CATEGORY_ORDER: Record<string, number> = {
  power_structure: 1,
  economy: 2,
  human_rights: 3,
};

export interface GroupedLawStanceSection {
  groupKey: string;
  groupName: string;
  category: string;
  sortOrder: number;
  byStance: Array<{
    stance: LawStanceKey;
    laws: Array<{
      lawKey: string;
      lawName: string;
      lawRecord?: LawRecord;
    }>;
  }>;
}

export function groupIdeologyLawStances(
  ideology: IdeologyRecord,
  byLawGroup: ReadonlyMap<string, LawGroupRecord>,
  byLaw: ReadonlyMap<string, LawRecord>,
  i18n: I18nRuntime,
): GroupedLawStanceSection[] {
  const stances: IdeologyLawStanceEntry[] = ideology.law_stances || ideology.stances || [];
  const groups = new Map<string, IdeologyLawStanceEntry[]>();
  for (const s of stances) {
    const gk = s.law_group_key || byLaw.get(s.law_key)?.group_key || "";
    const list = groups.get(gk) || [];
    list.push(s);
    groups.set(gk, list);
  }

  return [...groups.entries()]
    .map(([groupKey, items]) => {
      const lg = byLawGroup.get(groupKey);
      const groupName = lg
        ? entityText(i18n, lg, "name", groupKey)
        : entityText(i18n, items[0], "lawGroupName", groupKey || (tLocale(i18n.locale, "v2.ui.98160a34", "Uncategorized")));
      const stanceBuckets = new Map<LawStanceKey, Array<{ lawKey: string; lawName: string; lawRecord?: LawRecord }>>();
      for (const item of items) {
        const sk = (LAW_STANCE_ORDER.includes(item.stance as LawStanceKey)
          ? item.stance
          : "neutral") as LawStanceKey;
        const law = byLaw.get(item.law_key);
        const lawName = law
          ? entityText(i18n, law, "name", item.law_key)
          : entityText(i18n, item, "lawName", item.law_key);
        const bucket = stanceBuckets.get(sk) || [];
        if (!bucket.some((x) => x.lawKey === item.law_key)) {
          bucket.push({ lawKey: item.law_key, lawName, lawRecord: law });
        }
        stanceBuckets.set(sk, bucket);
      }
      const byStance = LAW_STANCE_ORDER.filter((sk) => stanceBuckets.has(sk)).map((sk) => ({
        stance: sk,
        laws: (stanceBuckets.get(sk) || []).sort((a, b) => localizedCompare(a.lawName, b.lawName, i18n.locale)),
      }));
      return {
        groupKey,
        groupName,
        category: lg?.category || "",
        sortOrder: lg?.sort_order ?? 999,
        byStance,
      };
    })
    .sort(
      (a, b) =>
        (LAW_CATEGORY_ORDER[a.category] ?? 99) - (LAW_CATEGORY_ORDER[b.category] ?? 99) ||
        a.sortOrder - b.sortOrder ||
        localizedCompare(a.groupName, b.groupName, i18n.locale),
    );
}

export interface IdeologyFlavorUsageRule {
  kind: "replaces" | "replaced_by" | "added" | "removed";
  ideologyKey: string;
  countries: string[];
}

export interface IdeologyUsageRecord {
  baseInterestGroups: string[];
  characterInterestGroups: string[];
  allInterestGroupKeys: string[];
  activeCountries: string[];
  addedCountries: string[];
  removedCountries: string[];
  flavorUsage: IdeologyFlavorUsageRule[];
}

/**
 * Single-pass index builder mapping each ideology key to its base/character IGs,
 * country usage, and replacement chains (replaces / replaced_by / added / removed).
 */
export function buildIdeologyUsageIndex(
  interestGroups: readonly InterestGroupRecord[],
  countries: readonly CountryRecord[],
): Map<string, IdeologyUsageRecord> {
  interface MutableUsage {
    baseIgs: Set<string>;
    charIgs: Set<string>;
    allIgs: Set<string>;
    activeCountries: Set<string>;
    addedCountries: Set<string>;
    removedCountries: Set<string>;
    flavorMap: Map<string, { kind: IdeologyFlavorUsageRule["kind"]; ideologyKey: string; countries: Set<string> }>;
  }

  const map = new Map<string, MutableUsage>();
  const ensure = (key: string): MutableUsage => {
    let entry = map.get(key);
    if (!entry) {
      entry = {
        baseIgs: new Set(),
        charIgs: new Set(),
        allIgs: new Set(),
        activeCountries: new Set(),
        addedCountries: new Set(),
        removedCountries: new Set(),
        flavorMap: new Map(),
      };
      map.set(key, entry);
    }
    return entry;
  };

  const addFlavorUsage = (
    ideoKey: string,
    kind: IdeologyFlavorUsageRule["kind"],
    otherIdeoKey: string,
    countryTag: string,
  ) => {
    const u = ensure(ideoKey);
    const fk = `${kind}:${otherIdeoKey}`;
    let rule = u.flavorMap.get(fk);
    if (!rule) {
      rule = { kind, ideologyKey: otherIdeoKey, countries: new Set() };
      u.flavorMap.set(fk, rule);
    }
    rule.countries.add(countryTag);
  };

  for (const ig of interestGroups) {
    for (const item of ig.ideologies || []) {
      const k = typeof item === "string" ? item : item?.key;
      if (!k) continue;
      const u = ensure(k);
      u.baseIgs.add(ig.key);
      u.allIgs.add(ig.key);
    }
    for (const item of ig.character_ideologies || []) {
      const k = typeof item === "string" ? item : item?.key;
      if (!k) continue;
      const u = ensure(k);
      u.charIgs.add(ig.key);
      u.allIgs.add(ig.key);
    }
  }

  for (const country of countries) {
    for (const cg of country.interestGroups || []) {
      if (!cg?.key) continue;
      const addedKeys = (cg.added_ideologies || []).map((x) => x.key).filter(Boolean);
      const removedKeys = (cg.removed_ideologies || []).map((x) => x.key).filter(Boolean);
      for (const x of cg.active_ideologies || []) {
        if (!x?.key) continue;
        const u = ensure(x.key);
        u.activeCountries.add(country.tag);
        u.allIgs.add(cg.key);
      }
      for (const ak of addedKeys) {
        const u = ensure(ak);
        u.addedCountries.add(country.tag);
        u.allIgs.add(cg.key);
        if (removedKeys.length === 1) {
          addFlavorUsage(ak, "replaces", removedKeys[0], country.tag);
        } else {
          addFlavorUsage(ak, "added", "", country.tag);
        }
      }
      for (const rk of removedKeys) {
        const u = ensure(rk);
        u.removedCountries.add(country.tag);
        u.allIgs.add(cg.key);
        if (addedKeys.length === 1) {
          addFlavorUsage(rk, "replaced_by", addedKeys[0], country.tag);
        } else {
          addFlavorUsage(rk, "removed", "", country.tag);
        }
      }
    }
  }

  const igOrder = (k: string) => {
    const idx = INTEREST_GROUP_BOARD_ORDER.indexOf(k);
    return idx < 0 ? 99 : idx;
  };

  const out = new Map<string, IdeologyUsageRecord>();
  for (const [key, u] of map.entries()) {
    out.set(key, {
      baseInterestGroups: [...u.baseIgs].sort((a, b) => igOrder(a) - igOrder(b)),
      characterInterestGroups: [...u.charIgs].sort((a, b) => igOrder(a) - igOrder(b)),
      allInterestGroupKeys: [...u.allIgs].sort((a, b) => igOrder(a) - igOrder(b)),
      activeCountries: [...u.activeCountries].sort(),
      addedCountries: [...u.addedCountries].sort(),
      removedCountries: [...u.removedCountries].sort(),
      flavorUsage: [...u.flavorMap.values()].map((r) => ({
        kind: r.kind,
        ideologyKey: r.ideologyKey,
        countries: [...r.countries].sort(),
      })),
    });
  }
  return out;
}

export type IdeologyOccurrenceKey = "default" | "flavor" | "technology" | "journal";

export function getIdeologyOccurrenceKeys(
  ideology: IdeologyRecord,
  usage: IdeologyUsageRecord | undefined,
): IdeologyOccurrenceKey[] {
  const keys: IdeologyOccurrenceKey[] = [];
  const file = fileBaseName(ideology.source_file).toLowerCase();
  if ((usage?.baseInterestGroups.length || 0) > 0 || (usage?.characterInterestGroups.length || 0) > 0) {
    keys.push("default");
  }
  if ((usage?.flavorUsage.length || 0) > 0 || file.includes("flavor") || file.includes("event")) {
    keys.push("flavor");
  }
  if (file.includes("tech") || file.includes("technology") || (ideology.unlock_technologies?.length || 0) > 0) {
    keys.push("technology");
  }
  if (file.includes("journal") || (ideology.unlock_journal_entries?.length || 0) > 0) {
    keys.push("journal");
  }
  return keys;
}

export function uniqueIdeologyUnlockSources(
  sources: IdeologyUnlockSourceEntry[] | undefined,
): IdeologyUnlockSourceEntry[] {
  const seen = new Set<string>();
  const out: IdeologyUnlockSourceEntry[] = [];
  for (const s of sources || []) {
    const key = [
      s.kind,
      s.source_key,
      s.source_file || "",
      s.action || "",
      s.condition_raw || s.loc?.conditionSummary || "",
    ].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

export interface IdeologyFilterState {
  search: string;
  type: "all" | IdeologyTypeKey;
  interestGroupKey: string;
  lawGroupKey: string;
  occurrence: "all" | IdeologyOccurrenceKey;
  modChange: "all" | "added" | "adjusted";
}

export function filterAndSortIdeologies(
  ideologies: readonly IdeologyRecord[],
  filters: IdeologyFilterState,
  usageIndex: ReadonlyMap<string, IdeologyUsageRecord>,
  ctx: {
    i18n: I18nRuntime;
    siteId: SiteId;
    byLaw: ReadonlyMap<string, LawRecord>;
  },
): IdeologyRecord[] {
  const q = filters.search.trim().toLowerCase();
  return ideologies
    .filter((ideo) => {
      if (filters.type !== "all" && getIdeologyTypeKey(ideo) !== filters.type) return false;
      const usage = usageIndex.get(ideo.key);
      if (filters.interestGroupKey && !(usage?.allInterestGroupKeys || []).includes(filters.interestGroupKey)) {
        return false;
      }
      if (filters.lawGroupKey) {
        const stances = ideo.law_stances || ideo.stances || [];
        const hasLg = stances.some(
          (s) => (s.law_group_key || ctx.byLaw.get(s.law_key)?.group_key) === filters.lawGroupKey,
        );
        if (!hasLg) return false;
      }
      if (filters.occurrence !== "all") {
        if (!getIdeologyOccurrenceKeys(ideo, usage).includes(filters.occurrence)) return false;
      }
      if (filters.modChange !== "all" && ctx.siteId !== "vic3") {
        const mc = normalizeModChange(ideo, ctx.siteId);
        if (!mc || mc.kind !== filters.modChange) return false;
      }
      if (q) {
        const name = entityText(ctx.i18n, ideo, "name", ideo.key).toLowerCase();
        const desc = entityText(ctx.i18n, ideo, "description", "").toLowerCase();
        if (!name.includes(q) && !ideo.key.toLowerCase().includes(q) && !desc.includes(q)) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      const ta = IDEOLOGY_TYPE_ORDER.indexOf(getIdeologyTypeKey(a));
      const tb = IDEOLOGY_TYPE_ORDER.indexOf(getIdeologyTypeKey(b));
      if (ta !== tb) return ta - tb;
      return (
        localizedCompare(
          entityText(ctx.i18n, a, "name", a.key),
          entityText(ctx.i18n, b, "name", b.key),
          ctx.i18n.locale,
        ) || a.key.localeCompare(b.key)
      );
    });
}

// ============================================================================
// 3. POLITICAL PARTIES DOMAIN ENGINE (Frozen 2026-11-22 Spec)
// ============================================================================

export const PARTY_BOARD_ORDER: readonly string[] = [
  "anarchist_party",
  "religious_party",
  "revolutionary_party",
  "military_party",
  "communist_party",
  "socialist_party",
  "free_trade_party",
  "radical_party",
  "liberal_party",
  "agrarian_party",
  "fascist_party",
  "conservative_party",
];

export interface PartyTone {
  hex: string;
  stroke: string;
  glow: string;
  ink: string;
}

function hslToHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/**
 * Frozen B2/H1 party tinting math.
 * Near-black parties (Anarchist Society #000000) automatically map to readable charcoal-silver.
 */
export function computePartyTone(party: PartyRecord | null | undefined): PartyTone {
  const hex = party?.color?.hex;
  const rgb = party?.color?.rgb;
  if (!hex || !Array.isArray(rgb) || rgb.length !== 3) {
    return {
      hex: "var(--vic-accent)",
      stroke: "var(--vic-accent)",
      glow: "var(--vic-accent)",
      ink: "var(--vic-accent)",
    };
  }
  const [r, g, b] = rgb.map((v) => v / 255);
  if (0.299 * r + 0.587 * g + 0.114 * b < 0.28) {
    return { hex: "#2a2826", stroke: "#8c8479", glow: "#787167", ink: "#e2dcd0" };
  }
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  const clamp = (val: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, val));
  return {
    hex,
    stroke: hslToHex(h, s * 0.92, clamp(l + 0.06, 0.54, 0.68)),
    glow: hslToHex(h, s, clamp(l, 0.46, 0.6)),
    ink: hslToHex(h, Math.min(s, 0.82), clamp(l + 0.24, 0.80, 0.88)),
  };
}

export function formatPartyVariantName(
  variant: PartyNameVariantRecord,
  i18n: I18nRuntime,
): string {
  const raw = entityText(i18n, variant, "name", variant.name_zh || variant.key);
  const shell = raw.replace(
    /\[[^\]]*(?:GetCustom|GetScriptedGui)[^\n]*?End\)\]|\[[^\]]*GetCustom\('[A-Za-z0-9_]+'\)\]/g,
    "…",
  );
  if (isChineseLocale(i18n.locale) && shell === "…") return "…党";
  return shell;
}

export function groupUniquePartyVariants(
  party: PartyRecord | null | undefined,
): PartyNameVariantRecord[][] {
  const groups = new Map<string, PartyNameVariantRecord[]>();
  for (const variant of party?.name_variants || []) {
    if (!variant?.key) continue;
    const list = groups.get(variant.key) || [];
    list.push(variant);
    groups.set(variant.key, list);
  }
  return [...groups.values()];
}

const TAIKUNATE_DYNAMIC_PARTIES: ReadonlyArray<[string, string, string, string, string, string, string]> = [
  ["party_taikunate_liberal", "自由党", "Liberal", "萨摩", "Satsuma", "城市（city）", "city"],
  ["party_taikunate_conservative", "保守党", "Conservative", "江户", "Edo", "林业（wood）", "wood"],
  ["party_taikunate_agrarian", "农业党", "Agrarian", "加贺", "Kaga", "农业（farm）", "farm"],
  ["party_taikunate_free_trade", "自由贸易党", "Free Trade", "大阪", "Ōsaka", "港口（port）", "port"],
  ["party_taikunate_military", "军队党", "Military", "仙台", "Sendai", "矿业（mine）", "mine"],
];

export const PARTY_DYNAMIC_NAME_MECHANISMS: Record<string, { zh: string; en: string }> = {
  party_month_of_revolution: {
    zh: "葡萄牙爆发革命类事件时，游戏把事件当月（1–12 月）记入国家变量 portugal_revolution_month，党名取“一月党……十二月党”中对应的那一个。",
    en: "When the Portuguese revolution event fires, the game stores the current month (1–12) in the country variable portugal_revolution_month, and the party is named after that month (Januarist … Decemberist).",
  },
  ...Object.fromEntries(
    TAIKUNATE_DYNAMIC_PARTIES.map(([key, zhParty, enParty, zhFallback, enFallback, zhHub, enHub]) => [
      key,
      {
        zh: `幕府（Taikunate）下的日本，${zhParty}的名称为“某会”。取该党成员利益集团中影响力（ig_clout）最高者的领袖：① 任一成员的领袖是前将军，固定为“温和派”；② 领袖有藩（daimyo_var）时取其藩名；③ 领袖是贵族时取其姓氏；④ 其余情况取其出身州的${zhHub}枢纽城市名。该党没有成员时回退为“${zhFallback}”。`,
        en: `Under the Taikunate, Japan’s ${enParty} Party is called “… Faction”. The name comes from the leader of the member interest group with the highest clout: (1) if any member’s leader is the former shogun, it is “Onwahā”; (2) a leader with a domain (daimyo_var) gives that domain’s name; (3) a noble leader gives their surname; (4) anyone else gives the name of the ${enHub} hub city of their home state. With no members the fallback is “${enFallback}”.`,
      },
    ]),
  ),
};

export function getPartyDynamicMechanismNote(variantKey: string, locale: Locale): string {
  const mech = PARTY_DYNAMIC_NAME_MECHANISMS[variantKey];
  if (!mech) return "";
  return pickBilingualText(locale, mech.zh, mech.en);
}

export function sortPartiesForBoard(parties: readonly PartyRecord[]): PartyRecord[] {
  const byKey = new Map(parties.map((p) => [p.key, p]));
  const ordered: PartyRecord[] = [];
  for (const key of PARTY_BOARD_ORDER) {
    const found = byKey.get(key);
    if (found) ordered.push(found);
  }
  for (const p of parties) {
    if (!PARTY_BOARD_ORDER.includes(p.key)) ordered.push(p);
  }
  return ordered;
}
