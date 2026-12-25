/**
 * Builds all 12 `site/locales/ui.<lang>.js` bundles (plus subsite `locales/ui.<lang>.js`
 * and `site/locales/manifest.js`), aligning game terms strictly with Victoria 3 official
 * 11-language localization files, converting `zh-Hant` via `scripts/lib/zh-hant-converter.mjs`,
 * adding CLDR `Intl.PluralRules` plural keys for `ru`/`pl`, and enforcing automated QA gates.
 *
 * Usage:
 *   node scripts/build_ui_12_locales.mjs [gameRoot]
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { LOCALE_LIST, SUPPORTED_LOCALES } from "./lib/locales-config.mjs";
import { toZhHant } from "./lib/zh-hant-converter.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const gameRoot =
  process.argv[2] ||
  process.env.VIC3_GAME_ROOT ||
  "D:/SteamLibrary/steamapps/common/Victoria 3/game";

function resolveMainSiteDir() {
  const localSite = path.join(repoRoot, "site");
  const gitMarker = path.join(repoRoot, ".git");
  try {
    if (fs.existsSync(gitMarker) && fs.statSync(gitMarker).isFile()) {
      const m = /gitdir:\s*(.+)/i.exec(fs.readFileSync(gitMarker, "utf8"));
      if (m) {
        const gitDir = path.resolve(repoRoot, m[1].trim());
        const commonPath = path.join(gitDir, "commondir");
        const commonDir = fs.existsSync(commonPath)
          ? path.resolve(gitDir, fs.readFileSync(commonPath, "utf8").trim())
          : path.resolve(gitDir, "..", "..");
        const mainSite = path.resolve(commonDir, "..", "site");
        if (fs.existsSync(mainSite)) return mainSite;
      }
    }
  } catch {
    // Fallback
  }
  return localSite;
}

const READ_SITE_DIR = resolveMainSiteDir();
const WRITE_SITE_DIR = path.join(repoRoot, "site");

// Forbidden unofficial Chinese terminology replacements (AGENTS.md redline)
const FORBIDDEN_ZH_FIXES = [
  [/未受承认/g, "未受认可"],
  [/(?<!不)受承认/g, "受认可"],
  [/去中心化国家/g, "松散政权"],
  [/分裂州/g, "分属地区"],
  [/裂州/g, "分属地区"],
];

const FORBIDDEN_ZH_AUDIT_RE = /(?:未受承认|(?<!不)受承认|去中心化国家|分裂州|裂州|未受承認|(?<!不)受承認|去中心化國家)/;

// Strictly Simplified-only high-frequency characters that MUST NOT remain in `zh-Hant`
// (excludes characters shared identically between Simplified & Traditional like 搜/求/模/增/减)
const SIMP_ONLY_AUDIT_RE = /[国设数链筛录据体战经产农矿军舰队陆图标签栏页总计规组档讯欢关隐显启调优错误确]/;

function loadUiFile(filePath, locale) {
  if (!fs.existsSync(filePath)) return {};
  const sandbox = { window: {} };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fs.readFileSync(filePath, "utf8"), sandbox, { filename: filePath });
  return { ...(sandbox.VICDATA_UI_LOCALES?.[locale]?.messages || {}) };
}

function loadOfficialLocMap(vic3Dir) {
  const map = new Map();
  const dir = path.join(gameRoot, "localization", vic3Dir);
  if (!fs.existsSync(dir)) return map;
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".yml")) {
        for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
          const m = line.match(/^\s*([A-Za-z0-9_.\-']+):\d*\s+"(.*)"\s*(?:#.*)?$/);
          if (m) map.set(m[1], m[2]);
        }
      }
    }
  };
  walk(dir);
  return map;
}

function stripPdxFormatting(raw) {
  return String(raw || "")
    .replace(/@[A-Za-z0-9_]+!/g, "")
    .replace(/\[Concept\(\s*['"][^'"]*['"]\s*,\s*['"]([^'"]*)['"]\s*\)\]/gi, "$1")
    .replace(/#(?:[A-Za-z0-9_;:]+)\s*/g, "")
    .replace(/#!/g, "")
    .replace(/\\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function officialKeyPriority(k) {
  if (k.startsWith("concept_")) return 5;
  if (/^[A-Z][A-Z0-9_]+$/.test(k)) return 4;
  if (/^[a-z]+(?:_[a-z]+)?$/.test(k) && !k.startsWith("building_") && !k.startsWith("pm_") && !k.startsWith("ig_")) return 3;
  if (k.endsWith("_label") || k.endsWith("_title")) return 2;
  if (k.includes("_desc") || k.includes("_flavor") || k.startsWith("building_") || k.startsWith("event")) return 0;
  return 1;
}

function buildOfficialTermLookup(enMap, targetMaps) {
  // Build clean English -> rawKey index strictly prioritizing canonical game concepts & UI labels
  const enExactToKey = new Map();
  const enLowerToKey = new Map();
  for (const [k, rawVal] of enMap.entries()) {
    if (/\$|\[/.test(rawVal)) continue; // skip dynamic runtime strings for clean UI concept matching
    const clean = stripPdxFormatting(rawVal);
    if (!clean || clean.length > 64) continue;
    const prio = officialKeyPriority(k);
    const prevExact = enExactToKey.get(clean);
    if (!prevExact || prio > prevExact.prio) {
      enExactToKey.set(clean, { key: k, prio });
    }
    const lower = clean.toLowerCase();
    const prevLower = enLowerToKey.get(lower);
    if (!prevLower || prio > prevLower.prio) {
      enLowerToKey.set(lower, { key: k, prio });
    }
  }

  return function lookupOfficialTerm(enText, langCode) {
    const tMap = targetMaps.get(langCode);
    if (!tMap) return null;
    const trimmed = String(enText || "").trim();
    if (!trimmed) return null;
    const hit = enExactToKey.get(trimmed) || enLowerToKey.get(trimmed.toLowerCase());
    if (!hit) return null;
    const rawTarget = tMap.get(hit.key);
    if (!rawTarget || /\$|\[/.test(rawTarget)) return null;
    const cleaned = stripPdxFormatting(rawTarget);
    return cleaned || null;
  };
}

function extractPlaceholders(str) {
  const out = new Set();
  for (const m of String(str || "").matchAll(/\{([A-Za-z0-9_]+)\}/g)) {
    out.add(m[1]);
  }
  return [...out].sort();
}

function sanitizeZh(val) {
  let out = String(val ?? "");
  for (const [re, rep] of FORBIDDEN_ZH_FIXES) {
    out = out.replace(re, rep);
  }
  return out;
}

function serializeUiLocaleJs(locale, messages) {
  const payload = { locale, messages };
  return `(function () {\n  window.VICDATA_UI_LOCALES = window.VICDATA_UI_LOCALES || {};\n  window.VICDATA_UI_LOCALES[${JSON.stringify(locale)}] = ${JSON.stringify(payload, null, 2)};\n})();\n`;
}

function sha256Text(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

function buildBaseUiMessages(coreDict, lookupOfficialTerm) {
  const baseZh = loadUiFile(path.join(repoRoot, "site/locales/ui.zh-Hans.js"), "zh-Hans");
  const baseEn = loadUiFile(path.join(repoRoot, "site/locales/ui.en.js"), "en");
  const extracted = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "scripts/data/v2-ui-extracted.json"), "utf8"),
  );

  // Also include v2.* fallback keys from i18n.ts
  const v2Extra = {
    "v2.brandSubtitle": {
      zh: "Victoria 3 资料库与局内规划工作台",
      en: "Victoria 3 Database & In-Game Planning Workbench",
    },
    "v2.searchPlaceholder": {
      zh: "搜索国家、法律、建筑、商品、公司、科技…",
      en: "Search countries, laws, buildings, goods, companies, techs…",
    },
    "v2.searchPlaceholder.regionOnly": {
      zh: "搜索地域、战略区域、资源与州特质…",
      en: "Search state regions, strategic regions, resources, and traits…",
    },
    "v2.searchShortcut": { zh: "Ctrl+K", en: "Ctrl+K" },
    "v2.quickTools": { zh: "常用工具", en: "Quick Tools" },
    "v2.recentUpdates": { zh: "最近更新", en: "Recent Updates" },
    "v2.sisterSites": { zh: "五站生态切换", en: "Database Ecosystem" },
    "v2.versionLabel": { zh: "游戏版本", en: "Game Version" },
    "v2.libraryLabel": { zh: "资料库", en: "Database" },
    "v2.workbenchTag": { zh: "2.x 工作台预览", en: "2.x Workbench Preview" },
    "v2.homeLead": {
      zh: "查资料、配方案、核数值，全站数据与计算工具实时互通。",
      en: "Reference data, scenario calculators, and script insights unified in one workbench.",
    },
    "v2.backHome": { zh: "返回首页工作台", en: "Back to Workbench Home" },
    "v2.scriptFoldTitle": {
      zh: "机制与 Paradox 脚本解读（按需加载）",
      en: "Mechanics & Paradox Script Interpreter (Lazy-loaded)",
    },
    "v2.scriptLoading": {
      zh: "正在按需加载 Paradox 脚本解释器…",
      en: "Loading Paradox script interpreter on demand…",
    },
    "v2.scriptEmpty": {
      zh: "当前条目无额外脚本触发条件。",
      en: "No extra script trigger conditions on this record.",
    },
    "v2.script.expandModal": {
      zh: "放大查看完整脚本",
      en: "Expand script in wide dialog",
    },
    "v2.script.modalTitle": {
      zh: "脚本详情",
      en: "Script Details",
    },
    "v2.dialog.expandView": {
      zh: "宽屏查看",
      en: "Wide View",
    },
    "v2.dialog.expandRawScript": {
      zh: "宽屏查看完整原始脚本",
      en: "View full script in wide dialog",
    },
    "v2.dialog.expandTable": {
      zh: "宽屏查看完整表格",
      en: "View full table in wide dialog",
    },
    "v2.dialog.expandOverview": {
      zh: "宽屏展开总览对照",
      en: "Open wide overview",
    },
    "v2.layerSummary": { zh: "核心摘要", en: "Core Summary" },
    "v2.layerDetails": { zh: "修正与关联", en: "Modifiers & Relations" },
    "v2.layerVerify": { zh: "脚本与查证", en: "Script & Verification" },
    "v2.noResults": { zh: "没有找到匹配条目。", en: "No matching records found." },
    "v2.allGroups": { zh: "全部法律组", en: "All Law Groups" },
    "v2.allCategories": { zh: "全部分类", en: "All Categories" },
    "v2.lawsTab": { zh: "法律", en: "Laws" },
    "v2.amendmentsTab": { zh: "修正案", en: "Amendments" },
    "v2.copyShareLink": { zh: "复制分享链接", en: "Copy Share Link" },
    "v2.copied": { zh: "已复制", en: "Copied" },
    "v2.addScenario": { zh: "新增对比方案", en: "Add Scenario" },
    "v2.duplicateScenario": { zh: "复制方案", en: "Duplicate" },
    "v2.removeScenario": { zh: "删除", en: "Remove" },
    "v2.setBaseline": { zh: "设为基准", en: "Set Baseline" },
    "v2.baselineTag": { zh: "基准", en: "Baseline" },
    "v2.buildingPicker": { zh: "选择建筑", en: "Building" },
    "v2.level": { zh: "建筑等级", en: "Building Level" },
    "v2.productionMethods": { zh: "生产方式（PM）", en: "Production Methods" },
    "v2.throughputAndOutput": { zh: "吞吐量与产出加成", en: "Throughput & Output Modifiers" },
    "v2.globalParams": { zh: "全局与高级参数", en: "Global & Advanced Options" },
    "v2.priceAdjustments": { zh: "市场价格偏移", en: "Market Price Offsets" },
    "v2.resetPrices": { zh: "重置价格", en: "Reset Prices" },
    "v2.weeklyProfit": { zh: "周利润", en: "Weekly Profit" },
    "v2.productivity": { zh: "人均产值", en: "Productivity" },
    "v2.weeklyOutput": { zh: "周总产出", en: "Weekly Output" },
    "v2.weeklyInput": { zh: "周总投入", en: "Weekly Input" },
    "v2.throughputTotal": { zh: "总吞吐加成", en: "Total Throughput" },
    "v2.eosBonus": { zh: "规模经济", en: "Economy of Scale" },
    "v2.employment": { zh: "就业人口", en: "Employment" },
    "v2.goodsBreakdown": { zh: "商品投入与产出明细", en: "Goods Input & Output Breakdown" },
    "v2.priceThresholds": { zh: "单品盈亏平衡阈值", en: "Break-even Price Thresholds" },
    "v2.priceMatrix": { zh: "双品价格敏感度矩阵（5×5）", en: "Dual-Good Price Matrix (5×5)" },
    "v2.scenarioCompare": { zh: "多方案对比", en: "Scenario Comparison" },
    "v2.jumpToResults": { zh: "查看计算结果", en: "Jump to Results" },
    "v2.customLoc.bannerText": {
      zh: "未改动的原版词条已自动显示官方译文；Mod 新增或改写内容已回退英文，你可导入本地工坊 .yml 语言包覆盖查阅。",
      en: "Unchanged vanilla entries use official translations; Mod-authored entries fall back to English. You can import a local Workshop .yml language pack to translate them.",
    },
    "v2.customLoc.bannerCta": { zh: "导入本地化包", en: "Import Local Pack" },
    "v2.customLoc.title": { zh: "自定义本地化包（本地 .yml 导入）", en: "Custom Local Localization Pack (.yml)" },
    "v2.customLoc.desc": {
      zh: "支持导入 Steam 创意工坊第三方翻译 Submod 或本地 Paradox localization 文件夹（.yml），实时覆盖当前资料库中的缺失或 Mod 新增词条。所有文件仅在浏览器本地解析并存入 IndexedDB，不会上传服务器。",
      en: "Import a Steam Workshop translation submod or local Paradox localization folder (.yml) to overlay missing or Mod-specific entries directly in your browser. Files stay 100% local in IndexedDB and are never uploaded.",
    },
    "v2.customLoc.autoDetect": {
      zh: "根据 .yml 首行声明自动识别目标语种（如 l_turkish、l_russian）",
      en: "Auto-detect target language from .yml header (e.g. l_turkish, l_russian)",
    },
    "v2.customLoc.targetSlot": { zh: "目标语种槽位", en: "Target language slot" },
    "v2.customLoc.pickFolder": { zh: "选择 localization 文件夹", en: "Select localization Folder" },
    "v2.customLoc.pickFiles": { zh: "选择 .yml 文件", en: "Select .yml Files" },
    "v2.customLoc.parsing": { zh: "正在解析 .yml 文件…", en: "Parsing .yml files…" },
    "v2.customLoc.pathHintLabel": {
      zh: "提示：可直接拖拽 .yml 文件至此，或选择本地工坊翻译包的 localization 目录：",
      en: "Tip: Drag .yml files here, or pick your Workshop submod's localization folder:",
    },
    "v2.customLoc.emptyError": {
      zh: "所选文件中未检测到有效的 Paradox 本地化（.yml）词条。",
      en: "No valid Paradox localization (.yml) entries were found in the selected files.",
    },
    "v2.customLoc.importSuccess": {
      zh: "已从 {files} 个 .yml 文件导入 {entries} 条词条至「{lang}」（{site}）。",
      en: "Imported {entries} entries from {files} .yml files into {lang} ({site}).",
    },
    "v2.customLoc.switchNow": { zh: "立即切换至 {lang}", en: "Switch to {lang}" },
    "v2.customLoc.removedNotice": {
      zh: "已移除「{lang}」的本地自定义本地化包。",
      en: "Removed local localization pack for {lang}.",
    },
    "v2.customLoc.activePacksTitle": { zh: "当前资料库已导入的本地化包（{site}）", en: "Imported Packs for {site}" },
    "v2.customLoc.noPacks": {
      zh: "当前资料库尚未导入任何自定义本地化包。",
      en: "No custom local localization packs imported for this database yet.",
    },
    "v2.customLoc.activeTag": { zh: "生效中", en: "Active" },
    "v2.customLoc.packStats": {
      zh: "{entries} 条词条 · {files} 个文件 · {kb} KB",
      en: "{entries} entries · {files} files · {kb} KB",
    },
    "v2.customLoc.useLang": { zh: "切换使用", en: "Use" },
    "v2.searchModal.showingTop": {
      zh: "当前显示最相关的前 {shown} 条（共命中 {total} 条）",
      en: "Showing top {shown} of {total} results",
    },
    "v2.searchModal.totalResults": { zh: "共命中 {total} 条", en: "{total} results" },
    "v2.searchModal.viewAll": { zh: "在站内搜索页查看全部", en: "Open full search page" },
    "v2.searchPage.summary": {
      zh: "全站共匹配到 {total} 条相关条目，可按下方类别进一步筛选。",
      en: "Found {total} matching records across all categories.",
    },
    "v2.searchPage.lead": {
      zh: "支持跨国家、法律、建筑、商品、科技、日志、事件与历史人物的完整站内检索与分类筛选。",
      en: "Search across countries, laws, buildings, goods, technologies, journals, events, and characters with full category filtering.",
    },
    "v2.searchPage.loadMore": {
      zh: "加载更多（剩余 {remaining} 条）",
      en: "Show more ({remaining} remaining)",
    },
    "v2.lightbox.title": { zh: "查看大图", en: "Image Preview" },
    "v2.lightbox.fit": { zh: "适应 / 1:1", en: "Fit / 1:1" },
    "v2.lightbox.zoomIn": { zh: "放大 (+)", en: "Zoom in (+)" },
    "v2.lightbox.zoomOut": { zh: "缩小 (-)", en: "Zoom out (-)" },
    "v2.lightbox.openOriginal": { zh: "新标签页打开原图", en: "Open original image" },
    "v2.lightbox.prev": { zh: "上一张", en: "Previous image" },
    "v2.lightbox.next": { zh: "下一张", en: "Next image" },
    "v2.lightbox.downloadPng": { zh: "下载 PNG", en: "Download PNG" },
    "v2.lightbox.downloadWebp": { zh: "下载 WebP", en: "Download WebP" },
    "v2.lightbox.downloadMp4": { zh: "下载 MP4", en: "Download MP4" },
    "v2.lightbox.downloading": { zh: "正在导出…", en: "Exporting…" },
    "v2.lightbox.play": { zh: "播放", en: "Play" },
    "v2.lightbox.pause": { zh: "暂停", en: "Pause" },
    "v2.lightbox.loop": { zh: "循环播放", en: "Loop playback" },
    "v2.lightbox.copyLink": { zh: "复制直链", en: "Copy direct link" },
    "v2.lightbox.relatedEntries": { zh: "关联条目：", en: "Related:" },
    "v2.nav.gallery": { zh: "美术画廊", en: "Art Gallery" },
    "v2.gallery.pageTitle": { zh: "美术画廊与壁纸馆", en: "Art Gallery & Wallpapers" },
    "v2.gallery.pageLead": {
      zh: "汇集 4K 加载屏壁纸、动态事件动画 MP4、主题与事件插画、历史人物肖像与陆海军立绘，支持无损 PNG / MP4 一键下载与数据库条目直达。",
      en: "Browse 4K loading screen wallpapers, animated event MP4 clips, concept illustrations, historical character portraits, and military unit artwork with lossless PNG/MP4 download.",
    },
    "v2.gallery.homeDesc": {
      zh: "浏览 4K 加载屏壁纸、130+ 动态事件动画 MP4、主题插画、历史人物肖像与陆海军立绘，支持无损 PNG/MP4 一键下载与关联事件直达。",
      en: "Browse 4K loading screens, 130+ animated event MP4 clips, illustrations, portraits, and military art with PNG/MP4 downloads and event links.",
    },
    "v2.gallery.filtersLabel": { zh: "画廊筛选器", en: "Gallery filters" },
    "v2.gallery.tab.loadingscreen": { zh: "加载屏壁纸", en: "Loading Screens" },
    "v2.gallery.tab.video": { zh: "动态事件动画 (MP4)", en: "Animated Events (MP4)" },
    "v2.gallery.tab.illustration": { zh: "主题与事件插画", en: "Illustrations" },
    "v2.gallery.tab.portrait": { zh: "历史人物肖像精选", en: "Historical Portraits" },
    "v2.gallery.tab.military": { zh: "陆军与海军立绘", en: "Army & Navy Art" },
    "v2.gallery.searchPlaceholder": {
      zh: "搜索画作名、DLC、关联事件或文件名…",
      en: "Search by name, DLC, linked event, or file key…",
    },
    "v2.gallery.filterDlc": { zh: "DLC / 扩展包", en: "DLC / Expansion" },
    "v2.gallery.allDlc": { zh: "全部扩展包", en: "All Expansions" },
    "v2.gallery.dlcBase": { zh: "本体", en: "Base Game" },
    "v2.gallery.filterVideoType": { zh: "动画类型", en: "Video Type" },
    "v2.gallery.filterSubCategory": { zh: "插画分类", en: "Artwork Category" },
    "v2.gallery.filterAspect": { zh: "画面比例", en: "Aspect Ratio" },
    "v2.gallery.filterBranch": { zh: "军种分类", en: "Military Branch" },
    "v2.gallery.allTypes": { zh: "全部类型", en: "All Types" },
    "v2.gallery.aspectAll": { zh: "全部比例", en: "All Ratios" },
    "v2.gallery.aspectLandscape": { zh: "横屏壁纸", en: "Landscape" },
    "v2.gallery.aspectPortrait": { zh: "竖版肖像", en: "Portrait" },
    "v2.gallery.aspectSquare": { zh: "方形画幅", en: "Square" },
    "v2.gallery.aspectBanner": { zh: "宽幅横条", en: "Wide Banner" },
    "v2.gallery.showingCount": { zh: "共 {count} 项", en: "{count} items" },
    "v2.gallery.empty": { zh: "未找到符合条件的美术作品。", en: "No matching artworks found." },
    "v2.gallery.videoPending": { zh: "视频转码待生成", en: "Video encoding pending" },
    "v2.gallery.viewProfile": { zh: "查看人物档案", en: "Character Profile" },
    "v2.gallery.viewUnitDetails": { zh: "查看兵种详情", en: "Unit Details" },
    "v2.gallery.loadMore": { zh: "加载更多（剩余 {remaining} 项）", en: "Load more ({remaining} remaining)" },
    "v2.gallery.branchArmy": { zh: "陆军", en: "Army" },
    "v2.gallery.branchNavy": { zh: "海军", en: "Navy" },
    "v2.gallery.militaryDefault": { zh: "通用文化", en: "Default" },
    "v2.gallery.openInGallery": { zh: "在美术画廊中查看", en: "View in Art Gallery" },
    "v2.gallery.previewEventMedia": { zh: "在媒体灯箱中预览", en: "Preview in Media Lightbox" },
    "v2.gallery.sub.eventVideo": { zh: "事件动态画", en: "Event Animation" },
    "v2.gallery.sub.menuVideo": { zh: "主菜单动态背景", en: "Main Menu Background" },
    "v2.gallery.sub.eventPicture": { zh: "事件静画", en: "Event Artwork" },
    "v2.gallery.sub.journal": { zh: "日志插画", en: "Journal Illustration" },
    "v2.gallery.sub.topIllus": { zh: "界面场景插画", en: "Panel Illustration" },
    "v2.gallery.sub.institutions": { zh: "机构插画", en: "Institution" },
    "v2.gallery.sub.musicPlayer": { zh: "音乐封面", en: "Music Cover" },
    "v2.gallery.sub.mobilization": { zh: "动员插画", en: "Mobilization" },
    "v2.gallery.sub.war": { zh: "战争插画", en: "Warfare" },
    "v2.gallery.sub.diplomaticPlays": { zh: "外交博弈插画", en: "Diplomatic Play" },
    "v2.gallery.sub.techTree": { zh: "科技树背景", en: "Tech Tree" },
    "v2.gallery.sub.militaryPanel": { zh: "军事面板插画", en: "Military Panel" },
    "v2.gallery.sub.government": { zh: "政府面板插画", en: "Government" },
    "v2.gallery.sub.treaties": { zh: "条约插画", en: "Treaties" },
    "v2.gallery.sub.vcMusic": { zh: "VC 专属音乐封面", en: "VC Music Cover" },
    "v2.gallery.copyrightNotice": {
      zh: "本馆收录的所有《Victoria 3》加载屏壁纸、动态事件动画、主题插画、人物肖像与军事立绘之版权均归 Paradox Interactive AB 所有（Mod 专属封面版权归其对应作者所有）。本站仅用于游戏资料百科鉴赏与非商业个人桌面壁纸学习参考。",
      en: "All Victoria 3 loading screens, animated event clips, concept illustrations, character portraits, and military unit artwork are the copyright of Paradox Interactive AB (mod-exclusive artwork belongs to its respective authors). Provided strictly for non-commercial encyclopedic reference and personal wallpaper appreciation.",
    },
    // ---- Milestone 4 Phase 1: Pure-Frontend .v3 Save Advisor ----
    "v2.save.topbarShort": { zh: "存档", en: "Save" },
    "v2.save.topbarLoadedAria": { zh: "当前已导入 .v3 存档：{tag}", en: "Active .v3 save: {tag}" },
    "v2.save.barAria": { zh: "当前存档状态栏", en: "Active save context" },
    "v2.save.dialogTitle": { zh: "本地 .v3 存档参谋", en: "Local .v3 Save Advisor" },
    "v2.save.dialogSubtitle": {
      zh: "100% 浏览器本地 Web Worker 解析 · 零文件上传",
      en: "100% browser-local Web Worker parsing · zero file uploads",
    },
    "v2.save.tabImport": { zh: "导入 .v3 存档", en: "Import .v3" },
    "v2.save.tabReport": { zh: "导入报告", en: "Import Report" },
    "v2.save.importButton": { zh: "导入 .v3 存档", en: "Import .v3 Save" },
    "v2.save.importReport": { zh: "导入报告", en: "Report" },
    "v2.save.changeSave": { zh: "重新导入其他 .v3 存档", en: "Import another .v3 save" },
    "v2.save.replaceSave": { zh: "更换存档", en: "Replace" },
    "v2.save.clearSave": { zh: "清除当前存档", en: "Clear save" },
    "v2.save.clearShort": { zh: "清除", en: "Clear" },
    "v2.save.chooseFile": { zh: "选择 .v3 文件", en: "Choose .v3 File" },
    "v2.save.dropTitle": {
      zh: "拖入《Victoria 3》(.v3) 存档文件，或点击从本地选择",
      en: "Drop a Victoria 3 (.v3) save file here, or choose from disk",
    },
    "v2.save.dropSubtitle": {
      zh: "支持文本存档（text / zip_text_all / zip_text_split）以及原版 1.15.3 默认二进制存档。pops、characters、history 等占体积冷块会在后台线程按大括号深度直接跳过。",
      en: "Supports text saves (text / zip_text_all / zip_text_split) and default Victoria 3 1.15.3 binary saves. Cold blocks (pops, characters, history) are streamed past in a background Web Worker.",
    },
    "v2.save.privacyNote": {
      zh: "仅在浏览器本地内存中解析，绝不上传至任何服务器",
      en: "Parsed locally in your browser only — never uploaded to any server",
    },
    "v2.save.stageReading": { zh: "正在读取本地 .v3 文件…", en: "Reading local .v3 file…" },
    "v2.save.stageExtracting": { zh: "正在后台线程解压存档容器…", en: "Decompressing save archive in Web Worker…" },
    "v2.save.stageParsing": { zh: "正在流式扫描 gamestate 并跳过冷块…", en: "Streaming gamestate and skipping cold blocks…" },
    "v2.save.stageFinalizing": { zh: "正在清洗生成局内快照…", en: "Building clean in-game snapshot…" },
    "v2.save.errBinaryTitle": {
      zh: "当前版本的默认二进制存档暂不支持直接解析",
      en: "Default binary save format is not supported for this game version",
    },
    "v2.save.errInvalidHeader": {
      zh: "无法识别该 .v3 存档文件头",
      en: "Unrecognized .v3 save file header",
    },
    "v2.save.errTooLarge": {
      zh: "存档文件超出浏览器本地内存上限",
      en: "Save file exceeds local browser memory limit",
    },
    "v2.save.errGeneric": {
      zh: "无法解析该 .v3 存档文件",
      en: "Unable to parse this .v3 save file",
    },
    "v2.save.binaryGuideTitle": {
      zh: "如何将存档另存为文本格式（零数据损耗）",
      en: "How to export a text-format .v3 save (zero-data-loss workaround)",
    },
    "v2.save.binaryGuideStep1": {
      zh: "打开 Documents/Paradox Interactive/Victoria 3/pdx_settings.txt，将 save_file_format 设为 zip_text_all（或 text）后进游戏重新保存。",
      en: "Open Documents/Paradox Interactive/Victoria 3/pdx_settings.txt and set save_file_format to zip_text_all (or text), then re-save in game.",
    },
    "v2.save.binaryGuideStep2": {
      zh: "或在 Steam 启动选项中加入 -debug_mode 进游戏保存一次，调试模式保存的存档会自动以可读文本格式写入。",
      en: "Or launch Victoria 3 with -debug_mode, load your campaign, and save once — debug saves are automatically written in readable text format.",
    },
    "v2.save.binaryGuideStep3": {
      zh: "提示：Victoria 3 1.15.3 默认二进制存档已支持直接读取；更高版本的二进制存档将在 Phase 2 通过 WASM 接入。",
      en: "Tip: Default binary saves from Victoria 3 1.15.3 are supported directly; newer binary versions will be supported via WASM in Phase 2.",
    },
    "v2.save.pathHintTitle": {
      zh: "《Victoria 3》本地存档目录在哪？",
      en: "Where are Victoria 3 save files stored?",
    },
    "v2.save.pathHintDesc": {
      zh: "文本存档（zip_text_all / text）可额外读取真实市场价格与军事编队摘要；1.15.3 默认二进制存档亦可直接拖入使用。",
      en: "Text saves (zip_text_all / text) also unlock live market prices and military formation summaries. 1.15.3 default binary saves work out of the box.",
    },
    "v2.save.modDetectedTitle": {
      zh: "检测到对应 Mod 子站：{site}",
      en: "Mod subsite detected: {site}",
    },
    "v2.save.modDetectedDesc": {
      zh: "建议切换至对应 Mod 资料库以匹配专属建筑、公司与地域定义；当前已导入的存档会自动随您保留至新子站。",
      en: "Switch to the matching database edition for accurate Mod buildings, companies, and state definitions. Your imported save stays active across subsites.",
    },
    "v2.save.switchModSubsite": { zh: "前往 {site} 子站", en: "Switch to {site}" },
    "v2.save.kpiDate": { zh: "局内日期", en: "In-Game Date" },
    "v2.save.kpiVersion": { zh: "游戏版本", en: "Game Version" },
    "v2.save.kpiParseTime": { zh: "解析耗时", en: "Parse Time" },
    "v2.save.kpiCountries": { zh: "国家 / 地区", en: "Countries / States" },
    "v2.save.kpiBuildings": { zh: "建筑 / 公司", en: "Buildings / Companies" },
    "v2.save.kpiSize": { zh: "文件 / 解压体积", en: "File / Gamestate" },
    "v2.save.activeCountry": { zh: "当前观察国家", en: "Observed Country" },
    "v2.save.switchCountry": { zh: "切换观察国家（含同局 AI 国家）", en: "Switch observed country" },
    "v2.save.playerTag": { zh: "玩家", en: "Player" },
    "v2.save.stateCountShort": { zh: "{count} 州", en: "{count} states" },
    "v2.save.statStates": { zh: "拥有地区：{count}", en: "Owned states: {count}" },
    "v2.save.statTechs": { zh: "已解锁科技：{count}", en: "Technologies: {count}" },
    "v2.save.statLaws": { zh: "现行法律：{count}", en: "Active laws: {count}" },
    "v2.save.statCompanies": { zh: "已成立公司：{count}", en: "Companies: {count}" },
    "v2.save.statMilitary": {
      zh: "陆军编队：{armies} · 舰队：{fleets}",
      en: "Armies: {armies} · Fleets: {fleets}",
    },
    "v2.save.reportMetaTitle": {
      zh: "解析诊断（{mode} · 已跳过 {skipped} 个冷块）",
      en: "Parser Diagnostics ({mode} · {skipped} cold blocks skipped)",
    },
    "v2.save.unknownEntitiesCount": {
      zh: "以下未知或 Mod 词条已宽松跳过（共 {count} 项）：",
      en: "Unknown / Mod entries safely skipped ({count}):",
    },
    "v2.save.noUnknownEntities": {
      zh: "当前已映射词条全部匹配本地资料库定义。",
      en: "All mapped entries match the currently loaded database definitions.",
    },
    "v2.save.settingsDesc": {
      zh: "在浏览器本地 Web Worker 中解析《Victoria 3》(.v3) 存档，为公司求解器、产业链规划器、整合时间计算器与地域统计一键灌入当前局内上下文。数据仅保存于本地 IndexedDB。",
      en: "Import a Victoria 3 (.v3) save locally in a Web Worker to prefill Company Solver, Industry Planner, Incorporation Calculator, and State Statistics. Saved only in your browser IndexedDB.",
    },
    "v2.save.toolEmptyTitle": { zh: "局内存档参谋模式", en: "In-Game Save Advisor Mode" },
    "v2.save.toolEmptyDesc": {
      zh: "导入本地 .v3 存档后，可一键将当前局的疆域、科技、公司与存量建筑带入本工具。",
      en: "Load a local .v3 save to prefill this tool with your campaign's states, technologies, companies, and buildings.",
    },
    "v2.save.toolReadyTitle": {
      zh: "当前存档：{tag}（{date}）",
      en: "Active Save: {tag} ({date})",
    },
    "v2.save.restoreStatic": { zh: "恢复静态方案", en: "Restore Static" },
    "v2.save.solverSummary": {
      zh: "{states} 个州 · {techs} 项科技 · 已成立 {used}/{total} 家公司（余约 {free} 槽位）",
      en: "{states} states · {techs} techs · {used}/{total} companies ({free} free slots est.)",
    },
    "v2.save.applyToSolver": { zh: "从当前存档导入", en: "Import Save to Solver" },
    "v2.save.solverApplied": {
      zh: "已带入 {tag}：{states} 个核心州、{companies} 家已有公司、估算 {slots} 槽位（已解锁 {techs} 项科技）。",
      en: "Applied {tag}: {states} states, {companies} existing companies, {slots} total slots est. ({techs} unlocked techs).",
    },
    "v2.save.plannerSummary": {
      zh: "{buildings} 项建筑 · {states} 个州 · {companies} 家公司 · {prices}",
      en: "{buildings} buildings · {states} states · {companies} companies · {prices}",
    },
    "v2.save.livePricesYes": { zh: "已含真实市场物价", en: "live market prices" },
    "v2.save.livePricesNo": { zh: "使用基准物价", en: "baseline prices" },
    "v2.save.plannerScopeState": { zh: "选择要导入的目标州", en: "Target save state" },
    "v2.save.plannerAllStates": { zh: "全部拥有州（{count}）", en: "All owned states ({count})" },
    "v2.save.applyToPlanner": { zh: "从当前存档导入", en: "Import Save to Planner" },
    "v2.save.plannerApplied": {
      zh: "已为 {tag} 导入 {states} 个州的 {entries} 行建筑配置（跳过 {excluded} 项不兼容或 Mod 建筑）。",
      en: "Imported {entries} building rows ({excluded} excluded) across {states} states for {tag}.",
    },
    "v2.save.incSummary": {
      zh: "共拥有 {owned} 个州（已整合 {inc} · 未整合 {uninc}）",
      en: "{owned} owned states ({inc} incorporated · {uninc} unincorporated)",
    },
    "v2.save.applyToInc": { zh: "带入当前存档疆域", en: "Import Save Territory" },
    "v2.save.incApplied": {
      zh: "已将 {tag} 及其当前 {owned} 个拥有州带入整合时间计算器。",
      en: "Loaded {tag} with {owned} current states into the Incorporation Calculator.",
    },
    "v2.save.statsSummary": {
      zh: "当前疆域共 {states} 个陆地州（跳过 {unknown} 项未知州）",
      en: "{states} land states in current borders ({unknown} unknown skipped)",
    },
    "v2.save.applyToStats": { zh: "带入当前存档疆域", en: "Import Save Territory" },
    "v2.save.statsApplied": {
      zh: "已为 {tag} 带入当前疆域内的 {states} 个拥有州。",
      en: "Loaded {states} owned states for {tag}.",
    },
    "v2.save.globalDropTitle": {
      zh: "松手立即在浏览器本地解析该 .v3 存档",
      en: "Drop .v3 save file to analyze locally",
    },
    "v2.save.confirmClear": { zh: "确认清除", en: "Confirm Clear" },
    "v2.save.searchCountry": { zh: "搜索 TAG 或国名…", en: "Filter TAG / name…" },
    "v2.save.auditLoading": {
      zh: "正在加载资料库分片以核对词条定义…",
      en: "Cross-checking save entries against database definitions…",
    },
    "v2.save.solverUnknownCompanies": {
      zh: "已跳过 {count} 家未知或 Mod 专属公司：{list}",
      en: "Skipped {count} unknown/Mod companies: {list}",
    },
    "v2.save.solverPickBuildingsHint": {
      zh: "下一步：请在下方勾选目标建筑行业后点击“开始求解”。",
      en: "Next: select target industries below and click Solve to compute optimal combinations.",
    },
    "v2.save.reasonUnknownBuilding": { zh: "未知 / Mod 建筑", en: "Unknown / Mod building" },
    "v2.save.reasonMissingPms": { zh: "缺少生产方式列表", en: "Missing PM list" },
    "v2.save.reasonIncompatiblePms": { zh: "生产方式不兼容", en: "Incompatible PMs" },
    "v2.save.plannerExcludedToggle": {
      zh: "展开查看被跳过的 {count} 栋存档建筑明细",
      en: "View {count} excluded save buildings",
    },
    "v2.save.nonProductiveSummary": {
      zh: "另有 {count} 项非生产性奇观或公司总部建筑已自动忽略（不影响经济计算）",
      en: "Ignored {count} non-productive monuments / company HQs (no economic impact)",
    },
    "v2.save.reasonNonProductive": { zh: "奇观 / 公司总部", en: "Monument / Company HQ" },
    "v2.save.solverTechAllReady": {
      zh: "存档科技体检：该方案全部 {count} 家公司的前置科技均已解锁。",
      en: "Save Tech Check: all {count} companies in this plan have required technologies unlocked.",
    },
    "v2.save.solverTechGaps": {
      zh: "存档科技体检（{ready}/{total} 家已满足）：",
      en: "Save Tech Check ({ready}/{total} ready):",
    },
    "v2.save.plannerDeltaTitle": { zh: "相对存档基线差量：", en: "vs. Save Baseline:" },
    "v2.save.deltaGdp": { zh: "Δ 年化 GDP", en: "Δ GDP" },
    "v2.save.deltaEmp": { zh: "Δ 岗位", en: "Δ Jobs" },
    "v2.save.deltaWeeklyNet": { zh: "Δ 周净产值", en: "Δ Weekly Net" },
    "v2.save.resetSaveBuildings": { zh: "还原存档建筑", en: "Reset Save Buildings" },
    "v2.save.techSimSummary": {
      zh: "已解锁 {unlocked}/{total} 项科技（跳过 {unknown} 项未知科技）",
      en: "{unlocked}/{total} technologies unlocked ({unknown} unknown skipped)",
    },
    "v2.save.techSimApplied": {
      zh: "已为 {tag} 导入 {unlocked} 项已解锁科技至科技模拟器。",
      en: "Loaded {unlocked} unlocked technologies for {tag} into Tech Simulator.",
    },
    "v2.save.applyToTechSim": { zh: "带入存档科技树", en: "Import Save Tech Tree" },
    "v2.save.historyTitle": {
      zh: "最近存档槽（{count}/{max}）",
      en: "Recent Save Slots ({count}/{max})",
    },
    "v2.save.historyActive": { zh: "当前", en: "Active" },
    "v2.save.historySwitch": { zh: "切换", en: "Load" },
    "v2.save.historyDelete": { zh: "移除该存档槽", en: "Remove slot" },
    "v2.save.compareTitle": {
      zh: "跨年份对比 {tag}（对照存档槽）：",
      en: "Compare {tag} against slot:",
    },
    "v2.save.compareSelect": { zh: "选择对比基准存档槽", en: "Baseline save slot" },
    "v2.save.compareDateSpan": { zh: "年份跨度", en: "Span" },
    "v2.save.compareStates": { zh: "Δ 拥有州", en: "Δ States" },
    "v2.save.compareTechs": { zh: "Δ 科技", en: "Δ Techs" },
    "v2.save.compareCompanies": { zh: "Δ 公司", en: "Δ Companies" },
    "v2.save.compareBuildingLvls": { zh: "Δ 建筑总级", en: "Δ Building Levels" },
    "v2.save.warnMultiplePlayers": {
      zh: "检测到多个玩家记录，您可随时在顶部状态栏切换当前观察国家。",
      en: "Multiple player records detected; you can switch the active country in the status bar.",
    },
    "v2.save.warnMissingCountries": {
      zh: "文本存档中未找到 country_manager 区块。",
      en: "Missing country_manager block in text save.",
    },
    "v2.save.warnMissingStates": {
      zh: "文本存档中未找到 states 区块。",
      en: "Missing states block in text save.",
    },
    "v2.save.warnUnknownMarkets": {
      zh: "有 {count} 个国家未显式记录所属市场引用。",
      en: "{count} countries have no explicit market reference.",
    },
    "v2.save.warnUnknownIncorporation": {
      zh: "有 {count} 个地区省略了显式整合进度（通常为未整合地区）。",
      en: "{count} states omit explicit incorporation progress (typically unincorporated).",
    },
    "v2.save.warnBinaryNoPrices": {
      zh: "1.15.3 二进制解析暂不含实时市场物价，产业链规划器价格偏移默认保持 0% 基准价。",
      en: "Binary 1.15.3 reader does not decode live market prices; market price offsets default to 0%.",
    },
    "v2.save.composerSummary": {
      zh: "{known} 家已知现存公司（跳过 {unknown} 家未知或 Mod 公司）",
      en: "{known} known active companies ({unknown} unknown/Mod skipped)",
    },
    "v2.save.composerApplied": {
      zh: "已将 {tag} 现有的 {count} 家公司载入公司组合器总账。",
      en: "Loaded {count} existing companies for {tag} into Company Composer.",
    },
    "v2.save.applyToComposer": { zh: "载入当前已有公司", en: "Import Active Companies" },
    // Military Phase 2 (Composers, Tactics, Combat Width, General Military)
    "board.military.p2.topic.armyComposer": { zh: "陆军配编器", en: "Army Composer" },
    "board.military.p2.topic.navyComposer": { zh: "舰队配船器", en: "Fleet Composer" },
    "board.military.p2.topic.tactics": { zh: "命令与战况", en: "Orders & Battle Conditions" },
    "board.military.p2.action.addToFleet": { zh: "加入配船器", en: "Add to Fleet Composer" },
    "board.military.p2.jumpToSummary": { zh: "跳转汇总", en: "Jump to Summary" },
    "board.military.p2.eraLabel": { zh: "时代", en: "Era" },
    "board.military.p2.eraOption": { zh: "时代 {n}", en: "Era {n}" },
    "board.military.p2.remove": { zh: "移除", en: "Remove" },
    "board.military.p2.colGood": { zh: "商品", en: "Good" },
    "board.military.p2.colQty": { zh: "周耗量", en: "Qty/wk" },
    "board.military.p2.colCost": { zh: "基准费 £", en: "Base £" },
    "board.military.p2.prestigeSupply": { zh: "名贵商品占比", en: "Prestige Military Goods Share" },
    "board.military.p2.veterancyLevel": { zh: "经验等级档位（0–4）", en: "Veterancy Tier (0–4)" },
    "board.military.p2.sendToPlanner": { zh: "一键送入产业链规划器配平军工", en: "Send Demand to Industry Planner" },
    "board.military.p2.navy.rosterTitle": { zh: "舰队编制与改装配置", en: "Fleet Roster & Refit Configuration" },
    "board.military.p2.navy.rosterHint": { zh: "配置舰型、数量、按时代一键套用中档或顶配改装，并可展开单舰微调槽位。", en: "Configure ship classes, counts, era refit tiers, and individual modification slots." },
    "board.military.p2.navy.applyMedium": { zh: "套用时代中档", en: "Apply Era Medium" },
    "board.military.p2.navy.applyMax": { zh: "套用时代顶配", en: "Apply Era Max" },
    "board.military.p2.navy.selectShip": { zh: "选择舰型", en: "Select Ship Class" },
    "board.military.p2.navy.addShip": { zh: "添加舰船", en: "Add Ship" },
    "board.military.p2.navy.emptyFleet": { zh: "舰队尚未配置舰船，请在上方添加舰型。", en: "No ships in fleet yet. Add a ship class above." },
    "board.military.p2.navy.shortScreen": { zh: "屏卫", en: "Scr" },
    "board.military.p2.navy.shortVuln": { zh: "脆弱", en: "Vuln" },
    "board.military.p2.navy.shortSpeed": { zh: "移速", en: "Spd" },
    "board.military.p2.navy.refitBtn": { zh: "改装", en: "Refit" },
    "board.military.p2.navy.envTitle": { zh: "任务海域、经验等级与后勤参数", en: "Mission Environment, Veterancy & Logistics" },
    "board.military.p2.navy.coldSeaLabel": { zh: "寒冷海域档位（1.15 季节机制）", en: "Cold Sea Region (1.15 NSeasons)" },
    "board.military.p2.navy.coldNone": { zh: "正常海域（0%）", en: "Normal (0%)" },
    "board.military.p2.navy.coldModerate": { zh: "中度寒冷（补给 +33% / 移速 -50%）", en: "Moderate (+33% Supply / -50% Spd)" },
    "board.military.p2.navy.coldSevere": { zh: "重度寒冷（补给 +66% / 移速 -95%）", en: "Severe (+66% Supply / -95% Spd)" },
    "board.military.p2.navy.postureLabel": { zh: "部署状态与任务海域数", en: "Deployment & Mission Scope" },
    "board.military.p2.navy.atSea": { zh: "出海执勤（100% 维护）", en: "At Sea (100% Upkeep)" },
    "board.military.p2.navy.docked": { zh: "驻港停泊（维护 -80%）", en: "Docked (-80% Upkeep)" },
    "board.military.p2.navy.seaRegions": { zh: "覆盖海域数", en: "Sea Regions" },
    "board.military.p2.navy.supplyFulfillment": { zh: "补给船供给率", en: "Supply Ship Fulfillment" },
    "board.military.p2.navy.summaryTitle": { zh: "舰队实时体检与后勤汇总", en: "Fleet Telemetry & Diagnostics" },
    "board.military.p2.navy.shipsUnit": { zh: "艘", en: "Ships" },
    "board.military.p2.navy.sailorsUnit": { zh: "名水手", en: "Sailors" },
    "board.military.p2.navy.alertCritScreenTitle": { zh: "高危预警：主力舰暴露于鱼雷艇穿透集火", en: "Critical: Capital Ships Exposed to Torpedo Focus Fire" },
    "board.military.p2.navy.alertCritScreenDesc": { zh: "当前屏卫覆盖比 {ratio}% 低于 25% 破交暴露阈值，未受屏卫舰船最多承受 +{extra}% 额外脆弱性伤害。", en: "Screening ratio {ratio}% is below the 25% raiding exposure threshold. Unscreened ships suffer up to +{extra}% vulnerability damage." },
    "board.military.p2.navy.alertLowScreenTitle": { zh: "屏卫覆盖不足", en: "Under-Screened Fleet" },
    "board.military.p2.navy.alertLowScreenDesc": { zh: "当前屏卫仅覆盖总脆弱性的 {ratio}%（{scr} / {vuln}），建议增补轻巡洋舰或驱逐舰至 100%。", en: "Screening covers {ratio}% of total vulnerability ({scr} / {vuln}). Add light cruisers or destroyers to reach 100%." },
    "board.military.p2.navy.alertSafeScreenTitle": { zh: "屏卫满覆盖（≥ 100%）", en: "Full Screening Coverage (≥ 100%)" },
    "board.military.p2.navy.alertSafeScreenDesc": { zh: "屏卫比 {ratio}%（{scr} / {vuln}），可分流高达 90% 指向高脆弱性主力舰的火力。", en: "Ratio {ratio}% ({scr} / {vuln}). Up to 90% of attacks on high-vulnerability ships are diverted." },
    "board.military.p2.navy.alertSupply95": { zh: "低于 95% 补给安全红线", en: "Below 95% Supply Safety Redline" },
    "board.military.p2.navy.alertSupplyCrit": { zh: "严重补给短缺（< 25% 触发组织度惩罚）", en: "Critical Supply Shortage (< 25% Organization Penalty)" },
    "board.military.p2.navy.alertSupplyDesc": { zh: "当前补给供给率为 {pct}%。请保持 ≥ 95% 补给船（基准 {need} 艘 / 补员 {rep} 艘）以避免损耗与组织度下滑。", en: "Current supply fulfillment is {pct}%. Maintain ≥ 95% supply ships ({need} baseline / {rep} replenish) to prevent attrition & organization decay." },
    "board.military.p2.navy.kpiPowerProj": { zh: "总投射力量", en: "Power Projection" },
    "board.military.p2.navy.kpiBlockade": { zh: "总封锁强度", en: "Blockade Strength" },
    "board.military.p2.navy.kpiSpeed": { zh: "木桶移速", en: "Bottleneck Speed" },
    "board.military.p2.navy.kpiSupplyShips": { zh: "补给船需求", en: "Supply Ships Needed" },
    "board.military.p2.navy.replenishHint": { zh: "补给回充 {n} 艘 · 需 {pts} 点补给", en: "Replenish: {n} · {pts} pts" },
    "board.military.p2.navy.kpiNavalAdmin": { zh: "海军部门水手池", en: "Naval Admin Pool" },
    "board.military.p2.navy.kpiTransport": { zh: "跨海运力", en: "Amphibious Lift" },
    "board.military.p2.navy.transportSub": { zh: "普通营 / 海军陆战队", en: "Regular Battalions / Marines" },
    "board.military.p2.navy.kpiDetection": { zh: "平均侦察 / 可见度", en: "Avg Detection / Visibility" },
    "board.military.p2.navy.subExposureHint": { zh: "反潜发现 {spot}% · 被侦测 {exp}%", en: "Sub Spot {spot}% · Exposed {exp}%" },
    "board.military.p2.navy.kpiWeeklyUpkeep": { zh: "每周军需维护费", en: "Weekly Goods Upkeep" },
    "board.military.p2.navy.buildCostHint": { zh: "造舰总货值 £{cost}", en: "Build: £{cost}" },
    "board.military.p2.navy.upkeepGoodsTitle": { zh: "每周维护与舰队军需账单", en: "Weekly Upkeep & Materiel Bill" },
    "board.military.p2.army.rosterTitle": { zh: "陆军编制（常备与征召配比）", en: "Army Composition (Regulars & Conscripts)" },
    "board.military.p2.army.rosterHint": { zh: "保持步兵与海军陆战队合计占比 ≥ 50%，否则触发特殊兵种组织度惩罚（超出比例 × -50）。", en: "Keep Infantry + Marines ≥ 50% of total battalions to avoid the Special Units organization penalty (-50× excess ratio)." },
    "board.military.p2.army.selectUnit": { zh: "选择陆军兵种", en: "Select Combat Unit" },
    "board.military.p2.army.addUnit": { zh: "添加兵种", en: "Add Unit" },
    "board.military.p2.army.emptyArmy": { zh: "尚未添加任何营，请在上方选择兵种。", en: "No battalions added yet. Select a unit type above." },
    "board.military.p2.army.regulars": { zh: "常备", en: "Regular" },
    "board.military.p2.army.conscripts": { zh: "征召", en: "Conscript" },
    "board.military.p2.army.mobTitle": { zh: "动员选项配置", en: "Mobilization Options" },
    "board.military.p2.army.mobHint": { zh: "点击开关各项动员选项；点击右侧闪电图标可模拟动员期间中途开关产生的组织度与士气惩罚。", en: "Click to enable options. Use the mid-war toggle badge to simulate organization/morale shock when switching while mobilized." },
    "board.military.p2.army.simMidWarTip": { zh: "模拟战时中途开关惩罚", en: "Simulate mid-war toggle penalty" },
    "board.military.p2.army.modifiersTitle": { zh: "经验等级、名贵商品与作战情境", en: "Veterancy, Prestige Supply & Combat Context" },
    "board.military.p2.army.landingMode": { zh: "两栖登陆情境", en: "Naval Invasion / Amphibious Landing" },
    "board.military.p2.army.landFront": { zh: "陆地前线", en: "Land Front" },
    "board.military.p2.army.amphibious": { zh: "两栖登陆（非陆战队 -25%）", en: "Naval Invasion (-25% Non-Marines)" },
    "board.military.p2.army.summaryTitle": { zh: "陆军编制体检与军需账单", en: "Army Diagnostics & Logistics Bill" },
    "board.military.p2.army.battalionsUnit": { zh: "营", en: "Battalions" },
    "board.military.p2.army.alertInfantryTitle": { zh: "步兵占比低于 50% 组织度红线", en: "Infantry Ratio Below 50% Redline" },
    "board.military.p2.army.alertInfantryDesc": { zh: "当前步兵与陆战队占比 {inf}%，目标组织度扣减 {pen} 降至 {org}%（低组织度攻防惩罚 {cpen}%）。", en: "Infantry + Marines share is {inf}%. Target Organization drops by {pen} to {org}% (combat penalty {cpen}%)." },
    "board.military.p2.army.alertInfantryOk": { zh: "兵种配比健康（目标组织度 100%）", en: "Balanced Composition (Target Org 100%)" },
    "board.military.p2.army.ratioBreakdown": { zh: "步兵/陆战队 {inf}% · 炮兵 {art}% · 骑兵 {cav}%", en: "Infantry/Marines {inf}% · Artillery {art}% · Cavalry {cav}%" },
    "board.military.p2.army.alertLandingTitle": { zh: "两栖登陆惩罚生效", en: "Amphibious Landing Penalty Active" },
    "board.military.p2.army.alertLandingDesc": { zh: "全军平均登陆效率修正为 {pen}%。替换普通营为海军陆战队（当前 {marines} 营）可豁免 -25% 登陆惩罚。", en: "Average landing efficiency modifier is {pen}%. Substitute Marines ({marines} currently) to eliminate the -25% penalty." },
    "board.military.p2.army.alertToggleTitle": { zh: "战时中途开关动员选项冲击", en: "Mid-War Mobilization Toggle Shock" },
    "board.military.p2.army.alertToggleDesc": { zh: "在动员度 ≥ 50% 时切换 {n} 项选项，将导致组织度 {org}%、士气 {mor}%。", en: "Toggling {n} option(s) while ≥50% mobilized inflicts Organization {org}% and Morale {mor}%." },
    "board.military.p2.army.kpiOffDef": { zh: "有效均攻 / 均防", en: "Avg Offense / Defense" },
    "board.military.p2.army.kpiTargetOrg": { zh: "目标组织度", en: "Target Organization" },
    "board.military.p2.army.conscriptShare": { zh: "征召占比 {pct}%", en: "Conscripts: {pct}%" },
    "board.military.p2.army.kpiKillRecovery": { zh: "1.15 击杀率 vs 康复率", en: "1.15 Kill vs Recovery Rate" },
    "board.military.p2.army.casualtyPer1k": { zh: "每千伤亡：{kia} 阵亡 · {rec} 归队 · {dmin}–{dmax} 受扶养人口", en: "Per 1k: {kia} KIA · {rec} Rec · {dmin}–{dmax} Dep." },
    "board.military.p2.army.kpiBudget": { zh: "和平 vs 动员周军费", en: "Peace vs Mobilized Cost" },
    "board.military.p2.army.warExtraCost": { zh: "战时增支 +£{delta}/周", en: "War Surge: +£{delta}/wk" },
    "board.military.p2.army.goodsBillTitle": { zh: "和平与动员期军需商品对比", en: "Peace vs Mobilized Goods Consumption" },
    "board.military.p2.army.colPeace": { zh: "和平", en: "Peace" },
    "board.military.p2.army.colWar": { zh: "动员", en: "Mobilized" },
    "board.military.p2.tactics.cwTitle": { zh: "战场宽度迷你速算器（原版 command_values.txt）", en: "Combat Width Mini-Calculator (command_values.txt)" },
    "board.military.p2.tactics.cwFormula": { zh: "基础宽度 = ceil((5 + 0.5 × 基础设施) × 地形乘数)，扣减前线分散，陆战占优方最高触发 3 倍超宽上限。", en: "Base Width = ceil((5 + 0.5 × Infrastructure) × Terrain Multiplier), minus front dispersion, up to 3× numeric advantage on land fronts." },
    "board.military.p2.tactics.terrain": { zh: "省份地形", en: "Province Terrain" },
    "board.military.p2.tactics.infra": { zh: "州基础设施", en: "State Infrastructure" },
    "board.military.p2.tactics.ownBat": { zh: "我方前线总营数", en: "Own Front Battalions" },
    "board.military.p2.tactics.enemyBat": { zh: "敌方前线总营数", en: "Enemy Front Battalions" },
    "board.military.p2.tactics.frontLen": { zh: "前线长度（省份数）", en: "Front Length (Provinces)" },
    "board.military.p2.tactics.battleFlags": { zh: "战场条件", en: "Battle Context" },
    "board.military.p2.tactics.navalInvasion": { zh: "两栖登陆战", en: "Naval Invasion" },
    "board.military.p2.tactics.hasGeneral": { zh: "有将领指挥", en: "General Present" },
    "board.military.p2.tactics.cwBase": { zh: "基建×地形基础宽度", en: "Terrain × Infra Width" },
    "board.military.p2.tactics.cwDispersion": { zh: "前线分散最大扣减", en: "Max Front Dispersion" },
    "board.military.p2.tactics.cwAdvCap": { zh: "人数优势超宽倍率上限", en: "Numeric Adv. Max Mult" },
    "board.military.p2.tactics.cwNoAdvInv": { zh: "登陆战不触发人数超宽", en: "Disabled in Naval Invasion" },
    "board.military.p2.tactics.cwAdvMax": { zh: "硬上限 ×3.00", en: "Hard cap ×3.00" },
    "board.military.p2.tactics.cwFinalRange": { zh: "最终参战营数区间", en: "Engaged Battalions Range" },
    "board.military.p2.tactics.cwFinalSub": { zh: "单场战斗随机抽取的最小–最大营数", en: "Min – Max rolled battle size" },
    "board.military.p2.tactics.landCondTitle": { zh: "陆战作战条件抽卡概率模拟器", en: "Land Battle Condition Draw Probability" },
    "board.military.p2.tactics.landCondHint": { zh: "结合上方所选地形、将领命令与将领特质，实时计算开战初始各项作战条件的精确抽卡概率。", en: "Combines selected terrain (synced with calculator above), commander order, and commander traits to calculate exact initial roll odds." },
    "board.military.p2.tactics.side": { zh: "作战立场", en: "Battle Role" },
    "board.military.p2.tactics.attacker": { zh: "进攻方（推进）", en: "Advancing (Attacker)" },
    "board.military.p2.tactics.defender": { zh: "防守方（防御）", en: "Defending (Defender)" },
    "board.military.p2.tactics.order": { zh: "将领命令", en: "Commander Order" },
    "board.military.p2.tactics.guerillaMode": { zh: "游击战模式", en: "Guerilla War" },
    "board.military.p2.tactics.traits": { zh: "影响战况权重的将领特质", en: "Commander Traits Affecting Conditions" },
    "board.military.p2.tactics.ineligible": { zh: "不满足条件", en: "Ineligible" },
    "board.military.p2.tactics.instantTitle": { zh: "兵力阈值即时切换战况（不参与初始抽卡）", en: "Instant-Switch Battle Conditions (Manpower Thresholds)" },
    "board.military.p2.tactics.ordersTableTitle": { zh: "陆军将领命令全表", en: "Commander Orders Reference" },
    "board.military.p2.tactics.colOrder": { zh: "命令", en: "Order" },
    "board.military.p2.tactics.colBehavior": { zh: "行动类型", en: "Behavior" },
    "board.military.p2.tactics.colModifiers": { zh: "修正效果", en: "Command Modifiers" },
    "board.military.p2.tactics.colReqTraits": { zh: "前置特质", en: "Required Traits" },
    "board.military.p2.tactics.scriptTrigger": { zh: "脚本触发条件", en: "Script Trigger" },
    "board.military.p2.tactics.navalCondTitle": { zh: "海战作战条件抽卡概率模拟器", en: "Naval Battle Condition Probability Simulator" },
    "board.military.p2.tactics.navalCondHint": { zh: "选择当前海域气候灾害状态，实时测算 7 项海战条件的抽取概率及周期性船体/船员损伤。", en: "Select the active sea region weather condition to calculate exact roll odds and periodic storm hull/crew damage." },
    "board.military.p2.tactics.stormDmg": { zh: "周期灾害损伤：船体 {h} / 船员 {c}（每 {p} 刻）", en: "Storm Damage: Hull {h} / Crew {c} (every {p}t)" },
    "board.military.p2.tactics.navalMissionsTitle": { zh: "1.15 海军任务与核心属性依赖", en: "1.15 Naval Missions & Attribute Dependencies" },
    "board.military.p2.tactics.colMission": { zh: "海军任务", en: "Mission" },
    "board.military.p2.tactics.colDeps": { zh: "核心属性依赖", en: "Key Attribute Dependencies" },
    "board.military.p2.tactics.colExp": { zh: "周经验", en: "Exp/wk" },
    "board.military.p2.tactics.fortTitle": { zh: "海峡控制与海防要塞规则", en: "Strait Control & Naval Fortification Rules" },
    "board.military.p2.tactics.fortRuleDesc": { zh: "沿海地区可建造海防要塞（基础最高 5 级）。启用后提供海峡通行控制权，增强近海海战与抗登陆防御，并大幅提升抗炮击与抗封锁能力。", en: "Coastal states can build Naval Fortifications (up to base max level 5). Active fortifications grant strait passage control, boost naval battle and landing defense, and resist port bombardment and blockade." },
    "board.military.p2.tactics.seaNormal": { zh: "常规海域", en: "Standard Sea" },
    "board.military.p2.tactics.seaCalm": { zh: "风平浪静", en: "Calm Waters" },
    "board.military.p2.tactics.seaWinds": { zh: "强风", en: "Strong Winds" },
    "board.military.p2.tactics.seaFog": { zh: "浓雾", en: "Fog" },
    "board.military.p2.tactics.seaRough": { zh: "汹涌", en: "Rough Waters" },
    "board.military.p2.tactics.seaStorm": { zh: "热带风暴", en: "Tropical Storm" },
    "board.military.p2.tactics.seaCyclone": { zh: "气旋", en: "Cyclone" },
    "board.military.p2.tactics.seaIce": { zh: "浮冰", en: "Sea Ice" },
    "board.military.p2.general.defenseTitle": { zh: "军工公司与名贵商品", en: "Defense Industry Companies & Prestige Military Goods" },
    "board.military.p2.general.prestigeRule": { zh: "军队消耗的名贵商品占比按 0%–100% 线性缩放：陆军满额获 +{aOff}% 进攻、+{aDef}% 防御、+{aMor}% 士气恢复；海军满额获 +{nHull}% 船体伤害、+{nCrew}% 船员伤害、+{nArm}% 护甲。", en: "Prestige goods supplied to armed forces scale linearly from 0% to 100% input share: Army gains up to +{aOff}% Offense, +{aDef}% Defense, +{aMor}% Morale Recovery; Navy gains up to +{nHull}% Hull Damage, +{nCrew}% Crew Damage, +{nArm}% Armor." },
    "board.military.p2.general.prestigeGoodsLabel": { zh: "名贵商品", en: "Prestige Military Goods" },
    "board.military.p2.general.defenseCompaniesLabel": { zh: "军工相关公司", en: "Defense Industry Companies" },
    "board.military.p2.general.vetTitle": { zh: "海陆 5 档经验等级与换装稀释规则", en: "5-Tier Army & Navy Veterancy & Upgrade Dilution Rules" },
    "board.military.p2.general.dilutionTitle": { zh: "换装速率、重整惩罚与水手经验衰减", en: "Upgrade Pace, Readjustment & Crew Experience Decay" },
    "board.military.p2.general.dilutionDesc": { zh: "动员陆军每周最多换装 {armyUp}% 营（舰队 {navyUp}%）。补充新兵与换装会按比例稀释经验等级，并触发换装重整惩罚（重度 -80% / 轻度 -20%）。舰队非执勤时船员经验等级每周衰减 {decay}%（最少 -{minDec}，经验上限 {cap}）。", en: "Mobilized armies upgrade up to {armyUp}% of battalions/week (fleets {navyUp}%/week). Re-equipping/replacements dilute battalion experience proportionally and trigger PM readjustment (-80% major / -20% minor). Ship crews decay by {decay}%/week (min -{minDec}) when idle off-mission (max cap {cap} XP)." },
    "board.military.p2.general.armyVetTable": { zh: "陆军 5 档经验等级参数", en: "Army Unit Experience Levels" },
    "board.military.p2.general.navyVetTable": { zh: "海军 5 档经验等级参数", en: "Naval Ship Veterancy Levels" },
    "board.military.p2.general.colTier": { zh: "档位", en: "Tier" },
    "board.military.p2.general.colXpNeed": { zh: "升档经验（满级 800）", en: "Step XP (Total 800)" },
    "board.military.p2.general.colXpThreshold": { zh: "累计经验阈值", en: "Cumulative XP" },
    "board.military.p2.general.ranksTitle": { zh: "指挥官 6 档军衔速查", en: "Commander Ranks Reference" },
    "board.military.p2.general.colRank": { zh: "军衔", en: "Rank" },
    "board.military.p2.general.colGenTitle": { zh: "陆军 / 海军头衔", en: "General / Admiral" },
    "board.military.p2.general.colArmyCap": { zh: "陆军指挥上限", en: "Army Limit" },
    "board.military.p2.general.colNavyCap": { zh: "舰队指挥上限", en: "Fleet Limit" },
    "board.military.p2.general.colSeaRegions": { zh: "任务海域数", en: "Sea Regions" },
    "board.military.p2.general.colBur": { zh: "行政力消耗", en: "Bureaucracy" },
    "board.military.p2.general.traitsTitle": { zh: "军事指挥官特质速查", en: "Military Commander Traits Quick Reference" },
    "board.military.p2.general.filterAll": { zh: "全部", en: "All" },
    "board.military.p2.general.searchTraits": { zh: "筛选特质名称或键名…", en: "Filter traits…" },
    "board.military.p2.action.reset": { zh: "重置", en: "Reset" },
    "board.military.p2.action.share": { zh: "分享", en: "Share" },
    "board.military.p2.action.copied": { zh: "已复制", en: "Copied" },
    "board.military.p2.navy.baseHull": { zh: "白板船体", en: "Base Hull" },
    "board.military.p2.navy.utilityModules": { zh: "功能组件", en: "Utility Modules" },
    "board.military.p2.navy.sailorSlots": { zh: "{crew} 人（{slots} 分配槽）", en: "{crew} ({slots} slots)" },
    "board.military.p2.tactics.cwRaw": { zh: "原始值 {val}（×{mult}）", en: "Raw {val} (×{mult})" },
    "board.military.p2.tactics.behaviorAdvance": { zh: "推进", en: "Advance" },
    "board.military.p2.tactics.behaviorDefend": { zh: "防御", en: "Defend" },
    "board.military.p2.tactics.sideAttacker": { zh: "仅进攻方", en: "Attacker Only" },
    "board.military.p2.tactics.sideDefender": { zh: "仅防守方", en: "Defender Only" },
    "board.military.p2.tactics.weightWord": { zh: "权重", en: "Weight" },
    "board.military.p2.tactics.lblFlat": { zh: "平坦地形", en: "Flat Terrain" },
    "board.military.p2.tactics.lblForested": { zh: "林木地形", en: "Forested Terrain" },
    "board.military.p2.tactics.lblElevated": { zh: "高地地形", en: "Elevated Terrain" },
    "board.military.p2.tactics.lblHazardous": { zh: "险恶地形", en: "Hazardous Terrain" },
    "board.military.p2.tactics.lblWater": { zh: "涉水地形", en: "Water / Crossing" },
    "board.military.p2.tactics.lblDeveloped": { zh: "开发地形", en: "Developed Terrain" },
    "board.military.p2.tactics.dep.powerProj": { zh: "投射力量", en: "Power Projection" },
    "board.military.p2.tactics.dep.seaPresence": { zh: "海域存在感", en: "Sea Presence" },
    "board.military.p2.tactics.dep.hullDmg": { zh: "船体伤害", en: "Hull Damage" },
    "board.military.p2.tactics.dep.detection": { zh: "侦察", en: "Detection" },
    "board.military.p2.tactics.dep.speed": { zh: "移速", en: "Speed" },
    "board.military.p2.tactics.dep.screening": { zh: "屏卫覆盖比", en: "Screening Ratio" },
    "board.military.p2.tactics.dep.antiSub": { zh: "反潜精度", en: "Anti-Sub Accuracy" },
    "board.military.p2.tactics.dep.stealth": { zh: "低可见度", en: "Low Visibility" },
    "board.military.p2.tactics.dep.vulnExploit": { zh: "脆弱性利用", en: "Vulnerability Exploit" },
    "board.military.p2.tactics.dep.blockade": { zh: "封锁强度", en: "Blockade Strength" },
    "board.military.p2.tactics.dep.presence50": { zh: "海域存在感 ≥ 50%", en: "Sea Presence ≥ 50%" },
    "board.military.p2.tactics.dep.presence10": { zh: "海域存在感 ≥ 10%", en: "Sea Presence ≥ 10%" },
    "board.military.p2.tactics.dep.vsFort": { zh: "对抗海防要塞", en: "vs Naval Fortification" },
    "board.military.p2.tactics.dep.piracyCap": { zh: "海盗/私掠运力", en: "Piracy Capacity" },
    "board.military.p2.general.rankRuler": { zh: "统治者", en: "Ruler" },
    "board.military.p2.navy.presetsLabel": { zh: "实战预设", en: "Fleet Presets" },
    "board.military.p2.navy.presetSail": { zh: "风帆主力（时代 1）", en: "Age of Sail (Era 1)" },
    "board.military.p2.navy.presetDreadnought": { zh: "无畏决战（时代 4）", en: "Dreadnought Line (Era 4)" },
    "board.military.p2.navy.presetWolfpack": { zh: "潜艇狼群破交", en: "Submarine Wolfpack" },
    "board.military.p2.navy.presetAmphibious": { zh: "两栖登陆护航", en: "Amphibious Escort" },
    "board.military.p2.navy.duplicateRow": { zh: "复制配置行", en: "Duplicate Row" },
    "board.military.p2.navy.autoScreenBtn": { zh: "一键补足屏卫（+{n} 艘{ship}）", en: "Auto-Screen (+{n} {ship})" },
    "board.military.p2.navy.screenDeficitHint": { zh: "当前屏卫缺口 {deficit} 点（每艘净补 +{net}）。", en: "Screening deficit: {deficit} pts (+{net} net/ship)." },
    "board.military.p2.navy.kpiFirepower": { zh: "总船体 / 船员伤害", en: "Total Hull / Crew Damage" },
    "board.military.p2.navy.totalHpHint": { zh: "总生命值：{hp}", en: "Total HP: {hp}" },
    "board.military.p2.navy.dockedNoSupply": { zh: "驻港状态免补给船", en: "Docked — 0 supply ships required" },
    "board.military.p2.navy.supplyMultNote": { zh: "海域 ×{sea} · 寒冷 ×{cold}", en: "Sea ×{sea} · Cold ×{cold}" },
    "board.military.p2.navy.compTitle": { zh: "舰队骨架构成", en: "Fleet Hull Composition" },
    "board.military.p2.navy.compCapital": { zh: "主力舰", en: "Capital" },
    "board.military.p2.navy.compCruiser": { zh: "巡洋舰", en: "Cruisers" },
    "board.military.p2.navy.compTorpSub": { zh: "鱼雷/潜艇", en: "Torpedo/Sub" },
    "board.military.p2.navy.compTransport": { zh: "运兵船", en: "Transports" },
    "board.military.p2.army.presetsLabel": { zh: "经典编成", en: "Army Presets" },
    "board.military.p2.army.preset1836": { zh: "1836 线列步炮", en: "1836 Line & Cannon" },
    "board.military.p2.army.preset1870": { zh: "1870 散兵重炮", en: "1870 Skirmish & Mobile" },
    "board.military.p2.army.presetWwi": { zh: "一战堑壕重炮", en: "WWI Trench & Shrapnel" },
    "board.military.p2.army.presetMarines": { zh: "海军陆战队突击师", en: "Marine Assault Division" },
    "board.military.p2.army.mobPresetBasic": { zh: "仅基础补给", en: "Basic Supplies Only" },
    "board.military.p2.army.mobPresetField": { zh: "推荐野战满配", en: "Recommended Field Kit" },
    "board.military.p2.army.autoInfantryBtn": { zh: "一键补足步兵至 50%（+{n} 营）", en: "Top Up Infantry to 50% (+{n})" },
    "board.military.p2.army.compTitle": { zh: "兵种比例（50% 步兵红线）", en: "Branch Ratio (50% Infantry Redline)" },
    "board.military.p2.army.compInf": { zh: "步兵", en: "Infantry" },
    "board.military.p2.army.compMarines": { zh: "海军陆战队", en: "Marines" },
    "board.military.p2.army.compArt": { zh: "炮兵", en: "Artillery" },
    "board.military.p2.army.compCav": { zh: "骑兵", en: "Cavalry" },
    "board.military.p2.army.kpiInfrastructure": { zh: "兵营 / 征兵中心", en: "Barracks / Conscription" },
    "board.military.p2.army.totalManpowerHint": { zh: "总兵力 {men} 人", en: "Total Manpower: {men}" },
    "board.military.p2.tactics.cwRangeBarTitle": { zh: "参战营数区间可视化", en: "Engaged Battalions Range Visualizer" },
    "board.military.p2.tactics.cwCappedTag": { zh: "受限于地形×基建上限（{cap}）", en: "Capped by Terrain × Infra ({cap})" },
    "board.military.p2.tactics.cwUncappedTag": { zh: "全军可投入（宽度上限 {cap}）", en: "All Battalions Fit (Cap {cap})" },
    "board.military.p2.tactics.evTitle": { zh: "加权期望收益（EV）", en: "Probability-Weighted Expected Value (EV)" },
    "board.military.p2.tactics.evOff": { zh: "期望攻击", en: "Exp. Offense" },
    "board.military.p2.tactics.evDef": { zh: "期望防御", en: "Exp. Defense" },
    "board.military.p2.tactics.evMorDmg": { zh: "期望士气伤害", en: "Exp. Morale Dmg" },
    "board.military.p2.tactics.evMorLoss": { zh: "期望士气损失", en: "Exp. Morale Loss" },
    "board.military.p2.tactics.evCas": { zh: "期望战损", en: "Exp. Casualties" },
    "board.military.p2.tactics.evKill": { zh: "期望击杀率", en: "Exp. Kill Rate" },
    "board.military.p2.tactics.evAcc": { zh: "期望命中", en: "Exp. Accuracy" },
    "board.military.p2.tactics.evSpd": { zh: "期望航速", en: "Exp. Speed" },
    "board.military.p2.tactics.evScr": { zh: "期望屏卫", en: "Exp. Screening" },
    "board.military.p2.tactics.evStorm": { zh: "期望风暴损伤", en: "Exp. Storm Damage" },
    "board.military.p2.general.simTitle": { zh: "经验等级换装稀释与闲置衰减速算", en: "Veterancy Dilution & Idle Decay Calculator" },
    "board.military.p2.general.simCurrentXp": { zh: "当前经验值", en: "Current XP" },
    "board.military.p2.general.simReplacePct": { zh: "换装 / 补员比例", en: "Upgrade / Replacement %" },
    "board.military.p2.general.simAfterXp": { zh: "稀释后经验", en: "Post-Dilution XP" },
    "board.military.p2.general.simTierChange": { zh: "档位变化", en: "Tier Shift" },
    "board.military.p2.general.simTierKeep": { zh: "保持 Lv.{lv}", en: "Keeps Lv.{lv}" },
    "board.military.p2.general.simTierDrop": { zh: "Lv.{from} → Lv.{to}（降 {drop} 档）", en: "Lv.{from} → Lv.{to} (-{drop} tier)" },
    "board.military.p2.general.simUpgradeTime": { zh: "动员换装耗时", en: "Mobilized Upgrade Time" },
    "board.military.p2.general.simWeeksUnit": { zh: "{w} 周", en: "{w} wks" },
    "board.military.p2.general.simNavyDecay": { zh: "闲置经验衰减", en: "Idle XP Decay" },
    "board.military.p2.general.simArmyNoDecay": { zh: "陆军无闲置衰减", en: "No idle decay (Army)" },
    "board.military.p2.general.simAtBaseTier": { zh: "已在初始档位", en: "Already at Lv.0" },
    "board.military.p2.navy.refitPreviewLabel": { zh: "单舰改装实时属性", en: "Per-Ship Refit Stats" },
    "board.military.p2.navy.statHullCrew": { zh: "船体/船员伤", en: "Hull/Crew Dmg" },
    "board.military.p2.navy.statArmorHp": { zh: "装甲/生命", en: "Armor/HP" },
    "board.military.p2.navy.statProj": { zh: "投射力量", en: "Projection" },
    // ---- Milestone 3.3 & 3.4: Version/Mod Patch Diff & 12-Locale Lookup ----
    "v2.nav.patchDiff": { zh: "版本与 Mod 变更对比", en: "Version & Mod Diff" },
    "v2.nav.locLookup": { zh: "特殊文本与本地化反查", en: "Localization Lookup" },
    "v2.searchModal.searchInLoc": { zh: "前往本地化词条页（/loc）继续反查", en: "Search in Localization Lookup (/loc)" },
    "v2.searchModal.lookupLocShort": { zh: "去 /loc 反查词条", en: "Lookup in /loc" },
    "v2.diff.pageTitle": { zh: "版本与 Mod 变更对比", en: "Version & Mod Diff" },
    "v2.diff.pageLead": {
      zh: "自由对比跨版本快照或原版与 Mod 子站差异，覆盖建筑、商品、生产方式、法律、修正案、公司、科技、地域资源与脚本变更。",
      en: "Compare game versions or vanilla vs Mod databases side-by-side across buildings, goods, laws, amendments, companies, technologies, regions, and scripts.",
    },
    "v2.diff.homeDesc": {
      zh: "自由对比跨版本快照（如 1.15.2 vs 1.15.3）或原版 vs VC / ERWR / TR-RR / RA 差异，字段级增减高亮与宽屏脚本对照。",
      en: "Compare game versions or vanilla vs Mod databases (VC / ERWR / TR-RR / RA) with field-level deltas and wide script diffs.",
    },
    "v2.diff.presetsLabel": { zh: "快捷预设：", en: "Quick Presets:" },
    "v2.diff.preset.v152v153": { zh: "1.15.2 → 1.15.3", en: "1.15.2 → 1.15.3" },
    "v2.diff.preset.v150v153": { zh: "1.15.0 → 1.15.3", en: "1.15.0 → 1.15.3" },
    "v2.diff.preset.vanillaVc": { zh: "原版 1.15.3 → 维多利亚世纪 (VC)", en: "Vanilla 1.15.3 → VC" },
    "v2.diff.preset.vanillaErwr": { zh: "原版 1.15.3 → 真实资源 (ERWR)", en: "Vanilla 1.15.3 → ERWR" },
    "v2.diff.preset.vanillaTrrr": { zh: "原版 1.15.3 → TR-RR 兼容包", en: "Vanilla 1.15.3 → TR-RR" },
    "v2.diff.preset.vanillaRa": { zh: "原版 1.15.3 → RA 历史时间线", en: "Vanilla 1.15.3 → RA" },
    "v2.diff.sourceA": { zh: "基准版本 / 资料库（A）", en: "Baseline (A)" },
    "v2.diff.sourceB": { zh: "目标版本 / 资料库（B）", en: "Target (B)" },
    "v2.diff.swapSources": { zh: "互换基准与目标", en: "Swap A / B" },
    "v2.diff.entityTypes": { zh: "实体类型", en: "Entity Categories" },
    "v2.diff.kind.added": { zh: "新增", en: "Added" },
    "v2.diff.kind.removed": { zh: "删除", en: "Removed" },
    "v2.diff.kind.modified": { zh: "调整", en: "Modified" },
    "v2.diff.filter.all": { zh: "全部变更", en: "All Changes" },
    "v2.diff.filter.added": { zh: "仅新增", en: "Added Only" },
    "v2.diff.filter.removed": { zh: "仅删除", en: "Removed Only" },
    "v2.diff.filter.modified": { zh: "仅数值 / 脚本调整", en: "Modified Only" },
    "v2.diff.onlyScript": { zh: "仅含脚本变更", en: "Script changes only" },
    "v2.diff.searchPlaceholder": { zh: "按名称、Key、字段或修正项筛选…", en: "Filter by name, key, or modifier…" },
    "v2.diff.loading": { zh: "正在加载双源快照并计算差异…", en: "Loading and comparing snapshots…" },
    "v2.diff.noChanges": { zh: "当前分类与筛选条件下未检测到差异。", en: "No differences found for the selected category and filters." },
    "v2.diff.showingItems": { zh: "共 {count} 项变更", en: "{count} items" },
    "v2.diff.fieldCount": { zh: "{count} 处字段变动", en: "{count} fields" },
    "v2.diff.scriptTag": { zh: "脚本差异", en: "Script" },
    "v2.diff.openInA": { zh: "在基准 A 查看详情", en: "View in A" },
    "v2.diff.openInB": { zh: "在目标 B 查看详情", en: "View in B" },
    "v2.diff.onlyInB": { zh: "仅存在于目标（B）的新增定义", en: "Present only in Target (B)" },
    "v2.diff.onlyInA": { zh: "仅存在于基准（A）的已移除定义", en: "Present only in Baseline (A)" },
    "v2.diff.changedRows": { zh: "{count} 项变动", en: "{count} changed" },
    "v2.diff.col.item": { zh: "修正项 / 资源", en: "Modifier / Resource" },
    "v2.diff.col.delta": { zh: "差值", en: "Delta" },
    "v2.diff.openScriptDialog": { zh: "宽屏对照脚本", en: "Wide Script Diff" },
    "v2.diff.viewUnified": { zh: "统一逐行对比", en: "Unified Diff" },
    "v2.diff.viewSplit": { zh: "左右并排对比", en: "Side-by-Side" },
    "v2.loc.pageTitle": { zh: "特殊文本与本地化反查", en: "Special Text & Localization Lookup" },
    "v2.loc.pageLead": {
      zh: "支持按本地化 Key（*.tt / concept_* / custom_loc / 触发与效果提示）精确或模糊检索，亦支持按译文反查 Key，提供 12 语并排对照、原始格式标记与引用反查。",
      en: "Search Paradox localization keys (*.tt, custom_loc, concepts, triggers/effects) or reverse-lookup keys from translated text across all 12 languages with raw markup & script citations.",
    },
    "v2.loc.homeDesc": {
      zh: "按 Key（如 *.tt / concept_* / custom_loc）或译文反查 12 语对照、保留原始格式标记与事件/日志/决议引用反查。",
      en: "Look up *.tt, concept_*, and custom_loc keys or reverse-search translations across all 12 languages with raw markup and script citations.",
    },
    "v2.loc.indexedCount": { zh: "已索引 {count} 条词条", en: "{count} keys indexed" },
    "v2.loc.searchAria": { zh: "检索本地化 Key 或译文关键词", en: "Search localization key or translated text" },
    "v2.loc.searchPlaceholder": {
      zh: "输入本地化 Key（如 ethno_nationalist_leaders.tt）或译文关键词反查…",
      en: "Enter localization key (e.g. ethno_nationalist_leaders.tt) or translated text…",
    },
    "v2.loc.examplesLabel": { zh: "示例：", en: "Examples:" },
    "v2.loc.filterCategory": { zh: "分类：", en: "Category:" },
    "v2.loc.filterSource": { zh: "来源：", en: "Source:" },
    "v2.loc.onlyReferenced": { zh: "仅显示有脚本引用的词条", en: "With script citations only" },
    "v2.loc.compareLocalesLabel": { zh: "多语并排对照（1–4 语）：", en: "Side-by-side Languages (1-4):" },
    "v2.loc.cat.all": { zh: "全部", en: "All" },
    "v2.loc.cat.tooltip": { zh: "提示词条 (*.tt)", en: "Tooltips (*.tt)" },
    "v2.loc.cat.concept": { zh: "游戏概念", en: "Concepts" },
    "v2.loc.cat.customLoc": { zh: "自定义文本", en: "Custom Loc" },
    "v2.loc.cat.triggerEffect": { zh: "触发器与效果", en: "Triggers & Effects" },
    "v2.loc.cat.modifier": { zh: "修正文本", en: "Modifiers" },
    "v2.loc.cat.script": { zh: "脚本引用键", en: "Script Keys" },
    "v2.loc.src.all": { zh: "全部来源", en: "All Sources" },
    "v2.loc.src.vanilla": { zh: "原版", en: "Vanilla" },
    "v2.loc.src.vcAdded": { zh: "VC 新增", en: "VC Added" },
    "v2.loc.src.vcOverride": { zh: "VC 覆写", en: "VC Override" },
    "v2.loc.ref.trigger": { zh: "脚本触发器", en: "Scripted Trigger" },
    "v2.loc.ref.effect": { zh: "脚本效果", en: "Scripted Effect" },
    "v2.loc.ref.button": { zh: "脚本按钮", en: "Scripted Button" },
    "v2.loc.loadingIndex": { zh: "正在按需加载本地化词条索引…", en: "Loading localization lookup index on demand…" },
    "v2.loc.indexUnavailable": { zh: "本地化词条索引暂不可用。", en: "Localization lookup index is unavailable." },
    "v2.loc.loadingLocale": { zh: "加载语种分片中…", en: "Loading…" },
    "v2.loc.resultsHeading": { zh: "匹配词条", en: "Matching Entries" },
    "v2.loc.refCount": { zh: "{count} 处引用", en: "{count} refs" },
    "v2.loc.matchedOverride": { zh: "命中 VC 覆写", en: "Matched VC override" },
    "v2.loc.matchedValue": { zh: "命中译文", en: "Matched text" },
    "v2.loc.copyKey": { zh: "复制 Key", en: "Copy Key" },
    "v2.loc.cleanedLabel": { zh: "清洗后可读文本", en: "Readable Text" },
    "v2.loc.rawLabel": { zh: "原始本地化原文", en: "Raw Localization" },
    "v2.loc.copy": { zh: "复制", en: "Copy" },
    "v2.loc.copyRaw": { zh: "复制原文", en: "Copy Raw" },
    "v2.loc.missingInLocale": { zh: "该语种未定义此词条", en: "Not defined in this locale" },
    "v2.loc.vcOverrideHeading": { zh: "VC 模组覆写差异", en: "VC Mod Override" },
    "v2.loc.citationsTitle": { zh: "引用该词条的实体与脚本", en: "Script & Entity Citations" },
    "v2.loc.noCitations": {
      zh: "暂未在事件、日志、决议或法律脚本中检测到直接引用该 Key 的片段。",
      en: "No direct event, journal, decision, or law script citations recorded for this key.",
    },
    "v2.diff.entity.prestigeGoods": { zh: "名贵商品", en: "Prestige Goods" },
    "v2.diff.toggleControls": { zh: "切换数据源与分类", en: "Sources & Categories" },
    "v2.diff.snapshotMissingTitle": { zh: "单侧快照未收录此分类", en: "Category snapshot unavailable on one side" },
    "v2.diff.snapshotMissingA": {
      zh: "基准（{source}）未导出「{category}」分类快照，因此不将其误判为全量新增。",
      en: "Baseline ({source}) does not include an exported snapshot for {category}, so add/remove counts cannot be computed against it.",
    },
    "v2.diff.snapshotMissingB": {
      zh: "目标（{source}）未导出「{category}」分类快照，因此不将其误判为全量删除。",
      en: "Target ({source}) does not include an exported snapshot for {category}, so add/remove counts cannot be computed against it.",
    },
    "v2.diff.snapshotMissingBoth": {
      zh: "当前所选的两个资料库均未导出「{category}」分类快照。",
      en: "Neither selected database includes an exported snapshot for {category}.",
    },
    "v2.diff.resetFilters": { zh: "重置筛选", en: "Reset Filters" },
    "v2.diff.noExtraFields": { zh: "该条目无额外结构化字段。", en: "No additional structured fields on this record." },
    "v2.loc.plainTextTag": { zh: "纯文本（无格式标记）", en: "Plain text" },
    "v2.loc.toggleFilters": { zh: "筛选与语种设置", en: "Filters & Languages" },
    "v2.loc.legendTitle": { zh: "原文标记图例：", en: "Markup Legend:" },
    "v2.diff.skippedSchema": { zh: "已自动过滤 {count} 项旧版未导出列", en: "Auto-filtered {count} schema fields" },
    "v2.diff.onlyChangedLines": { zh: "仅看变动行 (±3)", en: "Changed Hunks (±3)" },
    "v2.diff.copyDiff": { zh: "复制 Diff", en: "Copy Diff" },
    "v2.diff.lookupLocKeys": { zh: "查 12 语原文 (/loc)：", en: "12-Locale Lookup (/loc):" },
    "v2.nav.modifiersLookup": { zh: "修饰符溯源", en: "Modifier Lookup" },
    "v2.country.openCompanySolver": { zh: "公司求解器", en: "Company Solver" },
    "v2.company.sendToPlanner": { zh: "送入产业链规划器", en: "Send to Industry Planner" },
    "v2.company.sendToPlannerShort": { zh: "规划器", en: "Planner" },
    "v2.map.terrainBattlePool": { zh: "专属战况池", en: "Battle Conditions" },
    "v2.map.terrainTacticsHint": { zh: "战况抽卡器", en: "Tactics Simulator" },
    "v2.map.openTerrainTactics": { zh: "查看战况概率", en: "Condition Odds" },
    "v2.map.openTerrainTacticsFor": { zh: "前往查看「{terrain}」战况概率", en: "Open {terrain} battle condition odds" },
    "v2.save.targetState": { zh: "目标地区", en: "Target State" },
    "v2.save.livePricesTag": { zh: "实时市场价", en: "Live Prices" },
    "v2.save.lockedInSave": { zh: "未解锁", en: "Locked" },
    "v2.save.colLiveCost": { zh: "市场价 £", en: "Market £" },
    "v2.save.resetMarketPrices": { zh: "恢复基准价", en: "Reset to Base Prices" },
    "v2.save.noLivePricesHint": {
      zh: "该存档未包含实时市场价，已使用基准价测算。",
      en: "Live market prices are not present in this save; base prices are used.",
    },
    "v2.save.armySummary": {
      zh: "时代 {era} · 已解锁 {units} 兵种 · {mobs} 动员选项{scale}{prices}",
      en: "Era {era} · {units} unlocked units · {mobs} mobs{scale}{prices}",
    },
    "v2.save.applyToArmy": { zh: "代入存档陆军", en: "Apply Save Army" },
    "v2.save.armyApplied": {
      zh: "已代入 {tag}：时代 {era}，{unlocked} 种已解锁兵种，{prices} 项实时市场价偏移。",
      en: "Applied {tag}: Era {era}, {unlocked} unlocked units, {prices} live market price offsets.",
    },
    "v2.save.navySummary": {
      zh: "时代 {era} · 已解锁 {ships} 舰型 · {mods} 项改装{scale}{prices}",
      en: "Era {era} · {ships} unlocked ship classes · {mods} refits{scale}{prices}",
    },
    "v2.save.applyToNavy": { zh: "代入存档海军", en: "Apply Save Fleet" },
    "v2.save.navyApplied": {
      zh: "已代入 {tag}：时代 {era}，{unlocked} 种已解锁舰型，{prices} 项实时市场价偏移。",
      en: "Applied {tag}: Era {era}, {unlocked} unlocked ships, {prices} live market price offsets.",
    },
    "v2.save.outputCalcSummary": {
      zh: "时代 {era} · {prices} 项市场价 · {companies} 家活跃公司",
      en: "Era {era} · {prices} market prices · {companies} active companies",
    },
    "v2.save.applyToOutputCalc": { zh: "代入存档物价与 PM", en: "Apply Save Prices & PMs" },
    "v2.save.outputCalcApplied": {
      zh: "已代入 {tag}：{prices} 项市场价、{pmMode}、{company}。",
      en: "Applied {tag}: {prices} market prices, {pmMode}, {company}.",
    },
    "v2.save.pmFromBuilding": { zh: "州内实装生产方式", en: "actual state PMs" },
    "v2.save.pmFromTech": { zh: "已解锁科技生产方式", en: "unlocked tech PMs" },
    "v2.save.noMatchingCompany": { zh: "无覆盖该建筑的公司", en: "no covering company" },
    "v2.save.popQualSummary": {
      zh: "{laws} 项现行法律 · {states} 个地区{stateInfo}",
      en: "{laws} active laws · {states} states{stateInfo}",
    },
    "v2.save.applyToPopQual": { zh: "代入存档地区与法律", en: "Apply Save State & Laws" },
    "v2.save.popQualApplied": {
      zh: "已代入 {tag}（{state}）：{laws} 项法律、劳动力 {wf}、识字率 {lit}%。",
      en: "Applied {tag} ({state}): {laws} laws, workforce {wf}, literacy {lit}%.",
    },
    "v2.save.popQualBaselineHint": {
      zh: "法律直接取自存档；地区人口与识字率采用基线估算（极速解析已跳过 pops 块），可在下方按实况微调。",
      en: "Laws come directly from your save; state population/literacy use baseline estimates (pops block skipped for speed) and can be fine-tuned below.",
    },
    "v2.planner.sendToOutputCalc": { zh: "送入产值计算器精算", en: "Analyze in Output Calculator" },
    "v2.planner.checkQualifications": { zh: "验算资质缺口", en: "Check Qualifications" },
    "v2.planner.checkPopQualRow": { zh: "验算「{pop}」资质转化速度", en: "Test {pop} qualification speed" },
    "v2.planner.priceModeAria": { zh: "市场定价模式", en: "Market pricing mode" },
    "v2.planner.priceModeFixed": { zh: "固定 / 手动基准价", en: "Fixed / Manual Base Price" },
    "v2.planner.priceModeFixedShort": { zh: "固定基准价", en: "Fixed Base Price" },
    "v2.planner.priceModeSupplyDemand": { zh: "供需波动价 (±75%)", en: "Supply/Demand Dynamic (±75%)" },
    "v2.planner.priceModeSdShort": { zh: "供需波动价 (±75%)", en: "Dynamic Price (±75%)" },
    "v2.planner.priceModeSdBadge": { zh: "供需均衡波动价（封顶 ±75%）", en: "Supply/Demand Equilibrium (±75% cap)" },
    "v2.planner.includePopNeedsInPrice": {
      zh: "将人群内需计入供需价格",
      en: "Include Pop Needs in Supply/Demand Pricing",
    },
    "v2.planner.popNeedsTitle": { zh: "人群需求（Pop Needs）内需闭环", en: "Pop Needs & Domestic Demand Loop" },
    "v2.planner.popNeedsSub": {
      zh: "估算总人口 {pop}（4× 劳动力）· 周消费内需 £{demand} · 内需自给率 {selfPct}",
      en: "Est. Total Pop {pop} (4× workforce) · Weekly Demand £{demand} · Self-Sufficiency {selfPct}",
    },
    "v2.planner.domesticDigestion": { zh: "自产内需消化率", en: "Domestic Digestion" },
    "v2.planner.avgWealthLabel": { zh: "平均财富 (SoL)", en: "Avg. Wealth (SoL)" },
    "v2.planner.digestedBadge": { zh: "消化 {pct}%", en: "Digested {pct}%" },
    "v2.planner.popNeedRowMeta": {
      zh: "内需 {need} · 规划净产 {sup}（自给 {pct}%）",
      en: "Need {need} · Plan Supply {sup} ({pct}%)",
    },
    "v2.planner.popNeedsEmpty": {
      zh: "添加包含就业人口的建筑后即可估算消费品内需拉动。",
      en: "Add buildings with workforce to estimate domestic consumer demand.",
    },
    "v2.goods.allEras": { zh: "全部时代", en: "All Eras" },
    "v2.goods.eraStart": { zh: "开局可用", en: "Starting" },
    "v2.goods.eraTag": { zh: "时代 {n}", en: "Era {n}" },
    "v2.goods.allCategories": { zh: "全部类别", en: "All Categories" },
    "v2.goods.filterEraAria": { zh: "按时代筛选生产方式", en: "Filter by era" },
    "v2.goods.filterCategoryAria": { zh: "按建筑类别筛选", en: "Filter by building category" },
    "v2.goods.buildingPmCount": { zh: "{b} 座建筑 · {pm} 项 PM", en: "{b} buildings · {pm} PMs" },
    "v2.goods.pmOutputs": { zh: "每级产出：+{val}", en: "Output per level: +{val}" },
    "v2.goods.pmInputs": { zh: "每级消耗：-{val}", en: "Input per level: -{val}" },
    "v2.goods.pmTechReq": { zh: "前置科技：{techs}", en: "Requires: {techs}" },
    "v2.goods.cat.industry": { zh: "工业", en: "Industry" },
    "v2.goods.cat.agriculture": { zh: "农业", en: "Agriculture" },
    "v2.goods.cat.resources": { zh: "资源", en: "Resources" },
    "v2.goods.cat.infrastructure": { zh: "基础设施", en: "Infrastructure" },
    "v2.goods.cat.government": { zh: "政府", en: "Government" },
    "v2.goods.cat.military": { zh: "军事", en: "Military" },
    "v2.goods.cat.urban": { zh: "城镇", en: "Urban" },
    "v2.goods.cat.other": { zh: "其他", en: "Other" },
    "v2.tech.reverseAssocTitle": { zh: "反向关联（日志、决议与公司建立条件）", en: "Referenced By (Journals, Decisions & Companies)" },
    "v2.tech.reverseJournals": { zh: "关联日志条目", en: "Related Journal Entries" },
    "v2.tech.reverseJournalTip": { zh: "该日志条目的脚本触发器或效果引用了此科技。", en: "References this technology in journal script triggers/effects." },
    "v2.tech.reverseDecisions": { zh: "关联决议", en: "Related Decisions" },
    "v2.tech.reverseDecisionTip": { zh: "该决议的可用条件或效果引用了此科技。", en: "References this technology in decision availability or effects." },
    "v2.tech.reverseCompanyConditions": { zh: "公司建立条件关联", en: "Company Establishment Conditions" },
    "v2.tech.companyRelRequired": { zh: "建立必需科技", en: "Required technology" },
    "v2.tech.companyRelCondition": { zh: "潜在 / 成立条件提及", en: "Company potential/possible condition" },
    "v2.tech.companyRelPrestige": { zh: "名贵商品解锁条件提及", en: "Prestige good unlock trigger" },
    "v2.modifiers.pageTitle": { zh: "修饰符与特质全站溯源", en: "Modifier & Trait Reverse Lookup" },
    "v2.modifiers.pageLead": {
      zh: "跨实体反查任意修饰符的全部来源：法律、修正案、科技、公司繁荣、地区特质与人物特质。",
      en: "Trace every source of a modifier across laws, amendments, technologies, company prosperity, state traits, and character traits.",
    },
    "v2.modifiers.totalCount": { zh: "共 {count} 项修饰符", en: "{count} modifiers" },
    "v2.modifiers.searchPlaceholder": {
      zh: "搜索修饰符名称、脚本键名或来源实体…",
      en: "Search modifier name, script key, or source entity…",
    },
    "v2.modifiers.searchAria": { zh: "搜索修饰符", en: "Search modifiers" },
    "v2.modifiers.filterSourceAria": { zh: "按来源类型筛选", en: "Filter by source category" },
    "v2.modifiers.listAria": { zh: "修饰符列表", en: "Modifier list" },
    "v2.modifiers.loading": {
      zh: "正在汇总法律、科技、公司与特质的跨实体修饰符索引…",
      en: "Indexing cross-entity modifiers across laws, technologies, companies, and traits…",
    },
    "v2.modifiers.matchedCount": { zh: "显示 {shown} / {total} 项", en: "Showing {shown} of {total}" },
    "v2.modifiers.empty": { zh: "未找到匹配的修饰符。", en: "No matching modifiers found." },
    "v2.modifiers.lookupInLoc": { zh: "在 /loc 查看 12 语", en: "Inspect in /loc" },
    "v2.modifiers.selectHint": { zh: "请在左侧选择一项修饰符以查看全站来源。", en: "Select a modifier on the left to inspect all sources." },
    "v2.modifiers.traceSource": { zh: "溯源该修饰符的全站来源", en: "Trace all sources of this modifier" },
    "v2.modifiers.colCategory": { zh: "来源类型", en: "Category" },
    "v2.modifiers.colSource": { zh: "来源实体", en: "Source Entity" },
    "v2.modifiers.colContext": { zh: "作用上下文", en: "Context" },
    "v2.modifiers.colValue": { zh: "数值", en: "Value" },
    "v2.modifiers.source.all": { zh: "全部来源", en: "All Sources" },
    "v2.modifiers.source.law": { zh: "法律", en: "Laws" },
    "v2.modifiers.source.amendment": { zh: "修正案", en: "Amendments" },
    "v2.modifiers.source.technology": { zh: "科技", en: "Technologies" },
    "v2.modifiers.source.company": { zh: "公司繁荣", en: "Companies" },
    "v2.modifiers.source.stateTrait": { zh: "地区特质", en: "State Traits" },
    "v2.modifiers.source.characterTrait": { zh: "人物特质", en: "Character Traits" },
    "v2.modifiers.loadMore": { zh: "加载更多 (+{n})", en: "Load More (+{n})" },
    "v2.modifiers.showAll": { zh: "显示全部 ({total})", en: "Show All ({total})" },
    "v2.modifiers.ctx.institution": { zh: "机构每级", en: "Per Institution Level" },
    "v2.modifiers.ctx.sponsor": { zh: "修正案支持者", en: "Amendment Sponsor" },
    "v2.modifiers.ctx.prosperity": { zh: "公司繁荣", en: "Prosperity Bonus" },
    "v2.modifiers.ctx.character": { zh: "角色", en: "Character" },
    "v2.modifiers.ctx.command": { zh: "指挥官", en: "Commander" },
    "v2.modifiers.ctx.country": { zh: "国家", en: "Country" },
    "v2.modifiers.ctx.interestGroup": { zh: "利益集团", en: "Interest Group" },
    "v2.modifiers.ctx.agitator": { zh: "煽动者", en: "Agitator" },
    "v2.modifiers.ctx.battle": { zh: "战斗", en: "Battle" },
    "v2.modifiers.ctx.executive": { zh: "高管", en: "Executive" },
    "v2.modifiers.ctx.tech": { zh: "科技联动", en: "Technology Trigger" },
    "v2.modifiers.ctx.techPrefix": { zh: "科技：", en: "Tech:" },
    "v2.loc.backPrevKey": { zh: "返回上一条", en: "Back" },
    "v2.loc.copyYml": { zh: "复制 .yml", en: "Copy .yml" },
    "v2.loc.vanillaBaselineHeading": { zh: "原版基准文本", en: "Vanilla Baseline" },
    "v2.loc.src.raTrait": { zh: "RA 人物特质", en: "RA Traits" },
    "v2.loc.src.trrrAdded": { zh: "TR-RR 兼容", en: "TR-RR Compat" },
    "v2.loc.scopeNote": {
      zh: "收录范围：特殊提示 (*.tt)、游戏概念、自定义文本、触发与效果、修正与脚本引用键（含原版 / VC / RA 授权人物特质 / TR-RR 兼容）。如需查普通实体名称或事件对话，请按 Ctrl+K 使用全局搜索。",
      en: "Covers special tooltips (*.tt), concepts, custom_loc, triggers/effects, modifiers & script keys (Vanilla + VC + authorized RA traits + TR-RR). For regular entity names or flavor dialogue, use global search (Ctrl+K).",
    },
    "v2.loc.emptyScopeHint": {
      zh: "本索引聚焦特殊脚本、提示、概念与修正词条，不包含常规事件对白。可尝试切换「全部来源」或打开全局实体搜索（Ctrl+K）。",
      en: "This index focuses on special script/tooltip/concept/modifier keys rather than regular flavor text. Try switching to All Sources or searching entities globally (Ctrl+K).",
    },
    "v2.loc.openGlobalSearch": { zh: "全局实体搜索 (Ctrl+K)", en: "Global Entity Search (Ctrl+K)" },
    "v2.diff.scanningCategories": { zh: "全分类扫描中 {done}/{total}…", en: "Scanning categories {done}/{total}…" },
    "v2.diff.overviewSummary": {
      zh: "全 {total} 类共 {changes} 项变更（{cats} 类有变动）",
      en: "{changes} total changes across {cats}/{total} categories",
    },
    "v2.diff.onlyChangedCategories": { zh: "仅看有变更分类", en: "Changed categories only" },
  };

  const zhHans = {};
  const en = {};

  for (const [k, v] of Object.entries(baseZh)) {
    zhHans[k] = sanitizeZh(v);
    en[k] = typeof baseEn[k] === "string" && baseEn[k] ? baseEn[k] : sanitizeZh(v);
  }
  for (const [k, v] of Object.entries(baseEn)) {
    if (!en[k]) en[k] = v;
    if (!zhHans[k]) zhHans[k] = v;
  }
  for (const [k, pair] of Object.entries({ ...v2Extra, ...extracted })) {
    if (pair.zh) zhHans[k] = sanitizeZh(pair.zh);
    if (pair.en) en[k] = pair.en;
  }

  // Register CLDR plural keys (`one`, `few`, `many`, `other`) across all 12 locales
  const pluralBundlesByLocale = Object.fromEntries(SUPPORTED_LOCALES.map((l) => [l, {}]));
  for (const [baseKey, formsByLang] of Object.entries(coreDict.plurals || {})) {
    const allForms = ["one", "few", "many", "other"];
    for (const form of allForms) {
      const fullKey = `${baseKey}.${form}`;
      zhHans[fullKey] = sanitizeZh(formsByLang["zh-Hans"]?.[form] || formsByLang["zh-Hans"]?.other || "");
      en[fullKey] = formsByLang.en?.[form] || formsByLang.en?.other || "";
      for (const loc of SUPPORTED_LOCALES) {
        if (loc === "zh-Hans") pluralBundlesByLocale[loc][fullKey] = zhHans[fullKey];
        else if (loc === "zh-Hant") pluralBundlesByLocale[loc][fullKey] = toZhHant(zhHans[fullKey], { mode: "ui" });
        else if (loc === "en") pluralBundlesByLocale[loc][fullKey] = en[fullKey];
        else {
          pluralBundlesByLocale[loc][fullKey] =
            formsByLang[loc]?.[form] || formsByLang[loc]?.other || en[fullKey];
        }
      }
    }
  }

  const allKeys = Object.keys(en).sort();
  const byLocale = Object.fromEntries(SUPPORTED_LOCALES.map((l) => [l, {}]));

  const curatedByKey = coreDict.byKey || {};
  const curatedByEn = coreDict.byEnglish || {};
  const curatedByEnLower = new Map(
    Object.entries(curatedByEn).map(([k, v]) => [k.trim().toLowerCase(), v]),
  );

  // Prefix templates combining curated UI prefixes with official Vic3 entity terms
  const ALL_PREFIX = {
    ja: (x) => `すべての${x}`,
    ko: (x) => `모든 ${x}`,
    ru: (x) => `Все: ${x}`,
    de: (x) => `Alle ${x}`,
    fr: (x) => `Tous : ${x}`,
    es: (x) => `Todos: ${x}`,
    pl: (x) => `Wszystkie: ${x}`,
    "pt-BR": (x) => `Todos: ${x}`,
    tr: (x) => `Tüm ${x}`,
  };

  const stats = {};
  for (const loc of SUPPORTED_LOCALES) {
    let curatedHits = 0;
    let officialHits = 0;
    let fallbackEn = 0;

    for (const k of allKeys) {
      const enVal = en[k] ?? "";
      const zhVal = zhHans[k] ?? enVal;

      if (loc === "zh-Hans") {
        byLocale[loc][k] = zhVal;
        continue;
      }
      if (loc === "en") {
        byLocale[loc][k] = enVal;
        continue;
      }
      if (loc === "zh-Hant") {
        byLocale[loc][k] = toZhHant(zhVal, { key: k, mode: "ui" });
        curatedHits += 1;
        continue;
      }
      if (pluralBundlesByLocale[loc][k] !== undefined) {
        byLocale[loc][k] = pluralBundlesByLocale[loc][k];
        curatedHits += 1;
        continue;
      }

      // 1. Curated byKey
      if (curatedByKey[k]?.[loc]) {
        byLocale[loc][k] = curatedByKey[k][loc];
        curatedHits += 1;
        continue;
      }
      // 2. Curated byEnglish
      const byEnHit = curatedByEn[enVal]?.[loc] || curatedByEnLower.get(enVal.trim().toLowerCase())?.[loc];
      if (byEnHit) {
        byLocale[loc][k] = byEnHit;
        curatedHits += 1;
        continue;
      }
      // 3. Official Victoria 3 11-language exact term match
      const official = lookupOfficialTerm(enVal, loc);
      if (official && extractPlaceholders(official).join(",") === extractPlaceholders(enVal).join(",")) {
        byLocale[loc][k] = official;
        officialHits += 1;
        continue;
      }
      // 4. Composite `All <OfficialTerm>` pattern
      const allMatch = /^All\s+([A-Za-z][A-Za-z\s&-]{1,36})$/.exec(enVal);
      if (allMatch) {
        const inner = lookupOfficialTerm(allMatch[1].trim(), loc) || curatedByEn[allMatch[1].trim()]?.[loc];
        if (inner && ALL_PREFIX[loc]) {
          byLocale[loc][k] = ALL_PREFIX[loc](inner);
          officialHits += 1;
          continue;
        }
      }

      // 5. Safe English fallback (NEVER leak Simplified Chinese into non-Chinese locales!)
      const safeEn = /[\u4e00-\u9fff]/.test(enVal) ? k : enVal;
      byLocale[loc][k] = safeEn;
      fallbackEn += 1;
    }

    stats[loc] = {
      total: allKeys.length,
      curatedHits,
      officialHits,
      fallbackEn,
    };
  }

  return { allKeys, byLocale, stats };
}

function validateAllUiLocales(allKeys, byLocale) {
  const errors = [];
  const enPlaceholders = new Map(allKeys.map((k) => [k, extractPlaceholders(byLocale.en[k]).join(",")]));
  const zhPlaceholders = new Map(allKeys.map((k) => [k, extractPlaceholders(byLocale["zh-Hans"][k]).join(",")]));

  for (const loc of SUPPORTED_LOCALES) {
    const dict = byLocale[loc];
    if (Object.keys(dict).length !== allKeys.length) {
      errors.push(`[${loc}] key count mismatch: got ${Object.keys(dict).length}, expected ${allKeys.length}`);
    }
    for (const k of allKeys) {
      const val = dict[k];
      if (typeof val !== "string") {
        errors.push(`[${loc}] missing key ${k}`);
        continue;
      }
      const gotPh = extractPlaceholders(val).join(",");
      if (loc === "zh-Hant") {
        if (gotPh !== zhPlaceholders.get(k)) {
          errors.push(`[zh-Hant] placeholder mismatch on ${k}: expected [${zhPlaceholders.get(k)}], got [${gotPh}]`);
        }
      } else if (loc !== "zh-Hans") {
        if (gotPh !== enPlaceholders.get(k)) {
          errors.push(`[${loc}] placeholder mismatch on ${k}: expected [${enPlaceholders.get(k)}], got [${gotPh}]`);
        }
      }
      if ((loc === "zh-Hans" || loc === "zh-Hant") && FORBIDDEN_ZH_AUDIT_RE.test(val)) {
        errors.push(`[${loc}] forbidden Chinese term on ${k}: ${val}`);
      }
      if (loc === "zh-Hant" && SIMP_ONLY_AUDIT_RE.test(val)) {
        errors.push(`[zh-Hant] residual Simplified char on ${k}: ${val}`);
      }
      if (loc !== "zh-Hans" && loc !== "zh-Hant" && loc !== "ja" && /[\u4e00-\u9fff]/.test(val)) {
        errors.push(`[${loc}] leaked CJK character on ${k}: ${val}`);
      }
    }
  }
  return errors;
}

function buildSubsiteLocales(subRelDir, lookupOfficialTerm, coreDict) {
  const readDir = path.join(READ_SITE_DIR, subRelDir, "locales");
  const writeDir = path.join(WRITE_SITE_DIR, subRelDir, "locales");
  const zhPath = fs.existsSync(path.join(writeDir, "ui.zh-Hans.js"))
    ? path.join(writeDir, "ui.zh-Hans.js")
    : path.join(readDir, "ui.zh-Hans.js");
  const enPath = fs.existsSync(path.join(writeDir, "ui.en.js"))
    ? path.join(writeDir, "ui.en.js")
    : path.join(readDir, "ui.en.js");
  if (!fs.existsSync(zhPath) && !fs.existsSync(enPath)) return null;

  const subZh = loadUiFile(zhPath, "zh-Hans");
  const subEn = loadUiFile(enPath, "en");
  const keys = [...new Set([...Object.keys(subZh), ...Object.keys(subEn)])].sort();
  if (keys.length === 0) return null;

  fs.mkdirSync(writeDir, { recursive: true });
  // Only generate zh-Hant and the other 9 locales so subsite hand-maintained zh-Hans / en are never clobbered
  for (const loc of SUPPORTED_LOCALES) {
    if (loc === "zh-Hans" || loc === "en") continue;
    const msgs = {};
    for (const k of keys) {
      if (loc === "zh-Hant") {
        msgs[k] = toZhHant(sanitizeZh(subZh[k] ?? subEn[k] ?? ""), { key: k, mode: "ui" });
      } else {
        const enVal = subEn[k] ?? "";
        const safeEn = /[\u4e00-\u9fff]/.test(enVal) ? k : enVal;
        msgs[k] =
          coreDict.byKey?.[k]?.[loc] ||
          coreDict.byEnglish?.[enVal]?.[loc] ||
          lookupOfficialTerm(enVal, loc) ||
          safeEn;
      }
    }
    fs.writeFileSync(path.join(writeDir, `ui.${loc}.js`), serializeUiLocaleJs(loc, msgs), "utf8");
  }
  return { subRelDir, keys: keys.length };
}

function main() {
  const t0 = Date.now();
  const coreDict = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "scripts/data/ui-core-9lang.json"), "utf8"),
  );

  const enMap = loadOfficialLocMap("english");
  const targetMaps = new Map();
  for (const cfg of LOCALE_LIST) {
    if (cfg.code === "en" || cfg.code === "zh-Hans" || cfg.code === "zh-Hant") continue;
    targetMaps.set(cfg.code, loadOfficialLocMap(cfg.vic3Dir));
  }
  const lookupOfficialTerm = buildOfficialTermLookup(enMap, targetMaps);

  const { allKeys, byLocale, stats } = buildBaseUiMessages(coreDict, lookupOfficialTerm);
  const errors = validateAllUiLocales(allKeys, byLocale);
  if (errors.length > 0) {
    console.error(`UI 12-locale validation failed (${errors.length} issues):`);
    for (const e of errors.slice(0, 30)) console.error("  -", e);
    process.exit(1);
  }

  const outLocalesDir = path.join(WRITE_SITE_DIR, "locales");
  fs.mkdirSync(outLocalesDir, { recursive: true });
  const manifestLocales = [];

  for (const cfg of LOCALE_LIST) {
    const code = cfg.code;
    const js = serializeUiLocaleJs(code, byLocale[code]);
    fs.writeFileSync(path.join(outLocalesDir, `ui.${code}.js`), js, "utf8");
    manifestLocales.push({
      code,
      urlSegment: cfg.urlSegment,
      nativeName: cfg.nativeName,
      uiFile: `locales/ui.${code}.js`,
      sha256: sha256Text(js),
      keys: allKeys.length,
    });
  }

  const manifestJs = `(function () {\n  window.VICDATA_LOCALE_MANIFEST = ${JSON.stringify(
    {
      defaultLocale: "zh-Hans",
      fallbackLocale: "en",
      supported: SUPPORTED_LOCALES,
      locales: manifestLocales,
    },
    null,
    2,
  )};\n})();\n`;
  fs.writeFileSync(path.join(outLocalesDir, "manifest.js"), manifestJs, "utf8");

  const subsites = [];
  for (const sub of ["vc", "explorable-real-world-resources", "ra", "tr-rr-compat"]) {
    const res = buildSubsiteLocales(sub, lookupOfficialTerm, coreDict);
    if (res) subsites.push(res);
  }

  console.log(
    JSON.stringify(
      {
        build_ui_12_locales: "ok",
        elapsedSec: Number(((Date.now() - t0) / 1000).toFixed(2)),
        totalUiKeys: allKeys.length,
        validationErrors: 0,
        stats,
        subsites,
      },
      null,
      2,
    ),
  );
}

main();
