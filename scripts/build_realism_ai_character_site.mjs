/**
 * 构建《维多利亚 3》RA历史时间线（Realism AI History Line）独立“仅角色”资料子站（site/ra/）。
 *
 * 数据口径：原版 1.15.3 + RA 合并完整角色库（含 RA 新增/修改标签与 211 个角色特质）。
 * 严禁修改主站 site/ 源码及游戏/Mod 源文件，所有前端调整仅针对 target 目录（默认 site/ra）生成。
 *
 * 用法：
 *   node scripts/build_realism_ai_character_site.mjs [options]
 *
 * 选项：
 *   --game-path <dir>          原版游戏根目录（默认 D:\SteamLibrary\steamapps\common\Victoria 3）
 *   --mod-path <dir>           RA Mod 根目录（默认 D:\SteamLibrary\steamapps\workshop\content\529340\2893069455）
 *   --baseline-database <dir>  原版基线数据库（默认 database/vic3_1.15.3）
 *   --database <dir>           RA 合并数据库输出目录（默认 database/realism_ai）
 *   --target <dir>             子站输出目录（默认 site/ra）
 *   --portraits-dir <dir>      RA 打包肖像目录（默认 output/portrait-studio/ra/dist）
 *   --python <path>            含 Pillow 的 Python 路径（默认 portrait-studio/.venv/Scripts/python.exe）
 *   --sync-portraits-only      仅同步 RA 肖像 WebP 并刷新索引（拍完 1,901 张后秒级接入）
 */

import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseDefinitionDirective } from "./lib/clausewitz-definition-patches.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, "..");
const args = parseArgs(process.argv.slice(2));

const gamePath = path.resolve(args["game-path"] || "D:\\SteamLibrary\\steamapps\\common\\Victoria 3");
const gameDir = path.join(gamePath, "game");
const modDir = path.resolve(args["mod-path"] || "D:\\SteamLibrary\\steamapps\\workshop\\content\\529340\\2893069455");
const baselineDbDir = path.resolve(args["baseline-database"] || path.join(root, "database", "vic3_1.15.3"));
const dbDir = path.resolve(args.database || path.join(root, "database", "realism_ai"));
const sourceSite = path.resolve(args.source || path.join(root, "site"));
const targetSite = path.resolve(args.target || path.join(root, "site", "ra"));
const portraitsDistDir = path.resolve(args["portraits-dir"] || path.join(root, "output", "portrait-studio", "ra", "dist"));
const defaultVenvPython = path.join(root, "portrait-studio", ".venv", "Scripts", "python.exe");
const pythonBin = args.python || (fs.existsSync(defaultVenvPython) ? defaultVenvPython : "python");

const RA_SITE_TITLE_ZH = "RA历史时间线 人物资料站";
const RA_SITE_TITLE_EN = "Realism AI History Line — Characters";
const RA_SITE_VERSION = "RA 10.9";
const RA_VICTORIA3_VERSION = "1.15.3";
const RA_SITE_URL = "https://www.vic3database.org/ra/";
const RA_DESC_ZH = "RA历史时间线（Realism AI History Line）维多利亚 3 人物资料子站：仅收录历史人物、角色肖像与 211 项人物特质（不含 RA 其他模组内容），已获 RA 制作者授权。";
const RA_DESC_EN = "Realism AI History Line (RA) subsite for Victoria 3 1.15.3: historical characters, portraits, and 211 character traits only (no other RA mod content), published with authorization from the RA authors.";
// 2 例坏模板角色已完成局部补拍并通过校验，排除集合保持为空以同步全量 1,901 张肖像
const RA_PENDING_RECAPTURE_DNA_KEYS = new Set();
const VALID_LAW_STANCES = new Set(["strongly_approve", "approve", "neutral", "disapprove", "strongly_disapprove"]);

if (args.help) {
  console.log([
    "Usage: node scripts/build_realism_ai_character_site.mjs [options]",
    "  --game-path <dir>          Victoria 3 game root",
    "  --mod-path <dir>           RA workshop mod dir",
    "  --baseline-database <dir>  Vanilla baseline DB (database/vic3_1.15.3)",
    "  --database <dir>           RA merged DB output (database/realism_ai)",
    "  --target <dir>             Output subsite dir (site/ra)",
    "  --portraits-dir <dir>      RA portrait-studio dist dir",
    "  --python <path>            Python binary with Pillow",
    "  --sync-portraits-only      Only sync portraits into existing site/ra",
  ].join("\n"));
  process.exit(0);
}

if (args["sync-portraits-only"]) {
  if (!fs.existsSync(path.join(targetSite, "data-index.js"))) {
    throw new Error(`找不到目标子站目录或 data-index.js，请先执行完整构建：${targetSite}`);
  }
  const synced = syncPortraitsIntoSite(portraitsDistDir, targetSite);
  const indexRes = spawnSync(
    process.execPath,
    [
      path.join(scriptDir, "build_character_portrait_index.mjs"),
      "--portraits-dir",
      path.join(targetSite, "assets", "character-portraits"),
      "--out",
      targetSite,
    ],
    { encoding: "utf8", stdio: "inherit" },
  );
  if (indexRes.status !== 0) {
    throw new Error("刷新 RA 肖像索引失败");
  }
  console.log(JSON.stringify({ sync_portraits_only: "ok", ...synced, target: relPath(targetSite) }, null, 2));
  process.exit(0);
}

assertDir(gameDir, "Victoria 3 game 目录");
assertDir(modDir, "RA Mod 目录");
assertDir(baselineDbDir, "基线数据库目录");
assertDir(sourceSite, "主站 site 目录");

const siteToken = readSiteToken(sourceSite);
fs.mkdirSync(dbDir, { recursive: true });
fs.mkdirSync(path.join(dbDir, "locales"), { recursive: true });
fs.mkdirSync(targetSite, { recursive: true });

// 1. 加载原版 + RA 双语本地化
const locZh = loadMergedLocalization([gameDir, modDir], "simp_chinese");
const locEn = loadMergedLocalization([gameDir, modDir], "english");

// 2. 构建 RA 合并轻量元数据（供 extract_vic3_characters.mjs 与前端筛选/胶囊展示使用）
const mergedMeta = buildMergedMetadataDb({
  baselineDbDir,
  modDir,
  dbDir,
  locZh,
  locEn,
});

// 3. 调用 extract_vic3_characters.mjs 生成完整合并角色库 + 特质 + 语言包 + vc_change_kind 差异标签
const extractRes = spawnSync(
  process.execPath,
  [
    path.join(scriptDir, "extract_vic3_characters.mjs"),
    "--game-path",
    gamePath,
    "--mod-path",
    modDir,
    "--database",
    dbDir,
    "--baseline-database",
    baselineDbDir,
  ],
  { encoding: "utf8", stdio: "inherit" },
);
if (extractRes.status !== 0) {
  throw new Error(`extract_vic3_characters.mjs 执行失败 (code=${extractRes.status})`);
}

// 4. 构建关联事件/日志/决议轻量标题数据（按 characters.json 引用集合）
const contentRefChunk = buildReferencedContentData({
  baselineDbDir,
  dbDir,
  gameDir,
  modDir,
  locZh,
  locEn,
});

// 5. 准备 site/ra/assets/ 最小资源集 + 转换 RA 特质/意识形态/法律/公司/科技/宗教图标 + dlc_ra_plus.png
prepareRaSiteAssets({
  sourceSite,
  targetSite,
  gameDir,
  modDir,
  dbDir,
  portraitsDistDir,
  pythonBin,
  mergedMeta,
});

// 6. 为 site/ra/ 生成精简元数据分块与语言分块
buildRaSiteMetaChunks({
  targetSite,
  mergedMeta,
  contentRefChunk,
});

// 7. 拷贝主站 CSS/JS/Locales 到 site/ra/ 并生成仅角色子站配置、补丁与 HTML
buildRaFrontend({
  sourceSite,
  targetSite,
  siteToken,
  raVersion: RA_SITE_VERSION,
});

// 8. 生成角色前端数据分块（data-characters.js + 可选 data-character-portraits.js + locale-characters + search-index）
const siteDataRes = spawnSync(
  process.execPath,
  [
    path.join(scriptDir, "build_character_site_data.mjs"),
    "--database",
    dbDir,
    "--out",
    targetSite,
    "--portraits-dir",
    path.join(targetSite, "assets", "character-portraits"),
  ],
  { encoding: "utf8", stdio: "inherit" },
);
if (siteDataRes.status !== 0) {
  throw new Error(`build_character_site_data.mjs 执行失败 (code=${siteDataRes.status})`);
}

const stats = readJson(path.join(dbDir, "character_stats.json"));
console.log(JSON.stringify({
  build_realism_ai_character_site: "ok",
  database: relPath(dbDir),
  target: relPath(targetSite),
  meta_counts: {
    countries: mergedMeta.countries.length,
    cultures: mergedMeta.cultures.length,
    religions: mergedMeta.religions.length,
    ideologies: mergedMeta.ideologies.length,
    interest_groups: mergedMeta.interestGroups.length,
    law_groups: mergedMeta.lawGroups.length,
    laws: mergedMeta.laws.length,
    technologies: mergedMeta.technologies.length,
    buildings: mergedMeta.buildings.length,
    goods: mergedMeta.goods.length,
    state_regions: mergedMeta.stateRegions.length,
    strategic_regions: mergedMeta.strategicRegions.length,
    companies: mergedMeta.companies.length,
    content_events: contentRefChunk.contentEvents.length,
    journal_entries: contentRefChunk.journalEntries.length,
    decisions: contentRefChunk.decisions.length,
  },
  character_stats: stats,
}, null, 2));

/* ───────────────────────── 元数据合并与提取 ───────────────────────── */

