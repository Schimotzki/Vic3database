import { isChineseLocale } from "@/core/locales-config";
import { fileBaseName, localizedCompare, translate, type I18nRuntime, tLocale } from "@/core/i18n";
import { OFFICIAL_CONCEPT_LABELS } from "@/core/domain/society-official-concepts";
import { OFFICIAL_CUSTOM_LOC_MAP } from "@/core/domain/society-official-custom-loc";
import { normalizeModChange } from "@/core/site-manifest";
import type {
  CountryRecord,
  DecisionRecord,
  EventRecord,
  JournalEntryRecord,
  Locale,
  ModChangeInfo,
  SiteId,
  StateRegionRecord,
} from "@/core/types";

export type SocietyBoardTab = "journal" | "event" | "decision";

export interface ParsedSocietyRoute {
  tab: SocietyBoardTab;
  itemId: string;
}

export function parseSocietyRoute(routePath: string): ParsedSocietyRoute {
  const parts = routePath
    .replace(/^\/+|\/+$/g, "")
    .split("/")
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    });
  const isContentAlias = parts[0] === "content";
  const head = (isContentAlias ? parts[1] : parts[0]) || "journal";
  const tab: SocietyBoardTab =
    head === "event" ? "event" : head === "decision" ? "decision" : "journal";
  const idStart = isContentAlias ? 2 : 1;
  const itemId = parts.length > idStart ? parts.slice(idStart).join("/") : "";
  return { tab, itemId };
}

// ============================================================================
// 1. Dynamic Content Text & Official Vic3 Markup Cleaning
// ============================================================================

const CONTENT_DYNAMIC_ENTITY_LABELS: Readonly<Record<string, string>> = {
  Character: "相关人物",
  Company: "相关公司",
  Country: "相关国家",
  Culture: "相关文化",
  GeographicRegion: "相关地理区域",
  Goods: "相关商品",
  InterestGroup: "相关利益集团",
  Law: "相关法律",
  Party: "相关政党",
  PoliticalLobby: "相关游说团",
  PoliticalMovement: "相关政治运动",
  State: "相关地区",
  StrategicRegion: "相关战略区域",
};

const CONTENT_DYNAMIC_NAMED_LABELS: Readonly<Record<string, string>> = {
  geographic_region_angola: "安哥拉地区",
  geographic_region_iberia_old: "伊比利亚旧王冠地区",
  geographic_region_mozambique: "莫桑比克地区",
  coal_scope: "煤炭",
  iron_scope: "铁",
  sulfur_scope: "硫磺",
  lead_scope: "铅",
  oil_scope: "石油",
  rubber_scope: "橡胶",
  silk_scope: "丝绸",
  coffee_scope: "咖啡",
};

const CONTENT_DYNAMIC_ENGLISH_LABELS: Readonly<Record<string, string>> = {
  当前国家: "current country",
  统治者头衔: "ruler title",
  宗主国统治者头衔: "overlord ruler title",
  继承人头衔: "heir title",
  统治者姓名: "ruler name",
  统治者名: "ruler first name",
  统治者姓氏: "ruler family name",
  继承人姓名: "heir name",
  继承人名: "heir first name",
  继承人姓氏: "heir family name",
  统治者: "ruler",
  相关人物: "relevant character",
  相关人物头衔: "relevant character title",
  相关人物姓名: "relevant character name",
  相关人物名字: "relevant character first name",
  相关人物姓氏: "relevant character family name",
  当前政体: "current government",
  首都城市: "capital city",
  相关城市: "relevant city",
  相关地区: "relevant state",
  当前法律: "current law",
  相关法律: "relevant law",
  相关利益集团: "relevant interest group",
  相关政党: "relevant party",
  相关游说团: "relevant lobby",
  相关政治运动: "relevant political movement",
  相关公司: "relevant company",
  相关文化: "relevant culture",
  相关国家: "relevant country",
  相关战略区域: "relevant strategic region",
  相关地理区域: "relevant geographic region",
  相关商品: "relevant good",
  当前年份: "current year",
  "他/她": "he/she",
  "他/她的": "his/her",
  动态称谓: "dynamic title",
  动态文案: "dynamic text",
  当前数值: "current value",
  动态内容: "dynamic content",
  安哥拉地区: "Angola region",
  伊比利亚旧王冠地区: "old Iberian crown region",
  莫桑比克地区: "Mozambique region",
  煤炭: "coal",
  铁: "iron",
  硫磺: "sulfur",
  铅: "lead",
  石油: "oil",
  橡胶: "rubber",
  丝绸: "silk",
  咖啡: "coffee",
};

function localizedDynamicLabel(zhLabel: string, locale: Locale): string {
  if (!isChineseLocale(locale)) {
    return CONTENT_DYNAMIC_ENGLISH_LABELS[zhLabel] || "dynamic content";
  }
  return zhLabel;
}

