import { pickBilingualText } from "../i18n";
import { isChineseLocale } from "../locales-config";
import { cleanVic3Markup, entityText, localizedCompare, type I18nRuntime, tLocale } from "@/core/i18n";
import { getEventDlcInfo } from "@/core/domain/society-engine";
import { normalizeModChange } from "@/core/site-manifest";
import type {
  CharacterPortraitEntry,
  CharacterRecord,
  CharacterTraitModifierEntry,
  CharacterTraitRecord,
  CompanyRecord,
  CountryRecord,
  CultureRecord,
  Locale,
  ModChangeInfo,
  NamePoolDictEntry,
  NamePoolDictionary,
  NamePoolRecord,
  ReligionRecord,
  SiteId,
} from "@/core/types";

export type CharacterSubTab = "characters" | "traits" | "name-pools";
export type CharacterViewMode = "list" | "gallery";
export type CharacterSortKey = "default" | "name" | "birth" | "dna";
export type CharacterTraitSortKey = "type" | "name" | "count";

export interface ParsedCharacterRoute {
  tab: CharacterSubTab;
  selectedKey: string;
}

export const CHARACTER_APPEARANCE_OPTIONS: ReadonlyArray<{
  key: string;
  labelKey: string;
  shortKey: string;
  zh: string;
  en: string;
}> = [
  {
    key: "starting",
    labelKey: "board.character.appearance.starting",
    shortKey: "board.character.appearance.filterStarting",
    zh: "开局在场",
    en: "Starting (1836)",
  },
  {
    key: "template",
    labelKey: "board.character.appearance.template",
    shortKey: "board.character.appearance.filterTemplate",
    zh: "历史模板",
    en: "Historical Template",
  },
  {
    key: "event_inline",
    labelKey: "board.character.appearance.eventInline",
    shortKey: "board.character.appearance.filterEventInline",
    zh: "事件或日志生成",
    en: "Event / Journal Spawned",
  },
];

export const CHARACTER_ROLE_OPTIONS: ReadonlyArray<{
  key: string;
  labelKey: string;
  zh: string;
  en: string;
}> = [
  { key: "ruler", labelKey: "enum.characterRole.ruler", zh: "统治者", en: "Ruler" },
  { key: "heir", labelKey: "enum.characterRole.heir", zh: "继任者", en: "Heir" },
  { key: "politician", labelKey: "enum.characterRole.politician", zh: "政治家", en: "Politician" },
  { key: "agitator", labelKey: "enum.characterRole.agitator", zh: "鼓动者", en: "Agitator" },
  { key: "general", labelKey: "enum.characterRole.general", zh: "陆军将领", en: "General" },
  { key: "admiral", labelKey: "enum.characterRole.admiral", zh: "海军将领", en: "Admiral" },
  { key: "executive", labelKey: "enum.characterRole.executive", zh: "执行官", en: "Executive" },
  { key: "magnate", labelKey: "enum.characterRole.magnate", zh: "权贵", en: "Magnate" },
  { key: "notable", labelKey: "enum.characterRole.notable", zh: "重要角色", en: "Notable" },
];

export const CHARACTER_TRAIT_TYPE_OPTIONS: ReadonlyArray<{
  key: string;
  labelKey: string;
  zh: string;
  en: string;
}> = [
  { key: "personality", labelKey: "enum.characterTraitType.personality", zh: "性格", en: "Personality" },
  { key: "skill", labelKey: "enum.characterTraitType.skill", zh: "技能", en: "Skill" },
  { key: "condition", labelKey: "enum.characterTraitType.condition", zh: "状况", en: "Condition" },
];

export const CHARACTER_TRAIT_MODIFIER_SCOPES: ReadonlyArray<{
  key: string;
  labelKey: string;
  zh: string;
  en: string;
  icons: string[];
}> = [
  {
    key: "character",
    labelKey: "board.characterTrait.scope.character",
    zh: "作为角色",
    en: "As Character",
    icons: ["/assets/concept-icons/character.png"],
  },
  {
    key: "command",
    labelKey: "board.characterTrait.scope.command",
    zh: "作为指挥官",
    en: "As Commander",
    icons: ["/assets/character-roles/general.webp", "/assets/character-roles/admiral.webp"],
  },
  {
    key: "country",
    labelKey: "board.characterTrait.scope.country",
    zh: "作为统治者",
    en: "As Ruler",
    icons: ["/assets/character-roles/ruler.webp"],
  },
  {
    key: "interest_group",
    labelKey: "board.characterTrait.scope.interestGroup",
    zh: "作为利益集团领袖",
    en: "As IG Leader",
    icons: ["/assets/character-roles/politician.webp"],
  },
  {
    key: "agitator",
    labelKey: "board.characterTrait.scope.agitator",
    zh: "作为鼓动者",
    en: "As Agitator",
    icons: ["/assets/character-roles/agitator.webp"],
  },
  {
    key: "executive",
    labelKey: "board.characterTrait.scope.executive",
    zh: "作为执行官",
    en: "As Executive",
    icons: ["/assets/character-roles/executive.webp"],
  },
];

export const CHARACTER_TRAIT_TIER_ROMAN = ["I", "II", "III", "IV", "V"] as const;