function buildMergedMetadataDb({ baselineDbDir, modDir, dbDir, locZh, locEn }) {
  const baseCountries = readJson(path.join(baselineDbDir, "countries.json"));
  const baseCultures = readJson(path.join(baselineDbDir, "cultures.json"));
  const baseReligions = readJson(path.join(baselineDbDir, "religions.json"));
  const baseIdeologies = readJson(path.join(baselineDbDir, "ideologies.json"));
  const baseIgs = readJson(path.join(baselineDbDir, "interest_groups.json"));
  const baseLawGroups = readOptionalJson(path.join(baselineDbDir, "law_groups.json"), []);
  const baseLaws = readOptionalJson(path.join(baselineDbDir, "laws.json"), []);
  const baseTechs = readOptionalJson(path.join(baselineDbDir, "technologies.json"), []);
  const baseBuildings = readOptionalJson(path.join(baselineDbDir, "buildings.json"), []);
  const baseGoods = readOptionalJson(path.join(baselineDbDir, "goods.json"), []);
  const baseStates = readJson(path.join(baselineDbDir, "state_regions.json"));
  const baseStrategic = readJson(path.join(baselineDbDir, "strategic_regions.json"));
  const baseCompanies = readJson(path.join(baselineDbDir, "companies.json"));
  const baseEvents = readOptionalJson(path.join(baselineDbDir, "events.json"), []);
  const baseJournals = readOptionalJson(path.join(baselineDbDir, "journal_entries.json"), []);
  const baseDecisions = readOptionalJson(path.join(baselineDbDir, "decisions.json"), []);

  const baseLocZh = readBaselineLocaleMessages(path.join(baselineDbDir, "locales"), "zh-Hans");
  const baseLocEn = readBaselineLocaleMessages(path.join(baselineDbDir, "locales"), "en");

  // 合并国家（countries）
  const countryMap = new Map();
  for (const c of baseCountries) {
    const tag = c.tag || String(c.id || "").replace(/^country:/, "");
    if (!tag) continue;
    countryMap.set(tag, {
      tag,
      id: `country:${tag}`,
      primary_cultures: (c.primary_cultures || []).map((cu) => ({
        key: cu.key || String(cu).replace(/^culture:/, ""),
      })).filter((x) => x.key),
      capital: c.capital?.key ? { key: c.capital.key } : null,
      location_strategic_regions: (c.location_strategic_regions || []).map((r) => ({ key: r.key || r })).filter((x) => x.key),
      loc: { name: `country:${tag}.name` },
    });
  }
  for (const { key: rawKey, body, directive } of parseDefinitionEntries(path.join(modDir, "common", "country_definitions"))) {
    const tag = rawKey.toUpperCase();
    if (!shouldApplyDirective(directive, countryMap.has(tag))) continue;
    const prev = countryMap.get(tag);
    const cultures = extractSimpleList(body, "cultures").map((key) => ({ key }));
    const capital = extractScalar(body, "capital");
    countryMap.set(tag, {
      tag,
      id: `country:${tag}`,
      primary_cultures: cultures.length ? cultures : (prev?.primary_cultures || []),
      capital: capital ? { key: capital } : (prev?.capital || null),
      location_strategic_regions: prev?.location_strategic_regions || [],
      loc: { name: `country:${tag}.name` },
    });
  }
  const countries = [...countryMap.values()].sort((a, b) => a.tag.localeCompare(b.tag));

  // 合并文化（cultures）
  const cultureMap = new Map();
  for (const cu of baseCultures) {
    if (!cu.key) continue;
    cultureMap.set(cu.key, {
      key: cu.key,
      id: `culture:${cu.key}`,
      loc: { name: `culture:${cu.key}.name` },
    });
  }
  for (const { key, directive } of parseDefinitionEntries(path.join(modDir, "common", "cultures"))) {
    if (!shouldApplyDirective(directive, cultureMap.has(key))) continue;
    cultureMap.set(key, {
      key,
      id: `culture:${key}`,
      loc: { name: `culture:${key}.name` },
    });
  }
  const cultures = [...cultureMap.values()].sort((a, b) => a.key.localeCompare(b.key));

  // 合并宗教（religions）：统一将 icon_source 保留为 .dds 后缀以便 characterReligionIconPath 匹配 .webp
  const religionMap = new Map();
  for (const rel of baseReligions) {
    if (!rel.key) continue;
    religionMap.set(rel.key, {
      key: rel.key,
      id: `religion:${rel.key}`,
      icon_source: normalizeReligionIconSource(rel.icon_source || `${rel.key}.dds`),
      loc: { name: `religion:${rel.key}.name` },
    });
  }
  for (const { key, body, directive } of parseDefinitionEntries(path.join(modDir, "common", "religions"))) {
    if (!shouldApplyDirective(directive, religionMap.has(key))) continue;
    const iconRaw = extractScalar(body, "icon") || extractScalar(body, "texture");
    const prev = religionMap.get(key);
    religionMap.set(key, {
      key,
      id: `religion:${key}`,
      icon_source: iconRaw ? normalizeReligionIconSource(iconRaw) : (prev?.icon_source || `${key}.dds`),
      loc: { name: `religion:${key}.name` },
    });
  }
  const religions = [...religionMap.values()].sort((a, b) => a.key.localeCompare(b.key));

  // 合并法律组（law_groups）
  const lawGroupMap = new Map();
  for (const lg of baseLawGroups) {
    if (!lg.key) continue;
    lawGroupMap.set(lg.key, {
      key: lg.key,
      id: `law_group:${lg.key}`,
      category: lg.category || "uncategorized",
      sort_order: Number.isFinite(lg.sort_order) ? lg.sort_order : lawGroupMap.size,
      loc: { name: `law_group:${lg.key}.name` },
    });
  }
  for (const { key, body, directive } of parseDefinitionEntries(path.join(modDir, "common", "law_groups"))) {
    if (!shouldApplyDirective(directive, lawGroupMap.has(key))) continue;
    const prev = lawGroupMap.get(key);
    const cat = extractScalar(body, "law_group_category");
    lawGroupMap.set(key, {
      key,
      id: `law_group:${key}`,
      category: cat || prev?.category || "uncategorized",
      sort_order: prev ? prev.sort_order : lawGroupMap.size,
      loc: { name: `law_group:${key}.name` },
    });
  }
  const lawGroups = [...lawGroupMap.values()];

  // 合并法律（laws）
  const lawMap = new Map();
  for (const law of baseLaws) {
    if (!law.key) continue;
    lawMap.set(law.key, {
      key: law.key,
      id: `law:${law.key}`,
      group_key: law.group_key || "",
      icon: law.icon || "",
      parent: law.parent || "",
      progressiveness: law.progressiveness ?? null,
      sort_order: Number.isFinite(law.sort_order) ? law.sort_order : lawMap.size,
      unlocking_technologies: (law.unlocking_technologies || []).map((t) => ({ key: t.key || t })).filter((x) => x.key),
      loc: {
        name: `law:${law.key}.name`,
        groupName: `law:${law.key}.groupName`,
        description: `law:${law.key}.description`,
      },
    });
  }
  for (const { key, body, directive } of parseDefinitionEntries(path.join(modDir, "common", "laws"))) {
    if (!shouldApplyDirective(directive, lawMap.has(key))) continue;
    const prev = lawMap.get(key);
    const groupKey = extractScalar(body, "group");
    const iconRaw = extractScalar(body, "icon");
    const parentRaw = extractScalar(body, "parent");
    const progRaw = extractScalar(body, "progressiveness");
    const prog = progRaw && Number.isFinite(Number(progRaw)) ? Number(progRaw) : null;
    const techs = extractSimpleList(body, "unlocking_technologies").map((tk) => ({ key: tk }));
    const isInject = directive === "INJECT" || directive === "TRY_INJECT";
    lawMap.set(key, {
      key,
      id: `law:${key}`,
      group_key: groupKey || (isInject ? prev?.group_key : "") || prev?.group_key || "",
      icon: iconRaw || prev?.icon || "",
      parent: parentRaw || (isInject ? prev?.parent : "") || "",
      progressiveness: prog !== null ? prog : (prev?.progressiveness ?? null),
      sort_order: prev ? prev.sort_order : lawMap.size,
      unlocking_technologies: techs.length ? techs : (prev?.unlocking_technologies || []),
      loc: {
        name: `law:${key}.name`,
        groupName: `law:${key}.groupName`,
        description: `law:${key}.description`,
      },
    });
  }
  const laws = [...lawMap.values()];

  // 合并意识形态（ideologies），包含完整的 law_stances（法律立场）与 source_file（用于类型判定）
  const ideologyMap = new Map();
  for (const ideo of baseIdeologies) {
    if (!ideo.key) continue;
    ideologyMap.set(ideo.key, {
      key: ideo.key,
      id: `ideology:${ideo.key}`,
      icon: ideo.icon || "",
      character_ideology: Boolean(ideo.character_ideology),
      is_universal: Boolean(ideo.is_universal),
      source_file: ideo.source_file || (ideo.character_ideology ? "character_ideologies.txt" : "00_ideologies.txt"),
      law_stances: (ideo.law_stances || []).map((st) => ({
        law_group_key: st.law_group_key || "",
        law_key: st.law_key || "",
        stance: st.stance || "neutral",
      })),
      loc: {
        name: `ideology:${ideo.key}.name`,
        description: `ideology:${ideo.key}.description`,
      },
    });
  }
  for (const { key, body, directive, sourceFile } of parseDefinitionEntries(path.join(modDir, "common", "ideologies"))) {
    if (!shouldApplyDirective(directive, ideologyMap.has(key))) continue;
    const prev = ideologyMap.get(key);
    const isInject = directive === "INJECT" || directive === "TRY_INJECT";
    const iconRaw = extractScalar(body, "icon");
    const charIdeo = extractScalar(body, "character_ideology");
    const univ = extractScalar(body, "is_universal");
    const parsedStances = parseIdeologyLawStances(body);
    let mergedStances;
    if (isInject && prev?.law_stances?.length) {
      const stanceByLaw = new Map(prev.law_stances.map((s) => [s.law_key, s]));
      for (const s of parsedStances) stanceByLaw.set(s.law_key, s);
      mergedStances = [...stanceByLaw.values()];
    } else {
      mergedStances = parsedStances.length ? parsedStances : (prev?.law_stances || []);
    }
    const isChar = charIdeo ? charIdeo === "yes" : Boolean(prev?.character_ideology);
    ideologyMap.set(key, {
      key,
      id: `ideology:${key}`,
      icon: iconRaw || prev?.icon || "",
      character_ideology: isChar,
      is_universal: univ ? univ === "yes" : Boolean(prev?.is_universal),
      source_file: sourceFile || prev?.source_file || (isChar ? "character_ideologies.txt" : "00_ideologies.txt"),
      law_stances: mergedStances,
      loc: {
        name: `ideology:${key}.name`,
        description: `ideology:${key}.description`,
      },
    });
  }
  const ideologies = [...ideologyMap.values()].sort((a, b) => a.key.localeCompare(b.key));

  // 利益集团（interest_groups）
  const interestGroups = baseIgs.map((ig) => ({
    key: ig.key,
    id: `interest_group:${ig.key}`,
    texture: ig.texture || "",
    loc: {
      name: `interest_group:${ig.key}.name`,
      description: `interest_group:${ig.key}.description`,
    },
  }));

  // 州区与战略区域
  const stateRegions = baseStates.map((sr) => ({
    key: sr.key,
    id: `state_region:${sr.key}`,
    strategic_regions: (sr.strategic_regions || []).map((r) => ({ key: r.key || r })).filter((x) => x.key),
    loc: { name: `state_region:${sr.key}.name` },
  }));
  const strategicRegions = baseStrategic.map((sr) => ({
    key: sr.key,
    id: `strategic_region:${sr.key}`,
    loc: { name: `strategic_region:${sr.key}.name` },
  }));

  // 合并公司（companies）
  const companyMap = new Map();
  for (const comp of baseCompanies) {
    if (!comp.key) continue;
    companyMap.set(comp.key, {
      key: comp.key,
      id: `company:${comp.key}`,
      icon: comp.icon || "",
      company_kind: comp.company_kind || "",
      category: comp.category || "",
      building_types: (comp.building_types || []).map((b) => ({ key: b.key || b })).filter((x) => x.key),
      extension_building_types: (comp.extension_building_types || []).map((b) => ({ key: b.key || b })).filter((x) => x.key),
      dlc_key: comp.dlc_key || "base",
      dlc_icon: comp.dlc_icon || "",
      loc: {
        name: `company:${comp.key}.name`,
        description: `company:${comp.key}.description`,
      },
    });
  }
  for (const { key, body, directive } of parseDefinitionEntries(path.join(modDir, "common", "company_types"))) {
    if (!shouldApplyDirective(directive, companyMap.has(key))) continue;
    const prev = companyMap.get(key);
    const iconRaw = extractScalar(body, "icon");
    const flavored = extractScalar(body, "flavored_company");
    const cat = extractScalar(body, "category");
    const bTypes = extractSimpleList(body, "building_types").map((k) => ({ key: k }));
    const extTypes = extractSimpleList(body, "extension_building_types").map((k) => ({ key: k }));
    companyMap.set(key, {
      key,
      id: `company:${key}`,
      icon: iconRaw || prev?.icon || "",
      company_kind: flavored ? (flavored === "yes" ? "historical" : "basic") : (prev?.company_kind || "historical"),
      category: cat || prev?.category || "",
      building_types: bTypes.length ? bTypes : (prev?.building_types || []),
      extension_building_types: extTypes.length ? extTypes : (prev?.extension_building_types || []),
      dlc_key: prev?.dlc_key || "base",
      dlc_icon: prev?.dlc_icon || "",
      loc: {
        name: `company:${key}.name`,
        description: `company:${key}.description`,
      },
    });
  }
  const companies = [...companyMap.values()].sort((a, b) => a.key.localeCompare(b.key));

  // 合并科技（technologies）
  const techMap = new Map();
  for (const tech of baseTechs) {
    if (!tech.key) continue;
    techMap.set(tech.key, {
      key: tech.key,
      id: `technology:${tech.key}`,
      era: tech.era || "era_1",
      category: tech.category || "society",
      icon: tech.icon || "",
      loc: {
        name: `technology:${tech.key}.name`,
        description: `technology:${tech.key}.description`,
      },
    });
  }
  for (const { key, body, directive } of parseDefinitionEntries(path.join(modDir, "common", "technology", "technologies"))) {
    if (!shouldApplyDirective(directive, techMap.has(key))) continue;
    const prev = techMap.get(key);
    const texRaw = extractScalar(body, "texture") || extractScalar(body, "icon");
    const era = extractScalar(body, "era");
    const cat = extractScalar(body, "category");
    techMap.set(key, {
      key,
      id: `technology:${key}`,
      era: era || prev?.era || "era_1",
      category: cat || prev?.category || "society",
      icon: texRaw || prev?.icon || "",
      loc: {
        name: `technology:${key}.name`,
        description: `technology:${key}.description`,
      },
    });
  }
  const technologies = [...techMap.values()].sort((a, b) => a.key.localeCompare(b.key));

  // 合并建筑与商品（buildings / goods）轻元数据，供解释文本中的 $building_xxx$ / $goods$ 引用查找译名
  const buildingMap = new Map();
  for (const b of baseBuildings) {
    if (!b.key) continue;
    buildingMap.set(b.key, {
      key: b.key,
      id: `building:${b.key}`,
      loc: { name: `building:${b.key}.name` },
    });
  }
  for (const { key, directive } of parseDefinitionEntries(path.join(modDir, "common", "buildings"))) {
    if (!shouldApplyDirective(directive, buildingMap.has(key))) continue;
    buildingMap.set(key, {
      key,
      id: `building:${key}`,
      loc: { name: `building:${key}.name` },
    });
  }
  const buildings = [...buildingMap.values()].sort((a, b) => a.key.localeCompare(b.key));

  const goods = baseGoods.map((g) => ({
    key: g.key,
    id: `goods:${g.key}`,
    loc: { name: `goods:${g.key}.name` },
  }));

  // 精简 events / journal_entries / decisions 供 extract_vic3_characters 跳过 test/debug 并提取 RA 新增项的 country_scope
  const eventMap = new Map(baseEvents.map((e) => {
    const id = e.id || e.script_key;
    return [id, {
      id,
      script_key: e.script_key || e.id,
      content_class: e.content_class,
      is_test: Boolean(e.is_test),
      is_debug: Boolean(e.is_debug),
      country_scope: e.country_scope || [],
    }];
  }));
  for (const { key: evId, body, directive } of parseDefinitionEntries(path.join(modDir, "events"))) {
    if (!shouldApplyDirective(directive, eventMap.has(evId))) continue;
    const prev = eventMap.get(evId);
    const extractedTags = extractCountryRefsOutsideNot(body, countryMap);
    eventMap.set(evId, {
      id: evId,
      script_key: evId,
      content_class: prev?.content_class || "event",
      is_test: prev?.is_test || /\bis_test\s*=\s*yes\b/i.test(body),
      is_debug: prev?.is_debug || /\bis_debug\s*=\s*yes\b/i.test(body),
      country_scope: extractedTags.length ? extractedTags : (prev?.country_scope || []),
    });
  }
  const slimEvents = [...eventMap.values()];

  const journalMap = new Map(baseJournals.map((j) => {
    const id = j.id || j.script_key;
    return [id, {
      id,
      script_key: j.script_key || j.id,
      content_class: j.content_class,
      is_test: Boolean(j.is_test),
      is_debug: Boolean(j.is_debug),
      country_scope: j.country_scope || [],
      triggered_event_ids: j.triggered_event_ids || [],
    }];
  }));
  for (const { key: jeId, body, directive } of parseDefinitionEntries(path.join(modDir, "common", "journal_entries"))) {
    if (!shouldApplyDirective(directive, journalMap.has(jeId))) continue;
    const prev = journalMap.get(jeId);
    const extractedTags = extractCountryRefsOutsideNot(body, countryMap);
    const triggered = [...new Set([
      ...(prev?.triggered_event_ids || []),
      ...[...body.matchAll(/\btrigger_event\s*=\s*\{[^}]*\bid\s*=\s*([A-Za-z0-9_.-]+)/g)].map((m) => m[1]),
      ...[...body.matchAll(/\btrigger_event\s*=\s*([A-Za-z0-9_.-]+)/g)].map((m) => m[1]).filter((id) => id !== "{"),
    ])];
    journalMap.set(jeId, {
      id: jeId,
      script_key: jeId,
      content_class: prev?.content_class || "journal_entry",
      is_test: prev?.is_test || /\bis_test\s*=\s*yes\b/i.test(body),
      is_debug: prev?.is_debug || /\bis_debug\s*=\s*yes\b/i.test(body),
      country_scope: extractedTags.length ? extractedTags : (prev?.country_scope || []),
      triggered_event_ids: triggered,
    });
  }
  const slimJournals = [...journalMap.values()];

  const decisionMap = new Map(baseDecisions.map((d) => {
    const id = d.id || d.script_key;
    return [id, {
      id,
      script_key: d.script_key || d.id,
      content_class: d.content_class,
      is_test: Boolean(d.is_test),
      is_debug: Boolean(d.is_debug),
      country_scope: d.country_scope || [],
    }];
  }));
  for (const { key: decId, body, directive } of parseDefinitionEntries(path.join(modDir, "common", "decisions"))) {
    if (!shouldApplyDirective(directive, decisionMap.has(decId))) continue;
    const prev = decisionMap.get(decId);
    const extractedTags = extractCountryRefsOutsideNot(body, countryMap);
    decisionMap.set(decId, {
      id: decId,
      script_key: decId,
      content_class: prev?.content_class || "decision",
      is_test: prev?.is_test || /\bis_test\s*=\s*yes\b/i.test(body),
      is_debug: prev?.is_debug || /\bis_debug\s*=\s*yes\b/i.test(body),
      country_scope: extractedTags.length ? extractedTags : (prev?.country_scope || []),
    });
  }
  const slimDecisions = [...decisionMap.values()];

  writeJson(path.join(dbDir, "countries.json"), countries);
  writeJson(path.join(dbDir, "cultures.json"), cultures);
  writeJson(path.join(dbDir, "religions.json"), religions);
  writeJson(path.join(dbDir, "ideologies.json"), ideologies);
  writeJson(path.join(dbDir, "interest_groups.json"), interestGroups);
  writeJson(path.join(dbDir, "law_groups.json"), lawGroups);
  writeJson(path.join(dbDir, "laws.json"), laws);
  writeJson(path.join(dbDir, "technologies.json"), technologies);
  writeJson(path.join(dbDir, "buildings.json"), buildings);
  writeJson(path.join(dbDir, "goods.json"), goods);
  writeJson(path.join(dbDir, "state_regions.json"), stateRegions);
  writeJson(path.join(dbDir, "strategic_regions.json"), strategicRegions);
  writeJson(path.join(dbDir, "companies.json"), companies);
  writeJson(path.join(dbDir, "events.json"), slimEvents);
  writeJson(path.join(dbDir, "journal_entries.json"), slimJournals);
  writeJson(path.join(dbDir, "decisions.json"), slimDecisions);

  // 为每条实体解析准确的中英文名称与说明映射（优先原版基线，再用 Mod 词典补充/覆盖）
  const chunkLocales = buildEntityLocaleBuckets({
    countries,
    cultures,
    religions,
    ideologies,
    interestGroups,
    lawGroups,
    laws,
    technologies,
    buildings,
    goods,
    stateRegions,
    strategicRegions,
    companies,
    baseLocZh,
    baseLocEn,
    locZh,
    locEn,
  });

  return {
    countries,
    cultures,
    religions,
    ideologies,
    interestGroups,
    lawGroups,
    laws,
    technologies,
    buildings,
    goods,
    stateRegions,
    strategicRegions,
    companies,
    chunkLocales,
  };
}

