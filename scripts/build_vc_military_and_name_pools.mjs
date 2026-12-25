import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();
const GAME_PATH = "D:\\SteamLibrary\\steamapps\\common\\Victoria 3";
const MOD_PATH = "D:\\SteamLibrary\\steamapps\\workshop\\content\\529340\\3219394272";
const BASELINE_DB = path.join(ROOT, "database", "vic3_1.15.3");
const TMP_ROOT = path.join(ROOT, "output", "vc_tmp_extract");
const VC_SITE_DIR = path.join(ROOT, "site", "vc");
const VC_STANDALONE_DIR = path.join(ROOT, "Victorian Century Database");

const NAME_POOL_KEYS = [
  "male_common_first_names",
  "female_common_first_names",
  "male_noble_first_names",
  "female_noble_first_names",
  "male_regal_first_names",
  "female_regal_first_names",
  "common_last_names",
  "female_common_last_names",
  "noble_last_names",
  "female_noble_last_names",
  "regal_last_names",
  "female_regal_last_names",
];

function sha256Text(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

function readWindowGlobal(filePath, key) {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(filePath, "utf8"), ctx, { filename: filePath });
  return ctx.window[key];
}

function parseLocalizationDirs(dirs) {
  const map = new Map();
  const walkYml = (dir) => {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walkYml(full);
      } else if (entry.isFile() && entry.name.endsWith(".yml")) {
        const text = fs.readFileSync(full, "utf8").replace(/^\uFEFF/, "");
        for (const line of text.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("l_")) continue;
          const m = trimmed.match(/^([A-Za-z0-9_.:-]+):\d*\s+"((?:\\.|[^"])*)"/);
          if (!m) continue;
          const val = m[2].replace(/\\"/g, '"').replace(/\\n/g, "\n");
          map.set(m[1], val);
        }
      }
    }
  };
  for (const dir of dirs) walkYml(dir);
  return map;
}

function stripComments(source) {
  let out = "";
  let inQuotes = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '"' && source[i - 1] !== "\\") {
      inQuotes = !inQuotes;
      out += ch;
      continue;
    }
    if (!inQuotes && ch === "#") {
      while (i < source.length && source[i] !== "\n") i += 1;
      out += "\n";
      continue;
    }
    out += ch;
  }
  return out;
}

function extractTopLevelBlocks(source) {
  const clean = stripComments(source.replace(/^\uFEFF/, ""));
  const blocks = [];
  let i = 0;
  while (i < clean.length) {
    while (i < clean.length && /\s/.test(clean[i])) i += 1;
    if (i >= clean.length) break;
    const eqIdx = clean.indexOf("=", i);
    if (eqIdx < 0) break;
    const rawHeader = clean.slice(i, eqIdx).trim();
    let j = eqIdx + 1;
    while (j < clean.length && /\s/.test(clean[j])) j += 1;
    if (clean[j] !== "{") {
      while (j < clean.length && clean[j] !== "\n") j += 1;
      i = j + 1;
      continue;
    }
    let depth = 0;
    const start = j + 1;
    while (j < clean.length) {
      if (clean[j] === '"') {
        j += 1;
        while (j < clean.length && !(clean[j] === '"' && clean[j - 1] !== "\\")) j += 1;
      } else if (clean[j] === "{") {
        depth += 1;
      } else if (clean[j] === "}") {
        depth -= 1;
        if (depth === 0) break;
      }
      j += 1;
    }
    const body = clean.slice(start, j);
    const key = rawHeader.replace(/^(?:REPLACE_OR_CREATE|REPLACE|INJECT|TRY_INJECT):/i, "").trim();
    const directiveMatch = rawHeader.match(/^(REPLACE_OR_CREATE|REPLACE|INJECT|TRY_INJECT):/i);
    blocks.push({ key, directive: directiveMatch ? directiveMatch[1].toUpperCase() : "CREATE", body });
    i = j + 1;
  }
  return blocks;
}

function extractFieldListItems(body, fieldName) {
  const re = new RegExp(`(?:^|\\n)\\s*${fieldName}\\s*=\\s*\\{`, "m");
  const m = re.exec(body);
  if (!m) return null;
  let j = m.index + m[0].length;
  let depth = 1;
  const start = j;
  while (j < body.length && depth > 0) {
    if (body[j] === '"') {
      j += 1;
      while (j < body.length && !(body[j] === '"' && body[j - 1] !== "\\")) j += 1;
    } else if (body[j] === "{") depth += 1;
    else if (body[j] === "}") depth -= 1;
    j += 1;
  }
  const inner = body.slice(start, j - 1);
  const items = [];
  for (const tok of inner.matchAll(/"([^"]+)"|([^\s{}]+)/g)) {
    const val = (tok[1] || tok[2] || "").trim();
    if (val) items.push(val);
  }
  return items;
}

