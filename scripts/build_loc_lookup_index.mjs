/**
 * Builds lazy-loaded localization lookup datasets under `site/app/loc-lookup/` for `/loc`:
 *   - `loc-lookup.meta.json`: compact entry index (key, category mask, source flag, .yml file path, script entity refs)
 *   - `loc-lookup.<lang>.json`: raw Paradox localization strings (preserving $macro$, [Concept(...)], [SCOPE...], #color, @icon!) for all 12 locales
 *   - `loc-lookup.vc-overrides.<lang>.json`: VC mod override values for keys that modify vanilla strings
 *
 * Usage:
 *   node scripts/build_loc_lookup_index.mjs [gameRoot] [vcRoot]
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { LOCALE_LIST } from "./lib/locales-config.mjs";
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
const raRoot =
  process.argv[4] ||
  process.env.RA_MOD_ROOT ||
  "D:/SteamLibrary/steamapps/workshop/content/529340/2893069455";

// Bitmask categories matching web/src/core/domain/loc-lookup-engine.ts
const CAT_TOOLTIP = 1 << 0;       // 1: *.tt / *_tt / custom_tooltip
const CAT_CONCEPT = 1 << 1;       // 2: concept_*
const CAT_CUSTOM_LOC = 1 << 2;    // 4: custom_loc / custom_*
const CAT_TRIGGER_EFF = 1 << 3;   // 8: triggers / effects / game_rules
const CAT_MODIFIER = 1 << 4;      // 16: modifiers / static_modifiers
const CAT_SCRIPT = 1 << 5;        // 32: pdx-loc / script referenced

const SOURCE_VANILLA = 0;
const SOURCE_VC_ADDED = 1;
const SOURCE_VC_OVERRIDE = 2;
const SOURCE_RA_TRAIT = 3;
const SOURCE_TRRR_ADDED = 4;

/**
 * Locate a subsite data file in local `site/` or (inside a git worktree) the main repo's `site/`.
 */
function findSiteFile(relPath) {
  const candidates = [path.join(repoRoot, "site", relPath)];
  try {
    const gitMarker = path.join(repoRoot, ".git");
    if (fs.existsSync(gitMarker) && fs.statSync(gitMarker).isFile()) {
      const m = /gitdir:\s*(.+)/i.exec(fs.readFileSync(gitMarker, "utf8"));
      if (m) {
        const gitDir = path.resolve(repoRoot, m[1].trim());
        const commonPath = path.join(gitDir, "commondir");
        const commonDir = fs.existsSync(commonPath)
          ? path.resolve(gitDir, fs.readFileSync(commonPath, "utf8").trim())
          : path.resolve(gitDir, "..", "..");
        candidates.push(path.join(path.resolve(commonDir, ".."), "site", relPath));
      }
    }
  } catch {
    // ignore
  }
  for (const full of candidates) {
    if (fs.existsSync(full)) return full;
  }
  return null;
}

function loadWindowScript(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const sb = { window: {} };
  vm.runInNewContext(fs.readFileSync(filePath, "utf8"), sb, { filename: filePath });
  return sb.window;
}

function readSiteLocaleChunkMessages(filePath) {
  const win = loadWindowScript(filePath);
  const chunks = win?.VIC3_LOCALE_CHUNKS;
  if (!chunks || typeof chunks !== "object") return {};
  const out = {};
  for (const chunkObj of Object.values(chunks)) {
    if (!chunkObj || typeof chunkObj !== "object") continue;
    const msgs = chunkObj.messages && typeof chunkObj.messages === "object" ? chunkObj.messages : chunkObj;
    for (const [k, v] of Object.entries(msgs)) {
      if (typeof v === "string") out[k] = v;
    }
  }
  return out;
}

