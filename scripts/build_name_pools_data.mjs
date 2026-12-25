import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = process.cwd();
const args = parseArgs(process.argv.slice(2));
const versionDir = path.resolve(root, args["version-dir"] || "site/versions/1.15.3");
const reportPath = path.resolve(root, args.report || "output/culture-names/culture-names.json");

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

const report = readJson(reportPath);
if (!Array.isArray(report.cultures)) {
  throw new Error("文化姓名池报告缺少 cultures 数组");
}
fs.mkdirSync(versionDir, { recursive: true });

const culturesDataPath = path.join(versionDir, "data-cultures.js");
const cultureMetaByKey = new Map();
if (fs.existsSync(culturesDataPath)) {
  const culturesChunk = readWindowValue(culturesDataPath, "VIC3_DATA_CHUNK");
  for (const culture of culturesChunk.cultures || []) {
    cultureMetaByKey.set(culture.key, culture);
  }
}

const dictZh = {};
const dictEn = {};
const nativeOverrides = {};
const missingZhSet = new Set();
const missingEnSet = new Set();

const compactPools = report.cultures.map((culture) => {
  const meta = cultureMetaByKey.get(culture.key);
  const heritageGroupKey = meta?.heritage?.group_key || "";
  const languageGroupKey = meta?.language?.group_key || "";
  const colorHex = meta?.color?.hex || culture.color_hex || "";

  const needNativeOverride =
    Boolean(culture.native_locale) &&
    culture.native_locale !== "simp_chinese" &&
    culture.native_locale !== "english";

  if (needNativeOverride && !nativeOverrides[culture.native_locale]) {
    nativeOverrides[culture.native_locale] = {};
  }
  const localeMap = needNativeOverride ? nativeOverrides[culture.native_locale] : null;

  const compactFieldPools = {};
  for (const poolKey of NAME_POOL_KEYS) {
    const pool = culture.name_pools?.[poolKey] || { count: 0, duplicate_count: 0, entries: [] };
    const keys = [];
    for (const entry of pool.entries || []) {
      const k = entry.key;
      keys.push(k);
      if (!(k in dictZh)) dictZh[k] = entry.name_zh;
      if (!(k in dictEn)) dictEn[k] = entry.name_en;
      if (!entry.name_zh_found) missingZhSet.add(k);
      if (!entry.name_en_found) missingEnSet.add(k);
      if (localeMap && entry.name_native && entry.name_native !== entry.name_en) {
        if (!(k in localeMap)) localeMap[k] = entry.name_native;
      }
    }
    compactFieldPools[poolKey] = {
      count: pool.count || keys.length,
      duplicate_count: pool.duplicate_count || 0,
      keys,
    };
  }

  return {
    id: culture.id,
    key: culture.key,
    name_zh: culture.name_zh,
    name_en: culture.name_en,
    color_hex: colorHex,
    religion_key: culture.religion_key || "",
    heritage_key: culture.heritage_key || "",
    heritage_group_key: heritageGroupKey,
    language_key: culture.language_key || "",
    language_group_key: languageGroupKey,
    name_format: culture.name_format || "first_last",
    native_source: culture.native_source || "latin_from_en",
    native_locale: culture.native_locale || "",
    native_script_zh: culture.native_script_zh || "",
    native_script_en: culture.native_script_en || "",
    native_lang_label_zh: culture.native_lang_label_zh || "",
    native_lang_label_en: culture.native_lang_label_en || "",
    name_entry_count: culture.name_entry_count || 0,
    unique_name_count: culture.unique_name_count || 0,
    non_empty_pool_count: culture.non_empty_pool_count || 0,
    has_female_last_names: Boolean(culture.has_female_last_names),
    name_pools: compactFieldPools,
    source_file: culture.source_file || "common/cultures/00_cultures.txt",
  };
});