function normalizeReligionIconSource(raw) {
  // characterReligionIconPath() 只替换 .dds -> .webp；统一改后缀为 .dds 以便对应生成的 .webp
  const file = path.basename(String(raw || "").replaceAll("\\", "/"));
  if (!file) return "";
  return `gfx/interface/icons/religion_icons/${file.replace(/\.(?:png|webp|dds)$/i, ".dds")}`;
}

const RA_ENTITY_LOCALE_FALLBACKS = Object.freeze({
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
});

function buildEntityLocaleBuckets({
  countries,
  cultures,
  religions,
  ideologies,
  interestGroups,
  lawGroups,
  laws,
  technologies,
  buildings,
  goods,
  stateRegions,
  strategicRegions,
  companies,
  baseLocZh,
  baseLocEn,
  locZh,
  locEn,
}) {
  const resolvePair = (msgKey, rawKeys, fallback = "") => {
    let zh = "";
    let en = "";
    for (const rk of rawKeys) {
      if (!zh && locZh.has(rk)) zh = cleanLocDisplay(locZh.get(rk), locZh);
      if (!en && locEn.has(rk)) en = cleanLocDisplay(locEn.get(rk), locEn);
    }
    if (!zh && baseLocZh[msgKey]) zh = baseLocZh[msgKey];
    if (!en && baseLocEn[msgKey]) en = baseLocEn[msgKey];
    if ((!zh || zh === fallback) && RA_ENTITY_LOCALE_FALLBACKS["zh-Hans"][msgKey]) {
      zh = RA_ENTITY_LOCALE_FALLBACKS["zh-Hans"][msgKey];
    }
    if ((!en || en === fallback || /[\u4e00-\u9fff]/.test(en)) && RA_ENTITY_LOCALE_FALLBACKS.en[msgKey]) {
      en = RA_ENTITY_LOCALE_FALLBACKS.en[msgKey];
    }
    if (!zh) zh = en || fallback;
    if (!en) en = (/[\u4e00-\u9fff]/.test(zh) ? "" : zh) || fallback;
    return [zh, en];
  };

  const buckets = {
    country: { "zh-Hans": {}, en: {} },
    culture: { "zh-Hans": {}, en: {} },
    religion: { "zh-Hans": {}, en: {} },
    ideology: { "zh-Hans": {}, en: {} },
    law: { "zh-Hans": {}, en: {} },
    technology: { "zh-Hans": {}, en: {} },
    building: { "zh-Hans": {}, en: {} },
    goods: { "zh-Hans": {}, en: {} },
    region: { "zh-Hans": {}, en: {} },
    company: { "zh-Hans": {}, en: {} },
  };

  const setPair = (bucketKey, msgKey, zh, en) => {
    if (zh) buckets[bucketKey]["zh-Hans"][msgKey] = zh;
    if (en) buckets[bucketKey].en[msgKey] = en;
  };

  for (const c of countries) {
    const [zh, en] = resolvePair(`country:${c.tag}.name`, [c.tag], c.tag);
    setPair("country", `country:${c.tag}.name`, zh, en);
  }
  for (const cu of cultures) {
    const [zh, en] = resolvePair(`culture:${cu.key}.name`, [cu.key], cu.key);
    setPair("culture", `culture:${cu.key}.name`, zh, en);
  }
  for (const rel of religions) {
    const [zh, en] = resolvePair(`religion:${rel.key}.name`, [rel.key], rel.key);
    setPair("religion", `religion:${rel.key}.name`, zh, en);
  }
  for (const ideo of ideologies) {
    const [zh, en] = resolvePair(`ideology:${ideo.key}.name`, [ideo.key], ideo.key);
    setPair("ideology", `ideology:${ideo.key}.name`, zh, en);
    const [dZh, dEn] = resolvePair(`ideology:${ideo.key}.description`, [`${ideo.key}_desc`], "");
    setPair("ideology", `ideology:${ideo.key}.description`, dZh, dEn);
  }
  for (const ig of interestGroups) {
    const [zh, en] = resolvePair(`interest_group:${ig.key}.name`, [ig.key], ig.key);
    setPair("ideology", `interest_group:${ig.key}.name`, zh, en);
    const [dZh, dEn] = resolvePair(`interest_group:${ig.key}.description`, [`${ig.key}_desc`], "");
    setPair("ideology", `interest_group:${ig.key}.description`, dZh, dEn);
  }
  for (const lg of lawGroups) {
    const [zh, en] = resolvePair(`law_group:${lg.key}.name`, [lg.key], lg.key);
    setPair("law", `law_group:${lg.key}.name`, zh, en);
  }
  for (const law of laws) {
    const [zh, en] = resolvePair(`law:${law.key}.name`, [law.key], law.key);
    setPair("law", `law:${law.key}.name`, zh, en);
    if (law.group_key) {
      const [gZh, gEn] = resolvePair(`law_group:${law.group_key}.name`, [law.group_key], law.group_key);
      setPair("law", `law:${law.key}.groupName`, gZh, gEn);
    }
    const [dZh, dEn] = resolvePair(`law:${law.key}.description`, [`${law.key}_desc`], "");
    setPair("law", `law:${law.key}.description`, dZh, dEn);
  }
  for (const tech of technologies) {
    const [zh, en] = resolvePair(`technology:${tech.key}.name`, [tech.key], tech.key);
    setPair("technology", `technology:${tech.key}.name`, zh, en);
    const [dZh, dEn] = resolvePair(`technology:${tech.key}.description`, [`${tech.key}_desc`], "");
    setPair("technology", `technology:${tech.key}.description`, dZh, dEn);
  }
  for (const b of buildings) {
    const [zh, en] = resolvePair(`building:${b.key}.name`, [b.key], b.key);
    setPair("building", `building:${b.key}.name`, zh, en);
  }
  for (const g of goods) {
    const [zh, en] = resolvePair(`goods:${g.key}.name`, [g.key], g.key);
    setPair("goods", `goods:${g.key}.name`, zh, en);
  }
  for (const sr of stateRegions) {
    const [zh, en] = resolvePair(`state_region:${sr.key}.name`, [sr.key], sr.key);
    setPair("region", `state_region:${sr.key}.name`, zh, en);
  }
  for (const str of strategicRegions) {
    const [zh, en] = resolvePair(`strategic_region:${str.key}.name`, [str.key], str.key);
    setPair("region", `strategic_region:${str.key}.name`, zh, en);
  }
  for (const comp of companies) {
    const [zh, en] = resolvePair(`company:${comp.key}.name`, [comp.key], comp.key);
    setPair("company", `company:${comp.key}.name`, zh, en);
    const [dZh, dEn] = resolvePair(`company:${comp.key}.description`, [`${comp.key}_desc`], "");
    setPair("company", `company:${comp.key}.description`, dZh, dEn);
  }

  return buckets;
}

/** 扫描被 RA 人物关联引用的事件、日志与决议，构建双语标题轻量化 content chunk */
function buildReferencedContentData({ baselineDbDir, dbDir, gameDir, modDir, locZh, locEn }) {
  const chars = readJson(path.join(dbDir, "characters.json"));
  const wantedEvents = new Set();
  const wantedJournals = new Set();
  const wantedDecisions = new Set();
  for (const ch of chars) {
    for (const id of ch.references?.events || []) wantedEvents.add(id);
    for (const id of ch.references?.journals || []) wantedJournals.add(id);
    for (const id of ch.references?.decisions || []) wantedDecisions.add(id);
  }

  const baseEventsById = new Map(
    readOptionalJson(path.join(baselineDbDir, "events.json"), []).map((e) => [e.id || e.script_key, e]),
  );
  const baseJournalsById = new Map(
    readOptionalJson(path.join(baselineDbDir, "journal_entries.json"), []).map((j) => [j.id || j.script_key, j]),
  );
  const baseDecisionsById = new Map(
    readOptionalJson(path.join(baselineDbDir, "decisions.json"), []).map((d) => [d.id || d.script_key, d]),
  );

  // 从原版 + Mod 的 events/**/*.txt 提取被引用事件的 title / desc 本地化键（mod 覆盖同 ID）
  const eventKeySpecs = new Map();
  for (const layerDir of [gameDir, modDir]) {
    const evDir = path.join(layerDir, "events");
    if (!fs.statSync(evDir, { throwIfNoEntry: false })?.isDirectory()) continue;
    for (const file of listFilesRecursive(evDir, [".txt"])) {
      const source = stripBomAndComments(fs.readFileSync(file, "utf8"));
      let i = 0;
      const n = source.length;
      while (i < n) {
        while (i < n && /\s/.test(source[i])) i += 1;
        if (i >= n) break;
        const eq = source.indexOf("=", i);
        if (eq === -1) break;
        const rawLeft = source.slice(i, eq).trim();
        let j = eq + 1;
        while (j < n && /\s/.test(source[j])) j += 1;
        if (j >= n || source[j] !== "{") {
          const nl = source.indexOf("\n", j);
          i = nl === -1 ? n : nl + 1;
          continue;
        }
        const endBrace = findMatchingBrace(source, j);
        const { key: evId } = parseDefinitionDirective(rawLeft);
        if (evId && wantedEvents.has(evId)) {
          const body = source.slice(j + 1, endBrace);
          eventKeySpecs.set(evId, {
            titleKey: extractScalar(body, "title") || `${evId}.t`,
            descKey: extractScalar(body, "desc") || `${evId}.d`,
          });
        }
        i = endBrace + 1;
      }
    }
  }

  const pickText = (keys, locMap, fallback) => {
    for (const k of keys) {
      if (k && locMap.has(k)) {
        const cleaned = cleanLocDisplay(locMap.get(k), locMap);
        if (cleaned) return cleaned;
      }
    }
    return fallback || "";
  };

  const contentEvents = [...wantedEvents].sort().map((id) => {
    const spec = eventKeySpecs.get(id);
    const base = baseEventsById.get(id);
    const titleKeys = [spec?.titleKey, `${id}.t`, base?.title_key];
    const descKeys = [spec?.descKey, `${id}.d`, base?.desc_key];
    const enTitle = pickText(titleKeys, locEn, base?.locales?.en?.title || id);
    const zhTitle = pickText(titleKeys, locZh, base?.locales?.zhHans?.title || enTitle);
    const enDesc = pickText(descKeys, locEn, base?.locales?.en?.desc || "");
    const zhDesc = pickText(descKeys, locZh, base?.locales?.zhHans?.desc || enDesc);
    return {
      id,
      key: id,
      locales: {
        zhHans: { title: zhTitle, desc: zhDesc },
        en: { title: enTitle, desc: enDesc },
      },
    };
  });

  const journalEntries = [...wantedJournals].sort().map((id) => {
    const base = baseJournalsById.get(id);
    const enName = pickText([id], locEn, base?.locales?.en?.name || id);
    const zhName = pickText([id], locZh, base?.locales?.zhHans?.name || enName);
    const enReason = pickText([`${id}_reason`], locEn, base?.locales?.en?.reason || "");
    const zhReason = pickText([`${id}_reason`], locZh, base?.locales?.zhHans?.reason || enReason);
    return {
      id,
      script_key: id,
      locales: {
        zhHans: { name: zhName, reason: zhReason },
        en: { name: enName, reason: enReason },
      },
    };
  });

  const RA_DECISION_FALLBACK_LOC = new Map([
    ["HNA_HNA", {
      zh: "成立武汉国民政府（汪精卫）",
      en: "Establish the Wuhan Nationalist Government (Wang Jingwei)",
      zhDesc: "由湖南地方政府推动成立国民政府。",
      enDesc: "Establish the Nationalist Government under Wang Jingwei.",
    }],
    ["wwj_wjw", {
      en: "Welcome Chairman Wang Back to Nanjing",
      enDesc: "Return to Nanjing and inaugurate the Reorganized National Government.",
    }],
    ["27_edward_albert_christian_heir", {
      en: "Edward VIII Becomes Heir",
      enDesc: "Eldest son of George V, Edward VIII becomes heir to the throne.",
    }],
    ["27_spa_juan_31", {
      en: "Prince Juan Becomes Heir",
      enDesc: "Third son of Alfonso XIII, Prince Juan becomes heir to the kingdom.",
    }],
  ]);

  const decisions = [...wantedDecisions].sort().map((id) => {
    const base = baseDecisionsById.get(id);
    const fb = RA_DECISION_FALLBACK_LOC.get(id);
    const enName = pickText([id, `${id}_decision`], locEn, fb?.en || base?.locales?.en?.name || id);
    const zhName = pickText([id, `${id}_decision`], locZh, fb?.zh || base?.locales?.zhHans?.name || enName);
    const enDesc = pickText([`${id}_desc`, `${id}_decision_desc`], locEn, fb?.enDesc || base?.locales?.en?.desc || "");
    const zhDesc = pickText([`${id}_desc`, `${id}_decision_desc`], locZh, fb?.zhDesc || base?.locales?.zhHans?.desc || enDesc);
    return {
      id,
      script_key: id,
      locales: {
        zhHans: { name: zhName, desc: zhDesc },
        en: { name: enName, desc: enDesc },
      },
    };
  });

  return { contentEvents, journalEntries, decisions };
}