function patchVcLawAmendmentsLocalization(wikiOutDir) {
  const extractedZhPath = path.join(wikiOutDir, "locale-laws.zh-Hans.js");
  const targetZhPath = path.join(VC_SITE_DIR, "locale-laws.zh-Hans.js");
  if (!fs.existsSync(extractedZhPath) || !fs.existsSync(targetZhPath)) return 0;

  const extractedChunks = readWindowGlobal(extractedZhPath, "VIC3_LOCALE_CHUNKS") || {};
  const extractedMsgs = Object.values(extractedChunks)[0]?.messages || {};
  const targetChunks = readWindowGlobal(targetZhPath, "VIC3_LOCALE_CHUNKS") || {};
  const targetId = Object.keys(targetChunks)[0];
  if (!targetId) return 0;
  const targetMsgs = targetChunks[targetId].messages || {};

  let patched = 0;
  for (const [k, v] of Object.entries(extractedMsgs)) {
    if (k.startsWith("lawAmendment:") && v && !targetMsgs[k]) {
      targetMsgs[k] = v;
      patched += 1;
    }
  }
  if (!patched) return 0;

  const nextSource = `window.VIC3_LOCALE_CHUNKS = window.VIC3_LOCALE_CHUNKS || {};\nwindow.VIC3_LOCALE_CHUNKS[${JSON.stringify(targetId)}] = ${JSON.stringify({ locale: "zh-Hans", messages: targetMsgs })};\n`;
  fs.writeFileSync(targetZhPath, nextSource, "utf8");

  const idxPath = path.join(VC_SITE_DIR, "data-index.js");
  const idx = readWindowGlobal(idxPath, "VIC3_DATA_INDEX");
  const lawFiles = idx?.locales?.chunks?.["zh-Hans"]?.law?.files || [];
  if (lawFiles[0]) {
    lawFiles[0].sha256 = sha256Text(nextSource);
    const missing = Object.values(targetMsgs).filter((val) => !val).length;
    lawFiles[0].missing = missing;
    idx.locales.chunks["zh-Hans"].law.missing = missing;
    fs.writeFileSync(idxPath, `window.VIC3_DATA_INDEX = ${JSON.stringify(idx)};\n`, "utf8");
  }
  return patched;
}

