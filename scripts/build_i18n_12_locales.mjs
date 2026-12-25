/**
 * Build 12-locale entity locale chunks, split `locale-content.<lang>.js`, and per-locale
 * `search-index.<lang>.js` for Vic3 Database 2.x (baseline 1.15.3 + 4 Mod subsites).
 *
 * Usage:
 *   node scripts/build_i18n_12_locales.mjs [gameRoot] [vcRoot]
 *
 * Output writes strictly to THIS worktree's `site/` directory (reading base chunks from
 * main repo `site/` when running in a git worktree so the main repo is never modified).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { LOCALE_LIST, SUPPORTED_LOCALES } from "./lib/locales-config.mjs";
import { loadModTradOverrides, toZhHant } from "./lib/zh-hant-converter.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const gameRoot =
  process.argv[2] ||
  process.env.VIC3_GAME_ROOT ||
  "D:/SteamLibrary/steamapps/common/Victoria 3/game";
const vcRoot =
  process.argv[3] ||
  process.env.VICTORIAN_CENTURY_MOD_ROOT ||
  "D:/SteamLibrary/steamapps/workshop/content/529340/3219394272";

function resolveMainSiteDir() {
  const localSite = path.join(repoRoot, "site");
  const gitMarker = path.join(repoRoot, ".git");
  try {
    if (fs.existsSync(gitMarker) && fs.statSync(gitMarker).isFile()) {
      const match = /gitdir:\s*(.+)/i.exec(fs.readFileSync(gitMarker, "utf8"));
      if (match) {
        const gitDir = path.resolve(repoRoot, match[1].trim());
        const commonPath = path.join(gitDir, "commondir");
        const commonDir = fs.existsSync(commonPath)
          ? path.resolve(gitDir, fs.readFileSync(commonPath, "utf8").trim())
          : path.resolve(gitDir, "..", "..");
        const mainSite = path.resolve(commonDir, "..", "site");
        if (fs.existsSync(mainSite)) return mainSite;
      }
    }
  } catch {
    // Fall back to local site
  }
  return localSite;
}

const READ_SITE_DIR = resolveMainSiteDir();
const WRITE_SITE_DIR = path.join(repoRoot, "site");

function sha256Text(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

function writeAtomically(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, content, "utf8");
  fs.renameSync(tmp, filePath);
}

function evalJsFile(filePath) {
  const sandbox = { window: {} };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fs.readFileSync(filePath, "utf8"), sandbox, { filename: filePath });
  return sandbox;
}

function resolveReadableFile(relPath) {
  const local = path.join(WRITE_SITE_DIR, relPath);
  if (fs.existsSync(local)) return local;
  const main = path.join(READ_SITE_DIR, relPath);
  if (fs.existsSync(main)) return main;
  return null;
}

function loadParadoxYmlMap(baseDirs, vic3LangDir) {
  const map = new Map();
  for (const base of baseDirs) {
    if (!base) continue;
    const dir = path.join(base, "localization", vic3LangDir);
    if (!fs.existsSync(dir)) continue;
    const walk = (d) => {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.name.endsWith(".yml")) {
          const text = fs.readFileSync(full, "utf8");
          for (const line of text.split(/\r?\n/)) {
            const m = line.match(/^\s*([A-Za-z0-9_.\-']+):\d*\s+"(.*)"\s*(?:#.*)?$/);
            if (m) {
              map.set(m[1], m[2]);
            }
          }
        }
      }
    };
    walk(dir);
  }
  return map;
}

function applyCaseModifier(text, mod) {
  if (!mod) return text;
  if (/l/.test(mod)) return String(text).toLowerCase();
  if (/u/.test(mod)) return String(text).toUpperCase();
  return text;
}

function cleanLocText(raw, locMap, depth = 0, langCode = "en") {
  if (!raw) return "";
  let out = String(raw);
  if (depth < 4 && locMap) {
    out = out.replace(/\$([A-Za-z0-9_.\-']+)(?:\|([^$]*))?\$/g, (all, k, mod) => {
      const hit = locMap.get(k);
      if (hit === undefined) return all;
      const expanded = cleanLocText(hit, locMap, depth + 1, langCode);
      return applyCaseModifier(expanded, mod);
    });
    out = out.replace(/\[(?:Concept|Glossary)\(\s*['"][^'"]*['"]\s*,\s*['"]([^'"]*)['"]\s*\)(?:\|([^\]]*))?\]/gi, (_all, label, mod) =>
      applyCaseModifier(label, mod),
    );
    out = out.replace(/\[Concept\(\s*['"]([A-Za-z0-9_]+)['"]\s*\)(?:\|([^\]]*))?\]/gi, (all, k, mod) => {
      const hit = locMap.get(k);
      if (hit === undefined) return all;
      return applyCaseModifier(cleanLocText(hit, locMap, depth + 1, langCode), mod);
    });
    out = out.replace(/\[(concept_[A-Za-z0-9_]+)(?:\|([^\]]*))?\]/g, (all, k, mod) => {
      const hit = locMap.get(k);
      if (hit === undefined) return all;
      return applyCaseModifier(cleanLocText(hit, locMap, depth + 1, langCode), mod);
    });
    out = out.replace(
      /\[GetInterestGroupVariant\(\s*['"]([A-Za-z0-9_.\-]+)['"][^)]*\)\.GetName[^\]]*?(\|[^\]]*)?\]/g,
      (all, k, mod) => {
        const hit = locMap.get(k);
        if (hit === undefined) return all;
        return applyCaseModifier(cleanLocText(hit, locMap, depth + 1, langCode), mod);
      },
    );
    out = out.replace(
      /\[GetStaticModifier\(\s*['"]([A-Za-z0-9_.\-]+)['"]\s*\)\.Get(Name[A-Za-z]*|Desc)(?:\|([^\]]*))?\]/g,
      (all, k, prop, mod) => {
        if (prop === "Desc") {
          const hit = locMap.get(`${k}_desc`);
          return hit === undefined ? all : applyCaseModifier(cleanLocText(hit, locMap, depth + 1, langCode), mod);
        }
        const hit = locMap.get(k) ?? locMap.get(`modifier_${k}`);
        return hit === undefined ? all : applyCaseModifier(cleanLocText(hit, locMap, depth + 1, langCode), mod);
      },
    );
    out = out.replace(
      /\[GetGeographicRegion\(\s*['"]([A-Za-z0-9_.\-]+)['"]\s*\)\.GetName[^\]]*?(\|[^\]]*)?\]/g,
      (all, k, mod) => {
        const hit = locMap.get(k) ?? locMap.get(`geographic_region_${k}`);
        return hit === undefined ? all : applyCaseModifier(cleanLocText(hit, locMap, depth + 1, langCode), mod);
      },
    );
    out = out.replace(
      /\[GetStrategicRegion\(\s*['"]([A-Za-z0-9_.\-]+)['"]\s*\)\.GetName[^\]]*?(\|[^\]]*)?\]/g,
      (all, k, mod) => {
        const hit = locMap.get(k) ?? locMap.get(`region_${k}`);
        return hit === undefined ? all : applyCaseModifier(cleanLocText(hit, locMap, depth + 1, langCode), mod);
      },
    );
    out = out.replace(
      /\[Get(?:LawType|Technology|BuildingType|Goods|Ideology|PopType|Religion|Culture|CharacterTrait|StateRegion|InstitutionType|DecreeType|SubjectType|DiplomaticActionType|CompanyType|Party|HarvestConditionType|BattleCondition|CombatUnitGroup|CountryType)\(\s*['"]([A-Za-z0-9_.\-]+)['"]\s*\)\.GetName[^\]]*?(\|[^\]]*)?\]/g,
      (all, k, mod) => {
        const hit = locMap.get(k);
        return hit === undefined ? all : applyCaseModifier(cleanLocText(hit, locMap, depth + 1, langCode), mod);
      },
    );
    out = out.replace(
      /\[SelectLocalization\([^,\]]+,\s*['"]([A-Za-z0-9_.\-]+)['"]\s*,\s*['"]([A-Za-z0-9_.\-]+)['"]\s*\)\]/g,
      (all, k1, k2) => {
        const hit = locMap.get(k2) ?? locMap.get(k1);
        return hit === undefined ? all : cleanLocText(hit, locMap, depth + 1, langCode);
      },
    );
    out = out.replace(
      /\[Select_CString\([^,\]]+,\s*'([^']*)'\s*,\s*'([^']*)'\s*\)\]/g,
      (_all, s1, s2) => (s1 || s2 || ""),
    );
  }
  out = out
    .replace(/@[A-Za-z0-9_]+!\[Nbsp\]/gi, "")
    .replace(/@[A-Za-z0-9_]+!/g, "")
    .replace(/\[Nbsp\]/gi, " ")
    .replace(/#(?:[A-Za-z0-9_;:]+)\s*/g, "")
    .replace(/#!/g, "")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\\n/g, "\n")
    .trim();
  return out;
}