export function resolveDynamicExpressionLabel(
  expression: string,
  locale: Locale,
  dataMessages?: Readonly<Record<string, string>>,
): string {
  const source = String(expression || "");

  const lookupMsg = (candidates: string[]): string => {
    if (!dataMessages) return "";
    for (const key of candidates) {
      const val = dataMessages[key];
      if (val) return val.replace(/@[a-zA-Z0-9_]+!/g, "").trim();
    }
    return "";
  };

  // 1. Static entity lookup expressions (e.g. GetIdeology('ideology_utilitarian_leader').GetName)
  const staticEntityMatch = source.match(
    /\bGet(Ideology|LawType|Goods|Culture|Religion|Technology)\(\s*'([^']+)'\s*\)/,
  );
  if (staticEntityMatch) {
    const kind = staticEntityMatch[1];
    const key = staticEntityMatch[2];
    const prefixMap: Record<string, string> = {
      Ideology: "ideology",
      LawType: "law",
      Goods: "goods",
      Culture: "culture",
      Religion: "religion",
      Technology: "technology",
    };
    const pfx = prefixMap[kind];
    const hit = lookupMsg([`${pfx}:${key}.name`, key, `${pfx}_${key}`]);
    if (hit) {
      if (kind === "Ideology" && /_leader$/i.test(key)) {
        return tLocale(locale, "v2.ui.8bcc3324", "{v0} character", { v0: hit });
      }
      return hit;
    }
  }

  // 2. Named dynamic party scope (e.g. SCOPE.sParty('sps_agrarian_party').GetName -> party_agrarian)
  const sPartyMatch = source.match(/\bsParty\(\s*'([^']+)'\s*\)/);
  if (sPartyMatch) {
    const rawParty = sPartyMatch[1];
    const stem = rawParty.replace(/^(?:sps_|party_)/, "").replace(/_party$/, "");
    const hit = lookupMsg([
      `party:${rawParty}.name`,
      `party:party_${stem}.name`,
      `party:${stem}_party.name`,
      `party_${stem}`,
    ]);
    if (hit) return hit;
  }

  // 2b. SelectLocalization(..., 'fallback_key') precise resolution
  if (/^\s*SelectLocalization\s*\(/i.test(source)) {
    const pluralPair = source.match(/,\s*'([a-zA-Z]{1,6})'\s*,\s*'([a-zA-Z]{1,6})'\s*\)\s*$/);
    if (pluralPair) {
      const [, a, b] = pluralPair;
      return tLocale(locale, "v2.ui.8ac9063c", "{v0}/{v1}", { v0: b, v1: a });
    }
    const fallbackKey = source.match(/,\s*'([A-Za-z0-9_.-]+)'\s*\)\s*$/)?.[1];
    if (fallbackKey) {
      if (/^[A-Z0-9]{3}$/.test(fallbackKey)) {
        const cName = lookupMsg([`country:${fallbackKey}.name`, fallbackKey]);
        if (cName) {
          return tLocale(locale, "v2.ui.8aa9347b", "{v0} (or relevant country)", { v0: cName });
        }
      }
      const keyHit = lookupMsg([
        fallbackKey,
        `movement:${fallbackKey}.name`,
        `${fallbackKey}_name`,
        fallbackKey.replace(/_name$/, ""),
      ]);
      if (keyHit) return keyHit;
    }
  }

  const named = source.match(/(?:GetGeographicRegion|sGoods)\('([^']+)'\)/)?.[1];
  if (named && CONTENT_DYNAMIC_NAMED_LABELS[named]) {
    return localizedDynamicLabel(CONTENT_DYNAMIC_NAMED_LABELS[named], locale);
  }

  // 3. `.GetCustom(...)` dynamic localized clauses MUST take precedence over host sCountry/GetCountry scopes
  const customMatch = source.match(/\.GetCustom\(\s*'([^']+)'\s*\)/);
  if (customMatch) {
    const entry = OFFICIAL_CUSTOM_LOC_MAP[customMatch[1]];
    if (entry) {
      const specific = !isChineseLocale(locale) ? entry.enLabel : entry.zhLabel;
      if (specific) return specific;
    }
    return localizedDynamicLabel("动态文案", locale);
  }
  if (/\.GetCustom\b/.test(source)) {
    return localizedDynamicLabel("动态文案", locale);
  }

  let zh = "";
  if (
    /ROOT\.GetCountry\.GetName(?:NoFlag|NoFormatting)?\b/.test(source) ||
    /GetPlayer\.Get(?:Name|TooltipTag)\b/.test(source) ||
    /ROOT\.GetCountry\.GetAdjective(?:NoFlag|NoFormatting)?\b/.test(source)
  ) {
    zh = "当前国家";
  } else if (/GetTopOverlord\.GetRuler\.GetPrimaryRoleTitle\b/.test(source)) {
    zh = "宗主国统治者头衔";
  } else if (/GetRuler\.GetPrimaryRoleTitle\b/.test(source)) {
    zh = "统治者头衔";
  } else if (/GetHeir\.GetPrimaryRoleTitle\b/.test(source)) {
    zh = "继承人头衔";
  } else if (/GetRuler\.GetFullName\b/.test(source)) {
    zh = "统治者姓名";
  } else if (/GetRuler\.GetFirstName\b/.test(source)) {
    zh = "统治者名";
  } else if (/GetRuler\.GetLastName(?:NoFormatting)?\b/.test(source)) {
    zh = "统治者姓氏";
  } else if (/GetHeir\.GetFullName\b/.test(source)) {
    zh = "继承人姓名";
  } else if (/GetHeir\.GetFirstName\b/.test(source)) {
    zh = "继承人名";
  } else if (/GetHeir\.GetLastName(?:NoFormatting)?\b/.test(source)) {
    zh = "继承人姓氏";
  } else if (/GetRuler\.Get(?:HerHis|HerHim|SheHe|HerselfHimself)\b/.test(source)) {
    zh = "统治者";
  } else if (/\.GetPrimaryRoleTitle\b/.test(source) && /(?:sCharacter|Character)/.test(source)) {
    zh = "相关人物头衔";
  } else if (/\.GetFullName\b/.test(source) && /(?:sCharacter|Character)/.test(source)) {
    zh = "相关人物姓名";
  } else if (/\.GetFirstName\b/.test(source) && /(?:sCharacter|Character)/.test(source)) {
    zh = "相关人物名字";
  } else if (/\.GetLastName(?:NoFormatting)?\b/.test(source) && /(?:sCharacter|Character)/.test(source)) {
    zh = "相关人物姓氏";
  } else if (/\.Get(?:HerHis|HisHer)\b/.test(source)) {
    zh = "他/她的";
  } else if (/\.Get(?:SheHe|HimHer|HerHim|HerselfHimself)\b/.test(source)) {
    zh = "他/她";
  } else if (/TimeKeeper\.GetCurrentDate\.Format\b/i.test(source)) {
    zh = "当前年份";
  } else if (/GetGovernment\.GetName\b/.test(source)) {
    zh = "当前政体";
  } else if (/(?:GetCapital|sState\(\s*'capital_(?:scope|state)'\s*\))\.GetCityHubName\b/i.test(source)) {
    zh = "首都城市";
  } else if (/\.GetCityHubName\b/.test(source)) {
    zh = "相关城市";
  } else if (/\.GetStateRegion\.GetName\b/.test(source)) {
    zh = "相关地区";
  } else if (/sLaw\('current_law_scope'\)/.test(source)) {
    zh = "当前法律";
  } else if (/GetLawType\('([^']+)'\)\.GetName/.test(source)) {
    zh = "相关法律";
  } else if (/(?:gsInterestGroup|GetInterestGroupVariant)\b/.test(source)) {
    zh = "相关利益集团";
  } else if (/sParty\b/.test(source)) {
    zh = "相关政党";
  } else if (/sPoliticalLobby\b/.test(source)) {
    zh = "相关游说团";
  } else if (/sPoliticalMovement\b/.test(source)) {
    zh = "相关政治运动";
  } else if (/sCompany\b/.test(source)) {
    zh = "相关公司";
  } else if (/sCulture\b/.test(source)) {
    zh = "相关文化";
  } else if (/sCountry\b/.test(source)) {
    zh = "相关国家";
  } else if (/sState\b/.test(source)) {
    zh = "相关地区";
  } else if (/sStrategicRegion\b/.test(source)) {
    zh = "相关战略区域";
  } else if (/sGoods\b/.test(source)) {
    zh = "相关商品";
  } else {
    for (const [entity, label] of Object.entries(CONTENT_DYNAMIC_ENTITY_LABELS)) {
      if (new RegExp(`(?:s${entity}|Get${entity})\\b`).test(source)) {
        zh = label;
        break;
      }
    }
    if (!zh) {
      if (/\.GetValue\b/.test(source)) zh = "当前数值";
      else zh = /\.GetCustom\b/.test(source) ? "动态称谓" : "动态内容";
    }
  }
  return localizedDynamicLabel(zh, locale);
}

/**
 * Strips all Victoria 3 / Clausewitz localization markup macros:
 * - Inline icon macros: `@slaves!`, `@money!`, `@maneuvers!`, etc.
 * - `[Concept('key', 'display')]` / `[Glossary('key', 'display')]`
 * - Bare `[concept_xxx]` / `[glossary_xxx]`
 * - `$key$` / `$key|modifier$` variable interpolations
 * - Formatting wrappers: `#bold`, `#V`, `#O`, `#B`, `#yellow`, `#italic`, `#lore`, `#tooltip:...`, `#!`
 * Preserves `[ROOT.GetCountry...]` / `[SCOPE...]` expressions for structured dynamic-token parsing.
 */
export function stripVic3ContentMacros(
  value: string,
  dataMessages?: Readonly<Record<string, string>>,
  locale: Locale = "zh-Hans",
): string {
  if (!value) return "";
  let text = String(value);

  const resolveOfficialKey = (rawKey: string): string => {
    const key = rawKey.trim();
    if (!key) return "";
    const fromData =
      dataMessages?.[key] ||
      dataMessages?.[`concept:${key}`] ||
      dataMessages?.[key.toLowerCase()];
    if (fromData) return fromData.replace(/@[a-zA-Z0-9_]+!/g, "").trim();
    const pair = OFFICIAL_CONCEPT_LABELS[key.toLowerCase()];
    if (pair) return !isChineseLocale(locale) ? pair[1] : pair[0];
    return "";
  };

  // 0. Strip compound Paradox tooltip wrappers & [Nbsp] before dynamic-token matching,
  // e.g. `#tooltippable;tooltip:[ROOT.GetCountry.GetTooltipTag],some_tt `
  text = text.replace(/#(?:tooltippable;)?tooltip:[^\s]+(?:\s+|(?=[\u4e00-\u9fff「“（])|$)/gi, "");
  text = text.replace(/\[Nbsp\]/gi, " ");

  // 1. Strip @icon_name! inline icon macros
  text = text.replace(/@[a-zA-Z0-9_]+!/g, "");

  // 2. Unwrap [Concept('key', 'display')] and [Glossary('key', 'display')]
  text = text.replace(
    /\[(?:Concept|Glossary)\(\s*'([^']*)'(?:\s*,\s*'([^']*)')?\s*\)\]/gi,
    (_m, key: string, disp = "") => {
      const cleanDisp = disp.replace(/@[a-zA-Z0-9_]+!/g, "").trim();
      if (cleanDisp && !cleanDisp.includes("$")) return cleanDisp;
      const dollarKey = cleanDisp.match(/\$([a-zA-Z0-9_.-]+)(?:\|[^$]*)?\$/)?.[1];
      if (dollarKey) {
        const hitDollar = resolveOfficialKey(dollarKey);
        if (hitDollar) return hitDollar;
      }
      const hitKey = resolveOfficialKey(key);
      if (hitKey) return hitKey;
      const raw = (cleanDisp || key || "").replace(/^\$|\|[^$]*\$/g, "").replace(/\$/g, "");
      return raw.replace(/^(?:concept|glossary)_/i, "").replace(/_/g, " ").trim();
    },
  );

  // 3. Unwrap bare [concept_xxx] / [glossary_xxx] tokens
  text = text.replace(/\[((?:concept|glossary)_[a-zA-Z0-9_]+)(?:\|[^\]]*)?\]/gi, (_m, key: string) => {
    const hit = resolveOfficialKey(key);
    if (hit) return hit;
    return key.replace(/^(?:concept|glossary)_/i, "").replace(/_/g, " ").trim();
  });

  // 4. Resolve or clean $key$ / $key|fmt$ localization substitutions
  text = text.replace(/\$([a-zA-Z0-9_.-]+)(?:\|[^$]*)?\$/g, (_m, key: string) => {
    const hit = resolveOfficialKey(key);
    if (hit) return hit;
    return key.replace(/^(?:concept|glossary)_/i, "").replace(/_/g, " ").trim();
  });

  // 5. Strip Paradox color & formatting tags (#bold, #V, #O, #yellow, #tooltip:..., #!)
  // Run in a loop up to 3 times to handle nested `#O #B ...#!#!`
  for (let pass = 0; pass < 3; pass += 1) {
    const next = text
      .replace(/#(?:tooltip:[^\s]+|[a-zA-Z][a-zA-Z0-9_]*)(?:\s+|(?=[\u4e00-\u9fff「“（\[])|$)/g, "")
      .replace(/#!/g, "");
    if (next === text) break;
    text = next;
  }

  // 6. Normalize escaped newlines & redundant spaces
  return text.replace(/\\n/g, "\n").replace(/[ \t]{2,}/g, " ").trim();
}

export type DynamicContentSegment =
  | { kind: "text"; text: string }
  | {
      kind: "dynamic";
      label: string;
      expression: string;
      variants?: readonly string[];
      optional?: boolean;
    };

const DYNAMIC_EXPR_RE = /\[([^\]\r\n]*(?:Get[A-Z]|SCOPE|ROOT)[^\]\r\n]*)\]/g;

