import { isChineseLocale } from "../locales-config";
import { entityText, lawIconUrl, type I18nRuntime, tLocale, pickBilingualText } from "../i18n";
import { normalizeModChange } from "../site-manifest";
import type {
  CountryRecord,
  CultureRecord,
  LawAmendmentRecord,
  LawRecord,
  Locale,
  ModChangeInfo,
  PopModifierDefEntry,
  PopModifierEffectEntry,
  PopQualificationModifierRecord,
  PopsDataPayload,
  PopTypeRecord,
  ReligionRecord,
  SiteId,
} from "../types";

export type PopBoardTab = "professions" | "calculator" | "modifiers";
export type PopAcceptanceMode = "relations" | "entities";
export type PopHeritageMatch = "same" | "group" | "none";
export type PopTraditionMatch = "shared" | "none";
export type PopReligionMatch = "state" | "trait" | "group" | "none";

export const POP_STRATA_DEFAULT_BY_KEY: Readonly<Record<string, "upper" | "middle" | "lower">> =
  Object.freeze({
    aristocrats: "upper",
    capitalists: "upper",
    academics: "middle",
    bureaucrats: "middle",
    clergymen: "middle",
    engineers: "middle",
    farmers: "middle",
    officers: "middle",
    shopkeepers: "middle",
    clerks: "lower",
    machinists: "lower",
    laborers: "lower",
    peasants: "lower",
    slaves: "lower",
    soldiers: "lower",
  });

export const POP_FALLBACK_NAMES: Readonly<Record<string, { zh: string; en: string }>> =
  Object.freeze({
    academics: { zh: "学者", en: "Academics" },
    aristocrats: { zh: "贵族", en: "Aristocrats" },
    bureaucrats: { zh: "官僚", en: "Bureaucrats" },
    capitalists: { zh: "资本家", en: "Capitalists" },
    clergymen: { zh: "教士", en: "Clergymen" },
    clerks: { zh: "职员", en: "Clerks" },
    engineers: { zh: "工程师", en: "Engineers" },
    farmers: { zh: "农民", en: "Farmers" },
    laborers: { zh: "劳工", en: "Laborers" },
    machinists: { zh: "技工", en: "Machinists" },
    officers: { zh: "军官", en: "Officers" },
    peasants: { zh: "自给农", en: "Peasants" },
    shopkeepers: { zh: "店主", en: "Shopkeepers" },
    slaves: { zh: "奴隶", en: "Slaves" },
    soldiers: { zh: "军人", en: "Servicemen" },
  });

export const POP_MODIFIER_CATEGORY_ORDER = [
  "law",
  "amendment",
  "decree",
  "production_method",
  "interest_group_trait",
  "static_modifier",
] as const;

const POP_ACCEPTANCE_MODIFIER_KEYS = new Set<string>([
  "country_acceptance_primary_culture_add",
  "country_acceptance_homeland_add",
  "country_acceptance_not_homeland_add",
  "country_acceptance_shared_heritage_trait_add",
  "country_acceptance_shared_heritage_trait_group_add",
  "country_acceptance_no_shared_heritage_trait_add",
  "country_acceptance_shared_language_trait_add",
  "country_acceptance_shared_language_trait_group_add",
  "country_acceptance_no_shared_language_trait_add",
  "country_acceptance_shared_tradition_trait_add",
  "country_acceptance_no_shared_tradition_trait_add",
  "country_acceptance_state_religion_add",
  "country_acceptance_shared_religious_trait_add",
  "country_acceptance_shared_religious_trait_group_add",
  "country_acceptance_no_shared_religious_trait_add",
]);

export interface AcceptanceLawOption {
  key: string;
  name: string;
  icon: string;
  modifiers: Record<string, number>;
}

export interface AcceptanceBonusSource {
  id: string;
  kind: "law" | "amendment";
  name: string;
  icon: string;
  allowedLaws: string[];
  modifiers: Record<string, number>;
}

const FALLBACK_CITIZENSHIP_LAWS: ReadonlyArray<{
  key: string;
  icon: string;
  modifiers: Record<string, number>;
}> = [
  {
    key: "law_subjecthood",
    icon: "/assets/laws/imperial_subjecthood.webp",
    modifiers: {
      country_acceptance_primary_culture_add: 100,
      country_acceptance_homeland_add: 30,
      country_acceptance_not_homeland_add: 0,
      country_acceptance_shared_heritage_trait_add: 20,
      country_acceptance_shared_heritage_trait_group_add: 15,
      country_acceptance_no_shared_heritage_trait_add: 0,
      country_acceptance_shared_language_trait_add: 20,
      country_acceptance_shared_language_trait_group_add: 15,
      country_acceptance_no_shared_language_trait_add: 0,
      country_acceptance_shared_tradition_trait_add: 25,
      country_acceptance_no_shared_tradition_trait_add: 0,
    },
  },
  {
    key: "law_official_nationality",
    icon: "/assets/laws/official_nationality.webp",
    modifiers: {
      country_acceptance_primary_culture_add: 100,
      country_acceptance_homeland_add: 30,
      country_acceptance_not_homeland_add: 0,
      country_acceptance_shared_heritage_trait_add: 10,
      country_acceptance_shared_heritage_trait_group_add: 10,
      country_acceptance_no_shared_heritage_trait_add: 10,
      country_acceptance_shared_language_trait_add: 10,
      country_acceptance_shared_language_trait_group_add: 5,
      country_acceptance_no_shared_language_trait_add: 5,
      country_acceptance_shared_tradition_trait_add: 25,
      country_acceptance_no_shared_tradition_trait_add: 0,
    },
  },
  {
    key: "law_ethnostate",
    icon: "/assets/laws/ethnostate.webp",
    modifiers: {
      country_acceptance_primary_culture_add: 100,
      country_acceptance_shared_heritage_trait_add: 20,
      country_acceptance_shared_heritage_trait_group_add: 10,
      country_acceptance_no_shared_heritage_trait_add: -10,
      country_acceptance_shared_language_trait_add: 15,
      country_acceptance_shared_language_trait_group_add: 5,
      country_acceptance_no_shared_language_trait_add: 0,
      country_acceptance_shared_tradition_trait_add: 10,
      country_acceptance_no_shared_tradition_trait_add: 0,
    },
  },
  {
    key: "law_national_supremacy",
    icon: "/assets/laws/national_supremacy.webp",
    modifiers: {
      country_acceptance_primary_culture_add: 100,
      country_acceptance_shared_heritage_trait_add: 40,
      country_acceptance_shared_heritage_trait_group_add: 20,
      country_acceptance_no_shared_heritage_trait_add: -10,
      country_acceptance_shared_language_trait_add: 30,
      country_acceptance_shared_language_trait_group_add: 15,
      country_acceptance_no_shared_language_trait_add: -5,
      country_acceptance_shared_tradition_trait_add: 15,
      country_acceptance_no_shared_tradition_trait_add: 0,
    },
  },
  {
    key: "law_racial_segregation",
    icon: "/assets/laws/racial_segregation.webp",
    modifiers: {
      country_acceptance_primary_culture_add: 100,
      country_acceptance_shared_heritage_trait_add: 60,
      country_acceptance_shared_heritage_trait_group_add: 50,
      country_acceptance_no_shared_heritage_trait_add: -20,
      country_acceptance_shared_language_trait_add: 30,
      country_acceptance_shared_language_trait_group_add: 15,
      country_acceptance_no_shared_language_trait_add: -5,
      country_acceptance_shared_tradition_trait_add: 20,
      country_acceptance_no_shared_tradition_trait_add: 0,
    },
  },
  {
    key: "law_cultural_exclusion",
    icon: "/assets/laws/cultural_exclusion.webp",
    modifiers: {
      country_acceptance_primary_culture_add: 100,
      country_acceptance_shared_heritage_trait_add: 60,
      country_acceptance_shared_heritage_trait_group_add: 50,
      country_acceptance_no_shared_heritage_trait_add: 10,
      country_acceptance_shared_language_trait_add: 50,
      country_acceptance_shared_language_trait_group_add: 25,
      country_acceptance_no_shared_language_trait_add: 10,
      country_acceptance_shared_tradition_trait_add: 25,
      country_acceptance_no_shared_tradition_trait_add: 0,
    },
  },
  {
    key: "law_multicultural",
    icon: "/assets/laws/multicultural.webp",
    modifiers: {
      country_acceptance_primary_culture_add: 100,
      country_acceptance_shared_heritage_trait_add: 60,
      country_acceptance_shared_heritage_trait_group_add: 50,
      country_acceptance_no_shared_heritage_trait_add: 20,
      country_acceptance_shared_language_trait_add: 50,
      country_acceptance_shared_language_trait_group_add: 30,
      country_acceptance_no_shared_language_trait_add: 20,
      country_acceptance_shared_tradition_trait_add: 10,
      country_acceptance_no_shared_tradition_trait_add: 0,
    },
  },
];

const FALLBACK_CHURCH_LAWS: ReadonlyArray<{
  key: string;
  icon: string;
  modifiers: Record<string, number>;
}> = [
  {
    key: "law_state_religion",
    icon: "/assets/laws/state_religion.webp",
    modifiers: {
      country_acceptance_state_religion_add: 25,
      country_acceptance_shared_religious_trait_add: 0,
      country_acceptance_shared_religious_trait_group_add: -10,
      country_acceptance_no_shared_religious_trait_add: -25,
    },
  },
  {
    key: "law_caesaropapism",
    icon: "/assets/laws/caesaropapism.webp",
    modifiers: {
      country_acceptance_state_religion_add: 25,
      country_acceptance_shared_religious_trait_add: 0,
      country_acceptance_shared_religious_trait_group_add: -10,
      country_acceptance_no_shared_religious_trait_add: -25,
    },
  },
  {
    key: "law_millet_system",
    icon: "/assets/laws/people_of_the_book.webp",
    modifiers: {
      country_acceptance_state_religion_add: 25,
      country_acceptance_shared_religious_trait_add: 10,
      country_acceptance_shared_religious_trait_group_add: 10,
      country_acceptance_no_shared_religious_trait_add: -25,
    },
  },
  {
    key: "law_people_of_the_book",
    icon: "/assets/laws/people_of_the_book.webp",
    modifiers: {
      country_acceptance_state_religion_add: 25,
      country_acceptance_shared_religious_trait_add: 5,
      country_acceptance_shared_religious_trait_group_add: 5,
      country_acceptance_no_shared_religious_trait_add: -25,
    },
  },
  {
    key: "law_freedom_of_conscience",
    icon: "/assets/laws/freedom_of_conscience.webp",
    modifiers: {
      country_acceptance_state_religion_add: 20,
      country_acceptance_shared_religious_trait_add: 15,
      country_acceptance_shared_religious_trait_group_add: 5,
      country_acceptance_no_shared_religious_trait_add: 0,
    },
  },
  {
    key: "law_total_separation",
    icon: "/assets/laws/total_separation.webp",
    modifiers: {
      country_acceptance_state_religion_add: 15,
      country_acceptance_shared_religious_trait_add: 15,
      country_acceptance_shared_religious_trait_group_add: 15,
      country_acceptance_no_shared_religious_trait_add: 15,
    },
  },
  {
    key: "law_state_atheism",
    icon: "/assets/laws/state_atheism.webp",
    modifiers: {
      country_acceptance_state_religion_add: 15,
      country_acceptance_shared_religious_trait_add: 0,
      country_acceptance_shared_religious_trait_group_add: -5,
      country_acceptance_no_shared_religious_trait_add: -10,
    },
  },
];

