// 资质（Qualifications）核心规则数据、接纳度与潜力计算引擎、URL 参数序列化模块（无 DOM 依赖）

const POP_SUBTABS_REGISTRY = Object.freeze([
  {
    id: "professions",
    panel: "professions",
    route: "/qualifications/professions",
    labelKey: "nav.qualProfessions",
    fallbackLabel: "职业资质",
    enabled: true,
    countType: "popTypes",
  },
  {
    id: "calculator",
    panel: "calculator",
    route: "/qualifications/calculator",
    labelKey: "nav.qualCalculator",
    fallbackLabel: "资质计算器",
    enabled: true,
  },
  {
    id: "modifiers",
    panel: "modifiers",
    route: "/qualifications/modifiers",
    labelKey: "nav.qualModifiers",
    fallbackLabel: "修正来源",
    enabled: true,
    countType: "modifiers",
  },
]);

const POP_STRATA_DEFAULT_BY_KEY = Object.freeze({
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

const POP_FALLBACK_NAMES = Object.freeze({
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

const POP_RELIGIOUS_ACCEPTANCE_SCORES = Object.freeze({
  very_low: 0,
  low: 10,
  medium: 15,
  high: 20,
  very_high: 25,
});

const POP_ACCEPTANCE_MODIFIER_KEYS = Object.freeze([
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

const POP_ACCEPTANCE_FALLBACK_CITIZENSHIP_LAWS = Object.freeze([
  {
    key: "law_subjecthood",
    icon: "assets/laws/imperial_subjecthood.png",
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
    icon: "assets/laws/official_nationality.png",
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
    icon: "assets/laws/ethnostate.png",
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
    icon: "assets/laws/national_supremacy.png",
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
    icon: "assets/laws/racial_segregation.png",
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
    icon: "assets/laws/cultural_exclusion.png",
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
    icon: "assets/laws/multicultural.png",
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
]);

const POP_ACCEPTANCE_FALLBACK_CHURCH_LAWS = Object.freeze([
  {
    key: "law_state_religion",
    icon: "assets/laws/state_religion.png",
    modifiers: {
      country_acceptance_state_religion_add: 25,
      country_acceptance_shared_religious_trait_add: 0,
      country_acceptance_shared_religious_trait_group_add: -10,
      country_acceptance_no_shared_religious_trait_add: -25,
    },
  },
  {
    key: "law_caesaropapism",
    icon: "assets/laws/caesaropapism.png",
    modifiers: {
      country_acceptance_state_religion_add: 25,
      country_acceptance_shared_religious_trait_add: 0,
      country_acceptance_shared_religious_trait_group_add: -10,
      country_acceptance_no_shared_religious_trait_add: -25,
    },
  },
  {
    key: "law_millet_system",
    icon: "assets/laws/people_of_the_book.png",
    modifiers: {
      country_acceptance_state_religion_add: 25,
      country_acceptance_shared_religious_trait_add: 10,
      country_acceptance_shared_religious_trait_group_add: 10,
      country_acceptance_no_shared_religious_trait_add: -25,
    },
  },
  {
    key: "law_people_of_the_book",
    icon: "assets/laws/people_of_the_book.png",
    modifiers: {
      country_acceptance_state_religion_add: 25,
      country_acceptance_shared_religious_trait_add: 5,
      country_acceptance_shared_religious_trait_group_add: 5,
      country_acceptance_no_shared_religious_trait_add: -25,
    },
  },
  {
    key: "law_freedom_of_conscience",
    icon: "assets/laws/freedom_of_conscience.png",
    modifiers: {
      country_acceptance_state_religion_add: 20,
      country_acceptance_shared_religious_trait_add: 15,
      country_acceptance_shared_religious_trait_group_add: 5,
      country_acceptance_no_shared_religious_trait_add: 0,
    },
  },
  {
    key: "law_total_separation",
    icon: "assets/laws/total_separation.png",
    modifiers: {
      country_acceptance_state_religion_add: 15,
      country_acceptance_shared_religious_trait_add: 15,
      country_acceptance_shared_religious_trait_group_add: 15,
      country_acceptance_no_shared_religious_trait_add: 15,
    },
  },
  {
    key: "law_state_atheism",
    icon: "assets/laws/state_atheism.png",
    modifiers: {
      country_acceptance_state_religion_add: 15,
      country_acceptance_shared_religious_trait_add: 0,
      country_acceptance_shared_religious_trait_group_add: -5,
      country_acceptance_no_shared_religious_trait_add: -10,
    },
  },
]);

const POP_ACCEPTANCE_FALLBACK_BONUS_SOURCES = Object.freeze([
  {
    id: "law_no_colonial_affairs",
    kind: "law",
    icon: "assets/laws/no_colonial_affairs.png",
    allowedLaws: [],
    modifiers: {
      country_acceptance_homeland_add: 10,
    },
  },
  {
    id: "amendment_migration_religious_restrictions",
    kind: "amendment",
    icon: "assets/home/law_enforcement.png",
    allowedLaws: ["law_state_religion", "law_no_migration_controls", "law_migration_controls"],
    modifiers: {
      country_acceptance_shared_religious_trait_add: -5,
      country_acceptance_shared_religious_trait_group_add: -5,
      country_acceptance_no_shared_religious_trait_add: -5,
    },
  },
  {
    id: "amendment_homestead_acts",
    kind: "amendment",
    icon: "assets/home/law_enforcement.png",
    allowedLaws: ["law_frontier_colonization", "law_homesteading"],
    modifiers: {
      country_acceptance_no_shared_heritage_trait_add: -5,
    },
  },
  {
    id: "amendment_racialized_subjecthood",
    kind: "amendment",
    icon: "assets/home/law_enforcement.png",
    allowedLaws: ["law_subjecthood", "law_racial_segregation"],
    modifiers: {
      country_acceptance_shared_heritage_trait_add: 40,
      country_acceptance_shared_heritage_trait_group_add: 30,
      country_acceptance_no_shared_heritage_trait_add: -5,
    },
  },
]);

const POP_ACCEPTANCE_STATUS_FALLBACK_ORDER = Object.freeze([
  { key: "violent_hostility", threshold: 0, zh: "暴力对抗", en: "Violent Hostility" },
  { key: "cultural_erasure", threshold: 20, zh: "文化抹除", en: "Cultural Erasure" },
  { key: "open_prejudice", threshold: 40, zh: "公开歧视", en: "Open Prejudice" },
  { key: "second_rate_citizen", threshold: 60, zh: "二等公民", en: "Second-rate Citizen" },
  { key: "full_acceptance", threshold: 80, zh: "完全接纳", en: "Full Acceptance" },
]);

const POP_MODIFIER_CATEGORY_ORDER = Object.freeze([
  "law",
  "amendment",
  "decree",
  "production_method",
  "interest_group_trait",
  "static_modifier",
]);

const POP_CALC_SCENARIO_PRESETS = Object.freeze([
  {
    id: "serfPeasant",
    labelKey: "board.pop.qual.preset.serfPeasant",
    fallback: "农奴制自给农",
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
      heritageMatch: "same",
      languageMatch: "same",
      traditionMatch: "none",
      isHomeland: true,
      religionMatch: "state",
      culturalAcceptance: 100,
      religiousAcceptance: "very_high",
      isSerfdomPeasant: true,
      totalSeparation: false,
      peasantLevies: true,
      warriorCaste: false,
      isAtheist: false,
      deployedWar: false,
      stateMultPct: 0,
      activeModifierIds: [],
      socialHierarchyLaw: "",
      prevStateReligionKey: "",
    },
  },
  {
    id: "literateLaborer",
    labelKey: "board.pop.qual.preset.literateLaborer",
    fallback: "识字工坊劳工",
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
      heritageMatch: "same",
      languageMatch: "same",
      traditionMatch: "none",
      isHomeland: true,
      religionMatch: "state",
      culturalAcceptance: 100,
      religiousAcceptance: "high",
      isSerfdomPeasant: false,
      totalSeparation: false,
      peasantLevies: false,
      warriorCaste: false,
      isAtheist: false,
      deployedWar: false,
      stateMultPct: 25,
      activeModifierIds: [],
      socialHierarchyLaw: "",
      prevStateReligionKey: "",
    },
  },
  {
    id: "industrialMachinist",
    labelKey: "board.pop.qual.preset.industrialMachinist",
    fallback: "工业化技工",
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
      heritageMatch: "same",
      languageMatch: "same",
      traditionMatch: "none",
      isHomeland: true,
      religionMatch: "state",
      culturalAcceptance: 100,
      religiousAcceptance: "high",
      isSerfdomPeasant: false,
      totalSeparation: false,
      peasantLevies: false,
      warriorCaste: false,
      isAtheist: false,
      deployedWar: false,
      stateMultPct: 25,
      activeModifierIds: [],
      socialHierarchyLaw: "",
      prevStateReligionKey: "",
    },
  },
  {
    id: "colonialPop",
    labelKey: "board.pop.qual.preset.colonialPop",
    fallback: "低接纳殖民人群",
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
      culturalAcceptance: 0,
      religiousAcceptance: "very_low",
      isSerfdomPeasant: false,
      totalSeparation: false,
      peasantLevies: false,
      warriorCaste: false,
      isAtheist: false,
      deployedWar: false,
      stateMultPct: 0,
      activeModifierIds: [],
      socialHierarchyLaw: "",
      prevStateReligionKey: "",
    },
  },
  {
    id: "educatedClerk",
    labelKey: "board.pop.qual.preset.educatedClerk",
    fallback: "高识字职员",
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
      heritageMatch: "same",
      languageMatch: "same",
      traditionMatch: "none",
      isHomeland: true,
      religionMatch: "state",
      culturalAcceptance: 100,
      religiousAcceptance: "medium",
      isSerfdomPeasant: false,
      totalSeparation: true,
      peasantLevies: false,
      warriorCaste: false,
      isAtheist: false,
      deployedWar: false,
      stateMultPct: 25,
      activeModifierIds: [],
      socialHierarchyLaw: "",
      prevStateReligionKey: "",
    },
  },
]);

function popDisplayName(popKey, popRecord = null) {
  const rec = popRecord || popTypeByKey.get(popKey);
  if (rec?.loc?.name) {
    const localized = entityText(rec, "name", "");
    if (localized) return localized;
  }
  const fb = POP_FALLBACK_NAMES[popKey];
  if (fb) return localeRuntime.current === "en" ? fb.en : fb.zh;
  return popKey;
}

function popStrataLabel(strata) {
  const key = `pop.strata.${strata}`;
  const raw = localeRuntime.dataMessages?.[localeRuntime.current]?.[key] || localeRuntime.messages?.[key];
  if (raw) return raw;
  const fallbacks = {
    upper: localeRuntime.current === "en" ? "Upper Strata" : "上等阶层",
    middle: localeRuntime.current === "en" ? "Middle Strata" : "中等阶层",
    lower: localeRuntime.current === "en" ? "Lower Strata" : "下等阶层",
  };
  return fallbacks[strata] || strata;
}

function popExtractAcceptanceModifiers(modList) {
  const map = {};
  if (Array.isArray(modList)) {
    for (const m of modList) {
      const mk = String(m?.key || "");
      if (!POP_ACCEPTANCE_MODIFIER_KEYS.includes(mk)) continue;
      const val = Number(m?.value);
      if (Number.isFinite(val)) map[mk] = (map[mk] || 0) + val;
    }
  } else if (modList && typeof modList === "object") {
    for (const [mk, raw] of Object.entries(modList)) {
      if (!POP_ACCEPTANCE_MODIFIER_KEYS.includes(mk)) continue;
      const val = Number(raw);
      if (Number.isFinite(val)) map[mk] = (map[mk] || 0) + val;
    }
  }
  return map;
}

function popLawDisplayName(key, record = null) {
  const rec = record || (typeof lawByKey !== "undefined" ? lawByKey.get(key) : null);
  if (rec) {
    const label = entityText(rec, "name", "");
    if (label) return label;
  }
  const msgKey = `law:${key}.name`;
  const loc = localeRuntime.dataMessages?.[localeRuntime.current]?.[msgKey] || localeRuntime.messages?.[msgKey];
  if (loc) return loc;
  const zhFallbacks = {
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
  };
  const enFallbacks = {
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
  };
  return (localeRuntime.current === "en" ? enFallbacks[key] : zhFallbacks[key]) || key;
}

function popAmendmentDisplayName(key, record = null) {
  const rec = record || (typeof amendmentByKey !== "undefined" ? amendmentByKey.get(key) : null);
  if (rec) {
    const label = entityText(rec, "name", "");
    if (label) return label;
  }
  const msgKey = `law_amendment:${key}.name`;
  const loc = localeRuntime.dataMessages?.[localeRuntime.current]?.[msgKey] || localeRuntime.messages?.[msgKey];
  if (loc) return loc;
  const zhFallbacks = {
    amendment_migration_religious_restrictions: "宗教限制",
    amendment_homestead_acts: "宅地法案",
    amendment_racialized_subjecthood: "殖民地种族划分",
    amendment_american_first_amendment: "宪法第一修正案",
    amendment_declaration_of_the_rights_of_man: "人权和公民权宣言",
    amendment_kanunname_law: "苏莱曼法典",
    amendment_catholic_emancipation_act: "1829年天主教解放法案",
    amendment_danka_system: "寺请制度",
  };
  const enFallbacks = {
    amendment_migration_religious_restrictions: "Religious Restrictions",
    amendment_homestead_acts: "Homestead Acts",
    amendment_racialized_subjecthood: "Racialized Subjecthood",
    amendment_american_first_amendment: "First Amendment",
    amendment_declaration_of_the_rights_of_man: "Declaration of the Rights of Man",
    amendment_kanunname_law: "Kanunname",
    amendment_catholic_emancipation_act: "Catholic Emancipation Act",
    amendment_danka_system: "Danka System",
  };
  return (localeRuntime.current === "en" ? enFallbacks[key] : zhFallbacks[key]) || key;
}

function popAcceptanceCitizenshipLaws(customLaws = null) {
  const srcLaws = Array.isArray(customLaws) ? customLaws : (typeof laws !== "undefined" ? laws : []);
  const matched = srcLaws.filter((l) => l?.group_key === "lawgroup_citizenship");
  if (matched.length) {
    return matched.map((l) => ({
      key: l.key,
      name: popLawDisplayName(l.key, l),
      icon: (typeof ctEntityIconPath === "function" ? ctEntityIconPath("law", l.key, l) : "") || `assets/laws/${l.key.replace(/^law_/, "")}.png`,
      modifiers: popExtractAcceptanceModifiers(l.modifiers),
    }));
  }
  return POP_ACCEPTANCE_FALLBACK_CITIZENSHIP_LAWS.map((item) => ({
    key: item.key,
    name: popLawDisplayName(item.key),
    icon: item.icon,
    modifiers: { ...item.modifiers },
  }));
}

function popAcceptanceChurchLaws(customLaws = null) {
  const srcLaws = Array.isArray(customLaws) ? customLaws : (typeof laws !== "undefined" ? laws : []);
  const matched = srcLaws.filter((l) => l?.group_key === "lawgroup_church_and_state");
  if (matched.length) {
    return matched.map((l) => ({
      key: l.key,
      name: popLawDisplayName(l.key, l),
      icon: (typeof ctEntityIconPath === "function" ? ctEntityIconPath("law", l.key, l) : "") || `assets/laws/${l.key.replace(/^law_/, "")}.png`,
      modifiers: popExtractAcceptanceModifiers(l.modifiers),
    }));
  }
  return POP_ACCEPTANCE_FALLBACK_CHURCH_LAWS.map((item) => ({
    key: item.key,
    name: popLawDisplayName(item.key),
    icon: item.icon,
    modifiers: { ...item.modifiers },
  }));
}

function popAcceptanceBonusSources(customLaws = null, customAmendments = null) {
  const srcLaws = Array.isArray(customLaws) ? customLaws : (typeof laws !== "undefined" ? laws : []);
  const srcAmends = Array.isArray(customAmendments) ? customAmendments : (typeof lawAmendments !== "undefined" ? lawAmendments : []);
  if (!srcLaws.length && !srcAmends.length) {
    return POP_ACCEPTANCE_FALLBACK_BONUS_SOURCES.map((item) => ({
      id: item.id,
      kind: item.kind,
      name: item.kind === "law" ? popLawDisplayName(item.id) : popAmendmentDisplayName(item.id),
      icon: item.icon,
      allowedLaws: [...item.allowedLaws],
      modifiers: { ...item.modifiers },
    }));
  }

  const out = [];
  const seen = new Set();

  for (const law of srcLaws) {
    if (!law?.key || law.group_key === "lawgroup_citizenship" || law.group_key === "lawgroup_church_and_state") continue;
    const accMods = popExtractAcceptanceModifiers(law.modifiers);
    if (!Object.keys(accMods).length) continue;
    seen.add(law.key);
    out.push({
      id: law.key,
      kind: "law",
      name: popLawDisplayName(law.key, law),
      icon: (typeof ctEntityIconPath === "function" ? ctEntityIconPath("law", law.key, law) : "") || `assets/laws/${law.key.replace(/^law_/, "")}.png`,
      allowedLaws: [],
      modifiers: accMods,
    });
  }

  const amendMap = new Map();
  for (const a of srcAmends) {
    const key = a?.key || a?.id?.replace(/^law_amendment:/, "");
    if (!key) continue;
    const accMods = popExtractAcceptanceModifiers(a.modifiers);
    if (!Object.keys(accMods).length) continue;
    const parents = [];
    if (a.parent_law?.key) parents.push(a.parent_law.key);
    else if (typeof a.parent_law === "string") parents.push(a.parent_law);
    for (const al of (a.allowed_laws || [])) {
      const k = typeof al === "string" ? al : al?.key;
      if (k) parents.push(k);
    }
    amendMap.set(key, {
      id: key,
      kind: "amendment",
      name: popAmendmentDisplayName(key, a),
      icon: "assets/home/law_enforcement.png",
      allowedLaws: [...new Set(parents)],
      modifiers: accMods,
      vcChange: a.vc_change_kind || "",
    });
  }
  for (const law of srcLaws) {
    for (const a of (law.amendments || [])) {
      const key = a?.key || a?.id?.replace(/^law_amendment:/, "");
      if (!key) continue;
      const accMods = popExtractAcceptanceModifiers(a.modifiers);
      if (!Object.keys(accMods).length) continue;
      if (!amendMap.has(key)) {
        amendMap.set(key, {
          id: key,
          kind: "amendment",
          name: popAmendmentDisplayName(key, a),
          icon: "assets/home/law_enforcement.png",
          allowedLaws: law.key ? [law.key] : [],
          modifiers: accMods,
          vcChange: a.vc_change_kind || "",
        });
      } else if (law.key) {
        const entry = amendMap.get(key);
        if (!entry.allowedLaws.includes(law.key)) entry.allowedLaws.push(law.key);
      }
    }
  }
  for (const entry of amendMap.values()) {
    if (!seen.has(entry.id)) {
      seen.add(entry.id);
      out.push(entry);
    }
  }
  return out;
}

function popFormatAcceptanceModSummary(modifiers = {}) {
  const isEn = localeRuntime.current === "en";
  const labels = isEn ? {
    country_acceptance_homeland_add: "Homeland",
    country_acceptance_not_homeland_add: "Non-Homeland",
    country_acceptance_primary_culture_add: "Primary",
    country_acceptance_shared_heritage_trait_add: "Heritage",
    country_acceptance_shared_heritage_trait_group_add: "Heritage Grp",
    country_acceptance_no_shared_heritage_trait_add: "No Heritage",
    country_acceptance_shared_language_trait_add: "Language",
    country_acceptance_shared_language_trait_group_add: "Lang Grp",
    country_acceptance_no_shared_language_trait_add: "No Lang",
    country_acceptance_shared_tradition_trait_add: "Tradition",
    country_acceptance_state_religion_add: "State Rel.",
    country_acceptance_shared_religious_trait_add: "Shared Rel.",
    country_acceptance_shared_religious_trait_group_add: "Rel. Grp",
    country_acceptance_no_shared_religious_trait_add: "Other Rel.",
  } : {
    country_acceptance_homeland_add: "本土",
    country_acceptance_not_homeland_add: "非本土",
    country_acceptance_primary_culture_add: "主流文化",
    country_acceptance_shared_heritage_trait_add: "同传承",
    country_acceptance_shared_heritage_trait_group_add: "同传承组",
    country_acceptance_no_shared_heritage_trait_add: "无传承",
    country_acceptance_shared_language_trait_add: "同语言",
    country_acceptance_shared_language_trait_group_add: "同语言组",
    country_acceptance_no_shared_language_trait_add: "无语言",
    country_acceptance_shared_tradition_trait_add: "同传统",
    country_acceptance_state_religion_add: "国教",
    country_acceptance_shared_religious_trait_add: "同宗教特征",
    country_acceptance_shared_religious_trait_group_add: "同宗教组",
    country_acceptance_no_shared_religious_trait_add: "不同宗教",
  };
  return Object.entries(modifiers)
    .filter(([, val]) => Number(val) !== 0)
    .map(([k, val]) => `${labels[k] || k} ${Number(val) > 0 ? `+${val}` : val}`)
    .join(" · ");
}

const POP_CITIZENSHIP_STATUS_QUAL_FALLBACK = Object.freeze({
  violent_hostility: -0.5,
  cultural_erasure: -0.3,
  open_prejudice: -0.1,
  second_rate_citizen: 0,
  full_acceptance: 0,
});

const POP_SOCIAL_HIERARCHIES_FALLBACK = Object.freeze({
  british_indian_caste_system: {
    key: "british_indian_caste_system",
    classes: [
      { key: "brahmins", strata: "upper", allowed_professions: ["academics", "bureaucrats", "clergymen"] },
      { key: "kshatriyas", strata: "middle", allowed_professions: ["aristocrats", "capitalists", "engineers", "officers"] },
      { key: "vaishyas", strata: "middle", allowed_professions: ["clerks", "farmers", "shopkeepers"] },
      { key: "shudras", strata: "lower", allowed_professions: ["laborers", "machinists", "peasants", "soldiers"] },
      { key: "dalit", strata: "lower", allowed_professions: ["slaves"] },
    ],
  },
  edo_system: {
    key: "edo_system",
    classes: [
      { key: "strata_samurai_high", strata: "upper", allowed_professions: ["aristocrats", "academics", "officers"] },
      { key: "strata_samurai_low", strata: "middle", allowed_professions: ["bureaucrats", "soldiers"] },
      { key: "strata_religious", strata: "middle", allowed_professions: ["clergymen"] },
      { key: "strata_commoners_peasants", strata: "lower", allowed_professions: ["farmers", "laborers", "peasants"] },
      { key: "strata_commoners_townspeople", strata: "lower", allowed_professions: ["capitalists", "shopkeepers", "clerks", "machinists", "engineers"] },
      { key: "strata_outcastes", strata: "lower", allowed_professions: ["slaves"] },
    ],
  },
});

const POP_SOCIAL_HIERARCHY_LAWS = Object.freeze([
  { key: "law_hindu_caste_enforced", hierarchy: "british_indian_caste_system" },
  { key: "law_hindu_caste_codified", hierarchy: "british_indian_caste_system" },
  { key: "law_strict_edo_system", hierarchy: "edo_system" },
  { key: "law_intermediate_edo_system", hierarchy: "edo_system" },
  { key: "law_lax_edo_system", hierarchy: "edo_system" },
]);

function popPrimaryCultureListFromState(calcState) {
  const list = Array.isArray(calcState?.primaryCultureKeys)
    ? calcState.primaryCultureKeys.filter(Boolean)
    : [];
  if (list.length) return [...new Set(list)];
  if (calcState?.primaryCultureKey) return [calcState.primaryCultureKey];
  return [];
}

function popEnsureDefaultAcceptanceEntities(calcState) {
  if (!calcState) return;
  const allCultures = typeof cultures !== "undefined" ? cultures : [];
  if (allCultures.length) {
    const cMap = new Map(allCultures.map((c) => [c.key, c]));
    let list = popPrimaryCultureListFromState(calcState).filter((k) => cMap.has(k));
    if (!list.length) {
      const prefPrimary = ["north_german", "han", "english", "french", "russian"].find((k) => cMap.has(k));
      list = [prefPrimary || allCultures[0].key];
    }
    calcState.primaryCultureKeys = list;
    calcState.primaryCultureKey = list[0];
    if (!calcState.popCultureKey || !cMap.has(calcState.popCultureKey)) {
      const prefPop = ["polish", "manchu", "irish", "ashkenazi", "han"].find((k) => cMap.has(k) && !list.includes(k));
      calcState.popCultureKey = prefPop || allCultures.find((c) => !list.includes(c.key))?.key || list[0];
    }
  }
  const allReligions = typeof religions !== "undefined" ? religions : [];
  if (allReligions.length) {
    const rMap = new Map(allReligions.map((r) => [r.key, r]));
    if (calcState.churchLaw === "law_state_atheism" && rMap.has("atheist")) {
      if (calcState.stateReligionKey && calcState.stateReligionKey !== "atheist" && !calcState.prevStateReligionKey) {
        calcState.prevStateReligionKey = calcState.stateReligionKey;
      }
      calcState.stateReligionKey = "atheist";
    } else if (!calcState.stateReligionKey || !rMap.has(calcState.stateReligionKey)) {
      const prefStateRel = ["protestant", "catholic", "sunni", "mahayana", "orthodox"].find((k) => rMap.has(k));
      calcState.stateReligionKey = prefStateRel || allReligions[0].key;
    }
    if (!calcState.popReligionKey || !rMap.has(calcState.popReligionKey)) {
      const prefPopRel = ["catholic", "protestant", "sunni", "animist"].find((k) => rMap.has(k));
      calcState.popReligionKey = prefPopRel || calcState.stateReligionKey;
    }
  }
}

function popCultureTraitName(traitObj) {
  if (!traitObj) return "";
  return entityText(traitObj, "name", "") || traitObj.key || "";
}

function popCultureTraitGroupName(groupKey) {
  if (!groupKey) return "";
  const grpObj = typeof cultureTraitGroupByKey !== "undefined" ? cultureTraitGroupByKey.get(groupKey) : null;
  if (grpObj) return entityText(grpObj, "name", groupKey);
  const msg = localeRuntime.dataMessages?.[localeRuntime.current]?.[`culture_trait_group:${groupKey}.name`];
  return msg || groupKey;
}

function compareSingleCulture(primaryCulture, popCulture, fallbackPrimaryKey, popCultureKey) {
  let isPrimaryCulture = false;
  let heritageMatch = "none";
  let languageMatch = "none";
  let traditionMatch = "none";
  const matchedDetail = {
    heritageLabel: "",
    languageLabel: "",
    traditionLabels: [],
  };
  if (primaryCulture && popCulture) {
    isPrimaryCulture = primaryCulture.key === popCulture.key;
    const pHer = primaryCulture.heritage?.key || "";
    const tHer = popCulture.heritage?.key || "";
    const pHerGrp = primaryCulture.heritage?.group_key || "";
    const tHerGrp = popCulture.heritage?.group_key || "";
    if (pHer && tHer && pHer === tHer) {
      heritageMatch = "same";
      matchedDetail.heritageLabel = popCultureTraitName(popCulture.heritage);
    } else if (pHerGrp && tHerGrp && pHerGrp === tHerGrp) {
      heritageMatch = "group";
      matchedDetail.heritageLabel = popCultureTraitGroupName(tHerGrp);
    }

    const pLang = primaryCulture.language?.key || "";
    const tLang = popCulture.language?.key || "";
    const pLangGrp = primaryCulture.language?.group_key || "";
    const tLangGrp = popCulture.language?.group_key || "";
    if (pLang && tLang && pLang === tLang) {
      languageMatch = "same";
      matchedDetail.languageLabel = popCultureTraitName(popCulture.language);
    } else if (pLangGrp && tLangGrp && pLangGrp === tLangGrp) {
      languageMatch = "group";
      matchedDetail.languageLabel = popCultureTraitGroupName(tLangGrp);
    }

    const pTrads = new Map((primaryCulture.traditions || []).map((tr) => [tr.key, tr]));
    const sharedTrads = (popCulture.traditions || []).filter((tr) => tr?.key && pTrads.has(tr.key));
    if (sharedTrads.length) {
      traditionMatch = "shared";
      matchedDetail.traditionLabels = sharedTrads.map((tr) => popCultureTraitName(tr));
    }
  } else if (fallbackPrimaryKey && popCultureKey && fallbackPrimaryKey === popCultureKey) {
    isPrimaryCulture = true;
    heritageMatch = "same";
    languageMatch = "same";
  }
  return { isPrimaryCulture, heritageMatch, languageMatch, traditionMatch, matchedDetail };
}

function scoreCultureRelationWithTotals(rel, totals = {}) {
  if (rel.isPrimaryCulture) return Number(totals.country_acceptance_primary_culture_add ?? 100);
  const herKey = rel.heritageMatch === "same"
    ? "country_acceptance_shared_heritage_trait_add"
    : rel.heritageMatch === "group"
      ? "country_acceptance_shared_heritage_trait_group_add"
      : "country_acceptance_no_shared_heritage_trait_add";
  const langKey = rel.languageMatch === "same"
    ? "country_acceptance_shared_language_trait_add"
    : rel.languageMatch === "group"
      ? "country_acceptance_shared_language_trait_group_add"
      : "country_acceptance_no_shared_language_trait_add";
  const tradKey = rel.traditionMatch === "shared"
    ? "country_acceptance_shared_tradition_trait_add"
    : "country_acceptance_no_shared_tradition_trait_add";
  return Number(totals[herKey] ?? 0) + Number(totals[langKey] ?? 0) + Number(totals[tradKey] ?? 0);
}

function compareCultureAndReligion(primaryCultureInput, popCultureKey, stateReligionKey, popReligionKey, customCultures = null, customReligions = null, totals = null) {
  const cList = Array.isArray(customCultures) ? customCultures : (typeof cultures !== "undefined" ? cultures : []);
  const rList = Array.isArray(customReligions) ? customReligions : (typeof religions !== "undefined" ? religions : []);
  const cMap = new Map(cList.map((c) => [c.key, c]));
  const rMap = new Map(rList.map((r) => [r.key, r]));

  const primaryKeysRaw = Array.isArray(primaryCultureInput)
    ? primaryCultureInput.filter(Boolean)
    : (primaryCultureInput ? [primaryCultureInput] : []);
  const primaryKeys = [...new Set(primaryKeysRaw)];
  const popCulture = cMap.get(popCultureKey) || null;
  const stateReligion = rMap.get(stateReligionKey) || null;
  const popReligion = rMap.get(popReligionKey) || null;

  let bestPrimaryCulture = cMap.get(primaryKeys[0]) || null;
  let bestPrimaryCultureKey = primaryKeys[0] || "";
  let bestRel = compareSingleCulture(bestPrimaryCulture, popCulture, bestPrimaryCultureKey, popCultureKey);
  let bestScore = scoreCultureRelationWithTotals(bestRel, totals || {});

  for (let i = 1; i < primaryKeys.length; i += 1) {
    const pk = primaryKeys[i];
    const pObj = cMap.get(pk) || null;
    const rel = compareSingleCulture(pObj, popCulture, pk, popCultureKey);
    const sc = scoreCultureRelationWithTotals(rel, totals || {});
    if (rel.isPrimaryCulture || (!bestRel.isPrimaryCulture && sc > bestScore)) {
      bestPrimaryCulture = pObj;
      bestPrimaryCultureKey = pk;
      bestRel = rel;
      bestScore = sc;
      if (rel.isPrimaryCulture) break;
    }
  }

  let religionMatch = "none";
  let religionLabel = "";
  if (stateReligion && popReligion) {
    if (stateReligion.key === popReligion.key) {
      religionMatch = "state";
      religionLabel = entityText(popReligion, "name", popReligion.key);
    } else if (stateReligion.heritage_key && popReligion.heritage_key && stateReligion.heritage_key === popReligion.heritage_key) {
      religionMatch = "trait";
      religionLabel = entityText(popReligion, "heritageName", popReligion.heritage_key);
    } else if (stateReligion.heritage_group_key && popReligion.heritage_group_key && stateReligion.heritage_group_key === popReligion.heritage_group_key) {
      religionMatch = "group";
      religionLabel = entityText(popReligion, "heritageGroupName", popReligion.heritage_group_key);
    }
  } else if (stateReligionKey && popReligionKey && stateReligionKey === popReligionKey) {
    religionMatch = "state";
  }

  return {
    ready: Boolean((bestPrimaryCulture || primaryKeys.length) && popCulture && stateReligion && popReligion),
    primaryCulture: bestPrimaryCulture,
    bestPrimaryCulture,
    bestPrimaryCultureKey,
    bestPrimaryCultureName: bestPrimaryCulture ? entityText(bestPrimaryCulture, "name", bestPrimaryCulture.key) : bestPrimaryCultureKey,
    primaryCultureCount: primaryKeys.length,
    popCulture,
    stateReligion,
    popReligion,
    isPrimaryCulture: bestRel.isPrimaryCulture,
    heritageMatch: bestRel.heritageMatch,
    languageMatch: bestRel.languageMatch,
    traditionMatch: bestRel.traditionMatch,
    religionMatch,
    matchedDetail: {
      ...bestRel.matchedDetail,
      religionLabel,
    },
  };
}

function popAcceptanceStatusForScore(score) {
  const num = Math.max(0, Math.min(100, Number(score) || 0));
  const srcPopsData = typeof popsData !== "undefined" ? popsData : null;
  const list = (srcPopsData?.acceptanceStatuses?.length ? srcPopsData.acceptanceStatuses : POP_ACCEPTANCE_STATUS_FALLBACK_ORDER)
    .slice()
    .sort((a, b) => Number(a.threshold) - Number(b.threshold));
  let matched = list[0] || POP_ACCEPTANCE_STATUS_FALLBACK_ORDER[0];
  for (const item of list) {
    if (num >= Number(item.threshold)) matched = item;
  }
  const label = matched?.loc?.name
    ? entityText(matched, "name", matched.key)
    : (localeRuntime.current === "en" ? (matched.en || matched.key) : (matched.zh || matched.key));
  return {
    key: matched.key,
    threshold: Number(matched.threshold),
    label,
  };
}

function popCitizenshipStatusQualMult(citizenshipLawKey, statusKey, customPopsData = null) {
  if (!citizenshipLawKey || !statusKey) return 0;
  const pd = customPopsData || (typeof popsData !== "undefined" ? popsData : null);
  const modKey = `country_qualification_growth_${statusKey}_mult`;
  const rec = (pd?.modifiers || []).find((m) => m.id === `law:${citizenshipLawKey}`);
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
    return (statusKey === "full_acceptance" || statusKey === "second_rate_citizen") ? 1 : 0;
  }
  if (["law_subjecthood", "law_official_nationality", "law_ethnostate", "law_national_supremacy", "law_racial_segregation", "law_cultural_exclusion"].includes(citizenshipLawKey)) {
    return POP_CITIZENSHIP_STATUS_QUAL_FALLBACK[statusKey] || 0;
  }
  return 0;
}

function evaluatePopAcceptance(calcState = {}, options = {}) {
  const mode = calcState.acceptanceMode === "entities" ? "entities" : "relations";
  const hasExplicitLawMode = Boolean(calcState.citizenshipLaw || calcState.churchLaw || calcState.acceptanceMode === "relations" || calcState.acceptanceMode === "entities");
  if (!hasExplicitLawMode) {
    const cultural = Math.max(0, Math.min(100, Number(calcState.culturalAcceptance ?? 80)));
    const relKey = String(calcState.religiousAcceptance || "high");
    const religious = Number.isFinite(Number(calcState.religiousScore))
      ? Number(calcState.religiousScore)
      : (POP_RELIGIOUS_ACCEPTANCE_SCORES[relKey] ?? 20);
    const combined = Math.max(0, Math.min(100, cultural + religious));
    return {
      mode: "manual",
      totals: {},
      relations: {
        isPrimaryCulture: cultural >= 80,
        heritageMatch: "same",
        languageMatch: "same",
        traditionMatch: "none",
        isHomeland: true,
        religionMatch: religious >= 20 ? "state" : "none",
      },
      entityMatch: null,
      culturalRaw: cultural,
      culturalScore: cultural,
      religiousRaw: religious,
      combinedAcceptance: combined,
      culturalParts: [],
      religiousParts: [],
      status: popAcceptanceStatusForScore(combined),
      culturalStatus: popAcceptanceStatusForScore(cultural),
      lawStatusQualMult: 0,
      lawStatusQualPct: 0,
    };
  }

  const citLaws = popAcceptanceCitizenshipLaws(options.laws);
  const chLaws = popAcceptanceChurchLaws(options.laws);
  const bonusSources = popAcceptanceBonusSources(options.laws, options.lawAmendments);

  const selectedCit = citLaws.find((l) => l.key === calcState.citizenshipLaw) || citLaws[0];
  const selectedChurch = chLaws.find((l) => l.key === calcState.churchLaw) || chLaws.find((l) => l.key === "law_freedom_of_conscience") || chLaws[0];
  const activeBonusSet = new Set(Array.isArray(calcState.acceptanceBonusIds) ? calcState.acceptanceBonusIds : []);

  const totals = {};
  const accumulate = (modMap) => {
    for (const [k, v] of Object.entries(modMap || {})) {
      const n = Number(v);
      if (Number.isFinite(n)) totals[k] = (totals[k] || 0) + n;
    }
  };
  accumulate(selectedCit?.modifiers);
  accumulate(selectedChurch?.modifiers);
  for (const src of bonusSources) {
    if (activeBonusSet.has(src.id)) accumulate(src.modifiers);
  }

  let entityMatch = null;
  let isPrimaryCulture = calcState.isPrimaryCulture !== false;
  let heritageMatch = calcState.heritageMatch || "same";
  let languageMatch = calcState.languageMatch || "same";
  let traditionMatch = calcState.traditionMatch || "none";
  let religionMatch = calcState.religionMatch || "state";
  const isHomeland = Boolean(calcState.isHomeland);

  if (mode === "entities") {
    const primaryKeys = popPrimaryCultureListFromState(calcState);
    const effectiveStateRel = selectedChurch?.key === "law_state_atheism" ? "atheist" : calcState.stateReligionKey;
    entityMatch = compareCultureAndReligion(
      primaryKeys,
      calcState.popCultureKey,
      effectiveStateRel,
      calcState.popReligionKey,
      options.cultures,
      options.religions,
      totals,
    );
    if (entityMatch.ready) {
      isPrimaryCulture = entityMatch.isPrimaryCulture;
      heritageMatch = entityMatch.heritageMatch;
      languageMatch = entityMatch.languageMatch;
      traditionMatch = entityMatch.traditionMatch;
      religionMatch = entityMatch.religionMatch;
    }
  }

  const isEn = localeRuntime.current === "en";
  const culturalParts = [];
  let culturalRaw = 0;

  if (isPrimaryCulture) {
    const val = Number(totals.country_acceptance_primary_culture_add ?? 100);
    culturalRaw += val;
    culturalParts.push({
      key: "primary_culture",
      label: isEn ? "Primary culture" : "主流文化",
      value: val,
    });
  } else {
    const herKey = heritageMatch === "same"
      ? "country_acceptance_shared_heritage_trait_add"
      : heritageMatch === "group"
        ? "country_acceptance_shared_heritage_trait_group_add"
        : "country_acceptance_no_shared_heritage_trait_add";
    const herVal = Number(totals[herKey] ?? 0);
    culturalRaw += herVal;
    culturalParts.push({
      key: "heritage",
      label: isEn
        ? (heritageMatch === "same" ? "Shared heritage" : heritageMatch === "group" ? "Shared heritage group" : "No shared heritage")
        : (heritageMatch === "same" ? "同传承" : heritageMatch === "group" ? "同传承组" : "无共享传承"),
      value: herVal,
    });

    const langKey = languageMatch === "same"
      ? "country_acceptance_shared_language_trait_add"
      : languageMatch === "group"
        ? "country_acceptance_shared_language_trait_group_add"
        : "country_acceptance_no_shared_language_trait_add";
    const langVal = Number(totals[langKey] ?? 0);
    culturalRaw += langVal;
    culturalParts.push({
      key: "language",
      label: isEn
        ? (languageMatch === "same" ? "Shared language" : languageMatch === "group" ? "Shared language group" : "No shared language")
        : (languageMatch === "same" ? "同语言" : languageMatch === "group" ? "同语言组" : "无共享语言"),
      value: langVal,
    });

    const tradKey = traditionMatch === "shared"
      ? "country_acceptance_shared_tradition_trait_add"
      : "country_acceptance_no_shared_tradition_trait_add";
    const tradVal = Number(totals[tradKey] ?? 0);
    if (tradVal !== 0 || traditionMatch === "shared") {
      culturalRaw += tradVal;
      culturalParts.push({
        key: "tradition",
        label: isEn
          ? (traditionMatch === "shared" ? "Shared tradition" : "No shared tradition")
          : (traditionMatch === "shared" ? "共享传统" : "无共享传统"),
        value: tradVal,
      });
    }
  }

  const homelandKey = isHomeland ? "country_acceptance_homeland_add" : "country_acceptance_not_homeland_add";
  const homelandVal = Number(totals[homelandKey] ?? 0);
  if (homelandVal !== 0) {
    culturalRaw += homelandVal;
    culturalParts.push({
      key: "homeland",
      label: isEn ? (isHomeland ? "Homeland" : "Non-homeland") : (isHomeland ? "处于本土" : "非本土"),
      value: homelandVal,
    });
  }

  const relKeyMap = {
    state: "country_acceptance_state_religion_add",
    trait: "country_acceptance_shared_religious_trait_add",
    group: "country_acceptance_shared_religious_trait_group_add",
    none: "country_acceptance_no_shared_religious_trait_add",
  };
  const relLabelMap = isEn ? {
    state: "State religion",
    trait: "Shared religious trait",
    group: "Shared religious group",
    none: "Different religion",
  } : {
    state: "国教",
    trait: "同宗教特征",
    group: "同宗教特征组",
    none: "不同宗教",
  };
  const relModKey = relKeyMap[religionMatch] || relKeyMap.none;
  const religiousRaw = Number(totals[relModKey] ?? 0);
  const religiousParts = [{
    key: "religion",
    label: relLabelMap[religionMatch] || relLabelMap.none,
    value: religiousRaw,
  }];

  const culturalScore = Math.max(0, Math.min(100, culturalRaw));
  const combinedAcceptance = Math.max(0, Math.min(100, culturalRaw + religiousRaw));
  const status = popAcceptanceStatusForScore(combinedAcceptance);
  const lawStatusQualMult = popCitizenshipStatusQualMult(selectedCit?.key, status.key, options.popsData);
  const lawStatusQualPct = Math.round(lawStatusQualMult * 100);

  return {
    mode,
    selectedCit,
    selectedChurch,
    totals,
    relations: {
      isPrimaryCulture,
      heritageMatch,
      languageMatch,
      traditionMatch,
      isHomeland,
      religionMatch,
    },
    entityMatch,
    culturalRaw,
    culturalScore,
    religiousRaw,
    combinedAcceptance,
    culturalParts,
    religiousParts,
    status,
    culturalStatus: popAcceptanceStatusForScore(culturalScore),
    lawStatusQualMult,
    lawStatusQualPct,
  };
}

function popCombinedAcceptance(calcState) {
  return evaluatePopAcceptance(calcState).combinedAcceptance;
}

function popIsAcceptanceStatusQualMultKey(key) {
  return /^country_qualification_growth_[a-z_]+_mult$/i.test(String(key || ""));
}

function popDefaultCalcState() {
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
    primaryCultureKeys: [],
    popCultureKey: "",
    stateReligionKey: "",
    prevStateReligionKey: "",
    popReligionKey: "",
    culturalAcceptance: 80,
    religiousAcceptance: "high",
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

function serializePopCalcToRoute(calcState = state.popQualCalc, targetGoal = state.popQualCalcTargetCount, sortMode = state.popQualCalcSort, focusPop = state.popQualCalcFocusPop) {
  const def = popDefaultCalcState();
  const s = calcState || def;
  const params = new URLSearchParams();
  const setDiff = (k, val, defVal) => {
    if (String(val ?? "") !== String(defVal ?? "")) params.set(k, String(val ?? ""));
  };
  setDiff("src", s.sourcePop || def.sourcePop, def.sourcePop);
  setDiff("wf", Math.max(0, Number(s.workforce ?? def.workforce) || 0), def.workforce);
  setDiff("lit", Math.max(0, Math.min(100, Number(s.literacy ?? def.literacy) || 0)), def.literacy);
  setDiff("wl", Math.max(1, Math.min(99, Number(s.wealth ?? def.wealth) || 1)), def.wealth);
  const goalNum = Math.max(10, Number(targetGoal ?? 1000) || 1000);
  if (goalNum !== 1000) params.set("goal", String(goalNum));
  if (sortMode === "strata") params.set("sort", "strata");
  if (focusPop) params.set("focus", String(focusPop));
  setDiff("mode", s.acceptanceMode || def.acceptanceMode, def.acceptanceMode);
  setDiff("cit", s.citizenshipLaw || def.citizenshipLaw, def.citizenshipLaw);
  setDiff("ch", s.churchLaw || def.churchLaw, def.churchLaw);
  if (Array.isArray(s.acceptanceBonusIds) && s.acceptanceBonusIds.length) {
    params.set("ab", s.acceptanceBonusIds.join(","));
  }
  if (s.acceptanceMode === "entities") {
    const pck = popPrimaryCultureListFromState(s);
    if (pck.length) params.set("pck", pck.join(","));
    if (s.popCultureKey) params.set("ck", s.popCultureKey);
    if (s.stateReligionKey) params.set("sr", s.stateReligionKey);
    if (s.popReligionKey) params.set("pr", s.popReligionKey);
    if (!s.isHomeland) params.set("hl", "0");
  } else {
    if (s.isPrimaryCulture === false) {
      params.set("pri", "0");
      setDiff("her", s.heritageMatch || def.heritageMatch, def.heritageMatch);
      setDiff("lang", s.languageMatch || def.languageMatch, def.languageMatch);
      setDiff("trad", s.traditionMatch || def.traditionMatch, def.traditionMatch);
    }
    if (!s.isHomeland) params.set("hl", "0");
    setDiff("rel", s.religionMatch || def.religionMatch, def.religionMatch);
  }
  if (s.isSerfdomPeasant) params.set("serf", "1");
  if (s.totalSeparation) params.set("tsep", "1");
  if (s.peasantLevies) params.set("plev", "1");
  if (s.warriorCaste) params.set("wcas", "1");
  if (s.isAtheist) params.set("ath", "1");
  if (s.deployedWar) params.set("war", "1");
  if (Number(s.stateMultPct || 0) !== 0) params.set("sm", String(Number(s.stateMultPct)));
  if (Array.isArray(s.activeModifierIds) && s.activeModifierIds.length) {
    params.set("mods", s.activeModifierIds.join(","));
  }
  if (s.socialHierarchyLaw) params.set("hier", String(s.socialHierarchyLaw));
  const qs = params.toString();
  return qs ? `/qualifications/calculator?${qs}` : "/qualifications/calculator";
}

function applyPopCalcFromQuery(query) {
  if (!query || typeof query.get !== "function") return;
  const next = popDefaultCalcState();
  const str = (k) => query.get(k);
  const bool = (k, fb) => {
    const v = query.get(k);
    if (v === null) return fb;
    return v === "1" || v === "true";
  };
  const num = (k, fb, min, max) => {
    const v = query.get(k);
    if (v === null || v === "") return fb;
    const n = Number(v);
    if (!Number.isFinite(n)) return fb;
    return Math.max(min, Math.min(max, n));
  };
  const list = (k) => {
    const v = query.get(k);
    return v ? v.split(",").map((x) => x.trim()).filter(Boolean) : [];
  };

  if (str("src") && POP_STRATA_DEFAULT_BY_KEY[str("src")]) next.sourcePop = str("src");
  next.workforce = num("wf", next.workforce, 0, 10000000);
  next.literacy = num("lit", next.literacy, 0, 100);
  next.wealth = num("wl", next.wealth, 1, 99);
  state.popQualCalcTargetCount = num("goal", 1000, 10, 1000000);
  state.popQualCalcSort = str("sort") === "strata" ? "strata" : "monthly";
  state.popQualCalcFocusPop = str("focus") || "";

  if (str("mode") === "entities" || str("mode") === "relations") {
    next.acceptanceMode = str("mode");
  }
  if (str("cit")) next.citizenshipLaw = str("cit");
  if (str("ch")) next.churchLaw = str("ch");
  next.acceptanceBonusIds = list("ab");
  next.isPrimaryCulture = str("pri") === "0" ? false : true;
  if (["same", "group", "none"].includes(str("her"))) next.heritageMatch = str("her");
  if (["same", "group", "none"].includes(str("lang"))) next.languageMatch = str("lang");
  if (["shared", "none"].includes(str("trad"))) next.traditionMatch = str("trad");
  next.isHomeland = str("hl") === "0" ? false : true;
  if (["state", "trait", "group", "none"].includes(str("rel"))) next.religionMatch = str("rel");
  const pck = list("pck");
  if (pck.length) {
    next.primaryCultureKeys = pck;
    next.primaryCultureKey = pck[0];
  }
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

  if (next.churchLaw === "law_state_atheism") {
    next.stateReligionKey = "atheist";
  }
  state.popQualCalc = next;
}

function popResolveSocialClassForProfession(popKey, hierarchyKey, customPopsData = null) {
  const pd = customPopsData || (typeof popsData !== "undefined" ? popsData : null);
  const hier = pd?.socialHierarchies?.[hierarchyKey] || POP_SOCIAL_HIERARCHIES_FALLBACK[hierarchyKey];
  if (!hier?.classes) return "";
  for (const cls of hier.classes) {
    if (Array.isArray(cls.allowed_professions) && cls.allowed_professions.includes(popKey)) {
      return cls.key;
    }
  }
  return "";
}

function popResolveSocialHierarchyEffect(sourcePop, targetPop, calcState = {}, customPopsData = null) {
  const pd = customPopsData || (typeof popsData !== "undefined" ? popsData : null);
  const mods = pd?.modifiers || [];
  const hierarchyLawKey = String(calcState.socialHierarchyLaw || "");
  let hierarchyKey = "";
  let multSum = 0;

  if (hierarchyLawKey) {
    const spec = POP_SOCIAL_HIERARCHY_LAWS.find((x) => x.key === hierarchyLawKey);
    hierarchyKey = spec?.hierarchy || (hierarchyLawKey.includes("edo") ? "edo_system" : "british_indian_caste_system");
    const lawItem = mods.find((m) => m.id === `law:${hierarchyLawKey}`);
    const srcClass = popResolveSocialClassForProfession(sourcePop, hierarchyKey, pd);
    const dstClass = popResolveSocialClassForProfession(targetPop, hierarchyKey, pd);
    if (lawItem && srcClass && dstClass) {
      const sameClass = srcClass === dstClass;
      const candidateKeys = new Set([
        `country_${dstClass}_qualification_growth_mult`,
        sameClass
          ? `country_${dstClass}_qualification_growth_same_class_mult`
          : `country_${dstClass}_qualification_growth_other_class_mult`,
      ]);
      for (const m of lawItem.modifiers || []) {
        if (candidateKeys.has(m.key) && Number.isFinite(Number(m.value))) {
          multSum += Number(m.value);
        }
      }
    }
  }

  let classAdd = 0;
  const activeModIds = Array.isArray(calcState.activeModifierIds) ? calcState.activeModifierIds : [];
  if (activeModIds.length) {
    const addHier = hierarchyKey || "british_indian_caste_system";
    const dstClassAdd = popResolveSocialClassForProfession(targetPop, addHier, pd);
    if (dstClassAdd) {
      const addKey = `country_${dstClassAdd}_qualification_growth_add`;
      for (const id of activeModIds) {
        const item = mods.find((m) => m.id === id);
        for (const m of item?.modifiers || []) {
          if (m.key === addKey && Number.isFinite(Number(m.value))) {
            classAdd += Number(m.value);
          }
        }
      }
    }
  }

  return {
    hierarchyLawKey,
    hierarchyKey,
    multPct: Math.round(multSum * 100),
    classAdd,
  };
}

function popResolveActiveModifierEffects(calcState = {}, customPopsData = null, statusKey = "") {
  const pd = customPopsData || (typeof popsData !== "undefined" ? popsData : null);
  const mods = pd?.modifiers || [];
  const activeIds = [...new Set(Array.isArray(calcState.activeModifierIds) ? calcState.activeModifierIds : [])];
  const citLawKeys = new Set(popAcceptanceCitizenshipLaws().map((l) => l.key));
  const statusMultKey = statusKey ? `country_qualification_growth_${statusKey}_mult` : "";
  const items = [];
  let pctTotal = 0;
  for (const id of activeIds) {
    const item = mods.find((m) => m.id === id);
    if (!item) continue;
    const isCitLaw = item.category === "law" && citLawKeys.has(item.key);
    let itemPct = 0;
    for (const m of item.modifiers || []) {
      if (m.key === "state_pop_qualifications_mult" && Number.isFinite(Number(m.value))) {
        itemPct += Math.round(Number(m.value) * 100);
      } else if (!isCitLaw && statusMultKey && m.key === statusMultKey && Number.isFinite(Number(m.value))) {
        itemPct += Math.round(Number(m.value) * 100);
      }
    }
    if (itemPct !== 0) {
      pctTotal += itemPct;
      items.push({ id: item.id, name: entityText(item, "name", item.key), pct: itemPct });
    }
  }
  return { items, pctTotal };
}

/**
 * 忠实还原 Victoria 3 `common/pop_types/*.txt` 的资质计算引擎。
 * 传入来源人群属性与国家/地区条件，返回全部指定职业的潜力分、月变化量与生效拆解标签。
 */
function evaluatePopQualifications(targetPopKey, rawInput = {}, customDefines = null, customPopsData = null) {
  const pd = customPopsData || (typeof popsData !== "undefined" ? popsData : null);
  const updateFactor = Number.isFinite(Number(customDefines?.QUALIFICATIONS_UPDATE_FACTOR))
    ? Number(customDefines.QUALIFICATIONS_UPDATE_FACTOR)
    : 0.0003;
  const startMonths = Number.isFinite(Number(customDefines?.QUALIFICATIONS_NUM_MONTHS_AT_START))
    ? Number(customDefines.QUALIFICATIONS_NUM_MONTHS_AT_START)
    : 60;

  const sourcePop = String(rawInput.sourcePop || "peasants");
  const sourceStrata = POP_STRATA_DEFAULT_BY_KEY[sourcePop] || "lower";
  const workforce = Math.max(0, Number(rawInput.workforce ?? 10000) || 0);
  const litPct = Math.max(0, Math.min(100, Number(rawInput.literacy ?? 30) || 0));
  const lit = litPct / 100;
  const wealth = Math.max(1, Math.min(99, Number(rawInput.wealth ?? 15) || 1));
  const accEval = evaluatePopAcceptance(rawInput, { popsData: pd });
  const culturalAcceptance = accEval.culturalScore;
  const religiousScore = accEval.religiousRaw;
  const popAcceptance = accEval.combinedAcceptance;

  const serfdom = Boolean(rawInput.isSerfdomPeasant) && sourcePop === "peasants";
  const totalSeparation = Boolean(rawInput.totalSeparation);
  const peasantLevies = Boolean(rawInput.peasantLevies);
  const warriorCaste = Boolean(rawInput.warriorCaste);
  const isAtheist = Boolean(rawInput.isAtheist);
  const deployedWar = Boolean(rawInput.deployedWar) && sourcePop === "soldiers";
  const stateMultPct = Number(rawInput.stateMultPct ?? 0) || 0;

  const factors = [];
  let potential = 0;
  let status = "active"; // active | blocked_serfdom | blocked_threshold | blocked_law | decay | always_hire

  const addFactor = (kind, labelKey, value, tone = "neutral") => {
    factors.push({ kind, labelKey, value, tone });
  };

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

  let mult = 1;
  let basePotential = 0;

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
        potential = 0;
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
        potential = 0;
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
        potential = 0;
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
        potential = 0;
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
        potential = 0;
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
        potential = 0;
        addFactor("set", "serfdom", 0, "neg");
      } else {
        status = "blocked_threshold";
        potential = 0;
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

  const hierarchyEffect = popResolveSocialHierarchyEffect(sourcePop, targetPopKey, rawInput, pd);
  const activeModEffects = popResolveActiveModifierEffects(rawInput, pd, accEval.status?.key || "");

  if (hierarchyEffect.classAdd !== 0 && status === "active" && potential > 0) {
    potential = Math.max(0, potential + hierarchyEffect.classAdd);
    addFactor("add", "class_qual_add", hierarchyEffect.classAdd, hierarchyEffect.classAdd > 0 ? "pos" : "neg");
  }

  const lawStatusQualPct = Number(accEval.lawStatusQualPct || 0);
  const hierarchyMultPct = Number(hierarchyEffect.multPct || 0);
  const activeModsPct = Number(activeModEffects.pctTotal || 0);
  const combinedModPct = stateMultPct + lawStatusQualPct + hierarchyMultPct + activeModsPct;
  const stateModifierFactor = potential > 0 ? Math.max(0, 1 + combinedModPct / 100) : 1;

  if (potential > 0) {
    if (lawStatusQualPct !== 0) {
      addFactor("add_pct", "law_acceptance_status_mult", lawStatusQualPct, lawStatusQualPct > 0 ? "pos" : "neg");
    }
    if (hierarchyMultPct !== 0) {
      addFactor("add_pct", "social_hierarchy_mult", hierarchyMultPct, hierarchyMultPct > 0 ? "pos" : "neg");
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

function popCalcFactorLabel(factor) {
  const k = factor.labelKey;
  if (k.startsWith("favored_")) {
    const src = k.slice("favored_".length);
    return t("board.pop.qual.factor.favored", { name: popDisplayName(src) });
  }
  const map = {
    literacy: "board.pop.qual.factor.literacy",
    wealth: "board.pop.qual.factor.wealth",
    literacy_scale: "board.pop.qual.factor.literacyScale",
    cultural_discrimination: "board.pop.qual.factor.culturalDisc",
    religious_discrimination: "board.pop.qual.factor.religiousDisc",
    acceptance_full: "board.pop.qual.factor.accFull",
    acceptance_second_class: "board.pop.qual.factor.accSecond",
    total_separation: "board.pop.qual.factor.totalSep",
    serfdom: "board.pop.qual.factor.serfdom",
    serfdom_penalty: "board.pop.qual.factor.serfdom",
    atheist: "board.pop.qual.factor.atheist",
    deployed_servicemen: "board.pop.qual.factor.deployedWar",
    peasant_levies: "board.pop.qual.factor.peasantLevies",
    warrior_caste: "board.pop.qual.factor.warriorCaste",
    insufficient_literacy: "board.pop.qual.factor.lowLitDecay",
    insufficient_wealth: "board.pop.qual.factor.lowWealthDecay",
    officer_acceptance: "board.pop.qual.factor.officerAcc",
    law_acceptance_status_mult: "board.pop.qual.factor.lawAccStatusMult",
    social_hierarchy_mult: "board.pop.qual.factor.socialHierarchyMult",
    active_mods_mult: "board.pop.qual.factor.activeModsMult",
    class_qual_add: "board.pop.qual.factor.classQualAdd",
    state_country_mult: "board.pop.qual.factor.stateMult",
  };
  return t(map[k] || k);
}

function popFormatCalcValue(factor) {
  const num = Number(factor.value);
  if (factor.kind === "add_pct") {
    return `${num >= 0 ? "+" : ""}${Math.round(num)}%`;
  }
  const rounded = Math.abs(num) >= 10 ? num.toFixed(1).replace(/\.0$/, "") : num.toFixed(2).replace(/\.?0+$/, "");
  if (factor.kind === "multiply") return `×${rounded}`;
  if (factor.kind === "set") return `=${rounded}`;
  return num >= 0 ? `+${rounded}` : rounded;
}

function popFormatSignedMonthly(val) {
  if (!Number.isFinite(val)) return "—";
  const rounded = Math.round(val * 10) / 10;
  const formatted = Math.abs(rounded) >= 100
    ? localizedNumber(Math.round(rounded))
    : (rounded >= 0 ? `+${rounded.toFixed(1).replace(/\.0$/, "")}` : rounded.toFixed(1).replace(/\.0$/, ""));
  return rounded > 0 && !String(formatted).startsWith("+") ? `+${formatted}` : String(formatted);
}

function popRuleSummaryData(popKey) {
  const isEn = localeRuntime.current === "en";
  const rec = typeof popTypeByKey !== "undefined" ? popTypeByKey.get(popKey) : null;
  const generated = rec?.rule_summary?.[isEn ? "en" : "zh"];
  if (generated?.threshold && generated?.formula) return generated;
  const summaries = {
    aristocrats: {
      threshold: isEn ? "Wealth ≥ 15, non-serf peasant" : "财富 ≥ 15，非农奴制自给农",
      formula: isEn ? "((W − 14)/20 + max(0, (W − 20)/5)) × (0.5 + Lit/2)" : "((财富−14)/20 + max(0, (财富−20)/5)) × (0.5 + 识字率/2)",
      penalties: isEn ? "Cultural acceptance < 60: ×0.1" : "文化接纳度 < 二等公民(60)：×0.1",
      decay: isEn ? "-2 when Wealth < 15; 0 for serf peasants" : "财富 < 15 时 -2；农奴制自给农 0",
    },
    capitalists: {
      threshold: isEn ? "Wealth > 10, non-serf peasant" : "财富 > 10，非农奴制自给农",
      formula: isEn ? "(W − 10)/5 + Lit × 2" : "(财富 − 10)/5 + 识字率 × 2",
      penalties: isEn ? "Cultural acceptance < 60: ×0.1" : "文化接纳度 < 二等公民(60)：×0.1",
      decay: isEn ? "-2 when Wealth ≤ 10; 0 for serf peasants" : "财富 ≤ 10 时 -2；农奴制自给农 0",
    },
    academics: {
      threshold: isEn ? "Literacy > 20%, non-serf peasant" : "识字率 > 20%，非农奴制自给农",
      formula: isEn ? "(Lit − 0.2) × 20 + W / 10" : "(识字率 − 20%) × 20 + 财富 / 10",
      penalties: isEn ? "Cultural acceptance < 60: ×0.1" : "文化接纳度 < 二等公民(60)：×0.1",
      decay: isEn ? "-1 when Literacy ≤ 20%; 0 for serf peasants" : "识字率 ≤ 20% 时 -1；农奴制自给农 0",
    },
    bureaucrats: {
      threshold: isEn ? "Literacy > 20%, non-serf peasant" : "识字率 > 20%，非农奴制自给农",
      formula: isEn ? "(Lit − 0.2) × 20" : "(识字率 − 20%) × 20",
      penalties: isEn ? "Pop acceptance ≥80: ×2 / ≥60: ×1.5; Cultural acc < 60: ×0.1" : "人群接纳 ≥80：×2 / ≥60：×1.5；文化接纳 <60：×0.1",
      decay: isEn ? "-1 when Literacy ≤ 20%; 0 for serf peasants" : "识字率 ≤ 20% 时 -1；农奴制自给农 0",
    },
    clergymen: {
      threshold: isEn ? "Literacy > 20% (serfs allowed at ×0.1)" : "识字率 > 20%（农奴制自给农受 ×0.1 惩罚）",
      formula: isEn ? "(Lit − 0.2) × 20" : "(识字率 − 20%) × 20",
      penalties: isEn ? "Rel. acc < 15: ×0.2; Total Sep.: ×0.5; Serfdom: ×0.1; Atheist: ×0.1" : "宗教接纳 <15：×0.2；完全分离：×0.5；农奴制：×0.1；无神论：×0.1",
      decay: isEn ? "-1 when Literacy ≤ 20%" : "识字率 ≤ 20% 时 -1",
    },
    engineers: {
      threshold: isEn ? "Literacy > 20%, non-serf peasant" : "识字率 > 20%，非农奴制自给农",
      formula: isEn ? "(Lit − 0.2) × 10 + W / 20" : "(识字率 − 20%) × 10 + 财富 / 20",
      penalties: isEn ? "No cultural discrimination penalty" : "无文化歧视惩罚",
      decay: isEn ? "-2 when Literacy ≤ 20%; 0 for serf peasants" : "识字率 ≤ 20% 时 -2；农奴制自给农 0",
    },
    farmers: {
      threshold: isEn ? "No hard threshold" : "无硬性前置门槛",
      formula: isEn ? "min(W, 30) / 2" : "min(财富, 30) / 2",
      penalties: isEn ? "Serf peasant: ×0.2" : "农奴制自给农：×0.2",
      decay: isEn ? "None" : "无衰减",
    },
    officers: {
      threshold: isEn ? "Cultural acc > 60 or Servicemen, non-serf peasant" : "文化接纳 > 60 或军人，且非农奴制自给农",
      formula: isEn ? "max(0, Lit − 0.2) × 10" : "max(0, 识字率 − 20%) × 10",
      penalties: isEn ? "War Servicemen: ×5; Peasant Levies non-Aristo: ×0.1; Warrior Caste non-Upper: ×0" : "战时部署军人：×5；征召农兵非贵族：×0.1；武士阶级非上等阶层：×0",
      decay: isEn ? "0 when ineligible" : "不满足条件时为 0",
    },
    shopkeepers: {
      threshold: isEn ? "Wealth > 5 (0 for serf peasants)" : "财富 > 5（农奴制自给农为 0）",
      formula: isEn ? "max(0, W − 5)" : "max(0, 财富 − 5)",
      penalties: isEn ? "Serf peasant: ×0" : "农奴制自给农：×0",
      decay: isEn ? "0 when Wealth ≤ 5" : "财富 ≤ 5 时为 0",
    },
    clerks: {
      threshold: isEn ? "No hard threshold" : "无硬性前置门槛",
      formula: isEn ? "Lit × 20" : "识字率 × 20",
      penalties: isEn ? "Serf peasant: ×0.1" : "农奴制自给农：×0.1",
      decay: isEn ? "None" : "无衰减",
    },
    machinists: {
      threshold: isEn ? "Literacy > 10% for positive growth" : "识字率 > 10% 时开始正增长",
      formula: isEn ? "max(0, Lit − 0.1) × 20" : "max(0, 识字率 − 10%) × 20",
      penalties: isEn ? "Serf peasant: ×0.05" : "农奴制自给农：×0.05",
      decay: isEn ? "0 when Literacy ≤ 10%" : "识字率 ≤ 10% 时为 0",
    },
  };
  return summaries[popKey] || {
    threshold: isEn ? "Can always hire (no qualifications needed)" : "随时可雇佣（无需资质）",
    formula: "—",
    penalties: "—",
    decay: "—",
  };
}

function popFormatModifierValue(mod, modDef) {
  if (mod.is_tooltip) return "";
  if (mod.is_bool || modDef?.boolean) {
    return mod.value === "yes" ? t("ui.yes", "是") : t("ui.no", "否");
  }
  const num = Number(mod.value);
  if (!Number.isFinite(num)) return String(mod.value || "");
  if (modDef?.percent) {
    const pct = Math.round(num * 1000) / 10;
    const str = Number.isInteger(pct) ? String(pct) : pct.toFixed(1);
    return `${num > 0 ? "+" : ""}${str}%`;
  }
  return `${num > 0 ? "+" : ""}${num}`;
}

function popModifierTone(mod, modDef) {
  if (mod.is_tooltip || mod.is_bool || modDef?.boolean) return "neutral";
  const num = Number(mod.value);
  if (!Number.isFinite(num) || num === 0) return "neutral";
  const pol = modDef?.polarity || "good";
  if (pol === "neutral") return "neutral";
  const dir = pol === "bad" ? -1 : 1;
  return num * dir > 0 ? "pos" : "neg";
}

function popSourceVisualMeta(item) {
  let conceptKind = "modifier";
  let pdxClass = "pdx-c11";
  let iconPath = "";
  let parentLabel = "";

  if (item.category === "law") {
    conceptKind = "law";
    pdxClass = "pdx-c4";
    iconPath = typeof ctEntityIconPath === "function" ? ctEntityIconPath("law", item.key) : "";
    if (item.law_group) {
      const grpObj = typeof byLawGroup !== "undefined" ? byLawGroup.get(item.law_group) : null;
      parentLabel = grpObj ? entityText(grpObj, "name", "") : "";
    }
  } else if (item.category === "amendment") {
    conceptKind = "lawAmendment";
    pdxClass = "pdx-c4";
    iconPath = "assets/home/law_enforcement.png";
  } else if (item.category === "decree") {
    conceptKind = "decree";
    pdxClass = "pdx-c4";
    if (item.icon) iconPath = item.icon;
  } else if (item.category === "production_method") {
    conceptKind = "productionMethod";
    pdxClass = "pdx-c3";
    iconPath = typeof ctEntityIconPath === "function" ? ctEntityIconPath("productionMethod", item.key) : "";
    const firstB = item.buildings?.[0];
    if (firstB) {
      const bObj = typeof buildingRecordByKey !== "undefined" ? buildingRecordByKey.get(firstB) : null;
      parentLabel = bObj ? entityText(bObj, "name", "") : (localeRuntime.dataMessages?.[localeRuntime.current]?.[`pop.source.building.${firstB}`] || firstB);
    }
  } else if (item.category === "interest_group_trait") {
    conceptKind = "interestGroupTrait";
    pdxClass = "pdx-c5";
    iconPath = typeof ctEntityIconPath === "function" ? ctEntityIconPath("interestGroupTrait", item.key) : "";
    if (item.interest_group) {
      const igObj = typeof byInterestGroup !== "undefined" ? byInterestGroup.get(item.interest_group) : null;
      parentLabel = igObj ? entityText(igObj, "name", "") : (localeRuntime.dataMessages?.[localeRuntime.current]?.[`pop.source.ig.${item.interest_group}`] || item.interest_group);
    }
  } else if (item.category === "static_modifier") {
    conceptKind = "modifier";
    pdxClass = "pdx-c11";
    const modIcon = typeof window !== "undefined" ? window.PDX_MODIFIER_ICONS?.[item.key] : "";
    iconPath = item.icon || (modIcon ? `assets/modifier-icons/${modIcon}.png` : "assets/modifier-icons/modifier_flag_positive.png");
    if (item.sources?.[0]) {
      const s0 = item.sources[0];
      const srcName = entityText(s0, "name", s0.key);
      parentLabel = srcName || s0.key;
    }
  }
  return { conceptKind, pdxClass, iconPath, parentLabel };
}

function popSourceSummaryValue(item) {
  const list = item.modifiers || [];
  if (list.length === 1) {
    const m = list[0];
    const modDef = popsData?.modifierDefs?.[m.key];
    const txt = popFormatModifierValue(m, modDef);
    if (txt) {
      return {
        text: txt,
        tone: popModifierTone(m, modDef),
      };
    }
  }
  return {
    text: t("board.pop.qual.mod.countBadge", { count: localizedNumber(list.length) }),
    tone: "neutral",
  };
}

function popModContextLabel(rawContext) {
  const ctx = String(rawContext || "").trim();
  if (!ctx) return t("board.pop.qual.mod.ctx.modifier", "常驻修正");
  if (ctx === "modifier") return t("board.pop.qual.mod.ctx.modifier", "常驻修正");
  if (ctx === "on_enact") return t("board.pop.qual.mod.ctx.on_enact", "生效说明");
  if (ctx.includes("workforce")) return t("board.pop.qual.mod.ctx.workforce", "按劳动力缩放");
  return ctx;
}

function popModifierCalcSpec(item) {
  if (!item) return null;
  const isHierLaw = POP_SOCIAL_HIERARCHY_LAWS.some((h) => h.key === item.key);
  if (isHierLaw) {
    return { kind: "socialHierarchy", socialHierarchyLaw: item.key };
  }
  const citLawKeys = popAcceptanceCitizenshipLaws().map((l) => l.key);
  if (item.category === "law" && citLawKeys.includes(item.key)) {
    return { kind: "citizenship", citizenshipLaw: item.key };
  }
  const pctList = [];
  let hasClassAdd = false;
  let hasStatusMult = false;
  for (const m of item.modifiers || []) {
    if (m.key === "state_pop_qualifications_mult" && Number.isFinite(Number(m.value))) {
      pctList.push(Math.round(Number(m.value) * 100));
    }
    if (/_qualification_growth_add$/i.test(m.key || "")) {
      hasClassAdd = true;
    }
    if (popIsAcceptanceStatusQualMultKey(m.key) && Number.isFinite(Number(m.value))) {
      hasStatusMult = true;
    }
  }
  const hasActiveMod = pctList.length > 0 || hasClassAdd || hasStatusMult;
  const flagPatch = {};
  if (item.key === "law_peasant_levies") flagPatch.peasantLevies = true;
  if (item.key === "law_warrior_caste") flagPatch.warriorCaste = true;
  if (item.key === "law_total_separation") flagPatch.totalSeparation = true;
  if (item.key === "law_serfdom") {
    flagPatch.isSerfdomPeasant = true;
    flagPatch.sourcePop = "peasants";
  }
  const hasFlagPatch = Object.keys(flagPatch).length > 0;
  if (!hasActiveMod && !hasFlagPatch) return null;
  return {
    kind: hasActiveMod ? "activeModifier" : "flags",
    activeModifierId: hasActiveMod ? item.id : "",
    stateMultPct: pctList.length ? pctList.reduce((sum, v) => sum + v, 0) : null,
    flagPatch,
  };
}

function popAffectedProfessionsForItem(item) {
  const keys = Object.keys(POP_STRATA_DEFAULT_BY_KEY);
  const modKeys = (item.modifiers || []).map((m) => String(m.key || ""));
  return keys.filter((popKey) => {
    const re = new RegExp(`(?:^|_)${popKey}(?:_|$)`, "i");
    return modKeys.some((mk) => re.test(mk));
  });
}

function popModifiersForProfession(popKey, allModifiers = []) {
  const direct = [];
  const global = [];
  const allKeys = Object.keys(POP_STRATA_DEFAULT_BY_KEY);
  const specificTokenRe = new RegExp(`(?:^|_)${popKey}(?:_|$)`, "i");
  for (const item of allModifiers) {
    const keys = (item.modifiers || []).map((m) => String(m.key || ""));
    const mentionsTarget = keys.some((k) => specificTokenRe.test(k));
    if (mentionsTarget) {
      direct.push(item);
      continue;
    }
    const mentionsOtherPop = keys.some((k) => allKeys.some((other) => other !== popKey && new RegExp(`(?:^|_)${other}(?:_|$)`, "i").test(k)));
    if (!mentionsOtherPop) {
      global.push(item);
    }
  }
  return { direct, global };
}