export const NAME_POOL_FIELDS: ReadonlyArray<{
  key: string;
  labelKey: string;
  zh: string;
  en: string;
  group: "first" | "last";
  gender: "male" | "female" | "any";
  tier: "common" | "noble" | "regal";
}> = [
  { key: "male_common_first_names", labelKey: "board.namePool.maleCommonFirst", zh: "男性常用名", en: "Male Common First", group: "first", gender: "male", tier: "common" },
  { key: "female_common_first_names", labelKey: "board.namePool.femaleCommonFirst", zh: "女性常用名", en: "Female Common First", group: "first", gender: "female", tier: "common" },
  { key: "male_noble_first_names", labelKey: "board.namePool.maleNobleFirst", zh: "男性贵族名", en: "Male Noble First", group: "first", gender: "male", tier: "noble" },
  { key: "female_noble_first_names", labelKey: "board.namePool.femaleNobleFirst", zh: "女性贵族名", en: "Female Noble First", group: "first", gender: "female", tier: "noble" },
  { key: "male_regal_first_names", labelKey: "board.namePool.maleRegalFirst", zh: "男性王室名", en: "Male Regal First", group: "first", gender: "male", tier: "regal" },
  { key: "female_regal_first_names", labelKey: "board.namePool.femaleRegalFirst", zh: "女性王室名", en: "Female Regal First", group: "first", gender: "female", tier: "regal" },
  { key: "common_last_names", labelKey: "board.namePool.commonLast", zh: "常用姓氏", en: "Common Last", group: "last", gender: "any", tier: "common" },
  { key: "female_common_last_names", labelKey: "board.namePool.femaleCommonLast", zh: "女性常用姓氏", en: "Female Common Last", group: "last", gender: "female", tier: "common" },
  { key: "noble_last_names", labelKey: "board.namePool.nobleLast", zh: "贵族姓氏", en: "Noble Last", group: "last", gender: "any", tier: "noble" },
  { key: "female_noble_last_names", labelKey: "board.namePool.femaleNobleLast", zh: "女性贵族姓氏", en: "Female Noble Last", group: "last", gender: "female", tier: "noble" },
  { key: "regal_last_names", labelKey: "board.namePool.regalLast", zh: "王室姓氏", en: "Regal Last", group: "last", gender: "any", tier: "regal" },
  { key: "female_regal_last_names", labelKey: "board.namePool.femaleRegalLast", zh: "女性王室姓氏", en: "Female Regal Last", group: "last", gender: "female", tier: "regal" },
];

const VALID_ROLE_ICONS = new Set([
  "ruler",
  "heir",
  "politician",
  "agitator",
  "general",
  "admiral",
  "executive",
  "magnate",
  "notable",
  "favorite",
]);

const EAST_ASIAN_TIGHT_ZH = new Set([
  "han",
  "yue",
  "hakka",
  "min",
  "miao",
  "yi",
  "zhuang",
  "japanese",
  "korean",
  "vietnamese",
  "manchu",
  "ryukyuan",
]);

export const CHARACTER_DEFAULT_PORTRAIT_URL = "/assets/character-roles/default-portrait.webp";

export function parseCharacterRoute(routePath: string): ParsedCharacterRoute {
  const clean = routePath.replace(/\/+$/, "") || "/character";
  if (clean === "/character/traits") {
    return { tab: "traits", selectedKey: "" };
  }
  if (clean.startsWith("/character/traits/")) {
    return {
      tab: "traits",
      selectedKey: decodeURIComponent(clean.slice("/character/traits/".length)),
    };
  }
  if (clean === "/character/name-pools") {
    return { tab: "name-pools", selectedKey: "" };
  }
  if (clean.startsWith("/character/name-pools/")) {
    return {
      tab: "name-pools",
      selectedKey: decodeURIComponent(clean.slice("/character/name-pools/".length)),
    };
  }
  if (clean.startsWith("/character/")) {
    return {
      tab: "characters",
      selectedKey: decodeURIComponent(clean.slice("/character/".length)),
    };
  }
  return { tab: "characters", selectedKey: "" };
}