const FALLBACK_ACCEPTANCE_STATUSES = [
  { key: "violent_hostility", threshold: 0, zh: "暴力对抗", en: "Violent Hostility" },
  { key: "cultural_erasure", threshold: 20, zh: "文化抹除", en: "Cultural Erasure" },
  { key: "open_prejudice", threshold: 40, zh: "公开歧视", en: "Open Prejudice" },
  { key: "second_rate_citizen", threshold: 60, zh: "二等公民", en: "Second-rate Citizen" },
  { key: "full_acceptance", threshold: 80, zh: "完全接纳", en: "Full Acceptance" },
] as const;

const CITIZENSHIP_STATUS_QUAL_FALLBACK: Record<string, number> = {
  violent_hostility: -0.5,
  cultural_erasure: -0.3,
  open_prejudice: -0.1,
  second_rate_citizen: 0,
  full_acceptance: 0,
};

export const POP_SOCIAL_HIERARCHY_LAWS = [
  { key: "law_hindu_caste_enforced", hierarchy: "british_indian_caste_system" },
  { key: "law_hindu_caste_codified", hierarchy: "british_indian_caste_system" },
  { key: "law_strict_edo_system", hierarchy: "edo_system" },
  { key: "law_intermediate_edo_system", hierarchy: "edo_system" },
  { key: "law_lax_edo_system", hierarchy: "edo_system" },
] as const;

const SOCIAL_HIERARCHIES_FALLBACK: Record<
  string,
  { key: string; classes: Array<{ key: string; allowed_professions: string[] }> }
> = {
  british_indian_caste_system: {
    key: "british_indian_caste_system",
    classes: [
      { key: "brahmins", allowed_professions: ["academics", "bureaucrats", "clergymen"] },
      { key: "kshatriyas", allowed_professions: ["aristocrats", "capitalists", "engineers", "officers"] },
      { key: "vaishyas", allowed_professions: ["clerks", "farmers", "shopkeepers"] },
      { key: "shudras", allowed_professions: ["laborers", "machinists", "peasants", "soldiers"] },
      { key: "dalit", allowed_professions: ["slaves"] },
    ],
  },
  edo_system: {
    key: "edo_system",
    classes: [
      { key: "strata_samurai_high", allowed_professions: ["aristocrats", "academics", "officers"] },
      { key: "strata_samurai_low", allowed_professions: ["bureaucrats", "soldiers"] },
      { key: "strata_religious", allowed_professions: ["clergymen"] },
      { key: "strata_commoners_peasants", allowed_professions: ["farmers", "laborers", "peasants"] },
      {
        key: "strata_commoners_townspeople",
        allowed_professions: ["capitalists", "shopkeepers", "clerks", "machinists", "engineers"],
      },
      { key: "strata_outcastes", allowed_professions: ["slaves"] },
    ],
  },
};

export interface PopCalcState {
  sourcePop: string;
  workforce: number;
  literacy: number;
  wealth: number;
  acceptanceMode: PopAcceptanceMode;
  citizenshipLaw: string;
  churchLaw: string;
  acceptanceBonusIds: string[];
  isPrimaryCulture: boolean;
  heritageMatch: PopHeritageMatch;
  languageMatch: PopHeritageMatch;
  traditionMatch: PopTraditionMatch;
  isHomeland: boolean;
  religionMatch: PopReligionMatch;
  primaryCultureKey: string;
  popCultureKey: string;
  stateReligionKey: string;
  popReligionKey: string;
  isSerfdomPeasant: boolean;
  totalSeparation: boolean;
  peasantLevies: boolean;
  warriorCaste: boolean;
  isAtheist: boolean;
  deployedWar: boolean;
  stateMultPct: number;
  activeModifierIds: string[];
  socialHierarchyLaw: string;
}

export interface PopCalcPreset {
  id: string;
  labelZh: string;
  labelEn: string;
  patch: Partial<PopCalcState>;
}

export const POP_CALC_PRESETS: readonly PopCalcPreset[] = [
  {
    id: "serfPeasant",
    labelZh: "农奴制自给农",
    labelEn: "Serfdom Peasants",
    patch: {
      sourcePop: "peasants",
      workforce: 10000,
      literacy: 15,
      wealth: 8,
      acceptanceMode: "relations",
      citizenshipLaw: "law_subjecthood",
      churchLaw: "law_state_religion",
      acceptanceBonusIds: [],
      isPrimaryCulture: true,
      isHomeland: true,
      religionMatch: "state",
      isSerfdomPeasant: true,
      totalSeparation: false,
      peasantLevies: true,
      warriorCaste: false,
      isAtheist: false,
      deployedWar: false,
      stateMultPct: 0,
      activeModifierIds: [],
      socialHierarchyLaw: "",
    },
  },
  {
    id: "literateLaborer",
    labelZh: "识字工坊劳工",
    labelEn: "Literate Laborers",
    patch: {
      sourcePop: "laborers",
      workforce: 10000,
      literacy: 35,
      wealth: 12,
      acceptanceMode: "relations",
      citizenshipLaw: "law_national_supremacy",
      churchLaw: "law_freedom_of_conscience",
      acceptanceBonusIds: [],
      isPrimaryCulture: true,
      isHomeland: true,
      religionMatch: "state",
      isSerfdomPeasant: false,
      totalSeparation: false,
      peasantLevies: false,
      warriorCaste: false,
      isAtheist: false,
      deployedWar: false,
      stateMultPct: 25,
      activeModifierIds: [],
      socialHierarchyLaw: "",
    },
  },
  {
    id: "industrialMachinist",
    labelZh: "工业化技工",
    labelEn: "Industrial Machinists",
    patch: {
      sourcePop: "machinists",
      workforce: 10000,
      literacy: 55,
      wealth: 18,
      acceptanceMode: "relations",
      citizenshipLaw: "law_cultural_exclusion",
      churchLaw: "law_freedom_of_conscience",
      acceptanceBonusIds: [],
      isPrimaryCulture: true,
      isHomeland: true,
      religionMatch: "state",
      isSerfdomPeasant: false,
      totalSeparation: false,
      peasantLevies: false,
      warriorCaste: false,
      isAtheist: false,
      deployedWar: false,
      stateMultPct: 25,
      activeModifierIds: [],
      socialHierarchyLaw: "",
    },
  },
  {
    id: "colonialPop",
    labelZh: "低接纳殖民人群",
    labelEn: "Low-Acceptance Colonial Pop",
    patch: {
      sourcePop: "peasants",
      workforce: 10000,
      literacy: 15,
      wealth: 9,
      acceptanceMode: "relations",
      citizenshipLaw: "law_racial_segregation",
      churchLaw: "law_state_religion",
      acceptanceBonusIds: [],
      isPrimaryCulture: false,
      heritageMatch: "none",
      languageMatch: "none",
      traditionMatch: "none",
      isHomeland: false,
      religionMatch: "none",
      isSerfdomPeasant: false,
      totalSeparation: false,
      peasantLevies: false,
      warriorCaste: false,
      isAtheist: false,
      deployedWar: false,
      stateMultPct: 0,
      activeModifierIds: [],
      socialHierarchyLaw: "",
    },
  },
  {
    id: "educatedClerk",
    labelZh: "高识字职员",
    labelEn: "Educated Clerks",
    patch: {
      sourcePop: "clerks",
      workforce: 10000,
      literacy: 70,
      wealth: 22,
      acceptanceMode: "relations",
      citizenshipLaw: "law_multicultural",
      churchLaw: "law_total_separation",
      acceptanceBonusIds: [],
      isPrimaryCulture: true,
      isHomeland: true,
      religionMatch: "state",
      isSerfdomPeasant: false,
      totalSeparation: true,
      peasantLevies: false,
      warriorCaste: false,
      isAtheist: false,
      deployedWar: false,
      stateMultPct: 25,
      activeModifierIds: [],
      socialHierarchyLaw: "",
    },
  },
];

export function createDefaultPopCalcState(): PopCalcState {
  return {
    sourcePop: "peasants",
    workforce: 10000,
    literacy: 30,
    wealth: 15,
    acceptanceMode: "relations",
    citizenshipLaw: "law_national_supremacy",
    churchLaw: "law_freedom_of_conscience",
    acceptanceBonusIds: [],
    isPrimaryCulture: true,
    heritageMatch: "same",
    languageMatch: "same",
    traditionMatch: "none",
    isHomeland: true,
    religionMatch: "state",
    primaryCultureKey: "",
    popCultureKey: "",
    stateReligionKey: "",
    popReligionKey: "",
    isSerfdomPeasant: false,
    totalSeparation: false,
    peasantLevies: false,
    warriorCaste: false,
    isAtheist: false,
    deployedWar: false,
    stateMultPct: 0,
    activeModifierIds: [],
    socialHierarchyLaw: "",
  };
}

export function getPopDisplayName(
  popKey: string,
  popRecord: PopTypeRecord | null | undefined,
  i18n: I18nRuntime,
): string {
  if (popRecord?.loc?.name) {
    const loc = entityText(i18n, popRecord, "name", "");
    if (loc && loc !== popKey) return loc;
  }
  const fb = POP_FALLBACK_NAMES[popKey];
  if (fb) return pickBilingualText(i18n.locale, fb.zh, fb.en);
  return popKey;
}

export function getPopStrataLabel(strata: string, locale: Locale): string {
  if (strata === "upper") return tLocale(locale, "v2.ui.3ab418c8", "Upper Strata");
  if (strata === "middle") return tLocale(locale, "v2.ui.62196eb6", "Middle Strata");
  if (strata === "lower") return tLocale(locale, "v2.ui.d9e58642", "Lower Strata");
  return strata;
}