/* ───────────────────────── 资产准备与图标转换 ───────────────────────── */

function prepareRaSiteAssets({
  sourceSite,
  targetSite,
  gameDir,
  modDir,
  dbDir,
  portraitsDistDir,
  pythonBin,
  mergedMeta,
}) {
  const destAssets = path.join(targetSite, "assets");
  const srcAssets = path.join(sourceSite, "assets");
  fs.mkdirSync(destAssets, { recursive: true });

  // 仅拷贝角色子站必需资产目录，不拷贝地图、建筑、商品、科技等重资产
  const raBrandSource = path.join(root, "brand", "ra");
  const destBrandDir = path.join(destAssets, "brand");
  if (fs.existsSync(raBrandSource)) {
    fs.mkdirSync(destBrandDir, { recursive: true });
    for (const entry of fs.readdirSync(raBrandSource, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.toLowerCase() !== "readme.md") {
        fs.copyFileSync(path.join(raBrandSource, entry.name), path.join(destBrandDir, entry.name));
      }
    }
  } else {
    const fallbackBrand = path.join(srcAssets, "brand");
    if (fs.existsSync(fallbackBrand)) {
      copyDirectory(fallbackBrand, destBrandDir);
    }
  }

  for (const subDir of [
    "lucide",
    "dlc",
    "concept-icons",
    "interest-groups",
    "ideologies",
    "laws",
    "companies",
    "technologies",
    "goods",
    "buildings",
    "combat-units",
    "ship-types",
    "diplomatic-actions",
    "mobilization-options",
    "treaty-articles",
    "interest-group-traits",
    "political-parties",
    "pops",
    "state-traits",
    "event-icons/religion_icons",
    "flags",
    "about",
  ]) {
    const srcSub = path.join(srcAssets, ...subDir.split("/"));
    if (fs.existsSync(srcSub)) {
      copyDirectory(srcSub, path.join(destAssets, ...subDir.split("/")));
    }
  }
  for (const singleFile of ["pinyin-pro.min.js", "victorian-century-flags.js"]) {
    const sf = path.join(srcAssets, singleFile);
    if (fs.existsSync(sf)) fs.copyFileSync(sf, path.join(destAssets, singleFile));
  }

  // 使用 RA 官方角标 dlc_ra_plus.png，并对其偏心的透明画布做严格几何居中裁切（移除先前临时 SVG）
  fs.mkdirSync(path.join(destAssets, "dlc"), { recursive: true });
  fs.rmSync(path.join(destAssets, "dlc", "dlc_ra.svg"), { force: true });
  const raBadgeSource = path.join(modDir, "gfx", "interface", "icons", "dlc_icons", "dlc_ra_plus.png");
  if (!fs.existsSync(raBadgeSource)) {
    throw new Error(`找不到 RA 官方角标文件：${raBadgeSource}`);
  }
  const raBadgeDest = path.join(destAssets, "dlc", "dlc_ra_plus.png");
  const recenterScript = [
    "import sys",
    "from PIL import Image",
    "import numpy as np",
    "src, dst = sys.argv[1], sys.argv[2]",
    "im = Image.open(src).convert('RGBA')",
    "arr = np.array(im)",
    "ys, xs = np.where(arr[:, :, 3] > 16)",
    "if len(xs) and len(ys):",
    "    x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1",
    "    crop = im.crop((x0, y0, x1, y1))",
    "    w, h = crop.size",
    "    side = max(w, h) + 12",
    "    out = Image.new('RGBA', (side, side), (0, 0, 0, 0))",
    "    out.paste(crop, ((side - w) // 2, (side - h) // 2))",
    "    out.save(dst)",
    "else:",
    "    im.save(dst)",
  ].join("\n");
  const badgeRes = spawnSync(pythonBin, ["-c", recenterScript, raBadgeSource, raBadgeDest], { encoding: "utf8" });
  if (badgeRes.status !== 0 || !fs.existsSync(raBadgeDest)) {
    fs.copyFileSync(raBadgeSource, raBadgeDest);
  }

  // 构建 211 项特质与角色身份 WebP 图标
  const assetRes = spawnSync(
    process.execPath,
    [
      path.join(scriptDir, "build_character_assets.mjs"),
      "--game-path",
      path.dirname(gameDir),
      "--mod-path",
      modDir,
      "--database",
      dbDir,
      "--site",
      targetSite,
      "--python",
      pythonBin,
    ],
    { encoding: "utf8", stdio: "inherit" },
  );
  if (assetRes.status !== 0) {
    throw new Error(`build_character_assets.mjs 执行失败 (code=${assetRes.status})`);
  }

  // 统一转换 RA 与缺失的原版图标（意识形态 / 法律 / 公司 / 科技 / 宗教）
  const tasks = [];
  const collectFlatIconTasks = ({
    modRelDir,
    destSubDir,
    formats,
    entityList = [],
    iconField = "icon",
    ignoreDirSegment = "",
  }) => {
    const outDir = path.join(destAssets, ...destSubDir.split("/"));
    const modIconDir = path.join(modDir, ...modRelDir.split("/"));
    const seenStems = new Set();
    const sortUnusedFirst = (files) => files.sort((a, b) => {
      const au = a.includes(`${path.sep}unused${path.sep}`) ? 0 : 1;
      const bu = b.includes(`${path.sep}unused${path.sep}`) ? 0 : 1;
      return au - bu || a.localeCompare(b);
    });
    const queueFile = (srcFile, stem) => {
      tasks.push({
        source: srcFile,
        outputs: formats.map((fmt) => ({
          path: path.join(outDir, `${stem}.${fmt.toLowerCase()}`),
          format: fmt,
        })),
      });
      seenStems.add(stem.toLowerCase());
    };

    if (fs.statSync(modIconDir, { throwIfNoEntry: false })?.isDirectory()) {
      const modFiles = sortUnusedFirst(
        listFilesRecursive(modIconDir, [".dds", ".png", ".tga"]).filter(
          (f) => !ignoreDirSegment || !f.includes(`${path.sep}${ignoreDirSegment}${path.sep}`),
        ),
      );
      for (const file of modFiles) {
        queueFile(file, path.basename(file, path.extname(file)));
      }
    }

    for (const item of entityList) {
      const rawIcon = String(item[iconField] || "").replaceAll("\\", "/").replace(/^\/+/, "");
      if (!rawIcon) continue;
      const stem = path.basename(rawIcon, path.extname(rawIcon));
      const primaryExt = formats[0].toLowerCase();
      const primaryDest = path.join(outDir, `${stem}.${primaryExt}`);
      if (fs.existsSync(primaryDest) || seenStems.has(stem.toLowerCase())) continue;
      for (const baseRoot of [modDir, gameDir]) {
        const candidate = path.join(baseRoot, ...rawIcon.split("/"));
        if (fs.statSync(candidate, { throwIfNoEntry: false })?.isFile()) {
          queueFile(candidate, stem);
          break;
        }
      }
    }
  };

  collectFlatIconTasks({
    modRelDir: "gfx/interface/icons/ideology_icons",
    destSubDir: "ideologies",
    formats: ["PNG", "WEBP"],
    entityList: mergedMeta.ideologies,
  });
  collectFlatIconTasks({
    modRelDir: "gfx/interface/icons/law_icons",
    destSubDir: "laws",
    formats: ["PNG", "WEBP"],
    entityList: mergedMeta.laws,
  });
  collectFlatIconTasks({
    modRelDir: "gfx/interface/icons/company_icons",
    destSubDir: "companies",
    formats: ["PNG", "WEBP"],
    entityList: mergedMeta.companies,
    ignoreDirSegment: "company_backgrounds",
  });
  collectFlatIconTasks({
    modRelDir: "gfx/interface/icons/invention_icons",
    destSubDir: "technologies",
    formats: ["WEBP"],
    entityList: mergedMeta.technologies,
  });
  collectFlatIconTasks({
    modRelDir: "gfx/interface/icons/religion_icons",
    destSubDir: "event-icons/religion_icons",
    formats: ["WEBP"],
    entityList: mergedMeta.religions,
    iconField: "icon_source",
  });

  if (tasks.length) {
    convertImagesWithPython(tasks, pythonBin);
  }

  // 同步肖像（如果 output/portrait-studio/ra/dist 已经有打包图）
  syncPortraitsIntoSite(portraitsDistDir, targetSite);
}

function syncPortraitsIntoSite(srcDistDir, targetSite) {
  const destRoot = path.join(targetSite, "assets", "character-portraits");
  if (!fs.statSync(srcDistDir, { throwIfNoEntry: false })?.isDirectory()) {
    return { portraits_synced: 0, thumbs_synced: 0 };
  }
  const srcFull = firstExistingDir(srcDistDir, ["portraits", "full"]);
  const srcThumb = firstExistingDir(srcDistDir, ["thumbs", "thumb"]);
  let portraitsSynced = 0;
  let thumbsSynced = 0;

  const shouldCopyPortrait = (fileName) => {
    if (!fileName.toLowerCase().endsWith(".webp")) return false;
    const stem = fileName.replace(/\.webp$/i, "");
    return !RA_PENDING_RECAPTURE_DNA_KEYS.has(stem);
  };

  if (srcFull) {
    const destFull = path.join(destRoot, "portraits");
    fs.rmSync(destFull, { recursive: true, force: true });
    fs.mkdirSync(destFull, { recursive: true });
    for (const entry of fs.readdirSync(srcFull, { withFileTypes: true })) {
      if (entry.isFile() && shouldCopyPortrait(entry.name)) {
        fs.copyFileSync(path.join(srcFull, entry.name), path.join(destFull, entry.name));
        portraitsSynced += 1;
      }
    }
  }
  if (srcThumb) {
    const destThumb = path.join(destRoot, "thumbs");
    fs.rmSync(destThumb, { recursive: true, force: true });
    fs.mkdirSync(destThumb, { recursive: true });
    for (const entry of fs.readdirSync(srcThumb, { withFileTypes: true })) {
      if (entry.isFile() && shouldCopyPortrait(entry.name)) {
        fs.copyFileSync(path.join(srcThumb, entry.name), path.join(destThumb, entry.name));
        thumbsSynced += 1;
      }
    }
  }
  return { portraits_synced: portraitsSynced, thumbs_synced: thumbsSynced };
}