function buildVcCultureNamesReport() {
  const baseReportPath = path.join(ROOT, "output", "culture-names", "culture-names.json");
  const baseReport = JSON.parse(fs.readFileSync(baseReportPath, "utf8"));
  const vcCulturesChunk = readWindowGlobal(path.join(VC_SITE_DIR, "data-cultures.js"), "VIC3_DATA_CHUNK");
  const vcCultureMetaByKey = new Map((vcCulturesChunk.cultures || []).map((c) => [c.key, c]));

  const locZh = parseLocalizationDirs([
    path.join(GAME_PATH, "game", "localization", "simp_chinese"),
    path.join(MOD_PATH, "localization", "simp_chinese"),
  ]);
  const locEn = parseLocalizationDirs([
    path.join(GAME_PATH, "game", "localization", "english"),
    path.join(MOD_PATH, "localization", "english"),
  ]);
  const vcLocZhChunk = readWindowGlobal(path.join(VC_SITE_DIR, "locale-cultures.zh-Hans.js"), "VIC3_LOCALE_CHUNKS");
  const vcLocEnChunk = readWindowGlobal(path.join(VC_SITE_DIR, "locale-cultures.en.js"), "VIC3_LOCALE_CHUNKS");
  const vcCultZh = Object.values(vcLocZhChunk || {})[0]?.messages || {};
  const vcCultEn = Object.values(vcLocEnChunk || {})[0]?.messages || {};

  const existingZhDict = new Map();
  const existingEnDict = new Map();
  const existingNativeDict = new Map();
  for (const c of baseReport.cultures || []) {
    for (const pool of Object.values(c.name_pools || {})) {
      for (const e of pool.entries || []) {
        if (e.name_zh_found) existingZhDict.set(e.key, e.name_zh);
        if (e.name_en_found) existingEnDict.set(e.key, e.name_en);
        if (e.name_native_found && e.name_native) existingNativeDict.set(`${c.native_locale}:${e.key}`, e.name_native);
      }
    }
  }

  const cultureMap = new Map((baseReport.cultures || []).map((c) => [c.key, structuredClone(c)]));
  const vcCultureDir = path.join(MOD_PATH, "common", "cultures");
  const vcFiles = fs.existsSync(vcCultureDir) ? fs.readdirSync(vcCultureDir).filter((f) => f.endsWith(".txt")).sort() : [];

  const lookupZh = (k) => locZh.get(k) || existingZhDict.get(k) || k;
  const lookupEn = (k) => locEn.get(k) || existingEnDict.get(k) || k;
  const hasZh = (k) => locZh.has(k) || existingZhDict.has(k);
  const hasEn = (k) => locEn.has(k) || existingEnDict.has(k);

  for (const file of vcFiles) {
    const blocks = extractTopLevelBlocks(fs.readFileSync(path.join(vcCultureDir, file), "utf8"));
    for (const block of blocks) {
      const prev = cultureMap.get(block.key);
      const meta = vcCultureMetaByKey.get(block.key);
      const pools = prev && block.directive === "INJECT" ? structuredClone(prev.name_pools) : {};
      for (const poolKey of NAME_POOL_KEYS) {
        const parsedItems = extractFieldListItems(block.body, poolKey);
        const finalKeys = parsedItems !== null
          ? (block.directive === "INJECT" && pools[poolKey]?.entries ? [...pools[poolKey].entries.map((e) => e.key), ...parsedItems] : parsedItems)
          : (pools[poolKey]?.entries ? pools[poolKey].entries.map((e) => e.key) : []);
        const uniq = new Set(finalKeys);
        const entries = finalKeys.map((k) => {
          const nativeVal = prev?.native_locale ? (existingNativeDict.get(`${prev.native_locale}:${k}`) || "") : "";
          return {
            key: k,
            name_zh: lookupZh(k),
            name_en: lookupEn(k),
            name_native: nativeVal,
            name_zh_found: hasZh(k),
            name_en_found: hasEn(k),
            name_native_found: Boolean(nativeVal),
          };
        });
        pools[poolKey] = {
          count: entries.length,
          duplicate_count: entries.length - uniq.size,
          invalid_count: finalKeys.filter((k) => !k || /[\s#{}]/.test(k)).length,
          entries,
        };
      }

      let nameEntryCount = 0;
      let nonEmptyPoolCount = 0;
      const uniqAll = new Set();
      for (const pool of Object.values(pools)) {
        nameEntryCount += pool.count;
        if (pool.count > 0) nonEmptyPoolCount += 1;
        for (const e of pool.entries) uniqAll.add(e.key);
      }

      const langKey = meta?.language?.key || prev?.language_key || "";
      const defaultNative = langKey === "language_francophone"
        ? {
            native_source: "official_latin",
            native_locale: "french",
            native_script_zh: "拉丁字母（法语）",
            native_script_en: "Latin (French)",
            native_lang_label_zh: "法语官方拼写",
            native_lang_label_en: "French (Official)",
          }
        : {
            native_source: prev?.native_source || "latin_from_en",
            native_locale: prev?.native_locale || "english",
            native_script_zh: prev?.native_script_zh || "拉丁字母",
            native_script_en: prev?.native_script_en || "Latin script",
            native_lang_label_zh: prev?.native_lang_label_zh || "官方拉丁拼写",
            native_lang_label_en: prev?.native_lang_label_en || "Latin spelling (Official)",
          };

      const record = {
        id: `culture:${block.key}`,
        key: block.key,
        name_zh: vcCultZh[`culture:${block.key}.name`] || locZh.get(block.key) || prev?.name_zh || block.key,
        name_en: vcCultEn[`culture:${block.key}.name`] || locEn.get(block.key) || prev?.name_en || block.key,
        color_hex: meta?.color?.hex || prev?.color_hex || "",
        religion_key: meta?.religion?.key || prev?.religion_key || "",
        heritage_key: meta?.heritage?.key || prev?.heritage_key || "",
        language_key: langKey,
        traditions: prev?.traditions || [],
        graphics: prev?.graphics || "",
        name_format: prev?.name_format || "first_last",
        ...defaultNative,
        name_pools: pools,
        name_entry_count: nameEntryCount,
        unique_name_count: uniqAll.size,
        non_empty_pool_count: nonEmptyPoolCount,
        has_female_last_names: Boolean(
          pools.female_common_last_names?.count ||
          pools.female_noble_last_names?.count ||
          pools.female_regal_last_names?.count
        ),
        historical_characters: prev?.historical_characters || [],
        source_file: `common/cultures/${file}`,
      };
      cultureMap.set(block.key, record);
    }
  }

  const cultures = [...cultureMap.values()].sort((a, b) => a.key.localeCompare(b.key));
  let totalEntries = 0;
  let duplicateNameEntries = 0;
  let invalidNamePoolEntries = 0;
  let emptyNamePools = 0;
  let localizationMissingZh = 0;
  let localizationMissingEn = 0;
  let lastFirstCount = 0;
  let femaleLastNameCultureCount = 0;
  const nativeSourceCounts = { official_non_latin: 0, official_latin: 0, latin_from_en: 0, romanized_only: 0 };
  const allKeys = new Set();

  for (const c of cultures) {
    nativeSourceCounts[c.native_source] = (nativeSourceCounts[c.native_source] || 0) + 1;
    if (c.name_format === "last_first") lastFirstCount += 1;
    if (c.has_female_last_names) femaleLastNameCultureCount += 1;
    for (const pool of Object.values(c.name_pools)) {
      totalEntries += pool.count;
      duplicateNameEntries += pool.duplicate_count;
      invalidNamePoolEntries += pool.invalid_count;
      if (pool.count === 0) emptyNamePools += 1;
      for (const e of pool.entries) {
        allKeys.add(e.key);
        if (!e.name_zh_found) localizationMissingZh += 1;
        if (!e.name_en_found) localizationMissingEn += 1;
      }
    }
  }

  const outReport = {
    ...baseReport,
    generated_at: new Date().toISOString(),
    scope: "Victorian Century (1.15.3 + VC Mod)",
    stats: {
      ...baseReport.stats,
      cultures: cultures.length,
      name_pool_entries: totalEntries,
      unique_name_keys: allKeys.size,
      empty_name_pools: emptyNamePools,
      duplicate_name_entries: duplicateNameEntries,
      invalid_name_pool_entries: invalidNamePoolEntries,
      last_first_cultures: lastFirstCount,
      female_last_name_cultures: femaleLastNameCultureCount,
      native_source_counts: nativeSourceCounts,
      localization_missing_zh: localizationMissingZh,
      localization_missing_en: localizationMissingEn,
    },
    cultures,
  };

  const outReportPath = path.join(ROOT, "output", "culture-names", "vc-culture-names.json");
  fs.writeFileSync(outReportPath, JSON.stringify(outReport, null, 2), "utf8");
  return outReportPath;
}

function mergeVcMilitaryFromWiki(wikiDir) {
  const filesToCopy = ["data-military.js", "locale-military.zh-Hans.js", "locale-military.en.js"];
  for (const f of filesToCopy) {
    fs.copyFileSync(path.join(wikiDir, f), path.join(VC_SITE_DIR, f));
  }

  const wikiIndex = readWindowGlobal(path.join(wikiDir, "data-index.js"), "VIC3_DATA_INDEX");
  const vcIndexPath = path.join(VC_SITE_DIR, "data-index.js");
  const vcIndex = readWindowGlobal(vcIndexPath, "VIC3_DATA_INDEX");
  vcIndex.chunks.military = wikiIndex.chunks.military;
  for (const locale of ["zh-Hans", "en"]) {
    vcIndex.locales.chunks[locale].military = wikiIndex.locales.chunks[locale].military;
  }

  const wikiSearch = readWindowGlobal(path.join(wikiDir, "search-index.js"), "VIC3_SEARCH_INDEX");
  const vcSearchPath = path.join(VC_SITE_DIR, "search-index.js");
  const vcSearch = readWindowGlobal(vcSearchPath, "VIC3_SEARCH_INDEX");
  const militarySearchKinds = new Set(["combatUnit", "mobilizationOption", "shipType", "shipModification"]);
  const newMilitarySearchEntries = (wikiSearch.entries || []).filter((e) => militarySearchKinds.has(e.kind));
  const keptOldEntries = (vcSearch.entries || []).filter((e) => !militarySearchKinds.has(e.kind));
  const nextSearchContent = `window.VIC3_SEARCH_INDEX = ${JSON.stringify({ locales: vcSearch.locales || ["zh-Hans", "en"], entries: [...keptOldEntries, ...newMilitarySearchEntries] })};\n`;
  fs.writeFileSync(vcSearchPath, nextSearchContent, "utf8");

  if (vcIndex.locales?.search_index) {
    vcIndex.locales.search_index.sha256 = sha256Text(nextSourceSafe(nextSearchContent));
  }
  fs.writeFileSync(vcIndexPath, `window.VIC3_DATA_INDEX = ${JSON.stringify(vcIndex)};\n`, "utf8");

  return {
    militaryCounts: wikiIndex.chunks.military.counts,
    militarySearchEntries: newMilitarySearchEntries.length,
  };
}

function nextSourceSafe(s) {
  return s;
}

function copyDirectorySync(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDirectorySync(s, d);
    else if (entry.isFile()) fs.copyFileSync(s, d);
  }
}

function syncToStandaloneMirror() {
  if (!fs.existsSync(VC_STANDALONE_DIR)) return;
  for (const rel of [
    "data-military.js",
    "locale-military.zh-Hans.js",
    "locale-military.en.js",
    "data-name-pools.js",
    "data-index.js",
    "search-index.js",
    "locale-laws.zh-Hans.js",
  ]) {
    const src = path.join(VC_SITE_DIR, rel);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(VC_STANDALONE_DIR, rel));
  }
  for (const assetSub of ["combat-units", "mobilization-options", "ship-groups", "ship-types", "ship-modifications", "military-stats"]) {
    const srcAsset = path.join(VC_SITE_DIR, "assets", assetSub);
    const dstAsset = path.join(VC_STANDALONE_DIR, "assets", assetSub);
    if (fs.existsSync(srcAsset) && !fs.existsSync(dstAsset)) {
      copyDirectorySync(srcAsset, dstAsset);
    }
  }
}

