#!/usr/bin/env node
/**
 * Vic3database 2.x 数据健康与资产完整性自动化门禁脚本
 *
 * 检查内容（适用于每次游戏版本升级或 Mod 数据重导后一键运行）：
 * 1. 全站（主站最新 versions/<ver>/ 与 VC / RA / ERWR / TR-RR）中英语言包中未覆盖的 [GetDefine(...)] / [GetBattleCondition(...)] 裸宏；
 * 2. 修饰符名称中「中文非空但英文为空字符串」或「中文退化为裸键」的漏译条目（排除前端 i18n.ts 已覆盖的官方兜底白名单）；
 * 3. 五站 ideologies / companies / state-traits / region-resources / laws / technologies / religions 图标文件与前端运行时路由的 1:1 完整性校验；
 * 4. 工作树与主仓间 7 个 .webp 资产目录同步状态提示（仅提示，不阻断本地开发）。
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();
const SITE_DIRS = (() => {
  const dirs = [path.join(ROOT, "site")];
  const gitMarker = path.join(ROOT, ".git");
  try {
    if (fs.existsSync(gitMarker) && fs.statSync(gitMarker).isFile()) {
      const m = /gitdir:\s*(.+)/i.exec(fs.readFileSync(gitMarker, "utf8"));
      if (m) {
        const gitDir = path.resolve(ROOT, m[1].trim());
        const commonDirPath = path.join(gitDir, "commondir");
        const commonDir = fs.existsSync(commonDirPath)
          ? path.resolve(gitDir, fs.readFileSync(commonDirPath, "utf8").trim())
          : path.resolve(gitDir, "..", "..");
        const mainSite = path.resolve(commonDir, "..", "site");
        if (fs.existsSync(mainSite) && !dirs.includes(mainSite)) dirs.push(mainSite);
      }
    }
  } catch {
    // ignore
  }
  return dirs;
})();

const HANDLED_DEFINES = new Set(["NPops.INDIVIDUALS_PER_POP_INFRASTRUCTURE"]);
const HANDLED_BATTLE_CONDS = new Set([
  "battle_condition_pursuit",
  "battle_condition_panicked_retreat",
  "battle_condition_controlled_retreat",
  "battle_condition_dug_in",
  "battle_condition_charted_terrain",
  "battle_condition_rapid_advance",
  "battle_condition_camouflaged",
  "battle_condition_logistics_secured",
  "battle_condition_mud",
  "battle_condition_broken_supply_line",
  "battle_condition_exhausted",
  "battle_condition_lost",
  "battle_condition_surprise_maneuver",
  "battle_condition_aggressive_maneuver",
  "battle_condition_careful_maneuver",
  "battle_condition_blunder",
  "battle_condition_poor_visibility",
  "battle_condition_good_visibility",
  "battle_condition_rough_waters",
  "battle_condition_strong_winds",
  "battle_condition_death_from_below",
  "battle_condition_ramming_maneuver",
]);
const HANDLED_MODIFIER_FALLBACKS = new Set([
  "unit_combat_unit_type_light_tanks_offense_mult",
  "goods_output_rubber_mult",
  "goods_output_meat_mult",
  "goods_output_paper_mult",
  "building_group_bg_arts_employee_mult",
  "building_group_bg_ship_construction_employee_mult",
  "state_manchu_standard_of_living_add",
]);
const FORBIDDEN_ZH_TERMS = [
  "去中心化国家",
  "分裂州",
  "裂州",
  "受承认国家",
  "未受承认国家",
  "未受承认主要强国",
  "未受承认地区强国",
];

function findSiteDir(relDir) {
  for (const base of SITE_DIRS) {
    const full = path.join(base, relDir);
    if (
      fs.existsSync(full) &&
      fs.statSync(full).isDirectory() &&
      fs.readdirSync(full).some((f) => f.startsWith("locale-") && f.endsWith(".zh-Hans.js"))
    ) {
      return full;
    }
  }
  return null;
}

function listUnionFiles(relDir) {
  const set = new Set();
  for (const base of SITE_DIRS) {
    const full = path.join(base, relDir);
    if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
      for (const f of fs.readdirSync(full)) set.add(f);
    }
  }
  return set;
}

function loadLocaleStrings(dir, lang) {
  const out = {};
  if (!dir || !fs.existsSync(dir)) return out;
  const suffix = `.${lang}.js`;
  for (const f of fs.readdirSync(dir)) {
    if (!f.startsWith("locale-") || !f.endsWith(suffix)) continue;
    const code = fs.readFileSync(path.join(dir, f), "utf8");
    const ctx = { window: {}, globalThis: {} };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    vm.runInNewContext(code, ctx);
    for (const chunk of Object.values(ctx.VIC3_LOCALE_CHUNKS || {})) {
      for (const [k, v] of Object.entries(chunk?.messages || {})) {
        if (typeof v === "string") out[k] = v;
      }
    }
  }
  return out;
}

function loadDataChunk(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const ctx = { window: {}, globalThis: {} };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync(filePath, "utf8"), ctx);
  return ctx.VIC3_DATA_CHUNK || Object.values(ctx).find((v) => v && typeof v === "object" && v !== ctx) || null;
}

function resolveLatestMainVersionDir() {
  for (const base of SITE_DIRS) {
    const vDir = path.join(base, "versions");
    if (!fs.existsSync(vDir)) continue;
    const vers = fs
      .readdirSync(vDir)
      .filter((d) => fs.statSync(path.join(vDir, d)).isDirectory())
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    if (vers.length) return { version: vers[vers.length - 1], dir: path.join(vDir, vers[vers.length - 1]) };
  }
  return null;
}

const errors = [];
const warnings = [];
const summary = {};

const mainVer = resolveLatestMainVersionDir();
const mainIdeo = listUnionFiles("assets/ideologies");
const mainComp = listUnionFiles("assets/companies");
const mainTraits = listUnionFiles("assets/state-traits");
const mainBlds = listUnionFiles("assets/buildings");
const mainLaws = listUnionFiles("assets/laws");
const mainTechs = listUnionFiles("assets/technologies");
const mainRels = listUnionFiles("assets/event-icons/religion_icons");
const vcIdeo = listUnionFiles("vc/assets/ideologies");
const vcComp = listUnionFiles("vc/assets/companies");
const vcLaws = listUnionFiles("vc/assets/laws");
const vcTechs = listUnionFiles("vc/assets/technologies");
const raIdeo = listUnionFiles("ra/assets/ideologies");
const raComp = listUnionFiles("ra/assets/companies");
const raLaws = listUnionFiles("ra/assets/laws");
const raTechs = listUnionFiles("ra/assets/technologies");
const raRels = listUnionFiles("ra/assets/event-icons/religion_icons");
const trTraits = listUnionFiles("tr-rr-compat/assets/state-traits");
const trBlds = listUnionFiles("tr-rr-compat/assets/buildings");

// Parse BUILDING_ICON_FILE_BY_KEY & TR_RR_EXCLUSIVE_BUILDING_ICON_FILE_BY_KEY from web/src/core/map/map-layers.ts
const mapLayersSource = fs.existsSync(path.join(ROOT, "web", "src", "core", "map", "map-layers.ts"))
  ? fs.readFileSync(path.join(ROOT, "web", "src", "core", "map", "map-layers.ts"), "utf8")
  : "";
const i18nSource = fs.existsSync(path.join(ROOT, "web", "src", "core", "i18n.ts"))
  ? fs.readFileSync(path.join(ROOT, "web", "src", "core", "i18n.ts"), "utf8")
  : "";
function parseTsRecordMap(src, exportName) {
  const out = new Map();
  const blockRe = new RegExp(`export const ${exportName}[^=]*=\\s*\\{([\\s\\S]*?)\\};`);
  const blockMatch = blockRe.exec(src);
  if (!blockMatch) return out;
  for (const m of blockMatch[1].matchAll(/([a-zA-Z0-9_]+)\s*:\s*["']([^"']+)["']/g)) {
    out.set(m[1], m[2]);
  }
  return out;
}
function parseTsStringSet(src, exportName) {
  const out = new Set();
  const blockRe = new RegExp(`export const ${exportName}[^=]*=\\s*new Set\\(\\[([\\s\\S]*?)\\]\\);`);
  const blockMatch = blockRe.exec(src);
  if (!blockMatch) return out;
  for (const m of blockMatch[1].matchAll(/["']([^"']+)["']/g)) {
    out.add(m[1]);
  }
  return out;
}
const mappedMainBldIcons = parseTsRecordMap(mapLayersSource, "BUILDING_ICON_FILE_BY_KEY");
const mappedTrBldIcons = parseTsRecordMap(mapLayersSource, "TR_RR_EXCLUSIVE_BUILDING_ICON_FILE_BY_KEY");
const vcExclusiveLawIcons = parseTsStringSet(i18nSource, "VC_EXCLUSIVE_LAW_ICONS");
const raExclusiveLawIcons = parseTsStringSet(i18nSource, "RA_EXCLUSIVE_LAW_ICONS");
if (mappedMainBldIcons.size === 0 || mappedTrBldIcons.size === 0) {
  errors.push("failed to parse BUILDING_ICON_FILE_BY_KEY / TR_RR_EXCLUSIVE_BUILDING_ICON_FILE_BY_KEY from web/src/core/map/map-layers.ts");
}
if (vcExclusiveLawIcons.size === 0 || raExclusiveLawIcons.size === 0) {
  errors.push("failed to parse VC_EXCLUSIVE_LAW_ICONS / RA_EXCLUSIVE_LAW_ICONS from web/src/core/i18n.ts");
}

const siteTargets = [
  ...(mainVer
    ? [{ id: `main(${mainVer.version})`, dir: mainVer.dir, ideoSet: mainIdeo, compSet: mainComp, lawExclusiveSet: null, subLawSet: null, techSet: mainTechs, relSet: mainRels, isTr: false }]
    : []),
  { id: "vc", dir: findSiteDir("vc"), ideoSet: new Set([...mainIdeo, ...vcIdeo]), compSet: new Set([...mainComp, ...vcComp]), lawExclusiveSet: vcExclusiveLawIcons, subLawSet: vcLaws, techSet: vcTechs, relSet: mainRels, isTr: false },
  { id: "ra", dir: findSiteDir("ra"), ideoSet: new Set([...mainIdeo, ...raIdeo]), compSet: new Set([...mainComp, ...raComp]), lawExclusiveSet: raExclusiveLawIcons, subLawSet: raLaws, techSet: raTechs, relSet: raRels, isTr: false },
  { id: "erwr", dir: findSiteDir("explorable-real-world-resources"), ideoSet: mainIdeo, compSet: mainComp, lawExclusiveSet: null, subLawSet: null, techSet: mainTechs, relSet: mainRels, isTr: false },
  { id: "tr-rr", dir: findSiteDir("tr-rr-compat"), ideoSet: mainIdeo, compSet: mainComp, lawExclusiveSet: null, subLawSet: null, techSet: mainTechs, relSet: mainRels, isTr: true },
];

for (const target of siteTargets) {
  if (!target.dir) {
    warnings.push(`[${target.id}] data directory not present locally; skipped`);
    continue;
  }
  const zh = loadLocaleStrings(target.dir, "zh-Hans");
  const en = loadLocaleStrings(target.dir, "en");

  // 1. Check unhandled GetDefine / GetBattleCondition macros in .name entries
  const unhandledMacros = [];
  for (const [lang, dict] of [["zh", zh], ["en", en]]) {
    for (const [k, v] of Object.entries(dict)) {
      if (!k.endsWith(".name") || !v.includes("[Get")) continue;
      for (const m of v.matchAll(/\[GetDefine\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\)(?:\|[^\]]+)?\]/g)) {
        const key = `${m[1]}.${m[2]}`;
        if (!HANDLED_DEFINES.has(key)) unhandledMacros.push(`${lang}:${k} -> ${m[0]}`);
      }
      for (const m of v.matchAll(/\[GetBattleCondition\(\s*['"]([^'"]+)['"]\s*\)\.GetName\]/g)) {
        if (!HANDLED_BATTLE_CONDS.has(m[1])) unhandledMacros.push(`${lang}:${k} -> ${m[0]}`);
      }
    }
  }
  if (unhandledMacros.length) {
    errors.push(`[${target.id}] unhandled inline macros in .name (${unhandledMacros.length}): ${unhandledMacros.slice(0, 5).join("; ")}`);
  }

  // 2. Check missing EN or raw-key ZH modifiers not covered by i18n fallback table
  const unhandledEmptyEn = [];
  for (const [k, zv] of Object.entries(zh)) {
    if (!zv || !/(?:_(?:add|mult|bool))\.name$/.test(k)) continue;
    const modKey = k.split(":").pop().replace(/\.name$/, "");
    if (HANDLED_MODIFIER_FALLBACKS.has(modKey)) continue;
    if (en[k] === "" || zv === modKey) {
      unhandledEmptyEn.push(`${modKey} (zh="${zv}", en="${en[k] ?? ""}")`);
    }
  }
  if (unhandledEmptyEn.length) {
    errors.push(`[${target.id}] unhandled missing/raw modifier labels (${unhandledEmptyEn.length}): ${unhandledEmptyEn.slice(0, 5).join("; ")}`);
  }

  // 3. Verify ideology, company, state-trait, region-resource, law, technology, and religion assets exist on disk
  let missIdeo = 0;
  let missComp = 0;
  let missTrait = 0;
  let missRegionRes = 0;
  let missLaw = 0;
  let missTech = 0;
  let missRel = 0;
  const missingRegionResKeys = new Set();
  const idChunk = loadDataChunk(path.join(target.dir, "data-ideologies.js"));
  for (const item of idChunk?.ideologies || []) {
    if (!item?.icon) continue;
    const base = item.icon.split(/[\\/]/).pop().replace(/\.(dds|png|tga|webp)$/i, ".png");
    if (!target.ideoSet.has(base)) missIdeo++;
  }
  const coChunk = loadDataChunk(path.join(target.dir, "data-companies.js"));
  for (const co of coChunk?.companies || []) {
    const raw = typeof co.icon === "string" ? co.icon : co.icon?.site_path || co.icon?.source || "";
    if (!raw) continue;
    const base = raw.split(/[\\/]/).pop().replace(/\.(dds|png|tga|webp)$/i, ".png");
    if (!target.compSet.has(base)) missComp++;
  }
  const regChunk = loadDataChunk(path.join(target.dir, "data-regions.js"));
  const checkRegionBldKey = (bldKey) => {
    if (!bldKey) return;
    const trFile = mappedTrBldIcons.get(bldKey);
    if (trFile && trBlds.has(trFile)) return;
    const mainFile = mappedMainBldIcons.get(bldKey);
    if (mainFile && mainBlds.has(mainFile)) return;
    missingRegionResKeys.add(bldKey);
  };
  for (const sr of regChunk?.stateRegions || []) {
    const capped = sr.capped_resources;
    if (Array.isArray(capped)) {
      for (const item of capped) checkRegionBldKey(typeof item === "string" ? item : item?.key || item?.building);
    } else if (capped && typeof capped === "object") {
      for (const k of Object.keys(capped)) checkRegionBldKey(k);
    }
    for (const dr of sr.discoverable_resources || []) {
      checkRegionBldKey(typeof dr === "string" ? dr : dr?.building || dr?.key);
    }
    for (const ar of sr.arable_resources || []) {
      checkRegionBldKey(typeof ar === "string" ? ar : ar?.key);
    }
    if (sr.subsistence_building) {
      checkRegionBldKey(typeof sr.subsistence_building === "string" ? sr.subsistence_building : sr.subsistence_building?.key);
    }
    for (const tr of sr.traits || []) {
      const raw = typeof tr === "string" ? "" : tr.icon || "";
      const key = typeof tr === "string" ? tr : tr.key || "";
      const base = raw ? raw.split(/[\\/]/).pop().replace(/\.(dds|png|webp)$/i, "") : key.replace(/^state_trait_/, "");
      if (!base) continue;
      const okMain = mainTraits.has(`${base}.webp`);
      const okTr =
        target.isTr &&
        base === "hydroelectric_water" &&
        (trTraits.has("hydroelectric_water.webp") || trTraits.has("hydroelectric_water.png"));
      if (!okMain && !okTr) missTrait++;
    }
  }
  missRegionRes = missingRegionResKeys.size;
  const lawChunk = loadDataChunk(path.join(target.dir, "data-laws.js"));
  for (const law of lawChunk?.laws || []) {
    if (!law?.icon) continue;
    const base = law.icon.split(/[\\/]/).pop().replace(/\.(dds|png|tga|webp)$/i, "") + ".webp";
    const ok = target.lawExclusiveSet && target.lawExclusiveSet.has(base)
      ? Boolean(target.subLawSet?.has(base))
      : mainLaws.has(base);
    if (!ok) missLaw++;
  }
  const techChunk = loadDataChunk(path.join(target.dir, "data-technologies.js"));
  for (const tech of techChunk?.technologies || []) {
    const raw = typeof tech.icon === "string" ? tech.icon : tech.icon?.site_path || tech.icon?.source || tech.key || "";
    if (!raw) continue;
    const base = raw.split(/[\\/]/).pop().replace(/\.(dds|png|tga|webp)$/i, "") + ".webp";
    if (!target.techSet.has(base)) missTech++;
  }
  const relChunk = loadDataChunk(path.join(target.dir, "data-religions.js"));
  for (const rel of relChunk?.religions || []) {
    const raw = String(rel?.icon_source || rel?.icon || rel?.texture || "").trim();
    if (!raw) continue;
    const base = raw.split(/[\\/]/).pop().replace(/\.(dds|png|tga|webp)$/i, "") + ".webp";
    if (!target.relSet.has(base)) missRel++;
  }
  if (missIdeo) errors.push(`[${target.id}] missing ideology PNG assets: ${missIdeo}`);
  if (missComp) errors.push(`[${target.id}] missing company PNG assets: ${missComp}`);
  if (missTrait) errors.push(`[${target.id}] missing state-trait assets: ${missTrait}`);
  if (missRegionRes) errors.push(`[${target.id}] unmapped/missing region resource building icons (${missRegionRes}): ${[...missingRegionResKeys].sort().join(", ")}`);
  if (missLaw) errors.push(`[${target.id}] missing law WebP assets: ${missLaw}`);
  if (missTech) errors.push(`[${target.id}] missing technology WebP assets: ${missTech}`);
  if (missRel) errors.push(`[${target.id}] missing religion WebP assets: ${missRel}`);

  summary[target.id] = {
    zhKeys: Object.keys(zh).length,
    enKeys: Object.keys(en).length,
    unhandledMacros: unhandledMacros.length,
    unhandledEmptyEn: unhandledEmptyEn.length,
    missIdeo,
    missComp,
    missTrait,
    missRegionRes,
    missLaw,
    missTech,
    missRel,
  };
}

// 4. Scan web/src for forbidden non-official simplified Chinese terms
const webSrcDir = path.join(ROOT, "web", "src");
const forbiddenHits = [];
function scanWebSrc(dir) {
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === "__tests__") continue;
      scanWebSrc(full);
    } else if (/\.(ts|tsx|css)$/.test(ent.name)) {
      const txt = fs.readFileSync(full, "utf8");
      for (const term of FORBIDDEN_ZH_TERMS) {
        if (txt.includes(term)) {
          forbiddenHits.push(`${path.relative(ROOT, full)}: ${term}`);
        }
      }
    }
  }
}
scanWebSrc(webSrcDir);
for (const uiRel of [
  "locales/ui.zh-Hans.js",
  "vc/locales/ui.zh-Hans.js",
  "ra/locales/ui.zh-Hans.js",
  "explorable-real-world-resources/locales/ui.zh-Hans.js",
  "tr-rr-compat/locales/ui.zh-Hans.js",
]) {
  const uiFull = path.join(ROOT, "site", uiRel);
  if (!fs.existsSync(uiFull)) continue;
  const txt = fs.readFileSync(uiFull, "utf8");
  for (const term of FORBIDDEN_ZH_TERMS) {
    if (txt.includes(term)) {
      forbiddenHits.push(`site/${uiRel}: ${term}`);
    }
  }
}
if (forbiddenHits.length) {
  errors.push(`forbidden non-official ZH terms: ${forbiddenHits.join(", ")}`);
}

// 5. Ensure no published site data-*.js leaks absolute local SteamLibrary paths, and RA EN locales contain zero CJK
const pathLeaks = [];
for (const relSiteDir of ["versions/1.15.3", "vc", "ra", "explorable-real-world-resources", "tr-rr-compat"]) {
  const dir = path.join(ROOT, "site", relSiteDir);
  if (!fs.existsSync(dir)) continue;
  for (const fname of fs.readdirSync(dir)) {
    if (/^data-.*\.js$/.test(fname)) {
      const txt = fs.readFileSync(path.join(dir, fname), "utf8");
      if (/SteamLibrary[\\/]|steamapps[\\/]/i.test(txt)) {
        pathLeaks.push(`site/${relSiteDir}/${fname}`);
      }
    }
    if (relSiteDir === "ra" && /^locale-.*\.en\.js$/.test(fname)) {
      const txt = fs.readFileSync(path.join(dir, fname), "utf8");
      if (/[\u4e00-\u9fff]/.test(txt)) {
        errors.push(`CJK character leak in English RA locale: site/ra/${fname}`);
      }
    }
  }
}
if (pathLeaks.length) {
  errors.push(`local Steam path leaks in published data chunks: ${pathLeaks.join(", ")}`);
}

console.log(
  JSON.stringify(
    {
      check_v2_data_health: errors.length === 0 ? "ok" : "failed",
      sites: summary,
      forbiddenTermHits: forbiddenHits.length,
      warnings,
      errors,
    },
    null,
    2,
  ),
);

if (errors.length > 0) {
  process.exit(1);
}
