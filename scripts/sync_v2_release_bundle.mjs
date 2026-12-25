#!/usr/bin/env node
/**
 * Vic3database 2.x 全站构建产物同步、本地化补全与发布包卫生维护脚本
 *
 * 执行职责：
 * 1. 将 dist-v2/assets/* 同步至 site/assets/，并按五站点独立品牌/SEO 元信息写入 5 份 index.html（同步 Victorian Century Database 镜像）；
 * 2. 以主站 site/locales/ui.{zh-Hans,en}.js + 各子站 site-manifest.js localeOverrides 重建四子站 ui.{zh-Hans,en}.js，
 *    彻底清除子站旧快照中的非官方禁用译名（「未受承认*」）及 TR-RR 兼容包串用 ERWR 文案问题；
 * 3. 用原版 1.15.3 词条为 VC / ERWR / TR-RR 中未改动的空字符串词条进行安全回填，并同步更新各站 data-index.js 的 sha256 与 missing；
 * 4. 补全 RA 角色站英文串味词条、裸键思潮与动态随机名模板词条（同步更新 search-index.js 与可用肖像），绝不触碰真实拉丁人名；
 * 5. 对全站 site/ 与 Victorian Century Database/ 下所有 data-*.js 脱敏本机绝对路径（D:/SteamLibrary/... -> 相对路径 / workshop/<id>/...），并移除 data-index.js 中的本机目录字段。
 */
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { collectCharacterPortraitIndex } from "./build_character_portrait_index.mjs";

const ROOT = process.cwd();
const SITE_DIR = path.join(ROOT, "site");
const DIST_V2_DIR = path.join(ROOT, "dist-v2");
const VC_MIRROR_DIR = path.join(ROOT, "Victorian Century Database");
const CANONICAL_ORIGIN = "https://www.vic3database.org";

const RA_ENTITY_LOCALE_FALLBACKS = {
  "zh-Hans": {
    "ideology:ideology_free_speech.name": "言论自由派",
    "ideology:ideology_grefm_constitutionalist.name": "立宪主义者",
    "ideology:ideology_pagan_moralist.name": "传统道德主义者",
    "ideology:ideology_republican_reactionary.name": "共和反动派",
    "ideology:ideology_usfp_afro_american_movement.name": "非裔美国人平权运动",
    "ideology:ideology_usfp_american_indian_movement.name": "美洲原住民权益运动",
  },
  en: {
    "building:building_reichstag.name": "Reichstag",
    "company:company_usfp_american_sugar.name": "American Sugar Refining Company",
    "company:company_usfp_american_tobacco.name": "American Tobacco Company",
    "company:company_usfp_american_woolen.name": "American Woolen Company",
    "company:company_usfp_anaconda.name": "Anaconda Copper Mining Company",
    "company:company_usfp_armours.name": "Armour and Company",
    "company:company_usfp_cfi.name": "Colorado Fuel and Iron Company",
    "company:company_usfp_dupont.name": "E. I. du Pont de Nemours and Company",
    "company:company_usfp_sears.name": "Sears, Roebuck and Company",
    "company:company_usfp_singer.name": "Singer Manufacturing Company",
    "company:company_usfp_union_pacific.name": "Union Pacific Railroad",
    "company:company_usfp_us_rubber.name": "United States Rubber Company",
    "company:company_usfp_us_warner_bros.name": "Warner Bros. Pictures",
    "culture:turkic.name": "Turkic",
    "law:law_IJ_taisei.name": "Daijo-kan System",
    "religion:cheondoism.name": "Cheondoism",
    "country:CZ1.name": "Czechoslovak Legion",
    "country:KO4.name": "Korean Radical Reformists",
    "country:KO5.name": "Donghak Peasant Uprising",
    "country:VAD.name": "Van der Linde Gang",
    "ideology:ideology_agrarian_nomad.name": "Nomadic Traditionalist",
    "ideology:ideology_agrarian_nomad.description": "This group upholds traditional nomadic life and opposes the spread of modern technology.",
    "ideology:ideology_agrarian_russian.name": "Communalist",
    "ideology:ideology_agrarian_russian.description": "This group supports peasants collectively holding land in the form of a commune.",
    "ideology:ideology_austria_liberal.name": "Pluralist",
    "ideology:ideology_austria_liberal.description": "This group believes that all nationalities within the realm should enjoy equal standing.",
    "ideology:ideology_capitalist_roader.description": "This leader believes that developing productive forces is the primary path to resolving social problems and driving national progress.",
    "ideology:ideology_chinaempire.name": "Pan-Sinicist",
    "ideology:ideology_english_reactionary.name": "Tory Traditionalist",
    "ideology:ideology_english_reactionary.description": "This group upholds a distinctly British tradition of conservative governance.",
    "ideology:ideology_fascism_ig.name": "Fascist",
    "ideology:ideology_fascism_ig.description": "This group is staunchly devoted to the leader and fascist doctrine.",
    "ideology:ideology_free_speech.name": "Free Speech Advocate",
    "ideology:ideology_grefm_constitutionalist.name": "Constitutionalist",
    "ideology:ideology_modernist.name": "Economic Modernist",
    "ideology:ideology_modernist.description": "This group believes establishing a modern economic system is vital to national survival.",
    "ideology:ideology_multiculturalism.description": "This ideology holds that a multi-ethnic state should guarantee equal rights to all peoples and oppose ethnic oppression.",
    "ideology:ideology_pagan_moralist.name": "Traditional Moralist",
    "ideology:ideology_polk_jingoist_leader.name": "Polkist Expansionist",
    "ideology:ideology_polk_jingoist_leader.description": "This character is not only a devoted adherent of Jacksonian Democracy—supporting low tariffs and a restrained federal authority—but also firmly believes that the United States, guided by Providence, is destined to expand from the Atlantic to the Pacific, fulfilling its sacred national mission.",
    "ideology:ideology_republican_reactionary.name": "Republican Reactionary",
    "ideology:ideology_usfp_afro_american_movement.name": "Afro-American Civil Rights Movement",
    "ideology:ideology_usfp_american_indian_movement.name": "American Indian Rights Movement",
  },
};

