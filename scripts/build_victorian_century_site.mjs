import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import vm from "node:vm";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { syncMissingCountryFlags } from "./sync_missing_country_flags.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, "..");
const args = parseArgs(process.argv.slice(2));
const sourceSite = path.resolve(args.source || path.join(root, "site"));
const targetSite = path.resolve(args.target || path.join(root, "Victorian Century Database"));
const publishTarget = args.publishTarget ? path.resolve(args.publishTarget) : "";
const vcBrandSource = path.join(root, "brand", "vc");
// 站点缓存后缀：取主站 index.html 里 styles.css 的 ?v= 值（每次发布统一换新），不在脚本里写死。
const siteToken = readSiteToken(sourceSite);

assertDirectory(sourceSite, "main site directory");
assertDirectory(targetSite, "Victorian Century standalone directory");
assertFile(path.join(targetSite, "data-index.js"), "VC data index");
assertFile(path.join(targetSite, "map-data.js"), "VC map index");
assertFile(path.join(targetSite, "assets", "map", "provinces.png"), "VC province map");
assertFile(path.join(vcBrandSource, "vicdata-icon.svg"), "VC brand source icon");

const copied = [];
fs.rmSync(path.join(targetSite, "app", "content.js"), { force: true });
copyDirectory(path.join(sourceSite, "app"), path.join(targetSite, "app"), copied);
copyDirectory(path.join(sourceSite, "styles"), path.join(targetSite, "styles"), copied);
copyDirectory(path.join(sourceSite, "locales"), path.join(targetSite, "locales"), copied);
const vcStylesheet = fs.readFileSync(path.join(sourceSite, "styles.css"), "utf8");
writeText(path.join(targetSite, "styles.css"), vcStylesheet, copied);
copyFile(path.join(sourceSite, "victorian-century-theme.css"), path.join(targetSite, "vc-theme.css"), copied);
copyAssets(path.join(sourceSite, "assets"), path.join(targetSite, "assets"), copied);
copyDirectory(vcBrandSource, path.join(targetSite, "assets", "brand"), copied);
runEconomyAssetBuild(args.python, args.vcDatabase);
if (!args.resourcesOnly) runContentBuild(args.vcDatabase);
if (!args.resourcesOnly) runEventIconBuild(args.python, args.vcDatabase);
if (!args.resourcesOnly) syncVcCharacterPortraits(copied);
if (!args.resourcesOnly) runCharacterBuild(args.vcDatabase);
if (!args.skipVcAssets) runVcAssetSync(args.python, args.vcDatabase);
if (args.resourcesOnly) finalizeResourceDataset();
syncMissingCountryFlags(targetSite, sourceSite);
writeStandaloneFiles(copied);
publishStandaloneSite(copied);

console.log(JSON.stringify({
  victorian_century_site_build: "ok",
  copied_files: copied.length,
  source: toProjectPath(sourceSite),
  target: toProjectPath(targetSite),
  publish_target: publishTarget ? toProjectPath(publishTarget) : "",
  vc_asset_sync: args.skipVcAssets ? "skipped" : "ok",
  economy_asset_build: "ok",
}, null, 2));