const LOC_LINE_RE = /^\s*([A-Za-z0-9_.\-']+):\d*\s+"(.*)"\s*(?:#.*)?$/;

function normalizeLangFileName(relPath) {
  return relPath
    .replace(/\\/g, "/")
    .replace(/_l_(?:simp_chinese|english|japanese|korean|russian|german|french|spanish|polish|braz_por|turkish)\.yml$/i, "_l_<lang>.yml");
}

function readYmlLocalizationDir(baseRoot, vic3Dir) {
  const dir = path.join(baseRoot, "localization", vic3Dir);
  const out = new Map(); // key -> { val, file }
  if (!fs.existsSync(dir)) return out;

  // Deterministic sorted walk; files in `replace/` override base files just like Vic3 engine
  const allFiles = [];
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".yml")) {
        const rel = path.relative(dir, full).replace(/\\/g, "/");
        allFiles.push({ full, rel, isReplace: /(?:^|\/)replace\//i.test(rel) });
      }
    }
  };
  walk(dir);
  allFiles.sort((a, b) => {
    if (a.isReplace !== b.isReplace) return a.isReplace ? 1 : -1;
    return a.rel.localeCompare(b.rel);
  });

  for (const f of allFiles) {
    const content = fs.readFileSync(f.full, "utf8");
    const normFile = normalizeLangFileName(f.rel);
    for (const line of content.split(/\r?\n/)) {
      const m = LOC_LINE_RE.exec(line);
      if (m) {
        out.set(m[1], { val: m[2], file: normFile });
      }
    }
  }
  return out;
}

/**
 * Convert Simplified Chinese Paradox raw localization to Traditional Chinese while strictly
 * protecting Paradox tokens (`$...$`, `[...]`, `@icon!`, `#tag`, `#!`, `\n`).
 */
