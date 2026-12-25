import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { LOCALE_LIST } from "./lib/locales-config.mjs";

const ROOT_DIR = process.cwd();
const SITE_DIR = path.join(ROOT_DIR, "site");
const SEO_META_DIR = path.join(SITE_DIR, "seo-meta");
const SITEMAPS_DIR = path.join(SITE_DIR, "sitemaps");
const CANONICAL_ORIGIN = "https://www.vic3database.org";
const MAX_SITEMAP_URLS = 3750; // 每 routeKey 生成 12 语 <url>，上限 45,000 URL/file（< 50,000 规范上限）

const SITE_TARGETS = [
  {
    id: "vic3",
    metaFile: "meta-vic3.json",
    sitemapBase: "sitemap-vic3",
    siteDir: SITE_DIR,
    manifestPath: path.join(SITE_DIR, "site-manifest.js"),
    versionsPath: path.join(SITE_DIR, "versions.js"),
    localesDir: path.join(SITE_DIR, "locales"),
  },
  {
    id: "vc",
    metaFile: "meta-vc.json",
    sitemapBase: "sitemap-vc",
    siteDir: path.join(SITE_DIR, "vc"),
    manifestPath: path.join(SITE_DIR, "vc", "site-manifest.js"),
    localesDir: path.join(SITE_DIR, "vc", "locales"),
  },
  {
    id: "ra",
    metaFile: "meta-ra.json",
    sitemapBase: "sitemap-ra",
    siteDir: path.join(SITE_DIR, "ra"),
    manifestPath: path.join(SITE_DIR, "ra", "site-manifest.js"),
    localesDir: path.join(SITE_DIR, "ra", "locales"),
  },
  {
    id: "erwr",
    metaFile: "meta-erwr.json",
    sitemapBase: "sitemap-erwr",
    siteDir: path.join(SITE_DIR, "explorable-real-world-resources"),
    manifestPath: path.join(SITE_DIR, "explorable-real-world-resources", "site-manifest.js"),
    localesDir: path.join(SITE_DIR, "explorable-real-world-resources", "locales"),
  },
  {
    id: "trrr",
    metaFile: "meta-trrr.json",
    sitemapBase: "sitemap-trrr",
    siteDir: path.join(SITE_DIR, "tr-rr-compat"),
    manifestPath: path.join(SITE_DIR, "tr-rr-compat", "site-manifest.js"),
    localesDir: path.join(SITE_DIR, "tr-rr-compat", "locales"),
  },
];

function evaluateScriptGlobals(filePath) {
  const code = fs.readFileSync(filePath, "utf8");
  const sandbox = {
    window: {},
    document: undefined,
    location: { protocol: "https:", pathname: "/", search: "", hash: "", href: "https://vic3database.org/" },
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox, { filename: filePath });
  return sandbox;
}

function loadManifest(manifestPath) {
  const g = evaluateScriptGlobals(manifestPath);
  return g.VICDATA_SITE_MANIFEST || {};
}

function loadUiMessages(localesDir, manifest) {
  const baseLocalesDir = path.join(SITE_DIR, "locales");
  const baseZhG = evaluateScriptGlobals(path.join(baseLocalesDir, "ui.zh-Hans.js"));
  const baseEnG = evaluateScriptGlobals(path.join(baseLocalesDir, "ui.en.js"));
  const subZhPath = path.join(localesDir, "ui.zh-Hans.js");
  const subEnPath = path.join(localesDir, "ui.en.js");
  const zhG = localesDir !== baseLocalesDir && fs.existsSync(subZhPath) ? evaluateScriptGlobals(subZhPath) : null;
  const enG = localesDir !== baseLocalesDir && fs.existsSync(subEnPath) ? evaluateScriptGlobals(subEnPath) : null;
  const zh = {
    ...(baseZhG.VICDATA_UI_LOCALES?.["zh-Hans"]?.messages || {}),
    ...(zhG?.VICDATA_UI_LOCALES?.["zh-Hans"]?.messages || {}),
    ...(manifest.localeOverrides?.["zh-Hans"] || {}),
  };
  const en = {
    ...(baseEnG.VICDATA_UI_LOCALES?.en?.messages || {}),
    ...(enG?.VICDATA_UI_LOCALES?.en?.messages || {}),
    ...(manifest.localeOverrides?.en || {}),
  };
  return { zh, en };
}

function loadDatasetForSite(target, manifest) {
  let version = manifest.victoria3Version || "1.15.3";
  let dataDir = target.siteDir;
  if (target.versionsPath && fs.existsSync(target.versionsPath)) {
    const vG = evaluateScriptGlobals(target.versionsPath);
    const vCfg = vG.VIC3_VERSION_CONFIG || {};
    version = vCfg.defaultVersion || version;
    dataDir = path.join(target.siteDir, "versions", version);
  }

  const indexPath = path.join(dataDir, "data-index.js");
  const indexG = evaluateScriptGlobals(indexPath);
  const dataIndex = indexG.VIC3_DATA_INDEX || {};

  const chunkData = {};
  for (const chunkInfo of Object.values(dataIndex.chunks || {})) {
    for (const relFile of chunkInfo.files || []) {
      const fullPath = path.join(dataDir, relFile);
      if (!fs.existsSync(fullPath)) continue;
      const g = evaluateScriptGlobals(fullPath);
      const chunk = g.VIC3_DATA_CHUNK || {};
      for (const [k, v] of Object.entries(chunk)) {
        if (Array.isArray(v)) {
          chunkData[k] = chunkData[k] ? chunkData[k].concat(v) : v.slice();
        } else if (v && typeof v === "object") {
          chunkData[k] = { ...(chunkData[k] || {}), ...v };
        } else if (v !== undefined) {
          chunkData[k] = v;
        }
      }
    }
  }

  const loadLocaleMap = (lang) => {
    const out = {};
    const byChunk = dataIndex.locales?.chunks?.[lang] || {};
    for (const entry of Object.values(byChunk)) {
      for (const f of entry.files || []) {
        const relPath = typeof f === "string" ? f : f.path;
        if (!relPath) continue;
        const fullPath = path.join(dataDir, relPath);
        if (!fs.existsSync(fullPath)) continue;
        const g = evaluateScriptGlobals(fullPath);
        const chunks = g.VIC3_LOCALE_CHUNKS || {};
        for (const payload of Object.values(chunks)) {
          Object.assign(out, payload?.messages || {});
        }
      }
    }
    return out;
  };

  let countryFlags = {};
  const flagsFile = path.join(dataDir, "country-flags.js");
  if (fs.existsSync(flagsFile)) {
    const fg = evaluateScriptGlobals(flagsFile);
    countryFlags = fg.VIC3_VERSION_COUNTRY_FLAGS || {};
  }

  return {
    version,
    dataDir,
    dataIndex,
    data: chunkData,
    locales: {
      zh: loadLocaleMap("zh-Hans"),
      en: loadLocaleMap("en"),
    },
    countryFlags,
  };
}

function cleanPdxText(raw, maxLen = 140) {
  if (!raw) return "";
  let s = String(raw);
  s = s.replace(/\\n|\r?\n/g, " ");
  s = s.replace(/#[a-zA-Z0-9_;]+/g, "");
  s = s.replace(/#!/g, "");
  s = s.replace(/\$[A-Za-z0-9_.:|-]+\$/g, "");
  s = s.replace(/\[[^\]]+\]/g, "");
  s = s.replace(/\s+/g, " ").trim();
  if (!s) return "";
  if (s.length > maxLen) {
    return `${s.slice(0, maxLen - 1).trimEnd()}…`;
  }
  return s;
}

function resolveLocValue(entity, field, locMap, fallback = "") {
  const key = entity?.loc?.[field];
  if (key && locMap[key]) return locMap[key];
  if (entity?.loc?.[`${field}Fallback`] && locMap[entity.loc[`${field}Fallback`]]) {
    return locMap[entity.loc[`${field}Fallback`]];
  }
  return fallback;
}

function resolveAssetIfExists(siteDir, candidates) {
  for (const rel of candidates) {
    if (!rel) continue;
    const normalized = String(rel).replace(/^\/+/, "");
    const abs = path.join(siteDir, normalized);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      return normalized.replace(/\\/g, "/");
    }
  }
  return "";
}