function normalizeForReverseLookup(text) {
  return String(text || "")
    .replace(/@[A-Za-z0-9_]+!/g, "")
    .replace(/\[Concept\(\s*['"][^'"]*['"]\s*,\s*['"]([^'"]*)['"]\s*\)\]/gi, "$1")
    .replace(/#(?:[A-Za-z0-9_;:]+)\s*/g, "")
    .replace(/#!/g, "")
    .replace(/\\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Derives candidate Victoria 3 raw localization `.yml` keys from a semantic key
 * used inside `locale-*.en.js` (e.g. `law:law_autocracy.name` -> `["law_autocracy"]`).
 */
function deriveRawKeyCandidates(semanticKey) {
  const candidates = [];
  if (!semanticKey.includes(":")) {
    candidates.push(semanticKey);
    return candidates;
  }

  const colonIdx = semanticKey.indexOf(":");
  const prefix = semanticKey.slice(0, colonIdx);
  const rest = semanticKey.slice(colonIdx + 1);
  const lastDot = rest.lastIndexOf(".");
  const stem = lastDot > 0 ? rest.slice(0, lastDot) : rest;
  const field = lastDot > 0 ? rest.slice(lastDot + 1) : "";

  // Strip composite prefixes like `item:0:building_xxx` or `interest_group_flavor:ig_xxx:flavor_key`
  const innerKey = stem.includes(":") ? stem.slice(stem.lastIndexOf(":") + 1) : stem;

  if (field === "name" || field === "displayName" || field === "label" || field === "") {
    if (prefix === "achievement") {
      candidates.push(`ACHIEVEMENT_${innerKey}`, innerKey);
    } else if (prefix === "modifier") {
      candidates.push(`modifier_${innerKey}`, innerKey);
    } else if (prefix === "party") {
      const bare = innerKey.replace(/_party$/, "");
      candidates.push(innerKey, `party_${bare}`, `party_${bare}s`);
    } else if (prefix === "country") {
      candidates.push(innerKey);
    } else if (prefix === "event-group") {
      candidates.push(innerKey, `je_group_${innerKey}`);
    } else if (prefix === "geographic_region") {
      candidates.push(innerKey, `geographic_region_${innerKey}`);
    } else if (prefix === "strategic_region") {
      candidates.push(innerKey, `region_${innerKey}`);
    } else if (prefix === "building" || prefix === "goods" || prefix === "prestige_good" || prefix === "item") {
      candidates.push(innerKey);
    } else {
      candidates.push(innerKey);
    }
  } else if (field === "description" || field === "desc") {
    if (prefix === "achievement") {
      candidates.push(`ACHIEVEMENT_DESC_${innerKey}`, `${innerKey}_desc`);
    } else if (prefix === "modifier") {
      candidates.push(`modifier_${innerKey}_desc`, `${innerKey}_desc`);
    } else if (prefix === "event") {
      candidates.push(`${innerKey}.d`, `${innerKey}_desc`);
    } else {
      candidates.push(`${innerKey}_desc`, `${innerKey}_description`);
    }
  } else if (field === "adjective") {
    if (prefix === "country") {
      candidates.push(`${innerKey}_ADJ`);
    } else {
      candidates.push(`${innerKey}_ADJ`, `${innerKey}_adj`);
    }
  } else if (field === "title") {
    if (prefix === "event") {
      candidates.push(`${innerKey}.t`, `${innerKey}.title`, innerKey);
    } else {
      candidates.push(innerKey);
    }
  } else if (field === "flavor") {
    if (prefix === "event") {
      candidates.push(`${innerKey}.f`, `${innerKey}_flavor`);
    }
  } else if (field === "reason") {
    candidates.push(`${innerKey}_reason`);
  } else if (field === "tooltip") {
    candidates.push(`${innerKey}_tooltip`, `${innerKey}_tt`);
  } else if (field === "groupName") {
    candidates.push(innerKey);
  } else if (rest.includes(".option.")) {
    const optKey = rest.slice(rest.indexOf(".option.") + ".option.".length);
    candidates.push(optKey);
  }

  return candidates;
}

function buildEnglishReverseIndex(enMap) {
  const rev = new Map();
  for (const [k, rawVal] of enMap.entries()) {
    const norm = normalizeForReverseLookup(cleanLocText(rawVal, enMap));
    if (!norm || norm.length > 260) continue;
    let bucket = rev.get(norm);
    if (!bucket) {
      bucket = [];
      rev.set(norm, bucket);
    }
    if (bucket.length < 12) bucket.push(k);
  }
  return rev;
}

function translateSemanticEntry(
  semanticKey,
  enVal,
  enMap,
  enReverse,
  targetMap,
  options = {},
) {
  const { strictVanillaMatch = false, langCode = "en" } = options;
  const trimmedEn = String(enVal ?? "").trim();
  if (!trimmedEn) return undefined;
  const normEn = normalizeForReverseLookup(trimmedEn);

  const candidates = deriveRawKeyCandidates(semanticKey);
  for (const rawKey of candidates) {
    if (!targetMap.has(rawKey)) continue;
    if (strictVanillaMatch) {
      // For Mod subsites: ONLY inherit vanilla official translation when Mod did not rewrite the English string
      const vanillaRawEn = enMap.get(rawKey);
      if (vanillaRawEn === undefined) continue;
      const vanillaNormEn = normalizeForReverseLookup(cleanLocText(vanillaRawEn, enMap));
      if (!vanillaNormEn || vanillaNormEn !== normEn) continue;
    }
    const rawTarget = targetMap.get(rawKey);
    if (rawTarget && rawTarget.trim()) {
      return cleanLocText(rawTarget, targetMap, 0, langCode);
    }
  }

  // Exact reverse-lookup by official English text for unchanged dynamic names, flavor IGs, modifiers, etc.
  if (normEn) {
    const matchedKeys = enReverse.get(normEn);
    if (matchedKeys && matchedKeys.length > 0) {
      for (const mk of matchedKeys) {
        if (targetMap.has(mk)) {
          const val = cleanLocText(targetMap.get(mk), targetMap, 0, langCode);
          if (val && val.trim()) return val;
        }
      }
    }
  }

  return undefined;
}

function serializeLocaleChunkJs(chunkId, locale, messages) {
  const payload = {
    locale,
    messages,
  };
  return `window.VIC3_LOCALE_CHUNKS = window.VIC3_LOCALE_CHUNKS || {};\nwindow.VIC3_LOCALE_CHUNKS[${JSON.stringify(chunkId)}] = ${JSON.stringify(payload)};\n`;
}

function buildContentMessagesFromDataChunk(
  dataContent,
  langCode,
  targetMap,
  tradOverrides,
  enMap = null,
  strictVanillaMatch = false,
) {
  const messages = {};
  const isZhHant = langCode === "zh-Hant";

  const put = (msgKey, val) => {
    if (val && String(val).trim()) {
      messages[msgKey] = String(val).trim();
    }
  };

  const pickOfficial = (rawKey, modEnText) => {
    if (!targetMap || !targetMap.has(rawKey)) return "";
    if (strictVanillaMatch && enMap) {
      const vanillaRaw = enMap.get(rawKey);
      if (vanillaRaw === undefined) return "";
      const normVanilla = normalizeForReverseLookup(cleanLocText(vanillaRaw, enMap));
      const normMod = normalizeForReverseLookup(modEnText || "");
      if (!normVanilla || !normMod || normVanilla !== normMod) return "";
    }
    return cleanLocText(targetMap.get(rawKey), targetMap, 0, langCode);
  };

  for (const g of dataContent.journalEntryGroups || []) {
    const id = g.id || g.script_key;
    if (!id) continue;
    if (isZhHant) {
      const zhName = g.locales?.zhHans?.name;
      if (zhName) put(`journal_group:${id}.name`, toZhHant(zhName, { key: id, overrides: tradOverrides }));
    } else if (targetMap) {
      put(`journal_group:${id}.name`, pickOfficial(id, g.locales?.en?.name));
    }
  }

  for (const je of dataContent.journalEntries || []) {
    const id = je.id || je.script_key;
    if (!id) continue;
    if (isZhHant) {
      const src = je.locales?.zhHans || {};
      if (src.name) put(`journal:${id}.name`, toZhHant(src.name, { key: id, overrides: tradOverrides }));
      if (src.reason) put(`journal:${id}.reason`, toZhHant(src.reason, { key: `${id}_reason`, overrides: tradOverrides }));
      if (src.desc) put(`journal:${id}.desc`, toZhHant(src.desc, { key: `${id}_desc`, overrides: tradOverrides }));
    } else if (targetMap) {
      const enSrc = je.locales?.en || {};
      put(`journal:${id}.name`, pickOfficial(id, enSrc.name));
      put(`journal:${id}.reason`, pickOfficial(`${id}_reason`, enSrc.reason));
      put(`journal:${id}.desc`, pickOfficial(`${id}_desc`, enSrc.desc));
    }
  }

  for (const dec of dataContent.decisions || []) {
    const id = dec.id || dec.script_key;
    if (!id) continue;
    if (isZhHant) {
      const src = dec.locales?.zhHans || {};
      if (src.name) put(`decision:${id}.name`, toZhHant(src.name, { key: id, overrides: tradOverrides }));
      if (src.desc) put(`decision:${id}.desc`, toZhHant(src.desc, { key: `${id}_desc`, overrides: tradOverrides }));
      if (src.tooltip) put(`decision:${id}.tooltip`, toZhHant(src.tooltip, { key: `${id}_tooltip`, overrides: tradOverrides }));
    } else if (targetMap) {
      const enSrc = dec.locales?.en || {};
      put(`decision:${id}.name`, pickOfficial(id, enSrc.name));
      put(`decision:${id}.desc`, pickOfficial(`${id}_desc`, enSrc.desc));
      put(`decision:${id}.tooltip`, pickOfficial(`${id}_tooltip`, enSrc.tooltip));
    }
  }

  for (const ev of dataContent.contentEvents || []) {
    const id = ev.id || ev.script_key;
    if (!id) continue;
    if (isZhHant) {
      const src = ev.locales?.zhHans || {};
      if (src.title) put(`event:${id}.title`, toZhHant(src.title, { key: `${id}.t`, overrides: tradOverrides }));
      if (src.desc) put(`event:${id}.desc`, toZhHant(src.desc, { key: `${id}.d`, overrides: tradOverrides }));
      if (src.flavor) put(`event:${id}.flavor`, toZhHant(src.flavor, { key: `${id}.f`, overrides: tradOverrides }));
      if (src.options && typeof src.options === "object") {
        for (const [optKey, optText] of Object.entries(src.options)) {
          if (optText) put(`event:${id}.option.${optKey}`, toZhHant(optText, { key: optKey, overrides: tradOverrides }));
        }
      }
    } else if (targetMap) {
      const enSrc = ev.locales?.en || {};
      const tKey = targetMap.has(`${id}.t`) ? `${id}.t` : `${id}.title`;
      put(`event:${id}.title`, pickOfficial(tKey, enSrc.title));
      put(`event:${id}.desc`, pickOfficial(`${id}.d`, enSrc.desc));
      put(`event:${id}.flavor`, pickOfficial(`${id}.f`, enSrc.flavor));
      for (const opt of ev.options || []) {
        const optKey = typeof opt === "string" ? opt : opt?.name;
        if (optKey) {
          put(`event:${id}.option.${optKey}`, pickOfficial(optKey, enSrc.options?.[optKey]));
        }
      }
    }
  }

  return messages;
}

function resolveExistingSiteAsset(candidates) {
  for (const raw of candidates) {
    if (!raw) continue;
    const clean = String(raw).replace(/^\/+/, "").replace(/\\/g, "/");
    if (!clean) continue;
    if (fs.existsSync(path.join(WRITE_SITE_DIR, clean)) || fs.existsSync(path.join(READ_SITE_DIR, clean))) {
      return `/${clean}`;
    }
  }
  return "";
}

function fileStem(rawPath) {
  const norm = String(rawPath || "").replace(/\\/g, "/");
  const base = norm.slice(norm.lastIndexOf("/") + 1);
  return base.replace(/\.(dds|png|webp|tga|jpg|jpeg)$/i, "");
}

/**
 * Extracts verified (disk-checked, zero-404) icon URLs for every search-index entity
 * from the dataset's data chunks and country-flags maps.
 */
function buildSearchIconMap(relRoot, dataIndex) {
  const iconMap = new Map();
  const sitePrefix =
    relRoot === "vc" ? "vc/" : relRoot === "ra" ? "ra/" : "";

  const pickAsset = (relAssetPath) => {
    const clean = String(relAssetPath || "").replace(/^\/+/, "");
    if (!clean) return "";
    const webpClean = /\.png$/i.test(clean) ? clean.replace(/\.png$/i, ".webp") : "";
    const candidates = [];
    if (webpClean) {
      if (sitePrefix && !webpClean.startsWith(sitePrefix)) candidates.push(`${sitePrefix}${webpClean}`);
      candidates.push(webpClean);
    }
    if (sitePrefix && !clean.startsWith(sitePrefix)) candidates.push(`${sitePrefix}${clean}`);
    candidates.push(clean);
    return resolveExistingSiteAsset(candidates);
  };

  const setIcon = (kind, key, url) => {
    if (key && url && !iconMap.has(`${kind}:${key}`)) {
      iconMap.set(`${kind}:${key}`, url);
    }
  };

  // Load merged chunk payloads
  const merged = {};
  for (const spec of Object.values(dataIndex.chunks || {})) {
    for (const file of spec.files || []) {
      const full = resolveReadableFile(path.posix.join(relRoot, file));
      if (!full) continue;
      try {
        const box = evalJsFile(full);
        const payload = box.VIC3_DATA_CHUNK || {};
        for (const [k, v] of Object.entries(payload)) {
          if (Array.isArray(v)) {
            merged[k] = merged[k] ? merged[k].concat(v) : v.slice();
          } else if (v && typeof v === "object" && (k === "characterPortraits")) {
            merged[k] = { ...(merged[k] || {}), ...v };
          }
        }
      } catch {
        // Ignore non-standard chunk
      }
    }
  }

  // 1. Country flags (highest priority default variant)
  const flagFiles =
    relRoot === "vc"
      ? ["assets/flags/country-flags.js", "vc/assets/flags/country-flags.js"]
      : ["assets/flags/country-flags.js", path.posix.join(relRoot, "country-flags.js")];
  const mergedFlags = {};
  for (const ff of flagFiles) {
    const full = resolveReadableFile(ff);
    if (!full) continue;
    try {
      const box = evalJsFile(full);
      const rawFlags = box.VIC3_VERSION_COUNTRY_FLAGS || box.VIC3_COUNTRY_FLAGS || {};
      const prefix = ff.startsWith("vc/") ? "vc/" : "";
      for (const [tag, entry] of Object.entries(rawFlags)) {
        if (!entry || !Array.isArray(entry.variants) || entry.variants.length === 0) continue;
        const sorted = [...entry.variants].sort(
          (a, b) => Number(a.priority || 0) - Number(b.priority || 0),
        );
        const def =
          sorted.find((v) => !v.triggerRaw || !String(v.triggerRaw).trim()) ||
          entry.variants[0];
        const img = String(def?.image || "").replace(/^\/+/, "");
        if (!img) continue;
        const imgWebp = /\.png$/i.test(img) ? img.replace(/\.png$/i, ".webp") : "";
        const flagCandidates = [];
        if (imgWebp) {
          if (prefix) flagCandidates.push(`${prefix}${imgWebp}`);
          flagCandidates.push(imgWebp);
        }
        if (prefix) flagCandidates.push(`${prefix}${img}`);
        flagCandidates.push(img);
        const resolved = resolveExistingSiteAsset(flagCandidates);
        if (resolved) mergedFlags[tag] = resolved;
      }
    } catch {
      // Ignore optional flag file
    }
  }
  for (const [tag, url] of Object.entries(mergedFlags)) {
    setIcon("country", tag, url);
  }

  // 2. Laws & Law Amendments (inherit parent_law icon)
  const lawIconByKey = new Map();
  for (const law of merged.laws || []) {
    const stem = fileStem(law.icon);
    const url = stem ? pickAsset(`assets/laws/${stem}.png`) : "";
    if (url) {
      lawIconByKey.set(law.key, url);
      setIcon("law", law.key, url);
    }
  }
  for (const amd of merged.lawAmendments || []) {
    const parentKey = amd.parent_law || (Array.isArray(amd.parent_laws) ? amd.parent_laws[0] : "");
    const url = parentKey ? lawIconByKey.get(parentKey) : "";
    if (url) setIcon("lawAmendment", amd.key, url);
  }

  // 3. Buildings, PMs, PM Groups, Goods, Prestige Goods
  for (const b of merged.buildings || []) {
    const url = pickAsset(b.icon?.site_path) || pickAsset(`assets/buildings/${b.key}.webp`);
    if (url) setIcon("building", b.key, url);
  }
  const pmIconByKey = new Map();
  for (const pm of merged.productionMethods || []) {
    const url = pickAsset(pm.icon?.site_path) || pickAsset(`assets/production-methods/${pm.key}.webp`);
    if (url) {
      pmIconByKey.set(pm.key, url);
      setIcon("productionMethod", pm.key, url);
    }
  }
  for (const pmg of merged.productionMethodGroups || []) {
    const keys = pmg.production_method_keys || pmg.production_methods || pmg.method_keys || [];
    for (const k of keys) {
      const url = pmIconByKey.get(k);
      if (url) {
        setIcon("productionMethodGroup", pmg.key, url);
        break;
      }
    }
  }
  const goodIconByKey = new Map();
  for (const g of merged.goods || []) {
    const url = pickAsset(g.icon?.site_path) || pickAsset(`assets/goods/${g.key}.webp`);
    if (url) {
      goodIconByKey.set(g.key, url);
      setIcon("goods", g.key, url);
      setIcon("good", g.key, url);
    }
  }
  for (const pg of merged.prestigeGoods || []) {
    const stem = fileStem(pg.icon?.source || pg.icon);
    const url =
      pickAsset(pg.icon?.site_path) ||
      pickAsset(`assets/prestige-goods/${pg.key}.webp`) ||
      (stem ? pickAsset(`assets/prestige-goods/${stem}.png`) : "") ||
      (pg.base_good_key ? goodIconByKey.get(pg.base_good_key) : "");
    if (url) setIcon("prestigeGood", pg.key, url);
  }

  // 4. Companies, Technologies, Ideologies, IGs, IG Traits, Parties
  for (const c of merged.companies || []) {
    const raw = typeof c.icon === "string" ? c.icon : c.icon?.site_path || c.icon?.source || "";
    const stem = fileStem(raw);
    const shortStem = stem.replace(/^company_/, "");
    const url =
      (raw.startsWith("assets/") ? pickAsset(raw) : "") ||
      (stem ? pickAsset(`assets/companies/${stem}.png`) : "") ||
      (shortStem ? pickAsset(`assets/companies/${shortStem}.png`) : "");
    if (url) setIcon("company", c.key, url);
  }
  for (const tech of merged.technologies || []) {
    const stem = fileStem(tech.icon);
    const url = (stem ? pickAsset(`assets/technologies/${stem}.webp`) : "") || pickAsset(`assets/technologies/${tech.key}.webp`);
    if (url) setIcon("technology", tech.key, url);
  }
  for (const ideo of merged.ideologies || []) {
    const stem = fileStem(ideo.icon);
    const url = stem ? pickAsset(`assets/ideologies/${stem}.png`) : "";
    if (url) setIcon("ideology", ideo.key, url);
  }
  const igIconByKey = new Map();
  for (const ig of merged.interestGroups || []) {
    const stem = fileStem(ig.texture || ig.icon);
    const url =
      (stem ? pickAsset(`assets/interest-groups/${stem}.webp`) : "") ||
      (stem ? pickAsset(`assets/interest-groups/${stem}.png`) : "");
    if (url) {
      igIconByKey.set(ig.key, url);
      setIcon("interestGroup", ig.key, url);
    }
  }
  for (const tr of merged.interestGroupTraits || []) {
    const stem = fileStem(tr.icon);
    const url = stem ? pickAsset(`assets/interest-group-traits/${stem}.png`) : "";
    if (url) setIcon("interestGroupTrait", tr.key, url);
  }
  for (const p of merged.parties || []) {
    const url = pickAsset(p.icon?.site_path) || pickAsset(`assets/political-parties/${p.key}.webp`);
    if (url) setIcon("party", p.key, url);
  }
  for (const rel of merged.religions || []) {
    const stem = fileStem(rel.icon_source || rel.icon || rel.key);
    const url =
      (stem ? pickAsset(`assets/event-icons/religion_icons/${stem}.webp`) : "") ||
      pickAsset(`assets/event-icons/religion_icons/${rel.key}.webp`);
    if (url) setIcon("religion", rel.key, url);
  }

  // 5. Military, Achievements, Characters, Character Traits
  for (const cu of merged.combatUnitTypes || []) {
    const url = pickAsset(cu.icon?.site_path) || pickAsset(`assets/combat-units/${cu.key}.webp`);
    if (url) setIcon("combatUnit", cu.key, url);
  }
  for (const mo of merged.mobilizationOptions || []) {
    const url = pickAsset(mo.icon?.site_path) || pickAsset(`assets/mobilization-options/${mo.key}.webp`);
    if (url) setIcon("mobilizationOption", mo.key, url);
  }
  for (const st of merged.shipTypes || []) {
    const url = pickAsset(st.icon?.site_path) || pickAsset(`assets/ship-types/${st.key}.webp`);
    if (url) setIcon("shipType", st.key, url);
  }
  for (const sm of merged.shipModifications || []) {
    const url = pickAsset(sm.icon?.site_path);
    if (url) setIcon("shipModification", sm.key, url);
  }
  for (const ach of merged.achievements || []) {
    const url =
      pickAsset(`assets/achievements/${ach.key}.webp`) ||
      pickAsset(`assets/achievements/achievement_${ach.key}.webp`);
    if (url) setIcon("achievement", ach.key, url);
  }
  const portraits = merged.characterPortraits || {};
  for (const [ck, pEntry] of Object.entries(portraits)) {
    const thumb = typeof pEntry === "string" ? pEntry : pEntry?.thumb || pEntry?.portrait || "";
    const url = thumb ? pickAsset(thumb) : "";
    if (url) setIcon("character", ck, url);
  }
  for (const ct of merged.characterTraits || []) {
    const raw = typeof ct.icon === "string" ? ct.icon : ct.icon?.site_path || "";
    const stem = fileStem(raw || ct.key);
    const url = (raw.startsWith("assets/") ? pickAsset(raw) : "") || pickAsset(`assets/character-traits/${stem}.webp`);
    if (url) setIcon("characterTrait", ct.key, url);
  }

  // 6. Journals & Events (verified against assets/event-icons)
  const resolveContentIcon = (rawIcon) => {
    const raw = String(rawIcon || "").trim();
    if (!raw) return "";
    const rel = raw
      .replace(/\\/g, "/")
      .replace(/^gfx\/interface\/icons\//i, "")
      .replace(/\.dds$/i, ".webp");
    if (!rel) return "";
    return pickAsset(`assets/event-icons/${rel}`) || pickAsset(`assets/event-icons/${rel.replace(/\.webp$/i, ".png")}`);
  };
  for (const je of merged.journalEntries || []) {
    const id = je.id || je.script_key || je.key;
    const url = resolveContentIcon(je.icon);
    if (id && url) setIcon("journal", id, url);
  }
  for (const ev of [...(merged.contentEvents || []), ...(merged.events || [])]) {
    const id = ev.id || ev.script_key || ev.key;
    const url = resolveContentIcon(ev.icon);
    if (id && url) setIcon("event", id, url);
  }

  return { iconMap, igIconByKey };
}

function buildSplitSearchIndex(baseSearchIndex, locale, allMessagesByLocale, tradOverrides, iconBundle = null) {
  const entries = [];
  const msgMap = allMessagesByLocale.get(locale) || {};

  const resolveNameForEntry = (entry) => {
    const enName = entry.names?.en || entry.key || entry.id;
    if (locale === "en") return enName;
    if (locale === "zh-Hans") return entry.names?.["zh-Hans"] || enName;
    if (locale === "zh-Hant") {
      const zhSrc = entry.names?.["zh-Hans"];
      return zhSrc ? toZhHant(zhSrc, { key: entry.key, overrides: tradOverrides }) : enName;
    }
    // Look up translated semantic key in the locale's exported chunk messages
    const lookupKeys = [
      `${entry.id}.name`,
      `${entry.id}.title`,
      `${entry.id}.displayName`,
      `${entry.kind}:${entry.key}.name`,
      `${entry.kind}:${entry.key}.title`,
      entry.key,
    ];
    for (const k of lookupKeys) {
      if (msgMap[k]) return msgMap[k];
    }
    return enName;
  };

  for (const entry of baseSearchIndex.entries || []) {
    const enName = entry.names?.en || entry.key || entry.id;
    const locName = resolveNameForEntry(entry);
    const names = locale === "en" ? { en: enName } : { [locale]: locName, en: enName };

    const out = {
      kind: entry.kind,
      id: entry.id,
      key: entry.key,
      names,
    };
    if (iconBundle) {
      let iconUrl = iconBundle.iconMap.get(`${entry.kind}:${entry.key}`) || "";
      if (!iconUrl && entry.kind === "interestGroupFlavor") {
        const igKey =
          entry.interestGroupKey ||
          (entry.navigationKey && entry.navigationKey.includes(":") ? entry.navigationKey.split(":", 1)[0] : "");
        if (igKey) iconUrl = iconBundle.igIconByKey.get(igKey) || "";
      }
      if (iconUrl) out.icon = iconUrl;
    }
    if (entry.navigationKey) out.navigationKey = entry.navigationKey;
    if (entry.interestGroupKey) out.interestGroupKey = entry.interestGroupKey;
    if (entry.countryTags) out.countryTags = entry.countryTags;
    if (entry.groupKey) out.groupKey = entry.groupKey;

    if (entry.groupNames) {
      const enGrp = entry.groupNames.en || "";
      if (locale === "en") {
        if (enGrp) out.groupNames = { en: enGrp };
      } else if (locale === "zh-Hans") {
        out.groupNames = { "zh-Hans": entry.groupNames["zh-Hans"] || enGrp, en: enGrp };
      } else if (locale === "zh-Hant") {
        const zhGrp = entry.groupNames["zh-Hans"];
        out.groupNames = {
          "zh-Hant": zhGrp ? toZhHant(zhGrp, { overrides: tradOverrides }) : enGrp,
          en: enGrp,
        };
      } else {
        const grpMsg = entry.groupKey ? msgMap[`journal_group:${entry.groupKey}.name`] : "";
        out.groupNames = { [locale]: grpMsg || enGrp, en: enGrp };
      }
    }

    if (entry.aliases) {
      const aliases = {};
      if (entry.aliases.en?.length) aliases.en = entry.aliases.en;
      if (locale === "zh-Hans" && entry.aliases["zh-Hans"]?.length) {
        aliases["zh-Hans"] = entry.aliases["zh-Hans"];
      } else if (locale === "zh-Hant" && entry.aliases["zh-Hans"]?.length) {
        aliases["zh-Hant"] = entry.aliases["zh-Hans"].map((a) => toZhHant(a, { overrides: tradOverrides }));
      }
      if (Object.keys(aliases).length > 0) out.aliases = aliases;
    }

    entries.push(out);
  }

  return {
    locales: locale === "en" ? ["en"] : [locale, "en"],
    entries,
  };
}

function processDatasetTarget(options) {
  const {
    name,
    relRoot,
    fullOfficial11,
    strictVanillaMatch = false,
    enMap,
    enReverse,
    officialMapsByLocale,
    tradOverrides,
  } = options;

  const indexRel = relRoot === "." ? "data-index.js" : `${relRoot}/data-index.js`;
  const indexSrcPath = resolveReadableFile(indexRel);
  if (!indexSrcPath) {
    console.warn(`[skip] ${name}: missing ${indexRel}`);
    return null;
  }

  const indexBox = evalJsFile(indexSrcPath);
  const dataIndex = structuredClone(indexBox.VIC3_DATA_INDEX);
  const outDir = path.join(WRITE_SITE_DIR, relRoot);
  fs.mkdirSync(outDir, { recursive: true });

  const enChunksSpec = dataIndex.locales?.chunks?.en || {};
  const zhChunksSpec = dataIndex.locales?.chunks?.["zh-Hans"] || {};

  const targetLocales = fullOfficial11
    ? SUPPORTED_LOCALES.filter((l) => l !== "en" && l !== "zh-Hans")
    : ["zh-Hant"];

  const allMessagesByLocale = new Map();
  for (const loc of SUPPORTED_LOCALES) allMessagesByLocale.set(loc, {});

  const stats = {};

  // 1. Export entity locale chunks for target locales
  for (const loc of targetLocales) {
    if (!dataIndex.locales.chunks[loc]) dataIndex.locales.chunks[loc] = {};
    let totalKeys = 0;
    let translatedKeys = 0;

    const sourceChunksSpec = loc === "zh-Hant" ? zhChunksSpec : enChunksSpec;
    const targetOfficialMap = officialMapsByLocale.get(loc);

    for (const [chunkName, spec] of Object.entries(sourceChunksSpec)) {
      const newFiles = [];
      for (const fileSpec of spec.files || []) {
        const relFile = path.posix.join(relRoot, fileSpec.path);
        const srcFull = resolveReadableFile(relFile);
        if (!srcFull) continue;

        const box = evalJsFile(srcFull);
        const chunksObj = box.VIC3_LOCALE_CHUNKS || {};
        const firstEntry = Object.values(chunksObj)[0];
        if (!firstEntry?.messages) continue;

        const outMessages = {};
        for (const [semKey, srcVal] of Object.entries(firstEntry.messages)) {
          totalKeys += 1;
          if (loc === "zh-Hant") {
            const converted = toZhHant(srcVal, { key: semKey, mode: "game", overrides: tradOverrides });
            outMessages[semKey] = converted;
            translatedKeys += 1;
          } else if (targetOfficialMap) {
            const tr = translateSemanticEntry(semKey, srcVal, enMap, enReverse, targetOfficialMap, {
              strictVanillaMatch,
              langCode: loc,
            });
            if (tr !== undefined) {
              outMessages[semKey] = tr;
              translatedKeys += 1;
            }
          }
        }

        Object.assign(allMessagesByLocale.get(loc), outMessages);

        const outFileName = fileSpec.path.replace(/\.(?:zh-Hans|en)\.js$/, `.${loc}.js`);
        const baseId = outFileName.replace(`.${loc}.js`, "");
        const chunkId = `${loc}:${chunkName}:${baseId}`;
        const jsSource = serializeLocaleChunkJs(chunkId, loc, outMessages);
        writeAtomically(path.join(outDir, outFileName), jsSource);

        newFiles.push({
          id: chunkId,
          path: outFileName,
          sha256: sha256Text(jsSource),
          missing: Math.max(0, Object.keys(firstEntry.messages).length - Object.keys(outMessages).length),
        });
      }

      if (newFiles.length > 0) {
        dataIndex.locales.chunks[loc][chunkName] = {
          files: newFiles,
          missing: newFiles.reduce((acc, f) => acc + (f.missing || 0), 0),
        };
      }
    }

    stats[loc] = {
      totalKeys,
      translatedKeys,
      coveragePct: totalKeys ? Number(((translatedKeys / totalKeys) * 100).toFixed(1)) : 0,
    };
  }

  // 2. Split `locale-content.<lang>.js` for datasets that include `data-content.js`
  const contentFile = resolveReadableFile(path.posix.join(relRoot, "data-content.js"));
  if (contentFile) {
    const contentBox = evalJsFile(contentFile);
    const contentChunk = contentBox.VIC3_DATA_CHUNK || {};
    for (const loc of targetLocales) {
      const targetOfficialMap = officialMapsByLocale.get(loc);
      const msgs = buildContentMessagesFromDataChunk(
        contentChunk,
        loc,
        targetOfficialMap,
        tradOverrides,
        enMap,
        strictVanillaMatch,
      );
      if (Object.keys(msgs).length > 0) {
        Object.assign(allMessagesByLocale.get(loc), msgs);
        const outFileName = `locale-content.${loc}.js`;
        const chunkId = `${loc}:content:locale-content`;
        const jsSource = serializeLocaleChunkJs(chunkId, loc, msgs);
        writeAtomically(path.join(outDir, outFileName), jsSource);
        if (!dataIndex.locales.chunks[loc]) dataIndex.locales.chunks[loc] = {};
        dataIndex.locales.chunks[loc].content = {
          files: [{ id: chunkId, path: outFileName, sha256: sha256Text(jsSource), missing: 0 }],
          missing: 0,
        };
        if (stats[loc]) stats[loc].contentKeys = Object.keys(msgs).length;
      }
    }
  }

  // 3. Split per-locale search index (`search-index.<lang>.js`) if dataset has a search index
  const baseSearchRel = dataIndex.search_index?.path || "search-index.js";
  const baseSearchFile = resolveReadableFile(path.posix.join(relRoot, baseSearchRel));
  const searchStats = {};
  if (baseSearchFile) {
    const baseSearchBox = evalJsFile(baseSearchFile);
    const baseSearchIndex = baseSearchBox.VIC3_SEARCH_INDEX;
    if (baseSearchIndex && Array.isArray(baseSearchIndex.entries)) {
      const iconBundle = buildSearchIconMap(relRoot, dataIndex);
      const byLocale = {};
      const searchLocales = fullOfficial11 ? SUPPORTED_LOCALES : ["zh-Hans", "zh-Hant", "en"];
      for (const loc of searchLocales) {
        const splitIdx = buildSplitSearchIndex(baseSearchIndex, loc, allMessagesByLocale, tradOverrides, iconBundle);
        const fileName = `search-index.${loc}.js`;
        const source = `window.VIC3_SEARCH_INDEX = ${JSON.stringify(splitIdx)};\n`;
        writeAtomically(path.join(outDir, fileName), source);
        byLocale[loc] = { path: fileName, sha256: sha256Text(source) };
        searchStats[loc] = {
          entries: splitIdx.entries.length,
          sizeKB: Number((Buffer.byteLength(source, "utf8") / 1024).toFixed(1)),
        };
      }
      dataIndex.search_index = {
        ...(dataIndex.search_index || { path: baseSearchRel }),
        by_locale: byLocale,
      };
    }
  }

  // 4. Update `locales.supported` and write updated `data-index.js` to THIS worktree
  dataIndex.locales.supported = fullOfficial11 ? [...SUPPORTED_LOCALES] : ["zh-Hans", "zh-Hant", "en"];
  const indexOut = `window.VIC3_DATA_INDEX = ${JSON.stringify(dataIndex, null, 2)};\n`;
  writeAtomically(path.join(outDir, "data-index.js"), indexOut);

  return { name, relRoot, supported: dataIndex.locales.supported, stats, searchStats };
}

function main() {
  const t0 = Date.now();
  console.log(`[i18n-12] Game root: ${gameRoot}`);
  console.log(`[i18n-12] Read site: ${READ_SITE_DIR}`);
  console.log(`[i18n-12] Write site: ${WRITE_SITE_DIR}`);

  const enMap = loadParadoxYmlMap([gameRoot], "english");
  const enReverse = buildEnglishReverseIndex(enMap);
  console.log(`[i18n-12] Loaded official english keys: ${enMap.size} (reverse index: ${enReverse.size})`);

  const officialMapsByLocale = new Map();
  for (const cfg of LOCALE_LIST) {
    if (cfg.code === "en" || cfg.code === "zh-Hans" || cfg.code === "zh-Hant") continue;
    const map = loadParadoxYmlMap([gameRoot], cfg.vic3Dir);
    officialMapsByLocale.set(cfg.code, map);
    console.log(`[i18n-12] Loaded ${cfg.code} (${cfg.vic3Dir}): ${map.size} keys`);
  }

  const vanillaTradOverrides = loadModTradOverrides([]);
  const vcTradOverrides = loadModTradOverrides([vcRoot]);

  const results = [];
  results.push(
    processDatasetTarget({
      name: "vanilla-1.15.3",
      relRoot: "versions/1.15.3",
      fullOfficial11: true,
      enMap,
      enReverse,
      officialMapsByLocale,
      tradOverrides: vanillaTradOverrides,
    }),
  );

  // Mod subsites: inherit official 11-language translations ONLY for keys whose English text matches vanilla
  // (zero machine translation; Mod-authored / rewritten keys stay English unless user imports a local pack)
  for (const sub of [
    { name: "victorian-century", relRoot: "vc", overrides: vcTradOverrides },
    { name: "real-world-resources", relRoot: "explorable-real-world-resources", overrides: vanillaTradOverrides },
    { name: "realism-ai", relRoot: "ra", overrides: vanillaTradOverrides },
    { name: "tr-rr-compat", relRoot: "tr-rr-compat", overrides: vanillaTradOverrides },
  ]) {
    results.push(
      processDatasetTarget({
        name: sub.name,
        relRoot: sub.relRoot,
        fullOfficial11: true,
        strictVanillaMatch: true,
        enMap,
        enReverse,
        officialMapsByLocale,
        tradOverrides: sub.overrides,
      }),
    );
  }

  // 5. Enrich announcement-data.js (main + vc) with Traditional Chinese fields in THIS worktree
  for (const annRel of ["announcement-data.js", "vc/announcement-data.js"]) {
    const annSrc = resolveReadableFile(annRel);
    if (!annSrc) continue;
    const annBox = evalJsFile(annSrc);
    const items = annBox.VICDATA_ANNOUNCEMENTS;
    if (!Array.isArray(items)) continue;
    const enriched = items.map((item) => ({
      ...item,
      title_zh_hant: item.title_zh_hant || toZhHant(item.title || "", { mode: "ui", overrides: vanillaTradOverrides }),
      body_zh_hant: item.body_zh_hant || toZhHant(item.body || "", { mode: "ui", overrides: vanillaTradOverrides }),
    }));
    writeAtomically(
      path.join(WRITE_SITE_DIR, annRel),
      `window.VICDATA_ANNOUNCEMENTS = ${JSON.stringify(enriched, null, 2)};\n`,
    );
  }

  console.log(
    JSON.stringify(
      {
        build_i18n_12_locales: "ok",
        elapsedSec: Number(((Date.now() - t0) / 1000).toFixed(2)),
        results: results.filter(Boolean),
      },
      null,
      2,
    ),
  );
}

main();