function convertImagesWithPython(tasks, pythonCmd) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vic3-ra-icons-"));
  const manifestPath = path.join(tmpDir, "tasks.json");
  const pyCode = [
    "import json, struct, sys",
    "from pathlib import Path",
    "from PIL import Image",
    "",
    "def open_rgba(src: Path) -> Image.Image:",
    "    try:",
    "        with Image.open(src) as im:",
    "            return im.convert('RGBA')",
    "    except NotImplementedError:",
    "        data = src.read_bytes()",
    "        if len(data) < 148 or data[:4] != b'DDS ' or data[84:88] != b'DX10':",
    "            raise",
    "        _, _, _, h, w, _, _, _ = struct.unpack_from('<4s7I', data, 0)",
    "        dxgi_fmt = struct.unpack_from('<I', data, 128)[0]",
    "        need = w * h * 4",
    "        pixels = data[148:148 + need]",
    "        if len(pixels) < need:",
    "            raise",
    "        if dxgi_fmt in (87, 90, 91):",
    "            return Image.frombytes('RGBA', (w, h), pixels, 'raw', 'BGRA')",
    "        if dxgi_fmt in (28, 29):",
    "            return Image.frombytes('RGBA', (w, h), pixels, 'raw', 'RGBA')",
    "        raise",
    "",
    "tasks = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))",
    "for task in tasks:",
    "    rgba = open_rgba(Path(task['source']))",
    "    for out in task['outputs']:",
    "        dst = Path(out['path'])",
    "        dst.parent.mkdir(parents=True, exist_ok=True)",
    "        if out['format'] == 'WEBP':",
    "            rgba.save(dst, 'WEBP', quality=88, method=2)",
    "        else:",
    "            rgba.save(dst, 'PNG')",
  ].join("\n");
  try {
    fs.writeFileSync(manifestPath, JSON.stringify(tasks), "utf8");
    const res = spawnSync(pythonCmd, ["-c", pyCode, manifestPath], { encoding: "utf8", stdio: "inherit" });
    if (res.status !== 0) {
      throw new Error(`图标转换失败 (${pythonCmd}): exit ${res.status}`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/* ───────────────────────── 轻量化前端数据分块 ───────────────────────── */

function buildRaSiteMetaChunks({ targetSite, mergedMeta, contentRefChunk }) {
  const chunkSpecs = [
    {
      chunkKey: "country",
      file: "data-countries-1.js",
      payload: { countries: mergedMeta.countries },
      counts: { countries: mergedMeta.countries.length },
    },
    {
      chunkKey: "culture",
      file: "data-cultures.js",
      payload: { cultures: mergedMeta.cultures },
      counts: { cultures: mergedMeta.cultures.length },
    },
    {
      chunkKey: "religion",
      file: "data-religions.js",
      payload: { religions: mergedMeta.religions },
      counts: { religions: mergedMeta.religions.length },
    },
    {
      chunkKey: "ideology",
      file: "data-ideologies.js",
      payload: {
        ideologies: mergedMeta.ideologies,
        interestGroups: mergedMeta.interestGroups,
      },
      counts: {
        ideologies: mergedMeta.ideologies.length,
        interestGroups: mergedMeta.interestGroups.length,
      },
    },
    {
      chunkKey: "law",
      file: "data-laws.js",
      payload: {
        laws: mergedMeta.laws,
        lawGroups: mergedMeta.lawGroups,
      },
      counts: {
        laws: mergedMeta.laws.length,
        lawGroups: mergedMeta.lawGroups.length,
      },
    },
    {
      chunkKey: "technology",
      file: "data-technologies.js",
      payload: {
        technologies: mergedMeta.technologies,
      },
      counts: {
        technologies: mergedMeta.technologies.length,
      },
    },
    {
      chunkKey: "building",
      file: "data-buildings.js",
      payload: {
        buildings: mergedMeta.buildings,
      },
      counts: {
        buildings: mergedMeta.buildings.length,
      },
    },
    {
      chunkKey: "goods",
      file: "data-goods.js",
      payload: {
        goods: mergedMeta.goods,
      },
      counts: {
        goods: mergedMeta.goods.length,
      },
    },
    {
      chunkKey: "region",
      file: "data-regions.js",
      payload: {
        stateRegions: mergedMeta.stateRegions,
        strategicRegions: mergedMeta.strategicRegions,
      },
      counts: {
        stateRegions: mergedMeta.stateRegions.length,
        strategicRegions: mergedMeta.strategicRegions.length,
      },
    },
    {
      chunkKey: "company",
      file: "data-companies.js",
      payload: { companies: mergedMeta.companies },
      counts: { companies: mergedMeta.companies.length },
    },
    {
      chunkKey: "content",
      file: "data-content.js",
      payload: {
        contentEvents: contentRefChunk.contentEvents,
        journalEntries: contentRefChunk.journalEntries,
        decisions: contentRefChunk.decisions,
      },
      counts: {
        contentEvents: contentRefChunk.contentEvents.length,
        journalEntries: contentRefChunk.journalEntries.length,
        decisions: contentRefChunk.decisions.length,
      },
      skipLocaleChunk: true,
    },
  ];

  const indexObj = {
    meta: {
      dataset_name: RA_SITE_TITLE_ZH,
      site_title: RA_SITE_TITLE_ZH,
      victoria3_version: RA_VICTORIA3_VERSION,
      ra_version: RA_SITE_VERSION,
      generated_at: new Date().toISOString(),
    },
    chunks: {},
    locales: {
      supported: ["zh-Hans", "en"],
      chunks: { "zh-Hans": {}, en: {} },
      search_index: { path: "search-index.js", sha256: "" },
    },
  };

  for (const spec of chunkSpecs) {
    fs.writeFileSync(
      path.join(targetSite, spec.file),
      `window.VIC3_DATA_CHUNK = ${JSON.stringify(spec.payload)};\n`,
      "utf8",
    );
    indexObj.chunks[spec.chunkKey] = {
      files: [spec.file],
      keys: Object.keys(spec.payload),
      counts: spec.counts,
    };

    if (spec.skipLocaleChunk) continue;
    for (const locale of ["zh-Hans", "en"]) {
      const messages = mergedMeta.chunkLocales[spec.chunkKey]?.[locale] || {};
      const localeFile = `locale-${spec.chunkKey}.${locale}.js`;
      const chunkId = `${locale}:${spec.chunkKey}:locale-${spec.chunkKey}`;
      const source = `window.VIC3_LOCALE_CHUNKS = window.VIC3_LOCALE_CHUNKS || {};\nwindow.VIC3_LOCALE_CHUNKS[${JSON.stringify(chunkId)}] = ${JSON.stringify({ locale, messages })};\n`;
      fs.writeFileSync(path.join(targetSite, localeFile), source, "utf8");
      indexObj.locales.chunks[locale][spec.chunkKey] = {
        files: [{ id: chunkId, path: localeFile, sha256: sha256Text(source), missing: 0 }],
        missing: 0,
      };
    }
  }

  const searchInitSource = `window.VIC3_SEARCH_INDEX = ${JSON.stringify({ locales: ["zh-Hans", "en"], entries: [] })};\n`;
  fs.writeFileSync(path.join(targetSite, "search-index.js"), searchInitSource, "utf8");
  indexObj.locales.search_index.sha256 = sha256Text(searchInitSource);

  if (indexObj.meta) {
    delete indexObj.meta.game_path;
    delete indexObj.meta.mod_path;
    delete indexObj.meta.source_paths;
  }
  fs.writeFileSync(
    path.join(targetSite, "data-index.js"),
    `window.VIC3_DATA_INDEX = ${JSON.stringify(indexObj)};\n`,
    "utf8",
  );
}

/* ───────────────────────── 前端站点与仅角色改造 ───────────────────────── */

function buildRaFrontend({ sourceSite, targetSite, siteToken, raVersion }) {
  copyDirectory(path.join(sourceSite, "app"), path.join(targetSite, "app"));
  copyDirectory(path.join(sourceSite, "styles"), path.join(targetSite, "styles"));
  copyDirectory(path.join(sourceSite, "locales"), path.join(targetSite, "locales"));
  fs.copyFileSync(path.join(sourceSite, "styles.css"), path.join(targetSite, "styles.css"));

  // 收集 ideologies 目录下兼有 png 与 webp 的路径用于 webpPreferredImageHtml（charactersOnly 站不展示公司/法律）
  const webpAssetPaths = [];
  for (const subDir of ["ideologies"]) {
    const dir = path.join(targetSite, "assets", subDir);
    if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) continue;
    const entries = new Set(fs.readdirSync(dir));
    for (const file of entries) {
      if (!file.endsWith(".webp")) continue;
      const pngName = file.replace(/\.webp$/i, ".png");
      if (entries.has(pngName)) {
        webpAssetPaths.push(`assets/${subDir}/${pngName}`);
      }
    }
  }
  webpAssetPaths.sort();

  const configSource = [
    "window.VICTORIAN_CENTURY_SITE_CONFIG = Object.freeze({",
    `  siteTitle: ${JSON.stringify(RA_SITE_TITLE_ZH)},`,
    `  siteTitleEn: ${JSON.stringify(RA_SITE_TITLE_EN)},`,
    `  siteVersion: ${JSON.stringify(raVersion)},`,
    `  victoria3Version: ${JSON.stringify(RA_VICTORIA3_VERSION)},`,
    "  charactersOnly: true,",
    '  provinceMap: "",',
    '  dataIndex: "data-index.js",',
    '  mapData: "",',
    '  dataRoot: ".",',
    '  localeRoot: "locales",',
    `  webpAssetPaths: ${JSON.stringify(webpAssetPaths)},`,
    "});",
    "",
  ].join("\n");
  fs.writeFileSync(path.join(targetSite, "victorian-century-config.js"), configSource, "utf8");

  writeRaSiteManifest({ targetSite, raVersion, webpAssetPaths });
  writeRaCssAndHtml({ sourceSite, targetSite, siteToken, raVersion });
}

function writeRaSiteManifest({ targetSite, raVersion, webpAssetPaths }) {
  const zhOverrides = {
    "ui.homeAria": "RA历史时间线 人物资料站首页",
    "home.raDatabaseTitle": "RA历史时间线 人物资料站",
    "home.raScopeBadge": "仅人物资料 · 无RA其他内容",
    "home.raAuthBadge": "已获 RA 制作者授权",
    "home.raScopeNoticeTitle": "收录范围与授权声明",
    "home.raScopeNoticeBody": "本子站目前仅提供人物资料功能（历史人物、角色肖像与人物特质），不包含 RA历史时间线 模组的事件、日志、国家、法案或经济等其他内容；站点数据制作与发布已获 RA 制作者授权。",
    "home.raSearchPlaceholder": "即时搜索人物姓名、国家、角色Key或特质（支持回车筛选）…",
    "search.placeholder": "搜索历史人物、人物特质…",
    "search.allRecords": "搜索人物与特质",
    "library.realismAi": "RA历史时间线 人物站",
    "board.vcChange.title": "RA 变更",
    "board.vcChange.added": "RA 新增",
    "board.vcChange.adjusted": "RA 修改",
    "board.vcChange.iconAdded": "RA历史时间线：新增",
    "board.vcChange.iconAdjusted": "RA历史时间线：修改",
    "vc.badge.added": "RA 新增",
    "vc.badge.adjusted": "RA 修改",
    "vc.badge.addedTitle": "RA历史时间线（Realism AI History Line）新增的角色或特质",
    "vc.badge.adjustedTitle": "RA历史时间线（Realism AI History Line）调整的角色或特质",
    "filter.vcAdded": "RA 新增",
    "filter.vcAdjusted": "RA 修改",
    "settings.raDescription": "这些选项会影响 RA 人物资料站的人物列表、肖像画廊、特质墙、搜索与统计显示。",
    "settings.hidePlayerEasterEggs": "隐藏玩家彩蛋角色与玩家彩蛋特质",
    "settings.hidePlayerEasterEggsDesc": "默认开启：隐藏 RA 社区群友、赞助者及挑战赛优胜者相关的玩家彩蛋角色（24 名）与对应特质（18 项）。关闭后将在全站列表、特质墙与搜索中恢复显示。",
    "about.intro": "{site} 是面向《维多利亚 3》RA历史时间线（Realism AI History Line，简称 RA）的独立人物资料子站，仅收录历史人物、肖像与人物特质（不含 RA 模组其他内容），基于游戏原版 {version} 与 RA v10.9 合并生成，并已获 RA 制作者授权。",
    "about.usage": "本子站仅展示获 RA 制作者授权的历史人物、事件/日志角色、静态肖像与人物特质，不包含 RA 模组的事件、日志、国家、法律或经济等独立板块；国家、文化、宗教、利益集团与意识形态等标签支持悬停查看，并支持点击或右键筛选对应人物。",
    "about.raPortraits": "静态肖像",
    "about.raAddedCharacters": "RA 新增人物",
    "about.raAddedTraits": "RA 新增特质",
    "about.tagGuideIntro": "RA 人物资料站沿用全站语义色系与实体图标区分标签类别。本站仅开放人物与人物特质详情页，其余实体标签提供悬停详情与右键筛选，不提供独立板块跳转。",
    "about.tagGroup.1.desc": "主权国家（前置 3 字 TAG 替代小国旗，如 GBR 大不列颠；支持悬停查看与右键筛选人物，不设独立国家板块）",
    "about.tagGroup.5.desc": "利益集团（支持悬停查看与右键筛选人物，不设独立利益集团板块）",
    "about.tagGroup.9.desc": "意识形态、史实人物、人物特质与职能（人物与人物特质可点击进入详情页；意识形态支持悬停查看法律立场与右键筛选）",
    "about.tagGroup.10.desc": "文化与宗教（支持悬停查看与右键筛选人物，不设独立文化或宗教板块）",
    "about.tagGroup.11.desc": "关联事件、日志、决议、修正与 DLC（在人物与特质详情中作为来源和关联参考展示，不设独立板块跳转）",
    "about.tagRule.attributes": "登场方式、角色身份、RA 新增/修改标注等非实体属性统一采用低饱和度中性灰或主题强调标签，便于快速识别相比原版 1.15.3 的 RA 变动条目。",
    "about.tagRule.navigationTitle": "点击跳转与悬停筛选范围",
    "about.tagRule.navigation": "仅历史人物与人物特质支持点击跳转至详情页；国家、文化、宗教、利益集团、意识形态等标签支持悬停查看说明，并支持点击或右键筛选人物，关联事件/日志/决议/公司仅作静态参考展示，不提供独立板块跳转。",
    "about.sourceRa": "站点人物与特质数据由本地《维多利亚 3》安装目录与 RA历史时间线（Realism AI History Line）创意工坊内容共同解析生成，并已获 RA 制作者授权。项目与 Paradox Interactive 没有从属关系，原始游戏数据、图片、名称和商标仍属于原权利方。",
  };

  const enOverrides = {
    "ui.homeAria": "Realism AI History Line — Characters Home",
    "home.raDatabaseTitle": "Realism AI History Line — Characters",
    "home.raScopeBadge": "Characters Only · No Other RA Content",
    "home.raAuthBadge": "Authorized by RA Authors",
    "home.raScopeNoticeTitle": "Scope & Authorization Notice",
    "home.raScopeNoticeBody": "This subsite currently covers character data only (historical templates, event/journal characters, portraits, and traits) and does not include any other Realism AI History Line mod content such as events, laws, countries, or mechanics. Published with authorization from the RA authors.",
    "home.raSearchPlaceholder": "Instant search characters, countries, keys, or traits (Enter to filter)…",
    "search.placeholder": "Search historical characters or character traits...",
    "search.allRecords": "Search characters & traits",
    "library.realismAi": "Realism AI History Line",
    "board.vcChange.title": "RA Changes",
    "board.vcChange.added": "RA Added",
    "board.vcChange.adjusted": "RA Modified",
    "board.vcChange.iconAdded": "Realism AI History Line: Added",
    "board.vcChange.iconAdjusted": "Realism AI History Line: Modified",
    "vc.badge.added": "RA Added",
    "vc.badge.adjusted": "RA Modified",
    "vc.badge.addedTitle": "Added by Realism AI History Line",
    "vc.badge.adjustedTitle": "Modified by Realism AI History Line",
    "filter.vcAdded": "RA Added",
    "filter.vcAdjusted": "RA Modified",
    "settings.raDescription": "These options affect the RA character lists, portrait gallery, traits board, search, and statistics.",
    "settings.hidePlayerEasterEggs": "Hide player easter-egg characters and traits",
    "settings.hidePlayerEasterEggsDesc": "Enabled by default: hides community, sponsor, and challenge-winner easter-egg characters (24) and their exclusive traits (18). Disable to show the full dataset across lists, traits, and search.",
    "about.intro": "{site} is a dedicated historical characters and traits subsite for Victoria 3 Realism AI History Line (RA), built from vanilla {version} merged with RA v10.9. It covers character data only (no other RA mod content) and is authorized by the RA authors.",
    "about.usage": "This subsite displays authorized historical characters, event/journal characters, static portraits, and character traits only—with no standalone boards for countries, cultures, ideologies, laws, events, or economy. Country, culture, religion, interest-group, and ideology tags support hover inspection and clicking or right-clicking to filter matching characters.",
    "about.raPortraits": "Static Portraits",
    "about.raAddedCharacters": "RA Added Characters",
    "about.raAddedTraits": "RA Added Traits",
    "about.tagGuideIntro": "The RA Characters subsite uses the shared semantic tag palette and icons. Only character and character-trait entries link to detail pages; other entity tags support hover tooltips and right-click filtering without standalone board navigation.",
    "about.tagGroup.1.desc": "Sovereign countries with a 3-letter TAG prefix (e.g. GBR Great Britain; hover to inspect or right-click to filter characters—no standalone country board)",
    "about.tagGroup.5.desc": "Interest groups (hover to inspect or right-click to filter characters—no standalone interest-group board)",
    "about.tagGroup.9.desc": "Ideologies, historical characters, traits & roles (characters and traits open detail pages; ideologies support hover law-stance tooltips and right-click filtering)",
    "about.tagGroup.10.desc": "Cultures and religions (hover to inspect or right-click to filter characters—no standalone culture or religion boards)",
    "about.tagGroup.11.desc": "Referenced events, journal entries, decisions, modifiers & DLCs (shown as non-linking reference badges on character and trait details)",
    "about.tagRule.attributes": "Non-entity attributes such as spawn methods, character roles, and RA Added / Modified indicators use neutral or accent badges to highlight differences from vanilla 1.15.3.",
    "about.tagRule.navigationTitle": "Links vs. Hover & Filter Scope",
    "about.tagRule.navigation": "Only historical characters and character traits link to detail pages. Country, culture, religion, interest-group, and ideology pills support hover inspection and clicking or right-clicking to filter characters, while referenced events, journal entries, decisions, and companies render as static reference badges.",
    "about.sourceRa": "Character and trait data is parsed from the local Victoria 3 installation merged with the Realism AI History Line Workshop mod, published with authorization from the RA authors. This project is not affiliated with Paradox Interactive.",
  };

  const manifestObj = {
    id: "realism-ai",
    slug: "ra",
    slugAliases: [],
    basePath: "/ra/",
    isStandalone: true,
    siteVersion: raVersion,
    victoria3Version: RA_VICTORIA3_VERSION,
    title: {
      "zh-Hans": RA_SITE_TITLE_ZH,
      en: RA_SITE_TITLE_EN,
    },
    bodyClasses: ["characters-only"],
    theme: {
      cornerIcon: "assets/dlc/dlc_ra_plus.png",
      badgeIcon: "assets/dlc/dlc_ra_plus.png",
    },
    features: {
      resourceSubsiteDetail: false,
      singleRowTraitFamily: true,
    },
    data: {
      dataIndex: "data-index.js",
      mapData: "",
      provinceMap: "",
      dataRoot: ".",
      localeRoot: "locales",
      preloadAllChunks: true,
      webpAssetPaths,
      supportsVersionSwitch: false,
    },
    modules: {
      views: ["home", "character", "settings", "about"],
      routes: ["", "home", "character", "settings", "about", "search"],
      characterTabs: ["characters", "traits"],
      showNews: false,
      showMap: false,
      skipNonCharacterFilters: true,
    },
    entities: {
      linkable: ["character", "characterTrait"],
      fallbackMode: "filter-character",
      filterRoutes: ["country", "culture", "religion", "ideology", "interest-group"],
    },
    search: {
      kinds: ["character", "characterTrait"],
    },
    home: {
      mode: "characters",
    },
    about: {
      mode: "characters",
      siteName: RA_SITE_TITLE_EN,
      sourceKey: "about.sourceRa",
      tagGroupIds: [1, 5, 9, 10, 11],
      showSpecialRule: false,
      statusDemoMode: "ra",
      stats: [
        { type: "versionPair", labelKey: "about.currentVersion" },
        { type: "count", field: "characters", labelKey: "board.character.tab.characters", fallbackLabel: "历史人物" },
        { type: "raPortraits", labelKey: "about.raPortraits", fallbackLabel: "静态肖像" },
        { type: "count", field: "characterTraits", labelKey: "board.character.tab.traits", fallbackLabel: "人物特质" },
        { type: "raAddedCharacters", labelKey: "about.raAddedCharacters", fallbackLabel: "RA 新增人物" },
        { type: "raAddedTraits", labelKey: "about.raAddedTraits", fallbackLabel: "RA 新增特质" },
      ],
    },
    settings: {
      mode: "characters-easter-egg",
      hidePlayerEasterEggsDefault: true,
      easterEggCharacterFileRe: "(?:^|\\/)dsk_leaders_asia\\.txt$",
      easterEggTraitFileRe: "(?:^|\\/)(?:dsk_winner_traits|ra_sponsor_traits)\\.txt$",
    },
    localeOverrides: {
      "zh-Hans": zhOverrides,
      en: enOverrides,
    },
  };
  const content = "window.VICDATA_SITE_MANIFEST = Object.freeze(" + JSON.stringify(manifestObj, null, 2) + ");\n";
  fs.writeFileSync(path.join(targetSite, "site-manifest.js"), content, "utf8");
}

function writeRaCssAndHtml({ sourceSite, targetSite, siteToken, raVersion }) {
  const raThemeCss = `/* RA历史时间线（Realism AI History Line）人物资料站主题微调与 [data-site="ra"] 配色体系 */
[data-site="ra"] {
  --vic-title-bar: #342618;
  --vic-sub-header: #291e14;
  --vic-nav-bar: #23201d;
  --vic-bg-page: #161514;
  --vic-bg-card: #22201e;
  --vic-bg-pill: #1b1918;
  --vic-bg-hover: #2d2925;
  --vic-bg-disabled: #1f1d1b;
  --vic-border-accent: #9a7740;
  --vic-border-subtle: #3a3530;
  --vic-text-primary: #f1ebdd;
  --vic-text-muted: #a89f92;
  --vic-text-disabled: #736c62;
  --vic-num-base: #f7f1e3;
  --vic-num-accent: #ebb954;
  --vic-accent: #d6a23e;
  --vic-accent-text: #18130b;
  --vic-secondary: #d9743c;
  --vic-positive: #78b37c;
  --vic-negative: #d6746a;
}

body.characters-only #mapPanel,
body.characters-only #mobileCountryToolbar,
body.characters-only #mobileCountryFilterPanel,
body.characters-only #mobileCultureToolbar,
body.characters-only #mobileCultureFilterPanel,
body.characters-only #mobileLawFilterPanel,
body.characters-only aside.filters,
body.characters-only #journalFilters,
body.characters-only #decisionFilters,
body.characters-only #eventFilters,
body.characters-only #newsNavButton {
  display: none !important;
}

.ra-topbar-nav {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.ra-nav-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

[data-site="ra"] .ra-nav-tab {
  color: var(--vic-text-primary);
}

[data-site="ra"] .ra-nav-tab:hover {
  background: color-mix(in srgb, var(--vic-accent) 14%, var(--vic-nav-bar));
  border-color: color-mix(in srgb, var(--vic-border-accent) 60%, transparent);
  color: var(--vic-num-accent);
}

[data-site="ra"] .ra-nav-tab[aria-current="true"] {
  background: color-mix(in srgb, var(--vic-accent) 20%, var(--vic-nav-bar));
  border-color: var(--vic-border-accent);
  color: var(--vic-num-accent);
}

.ra-nav-tab img.lucide-icon {
  width: 15px;
  height: 15px;
}

.ra-version-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: var(--vic-num-accent, #ebb954);
  background: color-mix(in srgb, var(--vic-secondary, #d9743c) 16%, var(--vic-nav-bar, #23201d));
  border: 1px solid color-mix(in srgb, var(--vic-secondary, #d9743c) 52%, var(--vic-border-accent, #9a7740));
  white-space: nowrap;
}

.ra-version-badge img {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  object-fit: contain;
  display: block;
}

/* 合适场合引入焦橙色 #d9743c：RA 新增/修改胶囊、RA 变更筛选激活态、角标微晕 */
[data-site="ra"] .pill.tag-vc {
  --tag-rgb: 217, 116, 60;
  border-color: rgba(217, 116, 60, 0.56);
  background: rgba(217, 116, 60, 0.18);
  box-shadow: inset 3px 0 0 rgba(217, 116, 60, 0.85);
  color: #f4ba98;
}

[data-site="ra"] .filter-token[data-char-vc-change]:hover {
  border-color: rgba(217, 116, 60, 0.55);
  background: rgba(217, 116, 60, 0.12);
}

[data-site="ra"] .filter-token[data-char-vc-change][aria-pressed="true"] {
  border-color: rgba(217, 116, 60, 0.72);
  background: rgba(217, 116, 60, 0.22);
  color: #f6c09e;
}

[data-site="ra"] .character-corner-icon.is-vc {
  border-radius: 50%;
  box-shadow: 0 0 0 1px rgba(217, 116, 60, 0.55), 0 0 8px rgba(217, 116, 60, 0.28);
}

@media (max-width: 720px) {
  .ra-version-badge {
    display: none;
  }
}

/* 特质同族分组：尽量保持单行，必要时通过 grid-auto-flow: dense 由后续卡片向前补位 */
.character-trait-grid {
  width: 100%;
  grid-auto-flow: dense;
  container-type: inline-size;
  container-name: trait-grid;
}

.character-trait-family-group.is-span-4 {
  grid-column: span 4;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.character-trait-family-group.is-span-5 {
  grid-column: span 5;
  grid-template-columns: repeat(5, minmax(0, 1fr));
}

.character-trait-family-group.is-span-6 {
  grid-column: span 6;
  grid-template-columns: repeat(6, minmax(0, 1fr));
}

.character-trait-family-group.is-span-7 {
  grid-column: span 7;
  grid-template-columns: repeat(7, minmax(0, 1fr));
}

.character-trait-family-group.is-span-8 {
  grid-column: span 8;
  grid-template-columns: repeat(8, minmax(0, 1fr));
}

.character-trait-family-group.is-span-full {
  grid-column: 1 / -1;
  grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
}

@container trait-grid (max-width: 1081px) {
  .character-trait-family-group.is-span-8 {
    grid-column: 1 / -1;
    grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
  }
}

@container trait-grid (max-width: 945px) {
  .character-trait-family-group.is-span-7,
  .character-trait-family-group.is-span-8 {
    grid-column: 1 / -1;
    grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
  }
}

@container trait-grid (max-width: 809px) {
  .character-trait-family-group.is-span-6,
  .character-trait-family-group.is-span-7,
  .character-trait-family-group.is-span-8 {
    grid-column: 1 / -1;
    grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
  }
}

@container trait-grid (max-width: 672px) {
  .character-trait-family-group.is-span-5,
  .character-trait-family-group.is-span-6,
  .character-trait-family-group.is-span-7,
  .character-trait-family-group.is-span-8 {
    grid-column: 1 / -1;
    grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
  }
}

@container trait-grid (max-width: 536px) {
  .character-trait-family-group.is-span-4,
  .character-trait-family-group.is-span-5,
  .character-trait-family-group.is-span-6,
  .character-trait-family-group.is-span-7,
  .character-trait-family-group.is-span-8 {
    grid-column: 1 / -1;
    grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
  }
}

@container trait-grid (max-width: 399px) {
  .character-trait-family-group.is-span-3,
  .character-trait-family-group.is-span-4,
  .character-trait-family-group.is-span-5,
  .character-trait-family-group.is-span-6,
  .character-trait-family-group.is-span-7,
  .character-trait-family-group.is-span-8 {
    grid-column: 1 / -1;
    grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
  }
}

@container trait-grid (max-width: 263px) {
  .character-trait-family-group.is-span-2,
  .character-trait-family-group.is-span-3,
  .character-trait-family-group.is-span-4,
  .character-trait-family-group.is-span-5,
  .character-trait-family-group.is-span-6,
  .character-trait-family-group.is-span-7,
  .character-trait-family-group.is-span-8 {
    grid-column: 1 / -1;
    grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
  }
}

/* ---------- RA 专属首页（参照真实资源站居中单栏门户版式） ---------- */
html[data-site="ra"] body[data-view="home"].characters-only {
  overflow: auto;
}

html[data-site="ra"] body[data-view="home"].characters-only .layout {
  height: auto;
  min-height: calc(100vh - var(--chrome-height));
  overflow: visible;
  padding: 24px 16px 36px;
  background:
    radial-gradient(circle at 78% 6%, rgba(58, 42, 26, 0.54), transparent 40%),
    radial-gradient(circle at 12% 94%, rgba(217, 116, 60, 0.09), transparent 36%),
    var(--vic-bg-page);
}

html[data-site="ra"] body[data-view="home"].characters-only .detail {
  display: none !important;
}

html[data-site="ra"] body[data-view="home"].characters-only .home-left-column {
  position: static;
  inset: auto;
  width: 100%;
  max-width: 1020px;
  margin: 0 auto;
  display: grid;
  grid-template-rows: auto auto;
  align-content: start;
  gap: 16px;
  overflow: visible;
  padding: 0;
}

html[data-site="ra"] body[data-view="home"].characters-only .results,
html[data-site="ra"] body[data-view="home"].characters-only #homeWelcome {
  position: static;
  inset: auto;
  width: 100%;
  overflow: visible;
}

html[data-site="ra"] .ra-hero {
  gap: 12px;
  padding: 18px 20px;
}

html[data-site="ra"] .ra-hero-title-group {
  align-items: center;
  gap: 14px;
}

html[data-site="ra"] .ra-hero-icon {
  border-radius: 0;
  box-shadow: none;
  object-fit: contain;
  filter: drop-shadow(0 3px 10px rgba(0, 0, 0, 0.58));
}

html[data-site="ra"] .ra-hero-title-stack {
  display: grid;
  gap: 7px;
}

html[data-site="ra"] .ra-hero-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

html[data-site="ra"] .ra-hero-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.35;
  border: 1px solid var(--vic-border-subtle);
  background: var(--vic-bg-pill);
  color: var(--vic-text-primary);
}

html[data-site="ra"] .ra-hero-badge .lucide-icon {
  width: 13px;
  height: 13px;
  flex: none;
}

html[data-site="ra"] .ra-hero-badge.is-scope {
  border-color: color-mix(in srgb, var(--vic-secondary) 64%, var(--vic-border-subtle));
  background: color-mix(in srgb, var(--vic-secondary) 16%, var(--vic-bg-pill));
  color: #f8ccb0;
}

html[data-site="ra"] .ra-hero-badge.is-auth {
  border-color: color-mix(in srgb, var(--vic-accent) 60%, var(--vic-border-subtle));
  background: color-mix(in srgb, var(--vic-accent) 14%, var(--vic-bg-pill));
  color: var(--vic-num-accent);
}

html[data-site="ra"] .ra-scope-notice {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  padding: 11px 14px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--vic-secondary) 52%, var(--vic-border-subtle));
  border-left: 3px solid var(--vic-secondary);
  background:
    linear-gradient(100deg, color-mix(in srgb, var(--vic-secondary) 12%, transparent), transparent 60%),
    color-mix(in srgb, var(--vic-bg-pill) 84%, var(--vic-bg-card));
}

html[data-site="ra"] .ra-scope-notice-icon {
  width: 18px;
  height: 18px;
  margin-top: 2px;
  flex: none;
  filter: brightness(0) saturate(100%) invert(66%) sepia(43%) saturate(703%) hue-rotate(334deg) brightness(96%) contrast(94%);
}

html[data-site="ra"] .ra-scope-notice-copy {
  display: grid;
  gap: 3px;
}

html[data-site="ra"] .ra-scope-notice-copy strong {
  font-size: 13px;
  color: #f6c4a4;
  letter-spacing: 0.01em;
}

html[data-site="ra"] .ra-scope-notice-copy p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.58;
  color: var(--vic-text-primary);
}

html[data-site="ra"] .home-quote-ra {
  border-left: 2px solid color-mix(in srgb, var(--vic-secondary) 68%, var(--vic-accent));
}

html[data-site="ra"] .ra-home-body {
  display: grid;
  gap: 16px;
}

html[data-site="ra"] .ra-hero-search {
  position: relative;
  z-index: 12;
}

html[data-site="ra"] .ra-search-input-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

html[data-site="ra"] .ra-search-icon {
  position: absolute;
  left: 14px;
  width: 16px;
  height: 16px;
  pointer-events: none;
  opacity: 0.78;
}

html[data-site="ra"] .ra-inline-search {
  width: 100%;
  height: 44px;
  padding: 0 40px 0 40px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, var(--vic-border-accent) 44%, var(--vic-border-subtle));
  background: var(--vic-bg-card);
  color: var(--vic-text-primary);
  font: inherit;
  font-size: 14px;
  box-shadow: var(--shadow);
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}

html[data-site="ra"] .ra-inline-search::-webkit-search-cancel-button {
  -webkit-appearance: none;
  appearance: none;
}

html[data-site="ra"] .ra-inline-search:focus {
  outline: none;
  border-color: var(--vic-accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--vic-accent) 22%, transparent), var(--shadow);
}

html[data-site="ra"] .ra-search-clear {
  position: absolute;
  right: 8px;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--vic-text-muted);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}

html[data-site="ra"] .ra-search-clear:hover {
  background: var(--vic-bg-hover);
  color: var(--vic-text-primary);
}

html[data-site="ra"] .ra-search-dropdown {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  border-radius: 9px;
  border: 1px solid var(--vic-border-accent);
  background: color-mix(in srgb, var(--vic-bg-card) 96%, #000);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55);
  overflow: hidden;
  display: grid;
}

html[data-site="ra"] .ra-search-dropdown[hidden] {
  display: none;
}

html[data-site="ra"] .ra-search-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 14px;
  border: 0;
  border-bottom: 1px solid color-mix(in srgb, var(--vic-border-subtle) 65%, transparent);
  background: transparent;
  color: var(--vic-text-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

html[data-site="ra"] .ra-search-item:last-child {
  border-bottom: 0;
}

html[data-site="ra"] .ra-search-item:hover,
html[data-site="ra"] .ra-search-item:focus-visible {
  outline: none;
  background: var(--vic-bg-hover);
}

html[data-site="ra"] .ra-search-item-kind {
  flex: none;
  padding: 2px 7px;
  border-radius: 5px;
  border: 1px solid var(--vic-border-subtle);
  background: var(--vic-bg-pill);
  font-size: 11px;
  font-weight: 700;
  color: var(--vic-text-muted);
}

html[data-site="ra"] .ra-search-item-kind.is-trait {
  border-color: color-mix(in srgb, var(--vic-accent) 45%, var(--vic-border-subtle));
  color: var(--vic-num-accent);
}

html[data-site="ra"] .ra-search-item-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
}

html[data-site="ra"] .ra-search-item-main strong {
  font-size: 13.5px;
  color: var(--vic-text-primary);
}

html[data-site="ra"] .ra-search-item-main small {
  font-size: 12px;
  color: var(--vic-text-muted);
}

html[data-site="ra"] .ra-search-tag {
  flex: none;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
}

html[data-site="ra"] .ra-search-tag.is-added {
  background: color-mix(in srgb, var(--vic-secondary) 22%, transparent);
  border: 1px solid color-mix(in srgb, var(--vic-secondary) 55%, transparent);
  color: #f8c6a6;
}

html[data-site="ra"] .ra-search-tag.is-adjusted {
  background: color-mix(in srgb, var(--vic-accent) 18%, transparent);
  border: 1px solid color-mix(in srgb, var(--vic-accent) 50%, transparent);
  color: var(--vic-num-accent);
}

html[data-site="ra"] .ra-search-item.is-filter-all {
  background: color-mix(in srgb, var(--vic-sub-header) 55%, var(--vic-bg-pill));
  color: var(--vic-num-accent);
  font-size: 13px;
  font-weight: 700;
}

html[data-site="ra"] .ra-search-item.is-filter-all .lucide-icon {
  width: 15px;
  height: 15px;
}

html[data-site="ra"] .ra-search-go-arrow {
  margin-left: auto;
}

html[data-site="ra"] .ra-search-empty {
  padding: 12px 14px;
  font-size: 13px;
  color: var(--vic-text-muted);
}

html[data-site="ra"] .ra-hero-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

html[data-site="ra"] .ra-action-card {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 92px;
  padding: 15px 16px;
  border-radius: 9px;
  border: 1px solid var(--vic-border-subtle);
  background: var(--vic-bg-card);
  color: var(--vic-text-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  box-shadow: var(--shadow);
  transition: border-color 0.14s ease, background-color 0.14s ease, transform 0.14s ease;
}

html[data-site="ra"] .ra-action-card:hover {
  border-color: var(--vic-border-accent);
  background: var(--vic-bg-hover);
  transform: translateY(-1px);
}

html[data-site="ra"] .ra-action-icon-wrap {
  width: 46px;
  height: 46px;
  flex: none;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--vic-sub-header) 62%, var(--vic-bg-pill));
  border: 1px solid var(--vic-border-subtle);
}

html[data-site="ra"] .ra-action-card:hover .ra-action-icon-wrap {
  border-color: var(--vic-border-accent);
  background: color-mix(in srgb, var(--vic-accent) 14%, var(--vic-bg-pill));
}

html[data-site="ra"] .ra-action-icon {
  width: 36px;
  height: 36px;
  border-radius: 0;
  object-fit: contain;
}

html[data-site="ra"] .ra-action-icon-wrap.is-lucide .ra-action-icon {
  width: 22px;
  height: 22px;
  border-radius: 0;
}

html[data-site="ra"] .ra-action-copy {
  flex: 1 1 auto;
  min-width: 0;
  display: grid;
  gap: 4px;
}

html[data-site="ra"] .ra-action-copy strong {
  font-size: 15px;
  color: var(--vic-text-primary);
}

html[data-site="ra"] .ra-action-copy small {
  font-size: 12.5px;
  line-height: 1.48;
  color: var(--vic-text-muted);
}

html[data-site="ra"] .ra-action-arrow {
  width: 17px;
  height: 17px;
  flex: none;
  opacity: 0.56;
  transition: transform 0.14s ease, opacity 0.14s ease;
}

html[data-site="ra"] .ra-action-card:hover .ra-action-arrow {
  opacity: 0.95;
  transform: translateX(3px);
}

html[data-site="ra"] .ra-action-card.is-ra-highlight {
  border-color: color-mix(in srgb, var(--vic-secondary) 46%, var(--vic-border-subtle));
}

html[data-site="ra"] .ra-action-card.is-ra-highlight:hover {
  border-color: var(--vic-secondary);
}

html[data-site="ra"] .ra-action-card.is-ra-highlight .ra-action-icon-wrap {
  border-color: color-mix(in srgb, var(--vic-secondary) 48%, var(--vic-border-subtle));
  background: color-mix(in srgb, var(--vic-secondary) 14%, var(--vic-bg-pill));
}

html[data-site="ra"] .ra-home-footer {
  display: grid;
  gap: 8px;
  justify-items: center;
  text-align: center;
  padding: 6px 8px 4px;
}

html[data-site="ra"] .ra-version-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 6px 8px;
  font-size: 12.5px;
  color: var(--vic-text-muted);
}

html[data-site="ra"] .ra-version-pill {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--vic-border-accent) 45%, var(--vic-border-subtle));
  background: var(--vic-bg-pill);
  color: var(--vic-num-accent);
  font-weight: 700;
}

html[data-site="ra"] .ra-footer-dot {
  opacity: 0.45;
}

html[data-site="ra"] .ra-version-footer a,
html[data-site="ra"] .ra-footer-link-btn {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--vic-accent);
  font: inherit;
  text-decoration: none;
  cursor: pointer;
}

html[data-site="ra"] .ra-version-footer a:hover,
html[data-site="ra"] .ra-footer-link-btn:hover {
  color: var(--vic-num-accent);
  text-decoration: underline;
}

html[data-site="ra"] .ra-home-footer .home-copyright {
  margin: 0;
  max-width: 780px;
}

@media (max-width: 640px) {
  html[data-site="ra"] .ra-hero {
    padding: 14px 14px;
  }

  html[data-site="ra"] .ra-hero-actions {
    grid-template-columns: minmax(0, 1fr);
  }
}

html[data-site="ra"] .ra-settings-panel {
  gap: 14px;
}

html[data-site="ra"] .ra-settings-panel .settings-panel-desc {
  font-size: 13px;
  line-height: 1.55;
  color: var(--vic-text-muted);
}

html[data-site="ra"] .ra-settings-toggle {
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid var(--vic-border-subtle);
  background: var(--vic-bg-pill);
  cursor: pointer;
}

html[data-site="ra"] .ra-settings-toggle:hover {
  border-color: var(--vic-border-accent);
  background: var(--vic-bg-hover);
}

html[data-site="ra"] .ra-settings-toggle input {
  margin-top: 3px;
  accent-color: var(--vic-accent);
  cursor: pointer;
}

html[data-site="ra"] .ra-settings-toggle-copy {
  display: grid;
  gap: 4px;
  font-weight: 400;
}

html[data-site="ra"] .ra-settings-toggle-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--vic-text-primary);
}

html[data-site="ra"] .ra-settings-toggle-desc {
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--vic-text-muted);
}
`;
  fs.writeFileSync(path.join(targetSite, "ra-theme.css"), raThemeCss, "utf8");

  let html = fs.readFileSync(path.join(sourceSite, "index.html"), "utf8").replace(/\r\n/g, "\n");
  html = html
    .replace("<html lang=\"zh-Hans\" data-site=\"vanilla\">", "<html lang=\"zh-Hans\" data-site=\"ra\">")
    .replace('b.href="/";', 'b.href="/ra/";')
    .replace('var rest=segs.slice(i);', 'if(segs[i]==="ra")i+=1;var rest=segs.slice(i);')
    .replace("<title>Vic3database</title>", `<title>${RA_SITE_TITLE_ZH}</title>`)
    .replace('property="og:title" content="Vic3database — Victoria 3 Database"', `property="og:title" content="${RA_SITE_TITLE_EN}"`)
    .replace('property="og:description" content="Vic3database 是 Victoria 3（维多利亚 3）原版游戏资料库，提供国家、文化、地域、公司、事件等资料、交互地图，以及公司产业求解器、公司建筑组合器、整合时间计算器和地域资源与人口统计工具。"', `property="og:description" content="${RA_DESC_EN}"`)
    .replaceAll(
      'content="Vic3database 是 Victoria 3（维多利亚 3）原版游戏资料库，提供国家、文化、地域、公司、事件等资料、交互地图，以及公司产业求解器、公司建筑组合器、整合时间计算器和地域资源与人口统计工具。"',
      `content="${RA_DESC_ZH}"`,
    )
    .replace('property="og:url" content="https://www.vic3database.org/"', `property="og:url" content="${RA_SITE_URL}"`)
    .replace(
      /<link rel="stylesheet" href="styles\/company-responsive\.css\?v=[^"]+"\s*\/?>/,
      (m) => `${m}\n    <link rel="stylesheet" href="ra-theme.css?v=${siteToken}-ra8">`,
    )
    .replaceAll(
      /(assets\/brand\/(?:favicon-(?:16|32)\.png|apple-touch-icon\.png|vicdata-icon-64\.png|vicdata-icon\.svg))\?v=[^"']+/g,
      `$1?v=${siteToken}-ra2`,
    )
    .replace(/href="site\.webmanifest\?v=[^"]+"/, `href="site.webmanifest?v=${siteToken}"`)
    .replaceAll(
      /(app\/(?:runtime|data|ui|boards|characters)\.js)\?v=[^"']+/g,
      `$1?v=${siteToken}-ra7`,
    )
    .replace('<body data-view="home">', '<body data-view="home" class="characters-only">')
    .replace('aria-label="Vic3database 首页" data-i18n-aria-label="ui.homeAria" title="Vic3database"', `aria-label="${RA_SITE_TITLE_ZH}首页" data-i18n-aria-label="ui.homeAria" title="${RA_SITE_TITLE_ZH}"`)
    .replace(/\s*<!-- MAIN_SITE_SISTER_START -->[\s\S]*?<!-- MAIN_SITE_SISTER_END -->/, "")
    .replace(/<section id="homeWelcome"[\s\S]*?<\/section>/, `<section id="homeWelcome" class="home-welcome ra-hero" aria-label="RA历史时间线 资料库说明" data-i18n-aria-label="home.databaseIntro">
        <div class="home-hero-head ra-hero-head">
          <div class="home-hero-title-group has-icon ra-hero-title-group">
            <img class="home-hero-icon ra-hero-icon" src="assets/dlc/dlc_ra_plus.png?v=${siteToken}-ra6" alt="" aria-hidden="true" width="60" height="60">
            <div class="ra-hero-title-stack">
              <h1 data-i18n="home.raDatabaseTitle">${RA_SITE_TITLE_ZH}</h1>
              <div id="raHeroBadges" class="ra-hero-badges">
                <span class="ra-hero-badge is-scope"><img class="lucide-icon" src="assets/lucide/icons/info.svg" alt="" aria-hidden="true"><span data-i18n="home.raScopeBadge">仅人物资料 · 无RA其他内容</span></span>
                <span class="ra-hero-badge is-auth"><img class="lucide-icon" src="assets/lucide/icons/badge-check.svg" alt="" aria-hidden="true"><span data-i18n="home.raAuthBadge">已获 RA 制作者授权</span></span>
              </div>
            </div>
          </div>
        </div>
        <div id="raScopeNotice" class="ra-scope-notice" role="note" aria-labelledby="raScopeNoticeTitle">
          <img class="lucide-icon ra-scope-notice-icon" src="assets/lucide/icons/shield-check.svg" alt="" aria-hidden="true">
          <div class="ra-scope-notice-copy">
            <strong id="raScopeNoticeTitle" data-i18n="home.raScopeNoticeTitle">收录范围与授权声明</strong>
            <p data-i18n="home.raScopeNoticeBody">本子站目前仅提供人物资料功能（历史人物、角色肖像与人物特质），不包含 RA历史时间线 模组的事件、日志、国家、法案或经济等其他内容；站点数据制作与发布已获 RA 制作者授权。</p>
          </div>
        </div>
        <blockquote id="homeHeroQuote" class="home-quote home-quote-ra" data-home-quote="ra">
          <p class="home-quote-text">战争带来的苦难结束后，欧洲各国在维也纳会议上达成一致，为多灾多难的欧洲大陆重新建立起暂时的和平。然而，尽管革命之火已被扑灭，<strong class="home-quote-em">人权</strong>、<strong class="home-quote-em">民族主义</strong>和<strong class="home-quote-em">自由主义</strong>的理念仍然生机勃勃。在这个科技空前发展的时代，人们将怀疑先祖们世世代代所坚信不疑的事物，崭新的信条随之涌现。</p>
          <p class="home-quote-text">在大洋彼岸的远方，富饶的亚洲和非洲，黑暗世界的中心，竭尽全力地使他们的歌声能在欧洲列强的音乐会上占有一席之地。<strong class="home-quote-finale">请选择你的乐器，开始演奏时代的旋律吧！</strong></p>
          <footer class="home-quote-cite">—— <a class="home-quote-author-link" href="https://steamcommunity.com/sharedfiles/filedetails/?id=2893069455" target="_blank" rel="noreferrer"><strong>RA历史时间线（Realism AI History Line）</strong></a></footer>
        </blockquote>
      </section>`)
    .replace(/<nav class="topbar-nav"[\s\S]*?<\/nav>/, `<nav class="topbar-nav ra-topbar-nav" aria-label="资料板块" data-i18n-aria-label="ui.boards">
          <button class="ra-nav-tab" type="button" data-nav-view="character"><img class="lucide-icon" src="assets/lucide/icons/users.svg" alt="" aria-hidden="true"><span data-i18n="board.character.tab.characters">历史人物</span></button>
          <button class="ra-nav-tab" type="button" data-nav-route="/character/traits" data-nav-parent-view="character"><img class="lucide-icon" src="assets/lucide/icons/sparkles.svg" alt="" aria-hidden="true"><span data-i18n="nav.characterTraits">人物特质</span></button>
        </nav>`)
    .replace(/\s*<label class="version-menu topbar-icon-select">[\s\S]*?<\/label>/, `
        <span class="ra-version-badge" title="${raVersion} · Victoria 3 ${RA_VICTORIA3_VERSION}"><img src="assets/dlc/dlc_ra_plus.png?v=${siteToken}-ra6" alt="" aria-hidden="true"><span>${raVersion} · ${RA_VICTORIA3_VERSION}</span></span>
        <label class="version-menu topbar-icon-select">
          <img class="lucide-icon" src="assets/lucide/icons/milestone.svg" alt="" aria-hidden="true">
          <select id="standaloneLibrarySelect" aria-label="资料库切换" data-i18n-aria-label="ui.librarySwitch">
            <option value="realism-ai" data-i18n="library.realismAi" selected>RA历史时间线 人物站</option>
            <option value="vic3" data-i18n="library.vic3">原版 1.15.3</option>
            <option value="victorian-century" data-i18n="library.victorianCentury">维多利亚世纪</option>
            <option value="real-world-resources" data-i18n="library.realWorldResources">真实资源储量&amp;耕地</option>
            <option value="tr-rr-compat" data-i18n="library.trRrCompat">Tech&amp;Res - 真实资源兼容包</option>
          </select>
        </label>`)
    .replace(/\s*<button id="newsNavButton"[\s\S]*?<\/button>/, "")
    .replace(/\s*<div class="global-search-options">[\s\S]*?<\/div>/, "")
    .replace(/\s*<label class="global-search-legacy-toggle">[\s\S]*?<\/label>/, "")
    .replace('<span data-i18n="search.allRecords">搜索全部资料</span>', '<span data-i18n="search.allRecords">搜索人物与特质</span>')
    .replace('placeholder="国家、地区、文化、日志、事件或决议" data-i18n-placeholder="search.placeholder"', 'placeholder="搜索历史人物、人物特质…" data-i18n-placeholder="search.placeholder"')
    .replace(/\s*<script src="site-manifest\.js[^\"]*"><\/script>/, "")
    .replace(/\s*<script src="announcement-data\.js[^\"]*"><\/script>/, "")
    .replace(/\s*<script src="versions\.js[^\"]*"><\/script>/, "")
    .replace(/\s*<script src="news-data\.js[^\"]*"><\/script>/, "")
    .replace(/\s*<script src="assets\/victorian-century-flags\.js[^\"]*"><\/script>/, "")
    .replace(/\s*<script src="app\/site-manifest\.js[^\"]*"><\/script>/, "")
    .replace(/\s*<script src="app\/router\.js[^\"]*"><\/script>/, "")
    .replace(
      /\s*<script src="app\/runtime\.js[^\"]*"><\/script>/,
      `\n    <script src="app/site-manifest.js?v=${siteToken}"></script>\n    <script src="app/router.js?v=${siteToken}"></script>\n    <script src="app/runtime.js?v=${siteToken}-ra7"></script>`,
    )
    .replace(
      /\s*<script src="assets\/flags\/country-flags\.js[^\"]*"><\/script>/,
      `\n    <script src="victorian-century-config.js?v=${siteToken}-ra7"></script>\n    <script src="site-manifest.js?v=${siteToken}"></script>\n    <script src="assets/flags/country-flags.js?v=${siteToken}"></script>`,
    );

  // 确保隐藏非角色面板并默认隐藏 characterFilters（首页时不占左栏）
  html = html
    .replace('<section id="mapPanel" class="map-panel"', '<section id="mapPanel" class="map-panel" hidden')
    .replace('<aside class="filters"', '<aside class="filters" hidden');

  if (!html.includes('id="raScopeNotice"') || !html.includes('id="standaloneLibrarySelect"')) {
    throw new Error("site/ra/index.html 模板替换不完整，请检查源 index.html 结构");
  }

  fs.writeFileSync(path.join(targetSite, "index.html"), html, "utf8");

  const manifestPath = path.join(sourceSite, "site.webmanifest");
  if (fs.existsSync(manifestPath)) {
    const manifest = readJson(manifestPath);
    manifest.name = RA_SITE_TITLE_ZH;
    manifest.short_name = "RA History Line";
    manifest.theme_color = "#342618";
    manifest.background_color = "#161514";
    for (const icon of manifest.icons || []) {
      icon.src = `${icon.src.split("?")[0]}?v=${siteToken}`;
    }
    fs.writeFileSync(path.join(targetSite, "site.webmanifest"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  }
}

/* ───────────────────────── Clausewitz 与本地化辅助函数 ───────────────────────── */

function parseDefinitionEntries(dir) {
  const result = [];
  if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return result;
  for (const file of listFilesRecursive(dir, [".txt"])) {
    const sourceFile = path.basename(file);
    const source = stripBomAndComments(fs.readFileSync(file, "utf8"));
    let i = 0;
    const n = source.length;
    while (i < n) {
      while (i < n && /\s/.test(source[i])) i += 1;
      if (i >= n) break;
      const eq = source.indexOf("=", i);
      if (eq === -1) break;
      const rawLeft = source.slice(i, eq).trim();
      let j = eq + 1;
      while (j < n && /\s/.test(source[j])) j += 1;
      if (j >= n || source[j] !== "{") {
        // 顶层标量（例如 @var = 1），跳到行尾
        const nl = source.indexOf("\n", j);
        i = nl === -1 ? n : nl + 1;
        continue;
      }
      const endBrace = findMatchingBrace(source, j);
      const body = source.slice(j + 1, endBrace);
      const { directive, key } = parseDefinitionDirective(rawLeft);
      if (key && !key.startsWith("@")) {
        result.push({ directive, key, body, sourceFile });
      }
      i = endBrace + 1;
    }
  }
  return result;
}

function shouldApplyDirective(directive, existsInBase) {
  if (directive === "TRY_REPLACE" || directive === "TRY_INJECT") return existsInBase;
  if (directive === "CREATE") return !existsInBase;
  return true;
}

function parseIdeologyLawStances(body) {
  const stances = [];
  let i = 0;
  const n = body.length;
  while (i < n) {
    while (i < n && /\s/.test(body[i])) i += 1;
    if (i >= n) break;
    const eq = body.indexOf("=", i);
    if (eq === -1) break;
    const key = body.slice(i, eq).trim();
    let j = eq + 1;
    while (j < n && /\s/.test(body[j])) j += 1;
    if (j >= n || body[j] !== "{") {
      if (j < n && body[j] === '"') {
        j += 1;
        while (j < n && body[j] !== '"') {
          if (body[j] === "\\") j += 1;
          j += 1;
        }
        i = j + 1;
      } else {
        while (j < n && !/\s/.test(body[j]) && body[j] !== "}") j += 1;
        i = j;
      }
      continue;
    }
    const endBrace = findMatchingBrace(body, j);
    if (key.startsWith("lawgroup_")) {
      const subBody = body.slice(j + 1, endBrace);
      for (const m of subBody.matchAll(/\b(law_[A-Za-z0-9_]+)\s*=\s*([A-Za-z_]+)/g)) {
        if (VALID_LAW_STANCES.has(m[2])) {
          stances.push({
            law_group_key: key,
            law_key: m[1],
            stance: m[2],
          });
        }
      }
    }
    i = endBrace + 1;
  }
  return stances;
}

function findMatchingBrace(text, openIndex) {
  let depth = 0;
  let inQuote = false;
  let escaped = false;
  for (let idx = openIndex; idx < text.length; idx += 1) {
    const ch = text[idx];
    if (escaped) {
      escaped = false;
    } else if (ch === "\\" && inQuote) {
      escaped = true;
    } else if (ch === '"') {
      inQuote = !inQuote;
    } else if (!inQuote) {
      if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth -= 1;
        if (depth === 0) return idx;
      }
    }
  }
  return text.length - 1;
}

function stripBomAndComments(raw) {
  const text = String(raw || "").replace(/^\uFEFF/, "");
  const out = [];
  let inQuote = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (escaped) {
      out.push(ch);
      escaped = false;
      continue;
    }
    if (ch === "\\" && inQuote) {
      out.push(ch);
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inQuote = !inQuote;
      out.push(ch);
      continue;
    }
    if (!inQuote && ch === "#") {
      while (i < text.length && text[i] !== "\n") i += 1;
      out.push("\n");
      continue;
    }
    out.push(ch);
  }
  return out.join("");
}

function extractCountryRefsOutsideNot(body, countryMap) {
  const tags = [];
  const seen = new Set();
  const stripped = String(body || "")
    .replace(/\b(?:NOT|NOR)\s*=\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, " ");
  for (const m of stripped.matchAll(/\bc:([A-Za-z0-9]{3})\b/g)) {
    const tag = m[1].toUpperCase();
    if (countryMap.has(tag) && !seen.has(tag)) {
      seen.add(tag);
      tags.push(tag);
    }
  }
  return tags;
}

function extractScalar(body, key) {
  const re = new RegExp(`(?:^|[\\s{])${key}\\s*=\\s*(?:"([^"]*)"|([^\\s{}"]+))`, "m");
  const m = body.match(re);
  return m ? (m[1] ?? m[2] ?? "").trim() : "";
}

function extractSimpleList(body, key) {
  const re = new RegExp(`(?:^|[\\s{])${key}\\s*=\\s*\\{([^}]*)\\}`, "m");
  const m = body.match(re);
  if (!m) return [];
  return m[1]
    .split(/\s+/)
    .map((s) => s.replace(/^"|"$/g, "").trim())
    .filter((s) => s && !s.includes("="));
}

function loadMergedLocalization(roots, subdir) {
  const map = new Map();
  for (const layer of roots) {
    const base = path.join(layer, "localization", subdir);
    if (!fs.statSync(base, { throwIfNoEntry: false })?.isDirectory()) continue;
    const allFiles = listFilesRecursive(base, [".yml"]);
    const normal = allFiles.filter((f) => !f.includes(`${path.sep}replace${path.sep}`));
    const replace = allFiles.filter((f) => f.includes(`${path.sep}replace${path.sep}`));
    for (const file of [...normal, ...replace]) {
      const content = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
      for (const line of content.split(/\r?\n/)) {
        const m = line.match(/^\s*([^#\s:]+):(?:\d+)?\s*"((?:\\.|[^"\\])*)"/);
        if (m) map.set(m[1], m[2].replace(/\\"/g, '"'));
      }
    }
  }
  return map;
}

function readBaselineLocaleMessages(localesDir, locale) {
  const merged = {};
  if (!fs.statSync(localesDir, { throwIfNoEntry: false })?.isDirectory()) return merged;
  const suffix = `.${locale}.json`;
  for (const entry of fs.readdirSync(localesDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(suffix)) continue;
    const data = readJson(path.join(localesDir, entry.name));
    Object.assign(merged, data);
  }
  return merged;
}

function cleanLocDisplay(text, locMap, depth = 0) {
  let out = String(text ?? "");
  if (depth < 4) {
    out = out.replace(/\$([A-Za-z0-9_.\-']+)(?:\|[^$]*)?\$/g, (_, k) => (locMap.has(k) ? cleanLocDisplay(locMap.get(k), locMap, depth + 1) : ""));
    out = out.replace(/\[(concept_[A-Za-z0-9_]+)\]/g, (_, k) => (locMap.has(k) ? cleanLocDisplay(locMap.get(k), locMap, depth + 1) : ""));
    out = out.replace(/\[Concept\('[^']+',\s*'([^']+)'\)\]/g, (_, label) => label);
  }
  return out
    .replace(/@[a-zA-Z0-9_-]+!/g, "")
    .replace(/#!/g, "")
    .replace(/#[A-Za-z0-9_;]+(?:\s|$)/g, " ")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function replaceExact(source, target, replacement, label) {
  const normSource = source.replace(/\r\n/g, "\n");
  const normTarget = target.replace(/\r\n/g, "\n");
  if (!normSource.includes(normTarget)) {
    throw new Error(`无法定位补丁锚点 (${label})`);
  }
  return normSource.replace(normTarget, replacement);
}

function listFilesRecursive(dir, exts) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFilesRecursive(full, exts));
    } else if (entry.isFile() && exts.some((ext) => entry.name.toLowerCase().endsWith(ext))) {
      out.push(full);
    }
  }
  return out.sort();
}

function copyDirectory(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDirectory(s, d);
    else fs.copyFileSync(s, d);
  }
}

function firstExistingDir(baseDir, names) {
  for (const name of names) {
    const p = path.join(baseDir, name);
    if (fs.statSync(p, { throwIfNoEntry: false })?.isDirectory()) return p;
  }
  return "";
}

function readSiteToken(siteDir) {
  const html = fs.readFileSync(path.join(siteDir, "index.html"), "utf8");
  const token = /href="styles\.css\?v=([^"]+)"/.exec(html)?.[1];
  if (!token) throw new Error("无法读取 site/index.html 的 styles.css 版本号");
  return token;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
}

function readOptionalJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return readJson(file);
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function sha256Text(value) {
  return crypto.createHash("sha256").update(String(value).replace(/\r\n/g, "\n"), "utf8").digest("hex");
}

function assertDir(dir, label) {
  if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`找不到${label}：${dir}`);
  }
}

function relPath(abs) {
  return path.relative(root, abs).replaceAll("\\", "/");
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const k = a.slice(2);
    const next = argv[i + 1];
    out[k] = next && !next.startsWith("--") ? (i += 1, next) : true;
  }
  return out;
}