function resolveGfxIcon(siteDir, dirName, sourceIcon, explicitKeyName = "") {
  const candidates = [];
  if (sourceIcon && typeof sourceIcon === "object") {
    if (sourceIcon.site_path) candidates.push(sourceIcon.site_path);
    sourceIcon = sourceIcon.source || sourceIcon.path || sourceIcon.achieved || "";
  }
  if (typeof sourceIcon === "string" && sourceIcon) {
    if (sourceIcon.startsWith("assets/")) {
      candidates.push(sourceIcon);
    }
    const base = path.posix.basename(sourceIcon.replace(/\\/g, "/")).replace(/\.(dds|png|webp|tga|jpg)$/i, "");
    if (base) {
      candidates.push(`assets/${dirName}/${base}.webp`);
      candidates.push(`assets/${dirName}/${base}.png`);
    }
  }
  if (explicitKeyName) {
    candidates.push(`assets/${dirName}/${explicitKeyName}.webp`);
    candidates.push(`assets/${dirName}/${explicitKeyName}.png`);
  }
  return resolveAssetIfExists(siteDir, candidates);
}

function isViewAllowed(manifest, view) {
  const views = manifest.modules?.views;
  if (views === "*") return true;
  return Array.isArray(views) && views.includes(view);
}

function isRouteAllowed(manifest, routeHead) {
  const routes = manifest.modules?.routes;
  if (routes === "*") return true;
  return Array.isArray(routes) && routes.includes(routeHead);
}

function isEntityLinkable(manifest, kind) {
  const list = manifest.entities?.linkable;
  if (list === "*") return true;
  return Array.isArray(list) && list.includes(kind);
}

function formatTitle(entityTitle, typeLabel, siteName, fallbackTitle = "") {
  const name = cleanPdxText(entityTitle, 80);
  if (name && typeLabel) return `${name} · ${typeLabel} — ${siteName}`;
  if (name) return `${name} — ${siteName}`;
  return `${fallbackTitle || siteName}`;
}