const CHARACTER_LOCALE_FALLBACKS = {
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
};

const SITE_HTML_CONFIGS = [
  {
    relHtml: "index.html",
    dataSite: "vanilla",
    title: "Vic3database — Victoria 3 资料库与规划工作台",
    siteName: "Vic3database",
    description: "Vic3database 2.x — Victoria 3（维多利亚 3）12 语种资料库与局内规划工作台，覆盖国家、法律、科技、建筑、公司、军事、人口、历史人物与全球交互地图。",
    canonicalPath: "/",
    brandPrefix: "/assets/brand",
    ogImage: `${CANONICAL_ORIGIN}/assets/brand/vicdata-icon-512.png`,
  },
  {
    relHtml: "vc/index.html",
    dataSite: "vc",
    title: "维多利亚世纪模组资料站 — Victorian Century Database",
    siteName: "维多利亚世纪模组资料站",
    description: "Victoria 3 大型历史风味与机制重做模组《维多利亚世纪》(Victorian Century) 专属交互资料库，涵盖国家变体、法律思潮、军事舰船、历史公司、人物与差异对比。",
    canonicalPath: "/vc/",
    brandPrefix: "/vc/assets/brand",
    ogImage: `${CANONICAL_ORIGIN}/vc/assets/brand/apple-touch-icon.png`,
  },
  {
    relHtml: "explorable-real-world-resources/index.html",
    dataSite: "erwr",
    title: "真实资源储量与耕地资料站 — Explorable Real-World Resources",
    siteName: "真实资源储量与耕地资料站",
    description: "基于现实地质储量与 FAO 耕地数据的 Victoria 3《可勘探真实世界资源》(ERWR) 交互地图与各州资源人口统计库，支持 8K 分布图与审计工作簿下载。",
    canonicalPath: "/explorable-real-world-resources/",
    brandPrefix: "/explorable-real-world-resources/assets/brand",
    ogImage: `${CANONICAL_ORIGIN}/explorable-real-world-resources/assets/brand/apple-touch-icon.png`,
  },
  {
    relHtml: "ra/index.html",
    dataSite: "ra",
    title: "真实AI历史线人物资料站 — Realism AI Character Database",
    siteName: "真实AI历史线人物资料站",
    description: "Victoria 3《真实AI历史线》(Realism AI) 历史人物与群像资料站，收录 3,260+ 历史人物模板、3D 渲染肖像、特质思潮与关联事件日志。",
    canonicalPath: "/ra/",
    brandPrefix: "/ra/assets/brand",
    ogImage: `${CANONICAL_ORIGIN}/ra/assets/brand/apple-touch-icon.png`,
  },
  {
    relHtml: "tr-rr-compat/index.html",
    dataSite: "trrr",
    title: "Tech&Res × 真实资源兼容包资料站 — Compat v2.4.0 Database",
    siteName: "Tech&Res - 真实资源兼容包",
    description: "Victoria 3 Tech & Res 与可勘探真实世界资源定量兼容包（Compat v2.4.0）专属交互地图与统计站，新增铝土矿、铀矿、稀土、天然气、普通/高级矿石、水厂与 116 州水力发电潜力。",
    canonicalPath: "/tr-rr-compat/",
    brandPrefix: "/tr-rr-compat/assets/brand",
    ogImage: `${CANONICAL_ORIGIN}/tr-rr-compat/assets/brand/apple-touch-icon.png`,
  },
];

