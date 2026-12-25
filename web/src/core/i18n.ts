import { getLocaleConfig, getLocaleFallbackChain, isChineseLocale } from "./locales-config";
import type { Locale, LocMap } from "./types";

export interface I18nRuntime {
  locale: Locale;
  uiMessages: Record<string, string>;
  dataMessages: Record<string, string>;
}

const activeUiMessagesByLocale = new Map<Locale, Record<string, string>>();

/**
 * Registers the active locale's loaded UI messages so pure domain/helper functions
 * (which only receive `locale` rather than React's `useApp().t`) can resolve all
 * 12 locales cleanly via `tLocale(locale, key, fallback, args)` without bloating
 * the initial JS bundle with hardcoded bilingual strings.
 */
export function registerActiveUiMessages(locale: Locale, messages: Record<string, string>): void {
  activeUiMessagesByLocale.set(locale, messages);
  activeUiByEnCache.clear();
  activeUiByZhCache.clear();
}

export function getRegisteredUiMessages(locale: Locale): Record<string, string> | undefined {
  return activeUiMessagesByLocale.get(locale);
}

const FALLBACK_UI_STRINGS: Partial<Record<Locale, Record<string, string>>> = {
  "zh-Hans": {
    "v2.brandSubtitle": "Victoria 3 资料库与局内规划工作台",
    "v2.searchPlaceholder": "搜索国家、法律、建筑、商品、公司、科技…",
    "v2.searchPlaceholder.regionOnly": "搜索地域、战略区域、资源与州特质…",
    "v2.searchShortcut": "Ctrl+K",
    "v2.quickTools": "常用工具",
    "v2.recentUpdates": "最近更新",
    "v2.sisterSites": "五站生态切换",
    "v2.versionLabel": "游戏版本",
    "v2.libraryLabel": "资料库",
    "v2.workbenchTag": "2.x 工作台预览",
    "v2.homeLead": "查资料、配方案、核数值，全站数据与计算工具实时互通。",
    "v2.boardInMigration": "该板块正在按 2.x 组件规范分批迁移中",
    "v2.boardInMigrationDesc": "当前 Phase 1 已优先完成首页工作台、法律/修正案标杆图鉴页与产值计算器标杆工具页；其余板块将按同一底座继续迁入。",
    "v2.backHome": "返回首页工作台",
    "v2.openLawBoard": "前往法律与修正案",
    "v2.openOutputCalc": "前往产值计算器",
    "v2.scriptFoldTitle": "机制与 Paradox 脚本解读（按需加载）",
    "v2.scriptLoading": "正在按需加载 Paradox 脚本解释器…",
    "v2.scriptEmpty": "当前条目无额外脚本触发条件。",
    "v2.layerSummary": "核心摘要",
    "v2.layerDetails": "修正与关联",
    "v2.layerVerify": "脚本与查证",
    "v2.noResults": "没有找到匹配条目。",
    "v2.allGroups": "全部法律组",
    "v2.allCategories": "全部分类",
    "v2.lawsTab": "法律",
    "v2.amendmentsTab": "修正案",
    "v2.copyShareLink": "复制分享链接",
    "v2.copied": "已复制",
    "v2.addScenario": "新增对比方案",
    "v2.duplicateScenario": "复制方案",
    "v2.removeScenario": "删除",
    "v2.setBaseline": "设为基准",
    "v2.baselineTag": "基准",
    "v2.buildingPicker": "选择建筑",
    "v2.level": "建筑等级",
    "v2.productionMethods": "生产方式（PM）",
    "v2.throughputAndOutput": "吞吐量与产出加成",
    "v2.globalParams": "全局与高级参数",
    "v2.priceAdjustments": "市场价格偏移",
    "v2.resetPrices": "重置价格",
    "v2.weeklyProfit": "周利润",
    "v2.productivity": "人均产值",
    "v2.weeklyOutput": "周总产出",
    "v2.weeklyInput": "周总投入",
    "v2.throughputTotal": "总吞吐加成",
    "v2.eosBonus": "规模经济",
    "v2.employment": "就业人口",
    "v2.goodsBreakdown": "商品投入与产出明细",
    "v2.priceThresholds": "单品盈亏平衡阈值",
    "v2.priceMatrix": "双品价格敏感度矩阵（5×5）",
    "v2.scenarioCompare": "多方案对比",
    "v2.jumpToResults": "查看计算结果",
  },
  en: {
    "v2.brandSubtitle": "Victoria 3 Database & In-Game Planning Workbench",
    "v2.searchPlaceholder": "Search countries, laws, buildings, goods, companies, techs…",
    "v2.searchPlaceholder.regionOnly": "Search state regions, strategic regions, resources, and traits…",
    "v2.searchShortcut": "Ctrl+K",
    "v2.quickTools": "Quick Tools",
    "v2.recentUpdates": "Recent Updates",
    "v2.sisterSites": "Database Ecosystem",
    "v2.versionLabel": "Game Version",
    "v2.libraryLabel": "Database",
    "v2.workbenchTag": "2.x Workbench Preview",
    "v2.homeLead": "Reference data, scenario calculators, and script insights unified in one workbench.",
    "v2.boardInMigration": "This board is queued for the next 2.x migration batch",
    "v2.boardInMigrationDesc": "Phase 1 delivers the Workbench Home, Laws & Amendments reference board, and Output Calculator tool; remaining boards follow the same architecture.",
    "v2.backHome": "Back to Workbench Home",
    "v2.openLawBoard": "Open Laws & Amendments",
    "v2.openOutputCalc": "Open Output Calculator",
    "v2.scriptFoldTitle": "Mechanics & Paradox Script Interpreter (Lazy-loaded)",
    "v2.scriptLoading": "Loading Paradox script interpreter on demand…",
    "v2.scriptEmpty": "No extra script trigger conditions on this record.",
    "v2.layerSummary": "Core Summary",
    "v2.layerDetails": "Modifiers & Relations",
    "v2.layerVerify": "Script & Verification",
    "v2.noResults": "No matching records found.",
    "v2.allGroups": "All Law Groups",
    "v2.allCategories": "All Categories",
    "v2.lawsTab": "Laws",
    "v2.amendmentsTab": "Amendments",
    "v2.copyShareLink": "Copy Share Link",
    "v2.copied": "Copied",
    "v2.addScenario": "Add Scenario",
    "v2.duplicateScenario": "Duplicate",
    "v2.removeScenario": "Remove",
    "v2.setBaseline": "Set Baseline",
    "v2.baselineTag": "Baseline",
    "v2.buildingPicker": "Building",
    "v2.level": "Building Level",
    "v2.productionMethods": "Production Methods",
    "v2.throughputAndOutput": "Throughput & Output Modifiers",
    "v2.globalParams": "Global & Advanced Options",
    "v2.priceAdjustments": "Market Price Offsets",
    "v2.resetPrices": "Reset Prices",
    "v2.weeklyProfit": "Weekly Profit",
    "v2.productivity": "Productivity",
    "v2.weeklyOutput": "Weekly Output",
    "v2.weeklyInput": "Weekly Input",
    "v2.throughputTotal": "Total Throughput",
    "v2.eosBonus": "Economy of Scale",
    "v2.employment": "Employment",
    "v2.goodsBreakdown": "Goods Input & Output Breakdown",
    "v2.priceThresholds": "Break-even Price Thresholds",
    "v2.priceMatrix": "Dual-Good Price Matrix (5×5)",
    "v2.scenarioCompare": "Scenario Comparison",
    "v2.jumpToResults": "Jump to Results",
  },
};

