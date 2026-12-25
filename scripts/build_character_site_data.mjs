import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { collectCharacterPortraitIndex } from "./build_character_portrait_index.mjs";

const root = process.cwd();
const args = parseArgs(process.argv.slice(2));
const dbDir = path.resolve(args.database || path.join(root, "database", "vic3_1.15.3"));
const outDir = path.resolve(args.out || path.join(root, "site", "versions", "1.15.3"));
const portraitsDir = path.resolve(args["portraits-dir"] || path.join(root, "site", "assets", "character-portraits"));

const charactersRaw = readJson(path.join(dbDir, "characters.json"));
const traitsRaw = readJson(path.join(dbDir, "character_traits.json"));
const refsRaw = readJson(path.join(dbDir, "character_refs.json"));
const statsRaw = readJson(path.join(dbDir, "character_stats.json"));
const zhMessages = readJson(path.join(dbDir, "locales", "characters.zh-Hans.json"));
const enMessages = readJson(path.join(dbDir, "locales", "characters.en.json"));

fs.mkdirSync(outDir, { recursive: true });

// 精简输出字段以控制单 chunk 体积，绝不包含旧式双语内联字段
const characters = charactersRaw.map(compactCharacter);
const characterTraits = traitsRaw.map(compactTrait);
const { characterPortraits, count: portraitCount } = collectCharacterPortraitIndex(portraitsDir);

const chunkPayload = {
  characters,
  characterTraits,
  characterRefs: refsRaw,
  characterStats: statsRaw,
};
const dataChunkPath = path.join(outDir, "data-characters.js");
const dataChunkSource = `window.VIC3_DATA_CHUNK = ${JSON.stringify(chunkPayload)};\n`;
fs.writeFileSync(dataChunkPath, dataChunkSource, "utf8");

const chunkFiles = ["data-characters.js"];
const chunkKeys = ["characters", "characterTraits", "characterRefs", "characterStats"];
if (portraitCount > 0) {
  const portraitChunkPath = path.join(outDir, "data-character-portraits.js");
  fs.writeFileSync(portraitChunkPath, `window.VIC3_DATA_CHUNK = ${JSON.stringify({ characterPortraits })};\n`, "utf8");
  chunkFiles.push("data-character-portraits.js");
  chunkKeys.push("characterPortraits");
} else {
  fs.rmSync(path.join(outDir, "data-character-portraits.js"), { force: true });
}

// 更新 data-index.js
const indexPath = path.join(outDir, "data-index.js");
const index = readWindowValue(indexPath, "VIC3_DATA_INDEX");
index.chunks = index.chunks || {};
index.chunks.character = {
  files: chunkFiles,
  keys: chunkKeys,
  counts: {
    characters: characters.length,
    characterTraits: characterTraits.length,
    withValidDna: statsRaw.with_valid_dna || 0,
    ...(portraitCount > 0 ? { characterPortraits: portraitCount } : {}),
  },
};

const localePayloads = {
  "zh-Hans": zhMessages,
  en: enMessages,
};

index.locales = index.locales || {};
index.locales.chunks = index.locales.chunks || {};
for (const locale of index.locales.supported || ["zh-Hans", "en"]) {
  const messages = reconcileCharacterLocaleMessages(outDir, locale, localePayloads[locale] || {});
  const fileName = `locale-characters.${locale}.js`;
  const chunkId = `${locale}:character:locale-characters`;
  const source = `window.VIC3_LOCALE_CHUNKS = window.VIC3_LOCALE_CHUNKS || {};\nwindow.VIC3_LOCALE_CHUNKS[${JSON.stringify(chunkId)}] = ${JSON.stringify({ locale, messages })};\n`;
  fs.writeFileSync(path.join(outDir, fileName), source, "utf8");
  index.locales.chunks[locale] = index.locales.chunks[locale] || {};
  index.locales.chunks[locale].character = {
    files: [{ id: chunkId, path: fileName, sha256: sha256Text(source), missing: 0 }],
    missing: 0,
  };
}

