import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.resolve(here, "../../web/src/core/locales-config.json");

export const LOCALE_LIST = Object.freeze(
  JSON.parse(fs.readFileSync(configPath, "utf8")),
);

export const SUPPORTED_LOCALES = Object.freeze(LOCALE_LIST.map((item) => item.code));

export const LOCALE_MAP = Object.freeze(
  Object.fromEntries(LOCALE_LIST.map((item) => [item.code, item])),
);

export const URL_SEGMENTS = Object.freeze(LOCALE_LIST.map((item) => item.urlSegment));

const ALIAS_TO_LOCALE = new Map();
for (const item of LOCALE_LIST) {
  ALIAS_TO_LOCALE.set(item.code.toLowerCase(), item.code);
  ALIAS_TO_LOCALE.set(item.urlSegment.toLowerCase(), item.code);
  for (const alias of item.aliases || []) {
    ALIAS_TO_LOCALE.set(String(alias).toLowerCase(), item.code);
  }
}

export function getLocaleConfig(code) {
  return LOCALE_MAP[code] || LOCALE_MAP["zh-Hans"];
}

export function localeToSegment(code) {
  return getLocaleConfig(code).urlSegment;
}

export function segmentToLocale(raw) {
  if (!raw) return null;
  const normalized = String(raw).trim().toLowerCase().replace(/_/g, "-");
  if (!normalized) return null;
  const exact = ALIAS_TO_LOCALE.get(normalized);
  if (exact) return exact;
  if (normalized.startsWith("zh-")) {
    if (/(?:^|-)(?:hant|tw|hk|mo)(?:-|$)/i.test(normalized)) return "zh-Hant";
    return "zh-Hans";
  }
  const base = normalized.split("-")[0];
  return ALIAS_TO_LOCALE.get(base) || null;
}

export function getLocaleFallbackChain(code) {
  return getLocaleConfig(code).fallbackChain;
}

export function parseAcceptLanguageHeader(header, fallback = "zh-Hans") {
  const raw = String(header || "").trim();
  if (!raw) return fallback;
  const weighted = [];
  for (const part of raw.split(",")) {
    const tokens = part.trim().split(";");
    const tag = (tokens[0] || "").trim();
    if (!tag) continue;
    let q = 1;
    for (let i = 1; i < tokens.length; i += 1) {
      const m = tokens[i].trim().match(/^q\s*=\s*([0-9.]+)$/i);
      if (m) {
        const parsed = Number.parseFloat(m[1]);
        if (!Number.isNaN(parsed)) q = parsed;
      }
    }
    if (q <= 0) continue;
    const matched = segmentToLocale(tag);
    if (matched) weighted.push({ locale: matched, q });
  }
  weighted.sort((a, b) => b.q - a.q);
  return weighted[0]?.locale || fallback;
}