export function interpolate(
  template: string,
  args?: Record<string, string | number | null | undefined>,
): string {
  if (!args) return template;
  return template.replace(/\{(\w+)\}/g, (_, k: string) =>
    args[k] !== undefined && args[k] !== null ? String(args[k]) : "",
  );
}

export function translate(
  runtime: I18nRuntime,
  key: string,
  fallback?: string,
  args?: Record<string, string | number | null | undefined>,
): string {
  let hit = runtime.uiMessages[key] ?? runtime.dataMessages[key];
  if (hit === undefined) {
    const registered = activeUiMessagesByLocale.get(runtime.locale);
    if (registered && registered[key] !== undefined) {
      hit = registered[key];
    }
  }
  if (hit === undefined) {
    for (const candidate of getLocaleFallbackChain(runtime.locale)) {
      const fb = FALLBACK_UI_STRINGS[candidate]?.[key];
      if (fb !== undefined) {
        hit = fb;
        break;
      }
    }
  }
  const resolved = hit ?? fallback ?? key;
  return interpolate(resolved, args);
}

/**
 * Locale-only synchronous translation helper for pure domain engines and non-hook helpers.
 * Looks up the currently registered UI bundle for `locale` (following its fallback chain),
 * falling back to `fallback` (English) and never leaking Chinese into non-Chinese locales.
 */
