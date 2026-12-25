import { cleanVic3Markup } from "./i18n";
import type { Locale } from "./types";

export interface ParsedCustomLocBundle {
  entries: Record<string, string>;
  detectedHeaderLang: string;
  detectedLocale: Locale | null;
  fileCount: number;
  skippedFileCount: number;
  sizeBytes: number;
  sourceName: string;
}

const PDX_HEADER_TO_LOCALE: Readonly<Record<string, Locale>> = {
  l_simp_chinese: "zh-Hans",
  l_trad_chinese: "zh-Hant",
  l_traditional_chinese: "zh-Hant",
  l_english: "en",
  l_japanese: "ja",
  l_korean: "ko",
  l_russian: "ru",
  l_german: "de",
  l_french: "fr",
  l_spanish: "es",
  l_polish: "pl",
  l_braz_por: "pt-BR",
  l_turkish: "tr",
};

const HEADER_RE = /^\s*(l_[a-z_]+)\s*:/i;
const ENTRY_RE = /^\s*([A-Za-z0-9_.\-']+):\d*\s+"((?:\\.|[^"\\])*)"/;

function unescapePdxValue(raw: string): string {
  return raw
    .replace(/\\"/g, "\"")
    .replace(/\\n/g, "\n")
    .replace(/\\t/g, "\t")
    .replace(/\\\\/g, "\\");
}

function expandPdxReferences(
  value: string,
  dict: ReadonlyMap<string, string>,
  depth = 0,
): string {
  if (!value || depth >= 3) return value;
  let out = value;
  if (out.includes("$")) {
    out = out.replace(/\$([A-Za-z0-9_.\-']+)(?:\|([^$]*))?\$/g, (all, k: string, mod?: string) => {
      const hit = dict.get(k);
      if (hit === undefined) return all;
      const expanded = expandPdxReferences(hit, dict, depth + 1);
      if (mod && /l/.test(mod)) return expanded.toLowerCase();
      if (mod && /u/.test(mod)) return expanded.toUpperCase();
      return expanded;
    });
  }
  if (out.includes("[Get")) {
    out = out.replace(
      /\[GetInterestGroupVariant\(\s*['"]([A-Za-z0-9_.\-]+)['"][^)]*\)\.GetName[^\]]*\]/g,
      (all, k: string) => {
        const hit = dict.get(k);
        return hit === undefined ? all : expandPdxReferences(hit, dict, depth + 1);
      },
    );
    out = out.replace(
      /\[Get(?:LawType|Technology|BuildingType|Goods|Ideology|PopType|Religion|Culture|CharacterTrait|StateRegion|StrategicRegion|GeographicRegion|InstitutionType|DecreeType|SubjectType|DiplomaticActionType|CompanyType|Party)\(\s*['"]([A-Za-z0-9_.\-]+)['"]\s*\)\.GetName[^\]]*\]/g,
      (all, k: string) => {
        const hit = dict.get(k);
        return hit === undefined ? all : expandPdxReferences(hit, dict, depth + 1);
      },
    );
  }
  return out;
}

/**
 * Parses one or more Paradox `.yml` localization files (pure client-side, zero upload).
 * Supports single `.yml`, multi-select `.yml`, and full `localization/<lang>` folder uploads.
 */
export function parseParadoxYmlContents(
  files: ReadonlyArray<{ name: string; relativePath?: string; content: string; size?: number }>,
): ParsedCustomLocBundle {
  const rawMap = new Map<string, string>();
  const headerCounts = new Map<string, number>();
  let fileCount = 0;
  let skippedFileCount = 0;
  let sizeBytes = 0;

  // Deterministic order: replace/ folder files override base files (matching Clausewitz load order)
  const sorted = [...files].sort((a, b) => {
    const pa = (a.relativePath || a.name).replace(/\\/g, "/");
    const pb = (b.relativePath || b.name).replace(/\\/g, "/");
    const ra = /(?:^|\/)replace\//i.test(pa) ? 1 : 0;
    const rb = /(?:^|\/)replace\//i.test(pb) ? 1 : 0;
    if (ra !== rb) return ra - rb;
    return pa.localeCompare(pb);
  });

  for (const file of sorted) {
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".yml") && !lowerName.endsWith(".yaml")) {
      skippedFileCount += 1;
      continue;
    }
    fileCount += 1;
    sizeBytes += file.size ?? file.content.length;

    const text = file.content.replace(/^\uFEFF/, "");
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line || /^\s*#/.test(line)) continue;
      const hm = HEADER_RE.exec(line);
      if (hm) {
        const hdr = hm[1].toLowerCase();
        headerCounts.set(hdr, (headerCounts.get(hdr) || 0) + 1);
        continue;
      }
      const em = ENTRY_RE.exec(line);
      if (em) {
        rawMap.set(em[1], unescapePdxValue(em[2]));
      }
    }
  }

  let detectedHeaderLang = "";
  let maxHeaderCount = 0;
  for (const [hdr, cnt] of headerCounts.entries()) {
    if (cnt > maxHeaderCount) {
      maxHeaderCount = cnt;
      detectedHeaderLang = hdr;
    }
  }
  const detectedLocale = detectedHeaderLang ? PDX_HEADER_TO_LOCALE[detectedHeaderLang] ?? null : null;

  const entries: Record<string, string> = {};
  for (const [k, rawVal] of rawMap.entries()) {
    const expanded = expandPdxReferences(rawVal, rawMap, 0);
    const cleaned = cleanVic3Markup(expanded);
    if (cleaned) {
      entries[k] = cleaned;
    }
  }

  let sourceName = "";
  if (sorted.length > 0) {
    const firstRel = (sorted[0].relativePath || "").replace(/\\/g, "/");
    if (firstRel.includes("/")) {
      sourceName = firstRel.split("/")[0];
    } else if (fileCount === 1) {
      sourceName = sorted[0].name;
    } else {
      sourceName = `${sorted[0].name} (+${fileCount - 1})`;
    }
  }

  return {
    entries,
    detectedHeaderLang,
    detectedLocale,
    fileCount,
    skippedFileCount,
    sizeBytes,
    sourceName: sourceName || "custom-localization",
  };
}

/**
 * Reads browser `FileList` / `File[]` asynchronously and parses all `.yml` files.
 * If `targetLocale === "zh-Hant"` and the imported pack is `l_simp_chinese`,
 * lazily loads `zh-hant-runtime` to convert imported strings to Traditional Chinese.
 */
export async function parseParadoxYmlFiles(
  fileList: FileList | ReadonlyArray<File>,
  targetLocale?: Locale,
): Promise<ParsedCustomLocBundle> {
  const arr = Array.from(fileList);
  const ymlCandidates = arr.filter((f) => /\.ya?ml$/i.test(f.name));
  const readItems = await Promise.all(
    ymlCandidates.map(async (f) => ({
      name: f.name,
      relativePath: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name,
      content: await f.text(),
      size: f.size,
    })),
  );

  const parsed = parseParadoxYmlContents(readItems);
  parsed.skippedFileCount += arr.length - ymlCandidates.length;

  if (targetLocale === "zh-Hant" && parsed.detectedHeaderLang === "l_simp_chinese") {
    const { convertSimpTextToZhHant } = await import("./zh-hant-runtime");
    const converted: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed.entries)) {
      converted[k] = convertSimpTextToZhHant(v);
    }
    parsed.entries = converted;
  }

  return parsed;
}
