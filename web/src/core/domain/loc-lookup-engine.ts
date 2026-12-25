import type { EntityColorGroup } from "@/components/EntityPill";
import { isChineseLocale, SUPPORTED_LOCALES } from "@/core/locales-config";
import type { LoadedDataset, Locale, SiteId } from "@/core/types";
import { normalizeChineseScript } from "@/core/zh-search-normalize";

export const LOC_CAT_TOOLTIP = 1 << 0;      // 1: *.tt / *_tt / tooltip
export const LOC_CAT_CONCEPT = 1 << 1;      // 2: concept_*
export const LOC_CAT_CUSTOM_LOC = 1 << 2;   // 4: custom_loc / custom_*
export const LOC_CAT_TRIGGER_EFF = 1 << 3;  // 8: triggers / effects / game_rules
export const LOC_CAT_MODIFIER = 1 << 4;     // 16: modifiers / static_modifiers
export const LOC_CAT_SCRIPT = 1 << 5;       // 32: pdx-loc / script referenced

export type LocCategoryFilter =
  | "all"
  | "tooltip"
  | "concept"
  | "custom_loc"
  | "trigger_effect"
  | "modifier"
  | "script";

export type LocSourceFilter =
  | "all"
  | "vanilla"
  | "vc-added"
  | "vc-override"
  | "ra-trait"
  | "trrr-added";

export type LocSourceKind =
  | "vanilla"
  | "vc-added"
  | "vc-override"
  | "ra-trait"
  | "trrr-added";

export type LocRefKind =
  | "event"
  | "journal"
  | "decision"
  | "law"
  | "amendment"
  | "company"
  | "ideology"
  | "building"
  | "character"
  | "scripted_trigger"
  | "scripted_effect"
  | "scripted_button";

/** Compact tuple stored in `loc-lookup.meta.json`: [key, catMask, sourceFlag, fileIdx, vcFileIdx?] */
export type RawLocMetaTuple = [string, number, number, number] | [string, number, number, number, number];

/** Compact ref tuple stored in `loc-lookup.meta.json`: [refKind, entityKey, siteFlag] */
export type RawLocRefTuple = [LocRefKind, string, number];

export interface LocLookupMetaPayload {
  version: string;
  generatedAt: string;
  totalKeys: number;
  vanillaKeys: number;
  vcAddedKeys: number;
  vcOverrideKeys: number;
  raTraitKeys?: number;
  trrrAddedKeys?: number;
  files: string[];
  entries: RawLocMetaTuple[];
  refs: Record<string, RawLocRefTuple[]>;
}

export interface LocReferenceItem {
  kind: LocRefKind;
  entityKey: string;
  siteId: SiteId;
  routePath: string | null;
  colorGroup: EntityColorGroup;
}

export interface LocEntryRecord {
  key: string;
  catMask: number;
  categories: Exclude<LocCategoryFilter, "all">[];
  source: LocSourceKind;
  sourceFile: string;
  vcSourceFile: string;
  refs: LocReferenceItem[];
}

export interface LocSearchHit {
  entry: LocEntryRecord;
  score: number;
  matchedIn: "key" | "value" | "override";
  matchedLocale?: Locale;
}

export type PdxRawTokenKind = "plain" | "macro" | "bracket" | "color" | "icon" | "newline";

export interface PdxRawToken {
  kind: PdxRawTokenKind;
  text: string;
}

export interface LocQueryState {
  q: string;
  category: LocCategoryFilter;
  source: LocSourceFilter;
  onlyReferenced: boolean;
  compareLocales: Locale[];
  selectedKey: string;
}

const VC_OVERRIDE_LOCALES = new Set<Locale>(["zh-Hans", "zh-Hant", "en"]);

let metaCache: Promise<LocLookupMetaPayload | null> | null = null;
const localeDictCache = new Map<Locale, Promise<Record<string, string>>>();
const vcOverrideCache = new Map<Locale, Promise<Record<string, string>>>();

export function clearLocLookupCachesForTests(): void {
  metaCache = null;
  localeDictCache.clear();
  vcOverrideCache.clear();
}

export async function loadLocLookupMeta(): Promise<LocLookupMetaPayload | null> {
  if (!metaCache) {
    metaCache = fetch("/app/loc-lookup/loc-lookup.meta.json", { cache: "default" })
      .then((res) => (res.ok ? (res.json() as Promise<LocLookupMetaPayload>) : null))
      .catch(() => null);
  }
  return metaCache;
}

export async function loadLocLookupLocale(locale: Locale): Promise<Record<string, string>> {
  let pending = localeDictCache.get(locale);
  if (!pending) {
    pending = fetch(`/app/loc-lookup/loc-lookup.${encodeURIComponent(locale)}.json`, {
      cache: "default",
    })
      .then((res) => (res.ok ? (res.json() as Promise<Record<string, string>>) : {}))
      .catch(() => ({}));
    localeDictCache.set(locale, pending);
  }
  return pending;
}

export async function loadLocLookupVcOverrides(locale: Locale): Promise<Record<string, string>> {
  if (!VC_OVERRIDE_LOCALES.has(locale)) return {};
  let pending = vcOverrideCache.get(locale);
  if (!pending) {
    pending = fetch(
      `/app/loc-lookup/loc-lookup.vc-overrides.${encodeURIComponent(locale)}.json`,
      { cache: "default" },
    )
      .then((res) => (res.ok ? (res.json() as Promise<Record<string, string>>) : {}))
      .catch(() => ({}));
    vcOverrideCache.set(locale, pending);
  }
  return pending;
}