export function parseDynamicContentSegments(
  value: string,
  locale: Locale,
  dataMessages?: Readonly<Record<string, string>>,
): DynamicContentSegment[] {
  const cleaned = stripVic3ContentMacros(value, dataMessages, locale);
  if (!cleaned) return [];
  const segments: DynamicContentSegment[] = [];
  let cursor = 0;
  for (const match of cleaned.matchAll(DYNAMIC_EXPR_RE)) {
    const idx = match.index ?? 0;
    if (idx > cursor) {
      segments.push({ kind: "text", text: cleaned.slice(cursor, idx) });
    }
    const expr = match[1];
    const customKey = expr.match(/\.GetCustom\(\s*'([^']+)'\s*\)/)?.[1];
    const customEntry = customKey ? OFFICIAL_CUSTOM_LOC_MAP[customKey] : undefined;
    const variants = customEntry
      ? !isChineseLocale(locale)
        ? customEntry.enVariants
        : customEntry.zhVariants
      : undefined;
    segments.push({
      kind: "dynamic",
      label: resolveDynamicExpressionLabel(expr, locale, dataMessages),
      expression: match[0],
      ...(variants && variants.length > 0 ? { variants } : {}),
      ...(customEntry?.optional ? { optional: true } : {}),
    });
    cursor = idx + match[0].length;
  }
  if (cursor < cleaned.length) {
    segments.push({ kind: "text", text: cleaned.slice(cursor) });
  }
  return segments;
}

export function formatReadableContentText(
  value: string,
  locale: Locale,
  dataMessages?: Readonly<Record<string, string>>,
): string {
  const cleaned = stripVic3ContentMacros(value, dataMessages, locale);
  if (!cleaned) return "";
  return cleaned.replace(DYNAMIC_EXPR_RE, (_m, expr: string) => {
    const label = resolveDynamicExpressionLabel(expr, locale, dataMessages);
    return tLocale(locale, "v2.ui.40b1927c", "({v0})", { v0: label });
  });
}

// ============================================================================
// 2. Icon Resolution (Zero 404 across Vanilla & VC)
// ============================================================================

const VC_ONLY_EVENT_ICON_REL_PATHS = new Set<string>([
  "joi_icons/westminster_journal.png",
  "joi_icons/act_of_ettlement.png",
  "law_icons/freedom_of_conscience.webp",
]);

