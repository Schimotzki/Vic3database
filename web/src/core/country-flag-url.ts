import { preferWebpAssetUrl } from "./i18n";
import type { CountryFlagEntry } from "./types";

/**
 * Lightweight standalone helper extracted from country-engine.ts so top-level shell
 * components (e.g. SaveStatusBar) do not pull the entire 1,500-line country engine
 * into the initial entry chunk.
 */
export function getCountryDefaultFlagUrl(
  tag: string,
  flagMap: Readonly<Record<string, CountryFlagEntry>>,
): string {
  if (!tag) return "";
  const variants = flagMap[tag]?.variants || [];
  if (variants.length === 0) return "";
  const raw = variants.find((v) => v.key === tag)?.image || variants[0]?.image || "";
  return preferWebpAssetUrl(raw);
}