export function getPopIconUrl(popKey: string, record?: PopTypeRecord | null): string {
  const raw = record?.icon || "";
  if (raw) {
    return raw.startsWith("/") ? raw : `/${raw.replace(/^\/+/, "")}`;
  }
  return `/assets/pops/${encodeURIComponent(popKey)}.webp`;
}

export function getPopModifierModChange(
  item: PopQualificationModifierRecord,
  siteId: SiteId,
): ModChangeInfo | null {
  if (typeof item.vc_change === "string" && item.vc_change) {
    return normalizeModChange({ vc_change_kind: item.vc_change }, siteId);
  }
  return normalizeModChange(
    {
      mod_change: item.mod_change,
      vc_change_kind: item.vc_change_kind,
      vc_change_fields: item.vc_change_fields,
      vc_change: typeof item.vc_change === "object" ? item.vc_change : undefined,
    },
    siteId,
  );
}

export function getPopModCategoryLabel(category: string, locale: Locale): string {
  const map: Record<string, { zh: string; en: string }> = {
    law: { zh: "法律", en: "Law" },
    amendment: { zh: "法律修正案", en: "Law Amendment" },
    decree: { zh: "法令", en: "Decree" },
    production_method: { zh: "生产方式", en: "Production Method" },
    interest_group_trait: { zh: "利益集团特质", en: "IG Trait" },
    static_modifier: { zh: "状态修正", en: "Static Modifier" },
  };
  return (pickBilingualText(locale, map[category]?.zh, map[category]?.en)) || category;
}

function extractAcceptanceModifiers(
  modList: Array<{ key?: string; value?: unknown }> | Record<string, unknown> | undefined,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (Array.isArray(modList)) {
    for (const m of modList) {
      const k = String(m?.key || "");
      if (!POP_ACCEPTANCE_MODIFIER_KEYS.has(k)) continue;
      const val = Number(m?.value);
      if (Number.isFinite(val)) out[k] = (out[k] || 0) + val;
    }
  } else if (modList && typeof modList === "object") {
    for (const [k, raw] of Object.entries(modList)) {
      if (!POP_ACCEPTANCE_MODIFIER_KEYS.has(k)) continue;
      const val = Number(raw);
      if (Number.isFinite(val)) out[k] = (out[k] || 0) + val;
    }
  }
  return out;
}

function fallbackLawName(key: string, locale: Locale): string {
  const zh: Record<string, string> = {
    law_subjecthood: "臣民身份",
    law_official_nationality: "官方民族性",
    law_ethnostate: "族裔国家",
    law_national_supremacy: "民族至上",
    law_racial_segregation: "种族隔离",
    law_cultural_exclusion: "文化排斥",
    law_multicultural: "文化多元",
    law_pan_islamism: "泛伊斯兰主义",
    law_state_religion: "国教",
    law_caesaropapism: "普世政教合一",
    law_millet_system: "米勒特制",
    law_people_of_the_book: "有经人",
    law_freedom_of_conscience: "信仰自由",
    law_total_separation: "完全分离",
    law_state_atheism: "国家无神论",
    law_no_colonial_affairs: "无殖民事务",
    law_hindu_caste_enforced: "实施种姓制度",
    law_hindu_caste_codified: "种姓制度法典化",
    law_strict_edo_system: "严格等级秩序",
    law_intermediate_edo_system: "松动等级秩序",
    law_lax_edo_system: "宽松等级秩序",
  };
  const en: Record<string, string> = {
    law_subjecthood: "Subjecthood",
    law_official_nationality: "Official Nationality",
    law_ethnostate: "Ethnostate",
    law_national_supremacy: "National Supremacy",
    law_racial_segregation: "Racial Segregation",
    law_cultural_exclusion: "Cultural Exclusion",
    law_multicultural: "Multiculturalism",
    law_pan_islamism: "Pan-Islamism",
    law_state_religion: "State Religion",
    law_caesaropapism: "Caesaropapism",
    law_millet_system: "Millet System",
    law_people_of_the_book: "People of the Book",
    law_freedom_of_conscience: "Freedom of Conscience",
    law_total_separation: "Total Separation",
    law_state_atheism: "State Atheism",
    law_no_colonial_affairs: "No Colonial Affairs",
    law_hindu_caste_enforced: "Caste System Enforced",
    law_hindu_caste_codified: "Caste System Codified",
    law_strict_edo_system: "Rigid Status Order",
    law_intermediate_edo_system: "Loosened Status Order",
    law_lax_edo_system: "Lax Status Order",
  };
  return (!isChineseLocale(locale) ? en[key] : zh[key]) || key;
}

export function getAcceptanceCitizenshipLaws(
  laws: readonly LawRecord[],
  i18n: I18nRuntime,
  siteId: SiteId = "vic3",
): AcceptanceLawOption[] {
  const matched = laws.filter((l) => l.group_key === "lawgroup_citizenship");
  if (matched.length > 0) {
    return matched.map((l) => ({
      key: l.key,
      name: entityText(i18n, l, "name", fallbackLawName(l.key, i18n.locale)),
      icon: lawIconUrl(l.icon || l.key.replace(/^law_/, ""), siteId),
      modifiers: extractAcceptanceModifiers(l.modifiers),
    }));
  }
  return FALLBACK_CITIZENSHIP_LAWS.map((item) => ({
    key: item.key,
    name: fallbackLawName(item.key, i18n.locale),
    icon: item.icon,
    modifiers: { ...item.modifiers },
  }));
}

export function getAcceptanceChurchLaws(
  laws: readonly LawRecord[],
  i18n: I18nRuntime,
  siteId: SiteId = "vic3",
): AcceptanceLawOption[] {
  const matched = laws.filter((l) => l.group_key === "lawgroup_church_and_state");
  if (matched.length > 0) {
    return matched.map((l) => ({
      key: l.key,
      name: entityText(i18n, l, "name", fallbackLawName(l.key, i18n.locale)),
      icon: lawIconUrl(l.icon || l.key.replace(/^law_/, ""), siteId),
      modifiers: extractAcceptanceModifiers(l.modifiers),
    }));
  }
  return FALLBACK_CHURCH_LAWS.map((item) => ({
    key: item.key,
    name: fallbackLawName(item.key, i18n.locale),
    icon: item.icon,
    modifiers: { ...item.modifiers },
  }));
}

export function getAcceptanceBonusSources(
  laws: readonly LawRecord[],
  lawAmendments: readonly LawAmendmentRecord[],
  i18n: I18nRuntime,
  siteId: SiteId = "vic3",
): AcceptanceBonusSource[] {
  const out: AcceptanceBonusSource[] = [];
  const seen = new Set<string>();
  for (const law of laws) {
    if (
      !law.key ||
      law.group_key === "lawgroup_citizenship" ||
      law.group_key === "lawgroup_church_and_state"
    ) {
      continue;
    }
    const accMods = extractAcceptanceModifiers(law.modifiers);
    if (Object.keys(accMods).length === 0) continue;
    seen.add(law.key);
    out.push({
      id: law.key,
      kind: "law",
      name: entityText(i18n, law, "name", fallbackLawName(law.key, i18n.locale)),
      icon: lawIconUrl(law.icon || law.key.replace(/^law_/, ""), siteId),
      allowedLaws: [],
      modifiers: accMods,
    });
  }
  for (const a of lawAmendments) {
    if (!a.key || seen.has(a.key)) continue;
    const accMods = extractAcceptanceModifiers(a.modifiers);
    if (Object.keys(accMods).length === 0) continue;
    seen.add(a.key);
    const parents: string[] = [];
    if (a.parent_law) parents.push(a.parent_law);
    for (const al of a.allowed_laws || []) {
      const k = typeof al === "string" ? al : al?.key;
      if (k) parents.push(k);
    }
    out.push({
      id: a.key,
      kind: "amendment",
      name: entityText(i18n, a, "name", a.key),
      icon: "/assets/home/law_enforcement.png",
      allowedLaws: [...new Set(parents)],
      modifiers: accMods,
    });
  }
  return out;
}

export interface PopAcceptanceStatusResult {
  key: string;
  threshold: number;
  label: string;
}

export function resolveAcceptanceStatus(
  score: number,
  popsData: PopsDataPayload | null | undefined,
  i18n: I18nRuntime,
): PopAcceptanceStatusResult {
  const num = Math.max(0, Math.min(100, Number(score) || 0));
  const rawList =
    popsData?.acceptanceStatuses && popsData.acceptanceStatuses.length > 0
      ? [...popsData.acceptanceStatuses].sort((a, b) => a.threshold - b.threshold)
      : [...FALLBACK_ACCEPTANCE_STATUSES];
  let matched = rawList[0];
  for (const item of rawList) {
    if (num >= Number(item.threshold)) matched = item;
  }
  const fb = FALLBACK_ACCEPTANCE_STATUSES.find((x) => x.key === matched.key);
  const label =
    "loc" in matched && matched.loc?.name
      ? entityText(i18n, matched, "name", pickBilingualText(i18n.locale, fb?.zh || matched.key, fb?.en || matched.key))
      : pickBilingualText(i18n.locale, fb?.zh || matched.key, fb?.en || matched.key);
  return {
    key: matched.key,
    threshold: Number(matched.threshold),
    label,
  };
}

function getCitizenshipStatusQualMult(
  citizenshipLawKey: string,
  statusKey: string,
  popsData: PopsDataPayload | null | undefined,
): number {
  if (!citizenshipLawKey || !statusKey) return 0;
  const modKey = `country_qualification_growth_${statusKey}_mult`;
  const rec = (popsData?.modifiers || []).find((m) => m.id === `law:${citizenshipLawKey}`);
  if (rec) {
    let total = 0;
    let found = false;
    for (const m of rec.modifiers || []) {
      if (m.key === modKey && Number.isFinite(Number(m.value))) {
        total += Number(m.value);
        found = true;
      }
    }
    return found ? total : 0;
  }
  if (citizenshipLawKey === "law_pan_islamism") {
    return statusKey === "full_acceptance" || statusKey === "second_rate_citizen" ? 1 : 0;
  }
  if (
    [
      "law_subjecthood",
      "law_official_nationality",
      "law_ethnostate",
      "law_national_supremacy",
      "law_racial_segregation",
      "law_cultural_exclusion",
    ].includes(citizenshipLawKey)
  ) {
    return CITIZENSHIP_STATUS_QUAL_FALLBACK[statusKey] || 0;
  }
  return 0;
}