export function resolveContentIconUrl(iconPath: string | undefined | null, siteId: SiteId): string {
  const raw = String(iconPath || "").trim();
  if (!raw) return "";
  if (/^(?:https?:|data:|\/)/i.test(raw)) return raw;
  const rel = raw
    .replace(/\\/g, "/")
    .replace(/^gfx\/interface\/icons\//i, "")
    .replace(/\.dds$/i, ".webp");
  if (!rel) return "";
  if (siteId === "victorian-century" && VC_ONLY_EVENT_ICON_REL_PATHS.has(rel)) {
    return `/vc/assets/event-icons/${rel}`;
  }
  return `/assets/event-icons/${rel}`;
}

// ============================================================================
// 3. Raw Script Formatter (1.x parity for verification panel)
// ============================================================================

export function formatContentScript(value: string | undefined | null): string {
  const source = String(value ?? "");
  if (!source.trim()) return "";
  const lines: string[] = [];
  let line = "";
  let spacing = "";
  let depth = 0;
  const flush = () => {
    if (line) lines.push(`${"  ".repeat(depth)}${line}`);
    line = "";
    spacing = "";
  };
  const append = (text: string) => {
    line += (line ? spacing : "") + text;
    spacing = "";
  };
  for (let index = 0; index < source.length; ) {
    const char = source[index];
    const next = source[index + 1];
    if (/\s/.test(char)) {
      if (char === "\n" || char === "\r") flush();
      else spacing += char;
      index += 1;
      continue;
    }
    const start = index;
    if (char === '"' || char === "'") {
      const quote = char;
      index += 1;
      while (index < source.length) {
        if (source[index] === "\\") index = Math.min(source.length, index + 2);
        else if (source[index++] === quote) break;
      }
      append(source.slice(start, index));
    } else if (char === "#" || (char === "/" && next === "/")) {
      while (index < source.length && !/[\r\n]/.test(source[index])) index += 1;
      append(source.slice(start, index));
      flush();
    } else if (char === "/" && next === "*") {
      const end = source.indexOf("*/", index + 2);
      index = end < 0 ? source.length : end + 2;
      append(source.slice(start, index));
    } else if (char === "\\") {
      index = Math.min(source.length, index + 2);
      append(source.slice(start, index));
    } else if (char === "{") {
      append(char);
      flush();
      depth += 1;
      index += 1;
    } else if (char === "}") {
      flush();
      depth = Math.max(0, depth - 1);
      append(char);
      index += 1;
      const tail = source.slice(index).match(/^[ \t]*(?=#|\/\/|\/\*)/);
      if (!tail) flush();
    } else {
      append(char);
      index += 1;
    }
  }
  flush();
  return lines.join("\n");
}

// ============================================================================
// 4. Journals Domain
// ============================================================================

export interface JournalOutcomeEntry {
  header?: string;
  flags?: string[];
  trigger_raw?: string;
  effect_raw?: string;
  raw?: string;
}

export interface JournalLocaleFields {
  name?: string;
  reason?: string;
}

export interface JournalMechanicsSummary {
  timeoutDays: number | null;
  timeoutRaw: string;
  hasProgressbar: boolean;
  pulses: Array<"weekly" | "monthly" | "yearly">;
  scriptedButtons: string[];
  scriptedProgressBars: string[];
  outcomeCount: number;
  hasModifiersWhileActive: boolean;
  triggeredEventIds: string[];
  countryScope: string[];
}

export function getJournalId(row: JournalEntryRecord | null | undefined): string {
  if (!row) return "";
  return String(row.id || row.script_key || row.key || "").trim();
}

function pickEmbeddedLocaleBucket<T>(
  localesObj: Record<string, T | undefined> | undefined,
  locale: Locale,
): T | undefined {
  if (!localesObj) return undefined;
  if (isChineseLocale(locale)) return localesObj.zhHans ?? localesObj.en;
  if (locale === "zh-Hant") return localesObj.zhHant ?? localesObj.zhHans ?? localesObj.en;
  return localesObj.en;
}

export function getJournalLocaleField(
  row: JournalEntryRecord | null | undefined,
  field: "name" | "reason",
  locale: Locale,
  dataMessages?: Readonly<Record<string, string>>,
  fallback = "",
): string {
  if (!row) return fallback;
  const id = getJournalId(row);
  if (id && dataMessages?.[`journal:${id}.${field}`]) {
    return dataMessages[`journal:${id}.${field}`];
  }
  const mappedKey = row.loc?.[field];
  if (mappedKey && dataMessages?.[mappedKey]) return dataMessages[mappedKey];
  const locObj = row.locales as Record<string, JournalLocaleFields | undefined> | undefined;
  const raw = pickEmbeddedLocaleBucket(locObj, locale)?.[field] || locObj?.en?.[field] || "";
  if (raw) return raw;
  return fallback;
}

export function getJournalTitle(
  row: JournalEntryRecord,
  locale: Locale,
  dataMessages?: Readonly<Record<string, string>>,
): string {
  const id = getJournalId(row);
  const raw = getJournalLocaleField(row, "name", locale, dataMessages, id);
  return formatReadableContentText(raw, locale, dataMessages) || id;
}

export function getJournalGroupKey(row: JournalEntryRecord): string {
  return String(row.group || row.group_key || "ungrouped").trim() || "ungrouped";
}

export function getJournalGroupName(
  groupKey: string,
  journalEntryGroups: ReadonlyArray<Record<string, unknown>>,
  locale: Locale,
  dataMessages?: Readonly<Record<string, string>>,
): string {
  if (dataMessages?.[`journal_group:${groupKey}.name`]) {
    return formatReadableContentText(dataMessages[`journal_group:${groupKey}.name`], locale, dataMessages);
  }
  const found = journalEntryGroups.find(
    (g) => String(g.id || g.script_key || g.key || "") === groupKey,
  );
  if (found) {
    const locales = found.locales as Record<string, { name?: string } | undefined> | undefined;
    const name = pickEmbeddedLocaleBucket(locales, locale)?.name || locales?.en?.name || "";
    if (name) return formatReadableContentText(name, locale, dataMessages);
  }
  if (dataMessages?.[groupKey]) return formatReadableContentText(dataMessages[groupKey], locale, dataMessages);
  if (groupKey === "ungrouped") return isChineseLocale(locale) ? "未分组" : locale === "zh-Hant" ? "未分組" : "Ungrouped";
  return groupKey;
}

export function extractJournalMechanicsSummary(row: JournalEntryRecord): JournalMechanicsSummary {
  const raw = String((row as { raw?: string }).raw || "");
  const timeoutRaw = String((row as { timeout?: string | number }).timeout || "").trim();
  const timeoutNum = timeoutRaw ? Number(timeoutRaw) : NaN;
  const pulses: Array<"weekly" | "monthly" | "yearly"> = [];
  if (/\bon_weekly_pulse\s*=/.test(raw)) pulses.push("weekly");
  if (/\bon_monthly_pulse\s*=/.test(raw)) pulses.push("monthly");
  if (/\bon_yearly_pulse\s*=/.test(raw)) pulses.push("yearly");

  const scriptedButtons: string[] = [];
  for (const m of raw.matchAll(/\bscripted_button\s*=\s*([a-zA-Z0-9_]+)/g)) {
    if (!scriptedButtons.includes(m[1])) scriptedButtons.push(m[1]);
  }
  const scriptedProgressBars: string[] = [];
  for (const m of raw.matchAll(/\bscripted_progress_bar\s*=\s*([a-zA-Z0-9_]+)/g)) {
    if (!scriptedProgressBars.includes(m[1])) scriptedProgressBars.push(m[1]);
  }

  const outcomes = Array.isArray((row as { outcomes?: unknown[] }).outcomes)
    ? ((row as { outcomes?: JournalOutcomeEntry[] }).outcomes || [])
    : [];
  const triggeredEventIds = Array.isArray((row as { triggered_event_ids?: string[] }).triggered_event_ids)
    ? [...new Set((row as { triggered_event_ids?: string[] }).triggered_event_ids || [])]
    : [];
  const countryScope = Array.isArray((row as { country_scope?: string[] }).country_scope)
    ? [...new Set((row as { country_scope?: string[] }).country_scope || [])]
    : [];

  return {
    timeoutDays: Number.isFinite(timeoutNum) && timeoutNum > 0 ? timeoutNum : null,
    timeoutRaw,
    hasProgressbar: Boolean((row as { progressbar?: boolean }).progressbar) || scriptedProgressBars.length > 0,
    pulses,
    scriptedButtons,
    scriptedProgressBars,
    outcomeCount: outcomes.length,
    hasModifiersWhileActive: /\b(?:scaling_)?modifiers_while_active\s*=/.test(raw),
    triggeredEventIds,
    countryScope,
  };
}

export function formatTimeoutLabel(days: number | null, rawTimeout: string, locale: Locale): string {
  if (days && days > 0) {
    if (days % 365 === 0) {
      const yrs = days / 365;
      return tLocale(locale, "v2.ui.fbe0bfae", "{v0}y ({v1}d)", { v0: yrs, v1: days });
    }
    if (days % 30 === 0) {
      const months = days / 30;
      return tLocale(locale, "v2.ui.b3e9fa96", "{v0}mo ({v1}d)", { v0: months, v1: days });
    }
    return tLocale(locale, "v2.ui.e1c6c958", "{v0} days", { v0: days });
  }
  return rawTimeout;
}

export type JournalFeatureFilter = "all" | "progressbar" | "timeout" | "pulse" | "country_specific";

export interface JournalFilterState {
  search: string;
  groupKey: string;
  feature: JournalFeatureFilter;
  dlc?: string;
  modChange: "all" | "added" | "adjusted";
}

export interface GroupedJournalBucket {
  groupKey: string;
  groupName: string;
  items: JournalEntryRecord[];
}

export function filterAndGroupJournals(
  entries: ReadonlyArray<JournalEntryRecord>,
  journalEntryGroups: ReadonlyArray<Record<string, unknown>>,
  filter: JournalFilterState,
  locale: Locale,
  siteId: SiteId,
  dataMessages?: Readonly<Record<string, string>>,
): GroupedJournalBucket[] {
  const q = filter.search.trim().toLowerCase();
  const groupNameCache = new Map<string, string>();
  const resolveGroupName = (gKey: string): string => {
    let hit = groupNameCache.get(gKey);
    if (!hit) {
      hit = getJournalGroupName(gKey, journalEntryGroups, locale, dataMessages);
      groupNameCache.set(gKey, hit);
    }
    return hit;
  };

  const buckets = new Map<string, JournalEntryRecord[]>();

  for (const row of entries) {
    const id = getJournalId(row);
    if (!id) continue;
    const gKey = getJournalGroupKey(row);
    if (filter.groupKey && filter.groupKey !== "all" && gKey !== filter.groupKey) continue;

    if (siteId !== "vic3" && filter.modChange !== "all") {
      const mc = normalizeModChange(row, siteId);
      if (!mc || mc.kind !== filter.modChange) continue;
    }

    if (filter.feature !== "all") {
      const summary = extractJournalMechanicsSummary(row);
      if (filter.feature === "progressbar" && !summary.hasProgressbar) continue;
      if (filter.feature === "timeout" && !summary.timeoutRaw) continue;
      if (filter.feature === "pulse" && summary.pulses.length === 0) continue;
      if (filter.feature === "country_specific" && summary.countryScope.length === 0) continue;
    }

    const jDlcIds = getJournalDlcIds(row);
    if (filter.dlc && filter.dlc !== "all" && !jDlcIds.includes(filter.dlc)) continue;

    if (q) {
      const title = getJournalTitle(row, locale, dataMessages);
      const reason = formatReadableContentText(
        getJournalLocaleField(row, "reason", locale, dataMessages),
        locale,
        dataMessages,
      );
      const gName = resolveGroupName(gKey);
      const dlcText = jDlcIds.map((dId) => `${dId} ${getEventDlcInfo(dId).name}`).join(" ");
      const srcFile = String((row as { source_file?: string }).source_file || "");
      const raw = String((row as { raw?: string }).raw || "");
      const haystack = `${id}\n${title}\n${reason}\n${gKey}\n${gName}\n${dlcText}\n${srcFile}\n${raw}`.toLowerCase();
      if (!haystack.includes(q)) continue;
    }

    const list = buckets.get(gKey) || [];
    list.push(row);
    buckets.set(gKey, list);
  }

  return [...buckets.entries()]
    .map(([groupKey, items]) => ({
      groupKey,
      groupName: resolveGroupName(groupKey),
      items: items.sort((a, b) => getJournalId(a).localeCompare(getJournalId(b), undefined, { numeric: true })),
    }))
    .sort((a, b) => localizedCompare(a.groupName, b.groupName, locale) || a.groupKey.localeCompare(b.groupKey));
}

// ============================================================================
// 5. Events Domain (Vanilla dual-chunk lossless merge + VC parity)
// ============================================================================

export interface EventOptionRecord {
  name_key?: string;
  default_option?: boolean;
  script?: string;
  raw?: string;
  modifiers?: Array<{
    name?: string;
    effects?: Array<{ key: string; value_raw?: string; loc?: string }>;
  }>;
}

export interface UnifiedEventRecord extends EventRecord {
  key: string;
  id: string;
  script_key: string;
  namespace: string;
  event_type: string;
  placement?: string;
  icon?: string;
  duration?: string;
  hidden?: boolean;
  fire_only_once?: boolean;
  dlc?: string | string[];
  dlc_ids: string[];
  event_kind?: string;
  event_image?: { video?: string; texture?: string } | null;
  source_file?: string;
  source_line?: number;
  raw?: string;
  trigger_raw?: string;
  immediate_raw?: string;
  script?: {
    trigger?: string;
    cancellation_trigger?: string;
    immediate?: string;
    after?: string;
    cooldown?: string;
  };
  options: EventOptionRecord[];
  triggered_event_ids: string[];
  country_scope: string[];
  sources?: string[];
  group_locales?: { zhHans?: string; en?: string };
}

export function normalizeEventKey(raw: string | undefined | null): string {
  return String(raw || "").trim().replace(/^event:/i, "");
}

/**
 * Normalizes event_type (cleans VC trailing punctuation artifacts such as `country_event·`).
 */
export function normalizeEventType(rawType: string | undefined | null): string {
  const cleaned = String(rawType || "")
    .trim()
    .replace(/[^a-zA-Z0-9_]+$/g, "")
    .toLowerCase();
  if (!cleaned || cleaned === "(empty)") return "(empty)";
  return cleaned;
}

/**
 * Losslessly merges `dataset.events` (data-events.js on vanilla) and `dataset.contentEvents`
 * (data-content.js on vanilla + VC) so every event carries both rich `script`/`loc` fields
 * and complete `raw`/`group_locales`/`vc_change_kind` fields.
 */
export function mergeUnifiedEvents(
  events: ReadonlyArray<EventRecord>,
  contentEvents: ReadonlyArray<EventRecord>,
): UnifiedEventRecord[] {
  const byKey = new Map<string, UnifiedEventRecord>();

  const toUnified = (rec: EventRecord): UnifiedEventRecord | null => {
    const key = normalizeEventKey(
      (rec as { script_key?: string }).script_key || rec.key || rec.id,
    );
    if (!key) return null;
    const rawOpts = Array.isArray((rec as { options?: EventOptionRecord[] }).options)
      ? ((rec as { options?: EventOptionRecord[] }).options || [])
      : [];
    const triggered = Array.isArray((rec as { triggered_event_ids?: string[] }).triggered_event_ids)
      ? [...new Set(((rec as { triggered_event_ids?: string[] }).triggered_event_ids || []).map(normalizeEventKey).filter(Boolean))]
      : [];
    const cScope = Array.isArray((rec as { country_scope?: string[] }).country_scope)
      ? [...new Set((rec as { country_scope?: string[] }).country_scope || [])]
      : [];
    const rawDlc = (rec as { dlc?: string | string[] }).dlc;
    const dlcList = (Array.isArray(rawDlc) ? rawDlc : rawDlc ? [rawDlc] : [])
      .map((x) => String(x || "").trim().toLowerCase())
      .filter(Boolean);
    const dlcIds = [...new Set(dlcList)];
    const fireOnce = Boolean((rec as { fire_only_once?: boolean }).fire_only_once);
    return {
      ...rec,
      key,
      id: key,
      script_key: key,
      namespace: String(rec.namespace || key.split(".")[0] || "").trim(),
      event_type: normalizeEventType((rec as { event_type?: string }).event_type),
      fire_only_once: fireOnce,
      dlc_ids: dlcIds,
      options: rawOpts,
      triggered_event_ids: triggered,
      country_scope: cScope,
    };
  };

  for (const ev of events || []) {
    const u = toUnified(ev);
    if (u) byKey.set(u.key, u);
  }

  for (const ce of contentEvents || []) {
    const u = toUnified(ce);
    if (!u) continue;
    const prev = byKey.get(u.key);
    if (!prev) {
      byKey.set(u.key, u);
      continue;
    }
    const mergedOptions: EventOptionRecord[] = (prev.options.length ? prev.options : u.options).map(
      (opt, idx) => {
        const other = u.options[idx];
        return {
          ...other,
          ...opt,
          script: opt.script || other?.script || opt.raw || other?.raw || "",
          raw: opt.raw || other?.raw || opt.script || other?.script || "",
        };
      },
    );
    byKey.set(u.key, {
      ...prev,
      ...u,
      loc: prev.loc || u.loc,
      script: {
        ...(u.script || {}),
        ...(prev.script || {}),
      },
      locales: {
        en: { ...(u.locales?.en || {}), ...(prev.locales?.en || {}) },
        zhHans: { ...(u.locales?.zhHans || {}), ...(prev.locales?.zhHans || {}) },
      },
      options: mergedOptions,
      fire_only_once: Boolean(prev.fire_only_once || u.fire_only_once),
      dlc_ids: [...new Set([...prev.dlc_ids, ...u.dlc_ids])],
      triggered_event_ids: [...new Set([...prev.triggered_event_ids, ...u.triggered_event_ids])],
      country_scope: [...new Set([...prev.country_scope, ...u.country_scope])],
    });
  }

  return [...byKey.values()];
}

const OFFICIAL_DLC_CATALOG: Readonly<Record<string, { name: string; icon?: string }>> = {
  dlc003: { name: "Melodies for the Masses", icon: "/assets/dlc/dlc003.webp" },
  dlc004: { name: "Voice of the People", icon: "/assets/dlc/dlc004.webp" },
  dlc007: { name: "Dawn of Wonder", icon: "/assets/dlc/dlc007.webp" },
  dlc008: { name: "Colossus of the South", icon: "/assets/dlc/dlc008.webp" },
  dlc010: { name: "Sphere of Influence", icon: "/assets/dlc/dlc010.webp" },
  dlc011: { name: "Pivot of Empire", icon: "/assets/dlc/dlc011.webp" },
  dlc013: { name: "Charters of Commerce", icon: "/assets/dlc/dlc013.webp" },
  dlc014: { name: "National Awakening", icon: "/assets/dlc/dlc014.webp" },
  dlc015: { name: "Songs of the Homeland", icon: "/assets/dlc/dlc015.webp" },
  dlc016: { name: "Iberian Twilight", icon: "/assets/dlc/dlc016.webp" },
  dlc018: { name: "The Great Wave", icon: "/assets/dlc/dlc018.webp" },
  dlc019: { name: "State and Revolution", icon: "/assets/dlc/dlc019.webp" },
};

const OFFICIAL_DLC_FEATURE_TO_ID: Readonly<Record<string, string>> = {
  voice_of_the_people_preorder: "dlc003",
  voice_of_the_people_content: "dlc004",
  agitators: "dlc004",
  rp1_content: "dlc008",
  ep1_content: "dlc010",
  ep1_cosmetics: "dlc010",
  lobbies: "dlc010",
  foreign_investment: "dlc010",
  power_bloc_features: "dlc010",
  subject_and_bloc_actions: "dlc010",
  ip2_content: "dlc011",
  ip2_cosmetics: "dlc011",
  mp1_content: "dlc013",
  mp1_charter_companies: "dlc013",
  mp1_prestige_goods: "dlc013",
  mp1_treaties: "dlc013",
  ip3_content: "dlc014",
  ip3_cosmetics: "dlc014",
  ip4_content: "dlc016",
  ep2_content: "dlc018",
  ep2_cosmetics: "dlc018",
  ship_designer: "dlc018",
  regional_exile_pools: "dlc018",
  ip5_content: "dlc019",
  ip5_cosmetics: "dlc019",
};

/**
 * Extracts positive `has_dlc_feature = <feature>` requirements from visibility / activation
 * script blocks, explicitly ignoring negated checks (`NOT = { has_dlc_feature = ... }`).
 */
export function extractRequiredDlcIdsFromScript(...blocks: Array<string | undefined | null>): string[] {
  const out: string[] = [];
  for (const rawBlock of blocks) {
    if (!rawBlock) continue;
    const cleaned = String(rawBlock).replace(/#[^\r\n]*/g, "");
    for (const match of cleaned.matchAll(/\bhas_dlc_feature\s*=\s*([a-zA-Z0-9_]+)/g)) {
      const idx = match.index ?? 0;
      const before = cleaned.slice(Math.max(0, idx - 28), idx);
      if (/\bNOT\s*=\s*\{\s*$/i.test(before)) continue;
      const dlcId = OFFICIAL_DLC_FEATURE_TO_ID[match[1].toLowerCase()];
      if (dlcId && !out.includes(dlcId)) out.push(dlcId);
    }
  }
  return out;
}

export function getJournalDlcIds(journal: JournalEntryRecord | null | undefined): string[] {
  if (!journal) return [];
  const rec = journal as {
    is_shown_when_inactive_raw?: string;
    possible_raw?: string;
  };
  return extractRequiredDlcIdsFromScript(rec.is_shown_when_inactive_raw, rec.possible_raw);
}

export function getDecisionDlcIds(decision: DecisionRecord | null | undefined): string[] {
  if (!decision) return [];
  const rec = decision as {
    is_shown_raw?: string;
    possible_raw?: string;
  };
  return extractRequiredDlcIdsFromScript(rec.is_shown_raw, rec.possible_raw);
}

export function getEventDlcInfo(
  dlcId: string,
  i18n?: I18nRuntime,
): { id: string; name: string; iconUrl?: string } {
  const norm = String(dlcId || "").trim().toLowerCase();
  const catalog = OFFICIAL_DLC_CATALOG[norm];
  const fromUi = i18n ? i18n.uiMessages[`enum.companyDlc.${norm}`] : "";
  return {
    id: norm,
    name: fromUi || catalog?.name || norm,
    iconUrl: catalog?.icon,
  };
}

export function getEventTextRaw(
  ev: UnifiedEventRecord,
  field: "title" | "desc" | "flavor",
  locale: Locale,
  i18n?: I18nRuntime,
  fallback = "",
): string {
  const evId = ev.key || ev.id || "";
  if (evId && i18n?.dataMessages?.[`event:${evId}.${field}`]) {
    return i18n.dataMessages[`event:${evId}.${field}`];
  }
  if (ev.loc?.[field] && i18n) {
    const fromLoc = i18n.dataMessages[ev.loc[field]!] || i18n.uiMessages[ev.loc[field]!];
    if (fromLoc) return fromLoc;
  }
  const localesMap = ev.locales as Record<string, Record<string, unknown> | undefined> | undefined;
  const embedded = pickEmbeddedLocaleBucket(localesMap, locale)?.[field];
  if (typeof embedded === "string" && embedded) return embedded;
  const enEmbedded = localesMap?.en?.[field];
  if (typeof enEmbedded === "string" && enEmbedded) return enEmbedded;
  return fallback;
}

export function getEventTitle(ev: UnifiedEventRecord, locale: Locale, i18n?: I18nRuntime): string {
  const raw = getEventTextRaw(ev, "title", locale, i18n, ev.key);
  return formatReadableContentText(raw, locale, i18n?.dataMessages) || ev.key;
}

export function getEventOptionRaw(
  ev: UnifiedEventRecord,
  option: EventOptionRecord,
  index: number,
  locale: Locale,
  i18n?: I18nRuntime,
): string {
  const optKey = option.name_key || `option_${index + 1}`;
  const evId = ev.key || ev.id || "";
  if (evId && i18n?.dataMessages?.[`event:${evId}.option.${optKey}`]) {
    return i18n.dataMessages[`event:${evId}.option.${optKey}`];
  }
  const locOptions = (ev.loc as { options?: Record<string, string> } | undefined)?.options;
  if (locOptions?.[optKey] && i18n) {
    const val = i18n.dataMessages[locOptions[optKey]] || i18n.uiMessages[locOptions[optKey]];
    if (val) return val;
  }
  const localesAny = ev.locales as Record<string, { options?: Record<string, string> } | undefined> | undefined;
  const embedded = pickEmbeddedLocaleBucket(localesAny, locale)?.options?.[optKey] || localesAny?.en?.options?.[optKey];
  if (embedded) return embedded;
  return isChineseLocale(locale) ? `选项 ${index + 1}` : locale === "zh-Hant" ? `選項 ${index + 1}` : `Option ${index + 1}`;
}

export function getEventGroupKey(ev: UnifiedEventRecord): string {
  return ev.namespace || ev.key.split(".")[0] || "ungrouped";
}

export function getEventGroupTitle(
  groupKey: string,
  sampleEvent: UnifiedEventRecord | undefined,
  locale: Locale,
  i18n?: I18nRuntime,
): string {
  if (i18n) {
    const translated = translate(i18n, `event-group:${groupKey}`, "");
    if (translated && translated !== `event-group:${groupKey}`) return translated;
  }
  const embedded =
    isChineseLocale(locale)
      ? sampleEvent?.group_locales?.zhHans || sampleEvent?.group_locales?.en
      : locale === "zh-Hant"
        ? (sampleEvent?.group_locales as Record<string, string | undefined> | undefined)?.zhHant ||
          sampleEvent?.group_locales?.zhHans ||
          sampleEvent?.group_locales?.en
        : sampleEvent?.group_locales?.en;
  if (embedded) return formatReadableContentText(embedded, locale, i18n?.dataMessages);
  if (groupKey === "ungrouped") return isChineseLocale(locale) ? "未分组" : locale === "zh-Hant" ? "未分組" : "Ungrouped";
  return groupKey;
}

export function getEventFlavorKind(ev: UnifiedEventRecord): "flavor" | "generic" {
  return ev.event_kind === "generic" ? "generic" : "flavor";
}

export function getEventTypeLabel(eventType: string, locale: Locale, i18n?: I18nRuntime): string {
  const norm = normalizeEventType(eventType);
  if (norm === "country_event") {
    return !isChineseLocale(locale) ? "Country Event" : i18n ? translate(i18n, "board.event.countryEvent", "国家事件") : "国家事件";
  }
  if (norm === "state_event") {
    return !isChineseLocale(locale) ? "State Event" : i18n ? translate(i18n, "board.event.stateEvent", "州事件") : "州事件";
  }
  if (norm === "(empty)") {
    return !isChineseLocale(locale) ? "Other Event" : i18n ? translate(i18n, "board.event.otherEvent", "其他事件") : "其他事件";
  }
  return norm;
}

const EVENT_PLACEMENT_SCOPE_LABELS: Readonly<Record<string, readonly [string, string]>> = {
  current_expedition_location: ["当前探险地点", "current expedition location"],
  relevant_state: ["相关地区", "relevant state"],
  belle_epoque_state: ["美好年代地区", "Belle Époque state"],
  paris_scope: ["巴黎", "Paris"],
  african_colony_state: ["非洲殖民地区", "African colony state"],
  university_state: ["大学所在地区", "university state"],
  decree_state: ["法令所在地区", "decree state"],
  famine_state: ["饥荒地区", "famine state"],
  temperance_state: ["禁酒运动地区", "temperance state"],
  slums_state: ["贫民窟地区", "slums state"],
  strike_state: ["罢工地区", "strike state"],
  free_state: ["自由邦", "free state"],
  hokkaido_state_scope: ["北海道地区", "Hokkaido state"],
  arab_bureaux_state: ["阿拉伯事务局地区", "Arab Bureaux state"],
  capital_scope: ["首都地区", "capital state"],
  capital_state: ["首都地区", "capital state"],
  labor_law_strike_scope: ["劳工罢工地区", "labor strike state"],
  revolutionary_state: ["革命地区", "revolutionary state"],
  colonial_state: ["殖民地区", "colonial state"],
};

export function formatEventPlacement(
  placement: string | undefined,
  locale: Locale,
  byStateRegion?: ReadonlyMap<string, StateRegionRecord>,
  byTag?: ReadonlyMap<string, CountryRecord>,
  i18n?: I18nRuntime,
): string {
  const raw = String(placement || "").trim();
  const isEn = !isChineseLocale(locale);
  if (!raw) return tLocale(locale, "board.event.unspecified", "Unspecified");
  if (/^root$/i.test(raw)) return tLocale(locale, "v2.ui.74ca4f49", "Root scope");
  const stateRegionMatch = raw.match(/^s:(STATE_[A-Z0-9_]+)\.region_state:([A-Z0-9_]+)$/i);
  if (stateRegionMatch) {
    const stateKey = stateRegionMatch[1];
    const tag = stateRegionMatch[2];
    const stObj = byStateRegion?.get(stateKey);
    const stName = (stObj?.loc?.name && i18n?.dataMessages[stObj.loc.name]) || stateKey;
    const cObj = byTag?.get(tag);
    const cName = (cObj?.loc?.name && i18n?.dataMessages[cObj.loc.name]) || tag;
    return tLocale(locale, "v2.ui.f9cee244", "{v0} ({v1})", { v0: stName, v1: cName });
  }
  if (/^scope:/i.test(raw)) {
    const body = raw.slice(6);
    const [base, suffix] = body.split(".");
    const mapped = EVENT_PLACEMENT_SCOPE_LABELS[base];
    const named = CONTENT_DYNAMIC_NAMED_LABELS[base];
    const label = mapped
      ? isEn
        ? mapped[1]
        : mapped[0]
      : named
        ? localizedDynamicLabel(named, locale)
        : base.replace(/_scope$/i, "").replace(/_/g, " ");
    if (suffix === "capital") {
      return tLocale(locale, "v2.ui.1477245f", "{v0} capital", { v0: label });
    }
    if (mapped || named) {
      return label;
    }
    return tLocale(locale, "v2.ui.2191e755", "Event scope ({v0})", { v0: label });
  }
  return raw;
}

export interface EventFilterState {
  search: string;
  eventType: string;
  flavorKind: "all" | "flavor" | "generic";
  hiddenMode: "all" | "visible_only" | "hidden_only";
  groupKey: string;
  dlc?: string;
  modChange: "all" | "added" | "adjusted";
}

export interface GroupedEventBucket {
  groupKey: string;
  groupTitle: string;
  items: UnifiedEventRecord[];
}

export function filterAndGroupEvents(
  events: ReadonlyArray<UnifiedEventRecord>,
  filter: EventFilterState,
  locale: Locale,
  siteId: SiteId,
  i18n?: I18nRuntime,
): GroupedEventBucket[] {
  const q = filter.search.trim().toLowerCase();
  const buckets = new Map<string, UnifiedEventRecord[]>();

  for (const ev of events) {
    if (filter.eventType && filter.eventType !== "all" && ev.event_type !== filter.eventType) continue;
    if (filter.flavorKind !== "all" && getEventFlavorKind(ev) !== filter.flavorKind) continue;
    if (filter.hiddenMode === "visible_only" && ev.hidden) continue;
    if (filter.hiddenMode === "hidden_only" && !ev.hidden) continue;

    const gKey = getEventGroupKey(ev);
    if (filter.groupKey && filter.groupKey !== "all" && gKey !== filter.groupKey) continue;
    if (filter.dlc && filter.dlc !== "all" && !ev.dlc_ids.includes(filter.dlc)) continue;

    if (siteId !== "vic3" && filter.modChange !== "all") {
      const mc = normalizeModChange(ev, siteId);
      if (!mc || mc.kind !== filter.modChange) continue;
    }

    if (q) {
      const title = getEventTitle(ev, locale, i18n);
      const desc = formatReadableContentText(getEventTextRaw(ev, "desc", locale, i18n), locale, i18n?.dataMessages);
      const flavor = formatReadableContentText(getEventTextRaw(ev, "flavor", locale, i18n), locale, i18n?.dataMessages);
      const gTitle = getEventGroupTitle(gKey, ev, locale, i18n);
      const optTexts = ev.options.map((o, i) => getEventOptionRaw(ev, o, i, locale, i18n)).join("\n");
      const dlcText = ev.dlc_ids.map((id) => `${id} ${getEventDlcInfo(id, i18n).name}`).join(" ");
      const haystack = `${ev.key}\n${gKey}\n${gTitle}\n${title}\n${desc}\n${flavor}\n${optTexts}\n${dlcText}\n${ev.source_file || ""}\n${ev.raw || ""}\n${ev.script?.trigger || ev.trigger_raw || ""}`.toLowerCase();
      if (!haystack.includes(q)) continue;
    }

    const list = buckets.get(gKey) || [];
    list.push(ev);
    buckets.set(gKey, list);
  }

  return [...buckets.entries()]
    .map(([groupKey, items]) => ({
      groupKey,
      groupTitle: getEventGroupTitle(groupKey, items[0], locale, i18n),
      items: items.sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true })),
    }))
    .sort((a, b) => localizedCompare(a.groupTitle, b.groupTitle, locale) || a.groupKey.localeCompare(b.groupKey));
}

// ============================================================================
// 6. Decisions Domain
// ============================================================================

export function getDecisionId(row: DecisionRecord | null | undefined): string {
  if (!row) return "";
  return String(row.id || row.script_key || row.key || "").trim();
}

export function getDecisionLocaleField(
  row: DecisionRecord | null | undefined,
  field: "name" | "desc",
  locale: Locale,
  dataMessages?: Readonly<Record<string, string>>,
  fallback = "",
): string {
  if (!row) return fallback;
  const id = getDecisionId(row);
  if (id && dataMessages?.[`decision:${id}.${field}`]) {
    return dataMessages[`decision:${id}.${field}`];
  }
  const mappedKey = row.loc?.[field];
  if (mappedKey && dataMessages?.[mappedKey]) return dataMessages[mappedKey];
  const locObj = row.locales as Record<string, { name?: string; desc?: string } | undefined> | undefined;
  const raw = pickEmbeddedLocaleBucket(locObj, locale)?.[field] || locObj?.en?.[field] || "";
  if (raw) return raw;
  return fallback;
}

export function getDecisionName(
  row: DecisionRecord,
  locale: Locale,
  dataMessages?: Readonly<Record<string, string>>,
): string {
  const id = getDecisionId(row);
  const raw = getDecisionLocaleField(row, "name", locale, dataMessages, id);
  return formatReadableContentText(raw, locale, dataMessages) || id;
}

export function getDecisionGroupKey(row: DecisionRecord): string {
  return String((row as { source_file?: string }).source_file || "ungrouped").trim() || "ungrouped";
}

export function getDecisionGroupLabel(
  groupKey: string,
  sample: DecisionRecord | undefined,
  locale: Locale,
  dataMessages?: Readonly<Record<string, string>>,
): string {
  const gl = (sample as { group_locales?: { zhHans?: string; en?: string } } | undefined)?.group_locales;
  const locKey = isChineseLocale(locale) ? "zhHans" : "en";
  const embedded = gl?.[locKey] || gl?.en;
  if (embedded) return formatReadableContentText(embedded, locale, dataMessages);
  if (groupKey === "ungrouped") return tLocale(locale, "board.event.ungrouped", "Ungrouped");
  return fileBaseName(groupKey) || groupKey;
}

export interface DecisionFilterState {
  search: string;
  groupKey: string;
  modChange: "all" | "added" | "adjusted";
}

export interface GroupedDecisionBucket {
  groupKey: string;
  groupLabel: string;
  items: DecisionRecord[];
}

export function filterAndGroupDecisions(
  decisions: ReadonlyArray<DecisionRecord>,
  filter: DecisionFilterState,
  locale: Locale,
  siteId: SiteId,
  dataMessages?: Readonly<Record<string, string>>,
): GroupedDecisionBucket[] {
  const q = filter.search.trim().toLowerCase();
  const buckets = new Map<string, DecisionRecord[]>();

  for (const row of decisions) {
    const id = getDecisionId(row);
    if (!id) continue;
    const gKey = getDecisionGroupKey(row);
    if (filter.groupKey && filter.groupKey !== "all" && gKey !== filter.groupKey) continue;

    if (siteId !== "vic3" && filter.modChange !== "all") {
      const mc = normalizeModChange(row, siteId);
      if (!mc || mc.kind !== filter.modChange) continue;
    }

    if (q) {
      const name = getDecisionName(row, locale, dataMessages);
      const desc = formatReadableContentText(
        getDecisionLocaleField(row, "desc", locale, dataMessages),
        locale,
        dataMessages,
      );
      const gLabel = getDecisionGroupLabel(gKey, row, locale, dataMessages);
      const dlcText = getDecisionDlcIds(row).map((dId) => `${dId} ${getEventDlcInfo(dId).name}`).join(" ");
      const raw = String((row as { raw?: string }).raw || "");
      const haystack = `${id}\n${name}\n${desc}\n${gKey}\n${gLabel}\n${dlcText}\n${raw}`.toLowerCase();
      if (!haystack.includes(q)) continue;
    }

    const list = buckets.get(gKey) || [];
    list.push(row);
    buckets.set(gKey, list);
  }

  return [...buckets.entries()]
    .map(([groupKey, items]) => ({
      groupKey,
      groupLabel: getDecisionGroupLabel(groupKey, items[0], locale, dataMessages),
      items: items.sort((a, b) => getDecisionId(a).localeCompare(getDecisionId(b), undefined, { numeric: true })),
    }))
    .sort((a, b) => localizedCompare(a.groupLabel, b.groupLabel, locale) || a.groupKey.localeCompare(b.groupKey));
}

// ============================================================================
// 7. Reverse Event Trigger Index (Journal / Decision / Event -> Target Event)
// ============================================================================

export interface EventTriggerSourceRef {
  kind: "journal" | "decision" | "event";
  id: string;
}

const SOURCE_KIND_ORDER: Readonly<Record<EventTriggerSourceRef["kind"], number>> = {
  journal: 0,
  decision: 1,
  event: 2,
};

/**
 * Builds a reverse lookup index mapping each event key to all journals, decisions,
 * and upstream events that trigger it via `triggered_event_ids`.
 */
export function buildEventReverseTriggers(
  journals: ReadonlyArray<JournalEntryRecord>,
  events: ReadonlyArray<UnifiedEventRecord>,
  decisions: ReadonlyArray<DecisionRecord>,
): Map<string, EventTriggerSourceRef[]> {
  const buckets = new Map<string, Map<string, EventTriggerSourceRef>>();

  const addRef = (targetEventRaw: string, source: EventTriggerSourceRef) => {
    const targetKey = normalizeEventKey(targetEventRaw);
    if (!targetKey || !source.id) return;
    if (source.kind === "event" && targetKey === source.id) return;
    let map = buckets.get(targetKey);
    if (!map) {
      map = new Map();
      buckets.set(targetKey, map);
    }
    map.set(`${source.kind}:${source.id}`, source);
  };

  for (const j of journals) {
    const jId = getJournalId(j);
    const ids = (j as { triggered_event_ids?: string[] }).triggered_event_ids;
    if (!jId || !Array.isArray(ids)) continue;
    for (const evId of ids) addRef(evId, { kind: "journal", id: jId });
  }

  for (const d of decisions) {
    const dId = getDecisionId(d);
    const ids = (d as { triggered_event_ids?: string[] }).triggered_event_ids;
    if (!dId || !Array.isArray(ids)) continue;
    for (const evId of ids) addRef(evId, { kind: "decision", id: dId });
  }

  for (const ev of events) {
    if (!ev.key || !ev.triggered_event_ids.length) continue;
    for (const targetId of ev.triggered_event_ids) {
      addRef(targetId, { kind: "event", id: ev.key });
    }
  }

  const out = new Map<string, EventTriggerSourceRef[]>();
  for (const [targetKey, refMap] of buckets.entries()) {
    const list = [...refMap.values()].sort(
      (a, b) =>
        SOURCE_KIND_ORDER[a.kind] - SOURCE_KIND_ORDER[b.kind] ||
        a.id.localeCompare(b.id, undefined, { numeric: true }),
    );
    out.set(targetKey, list);
  }
  return out;
}

// ============================================================================
// 8. Bidirectional `add_journal_entry` Index (Decision / Event / Journal -> Journal)
// ============================================================================

export type JournalActivationSourceRef = EventTriggerSourceRef;

const JOURNAL_ACTIVATION_KIND_ORDER: Readonly<Record<JournalActivationSourceRef["kind"], number>> = {
  decision: 0,
  journal: 1,
  event: 2,
};

/**
 * Extracts journal IDs activated via `add_journal_entry = { ... type = <je_id> ... }`
 * from one or more Paradox script blocks (with `#` comments stripped).
 */
export function extractActivatedJournalIds(...blocks: Array<string | undefined | null>): string[] {
  const out: string[] = [];
  for (const rawBlock of blocks) {
    if (!rawBlock) continue;
    const cleaned = String(rawBlock).replace(/#[^\r\n]*/g, "");
    for (const m of cleaned.matchAll(/\badd_journal_entry\s*=\s*\{([^{}]*)\}/g)) {
      const typeMatch = m[1].match(/\btype\s*=\s*([a-zA-Z0-9_]+)/);
      if (typeMatch && !out.includes(typeMatch[1])) {
        out.push(typeMatch[1]);
      }
    }
  }
  return out;
}

export function getDecisionActivatedJournalIds(decision: DecisionRecord | null | undefined): string[] {
  if (!decision) return [];
  const rec = decision as { when_taken_raw?: string; raw?: string };
  return extractActivatedJournalIds(rec.when_taken_raw || rec.raw);
}

export function getEventActivatedJournalIds(event: UnifiedEventRecord | null | undefined): string[] {
  if (!event) return [];
  const parts: Array<string | undefined> = [
    event.raw,
    event.immediate_raw,
    event.script?.immediate,
    event.script?.after,
    ...(event.options || []).map((o) => o.script || o.raw),
  ];
  return extractActivatedJournalIds(...parts);
}

export function getJournalActivatedJournalIds(journal: JournalEntryRecord | null | undefined): string[] {
  if (!journal) return [];
  const selfId = getJournalId(journal);
  const raw = String((journal as { raw?: string }).raw || "");
  return extractActivatedJournalIds(raw).filter((id) => id !== selfId);
}

/**
 * Builds reverse activation index mapping each journal ID to all decisions,
 * upstream journals, and events that activate it via `add_journal_entry`.
 */
export function buildJournalActivationSources(
  journals: ReadonlyArray<JournalEntryRecord>,
  events: ReadonlyArray<UnifiedEventRecord>,
  decisions: ReadonlyArray<DecisionRecord>,
): Map<string, JournalActivationSourceRef[]> {
  const validJournalIds = new Set(journals.map((j) => getJournalId(j)).filter(Boolean));
  const buckets = new Map<string, Map<string, JournalActivationSourceRef>>();

  const addRef = (targetJournalId: string, source: JournalActivationSourceRef) => {
    if (!targetJournalId || !validJournalIds.has(targetJournalId) || !source.id) return;
    if (source.kind === "journal" && targetJournalId === source.id) return;
    let map = buckets.get(targetJournalId);
    if (!map) {
      map = new Map();
      buckets.set(targetJournalId, map);
    }
    map.set(`${source.kind}:${source.id}`, source);
  };

  for (const dec of decisions) {
    const dId = getDecisionId(dec);
    if (!dId) continue;
    for (const jId of getDecisionActivatedJournalIds(dec)) {
      addRef(jId, { kind: "decision", id: dId });
    }
  }
  for (const j of journals) {
    const jId = getJournalId(j);
    if (!jId) continue;
    for (const targetId of getJournalActivatedJournalIds(j)) {
      addRef(targetId, { kind: "journal", id: jId });
    }
  }
  for (const ev of events) {
    if (!ev.key) continue;
    for (const targetId of getEventActivatedJournalIds(ev)) {
      addRef(targetId, { kind: "event", id: ev.key });
    }
  }

  const result = new Map<string, JournalActivationSourceRef[]>();
  for (const [jId, map] of buckets.entries()) {
    const list = [...map.values()].sort(
      (a, b) =>
        JOURNAL_ACTIVATION_KIND_ORDER[a.kind] - JOURNAL_ACTIVATION_KIND_ORDER[b.kind] ||
        a.id.localeCompare(b.id, undefined, { numeric: true }),
    );
    result.set(jId, list);
  }
  return result;
}

// ============================================================================
// 8. Mod Change Badge Helper (Strict Non-Bubble-Up Contract)
// ============================================================================

export function getSocietyModChange(
  record: JournalEntryRecord | EventRecord | DecisionRecord | null | undefined,
  siteId: SiteId,
): ModChangeInfo | null {
  if (siteId === "vic3" || !record) return null;
  return normalizeModChange(record, siteId);
}