function main() {
  if (!fs.existsSync(GAME_PATH) || !fs.existsSync(MOD_PATH)) {
    throw new Error("缺少本地 Victoria 3 游戏目录或 VC Mod 目录");
  }

  fs.rmSync(TMP_ROOT, { recursive: true, force: true });
  const dbOut = path.join(TMP_ROOT, "db");
  const extractOut = path.join(TMP_ROOT, "out");
  const wikiOut = path.join(TMP_ROOT, "wiki");
  fs.mkdirSync(dbOut, { recursive: true });
  fs.mkdirSync(extractOut, { recursive: true });
  fs.mkdirSync(wikiOut, { recursive: true });

  console.log("[1/4] Extracting VC 1.15.3 + Mod dataset into temp dir...");
  execFileSync(process.execPath, [
    path.join(ROOT, "scripts", "extract_vic3_countries.mjs"),
    "--game-path", GAME_PATH,
    "--version", "1.15.3",
    "--out", extractOut,
    "--database", dbOut,
    "--mod-path", MOD_PATH,
    "--dataset-name", "Victorian Century",
  ], { cwd: ROOT, stdio: "inherit" });

  console.log("[2/4] Building VC wiki chunks into temp dir (baseline: vic3_1.15.3)...");
  execFileSync(process.execPath, [
    path.join(ROOT, "scripts", "build_wiki.mjs"),
    "--database", dbOut,
    "--out", wikiOut,
    "--baseline-database", BASELINE_DB,
  ], { cwd: ROOT, stdio: "inherit" });

  console.log("[3/4] Merging military chunk & amendment loc into site/vc...");
  const milResult = mergeVcMilitaryFromWiki(wikiOut);
  const patchedAmendmentsZh = patchVcLawAmendmentsLocalization(wikiOut);

  console.log("[4/4] Building VC culture name pools & updating site/vc...");
  const vcNameReportPath = buildVcCultureNamesReport();
  execFileSync(process.execPath, [
    path.join(ROOT, "scripts", "build_name_pools_data.mjs"),
    "--version-dir", "site/vc",
    "--report", vcNameReportPath,
  ], { cwd: ROOT, stdio: "inherit" });

  syncToStandaloneMirror();
  fs.rmSync(TMP_ROOT, { recursive: true, force: true });

  const finalIdx = readWindowGlobal(path.join(VC_SITE_DIR, "data-index.js"), "VIC3_DATA_INDEX");
  console.log(JSON.stringify({
    build_vc_military_and_name_pools: "ok",
    militaryCounts: milResult.militaryCounts,
    militarySearchEntries: milResult.militarySearchEntries,
    patchedAmendmentsZh,
    namePoolCounts: finalIdx.chunks["name-pool"]?.counts || {},
  }, null, 2));
}

main();