function parseArgs(values) {
  const parsed = { python: "", skipVcAssets: false, resourcesOnly: false, source: "", target: "", publishTarget: "", vcDatabase: "", vcPortraitsSource: "" };
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (value === "--resources-only") {
      parsed.resourcesOnly = true;
    } else if (value === "--python") {
      parsed.python = values[index + 1] || "";
      index += 1;
    } else if (value === "--skip-vc-assets") {
      parsed.skipVcAssets = true;
    } else if (value === "--source" || value === "--target" || value === "--publish-target" || value === "--vc-database" || value === "--vc-portraits-source") {
      const key = value === "--publish-target" ? "publishTarget" : value === "--vc-database" ? "vcDatabase" : value === "--vc-portraits-source" ? "vcPortraitsSource" : value.slice(2);
      parsed[key] = values[index + 1] || "";
      if (!parsed[key]) throw new Error(`Missing value for ${value}`);
      index += 1;
    } else if (value === "--help" || value === "-h") {
      console.log("Usage: node scripts/build_victorian_century_site.mjs [--source <dir>] [--target <dir>] [--publish-target <dir>] [--vc-database <dir>] [--vc-portraits-source <dir>] [--python <path>] [--skip-vc-assets]");
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${value}`);
    }
  }
  return parsed;
}

function copyAssets(source, target, copied) {
  copyDirectory(source, target, copied, (relative) => (
    relative === "brand"
    || relative === "character-portraits"
    || relative === path.join("map", "provinces.png")
  ));
}

function copyDirectory(source, target, copied, shouldSkip = () => false, relative = "") {
  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const entryRelative = relative ? path.join(relative, entry.name) : entry.name;
    if (shouldSkip(entryRelative)) continue;
    const sourcePath = path.join(source, entry.name);
    const targetPath = path.join(target, entry.name);
    if (entry.isDirectory()) {
      copyDirectory(sourcePath, targetPath, copied, shouldSkip, entryRelative);
    } else if (entry.isFile()) {
      copyFile(sourcePath, targetPath, copied);
    }
  }
}

function copyFile(source, target, copied) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
  copied.push(toProjectPath(target));
}

function writeStandaloneFiles(copied) {
  const sourceHtml = fs.readFileSync(path.join(sourceSite, "index.html"), "utf8");
  const standaloneHtml = buildStandaloneHtml(sourceHtml);
  writeText(path.join(targetSite, "index.html"), standaloneHtml, copied);
  writeText(path.join(targetSite, "victorian-century-config.js"), standaloneConfigSource(), copied);
  writeText(path.join(targetSite, "site-manifest.js"), standaloneSiteManifestSource(), copied);
  // VC 站有自己的资讯板块：公告与资讯数据文件随页面发布（目前内容与主站相同，以后可拆成 VC 专属数据）。
  for (const file of ["announcement-data.js", "news-data.js"]) copyFile(path.join(sourceSite, file), path.join(targetSite, file), copied);

  const sourceManifest = JSON.parse(fs.readFileSync(path.join(sourceSite, "site.webmanifest"), "utf8"));
  sourceManifest.name = "Victorian Century Database";
  sourceManifest.short_name = "Victorian Century";
  sourceManifest.theme_color = args.resourcesOnly ? "#1f3026" : "#451e25";
  sourceManifest.background_color = args.resourcesOnly ? "#181a19" : "#1a1919";
  // 源清单的 src 已带 ?v=，先去掉再拼，避免出现两个 ?v=。
  for (const icon of sourceManifest.icons || []) icon.src = `${icon.src.split("?")[0]}?v=${siteToken}`;
  writeText(path.join(targetSite, "site.webmanifest"), `${JSON.stringify(sourceManifest, null, 2)}\n`, copied);
}

function publishStandaloneSite(copied) {
  if (!publishTarget) return;
  const relative = path.relative(root, publishTarget);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Publish target must stay inside the project: ${publishTarget}`);
  }
  if (publishTarget === targetSite) {
    throw new Error("Publish target must differ from the Victorian Century standalone directory.");
  }
  fs.rmSync(publishTarget, { recursive: true, force: true });
  copyDirectory(targetSite, publishTarget, copied);
}