const PDX_TOKEN_RE = /(\$[A-Za-z0-9_.\-'|]+\$|\[[^\]]*\]|@[A-Za-z0-9_]+!|#!|#[A-Za-z0-9_;:]+|\\n)/g;

function convertRawPdxToZhHant(raw, key, tradOverrides) {
  const str = String(raw ?? "");
  if (!str) return "";
  const parts = str.split(PDX_TOKEN_RE);
  return parts
    .map((part, idx) => {
      if (!part) return "";
      if (idx % 2 === 1) {
        // Inside [Concept('concept_x', '可见文字')] keep key untouched and convert only display literal if Chinese
        if (/^\[Concept\(/i.test(part)) {
          return part.replace(
            /^(\[Concept\(\s*['"][^'"]+['"]\s*,\s*['"])([^'"]+)(['"]\s*\)\])$/i,
            (_all, pre, disp, post) =>
              `${pre}${/\$/.test(disp) ? disp : toZhHant(disp, { key, mode: "game", overrides: tradOverrides })}${post}`,
          );
        }
        return part;
      }
      return toZhHant(part, { key, mode: "game", overrides: tradOverrides });
    })
    .join("");
}

/**
 * Scan Paradox script files for custom_tooltip / custom_description / text / desc / flavor references
 * to build reverse-lookup citations: locKey -> Array<[refKind, entityKey, siteFlag]>
 */
function scanScriptReferences(baseRoot, siteFlag, refsMap, scriptReferencedKeys) {
  const addRef = (locKey, refKind, entityKey) => {
    if (!locKey || locKey.length < 3 || /^\d+$/.test(locKey)) return;
    scriptReferencedKeys.add(locKey);
    let list = refsMap.get(locKey);
    if (!list) {
      list = [];
      refsMap.set(locKey, list);
    }
    const sig = `${refKind}:${entityKey}:${siteFlag}`;
    if (!list.some((item) => `${item[0]}:${item[1]}:${item[2]}` === sig)) {
      if (list.length < 24) {
        list.push([refKind, entityKey, siteFlag]);
      }
    }
  };

  const scanFileBlocks = (dir, refKind) => {
    if (!fs.existsSync(dir)) return;
    const walk = (d) => {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".txt")) {
          const text = fs.readFileSync(full, "utf8").replace(/^\uFEFF/, "");
          const lines = text.split(/\r?\n/);
          let depth = 0;
          let currentEntity = "";
          for (const rawLine of lines) {
            const line = rawLine.replace(/#.*$/, "");
            if (depth === 0) {
              const topMatch = /^\s*([A-Za-z0-9_.\-]+)\s*=\s*\{/.exec(line);
              if (topMatch && topMatch[1] !== "namespace") {
                currentEntity = topMatch[1];
              }
            }
            if (currentEntity && depth >= 1) {
              // custom_tooltip = key_name OR text = key_name OR custom_label = key_name
              const ttMatch = /\b(?:custom_tooltip|custom_tooltip_no_bullet|custom_label|text|header)\s*=\s*"?([A-Za-z0-9_.\-]+)"?/.exec(line);
              if (ttMatch && ttMatch[1] !== "yes" && ttMatch[1] !== "no" && !ttMatch[1].includes("=") && !ttMatch[1].includes("{")) {
                addRef(ttMatch[1], refKind, currentEntity);
              }
              // Explicit .tt / _tt keys referenced anywhere inside entity script (e.g. desc = foo_tt)
              for (const m of line.matchAll(/\b([A-Za-z0-9_]+(?:\.tt\d*|_tt\d*))\b/g)) {
                addRef(m[1], refKind, currentEntity);
              }
            }
            for (let i = 0; i < line.length; i += 1) {
              const ch = line[i];
              if (ch === "{") depth += 1;
              else if (ch === "}") {
                depth = Math.max(0, depth - 1);
                if (depth === 0) currentEntity = "";
              }
            }
          }
        }
      }
    };
    walk(dir);
  };

  scanFileBlocks(path.join(baseRoot, "events"), "event");
  scanFileBlocks(path.join(baseRoot, "common", "journal_entries"), "journal");
  scanFileBlocks(path.join(baseRoot, "common", "decisions"), "decision");
  scanFileBlocks(path.join(baseRoot, "common", "laws"), "law");
  scanFileBlocks(path.join(baseRoot, "common", "amendments"), "amendment");
  scanFileBlocks(path.join(baseRoot, "common", "company_types"), "company");
  scanFileBlocks(path.join(baseRoot, "common", "ideologies"), "ideology");
  scanFileBlocks(path.join(baseRoot, "common", "scripted_triggers"), "scripted_trigger");
  scanFileBlocks(path.join(baseRoot, "common", "scripted_effects"), "scripted_effect");
  scanFileBlocks(path.join(baseRoot, "common", "scripted_buttons"), "scripted_button");
}

function classifyKey(key, file, pdxKeySet, scriptReferencedKeys) {
  let mask = 0;
  if (
    key.endsWith(".tt") ||
    key.endsWith("_tt") ||
    key.includes("_tt_") ||
    /\.tt\d+$/i.test(key) ||
    /_tt\d+$/i.test(key) ||
    /tooltip/i.test(file)
  ) {
    mask |= CAT_TOOLTIP;
  }
  if (key.startsWith("concept_") || /concepts/i.test(file)) {
    mask |= CAT_CONCEPT;
  }
  if (/custom_loc/i.test(file) || key.startsWith("custom_")) {
    mask |= CAT_CUSTOM_LOC;
  }
  if (
    /trigger|effect|game_rules|scripted_/i.test(file) ||
    key.startsWith("TRIGGER_") ||
    key.startsWith("EFFECT_")
  ) {
    mask |= CAT_TRIGGER_EFF;
  }
  if (/modifier/i.test(file) || key.startsWith("modifier_")) {
    mask |= CAT_MODIFIER;
  }
  if (pdxKeySet.has(key) || scriptReferencedKeys.has(key)) {
    mask |= CAT_SCRIPT;
  }
  return mask;
}

function main() {
  const t0 = Date.now();
  const outDir = path.join(repoRoot, "site/app/loc-lookup");
  fs.mkdirSync(outDir, { recursive: true });

  // Load existing pdx-loc keys so every script interpreter key is guaranteed included
  const pdxZhPath = path.join(repoRoot, "site/app/pdx-loc/pdx-loc.zh-Hans.json");
  const pdxEnPath = path.join(repoRoot, "site/app/pdx-loc/pdx-loc.en.json");
  const pdxKeySet = new Set();
  for (const p of [pdxZhPath, pdxEnPath]) {
    if (fs.existsSync(p)) {
      const obj = JSON.parse(fs.readFileSync(p, "utf8"));
      for (const k of Object.keys(obj)) pdxKeySet.add(k);
    }
  }

  // Scan vanilla + VC scripts for reverse references
  const refsMap = new Map();
  const scriptReferencedKeys = new Set();
  scanScriptReferences(gameRoot, SOURCE_VANILLA, refsMap, scriptReferencedKeys);
  if (fs.existsSync(vcRoot)) {
    scanScriptReferences(vcRoot, SOURCE_VC_ADDED, refsMap, scriptReferencedKeys);
  }

  // Load vanilla zh-Hans & en, plus VC zh-Hans & en
  const vanZh = readYmlLocalizationDir(gameRoot, "simp_chinese");
  const vanEn = readYmlLocalizationDir(gameRoot, "english");
  const vcZh = readYmlLocalizationDir(vcRoot, "simp_chinese");
  const vcEn = readYmlLocalizationDir(vcRoot, "english");

  // Authorized RA character traits ONLY (strictly scoped to the 209 traits published in site/ra/)
  const raTraitZh = new Map();
  const raTraitEn = new Map();
  const raCharFile = findSiteFile("ra/data-characters.js");
  const vanCharFile = findSiteFile("versions/1.15.3/data-characters.js");
  if (raCharFile && fs.existsSync(raRoot)) {
    const raChars = loadWindowScript(raCharFile)?.VIC3_DATA_CHUNK;
    const vanChars = vanCharFile ? loadWindowScript(vanCharFile)?.VIC3_DATA_CHUNK : null;
    const vanTraitKeys = new Set((vanChars?.characterTraits || []).map((t) => t?.key).filter(Boolean));
    const raOnlyTraits = (raChars?.characterTraits || []).filter((t) => t?.key && !vanTraitKeys.has(t.key));
    const allowedRaLocKeys = new Set();
    for (const tr of raOnlyTraits) {
      allowedRaLocKeys.add(tr.key);
      allowedRaLocKeys.add(`${tr.key}_desc`);
    }
    const rawRaZh = readYmlLocalizationDir(raRoot, "simp_chinese");
    const rawRaEn = readYmlLocalizationDir(raRoot, "english");
    for (const key of allowedRaLocKeys) {
      if (vanZh.has(key) || vanEn.has(key) || vcZh.has(key) || vcEn.has(key)) continue;
      const hitZh = rawRaZh.get(key);
      const hitEn = rawRaEn.get(key);
      if (hitZh) raTraitZh.set(key, hitZh);
      if (hitEn) raTraitEn.set(key, hitEn);
    }
    // Link RA historical characters bearing each authorized RA-only trait as reverse citations (capped at 8)
    for (const ch of raChars?.characters || []) {
      const chKey = ch?.key || ch?.id;
      if (!chKey || !Array.isArray(ch?.traits)) continue;
      for (const tr of ch.traits) {
        const tk = typeof tr === "string" ? tr : tr?.key;
        if (!tk || !allowedRaLocKeys.has(tk)) continue;
        for (const locK of [tk, `${tk}_desc`]) {
          if (!raTraitZh.has(locK) && !raTraitEn.has(locK)) continue;
          let list = refsMap.get(locK);
          if (!list) {
            list = [];
            refsMap.set(locK, list);
          }
          if (list.length < 8 && !list.some((item) => item[1] === chKey && item[2] === SOURCE_RA_TRAIT)) {
            list.push(["character", chKey, SOURCE_RA_TRAIT]);
          }
        }
      }
    }
  }

  // TR-RR Compat subsite unique buildings & state traits (extracted from published tr-rr-compat locale chunks)
  const trrrZh = new Map();
  const trrrEn = new Map();
  const trBldFile = findSiteFile("tr-rr-compat/data-buildings.js");
  const vanBldFile = findSiteFile("versions/1.15.3/data-buildings.js");
  if (trBldFile && vanBldFile) {
    const trBlds = loadWindowScript(trBldFile)?.VIC3_DATA_CHUNK?.buildings || [];
    const vanBldSet = new Set((loadWindowScript(vanBldFile)?.VIC3_DATA_CHUNK?.buildings || []).map((b) => b?.key));
    const trBldZhMsgs = readSiteLocaleChunkMessages(findSiteFile("tr-rr-compat/locale-buildings.zh-Hans.js"));
    const trBldEnMsgs = readSiteLocaleChunkMessages(findSiteFile("tr-rr-compat/locale-buildings.en.js"));
    const trRegFile = findSiteFile("tr-rr-compat/data-regions.js");
    const trRegZhMsgs = readSiteLocaleChunkMessages(findSiteFile("tr-rr-compat/locale-regions.zh-Hans.js"));
    const trRegEnMsgs = readSiteLocaleChunkMessages(findSiteFile("tr-rr-compat/locale-regions.en.js"));

    for (const b of trBlds) {
      if (!b?.key || vanBldSet.has(b.key)) continue;
      const locNameKey = b.loc?.name || "";
      const zhName = (locNameKey && trBldZhMsgs[locNameKey]) || trBldZhMsgs[`building:${b.key}.name`] || trBldZhMsgs[b.key];
      const enName = (locNameKey && trBldEnMsgs[locNameKey]) || trBldEnMsgs[`building:${b.key}.name`] || trBldEnMsgs[b.key];
      if (!vanZh.has(b.key) && !vanEn.has(b.key) && !vcZh.has(b.key) && !vcEn.has(b.key)) {
        if (zhName) trrrZh.set(b.key, { val: zhName, file: "tr_rr_compat_buildings_l_<lang>.yml" });
        if (enName) trrrEn.set(b.key, { val: enName, file: "tr_rr_compat_buildings_l_<lang>.yml" });
        if (zhName || enName) {
          refsMap.set(b.key, [["building", b.key, SOURCE_TRRR_ADDED]]);
        }
      }
    }
    // Check TR-RR unique state traits (e.g. state_trait_hydroelectric_water_deposits)
    const trTraits = trRegFile ? loadWindowScript(trRegFile)?.VIC3_DATA_CHUNK?.stateTraits || [] : [];
    for (const tr of trTraits) {
      const tk = tr?.key;
      if (!tk || vanZh.has(tk) || vanEn.has(tk) || vcZh.has(tk) || vcEn.has(tk)) continue;
      const locNameKey = tr.loc?.name || "";
      const zhVal = (locNameKey && trRegZhMsgs[locNameKey]) || trRegZhMsgs[tk];
      const enVal = (locNameKey && trRegEnMsgs[locNameKey]) || trRegEnMsgs[tk];
      if (zhVal) trrrZh.set(tk, { val: zhVal, file: "tr_rr_compat_traits_l_<lang>.yml" });
      if (enVal) trrrEn.set(tk, { val: enVal, file: "tr_rr_compat_traits_l_<lang>.yml" });
    }
  }

  const allCandidateKeys = new Set([
    ...vanZh.keys(),
    ...vanEn.keys(),
    ...vcZh.keys(),
    ...vcEn.keys(),
  ]);

  const selectedKeys = [];
  const entryMetaMap = new Map(); // key -> { catMask, sourceFlag, file, vcFile }

  for (const key of allCandidateKeys) {
    const vZh = vanZh.get(key);
    const vEn = vanEn.get(key);
    const mZh = vcZh.get(key);
    const mEn = vcEn.get(key);
    const hasVanilla = Boolean(vZh || vEn);
    const hasVc = Boolean(mZh || mEn);

    const isVcOverride =
      hasVanilla &&
      hasVc &&
      ((mZh && vZh && mZh.val !== vZh.val) || (mEn && vEn && mEn.val !== vEn.val));
    const isVcAdded = !hasVanilla && hasVc;

    const primaryFile = (vEn || vZh || mEn || mZh)?.file || "";
    const vcFile = (mEn || mZh)?.file || "";
    const catMask = classifyKey(key, primaryFile || vcFile, pdxKeySet, scriptReferencedKeys);

    // Keep all special/script/tooltip/concept/custom_loc/trigger/effect/modifier keys AND all VC overrides
    if (catMask === 0 && !isVcOverride) continue;

    const sourceFlag = isVcOverride
      ? SOURCE_VC_OVERRIDE
      : isVcAdded
        ? SOURCE_VC_ADDED
        : SOURCE_VANILLA;

    selectedKeys.push(key);
    entryMetaMap.set(key, {
      catMask: catMask || CAT_SCRIPT,
      sourceFlag,
      file: primaryFile,
      vcFile: isVcOverride ? vcFile : "",
    });
  }

  // 2-hop macro closure: pull in any `$macro$`, `*_no_icon`, `[GetX('key')]`, or `[SelectLocalization]`
  // keys referenced inside already-selected strings so runtime cleaning expands nearly 100% cleanly.
  const selectedSet = new Set(selectedKeys);
  let frontier = [...selectedKeys];
  for (let hop = 0; hop < 2 && frontier.length > 0; hop += 1) {
    const nextFrontier = [];
    const tryAddDep = (depKey) => {
      if (!depKey || selectedSet.has(depKey)) return;
      const vZh = vanZh.get(depKey);
      const vEn = vanEn.get(depKey);
      const mZh = vcZh.get(depKey);
      const mEn = vcEn.get(depKey);
      if (!vZh && !vEn && !mZh && !mEn) return;
      const hasVanilla = Boolean(vZh || vEn);
      const hasVc = Boolean(mZh || mEn);
      const isVcOverride =
        hasVanilla &&
        hasVc &&
        ((mZh && vZh && mZh.val !== vZh.val) || (mEn && vEn && mEn.val !== vEn.val));
      const isVcAdded = !hasVanilla && hasVc;
      const sourceFlag = isVcOverride
        ? SOURCE_VC_OVERRIDE
        : isVcAdded
          ? SOURCE_VC_ADDED
          : SOURCE_VANILLA;
      selectedSet.add(depKey);
      selectedKeys.push(depKey);
      entryMetaMap.set(depKey, {
        catMask: CAT_SCRIPT,
        sourceFlag,
        file: (vEn || vZh || mEn || mZh)?.file || "",
        vcFile: isVcOverride ? (mEn || mZh)?.file || "" : "",
      });
      nextFrontier.push(depKey);
    };

    for (const k of frontier) {
      const texts = [vanZh.get(k)?.val, vanEn.get(k)?.val, vcZh.get(k)?.val, vcEn.get(k)?.val];
      for (const raw of texts) {
        if (!raw) continue;
        for (const m of raw.matchAll(/\$([A-Za-z0-9_.\-']+)(?:\|[^$]*)?\$/g)) {
          tryAddDep(m[1]);
        }
        for (const m of raw.matchAll(/\[Get[A-Za-z]+\(\s*['"]([A-Za-z0-9_.\-]+)['"]/g)) {
          tryAddDep(m[1]);
          tryAddDep(`${m[1]}_no_icon`);
          tryAddDep(`modifier_${m[1]}`);
          tryAddDep(`geographic_region_${m[1]}`);
        }
        for (const m of raw.matchAll(/\[SelectLocalization\([^,\]]+,\s*['"]([A-Za-z0-9_.\-]+)['"],\s*['"]([A-Za-z0-9_.\-]+)['"]/g)) {
          tryAddDep(m[1]);
          tryAddDep(m[2]);
        }
      }
    }
    frontier = nextFrontier;
  }

  // Append authorized RA character trait keys & TR-RR Compat keys (guaranteed non-overlapping with Vanilla/VC)
  for (const key of new Set([...raTraitZh.keys(), ...raTraitEn.keys()])) {
    if (selectedSet.has(key)) continue;
    selectedSet.add(key);
    selectedKeys.push(key);
    const file = (raTraitEn.get(key) || raTraitZh.get(key))?.file || "ra_character_traits_l_<lang>.yml";
    entryMetaMap.set(key, {
      catMask: CAT_MODIFIER | CAT_SCRIPT,
      sourceFlag: SOURCE_RA_TRAIT,
      file,
      vcFile: "",
    });
  }
  for (const key of new Set([...trrrZh.keys(), ...trrrEn.keys()])) {
    if (selectedSet.has(key)) continue;
    selectedSet.add(key);
    selectedKeys.push(key);
    const file = (trrrEn.get(key) || trrrZh.get(key))?.file || "tr_rr_compat_l_<lang>.yml";
    entryMetaMap.set(key, {
      catMask: CAT_MODIFIER | CAT_SCRIPT,
      sourceFlag: SOURCE_TRRR_ADDED,
      file,
      vcFile: "",
    });
  }

  selectedKeys.sort();

  // Build compact file table
  const fileIndexMap = new Map();
  const files = [];
  const getFileIdx = (f) => {
    if (!f) return -1;
    let idx = fileIndexMap.get(f);
    if (idx === undefined) {
      idx = files.length;
      files.push(f);
      fileIndexMap.set(f, idx);
    }
    return idx;
  };

  const entries = [];
  const filteredRefs = {};
  let overrideCount = 0;
  let vcAddedCount = 0;
  let raTraitCount = 0;
  let trrrAddedCount = 0;
  let refKeyCount = 0;

  for (const key of selectedKeys) {
    const meta = entryMetaMap.get(key);
    const fIdx = getFileIdx(meta.file);
    const vcFIdx = meta.vcFile ? getFileIdx(meta.vcFile) : -1;
    entries.push(vcFIdx >= 0 ? [key, meta.catMask, meta.sourceFlag, fIdx, vcFIdx] : [key, meta.catMask, meta.sourceFlag, fIdx]);
    if (meta.sourceFlag === SOURCE_VC_OVERRIDE) overrideCount += 1;
    else if (meta.sourceFlag === SOURCE_VC_ADDED) vcAddedCount += 1;
    else if (meta.sourceFlag === SOURCE_RA_TRAIT) raTraitCount += 1;
    else if (meta.sourceFlag === SOURCE_TRRR_ADDED) trrrAddedCount += 1;
    const refList = refsMap.get(key);
    if (refList && refList.length > 0) {
      filteredRefs[key] = refList;
      refKeyCount += 1;
    }
  }

  const metaPayload = {
    version: "1.15.3",
    generatedAt: new Date().toISOString(),
    totalKeys: selectedKeys.length,
    vanillaKeys: selectedKeys.length - vcAddedCount - raTraitCount - trrrAddedCount,
    vcAddedKeys: vcAddedCount,
    vcOverrideKeys: overrideCount,
    raTraitKeys: raTraitCount,
    trrrAddedKeys: trrrAddedCount,
    files,
    entries,
    refs: filteredRefs,
  };
  const metaPath = path.join(outDir, "loc-lookup.meta.json");
  const metaJson = JSON.stringify(metaPayload);
  fs.writeFileSync(metaPath, metaJson, "utf8");

  // Write per-locale raw dictionaries for all 12 locales
  const tradOverrides = loadModTradOverrides([vcRoot]);
  const perLocaleStats = {};

  const writeDict = (fileName, obj) => {
    const fullPath = path.join(outDir, fileName);
    const text = JSON.stringify(obj);
    fs.writeFileSync(fullPath, text, "utf8");
    return {
      keys: Object.keys(obj).length,
      sizeKB: Number((Buffer.byteLength(text, "utf8") / 1024).toFixed(1)),
    };
  };

  // zh-Hans + zh-Hant + en + VC overrides
  const zhDict = {};
  const zhHantDict = {};
  const enDict = {};
  const vcOverrideZh = {};
  const vcOverrideZhHant = {};
  const vcOverrideEn = {};

  for (const key of selectedKeys) {
    const meta = entryMetaMap.get(key);
    const vZh = vanZh.get(key)?.val;
    const vEn = vanEn.get(key)?.val;
    const mZh = vcZh.get(key)?.val;
    const mEn = vcEn.get(key)?.val;
    const rZh = raTraitZh.get(key)?.val;
    const rEn = raTraitEn.get(key)?.val;
    const tZh = trrrZh.get(key)?.val;
    const tEn = trrrEn.get(key)?.val;

    const baseZh = vZh ?? mZh ?? rZh ?? tZh;
    const baseEn = vEn ?? mEn ?? rEn ?? tEn;

    if (baseZh !== undefined) {
      zhDict[key] = baseZh;
      zhHantDict[key] = convertRawPdxToZhHant(baseZh, key, tradOverrides);
    }
    if (baseEn !== undefined) {
      enDict[key] = baseEn;
    }

    if (meta.sourceFlag === SOURCE_VC_OVERRIDE) {
      if (mZh !== undefined && mZh !== vZh) {
        vcOverrideZh[key] = mZh;
        vcOverrideZhHant[key] = convertRawPdxToZhHant(mZh, key, tradOverrides);
      }
      if (mEn !== undefined && mEn !== vEn) {
        vcOverrideEn[key] = mEn;
      }
    }
  }

  perLocaleStats["zh-Hans"] = writeDict("loc-lookup.zh-Hans.json", zhDict);
  perLocaleStats["zh-Hant"] = writeDict("loc-lookup.zh-Hant.json", zhHantDict);
  perLocaleStats.en = writeDict("loc-lookup.en.json", enDict);

  const overrideStats = {
    "zh-Hans": writeDict("loc-lookup.vc-overrides.zh-Hans.json", vcOverrideZh),
    "zh-Hant": writeDict("loc-lookup.vc-overrides.zh-Hant.json", vcOverrideZhHant),
    en: writeDict("loc-lookup.vc-overrides.en.json", vcOverrideEn),
  };

  // Remaining 9 official Victoria 3 languages
  for (const cfg of LOCALE_LIST) {
    if (cfg.code === "zh-Hans" || cfg.code === "zh-Hant" || cfg.code === "en") continue;
    const locMap = readYmlLocalizationDir(gameRoot, cfg.vic3Dir);
    const dict = {};
    for (const key of selectedKeys) {
      const hit = locMap.get(key);
      if (hit !== undefined) {
        dict[key] = hit.val;
      }
    }
    perLocaleStats[cfg.code] = writeDict(`loc-lookup.${cfg.code}.json`, dict);
  }

  console.log(
    JSON.stringify(
      {
        build_loc_lookup_index: "ok",
        elapsedSec: Number(((Date.now() - t0) / 1000).toFixed(2)),
        totalKeys: selectedKeys.length,
        vcAddedKeys: vcAddedCount,
        vcOverrideKeys: overrideCount,
        raTraitKeys: raTraitCount,
        trrrAddedKeys: trrrAddedCount,
        refKeyCount,
        metaSizeKB: Number((Buffer.byteLength(metaJson, "utf8") / 1024).toFixed(1)),
        ethnoCheck: {
          meta: entries.find((e) => e[0] === "ethno_nationalist_leaders.tt"),
          refs: filteredRefs["ethno_nationalist_leaders.tt"] || [],
          zh: zhDict["ethno_nationalist_leaders.tt"] || null,
          en: enDict["ethno_nationalist_leaders.tt"] || null,
        },
        overrides: overrideStats,
        perLocale: perLocaleStats,
      },
      null,
      2,
    ),
  );
}

main();