export function resolveSiteAssetUrl(rawPath: string | undefined | null, siteId: SiteId): string {
  const raw = String(rawPath || "").trim();
  if (!raw) return "";
  if (/^(?:https?:|data:|\/)/i.test(raw)) return raw;
  const clean = raw.replace(/^\.?\//, "");
  if (siteId === "realism-ai" && clean.startsWith("assets/")) {
    return `/ra/${clean}`;
  }
  if (siteId === "victorian-century" && clean.startsWith("assets/")) {
    return `/vc/${clean}`;
  }
  return `/${clean}`;
}

export function resolveCharacterPortrait(
  character: CharacterRecord | null | undefined,
  portraitsMap: Readonly<Record<string, CharacterPortraitEntry | string>> | null | undefined,
  siteId: SiteId,
): { thumb: string; portrait: string } | null {
  if (!character || !portraitsMap) return null;
  if (character.has_valid_dna === false) return null;
  const entry =
    (character.dna_key ? portraitsMap[character.dna_key] : undefined) ||
    portraitsMap[character.key];
  if (!entry) return null;
  if (typeof entry === "string") {
    const resolved = resolveSiteAssetUrl(entry, siteId);
    return resolved ? { thumb: resolved, portrait: resolved } : null;
  }
  const thumb = resolveSiteAssetUrl(entry.thumb || entry.portrait, siteId);
  const portrait = resolveSiteAssetUrl(entry.portrait || entry.thumb, siteId);
  if (!thumb && !portrait) return null;
  return { thumb: thumb || portrait, portrait: portrait || thumb };
}

export function resolveCharacterTraitIconUrl(
  trait: CharacterTraitRecord | null | undefined,
  siteId: SiteId,
): string {
  if (!trait?.icon) return "";
  return resolveSiteAssetUrl(trait.icon, siteId);
}

export function resolveCharacterRoleIconUrl(roleKey: string | undefined | null): string {
  const key = String(roleKey || "").trim();
  const normalized = VALID_ROLE_ICONS.has(key) ? key : "politician";
  return `/assets/character-roles/${normalized}.webp`;
}

export function resolveCharacterReligionIconUrl(
  religion: ReligionRecord | null | undefined,
  siteId?: SiteId,
): string {
  if (!religion) return "";
  const rawBase =
    String(religion.icon_source || "")
      .split(/[\\/]/)
      .pop()
      ?.replace(/\.(dds|png|tga|webp)$/i, "") || String(religion.key || "");
  if (!rawBase) return "";
  const prefix = siteId === "realism-ai" ? "/ra" : "";
  return `${prefix}/assets/event-icons/religion_icons/${encodeURIComponent(`${rawBase}.webp`)}`;
}

export function getCharacterDisplayName(
  character: CharacterRecord | null | undefined,
  i18n: I18nRuntime,
): string {
  if (!character) return "";
  const localized = entityText(i18n, character, "name", "");
  if (localized && localized !== character.key && localized !== character.loc?.name) {
    return localized;
  }
  if (character.legacy_display_name) {
    const pick =
      pickBilingualText(i18n.locale, character.legacy_display_name.zh || character.legacy_display_name.en, character.legacy_display_name.en || character.legacy_display_name.zh);
    if (pick) return cleanVic3Markup(pick);
  }
  return character.key;
}

export function getCharacterTraitName(
  traitOrKey: CharacterTraitRecord | string | null | undefined,
  byTrait: ReadonlyMap<string, CharacterTraitRecord>,
  i18n: I18nRuntime,
): string {
  const key = typeof traitOrKey === "string" ? traitOrKey : traitOrKey?.key || "";
  if (!key) return "";
  const trait = typeof traitOrKey === "string" ? byTrait.get(key) : traitOrKey;
  if (trait) {
    const label = entityText(i18n, trait, "name", "");
    if (label && label !== trait.loc?.name) return label;
  }
  const msgId = `character_trait:${key}.name`;
  const msg = i18n.dataMessages[msgId] || i18n.uiMessages[msgId] || "";
  return msg ? cleanVic3Markup(msg) : key.replaceAll("_", " ");
}

export function getCharacterTraitDesc(
  trait: CharacterTraitRecord | null | undefined,
  i18n: I18nRuntime,
): string {
  if (!trait) return "";
  const desc = entityText(i18n, trait, "desc", "");
  if (desc && desc !== trait.loc?.desc) return desc;
  const msgId = `character_trait:${trait.key}.desc`;
  const msg = i18n.dataMessages[msgId] || i18n.uiMessages[msgId] || "";
  return msg ? cleanVic3Markup(msg) : "";
}

export function getCharacterRoleLabel(roleKey: string, i18n: I18nRuntime): string {
  const hit = CHARACTER_ROLE_OPTIONS.find((opt) => opt.key === roleKey);
  if (hit) {
    return i18n.uiMessages[hit.labelKey] || (pickBilingualText(i18n.locale, hit.zh, hit.en));
  }
  if (roleKey === "favorite") {
    return i18n.uiMessages["enum.characterRole.favorite"] || (tLocale(i18n.locale, "enum.characterRole.favorite", "Favorite"));
  }
  return String(roleKey || "").replaceAll("_", " ");
}

export function getCharacterAppearanceLabel(appearanceKey: string, i18n: I18nRuntime): string {
  const hit = CHARACTER_APPEARANCE_OPTIONS.find((opt) => opt.key === appearanceKey);
  if (hit) {
    return i18n.uiMessages[hit.labelKey] || (pickBilingualText(i18n.locale, hit.zh, hit.en));
  }
  if (appearanceKey === "event") {
    return (
      i18n.uiMessages["board.character.appearance.event"] ||
      (tLocale(i18n.locale, "board.character.appearance.event", "Event Triggered"))
    );
  }
  return String(appearanceKey || "");
}

export function getCharacterTraitTypeLabel(typeKey: string | undefined, i18n: I18nRuntime): string {
  const hit = CHARACTER_TRAIT_TYPE_OPTIONS.find((opt) => opt.key === typeKey);
  if (hit) {
    return i18n.uiMessages[hit.labelKey] || (pickBilingualText(i18n.locale, hit.zh, hit.en));
  }
  return String(typeKey || "");
}

export function getCharacterModChange(
  record: CharacterRecord | CharacterTraitRecord | NamePoolRecord | null | undefined,
  siteId: SiteId,
): ModChangeInfo | null {
  if (!record || siteId === "vic3") return null;
  return normalizeModChange(record, siteId);
}

export function getCharacterOrderedCountryTags(character: CharacterRecord | null | undefined): string[] {
  if (!character) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of [...(character.starting_country_tags || []), ...(character.country_tags || [])]) {
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
  }
  return out;
}