export interface PopAcceptanceEvaluation {
  culturalRaw: number;
  culturalScore: number;
  religiousRaw: number;
  combinedAcceptance: number;
  status: PopAcceptanceStatusResult;
  culturalStatus: PopAcceptanceStatusResult;
  lawStatusQualPct: number;
  culturalParts: Array<{ key: string; label: string; value: number }>;
  religiousParts: Array<{ key: string; label: string; value: number }>;
}

export function evaluatePopAcceptance(
  calcState: PopCalcState,
  options: {
    laws: readonly LawRecord[];
    lawAmendments: readonly LawAmendmentRecord[];
    cultures: readonly CultureRecord[];
    religions: readonly ReligionRecord[];
    popsData: PopsDataPayload | null | undefined;
    i18n: I18nRuntime;
    siteId?: SiteId;
  },
): PopAcceptanceEvaluation {
  const { laws, lawAmendments, cultures, religions, popsData, i18n, siteId = "vic3" } = options;
  const isEn = !isChineseLocale(i18n.locale);

  const citLaws = getAcceptanceCitizenshipLaws(laws, i18n, siteId);
  const chLaws = getAcceptanceChurchLaws(laws, i18n, siteId);
  const bonusSources = getAcceptanceBonusSources(laws, lawAmendments, i18n, siteId);

  const selectedCit = citLaws.find((l) => l.key === calcState.citizenshipLaw) || citLaws[0];
  const selectedChurch =
    chLaws.find((l) => l.key === calcState.churchLaw) ||
    chLaws.find((l) => l.key === "law_freedom_of_conscience") ||
    chLaws[0];
  const activeBonusSet = new Set(calcState.acceptanceBonusIds || []);

  const totals: Record<string, number> = {};
  const acc = (m?: Record<string, number>) => {
    for (const [k, v] of Object.entries(m || {})) {
      if (Number.isFinite(v)) totals[k] = (totals[k] || 0) + v;
    }
  };
  acc(selectedCit?.modifiers);
  acc(selectedChurch?.modifiers);
  for (const src of bonusSources) {
    if (activeBonusSet.has(src.id)) acc(src.modifiers);
  }

  let isPrimaryCulture = calcState.isPrimaryCulture;
  let heritageMatch: PopHeritageMatch = calcState.heritageMatch;
  let languageMatch: PopHeritageMatch = calcState.languageMatch;
  let traditionMatch: PopTraditionMatch = calcState.traditionMatch;
  let religionMatch: PopReligionMatch = calcState.religionMatch;

  if (calcState.acceptanceMode === "entities" && cultures.length > 0 && religions.length > 0) {
    const cMap = new Map(cultures.map((c) => [c.key, c]));
    const rMap = new Map(religions.map((r) => [r.key, r]));
    const priC = cMap.get(calcState.primaryCultureKey);
    const popC = cMap.get(calcState.popCultureKey);
    if (priC && popC) {
      isPrimaryCulture = priC.key === popC.key;
      const pHer = priC.heritage?.key || "";
      const tHer = popC.heritage?.key || "";
      const pHerG = priC.heritage?.group_key || priC.heritage_group?.key || "";
      const tHerG = popC.heritage?.group_key || popC.heritage_group?.key || "";
      heritageMatch =
        pHer && tHer && pHer === tHer
          ? "same"
          : pHerG && tHerG && pHerG === tHerG
            ? "group"
            : "none";

      const pLang = priC.language?.key || "";
      const tLang = popC.language?.key || "";
      const pLangG = priC.language?.group_key || priC.language_group?.key || "";
      const tLangG = popC.language?.group_key || popC.language_group?.key || "";
      languageMatch =
        pLang && tLang && pLang === tLang
          ? "same"
          : pLangG && tLangG && pLangG === tLangG
            ? "group"
            : "none";

      const pTradKeys = new Set(
        (priC.traditions || []).map((t) => (typeof t === "string" ? t : t.key)),
      );
      const hasSharedTrad = (popC.traditions || []).some((t) =>
        pTradKeys.has(typeof t === "string" ? t : t.key),
      );
      traditionMatch = hasSharedTrad ? "shared" : "none";
    }

    const effectiveStateRelKey =
      selectedChurch?.key === "law_state_atheism" ? "atheist" : calcState.stateReligionKey;
    const stR = rMap.get(effectiveStateRelKey);
    const popR = rMap.get(calcState.popReligionKey);
    if (stR && popR) {
      if (stR.key === popR.key) religionMatch = "state";
      else if (stR.heritage_key && popR.heritage_key && stR.heritage_key === popR.heritage_key)
        religionMatch = "trait";
      else if (
        stR.heritage_group_key &&
        popR.heritage_group_key &&
        stR.heritage_group_key === popR.heritage_group_key
      )
        religionMatch = "group";
      else religionMatch = "none";
    }
  }

  const culturalParts: Array<{ key: string; label: string; value: number }> = [];
  let culturalRaw = 0;

  if (isPrimaryCulture) {
    const val = Number(totals.country_acceptance_primary_culture_add ?? 100);
    culturalRaw += val;
    culturalParts.push({
      key: "primary_culture",
      label: tLocale(i18n.locale, "board.country.primaryCulture", "Primary culture"),
      value: val,
    });
  } else {
    const herKey =
      heritageMatch === "same"
        ? "country_acceptance_shared_heritage_trait_add"
        : heritageMatch === "group"
          ? "country_acceptance_shared_heritage_trait_group_add"
          : "country_acceptance_no_shared_heritage_trait_add";
    const herVal = Number(totals[herKey] ?? 0);
    culturalRaw += herVal;
    culturalParts.push({
      key: "heritage",
      label: isEn
        ? heritageMatch === "same"
          ? "Shared heritage"
          : heritageMatch === "group"
            ? "Shared heritage group"
            : "No shared heritage"
        : heritageMatch === "same"
          ? "同传承"
          : heritageMatch === "group"
            ? "同传承组"
            : "无共享传承",
      value: herVal,
    });

    const langKey =
      languageMatch === "same"
        ? "country_acceptance_shared_language_trait_add"
        : languageMatch === "group"
          ? "country_acceptance_shared_language_trait_group_add"
          : "country_acceptance_no_shared_language_trait_add";
    const langVal = Number(totals[langKey] ?? 0);
    culturalRaw += langVal;
    culturalParts.push({
      key: "language",
      label: isEn
        ? languageMatch === "same"
          ? "Shared language"
          : languageMatch === "group"
            ? "Shared language group"
            : "No shared language"
        : languageMatch === "same"
          ? "同语言"
          : languageMatch === "group"
            ? "同语言组"
            : "无共享语言",
      value: langVal,
    });

    const tradKey =
      traditionMatch === "shared"
        ? "country_acceptance_shared_tradition_trait_add"
        : "country_acceptance_no_shared_tradition_trait_add";
    const tradVal = Number(totals[tradKey] ?? 0);
    if (tradVal !== 0 || traditionMatch === "shared") {
      culturalRaw += tradVal;
      culturalParts.push({
        key: "tradition",
        label: isEn
          ? traditionMatch === "shared"
            ? "Shared tradition"
            : "No shared tradition"
          : traditionMatch === "shared"
            ? "共享传统"
            : "无共享传统",
        value: tradVal,
      });
    }
  }

  const hlKey = calcState.isHomeland
    ? "country_acceptance_homeland_add"
    : "country_acceptance_not_homeland_add";
  const hlVal = Number(totals[hlKey] ?? 0);
  if (hlVal !== 0) {
    culturalRaw += hlVal;
    culturalParts.push({
      key: "homeland",
      label: isEn
        ? calcState.isHomeland
          ? "Homeland"
          : "Non-homeland"
        : calcState.isHomeland
          ? "处于本土"
          : "非本土",
      value: hlVal,
    });
  }

  const relKeyMap: Record<PopReligionMatch, string> = {
    state: "country_acceptance_state_religion_add",
    trait: "country_acceptance_shared_religious_trait_add",
    group: "country_acceptance_shared_religious_trait_group_add",
    none: "country_acceptance_no_shared_religious_trait_add",
  };
  const relLabelMap: Record<PopReligionMatch, string> = isEn
    ? {
        state: "State religion",
        trait: "Shared religious trait",
        group: "Shared religious group",
        none: "Different religion",
      }
    : {
        state: "国教",
        trait: "同宗教特质",
        group: "同宗教特质组",
        none: "不同宗教",
      };
  const religiousRaw = Number(totals[relKeyMap[religionMatch]] ?? 0);
  const religiousParts = [
    { key: "religion", label: relLabelMap[religionMatch], value: religiousRaw },
  ];

  const culturalScore = Math.max(0, Math.min(100, culturalRaw));
  const combinedAcceptance = Math.max(0, Math.min(100, culturalRaw + religiousRaw));
  const status = resolveAcceptanceStatus(combinedAcceptance, popsData, i18n);
  const culturalStatus = resolveAcceptanceStatus(culturalScore, popsData, i18n);
  const lawStatusQualMult = getCitizenshipStatusQualMult(selectedCit?.key || "", status.key, popsData);

  return {
    culturalRaw,
    culturalScore,
    religiousRaw,
    combinedAcceptance,
    status,
    culturalStatus,
    lawStatusQualPct: Math.round(lawStatusQualMult * 100),
    culturalParts,
    religiousParts,
  };
}

export interface PopQualificationFactor {
  kind: "add" | "multiply" | "set" | "add_pct";
  labelKey: string;
  value: number;
  tone: "pos" | "neg" | "neutral";
}

export interface PopQualificationResult {
  key: string;
  canAlwaysHire: boolean;
  status: "active" | "blocked_serfdom" | "blocked_threshold" | "blocked_law" | "decay" | "always_hire";
  basePotential: number | null;
  potential: number | null;
  effectiveMult: number | null;
  monthlyChange: number | null;
  seededAmount: number | null;
  factors: PopQualificationFactor[];
}

function resolveSocialClass(
  popKey: string,
  hierarchyKey: string,
  popsData: PopsDataPayload | null | undefined,
): string {
  const hier = popsData?.socialHierarchies?.[hierarchyKey] || SOCIAL_HIERARCHIES_FALLBACK[hierarchyKey];
  if (!hier?.classes) return "";
  for (const cls of hier.classes) {
    if (Array.isArray(cls.allowed_professions) && cls.allowed_professions.includes(popKey)) {
      return cls.key;
    }
  }
  return "";
}

