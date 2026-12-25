// Build data-pops.js, locale-pops.{zh-Hans,en}.js, and register the `pops` chunk in data-index.js.
// Usage:
//   node scripts/build_pop_qualifications_data.mjs --game-path "D:\SteamLibrary\steamapps\common\Victoria 3" --out site\versions\1.15.3
//   node scripts/build_pop_qualifications_data.mjs --game-path "D:\SteamLibrary\steamapps\common\Victoria 3" --mod-path "D:\SteamLibrary\steamapps\workshop\content\529340\3219394272" --baseline site\versions\1.15.3\data-pops.js --out site\vc --mirror "Victorian Century Database"
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

function sha256Text(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

function readWindowGlobal(filePath, key) {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(filePath, "utf8"), ctx, { filename: filePath });
  return ctx.window[key];
}

// Reuse Paradox AST parser from the interpreter bundle
const parserCtx = vm.createContext({ window: {}, console });
parserCtx.globalThis = parserCtx;
vm.runInNewContext(
  `${fs.readFileSync(path.join(root, "site/app/paradox-script-interpreter.js"), "utf8")}\nthis.__parse = parseParadoxScript;`,
  parserCtx,
);
const parsePdx = parserCtx.__parse;

function walkTxtFiles(dir, onFile) {
  if (!dir || !fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTxtFiles(full, onFile);
    else if (entry.isFile() && entry.name.endsWith(".txt")) onFile(full);
  }
}