function buildStaticBoardRoutes(routes, target, manifest, ui, siteZh, siteEn) {
  const addBoard = (routePath, zhName, enName, zhDesc, enDesc, img = "") => {
    const entry = {
      t: [`${zhName} — ${siteZh}`, `${enName} — ${siteEn}`],
      d: [cleanPdxText(zhDesc, 140), cleanPdxText(enDesc, 200)],
    };
    if (img) entry.i = img;
    routes[routePath] = entry;
  };

  routes[""] = {
    t: [siteZh, siteEn],
    d: [
      cleanPdxText(
        manifest.id === "realism-ai"
          ? ui.zh["home.raScopeNoticeBody"] || "《RA历史时间线》独立人物资料子站，收录历史人物、静态肖像与人物特质。"
          : manifest.id === "tr-rr-compat"
            ? "《Tech&Res × 真实资源兼容包》资料站：在真实资源基础上定量重制铝土矿、铀矿、稀土、天然气、普通/高级矿石与 676 州水厂上限。"
            : manifest.id === "real-world-resources"
              ? "《真实资源储量 & 耕地》资料站：展示全球 782 个地区的耕地、矿产、油田、渔业等可勘探真实资源分布。"
              : manifest.id === "victorian-century"
                ? "《维多利亚世纪（Victorian Century）》模组完整资料库：国家、文化、地区、公司、法律、科技、事件与日志全览。"
                : "《维多利亚 3（Victoria 3）》全量游戏资料库：国家、地区地图、文化、宗教、意识形态、法律、科技、公司、建筑、商品、军事与人物全收录。",
        140
      ),
      cleanPdxText(
        manifest.id === "realism-ai"
          ? ui.en["home.raScopeNoticeBody"] || "Dedicated characters and traits database for Victoria 3 Realism AI History Line."
          : manifest.id === "tr-rr-compat"
            ? "Tech & Res x Explorable Real-World Resources Compat database: quantitative recalculation of Bauxite, Uranium, Rare Earths, Natural Gas, Common/Advanced Ores, and 676-state Water Plants."
            : manifest.id === "real-world-resources"
              ? "Explorable Real-World Resources database for Victoria 3: global arable land, minerals, oil, and resource distribution across 782 state regions."
              : manifest.id === "victorian-century"
                ? "Complete Victorian Century mod database for Victoria 3: countries, cultures, regions, companies, laws, technologies, events, and journals."
                : "Comprehensive Victoria 3 game database covering countries, state regions, cultures, religions, ideologies, laws, technologies, companies, buildings, goods, military, and characters.",
        200
      ),
    ],
  };

  const boardDefs = [
    ["country", "country", ui.zh["nav.country"] || "国家", ui.en["nav.country"] || "Countries", "浏览全部可游玩、可释放与可成立国家的开局数据、地图与风味内容。", "Browse all starting, releasable, and formable countries, map bounds, and flavor content."],
    ["culture", "culture", ui.zh["nav.culture"] || "文化", ui.en["nav.culture"] || "Cultures", "查阅全球文化传承、语言组、民族特质、文化禁忌与本土地区。", "Explore global cultures, heritages, languages, obsessions, and homelands."],
    ["culture/incorporation", "culture", ui.zh["nav.cultureIncorporationEntry"] || "整合时间计算器", ui.en["nav.cultureIncorporationEntry"] || "Incorporation Calculator", "根据主流文化传承与语言关系测算殖民地与未整合州整合年限。", "Calculate state incorporation times from shared heritage and language traits."],
    ["region", "region", ui.zh["nav.region"] || "地域与资源", ui.en["nav.region"] || "Regions & Resources", "交互式世界资源与耕地分布地图，检索 782 个地区的矿藏与地区特质。", "Interactive global state region map for arable land, natural resources, and state traits."],
    ["region/statistics", "region", ui.zh["nav.stateStatisticsCalculator"] || "地域资源与人口统计", ui.en["nav.stateStatisticsCalculator"] || "State Resource & Pop Stats", "按国家或地区汇总全境耕地、矿藏储量与人口结构。", "Aggregate arable land, resource caps, and starting population across selected states."],
    ["company", "company", ui.zh["nav.company"] || "公司", ui.en["nav.company"] || "Companies", "查询历史公司与一般公司、关联建筑、声望商品与成立条件。", "Explore historical and generic companies, industries, prestige goods, and charters."],
    ["company/solver", "company", ui.zh["board.company.solverEntry"] || "组合方案求解器", ui.en["board.company.solverEntry"] || "Company Combo Solver", "根据目标产业建筑组合自动求解最优公司搭配方案。", "Solve optimal company combinations to cover selected target buildings."],
    ["company/composer", "company", ui.zh["board.company.composer.entry"] || "公司组合配比器", ui.en["board.company.composer.entry"] || "Company Composer", "自由搭配多家公司与扩展行业，实时检视覆盖建筑与声望商品。", "Compose custom company lineups with expansion charters and prestige goods."],
    ["ideology", "ideology", ui.zh["nav.ideology"] || "意识形态", ui.en["nav.ideology"] || "Ideologies", "查看角色与利益集团意识形态对各类法案的立场矩阵。", "Inspect character and interest group ideology stances across all law groups."],
    ["interest-group", "interest-group", ui.zh["nav.interestGroup"] || "利益集团", ui.en["nav.interestGroup"] || "Interest Groups", "查看八大利益集团的默认意识形态、集团特质与各国风味变体。", "Browse interest groups, default ideologies, traits, and country-specific flavor variants."],
    ["party", "party", ui.zh["nav.party"] || "政党", ui.en["nav.party"] || "Political Parties", "浏览游戏内各类政党的加入权重与各国历史政党名称。", "Explore political parties, joining weights, and country-specific historical names."],
    ["law", "law", ui.zh["nav.law"] || "法律", ui.en["nav.law"] || "Laws", "查阅全部国家法案的机构效果、生效修正与颁布前置条件。", "Browse all country laws, institutions, enactment effects, and prerequisites."],
    ["law/amendments", "law", ui.zh["board.law.tab.amendments"] || "法律修正案", ui.en["board.law.tab.amendments"] || "Law Amendments", "查看可用法律修正案及其对国家与利益集团的影响。", "Inspect law amendments, eligible parent laws, and sponsor modifiers."],
    ["technology", "technology", ui.zh["nav.technology"] || "科技", ui.en["nav.technology"] || "Technology", "浏览生产、军事、社会三大科技树、时代花费与解锁项目。", "Explore production, military, and society tech trees, eras, and unlocks."],
    ["achievement", "achievement", ui.zh["nav.achievement"] || "成就", ui.en["nav.achievement"] || "Achievements", "查询《维多利亚 3》全部成就图标、解锁条件与关联国家。", "Browse all Victoria 3 achievements, conditions, and associated countries."],
    ["military", "military", ui.zh["nav.military"] || "军事与外交", ui.en["nav.military"] || "Military & Diplomacy", "查看陆军兵种、海军舰艇与舰船改装、动员选项与外交条款。", "Browse army units, naval ships and modifications, mobilization options, and treaties."],
    ["military/army", "military", ui.zh["nav.militaryArmy"] || "陆军", ui.en["nav.militaryArmy"] || "Army", "对比各类步兵、炮兵、骑兵属性面板与动员补充选项。", "Inspect army combat unit stats and mobilization options."],
    ["military/army/units", "military", ui.zh["board.military.tab.armyUnits"] || "陆军兵种", ui.en["board.military.tab.armyUnits"] || "Army Units", "对比各类步兵、炮兵、骑兵的攻防属性、建造消耗与解锁科技。", "Compare infantry, artillery, and cavalry stats, costs, and unlock technologies."],
    ["military/army/mobilization", "military", ui.zh["board.military.tab.mobilization"] || "动员选项", ui.en["board.military.tab.mobilization"] || "Mobilization Options", "查看各类陆军动员补给、医疗、侦察与运输选项的修正与耗材。", "Inspect army mobilization supply, medical, recon, and transport options."],
    ["military/navy", "military", ui.zh["nav.militaryNavy"] || "海军", ui.en["nav.militaryNavy"] || "Navy", "对比风帆与铁甲舰艇火力、护甲与改装槽位搭配。", "Inspect naval ship classes and fleet modification components."],
    ["military/navy/ships", "military", ui.zh["board.military.tab.navyShips"] || "海军舰艇", ui.en["board.military.tab.navyShips"] || "Naval Ships", "对比风帆与铁甲战舰的火力、护甲、速度与改装槽位。", "Compare sailing and ironclad naval ship stats and modification slots."],
    ["military/navy/modifications", "military", ui.zh["board.military.tab.navyModifications"] || "舰船改装", ui.en["board.military.tab.navyModifications"] || "Ship Modifications", "浏览海军核心与功能改装组件的属性修正与材料消耗。", "Browse naval core and utility ship modification components and costs."],
    ["military/general", "military", ui.zh["nav.militaryGeneral"] || "综合外交与条约", ui.en["nav.militaryGeneral"] || "Diplomacy & Treaties", "查看外交行动与条约条款内容及解锁科技。", "Explore diplomatic actions and treaty articles."],
    ["building", "building", ui.zh["nav.building"] || "建筑", ui.en["nav.building"] || "Buildings", "浏览全量建筑类别、建造成本、生产方式组与雇佣结构。", "Browse all buildings, construction costs, production methods, and ownership."],
    ["building/output", "building", ui.zh["nav.outputCalculator"] || "产值计算器", ui.en["nav.outputCalculator"] || "Output Calculator", "按单建筑精算物价波动、规模经济与吞吐/产出修正，支持多方案对比与 5×5 价格矩阵。", "Calculate per-building productivity, Economy of Scale, throughput/output bonuses, scenario diffs, and 5×5 price matrices."],
    ["building/planner", "building", ui.zh["nav.industryPlanner"] || "产业链规划器", ui.en["nav.industryPlanner"] || "Industry Chain Planner", "计划经济模拟器：自由编排建筑等级与生产方式，通过列昂惕夫投入产出闭环配平上游并测算年化 GDP。", "Planned economy simulator: compose buildings and PMs, balance upstream chains via Leontief I/O, and project annual GDP."],
    ["goods", "goods", ui.zh["nav.goods"] || "商品与声望商品", ui.en["nav.goods"] || "Goods & Prestige", "查看全部基础商品基准价格、消耗建筑、人群需求与声望商品。", "Explore trade goods, base prices, pop needs, and prestige goods."],
    ["goods/prestige", "goods", ui.zh["nav.prestigeGoods"] || "名贵商品", ui.en["nav.prestigeGoods"] || "Prestige Goods", "浏览全部名贵商品变体、关联历史公司与产出消费建筑。", "Browse all prestige goods variants, associated companies, and consuming buildings."],
    ["goods/needs", "goods", ui.zh["board.goods.needsTab"] || "人群需求曲线", ui.en["board.goods.needsTab"] || "Pop Needs", "按富裕度（SoL）等级查看全阶层人群需求包裹与消费权重。", "Inspect pop needs baskets and consumption weights across Standard of Living tiers."],
    ["qualifications", "pop", ui.zh["nav.pop"] || "资质", ui.en["nav.pop"] || "Qualifications", "查阅全部职业晋升资质规则、互动资质计算器与文化宗教接纳度修正。", "Explore pop qualification rules, interactive calculator, and acceptance modifiers."],
    ["qualifications/professions", "pop", ui.zh["nav.pop"] || "职业资质", ui.en["nav.pop"] || "Professions", "浏览游戏内各类职业的晋升资质公式、基线要求与关联建筑。", "Browse profession qualification formulas, baseline requirements, and buildings."],
    ["qualifications/calculator", "pop", ui.zh["board.pop.tab.calculator"] || "资质计算器", ui.en["board.pop.tab.calculator"] || "Qualification Calculator", "按识字率、财富、文化宗教接纳度与法令修正交互测算各职业月度晋升速度。", "Interactively calculate monthly pop qualification growth across literacy, wealth, acceptance, and modifiers."],
    ["qualifications/modifiers", "pop", ui.zh["board.pop.tab.modifiers"] || "资质修正来源", ui.en["board.pop.tab.modifiers"] || "Qualification Modifiers", "检索法律、科技、法令、生产方式与地区特质提供的全部职业资质修正。", "Search all qualification modifiers from laws, technologies, decrees, PMs, and state traits."],
    ["religion", "religion", ui.zh["nav.religion"] || "宗教", ui.en["nav.religion"] || "Religions", "浏览游戏内各宗教遗产、开局人口分布与宗教禁忌。", "Explore religions, religious heritages, starting populations, and taboos."],
    ["content", "event", ui.zh["nav.content"] || "风味内容", ui.en["nav.content"] || "Flavor Content", "检索日志条目、历史事件与国家决议的触发条件与本地化文本。", "Search journal entries, events, and national decisions with full script details."],
    ["journal", "journal", ui.zh["nav.journal"] || "日志", ui.en["nav.journal"] || "Journal Entries", "查看全部日志条目的激活条件、进度条设置与完成后效果。", "Browse journal entries, activation triggers, and completion effects."],
    ["event", "event", ui.zh["nav.event"] || "事件", ui.en["nav.event"] || "Events", "查阅游戏内历史事件标题、剧情描述与各选项效果。", "Browse game events, descriptions, and scripted option effects."],
    ["decision", "decision", ui.zh["nav.decision"] || "决议", ui.en["nav.decision"] || "Decisions", "查看所有国家决议的显示条件、执行要求与触发事件。", "Browse national decisions, visibility rules, and triggered events."],
    ["character", "character", ui.zh["nav.character"] || "历史人物", ui.en["nav.character"] || "Characters", "浏览史实人物、角色模板、静态 3D 肖像画廊与人物特质。", "Browse historical characters, templates, static portrait gallery, and traits."],
    ["character/traits", "character", ui.zh["board.character.tab.traits"] || "人物特质", ui.en["board.character.tab.traits"] || "Character Traits", "查看全部领袖与将领特质的效果修正及拥有该特质的人物。", "Browse character traits, modifiers, and associated historical characters."],
    ["character/name-pools", "character", ui.zh["board.character.tab.namePools"] || "姓名库", ui.en["board.character.tab.namePools"] || "Name Pools", "查询全球各文化的历史姓氏库、名字库与随机姓名生成预览。", "Explore historical naming pools and localized cultural names."],
    ["news", "news", ui.zh["nav.news"] || "开发日志与公告", ui.en["nav.news"] || "Dev Diaries & News", "阅读《维多利亚 3》官方开发日志中文翻译与资料站更新公告。", "Read Victoria 3 development diaries and database update announcements."],
    ["changelog", "changelog", ui.zh["nav.changelog"] || "版本差异", ui.en["nav.changelog"] || "Changelog", "对比不同游戏版本间国家、法案、科技、公司、建筑与数值的增删改动。", "Compare additions, removals, and changes across Victoria 3 versions."],
  ];

  for (const [routePath, viewKey, zhName, enName, zhDesc, enDesc] of boardDefs) {
    const head = routePath.split("/")[0];
    if (!isViewAllowed(manifest, viewKey) && !isRouteAllowed(manifest, head)) continue;
    if (routePath === "news" && manifest.modules?.showNews === false) continue;
    if (routePath === "changelog" && !manifest.data?.supportsVersionSwitch) continue;
    if (routePath === "character/traits" && Array.isArray(manifest.modules?.characterTabs) && !manifest.modules.characterTabs.includes("traits")) continue;
    if (routePath === "character/name-pools" && Array.isArray(manifest.modules?.characterTabs) && !manifest.modules.characterTabs.includes("name-pools")) continue;
    if (routePath === "region/statistics" && !isRouteAllowed(manifest, "statistics") && manifest.modules?.routes !== "*") continue;
    addBoard(routePath, zhName, enName, zhDesc, enDesc);
  }
}