export function normalizeCharacterDnaSourcePath(rawPath?: string | null): string {
  const normalized = String(rawPath || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .trim();
  if (!normalized) return "";
  const stripped = normalized.replace(/^(?:common\/dna_data\/)+/i, "");
  return `common/dna_data/${stripped}`;
}

export function getCharacterTimeWindowSummary(
  character: CharacterRecord | null | undefined,
  locale: Locale,
): string {
  if (!character) return "";
  if (character.earliest_usage_date || character.latest_usage_date) {
    return `${character.earliest_usage_date || "?"} – ${character.latest_usage_date || "?"}`;
  }
  if (character.birth_date) {
    return tLocale(locale, "v2.ui.c93f1882", "Born {v0}", { v0: character.birth_date });
  }
  if (character.age != null && String(character.age).trim() !== "") {
    return tLocale(locale, "v2.ui.b32703f3", "Age {v0}", { v0: character.age });
  }
  return "";
}

export function extractDateYear(dateText?: string | null): number {
  const m = String(dateText || "").match(/^(\d{4})\b/);
  return m ? Number(m[1]) : Number.NaN;
}

export function parseFilterYear(raw?: string | null): number {
  const text = String(raw ?? "").trim();
  if (!text) return Number.NaN;
  const num = Number(text);
  return Number.isFinite(num) ? Math.trunc(num) : Number.NaN;
}

export function matchesCharacterYearRange(
  character: CharacterRecord,
  startRaw?: string,
  endRaw?: string,
): boolean {
  const startVal = parseFilterYear(startRaw);
  const endVal = parseFilterYear(endRaw);
  const hasStart = Number.isFinite(startVal);
  const hasEnd = Number.isFinite(endVal);
  if (!hasStart && !hasEnd) return true;
  let low = hasStart ? startVal : -Infinity;
  let high = hasEnd ? endVal : Infinity;
  if (hasStart && hasEnd && low > high) {
    [low, high] = [high, low];
  }
  const eY = extractDateYear(character.earliest_usage_date);
  const lY = extractDateYear(character.latest_usage_date);
  if (Number.isFinite(eY) || Number.isFinite(lY)) {
    const start = Number.isFinite(eY) ? eY : lY;
    const end = Number.isFinite(lY) ? lY : eY;
    return end >= low && start <= high;
  }
  if (character.primary_appearance === "starting" || (character.appearances || []).includes("starting")) {
    return 1836 >= low && 1836 <= high;
  }
  const bY = extractDateYear(character.birth_date);
  if (Number.isFinite(bY)) {
    return bY + 75 >= low && bY + 18 <= high;
  }
  return false;
}

export interface CharacterFilterState {
  search: string;
  viewMode: CharacterViewMode;
  onlyPortrait: boolean;
  onlyValidDna: boolean;
  appearances: ReadonlySet<string>;
  roles: ReadonlySet<string>;
  countries: ReadonlySet<string>;
  cultures: ReadonlySet<string>;
  religions: ReadonlySet<string>;
  interestGroups: ReadonlySet<string>;
  ideologies: ReadonlySet<string>;
  dlcs: ReadonlySet<string>;
  modChangeKinds: ReadonlySet<string>;
  yearStart: string;
  yearEnd: string;
  sort: CharacterSortKey;
}

export interface CharacterLookupMaps {
  i18n: I18nRuntime;
  siteId: SiteId;
  portraitsMap: Readonly<Record<string, CharacterPortraitEntry | string>>;
  byTag: ReadonlyMap<string, CountryRecord>;
  byCulture: ReadonlyMap<string, CultureRecord>;
  byReligion: ReadonlyMap<string, ReligionRecord>;
  byTrait: ReadonlyMap<string, CharacterTraitRecord>;
  byCompany: ReadonlyMap<string, CompanyRecord>;
}

export function buildCharacterSearchBlob(
  character: CharacterRecord,
  ctx: CharacterLookupMaps,
): string {
  const { i18n, byTag, byCulture, byReligion, byTrait, byCompany } = ctx;
  const cultureKey = String(character.culture_key || "").replace(/^cu:/, "");
  const religionKey = String(character.religion_key || "").replace(/^rel(?:igion)?:/, "");
  const culture = cultureKey && cultureKey !== "primary_culture" ? byCulture.get(cultureKey) : undefined;
  const religion = religionKey ? byReligion.get(religionKey) : undefined;

  const countryTokens = (character.country_tags || []).flatMap((tag) => {
    const c = byTag.get(tag);
    return c ? [tag, entityText(i18n, c, "name", tag)] : [tag];
  });
  const traitTokens = (character.traits || []).flatMap((k) => [k, getCharacterTraitName(k, byTrait, i18n)]);
  const companyTokens = (character.company_keys || []).flatMap((k) => {
    const comp = byCompany.get(k);
    return comp ? [k, entityText(i18n, comp, "name", k)] : [k];
  });

  return [
    character.key,
    getCharacterDisplayName(character, i18n),
    ...(character.roles || []).map((r) => `${r} ${getCharacterRoleLabel(r, i18n)}`),
    ...countryTokens,
    culture ? `${culture.key} ${entityText(i18n, culture, "name", culture.key)}` : "",
    religion ? `${religion.key} ${entityText(i18n, religion, "name", religion.key)}` : "",
    character.interest_group_key,
    character.ideology_key,
    character.dna_key,
    character.birth_date,
    character.earliest_usage_date,
    character.latest_usage_date,
    ...traitTokens,
    ...companyTokens,
    ...(character.references?.events || []),
    ...(character.references?.journals || []),
    ...(character.references?.decisions || []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase();
}

export function filterAndSortCharacters(
  characters: ReadonlyArray<CharacterRecord>,
  filters: CharacterFilterState,
  ctx: CharacterLookupMaps,
  searchBlobs?: ReadonlyMap<string, string>,
): CharacterRecord[] {
  const needle = filters.search.trim().toLocaleLowerCase();
  const locale = ctx.i18n.locale;

  const matched = characters.filter((ch) => {
    const hasPortrait = Boolean(resolveCharacterPortrait(ch, ctx.portraitsMap, ctx.siteId));
    if (filters.viewMode === "gallery" && !hasPortrait) return false;
    if (filters.onlyPortrait && !hasPortrait) return false;
    if (filters.onlyValidDna && !ch.has_valid_dna) return false;

    if (filters.appearances.size > 0) {
      const apps = new Set([ch.primary_appearance, ...(ch.appearances || [])]);
      const hit = [...filters.appearances].some((a) =>
        a === "event_inline" ? apps.has("event_inline") || apps.has("event") : apps.has(a),
      );
      if (!hit) return false;
    }

    if (filters.roles.size > 0) {
      const roles = new Set(ch.roles || []);
      if (![...filters.roles].some((r) => roles.has(r))) return false;
    }

    if (filters.countries.size > 0) {
      const tags = new Set(ch.country_tags || []);
      if (![...filters.countries].some((tag) => tags.has(tag))) return false;
    }

    if (filters.cultures.size > 0) {
      const ck = String(ch.culture_key || "").replace(/^cu:/, "");
      if (!filters.cultures.has(ck)) return false;
    }

    if (filters.religions.size > 0) {
      const rk = String(ch.religion_key || "").replace(/^rel(?:igion)?:/, "");
      if (!filters.religions.has(rk)) return false;
    }

    if (filters.interestGroups.size > 0) {
      if (!filters.interestGroups.has(ch.interest_group_key || "")) return false;
    }

    if (filters.ideologies.size > 0) {
      if (!filters.ideologies.has(ch.ideology_key || "")) return false;
    }

    if (filters.dlcs.size > 0) {
      const dlcs = ch.dlc_keys?.length ? ch.dlc_keys : ["base"];
      if (!dlcs.some((d) => filters.dlcs.has(d))) return false;
    }

    if (filters.modChangeKinds.size > 0) {
      const mc = getCharacterModChange(ch, ctx.siteId);
      if (!mc || !filters.modChangeKinds.has(mc.kind)) return false;
    }

    if (filters.yearStart || filters.yearEnd) {
      if (!matchesCharacterYearRange(ch, filters.yearStart, filters.yearEnd)) return false;
    }

    if (needle) {
      const blob = searchBlobs?.get(ch.key) ?? buildCharacterSearchBlob(ch, ctx);
      if (!blob.includes(needle)) return false;
    }

    return true;
  });

  matched.sort((left, right) => {
    if (filters.sort === "name") {
      return (
        localizedCompare(
          getCharacterDisplayName(left, ctx.i18n),
          getCharacterDisplayName(right, ctx.i18n),
          locale,
        ) || left.key.localeCompare(right.key)
      );
    }
    if (filters.sort === "birth") {
      const ld = left.birth_date || left.earliest_usage_date || "9999";
      const rd = right.birth_date || right.earliest_usage_date || "9999";
      return ld.localeCompare(rd) || left.key.localeCompare(right.key);
    }
    if (filters.sort === "dna") {
      const lp = resolveCharacterPortrait(left, ctx.portraitsMap, ctx.siteId)
        ? 2
        : left.has_valid_dna
          ? 1
          : 0;
      const rp = resolveCharacterPortrait(right, ctx.portraitsMap, ctx.siteId)
        ? 2
        : right.has_valid_dna
          ? 1
          : 0;
      return (
        rp - lp ||
        localizedCompare(
          getCharacterDisplayName(left, ctx.i18n),
          getCharacterDisplayName(right, ctx.i18n),
          locale,
        )
      );
    }
    const rankApp = (c: CharacterRecord) =>
      c.primary_appearance === "starting" ? 0 : c.primary_appearance === "template" ? 1 : 2;
    return rankApp(left) - rankApp(right) || left.key.localeCompare(right.key);
  });

  return matched;
}

export interface CharacterTraitFilterState {
  search: string;
  types: ReadonlySet<string>;
  scopes: ReadonlySet<string>;
  modChangeKinds: ReadonlySet<string>;
  sort: CharacterTraitSortKey;
}

export function getTraitModifierLabel(mod: CharacterTraitModifierEntry, i18n: I18nRuntime): string {
  const fromEntity = entityText(i18n, mod, "name", "");
  if (fromEntity && fromEntity !== mod.key) return fromEntity;
  const fallbackKey = `modifier:${mod.key}.name`;
  const fromData = i18n.dataMessages[fallbackKey] || i18n.uiMessages[fallbackKey] || "";
  return fromData ? cleanVic3Markup(fromData) : mod.key.replaceAll("_", " ");
}

export function formatTraitModifierValue(mod: CharacterTraitModifierEntry, locale: Locale): string {
  const num = Number(mod.value);
  if (!Number.isFinite(num)) return String(mod.value_raw || "");
  if (mod.percent) {
    const pct = Number((num * 100).toFixed(2));
    const sign = pct > 0 ? "+" : "";
    return `${sign}${new Intl.NumberFormat(tLocale(locale, "v2.ui.218b02c9", "en-US"), { maximumFractionDigits: 2 }).format(pct)}%`;
  }
  const rounded = Number(num.toFixed(3));
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${new Intl.NumberFormat(tLocale(locale, "v2.ui.218b02c9", "en-US"), { maximumFractionDigits: 3 }).format(rounded)}`;
}

export function getTraitModifierPolarityClass(mod: CharacterTraitModifierEntry): "is-good" | "is-bad" | "is-neutral" {
  const p = String(mod.polarity || "neutral").toLowerCase();
  if (p === "good" || p === "positive") return "is-good";
  if (p === "bad" || p === "negative") return "is-bad";
  return "is-neutral";
}

const CHARACTER_TRAIT_TYPE_ORDER: Readonly<Record<string, number>> = {
  personality: 0,
  skill: 1,
  condition: 2,
};

const NON_CHAIN_PREREQUISITE_TRAITS = new Set(["inexperienced", "trait_child"]);

export interface GridPaginationMetrics {
  cols: number;
  pageSize: number;
}

export const GALLERY_ROW_OPTIONS = [3, 4, 6, 8] as const;
export const LIST_ROW_OPTIONS = [4, 6, 8, 12] as const;
export const DEFAULT_GALLERY_ROWS = 4;
export const DEFAULT_LIST_ROWS = 6;

/**
 * Computes responsive grid column count and row-aligned page size so every full
 * page fills complete rows cleanly across ultra-wide, desktop, and mobile widths.
 */
export function computeResponsiveGridPagination(
  viewMode: CharacterViewMode,
  containerWidth: number,
  rowsPerPage: number,
): GridPaginationMetrics {
  const safeWidth = Math.max(240, Math.floor(containerWidth || 0));
  const safeRows = Math.max(1, Math.trunc(rowsPerPage || 1));
  if (viewMode === "gallery") {
    const isNarrow = safeWidth <= 680;
    const minW = isNarrow ? 146 : 172;
    const gap = 12;
    const cols = Math.max(1, Math.floor((safeWidth + gap) / (minW + gap)));
    return { cols, pageSize: cols * safeRows };
  }
  if (safeWidth <= 680) {
    return { cols: 1, pageSize: safeRows * 3 };
  }
  const minW = 330;
  const gap = 10;
  const cols = Math.max(1, Math.floor((safeWidth + gap) / (minW + gap)));
  return { cols, pageSize: cols * safeRows };
}

export function filterAndSortCharacterTraits(
  traits: ReadonlyArray<CharacterTraitRecord>,
  filters: CharacterTraitFilterState,
  byTrait: ReadonlyMap<string, CharacterTraitRecord>,
  i18n: I18nRuntime,
  siteId: SiteId,
): CharacterTraitRecord[] {
  const needle = filters.search.trim().toLocaleLowerCase();
  const matched = traits.filter((tr) => {
    if (filters.types.size > 0 && !filters.types.has(tr.type || "personality")) {
      return false;
    }
    if (filters.scopes.size > 0) {
      const mods = tr.modifiers || {};
      if (![...filters.scopes].some((sc) => (mods[sc] || []).length > 0)) return false;
    }
    if (filters.modChangeKinds.size > 0) {
      const mc = getCharacterModChange(tr, siteId);
      if (!mc || !filters.modChangeKinds.has(mc.kind)) return false;
    }
    if (needle) {
      const modTexts = Object.values(tr.modifiers || {})
        .flat()
        .flatMap((m) => [m.key, getTraitModifierLabel(m, i18n)]);
      const blob = [
        tr.key,
        getCharacterTraitName(tr, byTrait, i18n),
        getCharacterTraitDesc(tr, i18n),
        tr.type,
        ...modTexts,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase();
      if (!blob.includes(needle)) return false;
    }
    return true;
  });

  matched.sort((a, b) => {
    if (filters.sort === "name") {
      return (
        localizedCompare(
          getCharacterTraitName(a, byTrait, i18n),
          getCharacterTraitName(b, byTrait, i18n),
          i18n.locale,
        ) || a.key.localeCompare(b.key)
      );
    }
    if (filters.sort === "count") {
      return (b.character_count || 0) - (a.character_count || 0) || a.key.localeCompare(b.key);
    }
    const rankA = CHARACTER_TRAIT_TYPE_ORDER[String(a.type || "")] ?? 99;
    const rankB = CHARACTER_TRAIT_TYPE_ORDER[String(b.type || "")] ?? 99;
    return (
      rankA - rankB ||
      String(a.type || "").localeCompare(String(b.type || "")) ||
      (a.value ?? 99) - (b.value ?? 99) ||
      a.key.localeCompare(b.key)
    );
  });

  return matched;
}

/**
 * Builds strict linear directed upgrade chains (I -> II -> III) from `replace_keys`,
 * ignoring universal prerequisites (`inexperienced`, `trait_child`) and rejecting
 * star/branching mutual-exclusion clusters (e.g. multiple flavor traits replacing one base trait).
 */
export function buildCharacterTraitChains(
  traits: ReadonlyArray<CharacterTraitRecord>,
): Map<string, CharacterTraitRecord[]> {
  const byKey = new Map(traits.map((tr) => [tr.key, tr]));
  const adj = new Map<string, Set<string>>();

  const isUpgradableEdge = (lowKey: string, highKey: string) => {
    if (
      !lowKey ||
      !highKey ||
      NON_CHAIN_PREREQUISITE_TRAITS.has(lowKey) ||
      NON_CHAIN_PREREQUISITE_TRAITS.has(highKey)
    ) {
      return false;
    }
    const low = byKey.get(lowKey);
    const high = byKey.get(highKey);
    if (!low || !high) return false;
    return (
      (high.replace_keys || []).includes(lowKey) &&
      !(low.replace_keys || []).includes(highKey)
    );
  };

  for (const tr of traits) {
    for (const targetKey of tr.replace_keys || []) {
      if (!isUpgradableEdge(targetKey, tr.key)) continue;
      if (!adj.has(targetKey)) adj.set(targetKey, new Set());
      if (!adj.has(tr.key)) adj.set(tr.key, new Set());
      adj.get(targetKey)!.add(tr.key);
      adj.get(tr.key)!.add(targetKey);
    }
  }

  const visited = new Set<string>();
  const chainMap = new Map<string, CharacterTraitRecord[]>();

  for (const key of adj.keys()) {
    if (visited.has(key)) continue;
    const compKeys: string[] = [];
    const queue = [key];
    visited.add(key);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      compKeys.push(cur);
      for (const next of adj.get(cur) || []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    if (compKeys.length < 2) continue;

    // Verify the component forms a unique total-order topological chain (no branching/stars/cycles)
    const inDeg = new Map<string, number>();
    const outEdges = new Map<string, string[]>();
    for (const k of compKeys) {
      inDeg.set(k, 0);
      outEdges.set(k, []);
    }
    for (const lowKey of compKeys) {
      for (const highKey of compKeys) {
        if (lowKey === highKey) continue;
        if (isUpgradableEdge(lowKey, highKey)) {
          outEdges.get(lowKey)!.push(highKey);
          inDeg.set(highKey, (inDeg.get(highKey) || 0) + 1);
        }
      }
    }

    let frontier = compKeys.filter((k) => (inDeg.get(k) || 0) === 0);
    const ordered: CharacterTraitRecord[] = [];
    let isLinear = true;

    while (frontier.length > 0) {
      if (frontier.length !== 1) {
        isLinear = false;
        break;
      }
      const cur = frontier[0];
      const item = byKey.get(cur);
      if (item) ordered.push(item);
      const nextFrontier: string[] = [];
      for (const nxt of outEdges.get(cur) || []) {
        const nextDeg = (inDeg.get(nxt) || 0) - 1;
        inDeg.set(nxt, nextDeg);
        if (nextDeg === 0) nextFrontier.push(nxt);
      }
      frontier = nextFrontier;
    }

    if (
      isLinear &&
      ordered.length === compKeys.length &&
      ordered.every((item, idx) =>
        idx === 0 ? true : isUpgradableEdge(ordered[idx - 1].key, item.key),
      )
    ) {
      for (const item of ordered) {
        chainMap.set(item.key, ordered);
      }
    }
  }

  return chainMap;
}

export function getCharacterDlcInfo(dlcKey: string, i18n: I18nRuntime) {
  return getEventDlcInfo(dlcKey, i18n);
}

/* ───────────────────────── Name Pools Helpers ───────────────────────── */

export function getNamePoolCultureLabel(pool: NamePoolRecord, locale: Locale): string {
  if (!isChineseLocale(locale)) return pool.name_en || pool.name_zh || pool.key;
  return pool.name_zh || pool.name_en || pool.key;
}

export function getNamePoolMap(pool: NamePoolRecord | null | undefined): Record<string, string[]> {
  const raw = pool?.name_pools || pool?.pools || {};
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (Array.isArray(v)) {
      out[k] = v;
    } else if (v && typeof v === "object" && Array.isArray(v.keys)) {
      out[k] = v.keys;
    }
  }
  return out;
}

export function getNamePoolEntryCount(pool: NamePoolRecord | null | undefined): number {
  if (!pool) return 0;
  if (typeof pool.name_entry_count === "number") return pool.name_entry_count;
  if (typeof pool.total_entries === "number") return pool.total_entries;
  return Object.values(getNamePoolMap(pool)).reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0);
}

export function resolveNamePoolEntry(
  rawKey: string,
  dictionary: NamePoolDictionary | null | undefined,
  cultureKey = "",
): { key: string; zh: string; en: string; native: string } {
  const legacyHit: NamePoolDictEntry | undefined = dictionary?.byKey?.[rawKey];
  if (legacyHit) {
    return {
      key: rawKey,
      zh: legacyHit.zh || legacyHit.en || rawKey,
      en: legacyHit.en || rawKey,
      native: legacyHit.native || "",
    };
  }
  const zh = dictionary?.zh?.[rawKey] || "";
  const en = dictionary?.en?.[rawKey] || "";
  const nativeOverride = cultureKey ? dictionary?.nativeOverrides?.[cultureKey]?.[rawKey] || "" : "";
  return {
    key: rawKey,
    zh: zh || en || rawKey,
    en: en || rawKey,
    native: nativeOverride,
  };
}

export interface NamePoolSearchHit {
  pool: NamePoolRecord;
  matchedByCulture: boolean;
  matchedNames: Array<{ key: string; zh: string; en: string; native: string }>;
}

/**
 * Searches name pools by BOTH culture name/key AND reverse-lookup of any
 * character name entry (zh / en / native / key) inside the pool.
 */
export function searchNamePoolsWithReverseLookup(
  pools: ReadonlyArray<NamePoolRecord>,
  dictionary: NamePoolDictionary | null | undefined,
  query: string,
  locale: Locale,
): NamePoolSearchHit[] {
  const needle = query.trim().toLocaleLowerCase();
  const hits: NamePoolSearchHit[] = [];

  for (const pool of pools) {
    if (!needle) {
      hits.push({ pool, matchedByCulture: true, matchedNames: [] });
      continue;
    }
    const cultureBlob = `${pool.key} ${pool.name_zh || ""} ${pool.name_en || ""}`.toLocaleLowerCase();
    const matchedByCulture = cultureBlob.includes(needle);
    const matchedNames: Array<{ key: string; zh: string; en: string; native: string }> = [];
    const seenKeys = new Set<string>();
    const poolMap = getNamePoolMap(pool);

    for (const rawList of Object.values(poolMap)) {
      for (const rawKey of rawList) {
        if (seenKeys.has(rawKey)) continue;
        const entry = resolveNamePoolEntry(rawKey, dictionary, pool.key);
        const entryBlob = `${entry.key} ${entry.zh} ${entry.en} ${entry.native}`.toLocaleLowerCase();
        if (entryBlob.includes(needle)) {
          seenKeys.add(rawKey);
          matchedNames.push(entry);
          if (matchedNames.length >= 6) break;
        }
      }
      if (matchedNames.length >= 6) break;
    }

    if (matchedByCulture || matchedNames.length > 0) {
      hits.push({ pool, matchedByCulture, matchedNames });
    }
  }

  hits.sort((a, b) => {
    if (a.matchedByCulture !== b.matchedByCulture) return a.matchedByCulture ? -1 : 1;
    if (b.matchedNames.length !== a.matchedNames.length) return b.matchedNames.length - a.matchedNames.length;
    return localizedCompare(
      getNamePoolCultureLabel(a.pool, locale),
      getNamePoolCultureLabel(b.pool, locale),
      locale,
    );
  });

  return hits;
}

export interface GeneratedNameResult {
  poolKey: string;
  cultureLabel: string;
  gender: "male" | "female";
  rank: "common" | "noble" | "regal";
  firstKey: string;
  lastKey: string;
  zh: string;
  en: string;
  native: string;
  scriptSnippet: string;
}

export function generateNameFromPool(
  pool: NamePoolRecord,
  dictionary: NamePoolDictionary | null | undefined,
  locale: Locale,
  opts: { gender: "random" | "male" | "female"; rank: "random" | "common" | "noble" | "regal" },
  rng: () => number = Math.random,
): GeneratedNameResult | null {
  const pools = getNamePoolMap(pool);
  const gender: "male" | "female" =
    opts.gender === "random" ? (rng() < 0.5 ? "male" : "female") : opts.gender;
  const rank: "common" | "noble" | "regal" =
    opts.rank === "random"
      ? (["common", "noble", "regal"] as const)[Math.floor(rng() * 3)]
      : opts.rank;

  const firstOrder =
    rank === "regal"
      ? [`${gender}_regal_first_names`, `${gender}_noble_first_names`, `${gender}_common_first_names`]
      : rank === "noble"
        ? [`${gender}_noble_first_names`, `${gender}_common_first_names`, `${gender}_regal_first_names`]
        : [`${gender}_common_first_names`, `${gender}_noble_first_names`, `${gender}_regal_first_names`];

  const lastOrder =
    gender === "female"
      ? rank === "regal"
        ? ["female_regal_last_names", "regal_last_names", "female_noble_last_names", "noble_last_names", "female_common_last_names", "common_last_names"]
        : rank === "noble"
          ? ["female_noble_last_names", "noble_last_names", "female_common_last_names", "common_last_names"]
          : ["female_common_last_names", "common_last_names", "female_noble_last_names", "noble_last_names"]
      : rank === "regal"
        ? ["regal_last_names", "noble_last_names", "common_last_names"]
        : rank === "noble"
          ? ["noble_last_names", "common_last_names"]
          : ["common_last_names", "noble_last_names"];

  const pickFrom = (keys: string[]): string => {
    for (const field of keys) {
      const list = pools[field];
      if (Array.isArray(list) && list.length > 0) {
        return list[Math.floor(rng() * list.length)] || "";
      }
    }
    return "";
  };

  const firstKey = pickFrom(firstOrder);
  const lastKey = pickFrom(lastOrder);
  if (!firstKey && !lastKey) return null;

  const first = firstKey ? resolveNamePoolEntry(firstKey, dictionary, pool.key) : null;
  const last = lastKey ? resolveNamePoolEntry(lastKey, dictionary, pool.key) : null;
  const surnameFirst =
    pool.name_format === "last_first" ||
    pool.name_format === "surname_first" ||
    EAST_ASIAN_TIGHT_ZH.has(pool.key);
  const tightZh = EAST_ASIAN_TIGHT_ZH.has(pool.key);

  const joinParts = (a?: string, b?: string, sep = " ") => [a, b].filter(Boolean).join(sep);

  const zh = surnameFirst
    ? joinParts(last?.zh, first?.zh, tightZh ? "" : "·")
    : joinParts(first?.zh, last?.zh, "·");
  const en = surnameFirst
    ? joinParts(last?.en, first?.en, " ")
    : joinParts(first?.en, last?.en, " ");
  const native = surnameFirst
    ? joinParts(last?.native, first?.native, tightZh ? "" : " ")
    : joinParts(first?.native, last?.native, " ");

  const lines = [
    firstKey ? `first_name = ${firstKey}` : "",
    lastKey ? `last_name = ${lastKey}` : "",
    `culture = cu:${pool.key}`,
    gender === "female" ? "female = yes" : "",
  ].filter(Boolean);

  return {
    poolKey: pool.key,
    cultureLabel: getNamePoolCultureLabel(pool, locale),
    gender,
    rank,
    firstKey,
    lastKey,
    zh,
    en,
    native,
    scriptSnippet: lines.join("\n"),
  };
}