// 更新 search-index.js（仅替换 character 与 characterTrait，保留其他板块顺序）
const searchPath = path.join(outDir, "search-index.js");
if (fs.existsSync(searchPath)) {
  const searchIndex = readWindowValue(searchPath, "VIC3_SEARCH_INDEX");
  const preserved = (searchIndex.entries || []).filter((entry) => entry.kind !== "character" && entry.kind !== "characterTrait");
  const charSearchEntries = characters.map((ch) => ({
    kind: "character",
    id: `character:${ch.key}`,
    key: ch.key,
    names: {
      "zh-Hans": zhMessages[`character:${ch.key}.name`] || ch.key,
      en: enMessages[`character:${ch.key}.name`] || ch.key,
    },
    ...(ch.country_tags?.length ? { countryTags: ch.country_tags } : {}),
  }));
  const traitSearchEntries = characterTraits.map((tr) => ({
    kind: "characterTrait",
    id: `characterTrait:${tr.key}`,
    key: tr.key,
    names: {
      "zh-Hans": zhMessages[`character_trait:${tr.key}.name`] || tr.key,
      en: enMessages[`character_trait:${tr.key}.name`] || tr.key,
    },
  }));
  searchIndex.entries = [...preserved, ...charSearchEntries, ...traitSearchEntries];
  const searchSource = `window.VIC3_SEARCH_INDEX = ${JSON.stringify(searchIndex)};\n`;
  fs.writeFileSync(searchPath, searchSource, "utf8");
  index.locales.search_index = { ...(index.locales.search_index || {}), path: "search-index.js", sha256: sha256Text(searchSource) };
}

fs.writeFileSync(indexPath, `window.VIC3_DATA_INDEX = ${JSON.stringify(index)};\n`, "utf8");

console.log(JSON.stringify({
  build_character_site_data: "ok",
  out: path.relative(root, outDir).replaceAll("\\", "/"),
  characters: characters.length,
  traits: characterTraits.length,
  portraits: portraitCount,
  data_characters_bytes: Buffer.byteLength(dataChunkSource, "utf8"),
}, null, 2));