function buildStandaloneHtml(sourceHtml) {
  const slug = args.resourcesOnly ? "explorable-real-world-resources" : "vc";
  let html = sourceHtml
    .replace('data-site="vanilla"', `data-site="${args.resourcesOnly ? "erwr" : "vc"}"`)
    .replace('b.href="/";', `b.href="/${slug}/";`)
    .replace('var rest=segs.slice(i);', `if(segs[i]==="${slug}")i+=1;var rest=segs.slice(i);`)
    .replace(/styles\.css\?v=[^\"]+/, `styles.css?v=${siteToken}`)
    .replace("<title>Vic3database</title>", "<title>Victorian Century Database</title>")
    .replaceAll('content="Vic3database 是 Victoria 3（维多利亚 3）原版游戏资料库，提供国家、文化、地域、公司、事件等资料、交互地图，以及公司产业求解器、公司建筑组合器、整合时间计算器和地域资源与人口统计工具。"', 'content="Victorian Century Database 是 Victoria 3（维多利亚 3）的 Victorian Century 模组资料库，提供模组国家、文化、地域、公司、事件等资料、交互地图，以及公司产业求解器、公司建筑组合器、整合时间计算器和地域资源与人口统计工具。"')
    .replace('property="og:title" content="Vic3database — Victoria 3 Database"', 'property="og:title" content="Victorian Century Database"')
    .replace('property="og:description" content="Vic3database 是 Victoria 3（维多利亚 3）原版游戏资料库，提供国家、文化、地域、公司、事件等资料、交互地图，以及公司产业求解器、公司建筑组合器、整合时间计算器和地域资源与人口统计工具。"', 'property="og:description" content="Victorian Century Database 是 Victoria 3（维多利亚 3）的 Victorian Century 模组资料库，提供模组国家、文化、地域、公司、事件等资料、交互地图，以及公司产业求解器、公司建筑组合器、整合时间计算器和地域资源与人口统计工具。"')
    .replace('property="og:url" content="https://www.vic3database.org/"', 'property="og:url" content="https://www.vic3database.org/vc/"')
    .replace(
      /<div class="home-hero-title-group">\s*<h1 data-i18n="home.title">维多利亚3资料站<\/h1>\s*<\/div>/,
      `<div class="home-hero-title-group has-icon">\r\n            <img class="home-hero-icon" src="assets/home/victorian-century-crystal-palace.webp?v=site-1.7.000" alt="" aria-hidden="true" width="60" height="60">\r\n            <h1 data-i18n="home.vcDatabaseTitle">维多利亚世纪模组资料站</h1>\r\n          </div>`,
    )
    .replaceAll("Vic3database", "Victorian Century")
    .replace(
      /<link rel="stylesheet" href="styles\/company-responsive\.css\?v=[^"]+"\s*\/?>/,
      (lastStylesheet) => `${lastStylesheet}\n    <link rel="stylesheet" href="vc-theme.css?v=20260807-wine-plum-evergreen4">`,
    )
    .replace(/\s*<label class="version-menu topbar-icon-select">[\s\S]*?<\/label>/, `
        <label class="version-menu topbar-icon-select">
          <img class="lucide-icon" src="assets/lucide/icons/milestone.svg" alt="" aria-hidden="true">
          <select id="standaloneLibrarySelect" aria-label="资料库切换" data-i18n-aria-label="ui.librarySwitch">
            <option value="victorian-century" data-i18n="library.victorianCentury" selected>Victorian Century</option>
            <option value="vic3" data-i18n="library.vic3">原版 1.15.3</option>
            <option value="real-world-resources" data-i18n="library.realWorldResources">真实资源储量&amp;耕地</option>
            <option value="realism-ai" data-i18n="library.realismAi">RA历史时间线 人物站</option>
            <option value="tr-rr-compat" data-i18n="library.trRrCompat">Tech&amp;Res - 真实资源兼容包</option>
          </select>
        </label>`)
    .replace(/\s*<label class="global-search-legacy-toggle">[\s\S]*?<\/label>/, "")
    .replace(/\s*<script src="site-manifest\.js[^\"]*"><\/script>/, "")
    .replace(/\s*<script src="versions\.js[^\"]*"><\/script>/, "")
    .replace(
      /<blockquote id="homeHeroQuote"[\s\S]*?<\/blockquote>/,
      `<blockquote id="homeHeroQuote" class="home-quote home-quote-vc" data-home-quote="vc">
          <p class="home-quote-text">这个世纪将会为自己所取得的成就而自豪——它将留给人类一个高尚的信条：无论如何，都会有<strong class="home-quote-em">进步</strong>的那一天；即使未来的人们可能将不得不怀着迷茫破碎的灵魂在恐怖深渊中如瞎子般地摸索，即使人们的权利、自由和安宁，以及曾经带来庇护的太平世界都可能被暴风雨所摧毁，人们将仍然会抬头仰望那些曾经照亮过人类年少时代的星辰，并以从那个光辉世纪那里所继承下来的信条安慰自己：</p>
          <p class="home-quote-text">在属于<strong class="home-quote-em">科学</strong>，这个<strong class="home-quote-em">进步的天使</strong>所创造的永恒前进中，所有的倒退都只不过是<strong class="home-quote-finale">一个间歇</strong>。</p>
          <footer class="home-quote-cite">—— <a class="home-quote-author-link" href="https://steamcommunity.com/profiles/76561198866770890" target="_blank" rel="noreferrer"><strong>剑中自有诗意</strong></a>，《维多利亚世纪》作者，2026年11月9日</footer>
        </blockquote>`,
    )
    .replace(/\s*<!-- MAIN_SITE_SISTER_START -->[\s\S]*?<!-- MAIN_SITE_SISTER_END -->/, "");

  html = html
    .replaceAll(/(assets\/brand\/(?:favicon-(?:16|32)\.png|apple-touch-icon\.png|vicdata-icon-compact\.svg|vicdata-icon\.svg))(?:\?v=[^"']+)?/g, `$1?v=${siteToken}`);

  html = html.replace(
    /\s*<script src="assets\/flags\/country-flags\.js[^\"]*"><\/script>/,
    "\n    <script src=\"victorian-century-config.js?v=20260728-vc-standalone\"></script>\n    <script src=\"site-manifest.js?v=" + siteToken + "\"></script>\n    <script src=\"assets/flags/country-flags.js?v=" + siteToken + "\"></script>",
  );
  if (!html.includes("app/site-manifest.js")) {
    html = html.replace(
      /\s*<script src="app\/runtime\.js[^\"]*"><\/script>/,
      `\n    <script src="app/site-manifest.js?v=${siteToken}"></script>\n    <script src="app/router.js?v=${siteToken}"></script>\n    <script src="app/runtime.js?v=${siteToken}"></script>`,
    );
  }
  if (args.resourcesOnly) {
    html = html.replaceAll(/v=20261105-1\.15\.0/g, `v=${siteToken}`)
      .replace("victorian-century-config.js?v=20260728-vc-standalone", `victorian-century-config.js?v=${siteToken}`);
  } else {
    html = html.replace("victorian-century-config.js?v=20260728-vc-standalone", `victorian-century-config.js?v=${siteToken}`);
  }
  return html;
}

function standaloneConfigSource() {
  const manifestFile = path.join(targetSite, "assets", "victorian-century-assets.json");
  const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
  const webpAssetPaths = (manifest.assets || [])
    .filter((asset) => asset.webp)
    .map((asset) => `assets/${asset.path}`)
    .sort();
  const resourceConfig = args.resourcesOnly ? '  resourcesOnly: true,\n  provinceMap: "assets/map/provinces.png?v=' + siteToken + '",\n' : "";
  const mapVersion = siteToken;
  return `window.VICTORIAN_CENTURY_SITE_CONFIG = Object.freeze({\n  siteTitle: "Victorian Century Database",\n  victoria3Version: "1.15.3",\n${resourceConfig}  dataIndex: "data-index.js",\n  mapData: "map-data.js?v=${mapVersion}",\n  dataRoot: ".",\n  localeRoot: "locales",\n  webpAssetPaths: ${JSON.stringify(webpAssetPaths)},\n});\n`;
}

function standaloneSiteManifestSource() {
  const manifestFile = path.join(targetSite, "assets", "victorian-century-assets.json");
  const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
  const webpAssetPaths = (manifest.assets || [])
    .filter((asset) => asset.webp)
    .map((asset) => `assets/${asset.path}`)
    .sort();
  const isRes = Boolean(args.resourcesOnly);
  const manifestObj = {
    id: isRes ? "real-world-resources" : "victorian-century",
    slug: isRes ? "explorable-real-world-resources" : "vc",
    slugAliases: isRes ? ["real-resources"] : [],
    basePath: isRes ? "/explorable-real-world-resources/" : "/vc/",
    isStandalone: true,
    victoria3Version: "1.15.3",
    title: {
      "zh-Hans": isRes ? "真实资源储量 & 耕地 资料站" : "Victorian Century Database",
      en: isRes ? "Explorable Real-World Resources" : "Victorian Century Database",
    },
    bodyClasses: isRes ? ["resources-only"] : [],
    theme: {
      cornerIcon: "assets/dlc/dlc_vc.png",
      badgeIcon: "",
    },
    features: {
      resourceSubsiteDetail: isRes,
      singleRowTraitFamily: false,
    },
    data: {
      dataIndex: "data-index.js",
      mapData: `map-data.js?v=${siteToken}`,
      provinceMap: isRes ? `assets/map/provinces.png?v=${siteToken}` : "assets/map/provinces.png",
      dataRoot: ".",
      localeRoot: "locales",
      preloadAllChunks: false,
      webpAssetPaths,
      supportsVersionSwitch: false,
    },
    modules: {
      views: isRes ? ["home", "region", "settings", "about"] : "*",
      routes: isRes ? ["", "home", "region", "state-region", "strategic-region", "geographic-region", "settings", "about"] : "*",
      characterTabs: isRes ? [] : "*",
      showNews: !isRes,
      showMap: true,
      skipNonCharacterFilters: false,
    },
    entities: {
      linkable: isRes ? ["region", "stateRegion", "strategicRegion", "geographicRegion", "stateTrait"] : "*",
      fallbackMode: isRes ? "disable" : "text",
      filterRoutes: [],
    },
    search: {
      kinds: isRes ? ["region", "stateRegion", "strategicRegion", "geographicRegion", "stateTrait"] : "*",
    },
    home: {
      mode: isRes ? "resources" : "standard",
    },
    about: {
      mode: "standard",
      siteName: isRes ? "Explorable Real-World Resources" : "Victorian Century",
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
      "zh-Hans": {},
      en: {},
    },
  };
  return `window.VICDATA_SITE_MANIFEST = Object.freeze(${JSON.stringify(manifestObj, null, 2)});\n`;
}

function finalizeResourceDataset() {
  for (const file of fs.readdirSync(targetSite)) {
    if (/^(?:data-content|data-events|data-characters|data-character-portraits|locale-content|locale-events|locale-characters)\b/.test(file)) fs.rmSync(path.join(targetSite, file), { force: true });
  }
  const changelogDir = path.join(targetSite, "changelogs");
  if (fs.existsSync(changelogDir)) fs.rmSync(changelogDir, { recursive: true, force: true });
  const readGlobal = (file, key) => {
    const context = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(targetSite, file), "utf8"), context);
    return context.window[key];
  };
  const index = readGlobal("data-index.js", "VIC3_DATA_INDEX");
  // Old VC content remains in the backup and on disk, but is not part of this dataset.
  delete index.chunks.content;
  delete index.chunks.event;
  delete index.chunks.character;
  delete index.locales.content;
  for (const locale of index.locales.supported) {
    delete index.locales.chunks[locale].event;
    delete index.locales.chunks[locale].character;
  }
  const search = readGlobal("search-index.js", "VIC3_SEARCH_INDEX");
  search.entries = search.entries.filter((entry) => ["region", "strategicRegion", "geographicRegion"].includes(entry.kind));
  const traits = new Map(readGlobal("data-regions.js", "VIC3_DATA_CHUNK").stateRegions.flatMap((region) => region.traits || []).map((trait) => [trait.key, trait]));
  const messages = {};
  for (const locale of index.locales.supported) {
    const context = { window: {} };
    for (const file of index.locales.chunks[locale].region.files) vm.runInNewContext(fs.readFileSync(path.join(targetSite, file.path), "utf8"), context);
    messages[locale] = Object.assign({}, ...Object.values(context.window.VIC3_LOCALE_CHUNKS).map((chunk) => chunk.messages));
  }
  for (const trait of traits.values()) search.entries.push({
    kind: "stateTrait", id: `stateTrait:${trait.key}`, key: trait.key,
    names: Object.fromEntries(index.locales.supported.map((locale) => [locale, messages[locale][trait.loc.name] || trait.key])),
  });
  const source = `window.VIC3_SEARCH_INDEX = ${JSON.stringify(search)};\n`;
  fs.writeFileSync(path.join(targetSite, "search-index.js"), source);
  index.locales.search_index.sha256 = createHash("sha256").update(source).digest("hex");
  const provenance = JSON.parse(fs.readFileSync(path.join(path.resolve(args.vcDatabase), "resource-source.json"), "utf8"));
  if (provenance.published_file_id !== "3459869359" || provenance.base_game_version !== index.meta.victoria3_version) throw new Error("Resource source does not match the database");
  index.meta.resource_source = provenance;
  if (index.meta) {
    delete index.meta.game_path;
    delete index.meta.mod_path;
    delete index.meta.source_paths;
  }
  fs.writeFileSync(path.join(targetSite, "data-index.js"), `window.VIC3_DATA_INDEX = ${JSON.stringify(index)};\n`);
  fs.writeFileSync(path.join(targetSite, "resource-source.json"), `${JSON.stringify(provenance, null, 2)}\n`);
  const flags = fs.readFileSync(path.join(sourceSite, "versions/1.15.3/country-flags.js"), "utf8")
    .replace("window.VIC3_VERSION_COUNTRY_FLAGS", "window.VIC3_COUNTRY_FLAGS")
    .replaceAll("versions/1.15.3/flags/", "assets/flags/");
  fs.writeFileSync(path.join(targetSite, "assets/flags/country-flags.js"), flags);
  copyDirectory(path.join(sourceSite, "versions/1.15.3/flags"), path.join(targetSite, "assets/flags"), copied);
}

function runVcAssetSync(explicitPython, explicitDatabase) {
  const python = explicitPython || process.env.VICTORIAN_CENTURY_PYTHON || process.env.PYTHON || "python";
  const syncArgs = [path.join(root, "scripts", "sync_victorian_century_assets.py"), "--json", "--target-assets", path.join(targetSite, "assets")];
  if (explicitDatabase) syncArgs.push("--database", path.resolve(explicitDatabase));
  const result = spawnSync(python, syncArgs, {
    cwd: root,
    encoding: "utf8",
    shell: false,
  });
  if (result.error) {
    throw new Error(`Unable to start Python asset sync using ${python}: ${result.error.message}. Set VICTORIAN_CENTURY_PYTHON or pass --python.`);
  }
  if (result.status !== 0) {
    throw new Error(`VC asset sync failed using ${python}:\n${result.stdout}\n${result.stderr}`.trim());
  }
}

function runContentBuild(explicitDatabase) {
  const result = spawnSync(process.execPath, [path.join(root, "scripts", "build_victorian_century_content_site_data.mjs"), "--database", path.resolve(explicitDatabase || path.join(root, "database", "victorian_century")), "--site", targetSite], { cwd: root, encoding: "utf8", shell: false });
  if (result.error || result.status !== 0) throw new Error(`VC content site build failed:\n${result.error?.message || ""}\n${result.stdout}\n${result.stderr}`.trim());
}

function runEventIconBuild(explicitPython, explicitDatabase) {
  const buildArgs = [path.join(root, "scripts", "build_event_icon_assets.mjs"), "--version", "1.15.3", "--database", path.resolve(explicitDatabase || path.join(root, "database", "victorian_century")), "--site", targetSite];
  if (explicitPython) buildArgs.push("--python", explicitPython);
  const result = spawnSync(process.execPath, buildArgs, { cwd: root, encoding: "utf8", shell: false });
  if (result.error || result.status !== 0) throw new Error(`VC event icon asset build failed:\n${result.error?.message || ""}\n${result.stdout}\n${result.stderr}`.trim());
}

function syncVcCharacterPortraits(copied) {
  const srcRoot = path.resolve(args.vcPortraitsSource || path.join(root, "output", "portrait-studio", "vc", "dist"));
  const targetPortraitsDir = path.join(targetSite, "assets", "character-portraits");
  fs.rmSync(targetPortraitsDir, { recursive: true, force: true });
  if (!fs.statSync(srcRoot, { throwIfNoEntry: false })?.isDirectory()) return;
  for (const sub of ["portraits", "thumbs"]) {
    const subDir = path.join(srcRoot, sub);
    if (!fs.statSync(subDir, { throwIfNoEntry: false })?.isDirectory()) continue;
    copyDirectory(subDir, path.join(targetPortraitsDir, sub), copied, (rel) => !rel.toLowerCase().endsWith(".webp"));
  }
}

function runCharacterBuild(explicitDatabase) {
  const database = path.resolve(explicitDatabase || path.join(root, "database", "victorian_century"));
  if (!fs.existsSync(path.join(database, "characters.json"))) return;
  const portraitsDir = path.join(targetSite, "assets", "character-portraits");
  const result = spawnSync(process.execPath, [
    path.join(root, "scripts", "build_character_site_data.mjs"),
    "--database", database,
    "--out", targetSite,
    "--portraits-dir", portraitsDir,
  ], { cwd: root, encoding: "utf8", shell: false });
  if (result.error || result.status !== 0) throw new Error(`VC character site build failed:\n${result.error?.message || ""}\n${result.stdout}\n${result.stderr}`.trim());
}

function runEconomyAssetBuild(explicitPython, explicitDatabase) {
  const database = path.resolve(explicitDatabase || path.join(root, "database", "victorian_century"));
  const buildArgs = [path.join(root, "scripts", "build_economy_assets.mjs"), "--database", database, "--site", targetSite];
  if (explicitPython) buildArgs.push("--python", explicitPython);
  const result = spawnSync(process.execPath, buildArgs, { cwd: root, encoding: "utf8", shell: false });
  if (result.error || result.status !== 0) {
    throw new Error(`VC economy asset build failed:\n${result.error?.message || ""}\n${result.stdout}\n${result.stderr}`.trim());
  }
}

function assertDirectory(candidate, label) {
  if (!fs.statSync(candidate, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`Missing ${label}: ${candidate}`);
  }
}

function readSiteToken(site) {
  const html = fs.readFileSync(path.join(site, "index.html"), "utf8");
  const token = /href="styles\.css\?v=([^"]+)"/.exec(html)?.[1];
  if (!token) throw new Error(`Cannot read the site cache token from ${path.join(site, "index.html")}`);
  return token;
}

function assertFile(candidate, label) {
  if (!fs.statSync(candidate, { throwIfNoEntry: false })?.isFile()) {
    throw new Error(`Missing ${label}: ${candidate}`);
  }
}

function writeText(file, content, copied) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, "utf8");
  copied.push(toProjectPath(file));
}

function toProjectPath(file) {
  return path.relative(root, file).split(path.sep).join("/");
}
