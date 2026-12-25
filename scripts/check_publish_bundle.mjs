import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { mergeEnglishAnnouncements, parseAnnouncements, parseEnglishAnnouncements, serializeAnnouncements } from "./lib/announcements.mjs";
import { appSections, readSiteAppSource, styleSections } from "./site_frontend_sources.mjs";

const root = process.cwd();
const siteRoot = path.join(root, "site");
const versionsFile = path.join(siteRoot, "versions.js");
const indexFile = path.join(siteRoot, "index.html");
const manifestFile = path.join(siteRoot, "site.webmanifest");
const announcementsFile = path.join(root, "announcements.md");
const announcementDataFile = path.join(siteRoot, "announcement-data.js");

const versionsSource = fs.readFileSync(versionsFile, "utf8");
const appSource = readSiteAppSource(root);
const sandbox = { window: {} };
vm.runInNewContext(versionsSource, sandbox, { filename: versionsFile });
const config = sandbox.window.VIC3_VERSION_CONFIG;

const failures = [];
const requiredFiles = new Set([
  "index.html",
  "styles.css",
  "app.js",
  "announcement-data.js",
  "versions.js",
  "site.webmanifest",
  "locales/manifest.js",
  "locales/ui.zh-Hans.js",
  "locales/ui.en.js",
]);
requiredFiles.add("app/company-solver-core.mjs");
requiredFiles.add("app/company-solver-worker.js");
for (const relative of [
  "vc/index.html",
  "vc/data-index.js",
  "vc/map-data.js",
  "vc/victorian-century-config.js",
  "vc/assets/map/provinces.png",
  "vc/assets/fonts/inter-700-num.woff2",
  "ra/data-index.js",
  "explorable-real-world-resources/data-index.js",
  "tr-rr-compat/data-index.js",
  "app/loc-lookup/loc-lookup.meta.json",
  "app/loc-lookup/loc-lookup.zh-Hans.json",
  "app/loc-lookup/loc-lookup.en.json",
  "assets/gallery/gallery-manifest.json",
  "assets/dlc/v3.webp",
  "assets/dlc/dlc003.webp",
  "assets/dlc/dlc004.webp",
  "assets/dlc/dlc007.webp",
  "assets/dlc/dlc008.webp",
  "assets/dlc/dlc010.webp",
  "assets/dlc/dlc011.webp",
  "assets/dlc/dlc013.webp",
  "assets/dlc/dlc014.webp",
  "assets/dlc/dlc015.webp",
  "assets/dlc/dlc016.webp",
  "assets/dlc/dlc018.webp",
  "assets/dlc/dlc019.webp",
]) {
  requiredFiles.add(relative);
}

// Verify all media files referenced by gallery-manifest.json exist under site/assets/gallery/{thumb,full,poster,video}
const galleryManifestFile = path.join(siteRoot, "assets", "gallery", "gallery-manifest.json");
if (fs.existsSync(galleryManifestFile)) {
  try {
    const galleryManifest = JSON.parse(fs.readFileSync(galleryManifestFile, "utf8"));
    for (const item of galleryManifest.items || []) {
      for (const field of ["thumbUrl", "fullUrl", "posterUrl", "videoUrl"]) {
        const val = item?.[field];
        if (typeof val === "string" && val.trim()) {
          addRequired(val.replace(/^\/+/, ""));
        }
      }
    }
  } catch (error) {
    failures.push(`invalid gallery-manifest.json: ${error.message}`);
  }
}

for (const file of [...appSections, ...styleSections]) requiredFiles.add(file);

if (!config) {
  failures.push("site/versions.js does not define window.VIC3_VERSION_CONFIG");
} else {
  if (config.default_version !== "1.15.3") {
    failures.push(`default_version should be 1.15.3, got ${config.default_version || ""}`);
  }

  const versions = config.versions || [];
  if (versions.length !== 4 || !["1.15.3", "1.15.2", "1.15.1", "1.15.0"].every((version) => versions.some((item) => item.version === version))) {
    failures.push(`versions should contain 1.15.3, 1.15.2, 1.15.1, and 1.15.0, got ${versions.map((item) => item.version).join(", ")}`);
  }

  for (const entry of versions) {
    addRequired(entry.data_index);
    addRequired(entry.map_data);
    addRequired(entry.province_map);
    addRequired(entry.country_flags);
  }

  if ((config.changelogs || []).length) {
    failures.push("changelogs should be empty for the single-version public bundle");
  }
}

const defaultVersion = config?.default_version || "1.15.3";
const data = readChunkedData(path.join(siteRoot, "versions", defaultVersion), defaultVersion);
const buildingIconFileByKey = readAppObject("buildingIconFileByKey");
const companyDlcOptions = readAppArray("companyDlcOptions");
const prestigeGoodIconOverrides = readAppMap("prestigeGoodIconOverrides");