function compactCharacter(ch) {
  const out = {
    key: ch.key,
    id: ch.id,
    source_kind: ch.source_kind,
    primary_appearance: ch.primary_appearance,
    appearances: ch.appearances,
    loc: ch.loc,
  };
  if (ch.historical) out.historical = true;
  if (ch.vc_change_kind) out.vc_change_kind = ch.vc_change_kind;
  if (ch.female) out.female = true;
  if (ch.noble) out.noble = true;
  if (ch.name_is_dynamic) out.name_is_dynamic = true;
  if (ch.birth_date) out.birth_date = ch.birth_date;
  if (ch.age) out.age = ch.age;
  if (ch.earliest_usage_date) out.earliest_usage_date = ch.earliest_usage_date;
  if (ch.latest_usage_date) out.latest_usage_date = ch.latest_usage_date;
  if (ch.country_tags?.length) out.country_tags = ch.country_tags;
  if (ch.starting_country_tags?.length) out.starting_country_tags = ch.starting_country_tags;
  if (ch.home_region_key) out.home_region_key = ch.home_region_key;
  if (ch.strategic_region_keys?.length) out.strategic_region_keys = ch.strategic_region_keys;
  if (ch.culture_key) out.culture_key = ch.culture_key;
  if (ch.culture_is_primary) out.culture_is_primary = true;
  if (ch.religion_key) out.religion_key = ch.religion_key;
  if (ch.roles?.length) out.roles = ch.roles;
  if (ch.primary_role) out.primary_role = ch.primary_role;
  if (ch.commander_rank) out.commander_rank = ch.commander_rank;
  if (ch.holding_type) out.holding_type = ch.holding_type;
  if (ch.hq) out.hq = ch.hq;
  if (ch.interest_group_key) out.interest_group_key = ch.interest_group_key;
  if (ch.ideology_key) out.ideology_key = ch.ideology_key;
  if (ch.traits?.length) out.traits = ch.traits;
  if (ch.dlc_keys?.length) out.dlc_keys = ch.dlc_keys;
  if (ch.dna_key) out.dna_key = ch.dna_key;
  if (ch.has_valid_dna) out.has_valid_dna = true;
  if (ch.dna_source_file) {
    const normalized = String(ch.dna_source_file).replaceAll("\\", "/").replace(/^\/+/, "").trim();
    if (normalized) out.dna_source_file = `common/dna_data/${normalized.replace(/^(?:common\/dna_data\/)+/i, "")}`;
  }
  if (ch.company_keys?.length) out.company_keys = ch.company_keys;
  if (ch.usage_blocks?.length) {
    out.usage_blocks = ch.usage_blocks.map((ub) => {
      const compactUb = { kind: ub.kind };
      if (ub.earliest_date) compactUb.earliest_date = ub.earliest_date;
      if (ub.latest_date) compactUb.latest_date = ub.latest_date;
      if (ub.chance) compactUb.chance = ub.chance;
      if (ub.role) compactUb.role = ub.role;
      if (ub.country_trigger_raw) compactUb.country_trigger_raw = ub.country_trigger_raw;
      if (ub.interest_group_trigger_raw) compactUb.interest_group_trigger_raw = ub.interest_group_trigger_raw;
      if (ub.company_trigger_raw) compactUb.company_trigger_raw = ub.company_trigger_raw;
      if (ub.raw) compactUb.raw = ub.raw;
      return compactUb;
    });
  }
  if (ch.on_created_raw) out.on_created_raw = ch.on_created_raw;
  if (ch.trait_generation_raw) out.trait_generation_raw = ch.trait_generation_raw;
  if (ch.inline_trigger_raw) out.inline_trigger_raw = ch.inline_trigger_raw;
  if (ch.starting_history_files?.length) out.starting_history_files = ch.starting_history_files;
  if (ch.starting_overrides?.length) out.starting_overrides = ch.starting_overrides;
  if (ch.references && Object.values(ch.references).some((arr) => Array.isArray(arr) && arr.length > 0)) {
    const refs = {};
    for (const [k, v] of Object.entries(ch.references)) {
      if (Array.isArray(v) && v.length) refs[k] = v;
    }
    out.references = refs;
  }
  if (ch.source_files?.length) out.source_files = ch.source_files;
  return out;
}

function compactTrait(tr) {
  const out = {
    key: tr.key,
    id: tr.id,
    type: tr.type,
    icon: tr.icon,
    character_count: tr.character_count || 0,
    loc: tr.loc,
  };
  if (tr.value !== null && tr.value !== undefined) out.value = tr.value;
  if (tr.vc_change_kind) out.vc_change_kind = tr.vc_change_kind;
  if (tr.replace_keys?.length) out.replace_keys = tr.replace_keys;
  if (tr.replaced_by_keys?.length) out.replaced_by_keys = tr.replaced_by_keys;
  if (tr.affected_naval_mission_types?.length) out.affected_naval_mission_types = tr.affected_naval_mission_types;
  const mods = {};
  for (const [cat, list] of Object.entries(tr.modifiers || {})) {
    if (Array.isArray(list) && list.length) mods[cat] = list;
  }
  if (Object.keys(mods).length) out.modifiers = mods;
  if (tr.possible_raw) out.possible_raw = tr.possible_raw;
  if (tr.weight_raw) out.weight_raw = tr.weight_raw;
  if (tr.source_file) out.source_file = tr.source_file;
  return out;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
}

function readWindowValue(file, name) {
  const source = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  const prefix = `window.${name} = `;
  if (!source.startsWith(prefix)) throw new Error(`无法读取 ${file} 中的 ${name}`);
  return JSON.parse(source.slice(prefix.length).replace(/;\s*$/, ""));
}

function sha256Text(value) {
  return crypto.createHash("sha256").update(String(value).replace(/\r\n/g, "\n"), "utf8").digest("hex");
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith("--")) continue;
    const k = argv[i].slice(2);
    const next = argv[i + 1];
    out[k] = next && !next.startsWith("--") ? (i += 1, next) : true;
  }
  return out;
}