function sha256Lf(text) {
  return crypto.createHash("sha256").update(String(text).replace(/\r\n/g, "\n"), "utf8").digest("hex");
}

function evalGlobal(filePath, key) {
  const sandbox = {
    window: {},
    location: { protocol: "https:", pathname: "/", search: "", hash: "", href: `${CANONICAL_ORIGIN}/` },
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fs.readFileSync(filePath, "utf8"), sandbox, { filename: filePath });
  return sandbox[key];
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sanitizePathString(raw) {
  if (typeof raw !== "string" || !raw) return raw;
  let s = raw.replaceAll("\\", "/");
  s = s.replace(/^[A-Za-z]:\/.*?\/steamapps\/common\/Victoria 3\/game\//i, "");
  s = s.replace(/^[A-Za-z]:\/.*?\/steamapps\/workshop\/content\/529340\/(\d+)\//i, "workshop/$1/");
  return s;
}

function sanitizeObjectPaths(node) {
  if (!node || typeof node !== "object") return false;
  let mutated = false;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i += 1) {
      if (typeof node[i] === "string") {
        const next = sanitizePathString(node[i]);
        if (next !== node[i]) {
          node[i] = next;
          mutated = true;
        }
      } else if (node[i] && typeof node[i] === "object") {
        if (sanitizeObjectPaths(node[i])) mutated = true;
      }
    }
    return mutated;
  }
  for (const [k, v] of Object.entries(node)) {
    if (typeof v === "string") {
      if (k === "source_file" || k === "file" || k === "definition_file" || /SteamLibrary|steamapps/i.test(v)) {
        const next = sanitizePathString(v);
        if (next !== v) {
          node[k] = next;
          mutated = true;
        }
      }
    } else if (v && typeof v === "object") {
      if (sanitizeObjectPaths(v)) mutated = true;
    }
  }
  return mutated;
}

// 1. Rebuild subsite locales/ui.{zh-Hans,en}.js from Main ui.{lang}.js + subsite site-manifest.js localeOverrides
function syncSubsiteUiLocales() {
  const baseZh = evalGlobal(path.join(SITE_DIR, "locales", "ui.zh-Hans.js"), "VICDATA_UI_LOCALES")?.["zh-Hans"];
  const baseEn = evalGlobal(path.join(SITE_DIR, "locales", "ui.en.js"), "VICDATA_UI_LOCALES")?.en;
  if (!baseZh?.messages || !baseEn?.messages) {
    throw new Error("无法读取主站 site/locales/ui.{zh-Hans,en}.js");
  }
  const subsites = ["vc", "ra", "explorable-real-world-resources", "tr-rr-compat"];
  const updated = [];
  for (const sub of subsites) {
    const manifestPath = path.join(SITE_DIR, sub, "site-manifest.js");
    const localesDir = path.join(SITE_DIR, sub, "locales");
    if (!fs.existsSync(manifestPath) || !fs.existsSync(localesDir)) continue;
    const manifest = evalGlobal(manifestPath, "VICDATA_SITE_MANIFEST") || {};
    for (const [lang, basePayload] of [
      ["zh-Hans", baseZh],
      ["en", baseEn],
    ]) {
      const overrides = manifest.localeOverrides?.[lang] || {};
      const mergedPayload = {
        ...basePayload,
        messages: {
          ...basePayload.messages,
          ...overrides,
        },
      };
      const outText =
        `window.VICDATA_UI_LOCALES = window.VICDATA_UI_LOCALES || {};\r\n` +
        `window.VICDATA_UI_LOCALES[${JSON.stringify(lang)}] = ${JSON.stringify(mergedPayload, null, 2).replace(/\n/g, "\r\n")};\r\n`;
      const targetFile = path.join(localesDir, `ui.${lang}.js`);
      fs.writeFileSync(targetFile, outText, "utf8");
      updated.push(`site/${sub}/locales/ui.${lang}.js`);
    }
  }
  if (fs.existsSync(path.join(VC_MIRROR_DIR, "locales"))) {
    for (const lang of ["zh-Hans", "en"]) {
      const src = path.join(SITE_DIR, "vc", "locales", `ui.${lang}.js`);
      const dst = path.join(VC_MIRROR_DIR, "locales", `ui.${lang}.js`);
      if (fs.existsSync(src)) fs.copyFileSync(src, dst);
    }
  }
  return updated;
}

function readLocaleChunkFile(filePath) {
  const chunks = evalGlobal(filePath, "VIC3_LOCALE_CHUNKS") || {};
  const [chunkId, payload] = Object.entries(chunks)[0] || [];
  if (!chunkId || !payload?.messages) return null;
  return { chunkId, locale: payload.locale, messages: payload.messages };
}

function writeLocaleChunkFile(filePath, chunkId, locale, messages) {
  const source =
    `window.VIC3_LOCALE_CHUNKS = window.VIC3_LOCALE_CHUNKS || {};\n` +
    `window.VIC3_LOCALE_CHUNKS[${JSON.stringify(chunkId)}] = ${JSON.stringify({ locale, messages })};\n`;
  fs.writeFileSync(filePath, source, "utf8");
  const missing = Object.values(messages).filter((v) => !v).length;
  return { sha256: sha256Lf(source), missing };
}

// 2. Backfill empty Mod locale keys from Vanilla 1.15.3 + apply character template fallbacks
function backfillAndFixLocales() {
  const vanillaDir = path.join(SITE_DIR, "versions", "1.15.3");
  const vanillaPool = { "zh-Hans": {}, en: {} };
  for (const fname of fs.readdirSync(vanillaDir)) {
    for (const lang of ["zh-Hans", "en"]) {
      if (fname.startsWith("locale-") && fname.endsWith(`.${lang}.js`)) {
        const parsed = readLocaleChunkFile(path.join(vanillaDir, fname));
        if (parsed) {
          for (const [k, v] of Object.entries(parsed.messages)) {
            if (v && !vanillaPool[lang][k]) vanillaPool[lang][k] = v;
          }
        }
      }
    }
  }

  const stats = {};

  // Apply character template fallbacks to vanilla 1.15.3, vc, and ra
  const targetDirs = [
    { label: "vanilla-1.15.3", dir: vanillaDir, backfillFromVanilla: false, isRa: false },
    { label: "vc", dir: path.join(SITE_DIR, "vc"), backfillFromVanilla: true, isRa: false },
    { label: "erwr", dir: path.join(SITE_DIR, "explorable-real-world-resources"), backfillFromVanilla: true, isRa: false },
    { label: "trrr", dir: path.join(SITE_DIR, "tr-rr-compat"), backfillFromVanilla: true, isRa: false },
    { label: "ra", dir: path.join(SITE_DIR, "ra"), backfillFromVanilla: true, isRa: true },
  ];
  if (fs.existsSync(path.join(VC_MIRROR_DIR, "data-index.js"))) {
    targetDirs.push({ label: "vc-mirror", dir: VC_MIRROR_DIR, backfillFromVanilla: true, isRa: false });
  }

  for (const target of targetDirs) {
    if (!fs.existsSync(target.dir)) continue;
    const indexPath = path.join(target.dir, "data-index.js");
    if (!fs.existsSync(indexPath)) continue;
    const dataIndex = evalGlobal(indexPath, "VIC3_DATA_INDEX");
    if (!dataIndex?.locales?.chunks) continue;

    let backfilledCount = 0;
    let fixedCount = 0;
    const updatedNameLookup = { "zh-Hans": {}, en: {} };

    for (const lang of ["zh-Hans", "en"]) {
      const boards = dataIndex.locales.chunks[lang] || {};
      const charFallbacks = CHARACTER_LOCALE_FALLBACKS[lang] || {};
      const raFallbacks = target.isRa ? (RA_ENTITY_LOCALE_FALLBACKS[lang] || {}) : {};

      for (const descriptor of Object.values(boards)) {
        let boardMissing = 0;
        for (const fileEntry of descriptor.files || []) {
          const relFile = typeof fileEntry === "string" ? fileEntry : fileEntry.path;
          const fullFile = path.join(target.dir, relFile);
          if (!fs.existsSync(fullFile)) continue;
          const parsed = readLocaleChunkFile(fullFile);
          if (!parsed) continue;
          let changed = false;

          for (const [k, v] of Object.entries(parsed.messages)) {
            let next = v;
            if (!next && target.backfillFromVanilla && vanillaPool[lang][k]) {
              next = vanillaPool[lang][k];
              backfilledCount += 1;
            }
            if (raFallbacks[k] && (!next || next === k.split(":").pop().replace(/\.(?:name|description)$/, "") || (lang === "en" && /[\u4e00-\u9fff]/.test(String(next))))) {
              next = raFallbacks[k];
              fixedCount += 1;
            }
            if (
              charFallbacks[k] &&
              (!next ||
                (lang === "en" && /[\u4e00-\u9fff]/.test(String(next))) ||
                /^(?:IDA queen regent template|JAP backup emperor template|character template colonial governor |cvlm |inline ep2 meiji)/i.test(
                  String(next),
                ))
            ) {
              next = charFallbacks[k];
              fixedCount += 1;
            }
            if (next !== v) {
              parsed.messages[k] = next;
              changed = true;
            }
            if (next && k.endsWith(".name")) {
              updatedNameLookup[lang][k] = next;
            }
          }

          if (changed) {
            const { sha256, missing } = writeLocaleChunkFile(fullFile, parsed.chunkId, parsed.locale, parsed.messages);
            if (typeof fileEntry === "object") {
              fileEntry.sha256 = sha256;
              fileEntry.missing = missing;
            }
            boardMissing += missing;
          } else {
            const missing = Object.values(parsed.messages).filter((val) => !val).length;
            if (typeof fileEntry === "object") fileEntry.missing = missing;
            boardMissing += missing;
          }
        }
        descriptor.missing = boardMissing;
      }
    }

    // Update search-index.js if any character / country / ideology display names were improved
    const searchPath = path.join(target.dir, "search-index.js");
    if (fs.existsSync(searchPath)) {
      const searchIndex = evalGlobal(searchPath, "VIC3_SEARCH_INDEX");
      if (Array.isArray(searchIndex?.entries)) {
        let searchChanged = false;
        for (const entry of searchIndex.entries) {
          if (!entry?.names || !entry?.key) continue;
          const locKey =
            entry.kind === "character"
              ? `character:${entry.key}.name`
              : entry.kind === "country"
                ? `country:${entry.key}.name`
                : entry.kind === "ideology"
                  ? `ideology:${entry.key}.name`
                  : "";
          if (!locKey) continue;
          for (const lang of ["zh-Hans", "en"]) {
            const improved = updatedNameLookup[lang][locKey];
            if (improved && entry.names[lang] !== improved) {
              entry.names[lang] = improved;
              searchChanged = true;
            }
          }
        }
        if (searchChanged) {
          const searchSource = `window.VIC3_SEARCH_INDEX = ${JSON.stringify(searchIndex)};\n`;
          fs.writeFileSync(searchPath, searchSource, "utf8");
          if (dataIndex.locales?.search_index) {
            dataIndex.locales.search_index.sha256 = sha256Lf(searchSource);
          }
        }
      }
    }

    // Strip sensitive local paths from dataIndex.meta
    if (dataIndex.meta) {
      delete dataIndex.meta.game_path;
      delete dataIndex.meta.mod_path;
      delete dataIndex.meta.source_paths;
    }
    delete dataIndex.game_path;
    delete dataIndex.mod_path;
    delete dataIndex.source_paths;

    fs.writeFileSync(indexPath, `window.VIC3_DATA_INDEX = ${JSON.stringify(dataIndex)};\n`, "utf8");
    stats[target.label] = { backfilledCount, fixedCount };
  }

  return stats;
}

// 3. Copy any available missing RA portraits (e.g., dna_jose_rizal.webp from Main or output/portrait-studio/ra/dist)
function syncMissingRaPortraits() {
  const raDir = path.join(SITE_DIR, "ra");
  const raCharsPath = path.join(raDir, "data-characters.js");
  const raPortraitsDir = path.join(raDir, "assets", "character-portraits");
  if (!fs.existsSync(raCharsPath) || !fs.existsSync(raPortraitsDir)) return 0;

  const candidateDirs = [
    path.join(ROOT, "output", "portrait-studio", "ra", "dist"),
    path.join(SITE_DIR, "assets", "character-portraits"),
    path.join(SITE_DIR, "vc", "assets", "character-portraits"),
  ];

  const chunk = evalGlobal(raCharsPath, "VIC3_DATA_CHUNK") || {};
  let copied = 0;
  for (const ch of chunk.characters || []) {
    if (!ch?.has_valid_dna) continue;
    for (const key of [ch.key, ch.dna_key].filter(Boolean)) {
      const dstPortrait = path.join(raPortraitsDir, "portraits", `${key}.webp`);
      const dstThumb = path.join(raPortraitsDir, "thumbs", `${key}.webp`);
      if (fs.existsSync(dstPortrait) && fs.existsSync(dstThumb)) break;
      for (const cand of candidateDirs) {
        const srcPortrait = path.join(cand, "portraits", `${key}.webp`);
        const srcThumb = path.join(cand, "thumbs", `${key}.webp`);
        if (fs.existsSync(srcPortrait) && fs.existsSync(srcThumb)) {
          fs.mkdirSync(path.dirname(dstPortrait), { recursive: true });
          fs.mkdirSync(path.dirname(dstThumb), { recursive: true });
          fs.copyFileSync(srcPortrait, dstPortrait);
          fs.copyFileSync(srcThumb, dstThumb);
          copied += 1;
          break;
        }
      }
    }
  }

  if (copied > 0) {
    const { characterPortraits, count } = collectCharacterPortraitIndex(raPortraitsDir);
    fs.writeFileSync(
      path.join(raDir, "data-character-portraits.js"),
      `window.VIC3_DATA_CHUNK = ${JSON.stringify({ characterPortraits })};\n`,
      "utf8",
    );
    const indexPath = path.join(raDir, "data-index.js");
    const dataIndex = evalGlobal(indexPath, "VIC3_DATA_INDEX");
    if (dataIndex?.chunks?.character?.counts) {
      dataIndex.chunks.character.counts.characterPortraits = count;
      fs.writeFileSync(indexPath, `window.VIC3_DATA_INDEX = ${JSON.stringify(dataIndex)};\n`, "utf8");
    }
  }
  return copied;
}

// 4. Sanitize local SteamLibrary paths across all site/**/data-*.js chunks
function sanitizeAllSiteDataChunks() {
  const dirs = [
    path.join(SITE_DIR, "versions", "1.15.3"),
    path.join(SITE_DIR, "versions", "1.15.2"),
    path.join(SITE_DIR, "versions", "1.15.1"),
    path.join(SITE_DIR, "versions", "1.15.0"),
    path.join(SITE_DIR, "vc"),
    path.join(SITE_DIR, "ra"),
    path.join(SITE_DIR, "explorable-real-world-resources"),
    path.join(SITE_DIR, "tr-rr-compat"),
    VC_MIRROR_DIR,
  ];
  const sanitizedFiles = [];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const fname of fs.readdirSync(dir)) {
      if (!/^data-.*\.js$/.test(fname)) continue;
      const fullPath = path.join(dir, fname);
      const raw = fs.readFileSync(fullPath, "utf8");
      if (!/SteamLibrary|steamapps|game_path|mod_path|source_paths/i.test(raw)) continue;
      if (fname === "data-index.js") {
        const idx = evalGlobal(fullPath, "VIC3_DATA_INDEX");
        if (idx) {
          if (idx.meta) {
            delete idx.meta.game_path;
            delete idx.meta.mod_path;
            delete idx.meta.source_paths;
          }
          delete idx.game_path;
          delete idx.mod_path;
          delete idx.source_paths;
          sanitizeObjectPaths(idx);
          fs.writeFileSync(fullPath, `window.VIC3_DATA_INDEX = ${JSON.stringify(idx)};\n`, "utf8");
          sanitizedFiles.push(path.relative(ROOT, fullPath).replaceAll("\\", "/"));
        }
      } else {
        const chunk = evalGlobal(fullPath, "VIC3_DATA_CHUNK");
        if (chunk && sanitizeObjectPaths(chunk)) {
          fs.writeFileSync(fullPath, `window.VIC3_DATA_CHUNK = ${JSON.stringify(chunk)};\n`, "utf8");
          sanitizedFiles.push(path.relative(ROOT, fullPath).replaceAll("\\", "/"));
        }
      }
    }
  }
  return sanitizedFiles;
}