const namePoolData = {
  namePools: compactPools,
  namePoolDictionary: {
    zh: dictZh,
    en: dictEn,
    nativeOverrides,
    missingZh: [...missingZhSet].sort(),
    missingEn: [...missingEnSet].sort(),
  },
  namePoolStats: {
    ...report.stats,
    schema_version: report.schema_version || 2,
    source_game_version: report.source_game_version || "",
    source_game_branch: report.source_game_branch || "",
    generated_at: report.generated_at || "",
  },
};

const chunkPath = path.join(versionDir, "data-name-pools.js");
writeChunk(chunkPath, namePoolData);

const indexPath = path.join(versionDir, "data-index.js");
const index = readWindowValue(indexPath, "VIC3_DATA_INDEX");
index.chunks = index.chunks || {};
index.chunks["name-pool"] = {
  files: ["data-name-pools.js"],
  keys: ["namePools", "namePoolDictionary", "namePoolStats"],
  counts: {
    namePools: namePoolData.namePools.length,
    namePoolEntries: namePoolData.namePoolStats.name_pool_entries || 0,
  },
};
for (const locale of index.locales?.supported || ["zh-Hans", "en"]) {
  index.locales = index.locales || {};
  index.locales.chunks = index.locales.chunks || {};
  index.locales.chunks[locale] = index.locales.chunks[locale] || {};
  index.locales.chunks[locale]["name-pool"] = { files: [], missing: 0 };
}

const searchPath = path.join(versionDir, "search-index.js");
if (fs.existsSync(searchPath)) {
  const searchIndex = readWindowValue(searchPath, "VIC3_SEARCH_INDEX");
  const filteredEntries = (searchIndex.entries || []).filter((entry) => entry.kind !== "namePool");
  const namePoolEntries = namePoolData.namePools.map((item) => ({
    kind: "namePool",
    id: `namePool:${item.key}`,
    key: item.key,
    names: {
      "zh-Hans": item.name_zh || item.name_en || item.key,
      en: item.name_en || item.name_zh || item.key,
    },
  }));
  searchIndex.entries = [...filteredEntries, ...namePoolEntries];
  const searchSource = `window.VIC3_SEARCH_INDEX = ${JSON.stringify(searchIndex)};\n`;
  fs.writeFileSync(searchPath, searchSource, "utf8");
  if (index.search_index) {
    index.search_index = { ...index.search_index, sha256: sha256Text(searchSource) };
  }
}

writeWindowValue(indexPath, "VIC3_DATA_INDEX", index);

const chunkBytes = fs.statSync(chunkPath).size;
console.log(JSON.stringify({
  version_dir: path.relative(root, versionDir),
  name_pools: namePoolData.namePools.length,
  name_pool_entries: namePoolData.namePoolStats.name_pool_entries,
  unique_dict_keys: Object.keys(dictZh).length,
  native_override_locales: Object.fromEntries(Object.entries(nativeOverrides).map(([k, v]) => [k, Object.keys(v).length])),
  chunk_size_kb: Math.round((chunkBytes / 1024) * 10) / 10,
}, null, 2));

function parseArgs(argv) {
  const result = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) continue;
    result[arg.slice(2)] = argv[index + 1] && !argv[index + 1].startsWith("--") ? argv[++index] : true;
  }
  return result;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
}

function writeChunk(file, value) {
  fs.writeFileSync(file, `window.VIC3_DATA_CHUNK = ${JSON.stringify(value)};\n`, "utf8");
}

function readWindowValue(file, name) {
  const source = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  const prefix = `window.${name} = `;
  if (!source.startsWith(prefix)) throw new Error(`无法读取 ${file} 中的 ${name}`);
  return JSON.parse(source.slice(prefix.length).replace(/;\s*$/, ""));
}

function writeWindowValue(file, name, value) {
  fs.writeFileSync(file, `window.${name} = ${JSON.stringify(value)};\n`, "utf8");
}

function sha256Text(value) {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}
