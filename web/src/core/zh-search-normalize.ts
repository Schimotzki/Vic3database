import tradToSimpMap from "./zh-simp-trad-map.json";

const TRAD_TO_SIMP: Record<string, string> = tradToSimpMap;

/**
 * Normalizes Traditional Chinese characters into Simplified Chinese for unified
 * cross-script matching in GlobalSearchModal (only imported inside the lazy-loaded
 * search chunk; zero impact on initial bundle size).
 */
export function normalizeChineseScript(text: string): string {
  const raw = String(text || "");
  if (!raw || !/[\u3400-\u9fff]/.test(raw)) return raw;
  let changed = false;
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    const mapped = TRAD_TO_SIMP[ch];
    if (mapped) {
      out += mapped;
      changed = true;
    } else {
      out += ch;
    }
  }
  return changed ? out : raw;
}
