import rawLocalesConfig from "./locales-config.json";

export const SUPPORTED_LOCALES = [
  "zh-Hans",
  "zh-Hant",
  "en",
  "ja",
  "ko",
  "ru",
  "de",
  "fr",
  "es",
  "pl",
  "pt-BR",
  "tr",
] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];

export interface LocaleConfig {
  code: Locale;
  urlSegment: string;
  aliases: readonly string[];
  nativeName: string;
  shortLabel: string;
  vic3Dir: string;
  intlLocale: string;
  contentKey: string;
  hreflang: string;
  fallbackChain: readonly Locale[];
  isChinese: boolean;
  isGeneratedFromSimpChinese: boolean;
}

export const LOCALE_LIST: readonly LocaleConfig[] = Object.freeze(
  rawLocalesConfig as unknown as LocaleConfig[],
);

export const LOCALE_MAP: Readonly<Record<Locale, LocaleConfig>> = Object.freeze(
  Object.fromEntries(LOCALE_LIST.map((entry) => [entry.code, entry])) as Record<Locale, LocaleConfig>,
);

export const DEFAULT_LOCALE: Locale = "zh-Hans";

const ALIAS_TO_LOCALE = new Map<string, Locale>();
for (const cfg of LOCALE_LIST) {
  ALIAS_TO_LOCALE.set(cfg.code.toLowerCase(), cfg.code);
  ALIAS_TO_LOCALE.set(cfg.urlSegment.toLowerCase(), cfg.code);
  for (const alias of cfg.aliases) {
    ALIAS_TO_LOCALE.set(alias.toLowerCase(), cfg.code);
  }
}

export function isSupportedLocale(value: unknown): value is Locale {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(LOCALE_MAP, value);
}

export function getLocaleConfig(locale: Locale): LocaleConfig {
  return LOCALE_MAP[locale] ?? LOCALE_MAP[DEFAULT_LOCALE];
}

export function localeToSegment(locale: Locale): string {
  return getLocaleConfig(locale).urlSegment;
}

export function segmentToLocale(raw: string | null | undefined): Locale | null {
  if (!raw) return null;
  const normalized = String(raw).trim().toLowerCase().replace(/_/g, "-");
  if (!normalized) return null;
  const exact = ALIAS_TO_LOCALE.get(normalized);
  if (exact) return exact;

  // Match BCP-47 language tags with region/script subtags (e.g. zh-Hant-HK, de-AT, pt-BR)
  if (normalized.startsWith("zh-")) {
    if (/(?:^|-)(?:hant|tw|hk|mo)(?:-|$)/i.test(normalized)) return "zh-Hant";
    return "zh-Hans";
  }
  const base = normalized.split("-")[0];
  return ALIAS_TO_LOCALE.get(base) ?? null;
}

export function getLocaleFallbackChain(locale: Locale): readonly Locale[] {
  return getLocaleConfig(locale).fallbackChain;
}

/**
 * Returns the merge order from lowest-priority fallback to the active locale
 * so Object.assign / spread layers higher-priority messages on top cleanly.
 */
export function getLocaleMergeOrder(locale: Locale): readonly Locale[] {
  return [...getLocaleFallbackChain(locale)].reverse();
}

export function isChineseLocale(locale: Locale): boolean {
  return getLocaleConfig(locale).isChinese;
}

export function getContentLocaleKey(locale: Locale): string {
  return getLocaleConfig(locale).contentKey;
}

export function matchNavigatorLanguages(
  languages: readonly (string | null | undefined)[] | null | undefined,
  fallback: Locale = DEFAULT_LOCALE,
): Locale {
  if (!languages || languages.length === 0) return fallback;
  for (const raw of languages) {
    const matched = segmentToLocale(raw);
    if (matched) return matched;
  }
  return fallback;
}

/**
 * Helper to resolve a localized field from an object keyed by Locale (e.g. SiteManifest labels)
 * strictly following the active locale's fallback chain.
 */
export function resolveLocalizedRecord(
  record: Partial<Record<Locale, string>> | null | undefined,
  locale: Locale,
  fallback = "",
): string {
  if (!record) return fallback;
  for (const candidate of getLocaleFallbackChain(locale)) {
    const val = record[candidate];
    if (val) return val;
  }
  return record.en ?? record["zh-Hans"] ?? fallback;
}