export function tLocale(
  locale: Locale,
  key: string,
  fallback?: string,
  args?: Record<string, string | number | null | undefined>,
): string {
  for (const candidate of getLocaleFallbackChain(locale)) {
    const reg = activeUiMessagesByLocale.get(candidate);
    if (reg && reg[key] !== undefined) {
      return interpolate(reg[key], args);
    }
    const fb = FALLBACK_UI_STRINGS[candidate]?.[key];
    if (fb !== undefined) {
      return interpolate(fb, args);
    }
  }
  return interpolate(fallback ?? key, args);
}

const activeUiByEnCache = new Map<Locale, Map<string, string>>();
const activeUiByZhCache = new Map<Locale, Map<string, string>>();

function getReverseUiLookup(locale: Locale): { byEn: Map<string, string>; byZh: Map<string, string> } {
  let byEn = activeUiByEnCache.get(locale);
  let byZh = activeUiByZhCache.get(locale);
  if (!byEn || !byZh) {
    byEn = new Map<string, string>();
    byZh = new Map<string, string>();
    const targetDict = activeUiMessagesByLocale.get(locale);
    const enDict = activeUiMessagesByLocale.get("en");
    const zhDict = activeUiMessagesByLocale.get("zh-Hans");
    if (targetDict) {
      for (const [k, val] of Object.entries(targetDict)) {
        if (!val) continue;
        const enVal = enDict?.[k];
        if (enVal && !byEn.has(enVal)) byEn.set(enVal, val);
        const zhVal = zhDict?.[k];
        if (zhVal && !byZh.has(zhVal)) byZh.set(zhVal, val);
      }
    }
    activeUiByEnCache.set(locale, byEn);
    activeUiByZhCache.set(locale, byZh);
  }
  return { byEn, byZh };
}

/**
 * Resolves a legacy `{ zh, en }` pair cleanly across all 12 locales:
 * - `zh-Hans`: returns `zh || en`
 * - `zh-Hant`: looks up registered Traditional Chinese translation by `zh`, falling back to `zh || en`
 * - `en`: returns `en || zh`
 * - Other 9 official locales: looks up registered translation by `en` (or `zh`), falling back to `en`
 *   (NEVER leaking Simplified Chinese into non-Chinese UI).
 */
export function pickBilingualText(
  locale: Locale,
  zh: string | null | undefined,
  en: string | null | undefined,
): string {
  const zhStr = zh ?? "";
  const enStr = en ?? "";
  if (locale === "zh-Hans") return zhStr || enStr;
  if (locale === "en") return enStr || zhStr;
  const { byEn, byZh } = getReverseUiLookup(locale);
  if (locale === "zh-Hant") {
    if (zhStr && byZh.has(zhStr)) return byZh.get(zhStr)!;
    if (enStr && byEn.has(enStr)) return byEn.get(enStr)!;
    return zhStr || enStr;
  }
  if (enStr && byEn.has(enStr)) return byEn.get(enStr)!;
  if (zhStr && byZh.has(zhStr)) return byZh.get(zhStr)!;
  return enStr;
}