// 5. Sync dist-v2/assets/* to site/assets/ and emit 5 enriched index.html templates
function syncDistV2ToSite() {
  const distIndexHtmlPath = path.join(DIST_V2_DIR, "index.html");
  const distAssetsDir = path.join(DIST_V2_DIR, "assets");
  if (!fs.existsSync(distIndexHtmlPath) || !fs.existsSync(distAssetsDir)) {
    return { syncedAssets: 0, htmlUpdated: 0 };
  }

  const siteAssetsDir = path.join(SITE_DIR, "assets");
  fs.mkdirSync(siteAssetsDir, { recursive: true });
  let syncedAssets = 0;
  for (const fname of fs.readdirSync(distAssetsDir)) {
    const src = path.join(distAssetsDir, fname);
    const dst = path.join(siteAssetsDir, fname);
    if (fs.statSync(src).isFile()) {
      fs.copyFileSync(src, dst);
      syncedAssets += 1;
    }
  }

  // Extract Vite-injected <script type="module" ...>, <link rel="modulepreload" ...>, <link rel="stylesheet" ...>
  const distHtml = fs.readFileSync(distIndexHtmlPath, "utf8");
  const viteAssetTags = [];
  for (const m of distHtml.matchAll(/<(?:script\s+type="module"[^>]*><\/script>|link\s+rel="(?:modulepreload|stylesheet)"[^>]*>)/gi)) {
    viteAssetTags.push(`    ${m[0].trim()}`);
  }
  if (!viteAssetTags.length) {
    throw new Error("dist-v2/index.html 中未找到 Vite 入口脚本或样式标签");
  }

  let htmlUpdated = 0;
  for (const cfg of SITE_HTML_CONFIGS) {
    const canonicalUrl = `${CANONICAL_ORIGIN}${cfg.canonicalPath}`;
    const htmlLines = [
      "<!doctype html>",
      `<html lang="zh-Hans" data-site="${cfg.dataSite}">`,
      "  <head>",
      '    <meta charset="utf-8" />',
      '    <meta name="viewport" content="width=device-width, initial-scale=1" />',
      `    <title>${escapeHtml(cfg.title)}</title>`,
      "    <meta",
      '      name="description"',
      `      content="${escapeHtml(cfg.description)}"`,
      "    />",
      `    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
      '    <meta property="og:type" content="website" />',
      `    <meta property="og:site_name" content="${escapeHtml(cfg.siteName)}" />`,
      `    <meta property="og:title" content="${escapeHtml(cfg.title)}" />`,
      "    <meta",
      '      property="og:description"',
      `      content="${escapeHtml(cfg.description)}"`,
      "    />",
      `    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
      `    <meta property="og:image" content="${escapeHtml(cfg.ogImage)}" />`,
      '    <meta name="twitter:card" content="summary" />',
      `    <meta name="twitter:title" content="${escapeHtml(cfg.title)}" />`,
      "    <meta",
      '      name="twitter:description"',
      `      content="${escapeHtml(cfg.description)}"`,
      "    />",
      `    <meta name="twitter:image" content="${escapeHtml(cfg.ogImage)}" />`,
      '    <link rel="manifest" href="/site.webmanifest" />',
      `    <link rel="icon" type="image/png" sizes="16x16" href="${cfg.brandPrefix}/favicon-16.png" />`,
      `    <link rel="icon" type="image/png" sizes="32x32" href="${cfg.brandPrefix}/favicon-32.png" />`,
      `    <link rel="apple-touch-icon" sizes="180x180" href="${cfg.brandPrefix}/apple-touch-icon.png" />`,
      ...viteAssetTags,
      "  </head>",
      "  <body>",
      '    <div id="root"></div>',
      "  </body>",
      "</html>",
      "",
    ];
    const targetPath = path.join(SITE_DIR, cfg.relHtml);
    fs.writeFileSync(targetPath, htmlLines.join("\r\n"), "utf8");
    htmlUpdated += 1;
  }

  if (fs.existsSync(VC_MIRROR_DIR)) {
    fs.copyFileSync(path.join(SITE_DIR, "vc", "index.html"), path.join(VC_MIRROR_DIR, "index.html"));
  }

  return { syncedAssets, htmlUpdated };
}