const CHARACTER_LOCALE_FALLBACKS = Object.freeze({
  "zh-Hans": {
    "character:IDA_queen_regent_template.name": "伊达尔摄政王太后（随机名）",
    "character:JAP_backup_emperor_template.name": "大和（随机名）",
    "character:character_template_colonial_governor_business.name": "殖民总督·商贸型（随机名）",
    "character:character_template_colonial_governor_extraction.name": "殖民总督·采掘型（随机名）",
    "character:character_template_colonial_governor_local.name": "殖民总督·本土型（随机名）",
    "character:character_template_colonial_governor_military.name": "殖民总督·军事型（随机名）",
    "character:character_template_colonial_governor_plantation.name": "殖民总督·种植园型（随机名）",
    "character:cvlm_illusive_gentleman.name": "神秘绅士（随机名）",
    "character:cvlm_prince_of_terror.name": "恐怖亲王（随机名）",
    "character:cvlm_unpopular_figurehead.name": "不受欢迎的虚位元首（随机名）",
    "character:inline__ep2_meiji.3__1.name": "大和",
  },
  en: {
    "character:KOR_yi_myongbok.name": "Yi Hui",
    "character:chi_general_yinchang.name": "Yinchang",
    "character:chi_general_yuanchun.name": "Su Yuanchun",
    "character:IDA_queen_regent_template.name": "Idar Queen Regent (Random Name)",
    "character:JAP_backup_emperor_template.name": "Yamato (Random First Name)",
    "character:character_template_colonial_governor_business.name": "Colonial Governor — Business (Random Name)",
    "character:character_template_colonial_governor_extraction.name": "Colonial Governor — Extraction (Random Name)",
    "character:character_template_colonial_governor_local.name": "Colonial Governor — Local (Random Name)",
    "character:character_template_colonial_governor_military.name": "Colonial Governor — Military (Random Name)",
    "character:character_template_colonial_governor_plantation.name": "Colonial Governor — Plantation (Random Name)",
    "character:cvlm_illusive_gentleman.name": "Illusive Gentleman (Random Name)",
    "character:cvlm_prince_of_terror.name": "Prince of Terror (Random Name)",
    "character:cvlm_unpopular_figurehead.name": "Unpopular Figurehead (Random Name)",
    "character:inline__ep2_meiji.3__1.name": "Yamato",
  },
});

/** 清理 @icon! 标记并与同目录其他分块的既有本地化键对齐，杜绝跨分块冲突 */
function reconcileCharacterLocaleMessages(dir, locale, rawMessages) {
  const out = {};
  const fallbackMap = CHARACTER_LOCALE_FALLBACKS[locale] || {};
  for (const [key, value] of Object.entries(rawMessages || {})) {
    const cleaned = typeof value === "string"
      ? value.replace(/@[a-zA-Z0-9_-]+!/g, "").replace(/\s+/g, " ").trim()
      : value;
    out[key] = fallbackMap[key] && (
      !cleaned
      || (locale === "en" && /[\u4e00-\u9fff]/.test(String(cleaned)))
      || /^(?:IDA queen regent template|JAP backup emperor template|character template colonial governor |cvlm |inline ep2 meiji)/i.test(String(cleaned))
    )
      ? fallbackMap[key]
      : cleaned;
  }
  const suffix = `.${locale}.js`;
  const selfName = `locale-characters.${locale}.js`;
  const canonical = new Map();
  for (const file of fs.readdirSync(dir)) {
    if (!file.startsWith("locale-") || !file.endsWith(suffix) || file === selfName) continue;
    const fullPath = path.join(dir, file);
    const context = { window: { VIC3_LOCALE_CHUNKS: {} } };
    vm.runInNewContext(fs.readFileSync(fullPath, "utf8"), context, { filename: fullPath });
    for (const chunk of Object.values(context.window.VIC3_LOCALE_CHUNKS || {})) {
      if (!chunk || typeof chunk !== "object" || !chunk.messages) continue;
      for (const [key, val] of Object.entries(chunk.messages)) {
        if (val && !canonical.has(key)) canonical.set(key, val);
      }
    }
  }
  for (const key of Object.keys(out)) {
    if (canonical.has(key) && canonical.get(key) !== out[key]) {
      out[key] = canonical.get(key);
    }
  }
  return out;
}