export { isChineseLocale };

const pluralRulesCache = new Map<string, Intl.PluralRules>();

function getPluralRules(locale: Locale): Intl.PluralRules {
  const intlLocale = getLocaleConfig(locale).intlLocale;
  let rules = pluralRulesCache.get(intlLocale);
  if (!rules) {
    rules = new Intl.PluralRules(intlLocale);
    pluralRulesCache.set(intlLocale, rules);
  }
  return rules;
}

/**
 * Plural-aware translation supporting CLDR categories (`zero`, `one`, `two`, `few`, `many`, `other`)
 * via `Intl.PluralRules` — critical for Russian (`ru`) and Polish (`pl`).
 */
export function translatePlural(
  runtime: I18nRuntime,
  keyBase: string,
  count: number,
  fallbackOther?: string,
  args?: Record<string, string | number>,
): string {
  const category = getPluralRules(runtime.locale).select(Math.abs(count));
  const mergedArgs = { count, ...(args || {}) };
  const exactKey = `${keyBase}.${category}`;
  const otherKey = `${keyBase}.other`;
  if (runtime.uiMessages[exactKey] !== undefined || runtime.dataMessages[exactKey] !== undefined) {
    return translate(runtime, exactKey, fallbackOther, mergedArgs);
  }
  if (runtime.uiMessages[otherKey] !== undefined || runtime.dataMessages[otherKey] !== undefined) {
    return translate(runtime, otherKey, fallbackOther, mergedArgs);
  }
  return translate(runtime, keyBase, fallbackOther, mergedArgs);
}

const KNOWN_GAME_DEFINE_VALUES: Readonly<Record<string, number>> = {
  "NPops.INDIVIDUALS_PER_POP_INFRASTRUCTURE": 100000,
};

const BATTLE_CONDITION_OFFICIAL_LABELS: Readonly<Record<string, { zh: string; en: string }>> = {
  battle_condition_pursuit: { zh: "追击", en: "Pursuit" },
  battle_condition_panicked_retreat: { zh: "溃退", en: "Panicked Retreat" },
  battle_condition_controlled_retreat: { zh: "有序撤退", en: "Controlled Retreat" },
  battle_condition_dug_in: { zh: "挖堑壕", en: "Dug In" },
  battle_condition_charted_terrain: { zh: "地形勘测", en: "Charted Terrain" },
  battle_condition_rapid_advance: { zh: "快速推进", en: "Rapid Advance" },
  battle_condition_camouflaged: { zh: "隐蔽", en: "Camouflaged" },
  battle_condition_logistics_secured: { zh: "后勤保障", en: "Logistics Secured" },
  battle_condition_mud: { zh: "泥泞", en: "Mud" },
  battle_condition_broken_supply_line: { zh: "崩溃的补给线", en: "Broken Supply Line" },
  battle_condition_exhausted: { zh: "精疲力尽", en: "Exhausted" },
  battle_condition_lost: { zh: "迷路", en: "Lost" },
  battle_condition_surprise_maneuver: { zh: "突袭机动", en: "Surprise Maneuver" },
  battle_condition_aggressive_maneuver: { zh: "冒进机动", en: "Aggressive Maneuver" },
  battle_condition_careful_maneuver: { zh: "谨慎机动", en: "Careful Maneuver" },
  battle_condition_blunder: { zh: "失策", en: "Blunder" },
  battle_condition_poor_visibility: { zh: "能见度差", en: "Poor Visibility" },
  battle_condition_good_visibility: { zh: "能见度好", en: "Good Visibility" },
  battle_condition_rough_waters: { zh: "湍流", en: "Rough Waters" },
  battle_condition_strong_winds: { zh: "强风", en: "Strong Winds" },
  battle_condition_death_from_below: { zh: "水平线下的死神", en: "Death from Below" },
  battle_condition_ramming_maneuver: { zh: "撞击机动", en: "Ramming Maneuver" },
};