function buildEntityRoutesForSite(target, manifest, ui, dataset) {
  const routes = {};
  const siteZh = manifest.title?.["zh-Hans"] || manifest.id;
  const siteEn = manifest.title?.en || manifest.id;
  const { zh: locZh, en: locEn } = dataset.locales;
  const d = dataset.data;

  buildStaticBoardRoutes(routes, target, manifest, ui, siteZh, siteEn);

  const byIdeologyKey = new Map((d.ideologies || []).map((x) => [x.key, x]));
  const byCultureKey = new Map((d.cultures || []).map((x) => [x.key, x]));
  const byLawGroupKey = new Map((d.lawGroups || []).map((x) => [x.key, x]));
  const byCountryTag = new Map((d.countries || []).map((x) => [x.tag || x.key, x]));
  const byCompanyKey = new Map((d.companies || []).map((x) => [x.key, x]));
  const portraits = d.characterPortraits || {};

  const locName = (item, lang) => {
    const map = lang === "zh" ? locZh : locEn;
    return resolveLocValue(item, "name", map, item?.key || item?.tag || item?.id || "");
  };

  if (isEntityLinkable(manifest, "country") && isViewAllowed(manifest, "country")) {
    for (const country of d.countries || []) {
      const tag = String(country.tag || country.key || "").toUpperCase();
      if (!tag) continue;
      const zhName = locName(country, "zh") || tag;
      const enName = locName(country, "en") || tag;
      const flagVariants = dataset.countryFlags?.[tag]?.variants || [];
      const flagImg = resolveAssetIfExists(target.siteDir, [
        ...flagVariants.map((v) => v.image).filter(Boolean),
        `assets/flags/${tag}/${tag}.png`,
        `assets/victorian-century-flags/${tag}/${tag}.png`,
      ]);
      const startZh = country.existsAtStart === "是" ? "开局可玩国家" : country.isReleasable === "是" ? "可释放国家" : "可成立/历史国家";
      const startEn = country.existsAtStart === "是" ? "Starting country" : country.isReleasable === "是" ? "Releasable country" : "Formable or historical country";
      const zhDesc = `${zhName} (${tag}) · ${startZh}${country.startingStateCount ? ` · 初始地区 ${country.startingStateCount}` : ""}${country.startingPopulation ? ` · 人口 ${(Number(country.startingPopulation) / 1e4).toFixed(1)}万` : ""}。`;
      const enDesc = `${enName} (${tag}) · ${startEn}${country.startingStateCount ? ` · ${country.startingStateCount} starting states` : ""}${country.startingPopulation ? ` · Pop ${(Number(country.startingPopulation) / 1e6).toFixed(2)}M` : ""}.`;
      const entry = {
        t: [formatTitle(`${zhName} (${tag})`, ui.zh["entity.country"] || "国家", siteZh), formatTitle(`${enName} (${tag})`, ui.en["entity.country"] || "Country", siteEn)],
        d: [cleanPdxText(zhDesc, 140), cleanPdxText(enDesc, 200)],
      };
      if (flagImg) entry.i = flagImg;
      routes[`country/${tag}`] = entry;
    }
  }

  if (isEntityLinkable(manifest, "culture") && isViewAllowed(manifest, "culture")) {
    for (const c of d.cultures || []) {
      if (!c.key) continue;
      const zhName = locName(c, "zh");
      const enName = locName(c, "en");
      routes[`culture/${c.key}`] = {
        t: [formatTitle(zhName, ui.zh["entity.culture"] || "文化", siteZh), formatTitle(enName, ui.en["entity.culture"] || "Culture", siteEn)],
        d: [
          cleanPdxText(`${zhName} (${c.key}) · 文化详情、本土地区与文化痴迷商品数据。`, 140),
          cleanPdxText(`${enName} (${c.key}) · Culture heritage, language, obsessions, and homelands.`, 200),
        ],
      };
    }
  }

  if (isEntityLinkable(manifest, "stateRegion") && (isViewAllowed(manifest, "region") || isRouteAllowed(manifest, "state-region"))) {
    for (const sr of d.stateRegions || []) {
      if (!sr.key) continue;
      const zhName = locName(sr, "zh");
      const enName = locName(sr, "en");
      const resCount = Object.keys(sr.capped_resources || {}).length + (sr.discoverable_resources || []).length;
      routes[`state-region/${sr.key}`] = {
        t: [formatTitle(zhName, ui.zh["entity.stateRegion"] || "地区", siteZh), formatTitle(enName, ui.en["entity.stateRegion"] || "State Region", siteEn)],
        d: [
          cleanPdxText(`${zhName} (${sr.key}) · 耕地 ${sr.arable_land ?? 0}${resCount ? ` · 含 ${resCount} 类可开发/探明资源` : ""}。`, 140),
          cleanPdxText(`${enName} (${sr.key}) · Arable land ${sr.arable_land ?? 0}${resCount ? ` · ${resCount} resource deposits` : ""}.`, 200),
        ],
      };
    }
  }

  if (isEntityLinkable(manifest, "strategicRegion") && (isViewAllowed(manifest, "region") || isRouteAllowed(manifest, "strategic-region"))) {
    for (const sr of d.strategicRegions || []) {
      if (!sr.key) continue;
      const zhName = locName(sr, "zh");
      const enName = locName(sr, "en");
      routes[`strategic-region/${sr.key}`] = {
        t: [formatTitle(zhName, ui.zh["entity.strategicRegion"] || "战略区域", siteZh), formatTitle(enName, ui.en["entity.strategicRegion"] || "Strategic Region", siteEn)],
        d: [
          cleanPdxText(`${zhName} (${sr.key}) · 下辖 ${(sr.states || []).length} 个地区，开局拥有国 ${(sr.starting_owners || []).length} 个。`, 140),
          cleanPdxText(`${enName} (${sr.key}) · ${(sr.states || []).length} state regions, ${(sr.starting_owners || []).length} starting owners.`, 200),
        ],
      };
    }
  }

  if (isEntityLinkable(manifest, "geographicRegion") && (isViewAllowed(manifest, "region") || isRouteAllowed(manifest, "geographic-region"))) {
    for (const gr of d.geographicRegions || []) {
      if (!gr.key) continue;
      const zhName = locName(gr, "zh");
      const enName = locName(gr, "en");
      routes[`geographic-region/${gr.key}`] = {
        t: [formatTitle(zhName, ui.zh["entity.geographicRegion"] || "地理区域", siteZh), formatTitle(enName, ui.en["entity.geographicRegion"] || "Geographic Region", siteEn)],
        d: [
          cleanPdxText(`${zhName} (${gr.key}) · 涵盖 ${gr.state_region_count ?? (gr.state_regions || []).length} 个地区。`, 140),
          cleanPdxText(`${enName} (${gr.key}) · Covers ${gr.state_region_count ?? (gr.state_regions || []).length} state regions.`, 200),
        ],
      };
    }
  }

  if (isEntityLinkable(manifest, "company") && isViewAllowed(manifest, "company")) {
    for (const co of d.companies || []) {
      if (!co.key) continue;
      const zhName = locName(co, "zh");
      const enName = locName(co, "en");
      const zhDesc = resolveLocValue(co, "description", locZh) || `${zhName} (${co.key}) 公司成立条件、行业类型与繁荣奖励。`;
      const enDesc = resolveLocValue(co, "description", locEn) || `${enName} (${co.key}) company charter, building types, and prosperity bonus.`;
      const img = resolveGfxIcon(target.siteDir, "companies", co.icon, co.key);
      const entry = {
        t: [formatTitle(zhName, ui.zh["entity.company"] || "公司", siteZh), formatTitle(enName, ui.en["entity.company"] || "Company", siteEn)],
        d: [cleanPdxText(zhDesc, 140), cleanPdxText(enDesc, 200)],
      };
      if (img) entry.i = img;
      routes[`company/${co.key}`] = entry;
    }
  }

  if (isEntityLinkable(manifest, "ideology") && isViewAllowed(manifest, "ideology")) {
    for (const idg of d.ideologies || []) {
      if (!idg.key) continue;
      const zhName = locName(idg, "zh");
      const enName = locName(idg, "en");
      const zhDesc = resolveLocValue(idg, "description", locZh) || `${zhName} (${idg.key}) 意识形态对各项法案的支持与反对立场。`;
      const enDesc = resolveLocValue(idg, "description", locEn) || `${enName} (${idg.key}) law stances across government and social reforms.`;
      const img = resolveGfxIcon(target.siteDir, "ideologies", idg.icon);
      const entry = {
        t: [formatTitle(zhName, ui.zh["entity.ideology"] || "意识形态", siteZh), formatTitle(enName, ui.en["entity.ideology"] || "Ideology", siteEn)],
        d: [cleanPdxText(zhDesc, 140), cleanPdxText(enDesc, 200)],
      };
      if (img) entry.i = img;
      routes[`ideology/${idg.key}`] = entry;
    }
  }

  if (isEntityLinkable(manifest, "interestGroup") && isViewAllowed(manifest, "interest-group")) {
    for (const ig of d.interestGroups || []) {
      if (!ig.key) continue;
      const zhName = locName(ig, "zh");
      const enName = locName(ig, "en");
      const zhDesc = resolveLocValue(ig, "description", locZh) || `${zhName} 利益集团默认意识形态、特质与国家风味变体。`;
      const enDesc = resolveLocValue(ig, "description", locEn) || `${enName} interest group default ideologies, traits, and national flavors.`;
      const img = resolveGfxIcon(target.siteDir, "interest-groups", ig.texture || ig.icon);
      const entry = {
        t: [formatTitle(zhName, ui.zh["nav.interestGroup"] || "利益集团", siteZh), formatTitle(enName, ui.en["nav.interestGroup"] || "Interest Group", siteEn)],
        d: [cleanPdxText(zhDesc, 140), cleanPdxText(enDesc, 200)],
      };
      if (img) entry.i = img;
      routes[`interest-group/${ig.key}`] = entry;
    }
  }

  if (isEntityLinkable(manifest, "party") && isViewAllowed(manifest, "party")) {
    for (const pt of d.parties || []) {
      if (!pt.key) continue;
      const zhName = locName(pt, "zh");
      const enName = locName(pt, "en");
      const img = resolveGfxIcon(target.siteDir, "political-parties", pt.icon, pt.key);
      const entry = {
        t: [formatTitle(zhName, ui.zh["entity.party"] || "政党", siteZh), formatTitle(enName, ui.en["entity.party"] || "Party", siteEn)],
        d: [
          cleanPdxText(`${zhName} (${pt.key}) · 政党加入权重与各国历史名称变体。`, 140),
          cleanPdxText(`${enName} (${pt.key}) · Political party joining weights and historical variants.`, 200),
        ],
      };
      if (img) entry.i = img;
      routes[`party/${pt.key}`] = entry;
    }
  }

  if (isEntityLinkable(manifest, "law") && isViewAllowed(manifest, "law")) {
    for (const lw of d.laws || []) {
      if (!lw.key) continue;
      const zhName = locName(lw, "zh");
      const enName = locName(lw, "en");
      const grp = byLawGroupKey.get(lw.group_key);
      const grpZh = grp ? locName(grp, "zh") : resolveLocValue(lw, "groupName", locZh, "");
      const grpEn = grp ? locName(grp, "en") : resolveLocValue(lw, "groupName", locEn, "");
      const rawModZh = resolveLocValue(lw, "modifierSummary", locZh, "");
      const rawModEn = resolveLocValue(lw, "modifierSummary", locEn, "");
      const modZh = rawModZh && rawModZh !== zhName ? rawModZh : "";
      const modEn = rawModEn && rawModEn !== enName ? rawModEn : "";
      const zhDesc = `${grpZh ? `[${grpZh}] ` : ""}${modZh || `${zhName} 法案效果、启用修正案与颁布要求。`}`;
      const enDesc = `${grpEn ? `[${grpEn}] ` : ""}${modEn || `${enName} law modifiers, amendments, and enactment triggers.`}`;
      const img = resolveGfxIcon(target.siteDir, "laws", lw.icon, lw.key);
      const entry = {
        t: [formatTitle(zhName, ui.zh["entity.law"] || "法律", siteZh), formatTitle(enName, ui.en["entity.law"] || "Law", siteEn)],
        d: [cleanPdxText(zhDesc, 140), cleanPdxText(enDesc, 200)],
      };
      if (img) entry.i = img;
      routes[`law/${lw.key}`] = entry;
    }
    for (const am of d.lawAmendments || []) {
      if (!am.key) continue;
      const zhName = locName(am, "zh");
      const enName = locName(am, "en");
      const zhDesc = resolveLocValue(am, "description", locZh) || `${zhName} (${am.key}) 法律修正案效果与允许法案。`;
      const enDesc = resolveLocValue(am, "description", locEn) || `${enName} (${am.key}) law amendment effects and parent laws.`;
      routes[`law/amendments/${am.key}`] = {
        t: [formatTitle(zhName, ui.zh["board.law.tab.amendments"] || "法律修正案", siteZh), formatTitle(enName, ui.en["board.law.tab.amendments"] || "Law Amendment", siteEn)],
        d: [cleanPdxText(zhDesc, 140), cleanPdxText(enDesc, 200)],
      };
    }
  }

  if (isEntityLinkable(manifest, "technology") && isViewAllowed(manifest, "technology")) {
    for (const tech of d.technologies || []) {
      if (!tech.key) continue;
      const zhName = locName(tech, "zh");
      const enName = locName(tech, "en");
      const zhDesc = resolveLocValue(tech, "description", locZh) || `${zhName} (${tech.category || ""} · Era ${tech.era || ""}) 科技解锁内容与前置科技。`;
      const enDesc = resolveLocValue(tech, "description", locEn) || `${enName} (${tech.category || ""} · Era ${tech.era || ""}) unlocks and prerequisites.`;
      const img = resolveGfxIcon(target.siteDir, "technologies", tech.icon, tech.key);
      const entry = {
        t: [formatTitle(zhName, ui.zh["entity.technology"] || "科技", siteZh), formatTitle(enName, ui.en["entity.technology"] || "Technology", siteEn)],
        d: [cleanPdxText(zhDesc, 140), cleanPdxText(enDesc, 200)],
      };
      if (img) entry.i = img;
      routes[`technology/${tech.key}`] = entry;
    }
  }

  if (isEntityLinkable(manifest, "achievement") && isViewAllowed(manifest, "achievement")) {
    for (const ach of d.achievements || []) {
      if (!ach.key) continue;
      const zhName = locName(ach, "zh");
      const enName = locName(ach, "en");
      const zhDesc = resolveLocValue(ach, "description", locZh) || `${zhName} 成就完成条件与关联国家。`;
      const enDesc = resolveLocValue(ach, "description", locEn) || `${enName} achievement conditions and target countries.`;
      const img = resolveGfxIcon(target.siteDir, "achievements", ach.icon, ach.key);
      const entry = {
        t: [formatTitle(zhName, ui.zh["entity.achievement"] || "成就", siteZh), formatTitle(enName, ui.en["entity.achievement"] || "Achievement", siteEn)],
        d: [cleanPdxText(zhDesc, 140), cleanPdxText(enDesc, 200)],
      };
      if (img) entry.i = img;
      routes[`achievement/${ach.key}`] = entry;
    }
  }

  if (isEntityLinkable(manifest, "building") && isViewAllowed(manifest, "building")) {
    for (const b of d.buildings || []) {
      if (!b.key) continue;
      const zhName = locName(b, "zh");
      const enName = locName(b, "en");
      const zhDesc = resolveLocValue(b, "description", locZh) || `${zhName} (${b.key}) 建筑生产方式、成本与解锁科技。`;
      const enDesc = resolveLocValue(b, "description", locEn) || `${enName} (${b.key}) production methods, construction cost, and technologies.`;
      const img = resolveGfxIcon(target.siteDir, "buildings", b.icon, b.key);
      const entry = {
        t: [formatTitle(zhName, ui.zh["entity.building"] || "建筑", siteZh), formatTitle(enName, ui.en["entity.building"] || "Building", siteEn)],
        d: [cleanPdxText(zhDesc, 140), cleanPdxText(enDesc, 200)],
      };
      if (img) entry.i = img;
      routes[`building/${b.key}`] = entry;
    }
  }

  if ((isEntityLinkable(manifest, "good") || isEntityLinkable(manifest, "prestigeGood")) && isViewAllowed(manifest, "goods")) {
    for (const g of d.goods || []) {
      if (!g.key) continue;
      const zhName = locName(g, "zh");
      const enName = locName(g, "en");
      const zhDesc = resolveLocValue(g, "description", locZh) || `${zhName} · 基准价格 ${g.cost ?? "-"}，上下游生产与消费建筑数据。`;
      const enDesc = resolveLocValue(g, "description", locEn) || `${enName} · Base price ${g.cost ?? "-"}, producing and consuming buildings.`;
      const img = resolveGfxIcon(target.siteDir, "goods", g.icon, g.key);
      const entry = {
        t: [formatTitle(zhName, ui.zh["entity.good"] || "商品", siteZh), formatTitle(enName, ui.en["entity.good"] || "Good", siteEn)],
        d: [cleanPdxText(zhDesc, 140), cleanPdxText(enDesc, 200)],
      };
      if (img) entry.i = img;
      routes[`goods/${g.key}`] = entry;
    }
    for (const pg of d.prestigeGoods || []) {
      if (!pg.key) continue;
      const zhName = locName(pg, "zh");
      const enName = locName(pg, "en");
      const img = resolveGfxIcon(target.siteDir, "prestige-goods", pg.icon, `${pg.key.replace(/^prestige_good_/, "")}_prestige`);
      const entry = {
        t: [formatTitle(zhName, ui.zh["entity.prestigeGood"] || "声望商品", siteZh), formatTitle(enName, ui.en["entity.prestigeGood"] || "Prestige Good", siteEn)],
        d: [
          cleanPdxText(`${zhName} (${pg.key}) · 专属声望商品及对应生产公司。`, 140),
          cleanPdxText(`${enName} (${pg.key}) · Prestige good variant and associated companies.`, 200),
        ],
      };
      if (img) entry.i = img;
      routes[`goods/${pg.key}`] = entry;
    }
  }

  if (isEntityLinkable(manifest, "religion") && isViewAllowed(manifest, "religion")) {
    for (const rel of d.religions || []) {
      if (!rel.key) continue;
      const zhName = locName(rel, "zh");
      const enName = locName(rel, "en");
      const img = resolveGfxIcon(target.siteDir, "event-icons/religion_icons", rel.icon_source || rel.icon, rel.key);
      const entry = {
        t: [formatTitle(zhName, ui.zh["entity.religion"] || "宗教", siteZh), formatTitle(enName, ui.en["entity.religion"] || "Religion", siteEn)],
        d: [
          cleanPdxText(`${zhName} (${rel.key}) · 覆盖 ${rel.country_count ?? (rel.country_tags || []).length} 个国家与宗教禁忌。`, 140),
          cleanPdxText(`${enName} (${rel.key}) · Practiced across ${rel.country_count ?? (rel.country_tags || []).length} countries with religious taboos.`, 200),
        ],
      };
      if (img) entry.i = img;
      routes[`religion/${rel.key}`] = entry;
    }
  }

  if (isEntityLinkable(manifest, "journal") && isViewAllowed(manifest, "journal")) {
    for (const je of d.journalEntries || []) {
      const id = je.id || je.script_key;
      if (!id) continue;
      const zhName = je.locales?.zhHans?.name || id;
      const enName = je.locales?.en?.name || id;
      const zhDesc = je.locales?.zhHans?.reason || `${zhName} 日志激活条件与完成奖励。`;
      const enDesc = je.locales?.en?.reason || `${enName} journal entry triggers and completion effects.`;
      const img = resolveGfxIcon(target.siteDir, "event-icons/event_icons", je.icon);
      const entry = {
        t: [formatTitle(zhName, ui.zh["entity.journal"] || "日志", siteZh), formatTitle(enName, ui.en["entity.journal"] || "Journal", siteEn)],
        d: [cleanPdxText(zhDesc, 140), cleanPdxText(enDesc, 200)],
      };
      if (img) entry.i = img;
      routes[`journal/${id}`] = entry;
    }
  }

  if (isEntityLinkable(manifest, "event") && isViewAllowed(manifest, "event")) {
    for (const ev of d.contentEvents || []) {
      const id = ev.id || ev.script_key;
      if (!id) continue;
      const zhName = ev.locales?.zhHans?.title || id;
      const enName = ev.locales?.en?.title || id;
      const zhDesc = ev.locales?.zhHans?.desc || ev.locales?.zhHans?.flavor || `${zhName} 事件触发器与选项效果。`;
      const enDesc = ev.locales?.en?.desc || ev.locales?.en?.flavor || `${enName} event triggers and option outcomes.`;
      routes[`event/${id}`] = {
        t: [formatTitle(zhName, ui.zh["entity.event"] || "事件", siteZh), formatTitle(enName, ui.en["entity.event"] || "Event", siteEn)],
        d: [cleanPdxText(zhDesc, 140), cleanPdxText(enDesc, 200)],
      };
    }
  }

  if (isEntityLinkable(manifest, "decision") && isViewAllowed(manifest, "decision")) {
    for (const dec of d.decisions || []) {
      const id = dec.id || dec.script_key;
      if (!id) continue;
      const zhName = dec.locales?.zhHans?.name || id;
      const enName = dec.locales?.en?.name || id;
      const zhDesc = dec.locales?.zhHans?.desc || `${zhName} 国家决议显示条件与执行效果。`;
      const enDesc = dec.locales?.en?.desc || `${enName} national decision requirements and effects.`;
      routes[`decision/${id}`] = {
        t: [formatTitle(zhName, ui.zh["entity.decision"] || "决议", siteZh), formatTitle(enName, ui.en["entity.decision"] || "Decision", siteEn)],
        d: [cleanPdxText(zhDesc, 140), cleanPdxText(enDesc, 200)],
      };
    }
  }

  if (isEntityLinkable(manifest, "character") && isViewAllowed(manifest, "character")) {
    for (const ch of d.characters || []) {
      if (!ch.key) continue;
      const zhName = locName(ch, "zh");
      const enName = locName(ch, "en");
      const portraitObj = ch.dna_key ? portraits[ch.dna_key] : null;
      const img = resolveAssetIfExists(target.siteDir, [portraitObj?.portrait, portraitObj?.thumb]);
      const tags = (ch.country_tags || []).slice(0, 3);
      const tagZh = tags.map((tg) => (byCountryTag.get(tg) ? locName(byCountryTag.get(tg), "zh") : tg)).join(" / ");
      const tagEn = tags.map((tg) => (byCountryTag.get(tg) ? locName(byCountryTag.get(tg), "en") : tg)).join(" / ");
      const cult = ch.culture_key ? byCultureKey.get(ch.culture_key) : null;
      const ideo = ch.ideology_key ? byIdeologyKey.get(ch.ideology_key) : null;
      const zhFacts = [tagZh, ch.birth_date ? `生于 ${ch.birth_date}` : "", cult ? locName(cult, "zh") : "", ideo ? locName(ideo, "zh") : ""].filter(Boolean).join(" · ");
      const enFacts = [tagEn, ch.birth_date ? `Born ${ch.birth_date}` : "", cult ? locName(cult, "en") : "", ideo ? locName(ideo, "en") : ""].filter(Boolean).join(" · ");
      const entry = {
        t: [formatTitle(zhName, ui.zh["entity.character"] || "历史人物", siteZh), formatTitle(enName, ui.en["entity.character"] || "Character", siteEn)],
        d: [cleanPdxText(zhFacts || `${zhName} (${ch.key}) 人物生平、肖像与特质配置。`, 140), cleanPdxText(enFacts || `${enName} (${ch.key}) character profile, portrait, and traits.`, 200)],
      };
      if (img) {
        entry.i = img;
        entry.c = "l";
      }
      routes[`character/${ch.key}`] = entry;
    }
  }

  if (isEntityLinkable(manifest, "characterTrait") && isViewAllowed(manifest, "character")) {
    for (const tr of d.characterTraits || []) {
      if (!tr.key) continue;
      const zhName = locName(tr, "zh");
      const enName = locName(tr, "en");
      const zhDesc = resolveLocValue(tr, "desc", locZh) || `${zhName} (${tr.key}) · 共有 ${tr.character_count ?? 0} 名关联人物。`;
      const enDesc = resolveLocValue(tr, "desc", locEn) || `${enName} (${tr.key}) · Shared by ${tr.character_count ?? 0} characters.`;
      const img = resolveGfxIcon(target.siteDir, "character-traits", tr.icon, tr.key);
      const entry = {
        t: [formatTitle(zhName, ui.zh["entity.characterTrait"] || "人物特质", siteZh), formatTitle(enName, ui.en["entity.characterTrait"] || "Character Trait", siteEn)],
        d: [cleanPdxText(zhDesc, 140), cleanPdxText(enDesc, 200)],
      };
      if (img) entry.i = img;
      routes[`character/traits/${tr.key}`] = entry;
    }
  }

  if (isEntityLinkable(manifest, "namePool") && isViewAllowed(manifest, "character") && !(Array.isArray(manifest.modules?.characterTabs) && !manifest.modules.characterTabs.includes("name-pools"))) {
    for (const np of d.namePools || []) {
      if (!np.key) continue;
      const zhName = np.name_zh || np.name_en || np.key;
      const enName = np.name_en || np.name_zh || np.key;
      routes[`character/name-pools/${np.key}`] = {
        t: [formatTitle(zhName, ui.zh["board.character.tab.namePools"] || "姓名库", siteZh), formatTitle(enName, ui.en["board.character.tab.namePools"] || "Name Pool", siteEn)],
        d: [
          cleanPdxText(`${zhName} (${np.key}) 文化角色姓氏、名字与贵族名库随机预览。`, 140),
          cleanPdxText(`${enName} (${np.key}) cultural first names, last names, and noble name pools.`, 200),
        ],
      };
    }
  }

  if (isViewAllowed(manifest, "military")) {
    for (const u of d.combatUnitTypes || []) {
      if (!u.key) continue;
      const zhName = locName(u, "zh");
      const enName = locName(u, "en");
      const img = resolveGfxIcon(target.siteDir, "combat-units", u.icon, u.key);
      const entry = {
        t: [formatTitle(zhName, ui.zh["nav.militaryArmy"] || "陆军兵种", siteZh), formatTitle(enName, ui.en["nav.militaryArmy"] || "Combat Unit", siteEn)],
        d: [cleanPdxText(`${zhName} (${u.key}) 陆军兵种战斗属性与解锁科技。`, 140), cleanPdxText(`${enName} (${u.key}) combat unit stats and tech requirements.`, 200)],
      };
      if (img) entry.i = img;
      routes[`military/army/units/${u.key}`] = entry;
    }
    for (const mo of d.mobilizationOptions || []) {
      if (!mo.key) continue;
      const zhName = locName(mo, "zh");
      const enName = locName(mo, "en");
      const img = resolveGfxIcon(target.siteDir, "mobilization-options", mo.icon, mo.key);
      const entry = {
        t: [formatTitle(zhName, ui.zh["board.military.topic.mobilization"] || "动员选项", siteZh), formatTitle(enName, ui.en["board.military.topic.mobilization"] || "Mobilization Option", siteEn)],
        d: [cleanPdxText(`${zhName} (${mo.key}) 部队补给消耗与加成效果。`, 140), cleanPdxText(`${enName} (${mo.key}) mobilization supply costs and modifiers.`, 200)],
      };
      if (img) entry.i = img;
      routes[`military/army/mobilization/${mo.key}`] = entry;
    }
    for (const sh of d.shipTypes || []) {
      if (!sh.key) continue;
      const zhName = locName(sh, "zh");
      const enName = locName(sh, "en");
      const img = resolveGfxIcon(target.siteDir, "ship-types", sh.icon, sh.key);
      const entry = {
        t: [formatTitle(zhName, ui.zh["nav.militaryNavy"] || "海军舰艇", siteZh), formatTitle(enName, ui.en["nav.militaryNavy"] || "Ship Class", siteEn)],
        d: [cleanPdxText(`${zhName} (${sh.key}) 海军舰船战斗属性、建造成本与改装槽位。`, 140), cleanPdxText(`${enName} (${sh.key}) naval ship stats and modification slots.`, 200)],
      };
      if (img) entry.i = img;
      routes[`military/navy/ships/${sh.key}`] = entry;
    }
    for (const mod of d.shipModifications || []) {
      if (!mod.key) continue;
      const zhName = locName(mod, "zh");
      const enName = locName(mod, "en");
      const img = resolveGfxIcon(target.siteDir, "ship-modifications", mod.icon, mod.key);
      const entry = {
        t: [formatTitle(zhName, ui.zh["board.military.topic.modifications"] || "舰船改装", siteZh), formatTitle(enName, ui.en["board.military.topic.modifications"] || "Ship Modification", siteEn)],
        d: [cleanPdxText(`${zhName} (${mod.key}) 舰艇改装组件属性与物资需求。`, 140), cleanPdxText(`${enName} (${mod.key}) ship modification effects and upkeep.`, 200)],
      };
      if (img) entry.i = img;
      routes[`military/navy/modifications/${mod.key}`] = entry;
    }
  }

  // Keep reference to byCompanyKey available without lint noise
  void byCompanyKey;

  return routes;
}