export function resolveLocRefRoute(
  kind: LocRefKind,
  entityKey: string,
): { routePath: string | null; colorGroup: EntityColorGroup } {
  const enc = encodeURIComponent(entityKey);
  switch (kind) {
    case "event":
      return { routePath: `/event/${enc}`, colorGroup: 11 };
    case "journal":
      return { routePath: `/journal/${enc}`, colorGroup: 11 };
    case "decision":
      return { routePath: `/decision/${enc}`, colorGroup: 11 };
    case "law":
      return { routePath: `/law/${enc}`, colorGroup: 4 };
    case "amendment":
      return { routePath: `/law/amendments/${enc}`, colorGroup: 4 };
    case "company":
      return { routePath: `/company/${enc}`, colorGroup: 3 };
    case "ideology":
      return { routePath: `/ideology/${enc}`, colorGroup: 9 };
    case "building":
      return { routePath: `/building/${enc}`, colorGroup: 2 };
    case "character":
      return { routePath: `/character/${enc}`, colorGroup: 6 };
    case "scripted_trigger":
    case "scripted_effect":
    case "scripted_button":
    default:
      return { routePath: null, colorGroup: 11 };
  }
}

export function decodeCategories(mask: number): Exclude<LocCategoryFilter, "all">[] {
  const out: Exclude<LocCategoryFilter, "all">[] = [];
  if (mask & LOC_CAT_TOOLTIP) out.push("tooltip");
  if (mask & LOC_CAT_CONCEPT) out.push("concept");
  if (mask & LOC_CAT_CUSTOM_LOC) out.push("custom_loc");
  if (mask & LOC_CAT_TRIGGER_EFF) out.push("trigger_effect");
  if (mask & LOC_CAT_MODIFIER) out.push("modifier");
  if (mask & LOC_CAT_SCRIPT) out.push("script");
  return out;
}

export function decodeSourceFlag(flag: number): LocSourceKind {
  if (flag === 4) return "trrr-added";
  if (flag === 3) return "ra-trait";
  if (flag === 2) return "vc-override";
  if (flag === 1) return "vc-added";
  return "vanilla";
}

function decodeRefSiteId(siteFlag: number): SiteId {
  if (siteFlag === 1) return "victorian-century";
  if (siteFlag === 3) return "realism-ai";
  if (siteFlag === 4) return "tr-rr-compat";
  return "vic3";
}

export function hydrateLocMetaEntries(payload: LocLookupMetaPayload): LocEntryRecord[] {
  const files = payload.files || [];
  const refs = payload.refs || {};
  return (payload.entries || []).map((tuple) => {
    const key = tuple[0];
    const catMask = tuple[1];
    const sourceFlag = tuple[2];
    const fileIdx = tuple[3];
    const vcFileIdx = tuple.length >= 5 ? tuple[4] ?? -1 : -1;
    const rawRefs = refs[key] || [];
    const hydratedRefs: LocReferenceItem[] = rawRefs.map(([kind, entityKey, siteFlag]) => {
      const resolved = resolveLocRefRoute(kind, entityKey);
      return {
        kind,
        entityKey,
        siteId: decodeRefSiteId(siteFlag),
        routePath: resolved.routePath,
        colorGroup: resolved.colorGroup,
      };
    });
    return {
      key,
      catMask,
      categories: decodeCategories(catMask),
      source: decodeSourceFlag(sourceFlag),
      sourceFile: fileIdx >= 0 ? files[fileIdx] || "" : "",
      vcSourceFile: vcFileIdx >= 0 ? files[vcFileIdx] || "" : "",
      refs: hydratedRefs,
    };
  });
}

/**
 * Dynamically scans already-loaded dataset records (events, journals, decisions, laws, companies)
 * to supplement static reverse references with live in-memory citations.
 */
export function collectRuntimeDatasetRefs(
  dataset: LoadedDataset | null,
  targetKey: string,
): LocReferenceItem[] {
  if (!dataset || !targetKey || targetKey.length < 3) return [];
  const found: LocReferenceItem[] = [];
  const seen = new Set<string>();
  const siteId = dataset.siteId;

  const push = (kind: LocRefKind, entityKey: string) => {
    const sig = `${kind}:${entityKey}`;
    if (seen.has(sig) || found.length >= 16) return;
    seen.add(sig);
    const resolved = resolveLocRefRoute(kind, entityKey);
    found.push({
      kind,
      entityKey,
      siteId,
      routePath: resolved.routePath,
      colorGroup: resolved.colorGroup,
    });
  };

  for (const j of dataset.journalEntries || []) {
    const raw = JSON.stringify(j);
    if (raw.includes(targetKey)) push("journal", String(j.id || j.script_key || j.key || ""));
  }
  for (const d of dataset.decisions || []) {
    const raw = JSON.stringify(d);
    if (raw.includes(targetKey)) push("decision", String(d.id || d.script_key || d.key || ""));
  }
  const evList = dataset.events?.length ? dataset.events : dataset.contentEvents || [];
  for (const ev of evList) {
    const raw = JSON.stringify(ev);
    if (raw.includes(targetKey)) push("event", String(ev.key || ev.id || ""));
  }
  for (const c of dataset.companies || []) {
    if (
      c.possible_raw?.includes(targetKey) ||
      c.potential_raw?.includes(targetKey) ||
      c.attainable_raw?.includes(targetKey)
    ) {
      push("company", c.key);
    }
  }
  return found;
}