const OFFICIAL_MODIFIER_FALLBACK_LABELS: Readonly<Record<string, { zh: string; en: string }>> = {
  unit_combat_unit_type_light_tanks_offense_mult: {
    zh: "轻型坦克进攻",
    en: "Light Tanks Offense",
  },
  goods_output_rubber_mult: {
    zh: "建筑橡胶产出",
    en: "Building Rubber output",
  },
  goods_output_meat_mult: {
    zh: "建筑肉类产出",
    en: "Building Meat output",
  },
  goods_output_paper_mult: {
    zh: "建筑纸张产出",
    en: "Building Paper output",
  },
  building_group_bg_arts_employee_mult: {
    zh: "艺术就业者",
    en: "Arts Buildings Employees",
  },
  building_group_bg_ship_construction_employee_mult: {
    zh: "造船厂就业者",
    en: "Ship Construction Employees",
  },
  state_manchu_standard_of_living_add: {
    zh: "满的生活水平",
    en: "Standard of Living for Manchu",
  },
};

export function resolveKnownGameDefine(group: string, key: string, formatSpec?: string): string | null {
  const num = KNOWN_GAME_DEFINE_VALUES[`${group}.${key}`];
  if (num === undefined) return null;
  if (formatSpec && /k/i.test(formatSpec) && num >= 1000) {
    const kVal = num / 1000;
    return `${Number.isInteger(kVal) ? kVal : kVal.toFixed(1)}K`;
  }
  return String(num);
}

export function resolveModifierFallbackLabel(modKey: string, locale: Locale = "en"): string {
  const entry = OFFICIAL_MODIFIER_FALLBACK_LABELS[modKey];
  if (!entry) return "";
  return pickBilingualText(locale, entry.zh, entry.en);
}

export function entityText(
  runtime: I18nRuntime,
  entity: { key?: string; tag?: string; loc?: LocMap } | null | undefined,
  field = "name",
  fallback?: string,
): string {
  if (!entity) return fallback ?? "";
  const locKey = entity.loc?.[field];
  if (locKey) {
    const val = runtime.dataMessages[locKey] ?? runtime.uiMessages[locKey];
    if (val) {
      const cleaned = cleanVic3Markup(val, runtime.locale);
      if (cleaned && cleaned !== entity.key) return cleaned;
    }
  }
  if (field === "name" && entity.key) {
    const modFb = resolveModifierFallbackLabel(entity.key, runtime.locale);
    if (modFb) return modFb;
  }
  return fallback ?? entity.key ?? entity.tag ?? "";
}

/**
 * Strips Paradox inline color/concept formatting tokens like `#bold ...#!`, `[concept_xxx]`,
 * known `[GetDefine(...)]` constants, and `[GetBattleCondition(...).GetName]` macros
 * into readable plain text when rendering summary strings.
 */
