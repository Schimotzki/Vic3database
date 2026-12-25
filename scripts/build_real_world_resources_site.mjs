/**
 * Build script for the Explorable Real-World Resources standalone subsite.
 *
 * This script produces site/explorable-real-world-resources/ (or a custom --target).
 * It reuses the VC build pipeline in --resources-only mode and applies real-resources
 * overrides: title, URL, library switcher, config version, and standalone config.
 *
 * Usage:
 *   node scripts/build_real_world_resources_site.mjs [options]
 *
 * Options:
 *   --source <dir>          Main site directory (default: ./site)
 *   --target <dir>          Output directory (default: ./site/explorable-real-world-resources)
 *   --publish-target <dir>  Copy result here after build (must be inside project)
 *   --vc-database <dir>     VC database directory (required for data)
 *   --python <path>         Python executable (for asset builds)
 *   --skip-vc-assets        Skip VC asset sync step
 *   --help                  Print usage
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import vm from "node:vm";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { syncMissingCountryFlags } from "./sync_missing_country_flags.mjs";
import { localeFingerprintMismatches, slimResourceDataset } from "./lib/erwr-slim.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, "..");
const args = parseArgs(process.argv.slice(2));
const sourceSite = path.resolve(args.source || path.join(root, "site"));
const targetSite = path.resolve(args.target || path.join(root, "site", "explorable-real-world-resources"));
const publishTarget = args.publishTarget ? path.resolve(args.publishTarget) : "";
const vcBrandSource = path.join(root, "brand", "vc");

// 站点缓存后缀：取主站 index.html 里 styles.css 的 ?v= 值（每次发布统一换新），不在脚本里写死。
const ERWR_VERSION = readSiteToken(sourceSite);
const ERWR_HOME_STYLESHEET_VERSION = ERWR_VERSION;
// 网站版本号（不带 site- 前缀），用于 siteVersion 与页面上的 v1.x.xxx 显示。
const ERWR_SITE_VERSION = stripSitePrefix(ERWR_VERSION);
const ERWR_SITE_TITLE = "Explorable Real-World Resources";
const ERWR_SITE_URL = "https://www.vic3database.org/explorable-real-world-resources/";
const ERWR_SITE_DESCRIPTION_ZH = "Explorable Real-World Resources 是按现实地质储量重制的 Victoria 3 矿产、油田与耕地数据库，提供交互地图、地区特质筛选与地域资源人口统计工具。";
const ERWR_SITE_DESCRIPTION_EN = "Explorable Real-World Resources is a Victoria 3 database of realistic geological mineral, oilfield, and arable land data — with interactive maps, state trait filters, and resource statistics.";

assertDirectory(sourceSite, "main site directory");
assertDirectory(targetSite, "Real-World Resources target directory");
assertFile(path.join(targetSite, "data-index.js"), "real-resources data index");
assertFile(path.join(targetSite, "map-data.js"), "real-resources map index");
assertFile(path.join(targetSite, "assets", "map", "provinces.png"), "real-resources province map");

const copied = [];
// 内容确有变化的目标文件（相对 targetSite，正斜杠）。令牌只给这些资源升级，内容没变就不动。
const changedDest = new Set();
// 本次构建开始前的 map-data.js / provinces.png 指纹：构建后内容不变，manifest 里它们的令牌就不升级。
const mapDataHashBefore = fileSha(path.join(targetSite, "map-data.js"));
const provinceMapHashBefore = fileSha(path.join(targetSite, "assets", "map", "provinces.png"));
// 品牌图标是手工维护的（ERWR 暗松绿，与 VC 酒红不同）：目标里已有 assets/brand 就一律不覆盖，
// 只有全新目标（没有 assets/brand）才用 VC 品牌引导一份。
const keepManagedBrand = fs.existsSync(path.join(targetSite, "assets", "brand"));
// 仅保留子站独有的触发条件脚本，其余 app/*.js 与主站 100% 共用。
const ERWR_MANAGED_APP_FILES = new Set(["trigger-renderer.js"]);
const ERWR_MANAGED_LOCALE_FILES = new Set(["ui.en.js", "ui.zh-Hans.js", "manifest.js"]);
// ERWR core site files with bespoke structure/theming. Hand-maintained in git, so the generated
// versions below are only used to bootstrap a fresh target and never replace an existing file.
const ERWR_MANAGED_ROOT_FILES = new Set([
  "index.html", "vc-theme.css", "erwr-theme.css", "victorian-century-config.js",
]);

fs.rmSync(path.join(targetSite, "app", "content.js"), { force: true });
copyDirectory(path.join(sourceSite, "app"), path.join(targetSite, "app"), copied,
  (rel) => ERWR_MANAGED_APP_FILES.has(path.basename(rel)));
copyDirectory(path.join(sourceSite, "styles"), path.join(targetSite, "styles"), copied);
copyDirectory(path.join(sourceSite, "locales"), path.join(targetSite, "locales"), copied,
  (rel) => ERWR_MANAGED_LOCALE_FILES.has(path.basename(rel)));
// styles.css 是手工维护的：已存在时只升级 @import 令牌（只升不降，不增删导入行）；不存在才从主站引导。
syncStylesheetTokens(path.join(sourceSite, "styles.css"), path.join(targetSite, "styles.css"), copied);
// SKIP: vc-theme.css, index.html, victorian-century-config.js are ERWR-managed root files
copyAssets(path.join(sourceSite, "assets"), path.join(targetSite, "assets"), copied,
  (rel) => keepManagedBrand && rel.split(path.sep)[0] === "brand");
if (!keepManagedBrand && fs.existsSync(vcBrandSource)) copyDirectory(vcBrandSource, path.join(targetSite, "assets", "brand"), copied);
runEconomyAssetBuild(args.python, args.vcDatabase);
if (!args.skipVcAssets) runVcAssetSync(args.python, args.vcDatabase);
finalizeResourceDataset();
// 数据层瘦身（规则与依据见 scripts/lib/erwr-slim.mjs）：地域页数据约 80 MB -> 16 MB，页面文本不变。
const slimSizes = slimResourceDataset(targetSite);
const stale = localeFingerprintMismatches(targetSite);
if (stale.length) throw new Error(`ERWR locale fingerprints do not match after slimming: ${stale.join(", ")}`);
const slimTotals = Object.values(slimSizes).reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0]);
console.log(`erwr_slimming: ${(slimTotals[0] / 1048576).toFixed(1)} MB -> ${(slimTotals[1] / 1048576).toFixed(1)} MB across ${Object.keys(slimSizes).length} files`);
syncMissingCountryFlags(targetSite, sourceSite);
writeStandaloneFiles(copied);
publishStandaloneSite(copied);

console.log(JSON.stringify({
  real_world_resources_site_build: "ok",
  copied_files: copied.length,
  source: toProjectPath(sourceSite),
  target: toProjectPath(targetSite),
  publish_target: publishTarget ? toProjectPath(publishTarget) : "",
  vc_asset_sync: args.skipVcAssets ? "skipped" : "ok",
  economy_asset_build: "ok",
}, null, 2));

function parseArgs(values) {
  const parsed = { python: "", skipVcAssets: false, source: "", target: "", publishTarget: "", vcDatabase: "" };
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v === "--skip-vc-assets") {
      parsed.skipVcAssets = true;
    } else if (v === "--python" || v === "--source" || v === "--target" || v === "--publish-target" || v === "--vc-database") {
      const key = v === "--publish-target" ? "publishTarget" : v === "--vc-database" ? "vcDatabase" : v === "--python" ? "python" : v.slice(2);
      parsed[key] = values[i + 1] || "";
      if (!parsed[key]) throw new Error(`Missing value for ${v}`);
      i++;
    } else if (v === "--help" || v === "-h") {
      console.log("Usage: node scripts/build_real_world_resources_site.mjs [--source <dir>] [--target <dir>] [--publish-target <dir>] [--vc-database <dir>] [--python <path>] [--skip-vc-assets]");
      process.exit(0);
    } else if (v.startsWith("-")) {
      throw new Error(`Unknown flag: ${v}`);
    }
  }
  return parsed;
}

function writeStandaloneFiles(copied) {
  const keepManaged = (name) => ERWR_MANAGED_ROOT_FILES.has(name) && fs.existsSync(path.join(targetSite, name));
  if (!keepManaged("index.html")) {
    const sourceHtml = fs.readFileSync(path.join(sourceSite, "index.html"), "utf8");
    writeText(path.join(targetSite, "index.html"), buildStandaloneHtml(sourceHtml), copied);
  }
  if (!keepManaged("victorian-century-config.js")) {
    writeText(path.join(targetSite, "victorian-century-config.js"), standaloneConfigSource(), copied);
  }
  writeSiteManifest(copied);

  // site.webmanifest 是手工维护的：已存在就不写（图标内容不变，令牌也不动）；只在全新目标里引导生成。
  if (fs.existsSync(path.join(targetSite, "site.webmanifest"))) return;
  const sourceManifest = JSON.parse(fs.readFileSync(path.join(sourceSite, "site.webmanifest"), "utf8"));
  sourceManifest.name = ERWR_SITE_TITLE;
  sourceManifest.short_name = "Real Resources";
  sourceManifest.theme_color = "#D9E7E9";
  sourceManifest.background_color = "#D9E7E9";
  // 源清单的 src 可能已带 ?v=，先去掉再拼，避免出现两个 ?v=。
  for (const icon of sourceManifest.icons || []) icon.src = `${icon.src.split("?")[0]}?v=${ERWR_VERSION}`;
  writeText(path.join(targetSite, "site.webmanifest"), `${JSON.stringify(sourceManifest, null, 2)}\n`, copied);
}

function publishStandaloneSite(copied) {
  if (!publishTarget) return;
  const relative = path.relative(root, publishTarget);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Publish target must stay inside the project: ${publishTarget}`);
  }
  if (publishTarget === targetSite) {
    throw new Error("Publish target must differ from the Real-World Resources standalone directory.");
  }
  fs.rmSync(publishTarget, { recursive: true, force: true });
  copyDirectory(targetSite, publishTarget, copied);
}

function buildStandaloneHtml(sourceHtml) {
  let html = sourceHtml
    .replace('data-site="vanilla"', 'data-site="erwr"')
    .replace('b.href="/";', 'b.href="/explorable-real-world-resources/";')
    .replace('var rest=segs.slice(i);', 'if(segs[i]==="explorable-real-world-resources"||segs[i]==="real-resources")i+=1;var rest=segs.slice(i);')
    .replace(/styles\.css\?v=[^\"]+/, `styles.css?v=${ERWR_HOME_STYLESHEET_VERSION}`)
    .replace("<title>Vic3database</title>", `<title>${ERWR_SITE_TITLE}</title>`)
    .replaceAll('content="Vic3database 是 Victoria 3（维多利亚 3）原版游戏资料库，提供国家、文化、地域、公司、事件等资料、交互地图，以及公司产业求解器、公司建筑组合器、整合时间计算器和地域资源与人口统计工具。"', `content="${ERWR_SITE_DESCRIPTION_ZH}"`)
    .replace('property="og:title" content="Vic3database — Victoria 3 Database"', `property="og:title" content="${ERWR_SITE_TITLE}"`)
    .replace('property="og:description" content="Vic3database 是 Victoria 3（维多利亚 3）原版游戏资料库，提供国家、文化、地域、公司、事件等资料、交互地图，以及公司产业求解器、公司建筑组合器、整合时间计算器和地域资源与人口统计工具。"', `property="og:description" content="${ERWR_SITE_DESCRIPTION_EN}"`)
    .replace('property="og:url" content="https://www.vic3database.org/"', `property="og:url" content="${ERWR_SITE_URL}"`)
    .replace('data-i18n="home.title">维多利亚3资料站', `data-i18n="home.erwrDatabaseTitle">${ERWR_SITE_TITLE}`)
    .replaceAll("Vic3database", ERWR_SITE_TITLE)
    .replace(
      /<link rel="stylesheet" href="styles\/company-responsive\.css\?v=[^"]+"\s*\/?>/,
      (lastStylesheet) => `${lastStylesheet}\n    <link rel="stylesheet" href="vc-theme.css?v=${ERWR_VERSION}">`,
    )
    .replace(/\s*<label class="version-menu topbar-icon-select">[\s\S]*?<\/label>/, `
        <label class="version-menu topbar-icon-select">
          <img class="lucide-icon" src="assets/lucide/icons/milestone.svg" alt="" aria-hidden="true">
          <select id="standaloneLibrarySelect" aria-label="资料库切换" data-i18n-aria-label="ui.librarySwitch">
            <option value="real-world-resources" data-i18n="library.realWorldResources" selected>真实资源储量&amp;耕地</option>
            <option value="victorian-century" data-i18n="library.victorianCentury">维多利亚世纪</option>
            <option value="vic3" data-i18n="library.vic3">原版 1.15.3</option>
            <option value="realism-ai" data-i18n="library.realismAi">RA历史时间线 人物站</option>
            <option value="tr-rr-compat" data-i18n="library.trRrCompat">Tech&amp;Res - 真实资源兼容包</option>
          </select>
        </label>`)
    .replace(/\s*<label class="global-search-legacy-toggle">[\s\S]*?<\/label>/, "")
    .replace(/\s*<script src="site-manifest\.js[^\"]*"><\/script>/, "")
    .replace(/\s*<script src="announcement-data\.js[^\"]*"><\/script>/, "")
    .replace(/\s*<script src="versions\.js[^\"]*"><\/script>/, "")
    .replace(/\s*<script src="news-data\.js[^\"]*"><\/script>/, "")
    .replace(/\s*<blockquote id="homeHeroQuote"[\s\S]*?<\/blockquote>/, "")
    .replace(/\s*<!-- MAIN_SITE_SISTER_START -->[\s\S]*?<!-- MAIN_SITE_SISTER_END -->/, "");

  html = html
    .replaceAll(/(assets\/brand\/favicon-(?:16|32)\.png)\?v=[^"']+/g, `$1?v=${ERWR_VERSION}`)
    .replaceAll("assets/brand/apple-touch-icon.png", `assets/brand/apple-touch-icon.png?v=${ERWR_VERSION}`)
    .replaceAll("assets/brand/vicdata-icon-compact.svg", `assets/brand/vicdata-icon-compact.svg?v=${ERWR_VERSION}`)
    .replaceAll("assets/brand/vicdata-icon-64.png", `assets/brand/vicdata-icon-64.png?v=${ERWR_VERSION}`)
    .replaceAll("assets/brand/vicdata-icon.svg", `assets/brand/vicdata-icon.svg?v=${ERWR_VERSION}`);

  html = html.replace(
    /\s*<script src="assets\/flags\/country-flags\.js[^\"]*"><\/script>/,
    `\n    <script src="victorian-century-config.js?v=${ERWR_VERSION}"></script>\n    <script src="site-manifest.js?v=${ERWR_VERSION}"></script>\n    <script src="assets/flags/country-flags.js?v=${ERWR_VERSION}"></script>`,
  );
  if (!html.includes("app/site-manifest.js")) {
    html = html.replace(
      /\s*<script src="app\/runtime\.js[^\"]*"><\/script>/,
      `\n    <script src="app/site-manifest.js?v=${ERWR_VERSION}"></script>\n    <script src="app/router.js?v=${ERWR_VERSION}"></script>\n    <script src="app/runtime.js?v=${ERWR_VERSION}"></script>`,
    );
  }

  return html;
}

function standaloneConfigSource() {
  const webpAssetPaths = [];
  return `window.VICTORIAN_CENTURY_SITE_CONFIG = Object.freeze({\n  siteTitle: "${ERWR_SITE_TITLE}",\n  victoria3Version: "1.15.3",\n  resourcesOnly: true,\n  provinceMap: "assets/map/provinces.png?v=${ERWR_VERSION}",\n  dataIndex: "data-index.js",\n  mapData: "map-data.js?v=${ERWR_VERSION}",\n  dataRoot: ".",\n  localeRoot: "locales",\n  webpAssetPaths: ${JSON.stringify(webpAssetPaths)},\n});\n`;
}

function standaloneSiteManifestSource() {
  const webpAssetPaths = [];
  const manifestObj = {
    id: "real-world-resources",
    slug: "explorable-real-world-resources",
    slugAliases: ["real-resources"],
    basePath: "/explorable-real-world-resources/",
    isStandalone: true,
    siteVersion: ERWR_SITE_VERSION,
    victoria3Version: "1.15.3",
    title: {
      "zh-Hans": "真实资源储量 & 耕地 资料站",
      en: ERWR_SITE_TITLE,
    },
    bodyClasses: ["resources-only"],
    theme: {
      cornerIcon: "assets/dlc/dlc_vc.png",
      badgeIcon: "",
    },
    features: {
      resourceSubsiteDetail: true,
      singleRowTraitFamily: false,
    },
    data: {
      dataIndex: "data-index.js",
      mapData: `map-data.js?v=${ERWR_VERSION}`,
      provinceMap: `assets/map/provinces.png?v=${ERWR_VERSION}`,
      dataRoot: ".",
      localeRoot: "locales",
      preloadAllChunks: false,
      webpAssetPaths,
      supportsVersionSwitch: false,
    },
    modules: {
      views: ["home", "region", "settings", "about"],
      routes: ["", "home", "region", "state-region", "strategic-region", "geographic-region", "settings", "about"],
      characterTabs: [],
      showNews: false,
      showMap: true,
      skipNonCharacterFilters: false,
    },
    entities: {
      linkable: ["region", "stateRegion", "strategicRegion", "geographicRegion", "stateTrait"],
      fallbackMode: "disable",
      filterRoutes: [],
    },
    search: {
      kinds: ["region", "stateRegion", "strategicRegion", "geographicRegion", "stateTrait"],
    },
    home: {
      mode: "resources",
    },
    about: {
      mode: "standard",
      siteName: ERWR_SITE_TITLE,
      sourceKey: "about.sourceVc",
      tagGroupIds: "*",
      showSpecialRule: true,
      statusDemoMode: "standard",
      stats: [
        { type: "version", labelKey: "about.currentVersion" },
        { type: "count", field: "countries", labelKey: "nav.country" },
        { type: "landStateRegions", labelKey: "nav.region", statKey: "region" },
        { type: "count", field: "cultures", labelKey: "nav.culture" },
        { type: "count", field: "companies", labelKey: "nav.company" },
        { type: "count", field: "ideologies", labelKey: "nav.ideology" },
      ],
    },
    settings: {
      mode: "standard",
      hidePlayerEasterEggsDefault: false,
    },
    localeOverrides: {
      "zh-Hans": {
        "erwr.siteTitle": "真实资源储量 & 耕地 资料站",
        "erwr.hero.title": "真实资源储量&耕地模组资料站",
        "erwr.hero.intro1": "本模组原为《维多利亚世纪》中的真实地图资源模块，现以独立形式发布，兼容所有未修改地图的模组。",
        "erwr.hero.intro2": "模组依据现实储量清单与历史产量记录（如 FAOSTAT、BGS 等统计），结合矿石品位与开采条件系数，重制了全球耕地以及煤、铁、铜、铅、硫、金、石油、渔业、捕鲸等资源分布；同时让铁矿、煤矿、铜矿等常规矿产与石油、橡胶一样，可随进程逐步被勘探发现。",
        "erwr.search.placeholder": "搜索地域、战略区域、地区特质……",
        "erwr.hero.navRegion": "地区资源地图",
        "erwr.hero.navRegionDesc": "按资源潜力、MAPI 与地形浏览全球各州分布",
        "erwr.hero.navStats": "资源与人口统计器",
        "erwr.hero.navStatsDesc": "按多州组合汇总矿产储量、耕地与可发现资源",
        "erwr.hero.navSteam": "Steam 模组页",
        "erwr.hero.navSteamDesc": "查看模组订阅、更新日志与兼容性说明",
        "erwr.hero.navDownload": "下载高清资源分布图",
        "erwr.hero.navDownloadDesc": "打包获取 12 张 8K 全球矿产与耕地分布图",
        "erwr.diff.toggle": "对比原版",
        "erwr.diff.added": "mod新增",
        "erwr.diff.removed": "mod删除",
        "erwr.diff.adjusted": "mod调整",
        "erwr.diff.vanillaEffect": "原版效果",
        "erwr.siteVersionBadge": `v${ERWR_SITE_VERSION}`,
        "erwr.siteVersionLine": `站点 v${ERWR_SITE_VERSION} · 游戏基线 1.15.3`,
      },
      en: {
        "erwr.siteTitle": ERWR_SITE_TITLE,
        "erwr.hero.title": "Explorable Real-World Resources Database",
        "erwr.hero.intro1": "Originally the real-world map resource module of Victorian Century, this standalone mod is compatible with all mods that do not alter the map.",
        "erwr.hero.intro2": "Built from real-world resource inventories and historical production records (such as FAOSTAT and BGS) weighted by ore grade and extraction conditions, it rebuilds global arable land alongside coal, iron, copper, lead, sulfur, gold, oil, fisheries, and whaling—while making everyday ores like iron, coal, and copper discoverable over time just like oil and rubber.",
        "erwr.search.placeholder": "Search regions, strategic regions, state traits…",
        "erwr.hero.navRegion": "Resource Map",
        "erwr.hero.navRegionDesc": "Browse global state deposits, MAPI, and terrain layers",
        "erwr.hero.navStats": "Resource & Population Statistics",
        "erwr.hero.navStatsDesc": "Aggregate mineral reserves, arable land, and discoverables across states",
        "erwr.hero.navSteam": "Steam Workshop Page",
        "erwr.hero.navSteamDesc": "Open the Steam Workshop page for downloads and changelogs",
        "erwr.hero.navDownload": "Download High-Res Resource Map",
        "erwr.hero.navDownloadDesc": "Download the complete pack of twelve 8K global resource maps",
        "erwr.diff.toggle": "Compare Vanilla",
        "erwr.diff.added": "mod added",
        "erwr.diff.removed": "mod removed",
        "erwr.diff.adjusted": "mod modified",
        "erwr.diff.vanillaEffect": "vanilla effect",
        "erwr.siteVersionBadge": `v${ERWR_SITE_VERSION}`,
        "erwr.siteVersionLine": `Site v${ERWR_SITE_VERSION} · Base Game 1.15.3`,
      },
    },
  };
  return `window.VICDATA_SITE_MANIFEST = Object.freeze(${JSON.stringify(manifestObj, null, 2)});\n`;
}

function finalizeResourceDataset() {
  for (const file of fs.readdirSync(targetSite)) {
    if (/^(?:data-content|data-events|locale-content|locale-events)\b/.test(file)) fs.rmSync(path.join(targetSite, file), { force: true });
  }
  const changelogDir = path.join(targetSite, "changelogs");
  if (fs.existsSync(changelogDir)) fs.rmSync(changelogDir, { recursive: true, force: true });
  const readGlobal = (file, key) => {
    const context = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(targetSite, file), "utf8"), context);
    return context.window[key];
  };
  const index = readGlobal("data-index.js", "VIC3_DATA_INDEX");
  delete index.chunks.content;
  delete index.chunks.event;
  delete index.locales.content;
  for (const locale of index.locales.supported) delete index.locales.chunks[locale].event;
  const search = readGlobal("search-index.js", "VIC3_SEARCH_INDEX");
  search.entries = search.entries.filter((entry) => ["region", "strategicRegion", "geographicRegion"].includes(entry.kind));
  writeText(path.join(targetSite, "data-index.js"), `window.VIC3_DATA_INDEX = ${JSON.stringify(index)};\n`, []);
  writeText(path.join(targetSite, "search-index.js"), `window.VIC3_SEARCH_INDEX = ${JSON.stringify(search)};\n`, []);
}

function runEconomyAssetBuild(python, vcDatabase) {
  if (!vcDatabase) return;
  const buildScript = path.join(scriptDir, "build_economy_assets.py");
  if (!fs.existsSync(buildScript)) return;
  const result = spawnSync(python || "python3", [buildScript, "--database", vcDatabase, "--output", path.join(targetSite, "assets")], { stdio: "inherit" });
  if (result.status !== 0) throw new Error("Economy asset build failed");
}

function runVcAssetSync(python, vcDatabase) {
  if (!vcDatabase) return;
  const syncScript = path.join(scriptDir, "sync_victorian_century_assets.py");
  if (!fs.existsSync(syncScript)) return;
  const result = spawnSync(python || "python3", [syncScript, "--database", vcDatabase, "--output", path.join(targetSite, "assets")], { stdio: "inherit" });
  if (result.status !== 0) throw new Error("VC asset sync failed");
}

function copyDirectory(src, dest, copied, shouldSkip) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    const rel = path.relative(src, srcPath);
    if (shouldSkip && shouldSkip(rel)) continue;
    if (entry.isDirectory()) {
      copyDirectory(srcPath, destPath, copied, shouldSkip);
    } else {
      copyFile(srcPath, destPath, copied);
    }
  }
}

function copyFile(src, dest, copied) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (!sameFileContent(src, dest)) {
    fs.copyFileSync(src, dest);
    changedDest.add(path.relative(targetSite, dest).split(path.sep).join("/"));
  }
  if (copied) copied.push(dest);
}

function sameFileContent(a, b) {
  if (!fs.existsSync(b)) return false;
  if (fs.statSync(a).size !== fs.statSync(b).size) return false;
  return fs.readFileSync(a).equals(fs.readFileSync(b));
}

function copyAssets(src, dest, copied, shouldSkip) {
  if (!fs.existsSync(src)) return;
  copyDirectory(src, dest, copied, shouldSkip);
}

function writeText(dest, text, copied) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, text, "utf8");
  if (copied) copied.push(dest);
}

function stripSitePrefix(token) {
  return String(token || "").replace(/^site-/, "").replace(/^v/, "");
}

// "site-1.16.001" -> [1, 16, 1]；不是 site-1.x.xxx 形式的旧令牌（如 20260829-xxx）视为最低。
function parseSiteToken(token) {
  const m = /^site-(\d+)\.(\d+)\.(\d+)$/.exec(String(token || ""));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function compareSiteTokens(a, b) {
  const pa = parseSiteToken(a);
  const pb = parseSiteToken(b);
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  return 0;
}

function maxSiteToken(a, b) {
  return compareSiteTokens(a, b) >= 0 ? a : b;
}

function fileSha(file) {
  if (!fs.existsSync(file)) return "";
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

// 令牌升级：目标已有令牌 current，主站同名资源令牌 mainToken；内容确有变化时必须换新令牌。
// 只升不降：结果永远不低于 current；内容变了但令牌没升时，用本次站点令牌。
function upgradeToken(current, mainToken, contentChanged) {
  let next = mainToken ? maxSiteToken(current, mainToken) : current;
  if (contentChanged && compareSiteTokens(next, current) <= 0) next = maxSiteToken(current, ERWR_VERSION);
  return next;
}

function syncStylesheetTokens(sourceFile, targetFile, copiedList) {
  const sourceText = fs.readFileSync(sourceFile, "utf8");
  if (!fs.existsSync(targetFile)) {
    writeText(targetFile, sourceText, copiedList);
    return;
  }
  const importPattern = /(@import url\("(styles\/[^"?]+)\?v=)([^"]+)("\))/g;
  const mainTokens = new Map();
  for (const m of sourceText.matchAll(importPattern)) mainTokens.set(m[2], m[3]);
  const current = fs.readFileSync(targetFile, "utf8");
  const next = current.replace(importPattern, (all, head, name, token, tail) =>
    `${head}${upgradeToken(token, mainTokens.get(name), changedDest.has(name))}${tail}`);
  if (next !== current) fs.writeFileSync(targetFile, next, "utf8");
}

function writeSiteManifest(copiedList) {
  const file = path.join(targetSite, "site-manifest.js");
  if (!fs.existsSync(file)) {
    writeText(file, standaloneSiteManifestSource(), copiedList);
    return;
  }
  // site-manifest.js 是手工维护的：只做令牌与版本号的最小替换，其余原样保留（含换行符）。
  const current = fs.readFileSync(file, "utf8");
  const existingVersion = /"siteVersion":\s*"([^"]*)"/.exec(current)?.[1] || "";
  const version = stripSitePrefix(maxSiteToken(`site-${stripSitePrefix(existingVersion)}`, ERWR_VERSION));
  const mapDataChanged = fileSha(path.join(targetSite, "map-data.js")) !== mapDataHashBefore;
  const provinceMapChanged = fileSha(path.join(targetSite, "assets", "map", "provinces.png")) !== provinceMapHashBefore;
  const bump = (re, changed) => (all, head, token, tail) => `${head}${upgradeToken(token, "", changed)}${tail}`;
  const next = current
    .replace(/("siteVersion":\s*")[^"]*(")/, `$1${version}$2`)
    .replace(/("erwr\.siteVersion(?:Badge|Line)":\s*"[^"]*?)v(?:site-)?\d+\.\d+\.\d+/g, `$1v${version}`)
    .replace(/("mapData":\s*"map-data\.js\?v=)([^"]+)(")/, bump(null, mapDataChanged))
    .replace(/("provinceMap":\s*"assets\/map\/provinces\.png\?v=)([^"]+)(")/, bump(null, provinceMapChanged));
  if (next !== current) fs.writeFileSync(file, next, "utf8");
}

function readSiteToken(site) {
  const html = fs.readFileSync(path.join(site, "index.html"), "utf8");
  const token = /href="styles\.css\?v=([^"]+)"/.exec(html)?.[1];
  if (!token) throw new Error(`Cannot read the site cache token from ${path.join(site, "index.html")}`);
  return token;
}

function assertDirectory(dir, label) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new Error(`Missing ${label}: ${dir}`);
  }
}

function assertFile(file, label) {
  if (!fs.existsSync(file)) {
    throw new Error(`Missing ${label}: ${file}`);
  }
}

function toProjectPath(absPath) {
  return path.relative(root, absPath);
}