function escapeXml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildRouteUrl(langSeg, slug, routePath) {
  const parts = [langSeg];
  if (slug) parts.push(slug);
  if (routePath) {
    for (const seg of routePath.split("/").filter(Boolean)) {
      parts.push(encodeURIComponent(seg));
    }
  }
  return `${CANONICAL_ORIGIN}/${parts.join("/")}${routePath ? "" : "/"}`;
}

function writeSitemapsForSite(target, slug, routeKeys, lastmod) {
  const xmlFiles = [];
  const totalChunks = Math.max(1, Math.ceil(routeKeys.length / MAX_SITEMAP_URLS));
  for (let i = 0; i < totalChunks; i += 1) {
    const slice = routeKeys.slice(i * MAX_SITEMAP_URLS, (i + 1) * MAX_SITEMAP_URLS);
    const fileName = totalChunks === 1 ? `${target.sitemapBase}.xml` : `${target.sitemapBase}-${i + 1}.xml`;
    const lines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ];
    for (const rKey of slice) {
      const altEntries = LOCALE_LIST.map((loc) => ({
        hreflang: loc.hreflang,
        url: buildRouteUrl(loc.urlSegment, slug, rKey),
      }));
      const defaultUrl = altEntries.find((x) => x.hreflang === "en")?.url || altEntries[0].url;
      const priority = rKey === "" ? "1.0" : !rKey.includes("/") ? "0.8" : "0.6";
      for (const entry of altEntries) {
        lines.push("  <url>");
        lines.push(`    <loc>${escapeXml(entry.url)}</loc>`);
        lines.push(`    <lastmod>${lastmod}</lastmod>`);
        for (const alt of altEntries) {
          lines.push(`    <xhtml:link rel="alternate" hreflang="${escapeXml(alt.hreflang)}" href="${escapeXml(alt.url)}"/>`);
        }
        lines.push(`    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(defaultUrl)}"/>`);
        lines.push(`    <priority>${priority}</priority>`);
        lines.push("  </url>");
      }
    }
    lines.push("</urlset>");
    fs.writeFileSync(path.join(SITEMAPS_DIR, fileName), `${lines.join("\n")}\n`, "utf8");
    xmlFiles.push(`sitemaps/${fileName}`);
  }
  return xmlFiles;
}