export function cleanVic3Markup(raw: string, locale: Locale = "en"): string {
  return String(raw || "")
    .replace(
      /\[GetDefine\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\)(?:\|([^\]]+))?\]/g,
      (full, group: string, key: string, fmt?: string) =>
        resolveKnownGameDefine(group, key, fmt) ?? full,
    )
    .replace(
      /\[GetBattleCondition\(\s*['"]([^'"]+)['"]\s*\)\.GetName\]/g,
      (full, condKey: string) => {
        const entry = BATTLE_CONDITION_OFFICIAL_LABELS[condKey];
        return entry ? pickBilingualText(locale, entry.zh, entry.en) : full;
      },
    )
    .replace(/@[a-zA-Z0-9_]+!\[Nbsp\]/gi, "")
    .replace(/@[a-zA-Z0-9_]+!/g, "")
    .replace(/\[Nbsp\]/gi, " ")
    .replace(/\[(?:Concept|Glossary)\(\s*'[^']*'\s*,\s*'([^']*)'\s*\)(?:\|[^\]]*)?\]/gi, "$1")
    .replace(/\[concept_[a-zA-Z0-9_]+(?:\|[^\]]*)?\]/g, "")
    .replace(/#(?:[a-zA-Z0-9_]+|variable|bold|italic|high|low|p|n|v|g|r|y|b|white|tooltipable|tooltip:[^\s]+)\s+/g, "")
    .replace(/#!/g, "")
    .replace(/\\n/g, "\n")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function formatNumber(value: number, locale: Locale, maxDigits = 2): string {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(getLocaleConfig(locale).intlLocale, {
    maximumFractionDigits: maxDigits,
  }).format(value);
}

export function localizedCompare(left: string, right: string, locale: Locale): number {
  return left.localeCompare(right, getLocaleConfig(locale).intlLocale, { numeric: true });
}

export function assetUrl(rawPath?: string | null): string {
  if (!rawPath) return "";
  if (/^(?:https?:|data:|\/)/i.test(rawPath)) return rawPath;
  return `/${rawPath.replace(/^\.?\//, "")}`;
}

export function fileBaseName(rawPath?: string | null): string {
  if (!rawPath) return "";
  const normalized = String(rawPath).replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

const WEBP_CONVERTED_ASSET_DIRS_RE =
  /^(\/?assets\/(?:flags|victorian-century-flags|laws|state-traits|interest-group-traits|dlc|prestige-goods)\/.+)\.png(\?.*)?$/i;

const WEBP_CONVERTED_VC_ASSET_DIRS_RE =
  /^(\/?vc\/assets\/(?:prestige-goods)\/.+)\.png(\?.*)?$/i;

export function preferWebpAssetUrl(url: string): string {
  if (!url) return "";
  if (WEBP_CONVERTED_ASSET_DIRS_RE.test(url)) {
    return url.replace(WEBP_CONVERTED_ASSET_DIRS_RE, "$1.webp$2");
  }
  return url.replace(WEBP_CONVERTED_VC_ASSET_DIRS_RE, "$1.webp$2");
}

export function webpFallbackPngUrl(url: string): string {
  if (!url) return "";
  return url.replace(/\.webp(\?.*)?$/i, ".png$1");
}

export const VC_EXCLUSIVE_LAW_ICONS: ReadonlySet<string> = new Set([
  "gram_swaraj.webp",
  "imperial_examination.webp",
  "imperial_preference.webp",
  "pan_islamism.webp",
  "scotland_yard.webp",
  "sublime_porte_absolutism.webp",
]);

export const RA_EXCLUSIVE_LAW_ICONS: ReadonlySet<string> = new Set([
  "atheism.webp",
  "atheist_state.webp",
  "atheist_state_1.webp",
  "byzantine_bureaucracy.webp",
  "child_benefit.webp",
  "civilsociety.webp",
  "closed.webp",
  "colonial_serfdom.webp",
  "communal_adminstration.webp",
  "communal_principle.webp",
  "corporate_council.webp",
  "corporatist_economy.webp",
  "corporatocracy.webp",
  "corporotocracy.webp",
  "corvee.webp",
  "cover_your_eyes.webp",
  "disability_insurance.webp",
  "ecclesiarchy.webp",
  "enslavement.webp",
  "factory.webp",
  "gendarmerie.webp",
  "guaranteed_union.webp",
  "guaranteed_union_law.webp",
  "harsh_colonial_exploitation.webp",
  "health.webp",
  "land_reform.webp",
  "law_can_lianxuhangxing.webp",
  "law_ce_advanced_labour_standard_icon.webp",
  "law_ce_civil_law_icon.webp",
  "law_ce_coins_icon.webp",
  "law_ce_common_law_icon.webp",
  "law_ce_credit_standard_icon.webp",
  "law_ce_customary_law_icon.webp",
  "law_ce_gold_standard_icon.webp",
  "law_ce_goods_standard_icon.webp",
  "law_ce_labour_standard_icon.webp",
  "law_ce_local_court_system_icon.webp",
  "law_ce_militaized_law_icon.webp",
  "law_ce_moral_code_icon.webp",
  "law_ce_national_court_system_icon.webp",
  "law_ce_natural_law_icon.webp",
  "law_ce_no_legal_system_icon.webp",
  "law_ce_no_monetary_system_icon.webp",
  "law_ce_peoples_law_icon.webp",
  "law_ce_privatised_court_system_icon.webp",
  "law_ce_revolutionary_court_system_icon.webp",
  "law_ce_silver_standard_icon.webp",
  "law_ce_supreme_court_system_icon.webp",
  "law_chi_gonganpaichusuo.webp",
  "law_chi_huagongpaiqian.webp",
  "law_chi_xinjun.webp",
  "law_chi_zhongdiaobu.webp",
  "law_fra_guojiajihuizongdu.webp",
  "law_ger_gaishitaibao.webp",
  "law_ger_pulushijunguantuan.webp",
  "law_ita_guojiafaxisidang.webp",
  "law_ita_lingxiuzhi.webp",
  "law_jap_babaiwanshen.webp",
  "law_jap_dazhengyizanhui.webp",
  "law_jap_dishuigaizheng.webp",
  "law_jap_enjizhidu.webp",
  "law_jap_huangminhua.webp",
  "law_jap_jishengdizhuzhi.webp",
  "law_jap_tebiegaodengjingccha.webp",
  "law_jap_tianhuangzhi.webp",
  "law_jap_zhongchenhuiyi.webp",
  "law_usa_luosifuxinzheng.webp",
  "law_usa_menluozhuyi.webp",
  "law_usa_simutehuoliguanshuifa.webp",
  "mass_democracy.webp",
  "merciless_colonial_exploitation.webp",
  "meritocratic_bureaucracy.webp",
  "military_schools.webp",
  "military_service_voting.webp",
  "military_service_voting_1.webp",
  "money.webp",
  "no.webp",
  "no_codified_discrimination.webp",
  "no_conscription.webp",
  "no_income_tax.webp",
  "one_party_leadership.webp",
  "onepartystate.webp",
  "permanent_residency.webp",
  "prc.webp",
  "private_security_system.webp",
  "profession_banned.webp",
  "profession_banned_0.webp",
  "realism_universal_education.webp",
  "religious.webp",
  "religious_pluralism.webp",
  "religious_tolerance_0.webp",
  "religious_tolerance_1.webp",
  "research_health_system.webp",
  "schools.webp",
  "secret_police_recruitment.webp",
  "serf.webp",
  "union_banned.webp",
  "union_representation.webp",
  "usfp_nominal_separation.webp",
  "usfp_protectionism_american_system.webp",
  "violent_suppresion.webp",
  "wokers.webp",
]);

export function lawIconUrl(iconPath?: string | null, siteId?: string): string {
  const base = fileBaseName(iconPath).replace(/\.(dds|png|webp|tga)$/i, "");
  if (!base) return "";
  const file = `${base}.webp`;
  if (siteId === "victorian-century" && VC_EXCLUSIVE_LAW_ICONS.has(file)) {
    return `/vc/assets/laws/${encodeURIComponent(file)}`;
  }
  if (siteId === "realism-ai" && RA_EXCLUSIVE_LAW_ICONS.has(file)) {
    return `/ra/assets/laws/${encodeURIComponent(file)}`;
  }
  return `/assets/laws/${encodeURIComponent(file)}`;
}

export function entityIconUrl(
  icon?: { site_path?: string; source?: string } | string | null,
  fallbackDir?: string,
  fallbackKey?: string,
): string {
  if (icon && typeof icon === "object" && icon.site_path) {
    return assetUrl(icon.site_path);
  }
  if (typeof icon === "string" && icon.startsWith("assets/")) {
    return assetUrl(icon);
  }
  if (fallbackDir && fallbackKey) {
    return `/assets/${fallbackDir}/${encodeURIComponent(fallbackKey)}.webp`;
  }
  return "";
}

export function lucideIconUrl(name: string): string {
  return `/assets/lucide/icons/${encodeURIComponent(name)}.svg`;
}