const RAW_TOKEN_RE = /(\$[A-Za-z0-9_.\-'|]+\$|\[[^\]]+\]|@[A-Za-z0-9_]+!|#!|#[A-Za-z0-9_;:]+|\\n)/g;

/**
 * Splits a raw Paradox localization string into syntax-highlighted tokens
 * while preserving every single character of the original text.
 */
export function tokenizeRawPdxText(raw: string): PdxRawToken[] {
  if (!raw) return [];
  const parts = raw.split(RAW_TOKEN_RE);
  const tokens: PdxRawToken[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (!part) continue;
    if (i % 2 === 0) {
      tokens.push({ kind: "plain", text: part });
      continue;
    }
    if (part === "\\n") {
      tokens.push({ kind: "newline", text: part });
    } else if (part.startsWith("$") && part.endsWith("$")) {
      tokens.push({ kind: "macro", text: part });
    } else if (part.startsWith("[") && part.endsWith("]")) {
      tokens.push({ kind: "bracket", text: part });
    } else if (part.startsWith("@") && part.endsWith("!")) {
      tokens.push({ kind: "icon", text: part });
    } else if (part.startsWith("#")) {
      tokens.push({ kind: "color", text: part });
    } else {
      tokens.push({ kind: "plain", text: part });
    }
  }
  return tokens;
}

const STATIC_SCRIPT_VALUES: Readonly<Record<string, string>> = {
  very_small_radicals: "1%",
  small_radicals: "2%",
  medium_radicals: "5%",
  large_radicals: "10%",
  very_large_radicals: "20%",
  very_small_loyalists: "1%",
  small_loyalists: "2%",
  medium_loyalists: "5%",
  large_loyalists: "10%",
  very_large_loyalists: "20%",
  EFFECT_LIST_BULLET: "• ",
  TOOLTIP_DELIMITER: "\n",
  TAB: "  ",
};

const ENGINE_PARAM_LABELS: Readonly<Record<string, { zh: string; zhHant: string; en: string }>> = {
  NUM: { zh: "〈数值〉", zhHant: "〈數值〉", en: "<Number>" },
  COMPARATOR: { zh: "〈比较条件〉", zhHant: "〈比較條件〉", en: "<Comparator>" },
  CURRENT_VALUE: { zh: "〈当前值〉", zhHant: "〈當前值〉", en: "<Current Value>" },
  TARGET_VALUE: { zh: "〈目标值〉", zhHant: "〈目標值〉", en: "<Target Value>" },
  VALUE: { zh: "〈数值〉", zhHant: "〈數值〉", en: "<Value>" },
  FILTER: { zh: "〈筛选条件〉", zhHant: "〈篩選條件〉", en: "<Filter>" },
  PARAMETERS: { zh: "〈参数〉", zhHant: "〈參數〉", en: "<Parameters>" },
  TAG: { zh: "〈国家〉", zhHant: "〈國家〉", en: "<Country>" },
  EFFECT: { zh: "〈效果〉", zhHant: "〈效果〉", en: "<Effect>" },
  ADJECTIVE: { zh: "〈国家形容词〉", zhHant: "〈國家形容詞〉", en: "<Adjective>" },
  GOODS_NAME: { zh: "〈商品〉", zhHant: "〈商品〉", en: "<Good>" },
  LEVEL: { zh: "〈等级〉", zhHant: "〈等級〉", en: "<Level>" },
  DATE: { zh: "〈日期〉", zhHant: "〈日期〉", en: "<Date>" },
};

/**
 * Extracts an indexed nested localization key from a raw token so users can click
 * `$macro$`, `[concept_xxx]`, `[Concept('concept_xxx', ...)]`, or `[GetX('key').GetName]`
 * to jump directly to its definition.
 */
export function extractNestedLookupKey(
  token: PdxRawToken,
  knownKeys: ReadonlySet<string>,
): string | null {
  if (token.kind === "macro") {
    const inner = token.text.slice(1, -1).split("|")[0].trim();
    if (knownKeys.has(inner)) return inner;
    if (inner.endsWith("_no_icon")) {
      const base = inner.slice(0, -"_no_icon".length);
      if (knownKeys.has(base)) return base;
    }
    return null;
  }
  if (token.kind === "bracket") {
    const conceptDirect = /^\[(concept_[A-Za-z0-9_]+)\]$/.exec(token.text);
    if (conceptDirect && knownKeys.has(conceptDirect[1])) return conceptDirect[1];
    const conceptCall = /^\[Concept\(\s*['"]([A-Za-z0-9_]+)['"]/.exec(token.text);
    if (conceptCall && knownKeys.has(conceptCall[1])) return conceptCall[1];
    const getterCall = /^\[Get[A-Za-z]+\(\s*['"]([A-Za-z0-9_.\-]+)['"]/.exec(token.text);
    if (getterCall) {
      const k = getterCall[1];
      if (knownKeys.has(k)) return k;
      if (knownKeys.has(`modifier_${k}`)) return `modifier_${k}`;
      if (knownKeys.has(`geographic_region_${k}`)) return `geographic_region_${k}`;
    }
  }
  return null;
}

/**
 * Generates standard Paradox `.yml` localization snippet(s) for Mod authors & translators.
 * Supports optional override dictionary when exporting in VC Override mode.
 */
export function formatParadoxYmlSnippet(
  key: string,
  compareLocales: Locale[],
  dictsByLocale: Partial<Record<Locale, Record<string, string>>>,
  overridesByLocale?: Partial<Record<Locale, Record<string, string>>>,
  preferOverride = false,
): string {
  const lines: string[] = [];
  for (const loc of compareLocales) {
    const ovVal = preferOverride ? overridesByLocale?.[loc]?.[key] : undefined;
    const val = ovVal ?? dictsByLocale[loc]?.[key];
    if (val === undefined) continue;
    const escaped = val.replace(/"/g, '\\"');
    lines.push(`# ${loc}${ovVal !== undefined ? " (VC Override)" : ""}`);
    lines.push(` ${key}:0 "${escaped}"`);
  }
  return lines.join("\n");
}

const SCOPE_LABELS: Readonly<
  Record<
    string,
    { zh: string; zhHant: string; en: string; de: string; ja: string; ko: string; ru: string; fr: string; es: string; pl: string; ptBR: string; tr: string }
  >
> = {
  ig: {
    zh: "目标利益集团", zhHant: "目標利益集團", en: "Interest Group", de: "Interessengruppe",
    ja: "対象利益集団", ko: "대상 이해집단", ru: "Заинтересованная группа", fr: "Groupe d'intérêt",
    es: "Grupo de interés", pl: "Grupa interesu", ptBR: "Grupo de Interesse", tr: "Çıkar Grubu",
  },
  country: {
    zh: "目标国家", zhHant: "目標國家", en: "Country", de: "Land",
    ja: "対象国家", ko: "대상 국가", ru: "Страна", fr: "Pays",
    es: "País", pl: "Kraj", ptBR: "País", tr: "Ülke",
  },
  state: {
    zh: "目标地区", zhHant: "目標地區", en: "State", de: "Staat",
    ja: "対象州", ko: "대상 주", ru: "Область", fr: "État",
    es: "Estado", pl: "Region", ptBR: "Estado", tr: "Eyalet",
  },
  character: {
    zh: "目标角色", zhHant: "目標角色", en: "Character", de: "Charakter",
    ja: "対象人物", ko: "대상 인물", ru: "Персонаж", fr: "Personnage",
    es: "Personaje", pl: "Postać", ptBR: "Personagem", tr: "Karakter",
  },
  culture: {
    zh: "目标文化", zhHant: "目標文化", en: "Culture", de: "Kultur",
    ja: "対象文化", ko: "대상 문화", ru: "Культура", fr: "Culture",
    es: "Cultura", pl: "Kultura", ptBR: "Cultura", tr: "Kültür",
  },
  religion: {
    zh: "目标宗教", zhHant: "目標宗教", en: "Religion", de: "Religion",
    ja: "対象宗教", ko: "대상 종교", ru: "Религия", fr: "Religion",
    es: "Religión", pl: "Religia", ptBR: "Religião", tr: "Din",
  },
  law: {
    zh: "目标法律", zhHant: "目標法律", en: "Law", de: "Gesetz",
    ja: "対象法律", ko: "대상 법률", ru: "Закон", fr: "Loi",
    es: "Ley", pl: "Prawo", ptBR: "Lei", tr: "Yasa",
  },
  building: {
    zh: "目标建筑", zhHant: "目標建築", en: "Building", de: "Gebäude",
    ja: "対象建造物", ko: "대상 건물", ru: "Сооружение", fr: "Bâtiment",
    es: "Edificio", pl: "Budynek", ptBR: "Edifício", tr: "Bina",
  },
  company: {
    zh: "目标公司", zhHant: "目標公司", en: "Company", de: "Unternehmen",
    ja: "対象企業", ko: "대상 기업", ru: "Компания", fr: "Entreprise",
    es: "Empresa", pl: "Firma", ptBR: "Empresa", tr: "Şirket",
  },
  movement: {
    zh: "目标政治运动", zhHant: "目標政治運動", en: "Political Movement", de: "Politische Bewegung",
    ja: "対象政治運動", ko: "대상 정치 운동", ru: "Политическое движение", fr: "Mouvement politique",
    es: "Movimiento político", pl: "Ruch polityczny", ptBR: "Movimento Político", tr: "Siyasi Hareket",
  },
};

function scopePlaceholder(kind: keyof typeof SCOPE_LABELS, locale: Locale): string {
  const row = SCOPE_LABELS[kind];
  const mapKey =
    locale === "zh-Hans"
      ? "zh"
      : locale === "zh-Hant"
        ? "zhHant"
        : locale === "pt-BR"
          ? "ptBR"
          : (locale as keyof typeof row);
  const label = row[mapKey] || row.en;
  return isChineseLocale(locale) ? `〈${label}〉` : `<${label}>`;
}

function resolveMacroKey(
  key: string,
  dict: Readonly<Record<string, string>>,
  locale: Locale,
  depth: number,
  visited: ReadonlySet<string>,
): string {
  if (visited.has(key)) return key;
  const nextVisited = new Set(visited);
  nextVisited.add(key);

  if (dict[key]) return cleanPdxLocText(dict[key], dict, locale, depth + 1, nextVisited);
  if (key.endsWith("_no_icon")) {
    const base = key.slice(0, -"_no_icon".length);
    if (dict[base] && !visited.has(base)) {
      return cleanPdxLocText(dict[base], dict, locale, depth + 1, nextVisited);
    }
  }
  if (dict[`modifier_${key}`] && !visited.has(`modifier_${key}`)) {
    return cleanPdxLocText(dict[`modifier_${key}`], dict, locale, depth + 1, nextVisited);
  }
  if (dict[`geographic_region_${key}`] && !visited.has(`geographic_region_${key}`)) {
    return cleanPdxLocText(dict[`geographic_region_${key}`], dict, locale, depth + 1, nextVisited);
  }
  if (STATIC_SCRIPT_VALUES[key] !== undefined) return STATIC_SCRIPT_VALUES[key];
  const param = ENGINE_PARAM_LABELS[key];
  if (param) {
    return locale === "zh-Hans" ? param.zh : locale === "zh-Hant" ? param.zhHant : param.en;
  }
  return key;
}

/**
 * Produces human-readable cleaned text from raw Paradox localization:
 * expands `$macro$` recursively with cycle detection (up to depth 5, including `*_no_icon` & engine params),
 * resolves `[Concept('id', 'label')|fmt]`, `[concept_x]`, `[SelectLocalization(...)]`,
 * `[GetStaticModifier(...)]`, `[GetGeographicRegion(...)]`, `[GetDefine(...)]`,
 * `[GetPlayer.GetCustom(...)]`, German `GetAltName(...)` inflections, and strips `#color` / `@icon!`.
 */
export function cleanPdxLocText(
  raw: string,
  dict: Readonly<Record<string, string>>,
  locale: Locale,
  depth = 0,
  visited: ReadonlySet<string> = new Set(),
): string {
  if (!raw) return "";
  let out = String(raw);
  const isZh = isChineseLocale(locale);

  // Strip invisible engine tooltip tag hooks (e.g. [GetPlayer.GetTooltipTag])
  out = out.replace(/\[[^\]]*\.GetTooltipTag[^\]]*\]/g, "");

  if (depth < 5) {
    out = out.replace(/\$([A-Za-z0-9_.\-']+)(?:\|[^$]*)?\$/g, (_all, key: string) =>
      resolveMacroKey(key, dict, locale, depth, visited),
    );
    // [Concept('concept_foo', 'Visible Text')|l] (handles German/French format suffixes like |l)
    out = out.replace(
      /\[Concept\(\s*['"][^'"]*['"]\s*,\s*['"]([^'"]*)['"]\s*\)(?:\|[^\]]*)?\]/gi,
      (_all, label: string) => cleanPdxLocText(label, dict, locale, depth + 1, visited),
    );
    out = out.replace(
      /\[Concept\(\s*['"]([A-Za-z0-9_]+)['"]\s*\)(?:\|[^\]]*)?\]/gi,
      (_all, key: string) => resolveMacroKey(key, dict, locale, depth, visited),
    );
    out = out.replace(
      /\[(concept_[A-Za-z0-9_]+)(?:\|[^\]]*)?\]/g,
      (_all, key: string) => resolveMacroKey(key, dict, locale, depth, visited),
    );
    out = out.replace(
      /\[SelectLocalization\(\s*[^,\]]+\s*,\s*['"]([A-Za-z0-9_.\-]+)['"]\s*,\s*['"]([A-Za-z0-9_.\-]+)['"]\s*\)(?:\|[^\]]*)?\]/g,
      (_all, keyA: string, keyB: string) => {
        if (dict[keyA]) return cleanPdxLocText(dict[keyA], dict, locale, depth + 1, visited);
        if (dict[keyB]) return cleanPdxLocText(dict[keyB], dict, locale, depth + 1, visited);
        return keyA;
      },
    );
    out = out.replace(
      /\[Get[A-Za-z]+\(\s*['"]([A-Za-z0-9_.\-]+)['"][^)]*\)\.Get(?:Name|Adjective|AltName)[A-Za-z]*(?:\([^)]*\))?(?:\|[^\]]*)?\]/g,
      (_all, key: string) => resolveMacroKey(key, dict, locale, depth, visited),
    );
    out = out.replace(/\[[^\]]*\.ScriptValue\(\s*['"]([A-Za-z0-9_]+)['"]\s*\)[^\]]*\]/g, (all, svKey: string) =>
      STATIC_SCRIPT_VALUES[svKey] || all,
    );
  }

  // Humanize common dynamic scope / custom_loc / define expressions consistently
  out = out
    .replace(
      /\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry|COUNTRY|Country|TARGET_COUNTRY)\.GetCapital\.GetName[^\]]*\]/g,
      isZh ? "〈首都〉" : "<Capital>",
    )
    .replace(
      /\[GetDefine\(\s*['"][^'"]+['"]\s*,\s*['"]([A-Za-z0-9_]+)['"]\s*\)[^\]]*\]/g,
      (_all, defKey: string) => (isZh ? `〈常量:${defKey}〉` : `<Define:${defKey}>`),
    )
    .replace(
      /\[[^\]]*\.GetCustom\(\s*['"]([A-Za-z0-9_]+)['"]\s*\)[^\]]*\]/g,
      () => (isZh ? "〈动态文本〉" : "<Dynamic Text>"),
    )
    .replace(/\[SCOPE\.(?:gs|s)InterestGroup\([^)]*\)\.Get(?:Name|AltName)[^\]]*\]/g, scopePlaceholder("ig", locale))
    .replace(
      /\[(?:SCOPE\.sCountry\([^)]*\)|ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry|COUNTRY|Country|TARGET_COUNTRY|GetPlayer)\.(?:GetName|GetAdjective|GetAltName)[^\]]*\]/g,
      scopePlaceholder("country", locale),
    )
    .replace(
      /\[(?:SCOPE\.sState(?:Region)?\([^)]*\)|THIS\.GetState(?:Region)?|STATE|State)\.Get(?:Name|AltName)[^\]]*\]/g,
      scopePlaceholder("state", locale),
    )
    .replace(/\[(?:SCOPE\.sCharacter\([^)]*\)|CHARACTER|Character)\.Get[^\]]*\]/g, scopePlaceholder("character", locale))
    .replace(/\[(?:SCOPE\.sCulture\([^)]*\)|CULTURE|Culture)\.Get(?:Name|AltName)[^\]]*\]/g, scopePlaceholder("culture", locale))
    .replace(/\[(?:SCOPE\.sReligion\([^)]*\)|RELIGION|Religion)\.Get(?:Name|AltName)[^\]]*\]/g, scopePlaceholder("religion", locale))
    .replace(/\[(?:SCOPE\.sLaw\([^)]*\)|LAW|Law)\.Get(?:Name|AltName)[^\]]*\]/g, scopePlaceholder("law", locale))
    .replace(/\[(?:SCOPE\.sBuilding\([^)]*\)|BUILDING|Building)\.Get(?:Name|AltName)[^\]]*\]/g, scopePlaceholder("building", locale))
    .replace(/\[(?:SCOPE\.sCompany\([^)]*\)|COMPANY|Company)\.Get(?:Name|AltName)[^\]]*\]/g, scopePlaceholder("company", locale))
    .replace(
      /\[(?:SCOPE\.sPoliticalMovement\([^)]*\)|POLITICAL_MOVEMENT)\.Get(?:Name|AltName)[^\]]*\]/g,
      scopePlaceholder("movement", locale),
    );

  // Strip Jomini formatting tags & icons
  out = out
    .replace(/@[A-Za-z0-9_]+!\[Nbsp\]/gi, "")
    .replace(/\[Nbsp\]/gi, " ")
    .replace(/@[A-Za-z0-9_]+!/g, "");

  while (out.includes("#!")) out = out.replace(/#!/g, "");
  out = out.replace(/#(?:[^\s#\[]|\[[^\]]*\])+\s?/g, "");
  while (out.includes("#!")) out = out.replace(/#!/g, "");

  // Deduplicate accidental macro-expansion artifacts like "持续持续时间"
  out = out.replace(/持续持续时间/g, "持续时间").replace(/持續持續時間/g, "持續時間");

  return out
    .replace(/\\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .trim();
}

export function getDefaultCompareLocales(activeLocale: Locale): Locale[] {
  if (activeLocale === "en") return ["en", "zh-Hans"];
  return [activeLocale, "en"];
}

export function normalizeCompareLocales(raw: string | null, activeLocale: Locale): Locale[] {
  if (!raw) return getDefaultCompareLocales(activeLocale);
  const valid = new Set<string>(SUPPORTED_LOCALES);
  const picked: Locale[] = [];
  for (const part of raw.split(",")) {
    const code = part.trim() as Locale;
    if (valid.has(code) && !picked.includes(code)) {
      picked.push(code);
    }
    if (picked.length >= 4) break;
  }
  return picked.length >= 1 ? picked : getDefaultCompareLocales(activeLocale);
}

export function getDefaultLocSource(siteId: SiteId): LocSourceFilter {
  if (siteId === "victorian-century") return "all";
  if (siteId === "realism-ai") return "ra-trait";
  if (siteId === "tr-rr-compat") return "trrr-added";
  return "vanilla";
}

export function parseLocQuery(
  query: URLSearchParams,
  activeLocale: Locale,
  siteId: SiteId = "vic3",
): LocQueryState {
  const rawCat = query.get("cat") as LocCategoryFilter | null;
  const validCats: LocCategoryFilter[] = [
    "all",
    "tooltip",
    "concept",
    "custom_loc",
    "trigger_effect",
    "modifier",
    "script",
  ];
  const category: LocCategoryFilter = rawCat && validCats.includes(rawCat) ? rawCat : "all";

  const rawSrc = query.get("src") as LocSourceFilter | null;
  const validSrcs: LocSourceFilter[] = [
    "all",
    "vanilla",
    "vc-added",
    "vc-override",
    "ra-trait",
    "trrr-added",
  ];
  const source: LocSourceFilter =
    rawSrc && validSrcs.includes(rawSrc) ? rawSrc : getDefaultLocSource(siteId);

  return {
    q: query.get("q") || "",
    category,
    source,
    onlyReferenced: query.get("refs") === "1",
    compareLocales: normalizeCompareLocales(query.get("langs"), activeLocale),
    selectedKey: query.get("key") || "",
  };
}

export function serializeLocQuery(
  state: LocQueryState,
  activeLocale: Locale,
  siteId: SiteId = "vic3",
): URLSearchParams {
  const params = new URLSearchParams();
  if (state.q.trim()) params.set("q", state.q.trim());
  if (state.category !== "all") params.set("cat", state.category);
  if (state.source !== getDefaultLocSource(siteId)) params.set("src", state.source);
  if (state.onlyReferenced) params.set("refs", "1");
  const defaultLangs = getDefaultCompareLocales(activeLocale).join(",");
  const curLangs = state.compareLocales.join(",");
  if (curLangs && curLangs !== defaultLangs) params.set("langs", curLangs);
  if (state.selectedKey) params.set("key", state.selectedKey);
  return params;
}

function matchesCategory(mask: number, category: LocCategoryFilter): boolean {
  switch (category) {
    case "all":
      return true;
    case "tooltip":
      return Boolean(mask & LOC_CAT_TOOLTIP);
    case "concept":
      return Boolean(mask & LOC_CAT_CONCEPT);
    case "custom_loc":
      return Boolean(mask & LOC_CAT_CUSTOM_LOC);
    case "trigger_effect":
      return Boolean(mask & LOC_CAT_TRIGGER_EFF);
    case "modifier":
      return Boolean(mask & LOC_CAT_MODIFIER);
    case "script":
      return Boolean(mask & LOC_CAT_SCRIPT);
    default:
      return true;
  }
}

/**
 * Parses space-separated search terms while preserving quoted `"exact phrases"`.
 */
function parseSearchTerms(raw: string): string[] {
  const terms: string[] = [];
  const re = /"([^"]+)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    const t = (m[1] || m[2] || "").trim().toLowerCase();
    if (t) terms.push(t);
  }
  return terms;
}