function resolveSocialHierarchyEffect(
  sourcePop: string,
  targetPop: string,
  calcState: PopCalcState,
  popsData: PopsDataPayload | null | undefined,
): { multPct: number; classAdd: number } {
  const mods = popsData?.modifiers || [];
  let hierarchyKey = "";
  let multSum = 0;

  if (calcState.socialHierarchyLaw) {
    const spec = POP_SOCIAL_HIERARCHY_LAWS.find((h) => h.key === calcState.socialHierarchyLaw);
    hierarchyKey =
      spec?.hierarchy ||
      (calcState.socialHierarchyLaw.includes("edo") ? "edo_system" : "british_indian_caste_system");
    const lawItem = mods.find((m) => m.id === `law:${calcState.socialHierarchyLaw}`);
    const srcClass = resolveSocialClass(sourcePop, hierarchyKey, popsData);
    const dstClass = resolveSocialClass(targetPop, hierarchyKey, popsData);
    if (lawItem && srcClass && dstClass) {
      const sameClass = srcClass === dstClass;
      const candidates = new Set([
        `country_${dstClass}_qualification_growth_mult`,
        sameClass
          ? `country_${dstClass}_qualification_growth_same_class_mult`
          : `country_${dstClass}_qualification_growth_other_class_mult`,
      ]);
      for (const m of lawItem.modifiers || []) {
        if (candidates.has(m.key) && Number.isFinite(Number(m.value))) {
          multSum += Number(m.value);
        }
      }
    }
  }

  let classAdd = 0;
  if (calcState.activeModifierIds.length > 0) {
    const addHier = hierarchyKey || "british_indian_caste_system";
    const dstClass = resolveSocialClass(targetPop, addHier, popsData);
    if (dstClass) {
      const addKey = `country_${dstClass}_qualification_growth_add`;
      for (const id of calcState.activeModifierIds) {
        const item = mods.find((m) => m.id === id);
        for (const m of item?.modifiers || []) {
          if (m.key === addKey && Number.isFinite(Number(m.value))) {
            classAdd += Number(m.value);
          }
        }
      }
    }
  }

  return { multPct: Math.round(multSum * 100), classAdd };
}

function resolveActiveModifiersPct(
  calcState: PopCalcState,
  popsData: PopsDataPayload | null | undefined,
  statusKey: string,
  citizenshipLawKeys: ReadonlySet<string>,
): number {
  const mods = popsData?.modifiers || [];
  const statusMultKey = statusKey ? `country_qualification_growth_${statusKey}_mult` : "";
  let totalPct = 0;
  for (const id of new Set(calcState.activeModifierIds)) {
    const item = mods.find((m) => m.id === id);
    if (!item) continue;
    const isCitLaw = item.category === "law" && citizenshipLawKeys.has(item.key);
    for (const m of item.modifiers || []) {
      if (m.key === "state_pop_qualifications_mult" && Number.isFinite(Number(m.value))) {
        totalPct += Math.round(Number(m.value) * 100);
      } else if (!isCitLaw && statusMultKey && m.key === statusMultKey && Number.isFinite(Number(m.value))) {
        totalPct += Math.round(Number(m.value) * 100);
      }
    }
  }
  return totalPct;
}

/**
 * Faithful 2.x TypeScript port of Victoria 3 `common/pop_types/*.txt` qualification engine.
 */