function loadLocalizationMap(roots, langFolder) {
  const map = new Map();
  for (const base of roots) {
    if (!base) continue;
    const dir = path.join(base, "localization", langFolder);
    if (!fs.existsSync(dir)) continue;
    const walkYml = (d) => {
      const entries = fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        const full = path.join(d, entry.name);
        if (entry.isDirectory()) walkYml(full);
        else if (entry.isFile() && entry.name.endsWith(".yml")) {
          const text = fs.readFileSync(full, "utf8").replace(/^\uFEFF/, "");
          for (const line of text.split(/\r?\n/)) {
            const m = line.match(/^\s*([A-Za-z0-9_.\-']+):\d*\s+"((?:\\.|[^"])*)"\s*(?:#.*)?$/);
            if (!m) continue;
            map.set(m[1], m[2].replace(/\\"/g, '"').replace(/\\n/g, " "));
          }
        }
      }
    };
    walkYml(dir);
  }
  return map;
}

function resolveLocText(rawKeyOrText, locMap, depth = 0, isKey = true) {
  if (depth > 6) return "";
  let text = isKey ? (locMap.get(rawKeyOrText) ?? "") : String(rawKeyOrText ?? "");
  if (!text) return "";

  text = text.replace(/\$([A-Za-z0-9_.\-']+)(?:\|[^$]*)?\$/g, (_, k) => {
    return locMap.has(k) ? resolveLocText(k, locMap, depth + 1, true) : "";
  });
  text = text.replace(/\[Concept\(\s*['"][^'"]*['"]\s*,\s*['"]([^'"]*)['"]\s*\)\]/gi, (_, inner) => (
    resolveLocText(inner, locMap, depth + 1, false)
  ));
  text = text.replace(/\[Concept\(\s*['"]([A-Za-z0-9_]+)['"]\s*\)\]/gi, (_, k) => (
    locMap.has(k) ? resolveLocText(k, locMap, depth + 1, true) : ""
  ));
  text = text.replace(/\[(concept_[A-Za-z0-9_]+)\]/g, (_, k) => (
    locMap.has(k) ? resolveLocText(k, locMap, depth + 1, true) : ""
  ));
  text = text.replace(/\[Get(?:PopType|LawType|BuildingType|Goods|Ideology|Religion|Culture|Technology|DecreeType|InstitutionType)\(\s*['"]([A-Za-z0-9_.\-]+)['"]\s*\)\.GetName[^\]]*\]/gi, (_, k) => (
    locMap.has(k) ? resolveLocText(k, locMap, depth + 1, true) : k
  ));
  text = text.replace(/\[GetInterestGroupVariant\(\s*['"]([A-Za-z0-9_.\-]+)['"][^)]*\)\.GetNameWithCountryVariant[^\]]*\]/gi, (_, k) => (
    locMap.has(k) ? resolveLocText(k, locMap, depth + 1, true) : k
  ));
  // Strip Jomini markup `#header ... #!`, `#v ... #!`, `#tooltippable;tooltip:... #!`, `@icon!`
  while (text.includes("#!")) text = text.replace(/#!/g, "");
  text = text.replace(/#(?:[^\s#\[]|\[[^\]]*\])+\s?/g, "");
  text = text.replace(/@[A-Za-z0-9_]+!/g, "");
  text = text.replace(/\[[^\]]*\]/g, "");
  text = text.replace(/\s+/g, " ").trim();
  return text;
}

function stripTopDirective(rawKey) {
  const m = String(rawKey || "").match(/^(REPLACE_OR_CREATE|REPLACE|INJECT|TRY_INJECT):(.+)$/i);
  if (m) return { directive: m[1].toUpperCase(), key: m[2].trim() };
  return { directive: "CREATE", key: String(rawKey || "").trim() };
}

function extractBalancedBlockFromText(source, keyName) {
  const re = new RegExp(`(?:^|\\s)${keyName}\\s*=\\s*\\{`);
  const m = re.exec(source);
  if (!m) return "";
  const openIdx = source.indexOf("{", m.index);
  if (openIdx < 0) return "";
  let depth = 0;
  let inQuotes = false;
  for (let i = openIdx; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '"' && source[i - 1] !== "\\") {
      inQuotes = !inQuotes;
      continue;
    }
    if (inQuotes) continue;
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        const lineStart = source.lastIndexOf("\n", m.index) + 1;
        return source.slice(lineStart, i + 1).trim();
      }
    }
  }
  return "";
}

function extractTopLevelBlocksWithSource(source) {
  const clean = source.replace(/^\uFEFF/, "");
  const out = [];
  let i = 0;
  const len = clean.length;
  const skipWsAndComments = () => {
    while (i < len) {
      if (/\s/.test(clean[i])) { i += 1; continue; }
      if (clean[i] === "#") { while (i < len && clean[i] !== "\n") i += 1; continue; }
      break;
    }
  };
  while (i < len) {
    skipWsAndComments();
    if (i >= len) break;
    const eqIdx = clean.indexOf("=", i);
    if (eqIdx < 0) break;
    const header = clean.slice(i, eqIdx).trim();
    if (!header || header.includes("\n") || header.includes("{") || header.includes("}")) {
      const nl = clean.indexOf("\n", i);
      i = nl < 0 ? len : nl + 1;
      continue;
    }
    i = eqIdx + 1;
    skipWsAndComments();
    if (clean[i] !== "{") {
      while (i < len && clean[i] !== "\n") {
        if (clean[i] === '"') {
          i += 1;
          while (i < len && !(clean[i] === '"' && clean[i - 1] !== "\\")) i += 1;
        }
        i += 1;
      }
      continue;
    }
    const blockStart = i;
    let depth = 0;
    let inQuotes = false;
    while (i < len) {
      const ch = clean[i];
      if (ch === '"' && clean[i - 1] !== "\\") {
        inQuotes = !inQuotes;
      } else if (!inQuotes) {
        if (ch === "#") {
          while (i < len && clean[i] !== "\n") i += 1;
          continue;
        }
        if (ch === "{") depth += 1;
        else if (ch === "}") {
          depth -= 1;
          if (depth === 0) {
            i += 1;
            break;
          }
        }
      }
      i += 1;
    }
    const rawBlock = clean.slice(blockStart + 1, i - 1);
    const { directive, key } = stripTopDirective(header);
    out.push({ key, directive, rawFull: `${key} = {${rawBlock}}`, rawBody: rawBlock });
  }
  return out;
}

function loadMergedDefinitions(roots, relSubdir) {
  const byKey = new Map();
  for (const base of roots) {
    if (!base) continue;
    const dir = path.join(base, "common", relSubdir);
    walkTxtFiles(dir, (full) => {
      const text = fs.readFileSync(full, "utf8");
      for (const blk of extractTopLevelBlocksWithSource(text)) {
        if (!blk.key) continue;
        const ast = parsePdx(blk.rawFull);
        const node = ast[0];
        if (!node || node.kind !== "block") continue;
        if ((blk.directive === "INJECT" || blk.directive === "TRY_INJECT") && byKey.has(blk.key)) {
          const prev = byKey.get(blk.key);
          prev.children = [...(prev.children || []), ...(node.children || [])];
          prev.rawFull = `${prev.rawFull}\n# INJECT\n${blk.rawFull}`;
        } else {
          byKey.set(blk.key, {
            key: blk.key,
            children: node.children || [],
            rawFull: blk.rawFull,
            rawBody: blk.rawBody,
            sourceFile: path.relative(base, full).replace(/\\/g, "/"),
          });
        }
      }
    });
  }
  return byKey;
}

function findPairVal(children, key) {
  const n = (children || []).find((c) => c.kind === "pair" && c.key === key);
  return n ? String(n.value).replace(/^"|"$/g, "") : "";
}

function findBlock(children, key) {
  return (children || []).find((c) => c.kind === "block" && c.key === key) || null;
}

function parseDefines(roots) {
  const result = {
    QUALIFICATIONS_UPDATE_FACTOR: 0.0003,
    QUALIFICATIONS_NUM_MONTHS_AT_START: 60,
    JOB_SATISFACTION_PER_PERCENT_HIGHER_SOL_QUALIFICATION: -1,
  };
  for (const base of roots) {
    if (!base) continue;
    walkTxtFiles(path.join(base, "common", "defines"), (full) => {
      const text = fs.readFileSync(full, "utf8");
      for (const key of Object.keys(result)) {
        const m = text.match(new RegExp(`^\\s*${key}\\s*=\\s*(-?\\d+(?:\\.\\d+)?)`, "m"));
        if (m) result[key] = Number(m[1]);
      }
    });
  }
  return result;
}

function parseFavoredTypes(qualChildren) {
  const list = [];
  const walk = (nodes) => {
    for (const n of nodes || []) {
      if (n.kind !== "block" || !n.children) continue;
      if (n.key === "if" || n.key === "else_if") {
        const lim = findBlock(n.children, "limit");
        const multBlk = findBlock(n.children, "multiply");
        const multVal = multBlk ? Number(findPairVal(multBlk.children, "value")) : Number(findPairVal(n.children, "multiply"));
        const desc = multBlk ? findPairVal(multBlk.children, "desc") : "";
        if (lim && Number.isFinite(multVal) && desc === "QUALIFICATIONS_FAVORED_TYPE") {
          const collectPopTypes = (limNodes) => {
            const keys = [];
            for (const c of limNodes || []) {
              if (c.kind === "pair" && c.key === "is_pop_type") keys.push(String(c.value).replace(/^"|"$/g, ""));
              else if (c.kind === "block" && c.key === "OR" && c.children) keys.push(...collectPopTypes(c.children));
            }
            return keys;
          };
          for (const popKey of collectPopTypes(lim.children)) {
            if (!list.some((item) => item.key === popKey)) {
              list.push({ key: popKey, multiplier: multVal });
            }
          }
        }
      }
      walk(n.children);
    }
  };
  walk(qualChildren);
  return list;
}

function collectQualificationModifiersFromChildren(children, contextPath = [], out = []) {
  for (const node of children || []) {
    if (node.kind === "pair") {
      const k = String(node.key || "");
      const v = String(node.value ?? "").replace(/^"|"$/g, "");
      if (k === "custom_tooltip" && /QUALIFICATIONS_/i.test(v)) {
        out.push({
          key: v,
          value: v,
          is_tooltip: true,
          context: contextPath.join(" > "),
        });
      } else if (/qualification/i.test(k)) {
        const num = Number(v);
        out.push({
          key: k,
          value: Number.isFinite(num) ? num : v,
          is_bool: v === "yes" || v === "no",
          is_tooltip: false,
          context: contextPath.join(" > "),
        });
      }
    } else if (node.kind === "block" && node.children) {
      collectQualificationModifiersFromChildren(node.children, [...contextPath, node.key], out);
    }
  }
  return out;
}

function normalizeModifiersList(rawMods) {
  const seen = new Set();
  const res = [];
  for (const mod of rawMods) {
    const sig = `${mod.key}=${mod.value}:${mod.context}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    res.push(mod);
  }
  return res;
}

function modifierListSignature(mods) {
  return (mods || [])
    .map((m) => `${m.key}=${m.value}`)
    .sort()
    .join("|");
}

function resolveStaticModifierIconPath(rawIcon, rawMods = []) {
  const base = rawIcon
    ? path.basename(String(rawIcon).replace(/\\/g, "/")).replace(/\.(dds|png|webp)$/i, "")
    : "";
  const candidates = [];
  if (base) {
    candidates.push(`assets/modifier-icons/${base}.png`);
    candidates.push(`assets/technologies/${base}.webp`);
    candidates.push(`assets/laws/${base}.png`);
    candidates.push(`assets/event-icons/${base}.webp`);
  }
  const hasNeg = (rawMods || []).some((m) => Number(m?.value) < 0);
  candidates.push(
    hasNeg
      ? "assets/modifier-icons/modifier_lightbulb_negative.png"
      : "assets/modifier-icons/modifier_flag_positive.png",
  );
  for (const rel of candidates) {
    if (fs.existsSync(path.join(root, "site", rel))) return rel;
  }
  return "";
}

function buildStaticModifierSourceIndex(outDir, zhRawLoc, enRawLoc, roots) {
  const sourcesByModKey = new Map();
  if (!outDir || !fs.existsSync(outDir)) return sourcesByModKey;

  const contentMsgsZh = {};
  const contentMsgsEn = {};
  const absorbLocaleFile = (filePath, targetZh, targetEn) => {
    if (!fs.existsSync(filePath)) return;
    const chunks = readWindowGlobal(filePath, "VIC3_LOCALE_CHUNKS") || {};
    for (const entry of Object.values(chunks)) {
      if (!entry?.messages) continue;
      if (entry.locale === "zh-Hans") Object.assign(targetZh, entry.messages);
      else if (entry.locale === "en") Object.assign(targetEn, entry.messages);
    }
  };
  absorbLocaleFile(path.join(outDir, "locale-content.zh-Hans.js"), contentMsgsZh, contentMsgsEn);
  absorbLocaleFile(path.join(outDir, "locale-content.en.js"), contentMsgsZh, contentMsgsEn);
  absorbLocaleFile(path.join(outDir, "locale-events.zh-Hans.js"), contentMsgsZh, contentMsgsEn);
  absorbLocaleFile(path.join(outDir, "locale-events.en.js"), contentMsgsZh, contentMsgsEn);

  const records = [];
  const contentPath = path.join(outDir, "data-content.js");
  if (fs.existsSync(contentPath)) {
    const content = readWindowGlobal(contentPath, "VIC3_DATA_CHUNK") || {};
    for (const j of content.journalEntries || []) {
      const k = j.key || j.id;
      if (!k) continue;
      records.push({
        kind: "journal",
        key: k,
        route: `#/journal/${encodeURIComponent(k)}`,
        zhName: (j.loc?.name && contentMsgsZh[j.loc.name]) || resolveLocText(k, zhRawLoc) || k,
        enName: (j.loc?.name && contentMsgsEn[j.loc.name]) || resolveLocText(k, enRawLoc) || k,
        haystack: JSON.stringify(j),
      });
    }
    for (const d of content.decisions || []) {
      const k = d.key || d.id;
      if (!k) continue;
      records.push({
        kind: "decision",
        key: k,
        route: `#/decision/${encodeURIComponent(k)}`,
        zhName: (d.loc?.name && contentMsgsZh[d.loc.name]) || resolveLocText(k, zhRawLoc) || k,
        enName: (d.loc?.name && contentMsgsEn[d.loc.name]) || resolveLocText(k, enRawLoc) || k,
        haystack: JSON.stringify(d),
      });
    }
    for (const ev of content.contentEvents || []) {
      const k = ev.key || ev.id;
      if (!k) continue;
      records.push({
        kind: "event",
        key: k,
        route: `#/event/${encodeURIComponent(k)}`,
        zhName: (ev.loc?.title && contentMsgsZh[ev.loc.title]) || (ev.loc?.name && contentMsgsZh[ev.loc.name]) || resolveLocText(`${k}.t`, zhRawLoc) || resolveLocText(k, zhRawLoc) || k,
        enName: (ev.loc?.title && contentMsgsEn[ev.loc.title]) || (ev.loc?.name && contentMsgsEn[ev.loc.name]) || resolveLocText(`${k}.t`, enRawLoc) || resolveLocText(k, enRawLoc) || k,
        haystack: JSON.stringify(ev),
      });
    }
  }
  const eventsPath = path.join(outDir, "data-events.js");
  if (fs.existsSync(eventsPath)) {
    const evChunk = readWindowGlobal(eventsPath, "VIC3_DATA_CHUNK") || {};
    for (const ev of evChunk.events || []) {
      const k = ev.key || ev.id;
      if (!k) continue;
      records.push({
        kind: "event",
        key: k,
        route: `#/event/${encodeURIComponent(k)}`,
        zhName: (ev.loc?.title && contentMsgsZh[ev.loc.title]) || (ev.loc?.name && contentMsgsZh[ev.loc.name]) || resolveLocText(`${k}.t`, zhRawLoc) || resolveLocText(k, zhRawLoc) || k,
        enName: (ev.loc?.title && contentMsgsEn[ev.loc.title]) || (ev.loc?.name && contentMsgsEn[ev.loc.name]) || resolveLocText(`${k}.t`, enRawLoc) || resolveLocText(k, enRawLoc) || k,
        haystack: JSON.stringify(ev),
      });
    }
  }

  // Also scan raw common/scripted_effects and common/laws/00_citizenship.txt etc. if needed; for event/journal/decision use token matching
  sourcesByModKey.__records = records;
  // Also collect raw script matches in game/mod decisions, events, journal_entries to catch modifiers referenced indirectly
  const rawIndex = [];
  for (const base of roots) {
    if (!base) continue;
    for (const [kind, subdir, routePrefix] of [
      ["event", "events", "#/event/"],
      ["journal", "common/journal_entries", "#/journal/"],
      ["decision", "common/decisions", "#/decision/"],
    ]) {
      walkTxtFiles(path.join(base, subdir), (full) => {
        const text = fs.readFileSync(full, "utf8");
        if (!/add_modifier|has_modifier/.test(text)) return;
        for (const blk of extractTopLevelBlocksWithSource(text)) {
          if (!blk.key || !/modifier\s*=/.test(blk.rawBody)) continue;
          const cleanKey = blk.key;
          rawIndex.push({
            kind,
            key: cleanKey,
            route: `${routePrefix}${encodeURIComponent(cleanKey)}`,
            raw: blk.rawBody,
            zhName: resolveLocText(`${cleanKey}.t`, zhRawLoc) || resolveLocText(cleanKey, zhRawLoc) || cleanKey,
            enName: resolveLocText(`${cleanKey}.t`, enRawLoc) || resolveLocText(cleanKey, enRawLoc) || cleanKey,
          });
        }
      });
    }
  }
  sourcesByModKey.__rawIndex = rawIndex;
  return sourcesByModKey;
}

function findStaticModifierSources(modKey, sourceIndex) {
  const tokenRe = new RegExp(`(?:^|[^A-Za-z0-9_])${modKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|[^A-Za-z0-9_])`);
  const results = [];
  const seenRoutes = new Set();
  for (const rec of sourceIndex?.__records || []) {
    if (!tokenRe.test(rec.haystack)) continue;
    if (seenRoutes.has(rec.route)) continue;
    seenRoutes.add(rec.route);
    results.push({
      kind: rec.kind,
      key: rec.key,
      route: rec.route,
      zhName: rec.zhName,
      enName: rec.enName,
    });
    if (results.length >= 6) return results;
  }
  for (const rec of sourceIndex?.__rawIndex || []) {
    if (!tokenRe.test(rec.raw)) continue;
    if (seenRoutes.has(rec.route)) continue;
    seenRoutes.add(rec.route);
    results.push({
      kind: rec.kind,
      key: rec.key,
      route: rec.route,
      zhName: rec.zhName,
      enName: rec.enName,
    });
    if (results.length >= 6) return results;
  }
  return results;
}

function extractPopRuleSummary(popKey, canAlwaysHire, qualRaw) {
  if (canAlwaysHire || !qualRaw) {
    return {
      zh: { threshold: "随时可雇佣（无需资质）", formula: "—", penalties: "—", decay: "—" },
      en: { threshold: "Can always hire (no qualifications needed)", formula: "—", penalties: "—", decay: "—" },
    };
  }
  const has = (re) => re.test(qualRaw);
  const serfCond = has(/is_peasant_under_serfdom\s*=\s*no/);
  const hasLitGate20 = has(/literacy_rate\s*>\s*0\.2/);
  const hasLitGate10 = has(/literacy_rate[\s\S]{0,60}?subtract\s*=\s*0\.1/);
  const hasWealthGe15 = has(/wealth\s*>=\s*15/);
  const hasWealthGt10 = has(/wealth\s*>\s*10/);
  const hasWealthMinus5 = has(/wealth[\s\S]{0,80}?subtract\s*=\s*5/);

  let thZh = "无硬性前置门槛";
  let thEn = "No hard threshold";
  if (has(/state_cultural_acceptance[\s\S]{0,120}?value\s*>\s*acceptance_status_4/) && has(/is_pop_type\s*=\s*soldiers/)) {
    thZh = "文化接纳 > 60 或军人，且非农奴制自给农";
    thEn = "Cultural acc > 60 or Servicemen, non-serf peasant";
  } else if (hasWealthGe15) {
    thZh = serfCond ? "财富 ≥ 15，非农奴制自给农" : "财富 ≥ 15";
    thEn = serfCond ? "Wealth ≥ 15, non-serf peasant" : "Wealth ≥ 15";
  } else if (hasWealthGt10) {
    thZh = serfCond ? "财富 > 10，非农奴制自给农" : "财富 > 10";
    thEn = serfCond ? "Wealth > 10, non-serf peasant" : "Wealth > 10";
  } else if (hasLitGate20) {
    if (has(/state_religious_acceptance/) || has(/is_peasant_under_serfdom\s*=\s*yes[\s\S]{0,180}?multiply\s*=\s*\{\s*value\s*=\s*0\.1/)) {
      thZh = "识字率 > 20%（农奴制自给农受 ×0.1 惩罚）";
      thEn = "Literacy > 20% (serfs allowed at ×0.1)";
    } else {
      thZh = serfCond ? "识字率 > 20%，非农奴制自给农" : "识字率 > 20%";
      thEn = serfCond ? "Literacy > 20%, non-serf peasant" : "Literacy > 20%";
    }
  } else if (hasLitGate10) {
    thZh = "识字率 > 10% 时开始正增长";
    thEn = "Literacy > 10% for positive growth";
  } else if (hasWealthMinus5) {
    thZh = "财富 > 5（农奴制自给农为 0）";
    thEn = "Wealth > 5 (0 for serf peasants)";
  }

  let fmZh = "—";
  let fmEn = "—";
  if (hasWealthGe15 && has(/0\.5[\s\S]{0,100}literacy_rate/)) {
    fmZh = "((财富−14)/20 + max(0, (财富−20)/5)) × (0.5 + 识字率/2)";
    fmEn = "((W − 14)/20 + max(0, (W − 20)/5)) × (0.5 + Lit/2)";
  } else if (hasWealthGt10 && has(/divide\s*=\s*5/) && has(/literacy_rate[\s\S]{0,60}?multiply\s*=\s*2/)) {
    fmZh = "(财富 − 10)/5 + 识字率 × 2";
    fmEn = "(W − 10)/5 + Lit × 2";
  } else if (hasLitGate20 && has(/multiply\s*=\s*20/) && has(/wealth[\s\S]{0,60}?divide\s*=\s*10/)) {
    fmZh = "(识字率 − 20%) × 20 + 财富 / 10";
    fmEn = "(Lit − 20%) × 20 + W / 10";
  } else if (hasLitGate20 && has(/multiply\s*=\s*10/) && has(/wealth[\s\S]{0,60}?divide\s*=\s*20/)) {
    fmZh = "(识字率 − 20%) × 10 + 财富 / 20";
    fmEn = "(Lit − 20%) × 10 + W / 20";
  } else if (hasLitGate20 && has(/multiply\s*=\s*20/)) {
    fmZh = "(识字率 − 20%) × 20";
    fmEn = "(Lit − 20%) × 20";
  } else if (hasLitGate10 && has(/multiply\s*=\s*20/)) {
    fmZh = "max(0, 识字率 − 10%) × 20";
    fmEn = "max(0, Lit − 10%) × 20";
  } else if (has(/literacy_rate[\s\S]{0,60}?multiply\s*=\s*20/)) {
    fmZh = "识字率 × 20";
    fmEn = "Lit × 20";
  } else if (has(/wealth[\s\S]{0,120}?max\s*=\s*30/) && has(/divide\s*=\s*2/)) {
    fmZh = "min(财富, 30) / 2";
    fmEn = "min(W, 30) / 2";
  } else if (hasWealthMinus5) {
    fmZh = "max(0, 财富 − 5)";
    fmEn = "max(0, W − 5)";
  } else if (popKey === "officers" || has(/multiply\s*=\s*10/)) {
    fmZh = "max(0, 识字率 − 20%) × 10";
    fmEn = "max(0, Lit − 20%) × 10";
  }

  const pZh = [];
  const pEn = [];
  if (has(/pop_acceptance\s*>=\s*acceptance_status_5/)) {
    pZh.push("人群接纳 ≥80：×2 / ≥60：×1.5");
    pEn.push("Pop acc ≥80: ×2 / ≥60: ×1.5");
  }
  if (has(/QUALIFICATIONS_CULTURAL_DISCRIMINATION/) || has(/state_cultural_acceptance[\s\S]{0,140}?value\s*<\s*acceptance_status_4/)) {
    pZh.push("文化接纳 < 二等公民(60)：×0.1");
    pEn.push("Cultural acc < 60: ×0.1");
  }
  if (has(/POTENTIALS_RELIGIOUS_DISCRIMINATION/) || has(/state_religious_acceptance[\s\S]{0,140}?religious_acceptance_medium/)) {
    pZh.push("宗教接纳 < 15：×0.2");
    pEn.push("Rel. acc < 15: ×0.2");
  }
  if (has(/law_total_separation/)) {
    pZh.push("完全分离：×0.5");
    pEn.push("Total Separation: ×0.5");
  }
  if (has(/rel:atheist/)) {
    pZh.push("无神论：×0.1");
    pEn.push("Atheist: ×0.1");
  }
  if (has(/QUALIFICATIONS_DEPLOYED_SERVICEMEN|has_deployed_units/)) {
    pZh.push("战时部署军人：×5");
    pEn.push("War Servicemen: ×5");
  }
  if (has(/law_peasant_levies/)) {
    pZh.push("征召农兵非贵族：×0.1");
    pEn.push("Peasant Levies non-Aristo: ×0.1");
  }
  if (has(/law_warrior_caste|QUALIFICATIONS_OFFICERS_WARRIOR_CASTE/)) {
    pZh.push("武士阶级非上等阶层：×0");
    pEn.push("Warrior Caste non-Upper: ×0");
  }
  const serfMultMatch = qualRaw.match(/is_peasant_under_serfdom\s*=\s*yes[\s\S]{0,180}?multiply\s*=\s*(?:\{\s*value\s*=\s*)?(0\.\d+|0)\b/);
  if (serfMultMatch && !has(/else_if\s*=\s*\{\s*limit\s*=\s*\{\s*is_peasant_under_serfdom\s*=\s*yes/)) {
    pZh.push(`农奴制自给农：×${serfMultMatch[1]}`);
    pEn.push(`Serf peasant: ×${serfMultMatch[1]}`);
  }
  if (!pZh.length) {
    pZh.push("无额外法律或文化歧视惩罚");
    pEn.push("No extra law/discrimination penalty");
  }

  let decZh = "无衰减";
  let decEn = "None";
  if (has(/else\s*=\s*\{[\s\S]{0,140}?value\s*=\s*-2/)) {
    const condTxtZh = hasWealthGe15 ? "财富 < 15" : (hasWealthGt10 ? "财富 ≤ 10" : "识字率 ≤ 20%");
    const condTxtEn = hasWealthGe15 ? "Wealth < 15" : (hasWealthGt10 ? "Wealth ≤ 10" : "Literacy ≤ 20%");
    decZh = `${condTxtZh} 时 -2${serfCond ? "；农奴制自给农 0" : ""}`;
    decEn = `-2 when ${condTxtEn}${serfCond ? "; 0 for serf peasants" : ""}`;
  } else if (has(/else\s*=\s*\{[\s\S]{0,140}?value\s*=\s*-1/)) {
    decZh = `识字率 ≤ 20% 时 -1${serfCond ? "；农奴制自给农 0" : ""}`;
    decEn = `-1 when Literacy ≤ 20%${serfCond ? "; 0 for serf peasants" : ""}`;
  } else if (hasWealthMinus5) {
    decZh = "财富 ≤ 5 时为 0";
    decEn = "0 when Wealth ≤ 5";
  } else if (hasLitGate10) {
    decZh = "识字率 ≤ 10% 时为 0";
    decEn = "0 when Literacy ≤ 10%";
  } else if (popKey === "officers") {
    decZh = "不满足条件时为 0";
    decEn = "0 when ineligible";
  }

  return {
    zh: { threshold: thZh, formula: fmZh, penalties: pZh.join("；"), decay: decZh },
    en: { threshold: thEn, formula: fmEn, penalties: pEn.join("; "), decay: decEn },
  };
}

function collectDataset(gamePath, modPath, baselinePopsPath, outDir = "") {
  const roots = [path.join(gamePath, "game")];
  if (modPath) roots.push(modPath);

  const zhRawLoc = loadLocalizationMap(roots, "simp_chinese");
  const enRawLoc = loadLocalizationMap(roots, "english");
  const zhOut = {};
  const enOut = {};

  const setLoc = (outKey, rawLocKey, fallbackZh = "", fallbackEn = "") => {
    const zh = rawLocKey ? resolveLocText(rawLocKey, zhRawLoc) : "";
    const en = rawLocKey ? resolveLocText(rawLocKey, enRawLoc) : "";
    zhOut[outKey] = zh || fallbackZh || en || rawLocKey || outKey;
    enOut[outKey] = en || fallbackEn || zh || rawLocKey || outKey;
  };

  // 1. Defines
  const defines = parseDefines(roots);

  // 2. Social classes & social hierarchies -> pop strata mapping + caste/Edo hierarchy classes
  const socialClasses = loadMergedDefinitions(roots, "social_classes");
  const strataByPopKey = new Map();
  const socialHierarchies = {};
  for (const sc of socialClasses.values()) {
    const hier = findPairVal(sc.children, "social_hierarchy");
    const strata = findPairVal(sc.children, "strata") || "lower";
    const allowed = findBlock(sc.children, "allowed_professions");
    const profs = [];
    for (const v of allowed?.children || []) {
      if (v.kind === "value" && v.value) profs.push(String(v.value));
    }
    if (hier === "default_social_hierarchy") {
      for (const pk of profs) strataByPopKey.set(pk, strata);
    } else if (hier) {
      if (!socialHierarchies[hier]) {
        const hierLocKey = `pop.social_hierarchy.${hier}`;
        setLoc(hierLocKey, hier);
        socialHierarchies[hier] = { key: hier, loc: { name: hierLocKey }, classes: [] };
      }
      const clsLocKey = `pop.social_class.${sc.key}`;
      setLoc(clsLocKey, sc.key);
      socialHierarchies[hier].classes.push({
        key: sc.key,
        strata,
        allowed_professions: profs,
        loc: { name: clsLocKey },
      });
    }
  }
  setLoc("pop.strata.upper", "concept_upper_strata", "上等阶层", "Upper Strata");
  setLoc("pop.strata.middle", "concept_middle_strata", "中等阶层", "Middle Strata");
  setLoc("pop.strata.lower", "concept_lower_strata", "下等阶层", "Lower Strata");

  // 3. Acceptance statuses
  const accDefs = loadMergedDefinitions(roots, "acceptance_statuses");
  const acceptanceStatuses = [];
  let accIdx = 1;
  for (const acc of accDefs.values()) {
    const threshold = Number(findPairVal(acc.children, "threshold") || 0);
    const id = `acceptance_status_${accIdx}`;
    accIdx += 1;
    acceptanceStatuses.push({
      id,
      key: acc.key,
      threshold,
      loc: { name: `pop.acceptance.${acc.key}` },
    });
    setLoc(`pop.acceptance.${acc.key}`, acc.key, acc.key, acc.key);
  }
  acceptanceStatuses.sort((a, b) => a.threshold - b.threshold);

  // 4. Pop types (all 15 professions)
  const popDefs = loadMergedDefinitions(roots, "pop_types");
  const popTypes = [];
  for (const pop of popDefs.values()) {
    const strata = strataByPopKey.get(pop.key) || "lower";
    const qualBlock = findBlock(pop.children, "qualifications");
    const qualRaw = qualBlock ? extractBalancedBlockFromText(pop.rawFull, "qualifications") : "";
    const growthDescKey = findPairVal(pop.children, "qualifications_growth_desc");
    const favoredTypes = qualBlock ? parseFavoredTypes(qualBlock.children) : [];
    const numOrNull = (val) => (val === "" ? null : (Number.isFinite(Number(val)) ? Number(val) : null));
    const boolVal = (k) => findPairVal(pop.children, k) === "yes";

    const nameKey = `pop.${pop.key}.name`;
    const descKey = `pop.${pop.key}.desc`;
    const growthKey = `pop.${pop.key}.growth_desc`;
    setLoc(nameKey, `${pop.key}_no_icon`, resolveLocText(pop.key, zhRawLoc) || pop.key, resolveLocText(pop.key, enRawLoc) || pop.key);
    setLoc(descKey, `${pop.key}_desc`);
    if (growthDescKey) setLoc(growthKey, growthDescKey);

    const canAlways = boolVal("can_always_hire");
    popTypes.push({
      key: pop.key,
      strata,
      icon: `assets/pops/${pop.key}.webp`,
      can_always_hire: canAlways,
      military: boolVal("military"),
      is_slave: boolVal("is_slave"),
      subsistence_income: boolVal("subsistence_income"),
      unemployment: boolVal("unemployment"),
      ignores_employment_proportionality: boolVal("ignores_employment_proportionality"),
      start_quality_of_life: numOrNull(findPairVal(pop.children, "start_quality_of_life")),
      wage_weight: numOrNull(findPairVal(pop.children, "wage_weight")),
      literacy_target: numOrNull(findPairVal(pop.children, "literacy_target")),
      education_access: numOrNull(findPairVal(pop.children, "education_access")),
      dependent_wage: numOrNull(findPairVal(pop.children, "dependent_wage")),
      has_qualifications: Boolean(qualBlock),
      qualifications_growth_desc_key: growthDescKey || "",
      qualifications_raw: qualRaw,
      favored_types: favoredTypes,
      rule_summary: extractPopRuleSummary(pop.key, canAlways, qualRaw),
      loc: {
        name: nameKey,
        desc: descKey,
        ...(growthDescKey ? { growth_desc: growthKey } : {}),
      },
    });
  }

  const strataOrder = { upper: 0, middle: 1, lower: 2 };
  popTypes.sort((a, b) => (
    (strataOrder[a.strata] ?? 9) - (strataOrder[b.strata] ?? 9)
    || Number(b.has_qualifications) - Number(a.has_qualifications)
    || a.key.localeCompare(b.key)
  ));

  // 5. Modifier type definitions
  const modTypeDefs = loadMergedDefinitions(roots, "modifier_type_definitions");
  const modifierDefs = {};
  const registerModifierDef = (modKey, isTooltip = false) => {
    if (modifierDefs[modKey]) return;
    const def = modTypeDefs.get(modKey);
    const decimalsRaw = def ? findPairVal(def.children, "decimals") : "";
    const colorRaw = def ? findPairVal(def.children, "color") : "";
    const percentRaw = def ? findPairVal(def.children, "percent") : "";
    const booleanRaw = def ? findPairVal(def.children, "boolean") : "";
    const locKey = `pop.mod.${modKey}`;
    if (isTooltip) {
      setLoc(locKey, modKey);
    } else {
      const zhModName = resolveLocText(modKey, zhRawLoc) || resolveLocText(`modifier_${modKey}`, zhRawLoc);
      const enModName = resolveLocText(modKey, enRawLoc) || resolveLocText(`modifier_${modKey}`, enRawLoc);
      zhOut[locKey] = zhModName || enModName || modKey;
      enOut[locKey] = enModName || zhModName || modKey;
    }
    modifierDefs[modKey] = {
      key: modKey,
      percent: percentRaw === "yes" || (!def && /_mult$/i.test(modKey)),
      boolean: booleanRaw === "yes",
      decimals: decimalsRaw !== "" ? Number(decimalsRaw) : 0,
      polarity: colorRaw === "good" || colorRaw === "bad" || colorRaw === "neutral" ? colorRaw : "good",
      is_tooltip: Boolean(isTooltip),
      loc: { name: locKey },
    };
  };

  // 6. Reverse lookup tables for PM -> buildings and IG trait -> IG
  const pmgDefs = loadMergedDefinitions(roots, "production_method_groups");
  const pmToPmg = new Map();
  for (const pmg of pmgDefs.values()) {
    const pmsBlock = findBlock(pmg.children, "production_methods");
    for (const v of pmsBlock?.children || []) {
      if (v.kind === "value" && v.value) {
        const list = pmToPmg.get(v.value) || [];
        list.push(pmg.key);
        pmToPmg.set(v.value, list);
      }
    }
  }
  const buildingDefs = loadMergedDefinitions(roots, "buildings");
  const pmgToBuildings = new Map();
  for (const b of buildingDefs.values()) {
    const pmgsBlock = findBlock(b.children, "production_method_groups");
    for (const v of pmgsBlock?.children || []) {
      if (v.kind === "value" && v.value) {
        const list = pmgToBuildings.get(v.value) || [];
        list.push(b.key);
        pmgToBuildings.set(v.value, list);
      }
    }
  }

  const igDefs = loadMergedDefinitions(roots, "interest_groups");
  const traitToIg = new Map();
  for (const ig of igDefs.values()) {
    const traitsBlk = findBlock(ig.children, "traits");
    for (const v of traitsBlk?.children || []) {
      if (v.kind === "value" && v.value) {
        traitToIg.set(v.value, ig.key);
      }
    }
  }

  // Baseline map for VC diffing
  const baselineSigById = new Map();
  if (baselinePopsPath && fs.existsSync(baselinePopsPath)) {
    const baseChunk = readWindowGlobal(baselinePopsPath, "VIC3_DATA_CHUNK");
    for (const item of baseChunk?.popsData?.modifiers || []) {
      baselineSigById.set(`${item.category}:${item.key}`, modifierListSignature(item.modifiers));
    }
  }

  const modifiers = [];
  const pushSourceRecord = (category, key, rawMods, extra = {}) => {
    const normalized = normalizeModifiersList(rawMods);
    if (!normalized.length) return;
    for (const m of normalized) registerModifierDef(m.key, m.is_tooltip);
    const id = `${category}:${key}`;
    let vcChange = "";
    if (baselineSigById.size > 0) {
      if (!baselineSigById.has(id)) vcChange = "added";
      else if (baselineSigById.get(id) !== modifierListSignature(normalized)) vcChange = "adjusted";
    }
    const nameKey = `pop.source.${category}.${key}`;
    setLoc(nameKey, key);
    modifiers.push({
      id,
      category,
      key,
      modifiers: normalized,
      vc_change: vcChange,
      loc: { name: nameKey },
      ...extra,
    });
  };

  // 6a. Laws
  for (const law of loadMergedDefinitions(roots, "laws").values()) {
    const rawMods = collectQualificationModifiersFromChildren(law.children);
    if (!rawMods.length) continue;
    const groupKey = findPairVal(law.children, "group");
    if (groupKey) setLoc(`pop.source.lawgroup.${groupKey}`, groupKey);
    pushSourceRecord("law", law.key, rawMods, {
      law_group: groupKey || "",
      route: `#/law/${encodeURIComponent(law.key)}`,
    });
  }

  // 6b. Law Amendments
  for (const amd of loadMergedDefinitions(roots, "amendments").values()) {
    const rawMods = collectQualificationModifiersFromChildren(amd.children);
    if (!rawMods.length) continue;
    pushSourceRecord("amendment", amd.key, rawMods, {
      route: `#/law/amendments/${encodeURIComponent(amd.key)}`,
    });
  }

  // 6c. Decrees
  for (const dec of loadMergedDefinitions(roots, "decrees").values()) {
    const rawMods = collectQualificationModifiersFromChildren(dec.children);
    if (!rawMods.length) continue;
    const tex = findPairVal(dec.children, "texture");
    const texFile = tex ? path.basename(tex).replace(/\.dds$/i, ".png") : `${dec.key}.png`;
    pushSourceRecord("decree", dec.key, rawMods, {
      icon: `assets/concept-icons/${texFile}`,
    });
  }

  // 6d. Production methods
  for (const pm of loadMergedDefinitions(roots, "production_methods").values()) {
    const rawMods = collectQualificationModifiersFromChildren(pm.children);
    if (!rawMods.length) continue;
    const buildingKeys = [...new Set(
      (pmToPmg.get(pm.key) || []).flatMap((pmgKey) => pmgToBuildings.get(pmgKey) || []),
    )];
    for (const bk of buildingKeys) setLoc(`pop.source.building.${bk}`, bk);
    pushSourceRecord("production_method", pm.key, rawMods, {
      buildings: buildingKeys,
      route: buildingKeys[0] ? `#/building/${encodeURIComponent(buildingKeys[0])}` : "",
    });
  }

  // 6e. Interest group traits
  for (const tr of loadMergedDefinitions(roots, "interest_group_traits").values()) {
    const rawMods = collectQualificationModifiersFromChildren(tr.children);
    if (!rawMods.length) continue;
    const igKey = traitToIg.get(tr.key) || "";
    if (igKey) setLoc(`pop.source.ig.${igKey}`, igKey);
    pushSourceRecord("interest_group_trait", tr.key, rawMods, {
      interest_group: igKey,
      route: igKey ? `#/interest-group/${encodeURIComponent(igKey)}` : "",
    });
  }

  // 6f. Static modifiers (with resolved real icons + source events/journals/decisions)
  const staticSourceIndex = buildStaticModifierSourceIndex(outDir, zhRawLoc, enRawLoc, roots);
  for (const sm of loadMergedDefinitions(roots, "static_modifiers").values()) {
    const rawMods = collectQualificationModifiersFromChildren(sm.children);
    if (!rawMods.length) continue;
    // Skip unlocalized internal/debug modifiers if neither zh nor en exists
    if (!zhRawLoc.has(sm.key) && !enRawLoc.has(sm.key)) continue;
    const rawIcon = findPairVal(sm.children, "icon");
    const icon = resolveStaticModifierIconPath(rawIcon, rawMods);
    const matchedSources = findStaticModifierSources(sm.key, staticSourceIndex).map((s) => {
      const srcLocKey = `pop.source.ref.${s.kind}.${s.key}`;
      zhOut[srcLocKey] = s.zhName;
      enOut[srcLocKey] = s.enName;
      return {
        kind: s.kind,
        key: s.key,
        route: s.route,
        loc: { name: srcLocKey },
      };
    });
    pushSourceRecord("static_modifier", sm.key, rawMods, {
      ...(icon ? { icon } : {}),
      ...(matchedSources[0]?.route ? { route: matchedSources[0].route } : {}),
      ...(matchedSources.length ? { sources: matchedSources } : {}),
    });
  }

  const popsData = {
    defines,
    acceptanceStatuses,
    socialHierarchies,
    popTypes,
    modifierDefs,
    modifiers,
  };

  return { popsData, zhOut, enOut };
}

function writeOut(outDir, { popsData, zhOut, enOut }) {
  const dataPath = path.join(outDir, "data-pops.js");
  const zhPath = path.join(outDir, "locale-pops.zh-Hans.js");
  const enPath = path.join(outDir, "locale-pops.en.js");
  const indexPath = path.join(outDir, "data-index.js");

  const dataJs = `window.VIC3_DATA_CHUNK = ${JSON.stringify({ popsData })};\n`;
  const zhChunk = {
    id: "zh-Hans:pops:locale-pops",
    locale: "zh-Hans",
    chunk: "pops",
    messages: zhOut,
  };
  const enChunk = {
    id: "en:pops:locale-pops",
    locale: "en",
    chunk: "pops",
    messages: enOut,
  };
  const zhJs = `window.VIC3_LOCALE_CHUNKS = window.VIC3_LOCALE_CHUNKS || {};\nwindow.VIC3_LOCALE_CHUNKS["zh-Hans:pops:locale-pops"] = ${JSON.stringify(zhChunk)};\n`;
  const enJs = `window.VIC3_LOCALE_CHUNKS = window.VIC3_LOCALE_CHUNKS || {};\nwindow.VIC3_LOCALE_CHUNKS["en:pops:locale-pops"] = ${JSON.stringify(enChunk)};\n`;

  fs.writeFileSync(dataPath, dataJs, "utf8");
  fs.writeFileSync(zhPath, zhJs, "utf8");
  fs.writeFileSync(enPath, enJs, "utf8");

  const indexObj = readWindowGlobal(indexPath, "VIC3_DATA_INDEX");
  indexObj.chunks = indexObj.chunks || {};
  indexObj.chunks.pops = {
    files: ["data-pops.js"],
    keys: ["popsData"],
    counts: {
      popTypes: popsData.popTypes.length,
      qualificationPopTypes: popsData.popTypes.filter((p) => p.has_qualifications).length,
      modifiers: popsData.modifiers.length,
    },
  };
  indexObj.locales = indexObj.locales || { supported: ["zh-Hans", "en"], chunks: {} };
  indexObj.locales.chunks = indexObj.locales.chunks || {};
  indexObj.locales.chunks["zh-Hans"] = indexObj.locales.chunks["zh-Hans"] || {};
  indexObj.locales.chunks.en = indexObj.locales.chunks.en || {};
  indexObj.locales.chunks["zh-Hans"].pops = {
    files: [{
      id: "zh-Hans:pops:locale-pops",
      path: "locale-pops.zh-Hans.js",
      sha256: sha256Text(zhJs),
      missing: 0,
    }],
    missing: 0,
  };
  indexObj.locales.chunks.en.pops = {
    files: [{
      id: "en:pops:locale-pops",
      path: "locale-pops.en.js",
      sha256: sha256Text(enJs),
      missing: 0,
    }],
    missing: 0,
  };

  fs.writeFileSync(indexPath, `window.VIC3_DATA_INDEX = ${JSON.stringify(indexObj)};\n`, "utf8");
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const gamePath = path.resolve(args["game-path"] || "D:\\SteamLibrary\\steamapps\\common\\Victoria 3");
  const modPath = args["mod-path"] ? path.resolve(args["mod-path"]) : "";
  const outDir = path.resolve(args.out || path.join(root, "site", "versions", "1.15.3"));
  const baselinePath = args.baseline ? path.resolve(args.baseline) : "";
  const mirrorDir = args.mirror ? path.resolve(args.mirror) : "";

  const built = collectDataset(gamePath, modPath, baselinePath, outDir);
  writeOut(outDir, built);
  if (mirrorDir && fs.existsSync(mirrorDir)) {
    writeOut(mirrorDir, built);
  }

  console.log(JSON.stringify({
    build_pop_qualifications_data: "ok",
    outDir,
    mirrorDir: mirrorDir || null,
    popTypes: built.popsData.popTypes.length,
    qualificationPopTypes: built.popsData.popTypes.filter((p) => p.has_qualifications).length,
    modifiers: built.popsData.modifiers.length,
    vcChanges: built.popsData.modifiers.filter((m) => m.vc_change).length,
    zhKeys: Object.keys(built.zhOut).length,
    enKeys: Object.keys(built.enOut).length,
  }, null, 2));
}

main();