function main() {
  fs.mkdirSync(SEO_META_DIR, { recursive: true });
  fs.mkdirSync(SITEMAPS_DIR, { recursive: true });
  const generatedAt = new Date().toISOString();
  const lastmod = generatedAt.slice(0, 10);
  const allSitemapFiles = [];
  const summary = [];

  for (const target of SITE_TARGETS) {
    const manifest = loadManifest(target.manifestPath);
    const ui = loadUiMessages(target.localesDir, manifest);
    const dataset = loadDatasetForSite(target, manifest);
    const routes = buildEntityRoutesForSite(target, manifest, ui, dataset);
    const defaultImage = resolveAssetIfExists(target.siteDir, [
      manifest.theme?.cornerIcon,
      "assets/brand/vicdata-icon-512.png",
      "assets/brand/apple-touch-icon.png",
      "assets/dlc/dlc_vc.png",
    ]);

    const payload = {
      siteId: manifest.id,
      slug: manifest.slug || "",
      version: dataset.version,
      generatedAt,
      defaultImage,
      locales: LOCALE_LIST.map((l) => l.code),
      siteName: [manifest.title?.["zh-Hans"] || manifest.id, manifest.title?.en || manifest.id],
      routes,
    };

    const outPath = path.join(SEO_META_DIR, target.metaFile);
    fs.writeFileSync(outPath, JSON.stringify(payload), "utf8");
    const routeKeys = Object.keys(routes);
    const sitemaps = writeSitemapsForSite(target, manifest.slug || "", routeKeys, lastmod);
    allSitemapFiles.push(...sitemaps);

    const sizeKB = (fs.statSync(outPath).size / 1024).toFixed(1);
    summary.push({
      siteId: manifest.id,
      metaFile: `site/seo-meta/${target.metaFile}`,
      routes: routeKeys.length,
      sizeKB: Number(sizeKB),
      defaultImage,
      sitemaps,
    });
  }

  const indexLines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];
  for (const rel of allSitemapFiles) {
    indexLines.push("  <sitemap>");
    indexLines.push(`    <loc>${CANONICAL_ORIGIN}/${rel}</loc>`);
    indexLines.push(`    <lastmod>${lastmod}</lastmod>`);
    indexLines.push("  </sitemap>");
  }
  indexLines.push("</sitemapindex>");
  fs.writeFileSync(path.join(SITE_DIR, "sitemap.xml"), `${indexLines.join("\n")}\n`, "utf8");

  const robots = [
    "User-agent: *",
    "Allow: /",
    "Disallow: /*?*version=",
    "",
    `Sitemap: ${CANONICAL_ORIGIN}/sitemap.xml`,
    "",
  ].join("\n");
  fs.writeFileSync(path.join(SITE_DIR, "robots.txt"), robots, "utf8");

  const totalSizeMB = (summary.reduce((acc, x) => acc + x.sizeKB, 0) / 1024).toFixed(2);
  console.log(JSON.stringify({ build_seo_meta: "ok", totalSizeMB: Number(totalSizeMB), sites: summary }, null, 2));
}

main();