function runNodeStep(label, scriptRelPath, extraArgs = [], cwd = ROOT) {
  const nodeBin = process.execPath;
  const nodeDir = path.dirname(nodeBin);
  const env = {
    ...process.env,
    PATH: `${nodeDir}${path.delimiter}${process.env.PATH || ""}`,
  };
  const started = Date.now();
  const res = spawnSync(nodeBin, [path.resolve(cwd, scriptRelPath), ...extraArgs], {
    cwd,
    env,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  const elapsedMs = Date.now() - started;
  if (res.status !== 0) {
    console.error(`[FAIL] ${label} (exit=${res.status}, ${elapsedMs}ms)`);
    if (res.stdout) console.error(res.stdout);
    if (res.stderr) console.error(res.stderr);
    process.exit(res.status || 1);
  }
  console.log(`[OK] ${label} (${elapsedMs}ms)`);
  return (res.stdout || "").trim();
}

const isFullPipeline = process.argv.includes("--full");
const webDir = path.join(ROOT, "web");

if (isFullPipeline) {
  runNodeStep("TypeScript typecheck (tsc --noEmit)", "node_modules/typescript/bin/tsc", ["--noEmit"], webDir);
  runNodeStep("Vite production build (vite build)", "node_modules/vite/bin/vite.js", ["build"], webDir);
}

const uiUpdated = syncSubsiteUiLocales();
const localeStats = backfillAndFixLocales();
const raPortraitsCopied = syncMissingRaPortraits();
if (isFullPipeline) {
  runNodeStep("Build 12-locale data & search shards", "scripts/build_i18n_12_locales.mjs");
  runNodeStep("Sync canonical announcement-data.js", "scripts/build_announcements_data.mjs");
}
const sanitizedFiles = sanitizeAllSiteDataChunks();
const distSync = syncDistV2ToSite();

let checkResults = null;
if (isFullPipeline) {
  runNodeStep("Rebuild 12-locale SEO meta & sitemaps", "scripts/build_seo_meta.mjs");
  runNodeStep("Vitest unit & integration suite", "node_modules/vitest/vitest.mjs", ["run"], webDir);
  const gateScripts = [
    "scripts/check_v2_data_health.mjs",
    "scripts/check_announcements.mjs",
    "scripts/check_publish_bundle.mjs",
    "scripts/check_loc_lookup_bundle.mjs",
    "scripts/check_clausewitz_definition_patches.mjs",
    "scripts/check_deploy_vicdata_script.mjs",
  ];
  checkResults = {};
  for (const gate of gateScripts) {
    if (fs.existsSync(path.join(ROOT, gate))) {
      checkResults[gate] = "ok";
      runNodeStep(`Gate: ${gate}`, gate);
    }
  }
}

console.log(
  JSON.stringify(
    {
      sync_v2_release_bundle: "ok",
      fullPipeline: isFullPipeline,
      uiLocalesRebuilt: uiUpdated.length,
      localeStats,
      raPortraitsCopied,
      sanitizedDataChunks: sanitizedFiles.length,
      distSync,
      ...(checkResults ? { gates: checkResults } : {}),
    },
    null,
    2,
  ),
);