export function evaluatePopQualification(
  targetPopKey: string,
  calcState: PopCalcState,
  acceptance: PopAcceptanceEvaluation,
  options: {
    popsData?: PopsDataPayload | null;
    citizenshipLawKeys?: ReadonlySet<string>;
  } = {},
): PopQualificationResult {
  const pd = options.popsData || null;
  const updateFactor = Number.isFinite(Number(pd?.defines?.QUALIFICATIONS_UPDATE_FACTOR))
    ? Number(pd!.defines!.QUALIFICATIONS_UPDATE_FACTOR)
    : 0.0003;
  const startMonths = Number.isFinite(Number(pd?.defines?.QUALIFICATIONS_NUM_MONTHS_AT_START))
    ? Number(pd!.defines!.QUALIFICATIONS_NUM_MONTHS_AT_START)
    : 60;

  if (["laborers", "peasants", "slaves", "soldiers"].includes(targetPopKey)) {
    return {
      key: targetPopKey,
      canAlwaysHire: true,
      status: "always_hire",
      basePotential: null,
      potential: null,
      effectiveMult: null,
      monthlyChange: null,
      seededAmount: null,
      factors: [],
    };
  }

  const sourcePop = calcState.sourcePop || "peasants";
  const sourceStrata = POP_STRATA_DEFAULT_BY_KEY[sourcePop] || "lower";
  const workforce = Math.max(0, Number(calcState.workforce) || 0);
  const lit = Math.max(0, Math.min(100, Number(calcState.literacy) || 0)) / 100;
  const wealth = Math.max(1, Math.min(99, Number(calcState.wealth) || 1));

  const culturalAcceptance = acceptance.culturalScore;
  const religiousScore = acceptance.religiousRaw;
  const popAcceptance = acceptance.combinedAcceptance;

  const serfdom = Boolean(calcState.isSerfdomPeasant) && sourcePop === "peasants";
  const totalSeparation = Boolean(calcState.totalSeparation) || calcState.churchLaw === "law_total_separation";
  const peasantLevies = Boolean(calcState.peasantLevies);
  const warriorCaste = Boolean(calcState.warriorCaste);
  const isAtheist = Boolean(calcState.isAtheist);
  const deployedWar = Boolean(calcState.deployedWar) && sourcePop === "soldiers";
  const stateMultPct = Number(calcState.stateMultPct) || 0;

  const factors: PopQualificationFactor[] = [];
  const addFactor = (
    kind: PopQualificationFactor["kind"],
    labelKey: string,
    value: number,
    tone: PopQualificationFactor["tone"] = "neutral",
  ) => {
    factors.push({ kind, labelKey, value, tone });
  };

  let status: PopQualificationResult["status"] = "active";
  let basePotential = 0;
  let potential = 0;
  let mult = 1;

  switch (targetPopKey) {
    case "academics": {
      if (!serfdom && lit > 0.2) {
        const litPart = (lit - 0.2) * 20;
        const wealthPart = wealth / 10;
        basePotential = litPart + wealthPart;
        addFactor("add", "literacy", litPart, "pos");
        addFactor("add", "wealth", wealthPart, "pos");
        if (sourcePop === "clerks") {
          mult *= 5;
          addFactor("multiply", "favored_clerks", 5, "pos");
        }
        if (sourcePop === "aristocrats") {
          mult *= 5;
          addFactor("multiply", "favored_aristocrats", 5, "pos");
        }
        if (culturalAcceptance < 60) {
          mult *= 0.1;
          addFactor("multiply", "cultural_discrimination", 0.1, "neg");
        }
        potential = basePotential * mult;
      } else if (serfdom) {
        status = "blocked_serfdom";
        addFactor("set", "serfdom", 0, "neg");
      } else {
        status = "decay";
        potential = -1;
        addFactor("set", "insufficient_literacy", -1, "neg");
      }
      break;
    }

    case "aristocrats": {
      if (!serfdom && wealth >= 15) {
        const wealthPart = (wealth - 14) / 20 + Math.max(0, (wealth - 20) / 5);
        const litFactor = 0.5 + lit / 2;
        basePotential = wealthPart * litFactor;
        addFactor("add", "wealth", wealthPart, "pos");
        addFactor("multiply", "literacy_scale", litFactor, litFactor >= 1 ? "pos" : "neg");
        if (sourcePop === "bureaucrats") {
          mult *= 2;
          addFactor("multiply", "favored_bureaucrats", 2, "pos");
        } else if (sourcePop === "officers") {
          mult *= 3;
          addFactor("multiply", "favored_officers", 3, "pos");
        } else if (sourcePop === "farmers" || sourcePop === "clergymen") {
          mult *= 5;
          addFactor("multiply", `favored_${sourcePop}`, 5, "pos");
        }
        if (culturalAcceptance < 60) {
          mult *= 0.1;
          addFactor("multiply", "cultural_discrimination", 0.1, "neg");
        }
        potential = basePotential * mult;
      } else if (serfdom) {
        status = "blocked_serfdom";
        addFactor("set", "serfdom", 0, "neg");
      } else {
        status = "decay";
        potential = -2;
        addFactor("set", "insufficient_wealth", -2, "neg");
      }
      break;
    }

    case "bureaucrats": {
      if (!serfdom && lit > 0.2) {
        basePotential = (lit - 0.2) * 20;
        addFactor("add", "literacy", basePotential, "pos");
        if (popAcceptance >= 80) {
          mult *= 2;
          addFactor("multiply", "acceptance_full", 2, "pos");
        } else if (popAcceptance >= 60) {
          mult *= 1.5;
          addFactor("multiply", "acceptance_second_class", 1.5, "pos");
        }
        if (sourcePop === "clerks") {
          mult *= 5;
          addFactor("multiply", "favored_clerks", 5, "pos");
        }
        if (sourcePop === "clergymen") {
          mult *= 5;
          addFactor("multiply", "favored_clergymen", 5, "pos");
        }
        if (culturalAcceptance < 60) {
          mult *= 0.1;
          addFactor("multiply", "cultural_discrimination", 0.1, "neg");
        }
        potential = basePotential * mult;
      } else if (serfdom) {
        status = "blocked_serfdom";
        addFactor("set", "serfdom", 0, "neg");
      } else {
        status = "decay";
        potential = -1;
        addFactor("set", "insufficient_literacy", -1, "neg");
      }
      break;
    }

    case "capitalists": {
      if (!serfdom && wealth > 10) {
        const wealthPart = (wealth - 10) / 5;
        const litPart = lit * 2;
        basePotential = wealthPart + litPart;
        addFactor("add", "wealth", wealthPart, "pos");
        addFactor("add", "literacy", litPart, "pos");
        if (sourcePop === "shopkeepers") {
          mult *= 5;
          addFactor("multiply", "favored_shopkeepers", 5, "pos");
        }
        if (sourcePop === "engineers") {
          mult *= 5;
          addFactor("multiply", "favored_engineers", 5, "pos");
        }
        if (culturalAcceptance < 60) {
          mult *= 0.1;
          addFactor("multiply", "cultural_discrimination", 0.1, "neg");
        }
        potential = basePotential * mult;
      } else if (serfdom) {
        status = "blocked_serfdom";
        addFactor("set", "serfdom", 0, "neg");
      } else {
        status = "decay";
        potential = -2;
        addFactor("set", "insufficient_wealth", -2, "neg");
      }
      break;
    }

    case "clergymen": {
      if (lit > 0.2) {
        basePotential = (lit - 0.2) * 20;
        addFactor("add", "literacy", basePotential, "pos");
        if (sourcePop === "academics") {
          mult *= 5;
          addFactor("multiply", "favored_academics", 5, "pos");
        }
        if (sourcePop === "aristocrats") {
          mult *= 5;
          addFactor("multiply", "favored_aristocrats", 5, "pos");
        }
        if (religiousScore < 15) {
          mult *= 0.2;
          addFactor("multiply", "religious_discrimination", 0.2, "neg");
        }
        if (totalSeparation) {
          mult *= 0.5;
          addFactor("multiply", "total_separation", 0.5, "neg");
        }
        if (serfdom) {
          mult *= 0.1;
          addFactor("multiply", "serfdom_penalty", 0.1, "neg");
        }
        if (isAtheist) {
          mult *= 0.1;
          addFactor("multiply", "atheist", 0.1, "neg");
        }
        potential = basePotential * mult;
      } else {
        status = "decay";
        potential = -1;
        addFactor("set", "insufficient_literacy", -1, "neg");
      }
      break;
    }

    case "clerks": {
      basePotential = lit * 20;
      addFactor("add", "literacy", basePotential, basePotential > 0 ? "pos" : "neutral");
      if (sourcePop === "laborers") {
        mult *= 2;
        addFactor("multiply", "favored_laborers", 2, "pos");
      }
      if (serfdom) {
        mult *= 0.1;
        addFactor("multiply", "serfdom_penalty", 0.1, "neg");
      }
      potential = basePotential * mult;
      break;
    }

    case "engineers": {
      if (!serfdom && lit > 0.2) {
        const litPart = (lit - 0.2) * 10;
        const wealthPart = wealth / 20;
        basePotential = litPart + wealthPart;
        addFactor("add", "literacy", litPart, "pos");
        addFactor("add", "wealth", wealthPart, "pos");
        if (sourcePop === "machinists") {
          mult *= 5;
          addFactor("multiply", "favored_machinists", 5, "pos");
        }
        if (sourcePop === "clerks") {
          mult *= 4;
          addFactor("multiply", "favored_clerks", 4, "pos");
        }
        potential = basePotential * mult;
      } else if (serfdom) {
        status = "blocked_serfdom";
        addFactor("set", "serfdom", 0, "neg");
      } else {
        status = "decay";
        potential = -2;
        addFactor("set", "insufficient_literacy", -2, "neg");
      }
      break;
    }

    case "farmers": {
      basePotential = Math.min(wealth, 30) / 2;
      addFactor("add", "wealth", basePotential, "pos");
      if (sourcePop === "peasants" || sourcePop === "laborers") {
        mult *= 2;
        addFactor("multiply", `favored_${sourcePop}`, 2, "pos");
      }
      if (serfdom) {
        mult *= 0.2;
        addFactor("multiply", "serfdom_penalty", 0.2, "neg");
      }
      potential = basePotential * mult;
      break;
    }

    case "machinists": {
      basePotential = Math.max(0, lit - 0.1) * 20;
      addFactor("add", "literacy", basePotential, basePotential > 0 ? "pos" : "neutral");
      if (sourcePop === "laborers") {
        mult *= 2;
        addFactor("multiply", "favored_laborers", 2, "pos");
      }
      if (serfdom) {
        mult *= 0.05;
        addFactor("multiply", "serfdom_penalty", 0.05, "neg");
      }
      if (basePotential === 0) status = "blocked_threshold";
      potential = basePotential * mult;
      break;
    }

    case "officers": {
      if (!serfdom && (culturalAcceptance > 60 || sourcePop === "soldiers")) {
        basePotential = Math.max(0, lit - 0.2) * 10;
        addFactor("add", "literacy", basePotential, basePotential > 0 ? "pos" : "neutral");
        if (sourcePop === "aristocrats") {
          mult *= 5;
          addFactor("multiply", "favored_aristocrats", 5, "pos");
        }
        if (sourcePop === "soldiers" && deployedWar) {
          mult *= 5;
          addFactor("multiply", "deployed_servicemen", 5, "pos");
        }
        if (peasantLevies && sourcePop !== "aristocrats") {
          mult *= 0.1;
          addFactor("multiply", "peasant_levies", 0.1, "neg");
        }
        if (warriorCaste && sourceStrata !== "upper") {
          mult *= 0;
          status = "blocked_law";
          addFactor("multiply", "warrior_caste", 0, "neg");
        } else if (basePotential === 0) {
          status = "blocked_threshold";
        }
        potential = basePotential * mult;
      } else if (serfdom) {
        status = "blocked_serfdom";
        addFactor("set", "serfdom", 0, "neg");
      } else {
        status = "blocked_threshold";
        addFactor("set", "officer_acceptance", 0, "neg");
      }
      break;
    }

    case "shopkeepers": {
      basePotential = Math.max(0, wealth - 5);
      addFactor("add", "wealth", basePotential, basePotential > 0 ? "pos" : "neutral");
      if (sourcePop === "clerks") {
        mult *= 5;
        addFactor("multiply", "favored_clerks", 5, "pos");
      }
      if (sourcePop === "farmers") {
        mult *= 4;
        addFactor("multiply", "favored_farmers", 4, "pos");
      }
      if (serfdom) {
        mult *= 0;
        status = "blocked_serfdom";
        addFactor("multiply", "serfdom_penalty", 0, "neg");
      } else if (basePotential === 0) {
        status = "blocked_threshold";
      }
      potential = basePotential * mult;
      break;
    }

    default:
      break;
  }

  const citSet =
    options.citizenshipLawKeys || new Set(FALLBACK_CITIZENSHIP_LAWS.map((l) => l.key));
  const hierEffect = resolveSocialHierarchyEffect(sourcePop, targetPopKey, calcState, pd);
  const activeModsPct = resolveActiveModifiersPct(calcState, pd, acceptance.status.key, citSet);

  if (hierEffect.classAdd !== 0 && status === "active" && potential > 0) {
    potential = Math.max(0, potential + hierEffect.classAdd);
    addFactor("add", "class_qual_add", hierEffect.classAdd, hierEffect.classAdd > 0 ? "pos" : "neg");
  }

  const combinedPct =
    stateMultPct + acceptance.lawStatusQualPct + hierEffect.multPct + activeModsPct;
  const stateModifierFactor = potential > 0 ? Math.max(0, 1 + combinedPct / 100) : 1;

  if (potential > 0) {
    if (acceptance.lawStatusQualPct !== 0) {
      addFactor(
        "add_pct",
        "law_acceptance_status_mult",
        acceptance.lawStatusQualPct,
        acceptance.lawStatusQualPct > 0 ? "pos" : "neg",
      );
    }
    if (hierEffect.multPct !== 0) {
      addFactor(
        "add_pct",
        "social_hierarchy_mult",
        hierEffect.multPct,
        hierEffect.multPct > 0 ? "pos" : "neg",
      );
    }
    if (activeModsPct !== 0) {
      addFactor("add_pct", "active_mods_mult", activeModsPct, activeModsPct > 0 ? "pos" : "neg");
    }
    if (stateMultPct !== 0) {
      addFactor("add_pct", "state_country_mult", stateMultPct, stateMultPct > 0 ? "pos" : "neg");
    }
  }

  const monthlyChange = workforce * updateFactor * potential * stateModifierFactor;
  const seededAmount = monthlyChange > 0 ? Math.min(workforce, monthlyChange * startMonths) : 0;

  return {
    key: targetPopKey,
    canAlwaysHire: false,
    status,
    basePotential,
    potential,
    effectiveMult: mult * stateModifierFactor,
    monthlyChange,
    seededAmount,
    factors,
  };
}

export function getPopFactorLabel(
  factor: PopQualificationFactor,
  i18n: I18nRuntime,
): string {
  if (factor.labelKey.startsWith("favored_")) {
    const src = factor.labelKey.slice("favored_".length);
    const name = getPopDisplayName(src, null, i18n);
    return tLocale(i18n.locale, "v2.ui.503a5ce5", "From {v0}", { v0: name });
  }
  const labels: Record<string, { zh: string; en: string }> = {
    literacy: { zh: "识字率基础", en: "Literacy base" },
    wealth: { zh: "生活水平/财富基础", en: "Wealth base" },
    literacy_scale: { zh: "识字率缩放", en: "Literacy scaling" },
    cultural_discrimination: { zh: "文化接纳 <60", en: "Cultural acc <60" },
    religious_discrimination: { zh: "宗教接纳 <15", en: "Religious acc <15" },
    acceptance_full: { zh: "完全接纳 ≥80", en: "Full acceptance ≥80" },
    acceptance_second_class: { zh: "二等公民 ≥60", en: "Second-rate ≥60" },
    total_separation: { zh: "完全分离", en: "Total Separation" },
    serfdom: { zh: "农奴制限制", en: "Serfdom block" },
    serfdom_penalty: { zh: "农奴制惩罚", en: "Serfdom penalty" },
    atheist: { zh: "无神论惩罚", en: "Atheist penalty" },
    deployed_servicemen: { zh: "战时部署军人", en: "Deployed servicemen" },
    peasant_levies: { zh: "征召农兵", en: "Peasant Levies" },
    warrior_caste: { zh: "武士阶级限制", en: "Warrior Caste block" },
    insufficient_literacy: { zh: "识字率不足衰减", en: "Low literacy decay" },
    insufficient_wealth: { zh: "财富不足衰减", en: "Low wealth decay" },
    officer_acceptance: { zh: "军官文化接纳门槛", en: "Officer acceptance gate" },
    law_acceptance_status_mult: { zh: "公民法接纳修正", en: "Citizenship status mult" },
    social_hierarchy_mult: { zh: "社会等级制度", en: "Social hierarchy" },
    active_mods_mult: { zh: "已带入修正", en: "Active modifiers" },
    class_qual_add: { zh: "阶级资质加成", en: "Class qualification add" },
    state_country_mult: { zh: "地区/国家修正", en: "State/Country mult" },
  };
  return (pickBilingualText(i18n.locale, labels[factor.labelKey]?.zh, labels[factor.labelKey]?.en)) || factor.labelKey;
}

export function formatPopFactorValue(factor: PopQualificationFactor): string {
  const num = Number(factor.value);
  if (factor.kind === "add_pct") {
    return `${num >= 0 ? "+" : ""}${Math.round(num)}%`;
  }
  const rounded =
    Math.abs(num) >= 10
      ? num.toFixed(1).replace(/\.0$/, "")
      : num.toFixed(2).replace(/\.?0+$/, "");
  if (factor.kind === "multiply") return `×${rounded}`;
  if (factor.kind === "set") return `=${rounded}`;
  return num >= 0 ? `+${rounded}` : rounded;
}

