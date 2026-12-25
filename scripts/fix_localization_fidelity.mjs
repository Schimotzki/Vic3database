import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = process.cwd();

function loadYmlDir(dir, map = new Map()) {
  if (!fs.existsSync(dir)) return map;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      loadYmlDir(full, map);
    } else if (entry.name.endsWith(".yml")) {
      const lines = fs.readFileSync(full, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/);
      for (const line of lines) {
        const match = line.match(/^\s*([A-Za-z0-9_.:-]+)\s*:\d*\s*"((?:[^"\\]|\\.)*)"/);
        if (match) map.set(match[1], match[2].replace(/\\"/g, '"').replace(/\\n/g, "\n"));
      }
    }
  }
  return map;
}

const baseZh = loadYmlDir("D:/SteamLibrary/steamapps/common/Victoria 3/game/localization/simp_chinese");
const baseEn = loadYmlDir("D:/SteamLibrary/steamapps/common/Victoria 3/game/localization/english");
const vcZh = new Map(baseZh);
loadYmlDir("D:/SteamLibrary/steamapps/workshop/content/529340/3219394272/localization/simp_chinese", vcZh);
const vcEn = new Map(baseEn);
loadYmlDir("D:/SteamLibrary/steamapps/workshop/content/529340/3219394272/localization/english", vcEn);