/**
 * Weak-cached lazy light-expansion index per locale dictionary:
 * expands `[concept_*]`, `[Concept('k', 'disp')]`, and `$macro$` once per loaded dictionary
 * so BOTH single-word and multi-word reverse searches find hidden concepts/macros in ~10ms with 0 extra bundle size.
 */
const expandedSearchIndexCache = new WeakMap<Record<string, string>, Map<string, string>>();

function lightExpandForSearch(raw: string, dict: Record<string, string>, isZh: boolean): string {
  let out = raw;
  // 1. [Concept('concept_x', 'display text')] -> display text (with inner $macro$ expanded)
  if (out.includes("Concept(")) {
    out = out.replace(/\[Concept\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\)\]/gi, (_m, cKey: string, disp: string) => {
      const cName = dict[cKey] || "";
      const expDisp = disp.replace(/\$([A-Za-z0-9_.\-']+)(?:\|[^$]*)?\$/g, (_x, mk: string) => dict[mk] || dict[mk.replace(/_no_icon$/, "")] || "");
      return `${expDisp} ${cName}`.trim();
    });
  }
  // 2. [concept_xxx] -> localized concept label
  if (out.includes("[concept_")) {
    out = out.replace(/\[(concept_[A-Za-z0-9_]+)(?:\|[^\]]*)?\]/g, (_m, cKey: string) => dict[cKey] || cKey);
  }
  // 3. $macro$ -> localized macro value
  if (out.includes("$")) {
    out = out.replace(/\$([A-Za-z0-9_.\-']+)(?:\|[^$]*)?\$/g, (_m, mk: string) => {
      const val = dict[mk] || (mk.endsWith("_no_icon") ? dict[mk.slice(0, -8)] : undefined);
      return val || mk;
    });
  }
  // 4. Strip color/icon markup
  out = out.replace(/@[A-Za-z0-9_]+!/g, "").replace(/#!|#[A-Za-z0-9_;:]+/g, "").toLowerCase();
  return isZh ? normalizeChineseScript(out) : out;
}

function getExpandedSearchMap(dict: Record<string, string>, locale: Locale): Map<string, string> {
  let map = expandedSearchIndexCache.get(dict);
  if (map) return map;
  const isZh = isChineseLocale(locale);
  map = new Map<string, string>();
  for (const [k, raw] of Object.entries(dict)) {
    if (!raw || (!raw.includes("[") && !raw.includes("$") && !raw.includes("#"))) continue;
    map.set(k, lightExpandForSearch(raw, dict, isZh));
  }
  expandedSearchIndexCache.set(dict, map);
  return map;
}

/**
 * Dual-mode search: matches Paradox localization keys (exact / prefix / contains / fuzzy tokens)
 * AND reverse-searches translated text across loaded locales + VC overrides, including
 * single-word & multi-keyword concept/macro-expanded matching (e.g. `政治运动` or `激进 利益集团`)
 * and quoted exact phrases.
 */
export function searchLocEntries(params: {
  entries: LocEntryRecord[];
  query: string;
  category: LocCategoryFilter;
  source: LocSourceFilter;
  onlyReferenced: boolean;
  searchLocales: Locale[];
  dictsByLocale: Partial<Record<Locale, Record<string, string>>>;
  overridesByLocale: Partial<Record<Locale, Record<string, string>>>;
  limit?: number;
}): { totalMatches: number; hits: LocSearchHit[] } {
  const {
    entries,
    query,
    category,
    source,
    onlyReferenced,
    searchLocales,
    dictsByLocale,
    overridesByLocale,
    limit = 120,
  } = params;

  const trimmed = query.trim();
  const isQuotedExact = trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 3;
  const effectivePhrase = isQuotedExact ? trimmed.slice(1, -1).trim() : trimmed;
  const lower = effectivePhrase.toLowerCase();
  const normZhQuery = normalizeChineseScript(lower);
  const terms = isQuotedExact ? [lower] : parseSearchTerms(trimmed);
  const normZhTerms = terms.map((t) => normalizeChineseScript(t));
  const keyTokens = lower.split(/[\s._-]+/).filter((t) => t.length >= 2);
  const hits: LocSearchHit[] = [];

  // Pre-warm lazy expanded-text search index per active search locale when a query is present
  const expandedByLocale = new Map<Locale, Map<string, string>>();
  if (trimmed) {
    for (const loc of searchLocales) {
      const dict = dictsByLocale[loc];
      if (dict) expandedByLocale.set(loc, getExpandedSearchMap(dict, loc));
    }
  }

  for (const entry of entries) {
    if (!matchesCategory(entry.catMask, category)) continue;
    if (source === "vanilla") {
      if (entry.source !== "vanilla" && entry.source !== "vc-override") continue;
    } else if (source !== "all" && entry.source !== source) {
      continue;
    }
    if (onlyReferenced && entry.refs.length === 0) continue;

    if (!trimmed) {
      // Curated empty-search ranking: prioritize high-citation tooltips & core concepts
      // instead of obscure numeric-prefixed keys like `1_percent_of_pops_...`
      const refBoost = Math.min(entry.refs.length, 12) * 18;
      const numericPenalty = /^\d/.test(entry.key) ? -30 : 0;
      const baseScore =
        (source === "vc-override" && entry.source === "vc-override" ? 160 : 0) +
        refBoost +
        (entry.catMask & LOC_CAT_TOOLTIP ? 45 : 0) +
        (entry.catMask & LOC_CAT_CONCEPT ? 35 : 0) +
        numericPenalty;
      hits.push({ entry, score: baseScore, matchedIn: "key" });
      continue;
    }

    const keyLower = entry.key.toLowerCase();
    let bestScore = 0;
    let matchedIn: "key" | "value" | "override" = "key";
    let matchedLocale: Locale | undefined;

    if (keyLower === lower) {
      bestScore = 1000;
    } else if (keyLower.startsWith(lower)) {
      bestScore = 760;
    } else if (keyLower.includes(lower)) {
      bestScore = 480;
    } else if (keyTokens.length >= 2 && keyTokens.every((tk) => keyLower.includes(tk))) {
      bestScore = 300;
    }

    if (bestScore < 900) {
      for (const loc of searchLocales) {
        const isZh = isChineseLocale(loc);
        const needle = isZh ? normZhQuery : lower;
        const termList = isZh ? normZhTerms : terms;
        const dict = dictsByLocale[loc];
        const rawVal = dict?.[entry.key];
        if (rawVal) {
          const valLower = rawVal.toLowerCase();
          const valNorm = isZh ? normalizeChineseScript(valLower) : valLower;
          if (valNorm === needle) {
            if (680 > bestScore) {
              bestScore = 680;
              matchedIn = "value";
              matchedLocale = loc;
            }
          } else if (valNorm.includes(needle)) {
            if (380 > bestScore) {
              bestScore = 380;
              matchedIn = "value";
              matchedLocale = loc;
            }
          } else if (termList.length >= 2 && termList.every((tk) => valNorm.includes(tk) || keyLower.includes(tk))) {
            if (310 > bestScore) {
              bestScore = 310;
              matchedIn = "value";
              matchedLocale = loc;
            }
          } else {
            // Check concept/macro-expanded text index (covers both single-word and multi-word matches!)
            const expNorm = expandedByLocale.get(loc)?.get(entry.key);
            if (expNorm) {
              if (expNorm.includes(needle)) {
                if (340 > bestScore) {
                  bestScore = 340;
                  matchedIn = "value";
                  matchedLocale = loc;
                }
              } else if (
                termList.length >= 2 &&
                termList.every((tk) => expNorm.includes(tk) || keyLower.includes(tk))
              ) {
                if (295 > bestScore) {
                  bestScore = 295;
                  matchedIn = "value";
                  matchedLocale = loc;
                }
              }
            }
          }
        }
        if (source !== "vanilla") {
          const ovVal = overridesByLocale[loc]?.[entry.key];
          if (ovVal) {
            const ovLower = ovVal.toLowerCase();
            const ovNorm = isZh ? normalizeChineseScript(ovLower) : ovLower;
            const matchedOv =
              ovNorm.includes(needle) ||
              (termList.length >= 2 && termList.every((tk) => ovNorm.includes(tk) || keyLower.includes(tk)));
            if (matchedOv && 400 > bestScore) {
              bestScore = 400;
              matchedIn = "override";
              matchedLocale = loc;
            }
          }
        }
      }
    }

    if (bestScore > 0) {
      const bonus = (entry.refs.length > 0 ? 15 : 0) + (entry.catMask & LOC_CAT_TOOLTIP ? 10 : 0);
      hits.push({ entry, score: bestScore + bonus, matchedIn, matchedLocale });
    }
  }

  hits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.entry.key.localeCompare(b.entry.key);
  });

  return {
    totalMatches: hits.length,
    hits: hits.slice(0, limit),
  };
}