export function getPopRuleSummary(
  popKey: string,
  record: PopTypeRecord | null | undefined,
  locale: Locale,
): { threshold: string; formula: string; penalties: string; decay: string } {
  const gen = record?.rule_summary?.[isChineseLocale(locale) ? "zh" : "en"];
  if (gen?.threshold && gen?.formula) {
    return {
      threshold: gen.threshold,
      formula: gen.formula,
      penalties: gen.penalties || "—",
      decay: gen.decay || "—",
    };
  }
  const fb: Record<string, { threshold: string; formula: string; penalties: string; decay: string }> = {
    aristocrats: {
      threshold: tLocale(locale, "v2.ui.bd299f81", "Wealth ≥ 15, non-serf peasant"),
      formula: tLocale(locale, "v2.ui.3f54cea1", "((W − 14)/20 + max(0, (W − 20)/5)) × (0.5 + Lit/2)"),
      penalties: tLocale(locale, "v2.ui.293d75c7", "Cultural acceptance < 60: ×0.1"),
      decay: tLocale(locale, "v2.ui.461911dc", "-2 when Wealth < 15; 0 for serf peasants"),
    },
    capitalists: {
      threshold: tLocale(locale, "v2.ui.d08f94ed", "Wealth > 10, non-serf peasant"),
      formula: tLocale(locale, "v2.ui.b213fed4", "(W − 10)/5 + Lit × 2"),
      penalties: tLocale(locale, "v2.ui.293d75c7", "Cultural acceptance < 60: ×0.1"),
      decay: tLocale(locale, "v2.ui.13d9c0d6", "-2 when Wealth ≤ 10; 0 for serf peasants"),
    },
    academics: {
      threshold: tLocale(locale, "v2.ui.a5bc798c", "Literacy > 20%, non-serf peasant"),
      formula: tLocale(locale, "v2.ui.5a174ab8", "(Lit − 0.2) × 20 + W / 10"),
      penalties: tLocale(locale, "v2.ui.293d75c7", "Cultural acceptance < 60: ×0.1"),
      decay: tLocale(locale, "v2.ui.4bf24521", "-1 when Literacy ≤ 20%; 0 for serf peasants"),
    },
    bureaucrats: {
      threshold: tLocale(locale, "v2.ui.a5bc798c", "Literacy > 20%, non-serf peasant"),
      formula: tLocale(locale, "v2.ui.6ead2c4e", "(Lit − 0.2) × 20"),
      penalties: tLocale(locale, "v2.ui.4ad0badd", "Acceptance ≥80: ×2 / ≥60: ×1.5; Cultural <60: ×0.1"),
      decay: tLocale(locale, "v2.ui.4bf24521", "-1 when Literacy ≤ 20%; 0 for serf peasants"),
    },
    clergymen: {
      threshold: tLocale(locale, "v2.ui.0e0195ae", "Literacy > 20% (serfs allowed at ×0.1)"),
      formula: tLocale(locale, "v2.ui.6ead2c4e", "(Lit − 0.2) × 20"),
      penalties: tLocale(locale, "v2.ui.c460b75a", "Rel. acc < 15: ×0.2; Total Sep.: ×0.5; Serfdom: ×0.1; Atheist: ×0.1"),
      decay: tLocale(locale, "v2.ui.921de583", "-1 when Literacy ≤ 20%"),
    },
    engineers: {
      threshold: tLocale(locale, "v2.ui.a5bc798c", "Literacy > 20%, non-serf peasant"),
      formula: tLocale(locale, "v2.ui.4d3ba305", "(Lit − 0.2) × 10 + W / 20"),
      penalties: tLocale(locale, "v2.ui.2fc6088d", "No cultural discrimination penalty"),
      decay: tLocale(locale, "v2.ui.0a7cce3c", "-2 when Literacy ≤ 20%; 0 for serf peasants"),
    },
    farmers: {
      threshold: tLocale(locale, "v2.ui.3b7f651d", "No hard threshold"),
      formula: tLocale(locale, "v2.ui.2449503e", "min(W, 30) / 2"),
      penalties: tLocale(locale, "v2.ui.bab2c928", "Serf peasant: ×0.2"),
      decay: tLocale(locale, "v2.ui.615e6737", "None"),
    },
    officers: {
      threshold: tLocale(locale, "v2.ui.928c7d21", "Cultural acc > 60 or Servicemen, non-serf peasant"),
      formula: tLocale(locale, "v2.ui.b83c3131", "max(0, Lit − 0.2) × 10"),
      penalties: tLocale(locale, "v2.ui.23c97f7a", "War Servicemen: ×5; Peasant Levies: ×0.1; Warrior Caste: ×0"),
      decay: tLocale(locale, "v2.ui.baeffff4", "0 when ineligible"),
    },
    shopkeepers: {
      threshold: tLocale(locale, "v2.ui.4977b32b", "Wealth > 5 (0 for serf peasants)"),
      formula: tLocale(locale, "v2.ui.3f33a624", "max(0, W − 5)"),
      penalties: tLocale(locale, "v2.ui.f17574ac", "Serf peasant: ×0"),
      decay: tLocale(locale, "v2.ui.062ba129", "0 when Wealth ≤ 5"),
    },
    clerks: {
      threshold: tLocale(locale, "v2.ui.3b7f651d", "No hard threshold"),
      formula: tLocale(locale, "v2.ui.4dc9222c", "Lit × 20"),
      penalties: tLocale(locale, "v2.ui.aeee4bc6", "Serf peasant: ×0.1"),
      decay: tLocale(locale, "v2.ui.615e6737", "None"),
    },
    machinists: {
      threshold: tLocale(locale, "v2.ui.15764317", "Literacy > 10% for positive growth"),
      formula: tLocale(locale, "v2.ui.c98d901c", "max(0, Lit − 0.1) × 20"),
      penalties: tLocale(locale, "v2.ui.a9226c68", "Serf peasant: ×0.05"),
      decay: tLocale(locale, "v2.ui.b07c38ce", "0 when Literacy ≤ 10%"),
    },
  };
  return (
    fb[popKey] || {
      threshold: tLocale(locale, "v2.ui.21590f4f", "Can always hire (no qualifications needed)"),
      formula: "—",
      penalties: "—",
      decay: "—",
    }
  );
}

export function formatPopModifierEffectValue(
  mod: PopModifierEffectEntry,
  modDef: PopModifierDefEntry | undefined,
  locale: Locale,
): string {
  if (mod.is_tooltip) return "";
  if (mod.is_bool || modDef?.boolean) {
    return mod.value === "yes" || mod.value === true
      ? tLocale(locale, "ui.yes", "Yes")
      : tLocale(locale, "ui.no", "No");
  }
  const num = Number(mod.value);
  if (!Number.isFinite(num)) return String(mod.value ?? "");
  if (modDef?.percent) {
    const pct = Math.round(num * 1000) / 10;
    const str = Number.isInteger(pct) ? String(pct) : pct.toFixed(1);
    return `${num > 0 ? "+" : ""}${str}%`;
  }
  return `${num > 0 ? "+" : ""}${num}`;
}

export function getPopModifierEffectTone(
  mod: PopModifierEffectEntry,
  modDef: PopModifierDefEntry | undefined,
): "pos" | "neg" | "neutral" {
  if (mod.is_tooltip || mod.is_bool || modDef?.boolean) return "neutral";
  const num = Number(mod.value);
  if (!Number.isFinite(num) || num === 0) return "neutral";
  const pol = modDef?.polarity || "good";
  if (pol === "neutral") return "neutral";
  return num * (pol === "bad" ? -1 : 1) > 0 ? "pos" : "neg";
}

export function getPopModifiersForProfession(
  popKey: string,
  allModifiers: readonly PopQualificationModifierRecord[],
): { direct: PopQualificationModifierRecord[]; global: PopQualificationModifierRecord[] } {
  const direct: PopQualificationModifierRecord[] = [];
  const global: PopQualificationModifierRecord[] = [];
  const allKeys = Object.keys(POP_STRATA_DEFAULT_BY_KEY);
  const targetRe = new RegExp(`(?:^|_)${popKey}(?:_|$)`, "i");
  for (const item of allModifiers) {
    const keys = (item.modifiers || []).map((m) => String(m.key || ""));
    if (keys.some((k) => targetRe.test(k))) {
      direct.push(item);
      continue;
    }
    const mentionsOther = keys.some((k) =>
      allKeys.some((other) => other !== popKey && new RegExp(`(?:^|_)${other}(?:_|$)`, "i").test(k)),
    );
    if (!mentionsOther) global.push(item);
  }
  return { direct, global };
}

export interface PopModifierCalcPatch {
  kind: "socialHierarchy" | "citizenship" | "activeModifier" | "flags";
  socialHierarchyLaw?: string;
  citizenshipLaw?: string;
  activeModifierId?: string;
  flagPatch?: Partial<PopCalcState>;
}

export function resolvePopModifierCalcPatch(
  item: PopQualificationModifierRecord,
  citizenshipLawKeys: ReadonlySet<string>,
): PopModifierCalcPatch | null {
  if (POP_SOCIAL_HIERARCHY_LAWS.some((h) => h.key === item.key)) {
    return { kind: "socialHierarchy", socialHierarchyLaw: item.key };
  }
  if (item.category === "law" && citizenshipLawKeys.has(item.key)) {
    return { kind: "citizenship", citizenshipLaw: item.key };
  }
  let hasActiveMod = false;
  for (const m of item.modifiers || []) {
    if (
      (m.key === "state_pop_qualifications_mult" && Number.isFinite(Number(m.value))) ||
      /_qualification_growth_add$/i.test(m.key || "") ||
      (/^country_qualification_growth_[a-z_]+_mult$/i.test(m.key || "") &&
        Number.isFinite(Number(m.value)))
    ) {
      hasActiveMod = true;
    }
  }
  const flagPatch: Partial<PopCalcState> = {};
  if (item.key === "law_peasant_levies") flagPatch.peasantLevies = true;
  if (item.key === "law_warrior_caste") flagPatch.warriorCaste = true;
  if (item.key === "law_total_separation") {
    flagPatch.totalSeparation = true;
    flagPatch.churchLaw = "law_total_separation";
  }
  if (item.key === "law_serfdom") {
    flagPatch.isSerfdomPeasant = true;
    flagPatch.sourcePop = "peasants";
  }
  const hasFlags = Object.keys(flagPatch).length > 0;
  if (!hasActiveMod && !hasFlags) return null;
  return {
    kind: hasActiveMod ? "activeModifier" : "flags",
    activeModifierId: hasActiveMod ? item.id : undefined,
    flagPatch: hasFlags ? flagPatch : undefined,
  };
}