function cleanLoc(text, loc, isZh, depth = 0) {
  if (!text || typeof text !== "string" || depth > 7) return text;
  let s = text;
  let m;
  if ((m = s.match(/^country_([a-z0-9_]+)_cultural_acceptance_add$/))) {
    const cName = cleanLoc(loc.get(m[1]) || m[1], loc, isZh, depth + 1);
    return isZh ? `${cName}文化接纳度` : `${cName} Cultural Acceptance`;
  }
  if ((m = s.match(/^country_fervor_target_([a-z0-9_]+)_add$/))) {
    const cName = cleanLoc(loc.get(m[1]) || m[1], loc, isZh, depth + 1);
    return isZh ? `${cName}文化狂热目标` : `${cName} Cultural Fervor Target`;
  }
  if ((m = s.match(/^state_([a-z0-9_]+)_standard_of_living_add$/)) && loc.has(m[1])) {
    const cName = cleanLoc(loc.get(m[1]) || m[1], loc, isZh, depth + 1);
    return isZh ? `${cName}生活水平` : `${cName} Standard of Living`;
  }

  s = s.replace(/\[GetDefine\(\s*['"]NPops['"]\s*,\s*['"]INDIVIDUALS_PER_POP_INFRASTRUCTURE['"]\s*\)\|vK\]/g, "100K");
  s = s.replace(/\[GetDefine\(\s*['"]NMilitary['"]\s*,\s*['"]MILITARY_FORMATION_ORGANIZATION_MAX['"]\s*\)\|v0\]/g, "100");
  s = s.replace(/\\n:(\d+)\s+/g, "\\n");
  s = s.replace(/\[Nbsp\]/g, " ");
  s = s.replace(/\[(?:Concept|Glossary)\(\s*['"]([^'"]+)['"](?:\s*,\s*['"]([^'"]*)['"])?\s*\)\]/g, (_all, ck, disp = "") => {
    if (disp) {
      const dk = disp.startsWith("$") && disp.endsWith("$") ? disp.slice(1, -1).split("|")[0] : "";
      if (dk && loc.has(dk)) return cleanLoc(loc.get(dk), loc, isZh, depth + 1);
      if (!disp.includes("$")) return cleanLoc(disp, loc, isZh, depth + 1);
    }
    return cleanLoc(loc.get(ck) || disp || ck, loc, isZh, depth + 1);
  });
  s = s.replace(/\[(concept_[A-Za-z0-9_]+)(?:\|([^\]]+))?\]/g, (_all, ck, fmt = "") => {
    const gk = `glossary_${ck.slice(8)}`;
    const pk = fmt.includes("p") ? `${ck}s` : "";
    const resolved = (pk && loc.get(pk)) || loc.get(ck) || loc.get(gk) || ck;
    return cleanLoc(resolved, loc, isZh, depth + 1);
  });
  s = s.replace(/\$([A-Za-z0-9_:.]+)(?:\|[^$]+)?\$/g, (all, k) => {
    const fk = loc.has(k) ? k : (k.startsWith("concept_") && loc.has(`glossary_${k.slice(8)}`) ? `glossary_${k.slice(8)}` : "");
    if (!fk) return all;
    return cleanLoc(loc.get(fk), loc, isZh, depth + 1);
  });
  s = s.replace(/\[GetInterestGroupVariant\(['"]([^'"]+)['"]\s*,\s*GetPlayer\)\.(?:GetNameWithCountryVariant|GetNameNoFormatting|GetName)\]/g, (_all, k) => (
    cleanLoc(loc.get(k) || k, loc, isZh, depth + 1)
  ));
  s = s.replace(/\[Get(?:InstitutionType|PopType|CombatUnitGroup|CombatUnitType|DiplomaticActionType|BuildingType|LawType|Ideology|HarvestConditionType|StateRegion|GeographicRegion|StrategicRegion|Culture|Religion|Goods|CompanyType|Technology)\(['"]([^'"]+)['"]\)\.(?:GetName|GetNameNoFormatting)\]/g, (_all, k) => (
    cleanLoc(loc.get(k) || k, loc, isZh, depth + 1)
  ));
  s = s.replace(/\[GetStaticModifier\(['"]([^'"]+)['"]\)\.GetDesc\]/g, (_all, k) => (
    cleanLoc(loc.get(`${k}_desc`) || loc.get(k) || "", loc, isZh, depth + 1)
  ));
  s = s.replace(/(^|\n):(\d+)\s+/g, "$1");
  s = s.replace(/@[A-Za-z0-9_]+!/g, "");
  s = s.replace(/#!/g, "").replace(/#(?:[A-Za-z0-9_]+(?::\d+)?)?\s?/g, "");

  s = s.replace(/\bcountry_([a-z0-9_]+)_cultural_acceptance_add\b/g, (all, ck) => {
    if (!loc.has(ck)) return all;
    const cn = cleanLoc(loc.get(ck), loc, isZh, depth + 1);
    return isZh ? `${cn}文化接纳度` : `${cn} Cultural Acceptance`;
  });
  s = s.replace(/\bcountry_fervor_target_([a-z0-9_]+)_add\b/g, (all, ck) => {
    if (!loc.has(ck)) return all;
    const cn = cleanLoc(loc.get(ck), loc, isZh, depth + 1);
    return isZh ? `${cn}文化狂热目标` : `${cn} Cultural Fervor Target`;
  });
  s = s.replace(/\bstate_([a-z0-9_]+)_standard_of_living_add\b/g, (all, ck) => {
    if (!loc.has(ck)) return all;
    const cn = cleanLoc(loc.get(ck), loc, isZh, depth + 1);
    return isZh ? `${cn}生活水平` : `${cn} Standard of Living`;
  });
  return s;
}

function patchJsonCatalog(relPath, loc, isZh) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) return 0;
  const obj = JSON.parse(fs.readFileSync(full, "utf8").replace(/^\uFEFF/, ""));
  let changed = 0;
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v !== "string") continue;
    const nv = cleanLoc(v, loc, isZh);
    if (nv !== v) {
      obj[k] = nv;
      changed += 1;
    }
  }
  if (changed) fs.writeFileSync(full, `${JSON.stringify(obj, null, 2)}\n`, "utf8");
  return changed;
}

function sha256Lf(text) {
  return crypto.createHash("sha256").update(String(text).replace(/\r\n/g, "\n"), "utf8").digest("hex");
}

function patchChunkDir(relDir, isVc) {
  const fullDir = path.join(root, relDir);
  if (!fs.existsSync(fullDir)) return 0;
  let totalChanged = 0;
  const changedFileHashes = new Map();
  for (const fn of fs.readdirSync(fullDir)) {
    const match = fn.match(/^locale-.*\.(zh-Hans|en)\.js$/);
    if (!match) continue;
    const isZh = match[1] === "zh-Hans";
    const loc = isVc ? (isZh ? vcZh : vcEn) : (isZh ? baseZh : baseEn);
    const p = path.join(fullDir, fn);
    const raw = fs.readFileSync(p, "utf8").replace(/^\uFEFF/, "");
    const assignIdx = raw.indexOf("=");
    if (assignIdx < 0) continue;
    const lhs = raw.slice(0, assignIdx + 1);
    const ctx = { window: {} };
    vm.runInNewContext(raw, ctx);
    const keyName = Object.keys(ctx.window)[0];
    if (!keyName) continue;
    const payload = ctx.window[keyName];
    let changed = 0;
    function walk(node) {
      if (!node || typeof node !== "object") return;
      for (const [k, v] of Object.entries(node)) {
        if (typeof v === "string") {
          const nv = cleanLoc(v, loc, isZh);
          if (nv !== v) {
            node[k] = nv;
            changed += 1;
          }
        } else if (v && typeof v === "object") {
          walk(v);
        }
      }
    }
    walk(payload);
    if (changed) {
      let nextContent;
      const chunkIds = keyName === "VIC3_LOCALE_CHUNKS" && payload && typeof payload === "object"
        ? Object.keys(payload)
        : [];
      if (chunkIds.length === 1) {
        const chunkId = chunkIds[0];
        nextContent = `window.VIC3_LOCALE_CHUNKS = window.VIC3_LOCALE_CHUNKS || {};\nwindow.VIC3_LOCALE_CHUNKS[${JSON.stringify(chunkId)}] = ${JSON.stringify(payload[chunkId])};\n`;
      } else {
        const multiline = raw.includes("\n  ");
        const serialized = multiline ? JSON.stringify(payload, null, 2) : JSON.stringify(payload);
        nextContent = `${lhs} ${serialized};\n`;
      }
      fs.writeFileSync(p, nextContent, "utf8");
      changedFileHashes.set(fn, sha256Lf(nextContent));
      totalChanged += changed;
    }
  }
  for (const dataName of ["data-events.js", "data-content.js"]) {
    const dp = path.join(fullDir, dataName);
    if (!fs.existsSync(dp)) continue;
    const raw = fs.readFileSync(dp, "utf8").replace(/^\uFEFF/, "");
    const sb = { window: {} };
    vm.runInNewContext(raw, sb);
    const chunk = sb.window.VIC3_DATA_CHUNK;
    if (!chunk || typeof chunk !== "object") continue;
    const zhLoc = isVc ? vcZh : baseZh;
    const enLoc = isVc ? vcEn : baseEn;
    let changed = 0;
    function cleanStrings(node, loc, isZh) {
      if (!node || typeof node !== "object") return;
      for (const [k, v] of Object.entries(node)) {
        if (typeof v === "string") {
          const nv = cleanLoc(v, loc, isZh);
          if (nv !== v) { node[k] = nv; changed += 1; }
        } else if (v && typeof v === "object") {
          cleanStrings(v, loc, isZh);
        }
      }
    }
    function walkLocalesOnly(node) {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) {
        for (const item of node) walkLocalesOnly(item);
        return;
      }
      if (node.locales && typeof node.locales === "object") {
        if (node.locales.zhHans) cleanStrings(node.locales.zhHans, zhLoc, true);
        if (node.locales.en) cleanStrings(node.locales.en, enLoc, false);
      }
      for (const [k, v] of Object.entries(node)) {
        if (k === "locales" || k === "script" || k === "raw") continue;
        if (v && typeof v === "object") walkLocalesOnly(v);
      }
    }
    walkLocalesOnly(chunk);
    if (changed) {
      const nextContent = `window.VIC3_DATA_CHUNK = ${JSON.stringify(chunk)};\n`;
      fs.writeFileSync(dp, nextContent, "utf8");
      changedFileHashes.set(dataName, sha256Lf(nextContent));
      totalChanged += changed;
    }
  }
  const indexPath = path.join(fullDir, "data-index.js");
  if (fs.existsSync(indexPath)) {
    const sandbox = { window: {} };
    vm.runInNewContext(fs.readFileSync(indexPath, "utf8"), sandbox, { filename: indexPath });
    const index = sandbox.window.VIC3_DATA_INDEX;
    let indexUpdated = false;
    for (const localeChunks of Object.values(index?.locales?.chunks || {})) {
      for (const group of Object.values(localeChunks || {})) {
        for (const entry of group?.files || []) {
          const targetPath = path.join(fullDir, entry.path || "");
          if (!entry.path || !fs.existsSync(targetPath)) continue;
          const actualHash = changedFileHashes.get(entry.path) || sha256Lf(fs.readFileSync(targetPath, "utf8"));
          if (entry.sha256 !== actualHash) {
            entry.sha256 = actualHash;
            indexUpdated = true;
          }
        }
      }
    }
    if (index?.locales?.content?.source && changedFileHashes.has(index.locales.content.source)) {
      const nextContentHash = changedFileHashes.get(index.locales.content.source);
      if (index.locales.content.sha256 !== nextContentHash) {
        index.locales.content.sha256 = nextContentHash;
        indexUpdated = true;
      }
    }
    if (indexUpdated) {
      fs.writeFileSync(indexPath, `window.VIC3_DATA_INDEX = ${JSON.stringify(index)};\n`, "utf8");
    }
  }
  return totalChanged;
}

const summary = {
  db_1_15_1_zh: patchJsonCatalog("database/vic3_1.15.1/locales/zh-Hans.json", baseZh, true),
  db_1_15_1_en: patchJsonCatalog("database/vic3_1.15.1/locales/en.json", baseEn, false),
  db_vc_zh: patchJsonCatalog("database/victorian_century/locales/zh-Hans.json", vcZh, true),
  db_vc_en: patchJsonCatalog("database/victorian_century/locales/en.json", vcEn, false),
  site_1_15_3: patchChunkDir("site/versions/1.15.3", false),
  site_1_15_2: patchChunkDir("site/versions/1.15.2", false),
  site_1_15_1: patchChunkDir("site/versions/1.15.1", false),
  site_1_15_0: patchChunkDir("site/versions/1.15.0", false),
  site_vc: patchChunkDir("site/vc", true),
  standalone_vc: patchChunkDir("Victorian Century Database", true),
};

console.log(JSON.stringify(summary, null, 2));