for (const relative of [
  ...assetReferencesFromHtml(fs.readFileSync(indexFile, "utf8")),
  ...assetReferencesFromManifest(JSON.parse(fs.readFileSync(manifestFile, "utf8"))),
  ...staticAssetReferencesFromJs(appSource),
  ...dataAssetReferences(data, {
    buildingIconFileByKey,
    companyDlcOptions,
    prestigeGoodIconOverrides,
  }),
]) {
  addRequired(relative);
}

if (!fs.existsSync(announcementsFile)) {
  failures.push("missing announcements.md");
} else if (!fs.existsSync(announcementDataFile)) {
  failures.push("missing published file: site/announcement-data.js");
} else {
  try {
    const englishAnnouncementsFile = path.join(root, "announcements.en.md");
    const zhAnnouncements = parseAnnouncements(fs.readFileSync(announcementsFile, "utf8"));
    const expectedAnnouncementData = serializeAnnouncements(fs.existsSync(englishAnnouncementsFile)
      ? mergeEnglishAnnouncements(zhAnnouncements, parseEnglishAnnouncements(fs.readFileSync(englishAnnouncementsFile, "utf8")))
      : zhAnnouncements);
    const actualAnnouncementData = fs.readFileSync(announcementDataFile, "utf8");
    if (actualAnnouncementData !== expectedAnnouncementData) {
      failures.push("announcement data is stale; run node scripts/build_announcements_data.mjs");
    }
  } catch (error) {
    failures.push(`invalid announcements.md: ${error.message}`);
  }
}

for (const relative of [...requiredFiles].sort()) {
  const file = path.join(siteRoot, relative);
  if (!isInside(siteRoot, file)) {
    failures.push(`invalid site path outside site/: ${relative}`);
  } else if (!fs.existsSync(file)) {
    failures.push(`missing published file: site/${relative}`);
  }
}

if (failures.length) {
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(JSON.stringify({
  publish_bundle: "ok",
  files_checked: requiredFiles.size,
  versions: (config?.versions || []).map((entry) => entry.version),
}, null, 2));

function readChunkedData(versionDir, version) {
  const indexFile = path.join(versionDir, "data-index.js");
  if (!fs.existsSync(indexFile)) return {};
  const dataSandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(indexFile, "utf8"), dataSandbox, { filename: indexFile });
  const index = dataSandbox.window.VIC3_DATA_INDEX || {};
  const data = { meta: index.meta || {} };
  for (const chunk of Object.values(index.chunks || {})) {
    for (const file of chunk.files || []) {
      addRequired(`versions/${version}/${file}`);
      const chunkFile = path.join(versionDir, file);
      const chunkSandbox = { window: {} };
      vm.runInNewContext(fs.readFileSync(chunkFile, "utf8"), chunkSandbox, { filename: chunkFile });
      const value = chunkSandbox.window.VIC3_DATA_CHUNK || {};
      for (const [field, rows] of Object.entries(value)) {
        data[field] = field === "countries" ? [...(data[field] || []), ...(rows || [])] : rows;
      }
    }
  }
  addRequired(`versions/${version}/${index.locales?.search_index?.path || ""}`);
  for (const localeChunks of Object.values(index.locales?.chunks || {})) {
    for (const chunk of Object.values(localeChunks || {})) {
      for (const entry of chunk.files || []) addRequired(`versions/${version}/${entry.path}`);
    }
  }
  return data;
}

function addRequired(relative) {
  if (!relative || typeof relative !== "string") return;
  const clean = relative.split(/[?#]/, 1)[0].replaceAll("\\", "/");
  if (!clean || /^[a-z]+:/i.test(clean) || clean.startsWith("/")) return;
  requiredFiles.add(clean);
}

function assetReferencesFromHtml(source) {
  const out = [];
  const attrPattern = /\b(?:src|href)="([^"]+)"/g;
  for (const match of source.matchAll(attrPattern)) {
    const value = match[1];
    if (value.startsWith("assets/")) out.push(value);
  }
  return out;
}

function assetReferencesFromManifest(manifest) {
  return (manifest.icons || []).map((icon) => icon.src).filter(Boolean);
}

function staticAssetReferencesFromJs(source) {
  return [
    ...literalMatches(source, /"((?:assets|versions)\/[^"$`]+)"/g),
    ...literalMatches(source, /'((?:assets|versions)\/[^'$`]+)'/g),
  ].filter((value) => !value.includes("${") && !value.endsWith("/"));
}