export function parsePopRoute(routePath: string): {
  tab: PopBoardTab;
  selectedKey: string;
} {
  const clean = routePath.replace(/\/+$/, "");
  const segs = clean.split("/").filter(Boolean);
  // Supports /pops, /pops/calculator, /pops/professions/:key, /pops/modifiers/:id, /pops/:popKey
  // and legacy /qualifications/professions/:key, /qualifications/calculator, /qualifications/modifiers
  if (segs.length <= 1) {
    return { tab: "professions", selectedKey: "" };
  }
  const second = segs[1];
  if (second === "calculator") {
    return { tab: "calculator", selectedKey: segs[2] ? decodeURIComponent(segs[2]) : "" };
  }
  if (second === "modifiers") {
    return { tab: "modifiers", selectedKey: segs[2] ? decodeURIComponent(segs[2]) : "" };
  }
  if (second === "professions") {
    return { tab: "professions", selectedKey: segs[2] ? decodeURIComponent(segs[2]) : "" };
  }
  return { tab: "professions", selectedKey: decodeURIComponent(second) };
}

export function applyPopCalcQuery(query: URLSearchParams): {
  calcState: PopCalcState;
  targetGoal: number;
  sortMode: "monthly" | "strata";
  focusPop: string;
  countryTag: string;
} {
  const next = createDefaultPopCalcState();
  const str = (k: string) => query.get(k) || "";
  const num = (k: string, fb: number, min: number, max: number) => {
    const raw = query.get(k);
    if (raw === null || raw === "") return fb;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
  };
  const bool = (k: string, fb: boolean) => {
    const raw = query.get(k);
    if (raw === null) return fb;
    return raw === "1" || raw === "true";
  };
  const list = (k: string) =>
    (query.get(k) || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  if (str("src") && POP_STRATA_DEFAULT_BY_KEY[str("src")]) next.sourcePop = str("src");
  next.workforce = num("wf", next.workforce, 0, 10000000);
  next.literacy = num("lit", next.literacy, 0, 100);
  next.wealth = num("wl", next.wealth, 1, 99);
  if (str("mode") === "entities" || str("mode") === "relations") {
    next.acceptanceMode = str("mode") as PopAcceptanceMode;
  }
  if (str("cit")) next.citizenshipLaw = str("cit");
  if (str("ch")) next.churchLaw = str("ch");
  next.acceptanceBonusIds = list("ab");
  next.isPrimaryCulture = query.get("pri") === "0" ? false : true;
  if (["same", "group", "none"].includes(str("her"))) next.heritageMatch = str("her") as PopHeritageMatch;
  if (["same", "group", "none"].includes(str("lang"))) next.languageMatch = str("lang") as PopHeritageMatch;
  if (["shared", "none"].includes(str("trad"))) next.traditionMatch = str("trad") as PopTraditionMatch;
  next.isHomeland = query.get("hl") === "0" ? false : true;
  if (["state", "trait", "group", "none"].includes(str("rel"))) next.religionMatch = str("rel") as PopReligionMatch;
  if (str("pck")) next.primaryCultureKey = str("pck").split(",")[0] || "";
  if (str("ck")) next.popCultureKey = str("ck");
  if (str("sr")) next.stateReligionKey = str("sr");
  if (str("pr")) next.popReligionKey = str("pr");
  next.isSerfdomPeasant = bool("serf", false) && next.sourcePop === "peasants";
  next.totalSeparation = bool("tsep", false) || next.churchLaw === "law_total_separation";
  next.peasantLevies = bool("plev", false);
  next.warriorCaste = bool("wcas", false);
  next.isAtheist = bool("ath", false);
  next.deployedWar = bool("war", false) && next.sourcePop === "soldiers";
  next.stateMultPct = num("sm", 0, -90, 300);
  next.activeModifierIds = list("mods");
  if (str("hier")) next.socialHierarchyLaw = str("hier");

  const targetGoal = num("goal", 1000, 10, 1000000);
  const sortMode = str("sort") === "strata" ? "strata" : "monthly";
  const focusPop = str("focus");
  const countryTag = str("ctry").trim().toUpperCase();
  return { calcState: next, targetGoal, sortMode, focusPop, countryTag };
}

export function serializePopCalcQuery(
  calcState: PopCalcState,
  targetGoal: number,
  sortMode: "monthly" | "strata",
  focusPop: string,
  countryTag = "",
): Record<string, string> {
  const def = createDefaultPopCalcState();
  const out: Record<string, string> = {};
  const setDiff = (k: string, val: unknown, defVal: unknown) => {
    if (String(val ?? "") !== String(defVal ?? "")) out[k] = String(val ?? "");
  };
  setDiff("src", calcState.sourcePop, def.sourcePop);
  setDiff("wf", calcState.workforce, def.workforce);
  setDiff("lit", calcState.literacy, def.literacy);
  setDiff("wl", calcState.wealth, def.wealth);
  if (targetGoal !== 1000) out.goal = String(targetGoal);
  if (sortMode === "strata") out.sort = "strata";
  if (focusPop) out.focus = focusPop;
  setDiff("mode", calcState.acceptanceMode, def.acceptanceMode);
  setDiff("cit", calcState.citizenshipLaw, def.citizenshipLaw);
  setDiff("ch", calcState.churchLaw, def.churchLaw);
  if (calcState.acceptanceBonusIds.length > 0) out.ab = calcState.acceptanceBonusIds.join(",");
  if (calcState.acceptanceMode === "entities") {
    if (calcState.primaryCultureKey) out.pck = calcState.primaryCultureKey;
    if (calcState.popCultureKey) out.ck = calcState.popCultureKey;
    if (calcState.stateReligionKey) out.sr = calcState.stateReligionKey;
    if (calcState.popReligionKey) out.pr = calcState.popReligionKey;
  } else if (!calcState.isPrimaryCulture) {
    out.pri = "0";
    setDiff("her", calcState.heritageMatch, def.heritageMatch);
    setDiff("lang", calcState.languageMatch, def.languageMatch);
    setDiff("trad", calcState.traditionMatch, def.traditionMatch);
  }
  if (!calcState.isHomeland) out.hl = "0";
  if (calcState.acceptanceMode === "relations") setDiff("rel", calcState.religionMatch, def.religionMatch);
  if (calcState.isSerfdomPeasant) out.serf = "1";
  if (calcState.totalSeparation) out.tsep = "1";
  if (calcState.peasantLevies) out.plev = "1";
  if (calcState.warriorCaste) out.wcas = "1";
  if (calcState.isAtheist) out.ath = "1";
  if (calcState.deployedWar) out.war = "1";
  if (calcState.stateMultPct !== 0) out.sm = String(calcState.stateMultPct);
  if (calcState.activeModifierIds.length > 0) out.mods = calcState.activeModifierIds.join(",");
  if (calcState.socialHierarchyLaw) out.hier = calcState.socialHierarchyLaw;
  if (countryTag.trim()) out.ctry = countryTag.trim().toUpperCase();
  return out;
}

/**
 * Derives a calculator state patch from a 1836 starting country's starting laws,
 * primary culture, and state religion (one-click country loader in /pops/calculator).
 */
export function derivePopCalcPatchFromCountry(
  country: CountryRecord,
  laws: readonly LawRecord[],
): Partial<PopCalcState> {
  const lawByKey = new Map(laws.map((l) => [l.key, l]));
  const citFallbackSet = new Set(FALLBACK_CITIZENSHIP_LAWS.map((l) => l.key));
  const churchFallbackSet = new Set(FALLBACK_CHURCH_LAWS.map((l) => l.key));
  const hierSet = new Set<string>(POP_SOCIAL_HIERARCHY_LAWS.map((h) => h.key));

  const lawKeys: string[] = [];
  for (const entry of country.startingLaws || []) {
    const k = String(entry?.key || (entry as { law_key?: string })?.law_key || "").trim();
    if (k) lawKeys.push(k);
  }
  const amendKeys: string[] = [];
  for (const a of country.startingAmendments || []) {
    const k = typeof a === "string" ? a : String(a?.key || "").trim();
    if (k) amendKeys.push(k);
  }

  let citizenshipLaw = "law_national_supremacy";
  let churchLaw = "law_freedom_of_conscience";
  let socialHierarchyLaw = "";
  const acceptanceBonusIds: string[] = [];

  for (const k of lawKeys) {
    const rec = lawByKey.get(k);
    if (rec?.group_key === "lawgroup_citizenship" || citFallbackSet.has(k)) {
      citizenshipLaw = k;
    } else if (rec?.group_key === "lawgroup_church_and_state" || churchFallbackSet.has(k)) {
      churchLaw = k;
    } else if (hierSet.has(k)) {
      socialHierarchyLaw = k;
    } else if (k === "law_no_colonial_affairs") {
      acceptanceBonusIds.push(k);
    }
  }
  for (const ak of amendKeys) {
    if (
      [
        "amendment_migration_religious_restrictions",
        "amendment_homestead_acts",
        "amendment_racialized_subjecthood",
      ].includes(ak)
    ) {
      acceptanceBonusIds.push(ak);
    }
  }

  const primaryCultureKey =
    (country.primaryCultures && country.primaryCultures[0]) ||
    (Array.isArray(country.primary_cultures) && country.primary_cultures[0]
      ? typeof country.primary_cultures[0] === "string"
        ? country.primary_cultures[0]
        : country.primary_cultures[0].key || ""
      : "");
  const stateReligionKey = String(country.religion || "").trim();

  const hasSerfdom = lawKeys.includes("law_serfdom");
  return {
    citizenshipLaw,
    churchLaw,
    socialHierarchyLaw,
    acceptanceBonusIds: [...new Set(acceptanceBonusIds)],
    isSerfdomPeasant: hasSerfdom,
    sourcePop: hasSerfdom ? "peasants" : "laborers",
    totalSeparation: churchLaw === "law_total_separation",
    peasantLevies: lawKeys.includes("law_peasant_levies"),
    warriorCaste: lawKeys.includes("law_warrior_caste"),
    primaryCultureKey,
    stateReligionKey: churchLaw === "law_state_atheism" ? "atheist" : stateReligionKey,
  };
}