function dataAssetReferences(data, helpers) {
  const out = [
    "assets/map/provinces.png",
    "assets/fonts/inter-700-num.woff2",
    ...Object.values(helpers.buildingIconFileByKey).map((fileName) => `assets/buildings/${fileName}`),
    ...helpers.companyDlcOptions.filter((option) => option?.icon && option.key !== "base").map((option) => `assets/dlc/${option.icon}`),
  ];

  for (const company of data.companies || []) {
    const companyIcon = iconFileName(company.icon);
    if (companyIcon) out.push(`assets/companies/${companyIcon}`);
    for (const goods of company.possible_prestige_goods || []) {
      const key = goods?.key || "";
      if (!key) continue;
      const base = key.replace(/^prestige_good_/, "");
      out.push(`assets/prestige-goods/${helpers.prestigeGoodIconOverrides.get(key) || `${base}_prestige.png`}`);
    }
  }

  const ideologies = new Map();
  collectByIcon({ ideologies: data.ideologies, countries: data.countries, interestGroups: data.interestGroups }, ideologies, "icon", (value) => (
    value?.key && String(value.key).startsWith("ideology_")
  ));
  for (const ideology of ideologies.values()) {
    const fileName = iconFileName(ideology.icon);
    if (fileName) out.push(`assets/ideologies/${fileName}`);
  }
  out.push("assets/ideologies/no_ideology.png");

  const groups = new Map();
  collectByIcon({ interestGroups: data.interestGroups, countries: data.countries }, groups, "texture", (value) => (
    value?.key && String(value.key).startsWith("ig_")
  ));
  for (const group of groups.values()) {
    const fileName = interestGroupIconFileName(group.texture);
    if (fileName) out.push(`assets/interest-groups/${fileName}`);
  }

  for (const achievement of data.achievements || []) {
    if (achievement?.key) out.push(`assets/achievements/${achievement.key}.webp`);
  }
  for (const [field, category] of [["buildings", "buildings"], ["goods", "goods"], ["prestigeGoods", "prestige-goods"], ["productionMethodGroups", "production-methods"], ["productionMethods", "production-methods"]]) {
    for (const item of data[field] || []) {
      if (item?.key && item.icon?.source) out.push(`assets/${category}/${item.key}.webp`);
    }
  }
  for (const method of data.productionMethods || []) {
    for (const effect of method.effects || []) {
      const popKey = String(effect?.key || "").match(/^building_employment_(.+)_add$/)?.[1];
      if (popKey) out.push(`assets/pops/${popKey}.webp`);
    }
  }

  for (const trait of data.characterTraits || []) {
    if (trait?.icon) out.push(trait.icon);
  }
  for (const portrait of Object.values(data.characterPortraits || {})) {
    if (portrait?.thumb) out.push(portrait.thumb);
    if (portrait?.portrait) out.push(portrait.portrait);
  }

  return [...new Set(out)];
}

function collectByIcon(value, out, iconField, predicate) {
  if (!value || typeof value !== "object") return;
  if (predicate(value) && value[iconField]) out.set(`${value.key}:${value[iconField]}`, value);
  if (Array.isArray(value)) {
    for (const item of value) collectByIcon(item, out, iconField, predicate);
  } else {
    for (const item of Object.values(value)) collectByIcon(item, out, iconField, predicate);
  }
}

function iconFileName(icon) {
  const baseName = path.basename(String(icon || "")).replace(/\.dds$/i, ".png");
  if (!baseName || baseName === path.basename(String(icon || ""))) return "";
  return baseName;
}

function interestGroupIconFileName(icon) {
  const baseName = path.basename(String(icon || "")).replace(/\.dds$/i, ".webp");
  if (!baseName || baseName === path.basename(String(icon || ""))) return "";
  return baseName;
}

function readAppObject(name) {
  const match = appSource.match(new RegExp(`const\\s+${name}\\s*=\\s*(\\{[\\s\\S]*?\\n\\});`));
  if (!match) throw new Error(`Cannot find ${name} object in site/app.js`);
  return vm.runInNewContext(`(${match[1]})`, {});
}

function readAppArray(name) {
  const match = appSource.match(new RegExp(`const\\s+${name}\\s*=\\s*(\\[[\\s\\S]*?\\n\\]);`));
  if (!match) throw new Error(`Cannot find ${name} array in site/app.js`);
  return vm.runInNewContext(`(${match[1]})`, {});
}

function readAppMap(name) {
  const match = appSource.match(new RegExp(`const\\s+${name}\\s*=\\s*new\\s+Map\\((\\[[\\s\\S]*?\\])\\);`));
  if (!match) throw new Error(`Cannot find ${name} map in site/app.js`);
  return new Map(vm.runInNewContext(`(${match[1]})`, {}));
}

function literalMatches(source, pattern) {
  return [...source.matchAll(pattern)].map((match) => match[1]);
}

function isInside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}
