// Build site/app/paradox-script-localization.js: official zh/en text for the ids the
// trigger interpreter shows (party weight `desc`, party names, custom_tooltip `text`).
// Usage: node build_pdx_script_localization.mjs [gameRoot] [vcRoot]
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { LOCALE_LIST } from "./lib/locales-config.mjs";
import { loadModTradOverrides, toZhHant } from "./lib/zh-hant-converter.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const gameRoot = process.argv[2] || process.env.VIC3_GAME_ROOT || "D:/SteamLibrary/steamapps/common/Victoria 3/game";
const vcRoot = process.argv[3] || process.env.VICTORIAN_CENTURY_MOD_ROOT || "D:/SteamLibrary/steamapps/workshop/content/529340/3219394272";
const WRITE_LEGACY_BUNDLE = process.argv.includes("--legacy-bundle");
const LANGS = { zh: "simp_chinese", en: "english" };

// The parser lives in the interpreter itself; reuse it so the key set matches what the site sees.
const ctx = vm.createContext({});
vm.runInContext(`${fs.readFileSync(path.join(root, "site/app/paradox-script-interpreter.js"), "utf8")}\nthis.parse = parseParadoxScript;`, ctx);

function loadLocFromDirName(dirName, includeVc = false) {
  const map = new Map();
  const roots = includeVc ? [gameRoot, vcRoot] : [gameRoot];
  for (const base of roots) {
    const dir = path.join(base, "localization", dirName);
    if (!fs.existsSync(dir)) continue;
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
  }
  return map;
}

function loadLoc(lang) {
  return loadLocFromDirName(LANGS[lang], true);
}

const STATIC_RADICALS_PCT = {
  very_small_radicals: "1%",
  small_radicals: "2%",
  medium_radicals: "5%",
  large_radicals: "10%",
  very_large_radicals: "20%",
  very_small_loyalists: "1%",
  small_loyalists: "2%",
  medium_loyalists: "5%",
  large_loyalists: "10%",
  very_large_loyalists: "20%",
  tsarpoints_value_low: "5",
  tsarpoints_value_med: "10",
  tsarpoints_value_high: "15",
  tsarpoints_value_very_high: "20",
};

const DYNAMIC_SCOPE_RE = /\[(?:SCOPE\.(?:s|gs)[A-Za-z]+\(|THIS\.|PREV\.|TARGET_|INITIATOR_|FIRST_PARTY|SECOND_PARTY|WAR_GOAL\.|POLITICAL_MOVEMENT\.)|\.GetCustom\(/;

const SCOPE_ENTITY_PLACEHOLDERS = [
  [/\[SCOPE\.sCountry\([^)]*\)\.GetRuler\.[^\]]*\]/g, "目标国统治者", "the target Ruler"],
  [/\[(?:SCOPE\.sCountry\([^)]*\)|TARGET_COUNTRY|INITIATOR_COUNTRY|FIRST_PARTY|SECOND_PARTY)\.(?:GetName|GetAdjective)[^\]]*\]/g, "对应国家", "the target country"],
  [/\[(?:SCOPE\.sState\([^)]*\)|THIS\.GetState(?:Region)?|SCOPE\.sStateRegion\([^)]*\))\.GetName[^\]]*\]/g, "对应地区", "the target state"],
  [/\[THIS\.GetStateRegion\.GetName[^\]]*\]/g, "对应地区", "the target state"],
  [/\[SCOPE\.sCharacter\([^)]*\)\.Get[^\]]*\]/g, "该角色", "the character"],
  [/\[SCOPE\.(?:gs|s)InterestGroup\([^)]*\)\.GetName[^\]]*\]/g, "对应利益集团", "the interest group"],
  [/\[(?:SCOPE\.sPoliticalMovement\([^)]*\)|POLITICAL_MOVEMENT)\.GetName[^\]]*\]/g, "该政治运动", "the political movement"],
  [/\[SCOPE\.sCulture\([^)]*\)\.GetName[^\]]*\]/g, "对应文化", "the culture"],
  [/\[SCOPE\.sReligion\([^)]*\)\.GetName[^\]]*\]/g, "对应宗教", "the religion"],
  [/\[SCOPE\.sParty\([^)]*\)\.GetName[^\]]*\]/g, "该政党", "the party"],
  [/\[SCOPE\.sBuilding\([^)]*\)\.GetName[^\]]*\]/g, "该建筑", "the building"],
  [/\[SCOPE\.sCompany\([^)]*\)\.GetName[^\]]*\]/g, "该公司", "the company"],
  [/\[SCOPE\.sLaw\([^)]*\)\.GetName[^\]]*\]/g, "该法律", "the law"],
  [/\[SCOPE\.sDiplomaticPlay\([^)]*\)\.GetName[^\]]*\]/g, "该外交博弈", "the diplomatic play"],
  [/\[SCOPE\.sWar\([^)]*\)\.GetName[^\]]*\]/g, "该战争", "the war"],
  [/\[SCOPE\.sTreaty\([^)]*\)\.GetName[^\]]*\]/g, "该条约", "the treaty"],
  [/\[SCOPE\.sPowerBloc\([^)]*\)\.GetName[^\]]*\]/g, "该国家集团", "the power bloc"],
  [/\[SCOPE\.sMilitaryFormation\([^)]*\)\.GetName[^\]]*\]/g, "该军事编队", "the military formation"],
];

function hasDynamicScopePlaceholder(rawText, loc, depth = 0) {
  const str = String(rawText ?? "");
  if (DYNAMIC_SCOPE_RE.test(str)) return true;
  if (depth >= 4) return false;
  for (const m of str.matchAll(/\$([A-Za-z0-9_.\-']+)(?:\|[^$]*)?\$/g)) {
    if (loc.has(m[1]) && hasDynamicScopePlaceholder(loc.get(m[1]), loc, depth + 1)) return true;
  }
  return false;
}

function cleanPreBracketStrip(text, loc, lang = "zh", depth = 0, hasOtherParty = null) {
  let out = String(text ?? "");
  const isZh = lang === "zh";
  const bilateral = hasOtherParty ?? hasDynamicScopePlaceholder(out, loc);
  if (depth < 4) {
    out = out.replace(/\$([A-Za-z0-9_.\-']+)(?:\|[^$]*)?\$/g, (all, key) => (
      loc.has(key) ? cleanPreBracketStrip(loc.get(key), loc, lang, depth + 1, bilateral) : ""
    ));
    out = out.replace(/\[Concept\(\s*['"][^'"]*['"]\s*,\s*['"]([^'"]*)['"]\s*\)\]/gi, "$1");
    out = out.replace(/\[Concept\(\s*['"]([A-Za-z0-9_]+)['"]\s*\)\]/gi, (all, key) => (
      loc.has(key) ? cleanPreBracketStrip(loc.get(key), loc, lang, depth + 1, bilateral) : ""
    ));
    out = out.replace(/\[(concept_[A-Za-z0-9_]+)\]/g, (all, key) => (
      loc.has(key) ? cleanPreBracketStrip(loc.get(key), loc, lang, depth + 1, bilateral) : ""
    ));
    // Static literal entity lookup macros: [GetLawType('law_autocracy').GetName], [GetStaticModifier('...').GetName|v], etc.
    out = out.replace(/\[GetInterestGroupVariant\(\s*['"]([A-Za-z0-9_.\-]+)['"][^)]*\)\.GetName[^\]]*\]/g, (all, key) => (
      loc.has(key) ? cleanPreBracketStrip(loc.get(key), loc, lang, depth + 1, bilateral) : ""
    ));
    out = out.replace(/\[GetStaticModifier\(\s*['"]([A-Za-z0-9_.\-]+)['"]\s*\)\.Get(Name[A-Za-z]*|Desc)(?:\|[^\]]*)?\]/g, (all, key, prop) => {
      if (prop === "Desc") return loc.has(`${key}_desc`) ? cleanPreBracketStrip(loc.get(`${key}_desc`), loc, lang, depth + 1, bilateral) : "";
      const hit = loc.has(key) ? key : (loc.has(`modifier_${key}`) ? `modifier_${key}` : "");
      return hit ? cleanPreBracketStrip(loc.get(hit), loc, lang, depth + 1, bilateral) : "";
    });
    out = out.replace(/\[GetGeographicRegion\(\s*['"]([A-Za-z0-9_.\-]+)['"]\s*\)\.GetName[^\]]*\]/g, (all, key) => {
      const hit = loc.has(key) ? key : (loc.has(`geographic_region_${key}`) ? `geographic_region_${key}` : "");
      return hit ? cleanPreBracketStrip(loc.get(hit), loc, lang, depth + 1, bilateral) : "";
    });
    out = out.replace(/\[Get(?:LawType|Technology|BuildingType|Goods|Ideology|PopType|Religion|Culture|CharacterTrait|StateRegion|StrategicRegion|InstitutionType|DecreeType|SubjectType|DiplomaticActionType|CompanyType|Party)\(\s*['"]([A-Za-z0-9_.\-]+)['"]\s*\)\.GetName[^\]]*\]/g, (all, key) => (
      loc.has(key) ? cleanPreBracketStrip(loc.get(key), loc, lang, depth + 1, bilateral) : ""
    ));
    out = out.replace(/\[[^\]]*\.ScriptValue\(\s*['"]([A-Za-z0-9_]+)['"]\s*\)[^\]]*\]/g, (all, svKey) => STATIC_RADICALS_PCT[svKey] || all);
    out = out.replace(/\[SelectLocalization\([^,\]]+,[^,\]]+,\s*['"]([A-Za-z0-9_.\-]+)['"]\s*\)\]/g, (all, fbKey) => (
      loc.has(fbKey) ? cleanPreBracketStrip(loc.get(fbKey), loc, lang, depth + 1, bilateral) : ""
    ));
  }
  // Substitute runtime dynamic scope subjects/objects so standalone custom_tooltip leaves never render as hollow subjectless fragments
  out = out.replace(/来自是(\[GetLawType\([^\]]+\)\.GetName\]下的)?\[Pop\.GetPopType\.GetName[^\]]*\]/gi, (_, lawPrefix) => `来自${lawPrefix || ""}该职业`);
  out = out.replace(/来自是在战争中被部署的\[Pop\.GetPopType\.GetName[^\]]*\]/gi, "来自在战争中被部署的该职业");
  out = out.replace(/\[Pop\.GetPopType\.GetName[^\]]*\]/gi, isZh ? "该职业" : "this profession");
  out = out.replace(/\[Pop\.Get(?:LiteracyRate|CurrentWealth)[^\]]*\]的/gi, "");
  out = out.replace(/\[Pop\.Get(?:LiteracyRate|CurrentWealth)[^\]]*\]/gi, "");
  out = out.replace(/\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetRuler\.Get(?:FullName|Name|FirstName|LastName|Title)[^\]]*\]/g, isZh ? "本国统治者" : "the Ruler");
  if (bilateral) {
    out = out.replace(/\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetAdjective[^\]]*\]/g, isZh ? "本国" : "this country's");
    out = out.replace(/\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetName[^\]]*\]/g, isZh ? "本国" : "this country");
  } else if (!isZh) {
    out = out.replace(/\b(in|of|for|from|to|with|by)\s+\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetAdjective[^\]]*\]/gi, "$1 this country's");
    out = out.replace(/\b(in|of|for|from|to|with|by)\s+\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetName[^\]]*\]/gi, "$1 this country");
  }
  for (const [re, zhSub, enSub] of SCOPE_ENTITY_PLACEHOLDERS) {
    out = out.replace(re, isZh ? zhSub : enSub);
  }
  // Strip nested/stacked Jomini `#!` closers (`##!!` -> ``) and `#tooltippable;tooltip:[...],xxx_tt ` formatting headers
  out = out.replace(/@[A-Za-z0-9_]+!\[Nbsp\]/gi, "").replace(/\[Nbsp\]/gi, " ");
  while (out.includes("#!")) out = out.replace(/#!/g, "");
  out = out.replace(/#(?:[^\s#\[]|\[[^\]]*\])+\s?/g, "");
  while (out.includes("#!")) out = out.replace(/#!/g, "");
  return out;
}

function clean(text, loc, lang = "zh", depth = 0, hasOtherParty = null) {
  return cleanPreBracketStrip(text, loc, lang, depth, hasOtherParty)
    .replace(/@[A-Za-z0-9_]+!/g, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\s*(?:（\s*(?:当前(?:\s*[:：]?\s*(?:\/\s*\d+\s*)?)?)?）|\(\s*(?:(?:Currently|Current)(?:\s*:?\s*(?:\/\s*\d+\s*)?)?|当前(?:\s*[:：]?\s*(?:\/\s*\d+\s*)?)?)?\))/gi, "")
    .replace(/（\s*）|\(\s*\)/g, "")
    .replace(/【\s*】|「\s*」|\[\s*\]/g, "")
    .replace(/\b([Tt]he)\s+the\b/g, "$1")
    .replace(/\b(the character|the target country|the target state|the target Ruler|the interest group|the political movement|the culture|the religion|the party|the building|the company|the law|this country|the target)(?:\s+\1)+\b/gi, "$1")
    .replace(/(该角色|对应国家|对应地区|目标国统治者|对应利益集团|该政治运动|对应文化|对应宗教|该政党|该建筑|该公司|该法律|本国|对应对象)(?:\s*\1)+/g, "$1")
    .replace(/\\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Quality guard for zero-argument `scripted_trigger` / `scripted_effect` `${macro}_tt` aliases:
 * Rejects any tooltip whose `[...]` runtime evaluation could not be statically substituted
 * (leaving an unresolved bracket hole before final stripping) or whose cleaned output contains
 * hollow punctuation, bare leading classifiers, or missing prepositional objects.
 */
function isBrokenZeroArgMacroTooltip(rawText, cleaned, loc, lang) {
  if (!cleaned) return true;
  let preStrip = cleanPreBracketStrip(rawText, loc, lang).replace(/@[A-Za-z0-9_]+!/g, "");
  if (lang === "zh") {
    preStrip = preStrip.replace(/\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.(?:GetName|GetAdjective)[^\]]*\]/g, "");
  }
  if (/\[[^\]]+\]/.test(preStrip)) return true;
  if (/[：:]\s*[)）\]】]|[(（\[【]\s*[)）\]】]|[：:]\s*$/.test(cleaned)) return true;
  if (lang === "zh") {
    if (/^[座个名位级条项支艘点份场次栋层](?:[^A-Za-z]|$)/.test(cleaned)) return true;
    if (/(?:至少|至多|超过|不足|达到|低于|高于|大于|小于|拥有|总计|合计|额外|减少|增加)\s*[座个名位级条项支艘点栋层]/.test(cleaned)) return true;
    if (/已成为的|成为的|处于或|位于或|属于或|的统治者$|拥有修正案$/.test(cleaned)) return true;
  } else {
    if (/\b(?:at least|at most|more than|less than|fewer than|becomes the ruler of|has become the ruler of|is at or|levels? of)\s*(?:$|[.,;!)])/i.test(cleaned)) return true;
    if (/\(\s*currently:\s*\)/i.test(cleaned)) return true;
  }
  return false;
}

const VALID_LOC_ID_RE = /^(?!\d+$)[A-Za-z0-9][A-Za-z0-9_-]*$/;

// Collect ids from party / law amendment scripts (vanilla + VC) and company triggers (all versions of record).
const ids = new Set();
const characterTemplateIds = new Set();
function collectKeyToken(rawToken) {
  const str = String(rawToken || "").trim();
  if (!str) return;
  const paramMatch = str.match(/^[a-z0-9_]+\(([^)]+)\)$/i);
  if (paramMatch) {
    const inner = paramMatch[1].trim().replace(/^[a-z_]+:/i, "");
    if (VALID_LOC_ID_RE.test(inner)) ids.add(inner);
    return;
  }
  for (const part of str.split(".")) {
    const bare = part.replace(/^[a-z_]+:/i, "");
    if (VALID_LOC_ID_RE.test(bare)) ids.add(bare);
  }
}

const NON_SCRIPT_META_BLOCKS = new Set([
  "scripted_button",
  "dna",
  "portrait",
]);
const NON_SCRIPT_META_PAIRS = new Set([
  "first_name",
  "last_name",
  "reason",
  "icon",
  "texture",
  "group",
  "birth_date",
]);

function collect(nodes, depth = 0) {
  for (const n of nodes || []) {
    if (n.kind === "block" && NON_SCRIPT_META_BLOCKS.has(n.key)) continue;
    if (n.kind === "pair" && NON_SCRIPT_META_PAIRS.has(n.key)) continue;
    if (depth === 0 && n.kind === "block" && n.key && VALID_LOC_ID_RE.test(n.key)) {
      ids.add(n.key);
    }
    if (depth > 0 && n.key) collectKeyToken(n.key);
    if (n.kind === "pair") {
      // Skip top-level definition flavor `desc` (`depth <= 1`); keep `text` (custom_tooltip) and nested weight/variant `desc` (`depth >= 2`)
      if (n.key === "desc" && depth <= 1) continue;
      if (n.key === "text" || n.key === "desc" || n.key === "header") {
        ids.add(String(n.value).replace(/^"|"$/g, ""));
      }
      const bare = String(n.value).replace(/^[a-z_]+:/i, "");
      if (VALID_LOC_ID_RE.test(bare)) {
        if (n.key === "has_template" || n.key === "is_template_used" || n.key === "template") {
          characterTemplateIds.add(bare);
          ids.add(bare);
        } else if (n.key !== "desc") {
          ids.add(bare);
        }
      }
    } else if (n.kind === "value") {
      const bare = String(n.value).replace(/^[a-z_]+:/i, "");
      if (VALID_LOC_ID_RE.test(bare)) ids.add(bare);
    }
    if (n.children) collect(n.children, depth + 1);
  }
}

function walkTxtFiles(dir, onFile) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTxtFiles(full, onFile);
    else if (entry.name.endsWith(".txt")) onFile(full);
  }
}

const scriptDirs = [
  "parties",
  "amendments",
  "laws",
  "ideologies",
  "interest_groups",
  "dynamic_country_names",
  "dynamic_country_map_colors",
  "coat_of_arms",
  "character_traits",
  "mobilization_options",
  "combat_unit_types",
  "decisions",
  "journal_entries",
  "scripted_progress_bars",
  "achievements",
];
for (const mk of [
  "country_disallow_law_no_colonial_affairs_bool",
  "country_disallow_law_no_schools_bool",
  "country_disallow_law_no_police_bool",
]) {
  ids.add(mk);
}
for (const base of [gameRoot, vcRoot]) {
  for (const sub of scriptDirs) {
    walkTxtFiles(path.join(base, "common", sub), (full) => {
      collect(ctx.parse(fs.readFileSync(full, "utf8").replace(/^\uFEFF/, "")));
    });
  }
  // Collect canonical top-level entity keys so cross-board lazy-loaded pills always resolve official names
  for (const defSub of [
    "pop_types",
    "religions",
    "ideologies",
    "laws",
    "institutions",
    "decrees",
    "political_lobbies",
    "diplomatic_catalysts",
    "political_lobby_appeasement",
    "subject_types",
    "diplomatic_actions",
    "war_goal_types",
    "building_groups",
    "buildings",
    "goods",
    "scripted_progress_bars",
    "scripted_buttons",
    "government_types",
    "game_rules",
    "geographic_regions",
    "ai_strategies",
    "harvest_conditions",
    "social_hierarchies",
    "power_bloc_identities",
    "power_bloc_principles",
    "state_traits",
    "interest_group_traits",
    "objectives",
    "prestige_goods",
    "technology/technologies",
  ]) {
    walkTxtFiles(path.join(base, "common", defSub), (full) => {
      for (const n of ctx.parse(fs.readFileSync(full, "utf8").replace(/^\uFEFF/, ""))) {
        if (n.kind === "block" && n.key && VALID_LOC_ID_RE.test(n.key)) {
          ids.add(n.key);
          if (defSub === "war_goal_types") ids.add(`war_goal_${n.key}`);
        }
      }
    });
  }
  walkTxtFiles(path.join(base, "common", "parties"), (full) => {
    for (const n of ctx.parse(fs.readFileSync(full, "utf8").replace(/^\uFEFF/, ""))) {
      if (n.kind === "block" && n.key && VALID_LOC_ID_RE.test(n.key)) {
        const stem = n.key.replace(/_party$/, "");
        ids.add(`party_${stem}`);
        ids.add(`party_${stem}s`);
      }
    }
  });
  // Collect qualification formula desc and referenced keys inside `common/pop_types/*.txt`
  walkTxtFiles(path.join(base, "common", "pop_types"), (full) => {
    const ast = ctx.parse(fs.readFileSync(full, "utf8").replace(/^\uFEFF/, ""));
    for (const popNode of ast) {
      if (popNode.kind !== "block" || !popNode.children) continue;
      for (const sec of popNode.children) {
        if (sec.kind === "block" && sec.key === "qualifications" && sec.children) {
          collect(sec.children, 2);
        } else if (sec.kind === "pair" && sec.key === "qualifications_growth_desc" && sec.value) {
          ids.add(String(sec.value).replace(/^"|"$/g, ""));
        }
      }
    }
  });
  // Collect referenced entity keys & tooltip keys inside `events/` logic blocks without bloating flavor title/desc/option-name prose
  const EVENT_LOGIC_BLOCKS = new Set(["trigger", "immediate", "after", "cancellation_trigger", "weight_multiplier"]);
  walkTxtFiles(path.join(base, "events"), (full) => {
    const ast = ctx.parse(fs.readFileSync(full, "utf8").replace(/^\uFEFF/, ""));
    for (const evNode of ast) {
      if (evNode.kind !== "block" || !evNode.children) continue;
      for (const sec of evNode.children) {
        if (sec.kind !== "block" || !sec.children) continue;
        if (EVENT_LOGIC_BLOCKS.has(sec.key)) {
          collect(sec.children, 2);
        } else if (sec.key === "option") {
          collect(sec.children.filter((ch) => ch.key !== "name"), 2);
        }
      }
    }
  });
}
const siteCompaniesFile = [
  path.join(root, "site/versions/1.15.3/data-companies.js"),
  path.join(root, "site/versions/1.15.1/data-companies.js"),
].find((p) => fs.existsSync(p));
const companyFiles = [siteCompaniesFile, path.resolve(root, "../../Victorian Century Database/data-companies.js")].filter(Boolean);
for (const file of companyFiles) {
  if (!fs.existsSync(file)) continue;
  const w = {};
  vm.runInNewContext(fs.readFileSync(file, "utf8"), { window: w });
  for (const c of w.VIC3_DATA_CHUNK.companies) {
    for (const k of ["possible_raw", "potential_raw", "attainable_raw", "prestige_goods_trigger_raw"]) if (c[k]) collect(ctx.parse(c[k]), 1);
  }
}
const mainRepo = fs.existsSync(path.resolve(root, "../../site/versions/1.15.3")) ? path.resolve(root, "../..") : root;
for (const charChunkPath of [
  path.join(mainRepo, "site/versions/1.15.3/data-characters.js"),
  path.join(mainRepo, "site/vc/data-characters.js"),
]) {
  if (!fs.existsSync(charChunkPath)) continue;
  const w = {};
  vm.runInNewContext(fs.readFileSync(charChunkPath, "utf8"), { window: w });
  for (const ch of w.VIC3_DATA_CHUNK.characters || []) {
    for (const ub of ch.usage_blocks || []) {
      for (const k of ["country_trigger_raw", "interest_group_trigger_raw", "company_trigger_raw", "raw"]) {
        if (ub[k]) collect(ctx.parse(ub[k]), 1);
      }
    }
    if (ch.inline_trigger_raw) collect(ctx.parse(ch.inline_trigger_raw), 1);
    if (ch.on_created_raw) collect(ctx.parse(ch.on_created_raw), 1);
  }
}

// ids the interpreter names itself (custom_tooltip / scripted_effect map entries), not discoverable from the scripts
ids.add("je_meiji_restoration");
ids.add("small_arms");

// Bridge referenced zero-arg `scripted_triggers` / `scripted_effects` ONLY when a single `custom_tooltip`
// represents the ENTIRE macro body (never piercing `limit`/`trigger` inside effects, and never collapsing
// multi-clause AND triggers or multi-step visible effects into one partial tooltip).
const macroTooltipAliases = new Map();
const verifiedScriptedTriggers = new Set();
const verifiedScriptedEffects = new Set();

const TRIGGER_BOOKKEEPING_KEYS = new Set([
  "hidden_trigger",
  "save_temporary_scope_as",
  "save_temporary_scope_value_as",
]);
const EFFECT_BOOKKEEPING_KEYS = new Set([
  "hidden_effect",
  "save_scope_as",
  "save_temporary_scope_as",
  "save_scope_value_as",
  "save_temporary_scope_value_as",
  "set_variable",
  "set_global_variable",
  "change_variable",
  "change_global_variable",
  "clamp_variable",
  "clamp_global_variable",
  "remove_variable",
  "remove_global_variable",
]);

function extractCustomTooltipNodeKey(node) {
  if (!node) return "";
  if (node.kind === "pair" && (node.key === "custom_tooltip" || node.key === "custom_tooltip_no_bullet" || node.key === "custom_label")) {
    const val = String(node.value || "").replace(/^"|"$/g, "").trim();
    return VALID_LOC_ID_RE.test(val) ? val : "";
  }
  if (node.kind === "block" && (node.key === "custom_tooltip" || node.key === "custom_tooltip_no_bullet" || node.key === "custom_description")) {
    const textPair = (node.children || []).find((c) => c.kind === "pair" && String(c.key).toLowerCase() === "text");
    const val = String(textPair?.value || "").replace(/^"|"$/g, "").trim();
    return VALID_LOC_ID_RE.test(val) ? val : "";
  }
  return "";
}

function extractWholeMacroCustomTooltip(nodes, sub, depth = 0) {
  if (depth > 3 || !Array.isArray(nodes)) return "";
  if (sub === "scripted_triggers") {
    let list = nodes.filter((n) => !TRIGGER_BOOKKEEPING_KEYS.has(String(n.key || "").toLowerCase()));
    if (list.length === 1 && list[0].kind === "block" && /^(?:and)$/i.test(list[0].key)) {
      list = (list[0].children || []).filter((n) => !TRIGGER_BOOKKEEPING_KEYS.has(String(n.key || "").toLowerCase()));
    }
    if (list.length !== 1) return "";
    return extractCustomTooltipNodeKey(list[0]);
  }
  // scripted_effects: NEVER inspect `limit` or `trigger` blocks!
  const list = nodes.filter((n) => !EFFECT_BOOKKEEPING_KEYS.has(String(n.key || "").toLowerCase()));
  if (list.length !== 1) return "";
  const only = list[0];
  const directTt = extractCustomTooltipNodeKey(only);
  if (directTt) return directTt;
  // Allow a single guarded `if = { limit = { ... } <effect_body> }` (no `else`/`else_if`) wrapping the whole tooltip
  if (only.kind === "block" && String(only.key).toLowerCase() === "if") {
    const bodyWithoutLimit = (only.children || []).filter((c) => !/^(?:limit|trigger)$/i.test(String(c.key || "")));
    return extractWholeMacroCustomTooltip(bodyWithoutLimit, sub, depth + 1);
  }
  return "";
}

for (const base of [gameRoot, vcRoot]) {
  for (const sub of ["scripted_triggers", "scripted_effects"]) {
    walkTxtFiles(path.join(base, "common", sub), (full) => {
      const ast = ctx.parse(fs.readFileSync(full, "utf8").replace(/^\uFEFF/, ""));
      for (const def of ast) {
        if (def.kind !== "block" || !def.key || !ids.has(def.key)) continue;
        if (sub === "scripted_triggers") verifiedScriptedTriggers.add(def.key);
        else verifiedScriptedEffects.add(def.key);
        const wholeTt = extractWholeMacroCustomTooltip(def.children || [], sub);
        if (wholeTt) {
          ids.add(wholeTt);
          macroTooltipAliases.set(`${def.key}_tt`, wholeTt);
        }
      }
    });
  }
}

const out = {
  zh: {},
  en: {},
  dynamicTooltips: {},
  scriptedTriggers: Object.fromEntries([...verifiedScriptedTriggers].sort().map((k) => [k, 1])),
  scriptedEffects: Object.fromEntries([...verifiedScriptedEffects].sort().map((k) => [k, 1])),
};
const rawLocByLang = {};
for (const lang of Object.keys(LANGS)) {
  const loc = loadLoc(lang);
  rawLocByLang[lang] = loc;
  for (const id of [...ids].sort()) {
    if (loc.has(id)) {
      const rawVal = loc.get(id);
      if (hasDynamicScopePlaceholder(rawVal, loc)) out.dynamicTooltips[id] = 1;
      const cleaned = clean(rawVal, loc, lang);
      if (cleaned && !/\$[A-Za-z0-9_]+\$/.test(cleaned)) out[lang][id] = cleaned;
    }
    const ttKey = `${id}_tt`;
    const maxAutoTtLen = lang === "zh" ? 140 : 360;
    if (!ids.has(ttKey) && loc.has(ttKey)) {
      const rawTt = loc.get(ttKey);
      if (hasDynamicScopePlaceholder(rawTt, loc)) out.dynamicTooltips[ttKey] = 1;
      const cleanedTt = clean(rawTt, loc, lang);
      if (
        cleanedTt
        && cleanedTt.length <= maxAutoTtLen
        && !/\$[A-Za-z0-9_]+\$/.test(cleanedTt)
        && !isBrokenZeroArgMacroTooltip(rawTt, cleanedTt, loc, lang)
      ) {
        out[lang][ttKey] = cleanedTt;
      }
    }
  }
  const maxAliasTtLen = lang === "zh" ? 160 : 400;
  for (const [aliasTtKey, srcTtKey] of macroTooltipAliases.entries()) {
    const rawSrc = loc.get(srcTtKey) || "";
    const cleanedSrc = out[lang][srcTtKey] || "";
    if (
      !out[lang][aliasTtKey]
      && cleanedSrc
      && cleanedSrc.length <= maxAliasTtLen
      && !isBrokenZeroArgMacroTooltip(rawSrc, cleanedSrc, loc, lang)
    ) {
      out[lang][aliasTtKey] = cleanedSrc;
    }
  }
  const localeTag = lang === "zh" ? "zh-Hans" : "en";
  const charLocaleFile = [
    path.join(root, `site/versions/1.15.3/locale-characters.${localeTag}.js`),
    path.join(root, `site/versions/1.15.1/locale-characters.${localeTag}.js`),
  ].find((p) => fs.existsSync(p));
  if (charLocaleFile) {
    const cw = { VIC3_LOCALE_CHUNKS: {} };
    vm.runInNewContext(fs.readFileSync(charLocaleFile, "utf8"), { window: cw });
    const msgs = Object.values(cw.VIC3_LOCALE_CHUNKS)[0]?.messages || {};
    for (const templateId of characterTemplateIds) {
      if (out[lang][templateId]) continue;
      const charName = msgs[`character:${templateId}.name`];
      if (charName) out[lang][templateId] = charName;
    }
  }
}
// VC mod party weight desc keys missing from VC's own .yml files (vanilla uses `from_three_or_more_prior_members`)
out.zh.from_three_prior_members = out.zh.from_three_prior_members || "其他三位党派成员";
out.en.from_three_prior_members = out.en.from_three_prior_members || "Three other party members";
out.zh.from_more_than_three_prior_members = out.zh.from_more_than_three_prior_members || "超过三位其他党派成员";
out.en.from_more_than_three_prior_members = out.en.from_more_than_three_prior_members || "More than three other party members";

// ── Cross-corpus knowledge graph: valid published routes, variable provenance (`varSources`) & Jomini `locEntities` ──
const validCharacters = new Set();
const validJournals = new Map();
const validDecisions = new Map();
const validEvents = new Map(); // eventKey -> { zh, en }
const validCompanies = new Set();
const extraWantedJournals = new Set();
{
  const loadChunkSafe = (p) => {
    if (!p || !fs.existsSync(p)) return {};
    const w = {};
    vm.runInNewContext(fs.readFileSync(p, "utf8"), { window: w });
    return w.VIC3_DATA_CHUNK || {};
  };
  const loadLocChunkSafe = (p) => {
    if (!p || !fs.existsSync(p)) return {};
    const w = {};
    vm.runInNewContext(fs.readFileSync(p, "utf8"), { window: w });
    return Object.values(w.VIC3_LOCALE_CHUNKS || {})[0]?.messages || {};
  };

  for (const cf of companyFiles) {
    for (const c of loadChunkSafe(cf).companies || []) if (c?.key) validCompanies.add(c.key);
  }
  for (const chf of [
    path.join(mainRepo, "site/versions/1.15.3/data-characters.js"),
    path.join(mainRepo, "site/vc/data-characters.js"),
  ]) {
    for (const ch of loadChunkSafe(chf).characters || []) if (ch?.key) validCharacters.add(ch.key);
  }
  for (const ctf of [
    path.join(mainRepo, "site/versions/1.15.3/data-content.js"),
    path.join(mainRepo, "site/vc/data-content.js"),
  ]) {
    const chunk = loadChunkSafe(ctf);
    for (const j of chunk.journalEntries || []) {
      const jk = j.id || j.script_key;
      if (jk && !validJournals.has(jk)) validJournals.set(jk, j);
    }
    for (const d of chunk.decisions || []) {
      const dk = d.id || d.script_key;
      if (dk && !validDecisions.has(dk)) validDecisions.set(dk, d);
    }
    for (const ev of chunk.contentEvents || []) {
      const ek = ev.id || ev.key;
      if (ek && !validEvents.has(ek)) {
        validEvents.set(ek, {
          zh: ev.locales?.zhHans?.title || "",
          en: ev.locales?.en?.title || "",
        });
      }
    }
  }
  {
    const evChunk = loadChunkSafe(path.join(mainRepo, "site/versions/1.15.3/data-events.js"));
    const evZh = loadLocChunkSafe(path.join(mainRepo, "site/versions/1.15.3/locale-events.zh-Hans.js"));
    const evEn = loadLocChunkSafe(path.join(mainRepo, "site/versions/1.15.3/locale-events.en.js"));
    for (const ev of evChunk.events || []) {
      const ek = ev.key || ev.id;
      if (!ek) continue;
      const zhT = (ev.loc?.title && evZh[ev.loc.title]) || ev.locales?.zhHans?.title || "";
      const enT = (ev.loc?.title && evEn[ev.loc.title]) || ev.locales?.en?.title || "";
      const prev = validEvents.get(ek);
      validEvents.set(ek, { zh: zhT || prev?.zh || "", en: enT || prev?.en || "" });
    }
  }

  // 1. Scan variable writers across journal_entries (+ scripted_buttons), decisions, events (+ 2-hop scripted_effects)
  const collectWrittenVars = (nodes, setOut) => {
    for (const n of nodes || []) {
      if (n.key === "set_variable" || n.key === "set_global_variable" || n.key === "change_variable" || n.key === "change_global_variable") {
        if (n.kind === "pair" && n.value) setOut.add(n.value);
        else if (n.kind === "block") {
          const np = (n.children || []).find((c) => c.kind === "pair" && c.key === "name");
          if (np?.value) setOut.add(np.value);
        }
      }
      if (n.children) collectWrittenVars(n.children, setOut);
    }
  };
  const collectReadVars = (nodes, setOut) => {
    for (const n of nodes || []) {
      if (n.kind === "pair" && (n.key === "has_variable" || n.key === "has_global_variable") && n.value) {
        if (!/_(?:ach_possible|achievement_possible|timed)$/.test(n.value)) setOut.add(n.value);
      }
      if (n.kind === "pair" && n.key === "trigger_event" && n.value && validEvents.has(n.value)) {
        const evInfo = validEvents.get(n.value);
        if (evInfo.zh && !out.zh[n.value]) out.zh[n.value] = evInfo.zh;
        if (evInfo.en && !out.en[n.value]) out.en[n.value] = evInfo.en;
      }
      if (n.kind === "block" && n.key === "trigger_event") {
        const idP = (n.children || []).find((c) => c.kind === "pair" && c.key === "id");
        if (idP?.value && validEvents.has(idP.value)) {
          const evInfo = validEvents.get(idP.value);
          if (evInfo.zh && !out.zh[idP.value]) out.zh[idP.value] = evInfo.zh;
          if (evInfo.en && !out.en[idP.value]) out.en[idP.value] = evInfo.en;
        }
      }
      if (n.children) collectReadVars(n.children, setOut);
    }
  };

  const effectWrittenVars = new Map();
  const effectCalls = new Map();
  for (const base of [gameRoot, vcRoot]) {
    walkTxtFiles(path.join(base, "common", "scripted_effects"), (full) => {
      const ast = ctx.parse(fs.readFileSync(full, "utf8").replace(/^\uFEFF/, ""));
      for (const ef of ast) {
        if (ef.kind !== "block" || !ef.key) continue;
        const vSet = effectWrittenVars.get(ef.key) || new Set();
        collectWrittenVars(ef.children, vSet);
        if (vSet.size) effectWrittenVars.set(ef.key, vSet);
        const callees = effectCalls.get(ef.key) || new Set();
        const scanCalls = (ns) => {
          for (const c of ns || []) {
            if (c.key) callees.add(c.key);
            if (c.children) scanCalls(c.children);
          }
        };
        scanCalls(ef.children);
        effectCalls.set(ef.key, callees);
      }
    });
  }
  // Propagate 1 hop of scripted_effect -> scripted_effect calls
  for (const [efKey, callees] of effectCalls.entries()) {
    for (const callee of callees) {
      if (effectWrittenVars.has(callee)) {
        const vSet = effectWrittenVars.get(efKey) || new Set();
        for (const v of effectWrittenVars.get(callee)) vSet.add(v);
        effectWrittenVars.set(efKey, vSet);
      }
    }
  }
  const collectInheritedEffectVars = (nodes, setOut) => {
    for (const n of nodes || []) {
      if (n.key && effectWrittenVars.has(n.key)) {
        for (const v of effectWrittenVars.get(n.key)) setOut.add(v);
      }
      if (n.children) collectInheritedEffectVars(n.children, setOut);
    }
  };

  const checkedVars = new Set();
  const buttonToJournals = new Map();
  const varWriters = new Map(); // varName -> { journal: Set, decision: Set, event: Set }
  const recordWriter = (v, kind, key) => {
    if (!varWriters.has(v)) varWriters.set(v, { journal: new Set(), decision: new Set(), event: new Set() });
    varWriters.get(v)[kind].add(key);
  };

  for (const base of [gameRoot, vcRoot]) {
    for (const sub of scriptDirs) {
      walkTxtFiles(path.join(base, "common", sub), (full) => {
        const ast = ctx.parse(fs.readFileSync(full, "utf8").replace(/^\uFEFF/, ""));
        collectReadVars(ast, checkedVars);
        if (sub === "journal_entries") {
          for (const je of ast) {
            if (je.kind !== "block" || !je.key || !validJournals.has(je.key)) continue;
            const vs = new Set();
            collectWrittenVars(je.children, vs);
            collectInheritedEffectVars(je.children, vs);
            for (const v of vs) recordWriter(v, "journal", je.key);
            for (const c of je.children || []) {
              if (c.kind === "pair" && c.key === "scripted_button" && c.value) {
                if (!buttonToJournals.has(c.value)) buttonToJournals.set(c.value, new Set());
                buttonToJournals.get(c.value).add(je.key);
              }
            }
          }
        } else if (sub === "decisions") {
          for (const dec of ast) {
            if (dec.kind !== "block" || !dec.key || !validDecisions.has(dec.key)) continue;
            const vs = new Set();
            collectWrittenVars(dec.children, vs);
            collectInheritedEffectVars(dec.children, vs);
            for (const v of vs) recordWriter(v, "decision", dec.key);
          }
        }
      });
    }
    walkTxtFiles(path.join(base, "common", "scripted_buttons"), (full) => {
      const ast = ctx.parse(fs.readFileSync(full, "utf8").replace(/^\uFEFF/, ""));
      collectReadVars(ast, checkedVars);
      for (const btn of ast) {
        if (btn.kind !== "block" || !btn.key || !buttonToJournals.has(btn.key)) continue;
        const vs = new Set();
        collectWrittenVars(btn.children, vs);
        collectInheritedEffectVars(btn.children, vs);
        for (const jeKey of buttonToJournals.get(btn.key)) {
          for (const v of vs) recordWriter(v, "journal", jeKey);
        }
      }
    });
    walkTxtFiles(path.join(base, "events"), (full) => {
      const ast = ctx.parse(fs.readFileSync(full, "utf8").replace(/^\uFEFF/, ""));
      collectReadVars(ast, checkedVars);
      for (const ev of ast) {
        if (ev.kind !== "block" || !ev.key || !validEvents.has(ev.key)) continue;
        const vs = new Set();
        collectWrittenVars(ev.children, vs);
        collectInheritedEffectVars(ev.children, vs);
        for (const v of vs) recordWriter(v, "event", ev.key);
      }
    });
  }

  const varSources = {};
  for (const v of [...checkedVars].sort()) {
    const w = varWriters.get(v);
    if (!w) continue;
    const picked = [];
    const jes = [...w.journal];
    const decs = [...w.decision];
    const evs = [...w.event];
    // Skip noisy generic counters shared across many unrelated files
    if (jes.length + decs.length === 0 && evs.length > 4) continue;
    if (jes.length > 4) continue;
    const setSafeCleaned = (lang, targetKey, rawVal) => {
      if (!rawVal || out[lang][targetKey]) return;
      const locMap = rawLocByLang[lang] || new Map();
      const cleanedVal = clean(rawVal, locMap, lang);
      if (cleanedVal && !isBrokenZeroArgMacroTooltip(rawVal, cleanedVal, locMap, lang)) {
        out[lang][targetKey] = cleanedVal;
      }
    };
    for (const jk of jes.slice(0, 3)) {
      picked.push(["journal", jk]);
      extraWantedJournals.add(jk);
      const jObj = validJournals.get(jk);
      setSafeCleaned("zh", jk, jObj?.locales?.zhHans?.name);
      setSafeCleaned("en", jk, jObj?.locales?.en?.name);
    }
    for (const dk of decs.slice(0, 2)) {
      picked.push(["decision", dk]);
      const dObj = validDecisions.get(dk);
      setSafeCleaned("zh", dk, dObj?.locales?.zhHans?.name);
      setSafeCleaned("en", dk, dObj?.locales?.en?.name);
    }
    if (picked.length === 0 || (picked.length === 1 && evs.length === 1)) {
      for (const ek of evs.slice(0, 2)) {
        picked.push(["event", ek]);
        const evInfo = validEvents.get(ek);
        setSafeCleaned("zh", ek, evInfo?.zh);
        setSafeCleaned("en", ek, evInfo?.en);
      }
    }
    if (picked.length) varSources[v] = picked;
  }
  out.varSources = varSources;

  // 2. Extract explicit Jomini entity references (`[GetLawType('...')]`, `$je_...$`, etc.) inside localization entries
  const MACRO_KIND_MAP = {
    LawType: "law",
    Technology: "technology",
    BuildingType: "building",
    Goods: "good",
    Ideology: "ideology",
    PopType: "popType",
    Religion: "religion",
    Culture: "culture",
    CharacterTrait: "characterTrait",
    StateRegion: "state",
    StrategicRegion: "strategicRegion",
    GeographicRegion: "geographicRegion",
    InstitutionType: "institution",
    DecreeType: "decree",
    SubjectType: "subjectType",
    DiplomaticActionType: "diplomaticAction",
    CompanyType: "company",
    Party: "party",
    StaticModifier: "modifier",
    InterestGroupVariant: "interestGroup",
  };
  const extractEntitiesFromRawLoc = (rawStr, locMap, acc, depth = 0) => {
    if (!rawStr || depth > 2) return;
    const str = String(rawStr);
    for (const m of str.matchAll(/\[Get([A-Za-z]+)\(\s*['"]([A-Za-z0-9_.\-]+)['"]/g)) {
      const kind = MACRO_KIND_MAP[m[1]];
      if (kind && m[2]) acc.set(`${kind}:${m[2]}`, [kind, m[2]]);
    }
    for (const m of str.matchAll(/\$([A-Za-z0-9_.\-]+)(?:\|[^$]*)?\$/g)) {
      const ref = m[1];
      if (validJournals.has(ref)) {
        acc.set(`journal:${ref}`, ["journal", ref]);
        extraWantedJournals.add(ref);
      } else if (validDecisions.has(ref)) {
        acc.set(`decision:${ref}`, ["decision", ref]);
      } else if (validCompanies.has(ref)) {
        acc.set(`company:${ref}`, ["company", ref]);
      } else if (validCharacters.has(ref)) {
        acc.set(`character:${ref}`, ["character", ref]);
      } else if (locMap.has(ref)) {
        extractEntitiesFromRawLoc(locMap.get(ref), locMap, acc, depth + 1);
      }
    }
  };
  const locEntities = {};
  for (const id of [...ids].sort()) {
    const acc = new Map();
    if (rawLocByLang.en?.has(id)) extractEntitiesFromRawLoc(rawLocByLang.en.get(id), rawLocByLang.en, acc);
    if (rawLocByLang.zh?.has(id)) extractEntitiesFromRawLoc(rawLocByLang.zh.get(id), rawLocByLang.zh, acc);
    if (acc.size) locEntities[id] = [...acc.values()];
  }
  out.locEntities = locEntities;

  // 3. Valid cross-chunk route sets so lazy-loaded character/journal/decision/event pills never link to 404 non-page templates
  out.validCharacters = Object.fromEntries([...validCharacters].sort().map((k) => [k, 1]));
}
// Static modifier -> icon file (timed_modifier_icons), for every modifier used by companies / parties / law amendments.
const modifierIcons = {};
{
  const iconByModifier = {};
  for (const base of [gameRoot, vcRoot]) {
    const dir = path.join(base, "common", "static_modifiers");
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      const text = fs.readFileSync(path.join(dir, f), "utf8");
      for (const m of text.matchAll(/^([A-Za-z0-9_]+)\s*=\s*\{\s*\r?\n(?:\s*#[^\n]*\n)*\s*icon\s*=\s*"?[^"\r\n]*\/(modifier_[a-z_]+)\.dds"?/gm)) iconByModifier[m[1]] = m[2];
    }
  }
  const used = new Set();
  const scan = (text) => {
    const raw = String(text || "");
    for (const m of raw.matchAll(/(?:has_modifier|add_modifier|remove_modifier|add_enactment_modifier)\s*=\s*(\w+)/g)) used.add(m[1]);
    for (const m of raw.matchAll(/(?:add_modifier|add_enactment_modifier)\s*=\s*\{[^}]*\bname\s*=\s*(\w+)/g)) used.add(m[1]);
    for (const m of raw.matchAll(/scaling_modifiers_while_active\s*=\s*\{[^}]*\bmodifier\s*=\s*(\w+)/g)) used.add(m[1]);
    for (const m of raw.matchAll(/modifiers_while_active\s*=\s*\{([^}]*)\}/g)) {
      for (const tok of m[1].split(/\s+/)) if (/^[A-Za-z0-9_]+$/.test(tok)) used.add(tok);
    }
  };
  for (const base of [gameRoot, vcRoot]) {
    for (const sub of scriptDirs) {
      walkTxtFiles(path.join(base, "common", sub), (full) => scan(fs.readFileSync(full, "utf8")));
    }
    walkTxtFiles(path.join(base, "events"), (full) => scan(fs.readFileSync(full, "utf8")));
  }
  for (const file of companyFiles) {
    if (!fs.existsSync(file)) continue;
    const w = {};
    vm.runInNewContext(fs.readFileSync(file, "utf8"), { window: w });
    for (const c of w.VIC3_DATA_CHUNK.companies) for (const k of ["possible_raw", "potential_raw", "attainable_raw", "prestige_goods_trigger_raw"]) scan(c[k]);
  }
  for (const key of [...used].sort()) if (iconByModifier[key]) modifierIcons[key] = iconByModifier[key];
}
// Journal entries named by has_journal_entry / custom_tooltip texts -> their own `icon` (as a site asset path).
const journalIcons = {};
{
  const mainRoot = fs.existsSync(path.resolve(root, "../../site/assets")) ? path.resolve(root, "../..") : root;
  const dataFile = [
    path.join(root, "site/versions/1.15.3/data-content.js"),
    path.join(mainRoot, "site/versions/1.15.3/data-content.js"),
    path.join(root, "site/versions/1.15.1/data-content.js"),
  ].find((p) => fs.existsSync(p));
  const w = {};
  if (dataFile) vm.runInNewContext(fs.readFileSync(dataFile, "utf8"), { window: w });
  const entries = new Map([...validJournals.entries()]);
  for (const j of (w.VIC3_DATA_CHUNK?.journalEntries || [])) entries.set(j.script_key || j.id, j);
  const wanted = new Set(["je_meiji_restoration", ...extraWantedJournals]);
  const scanJe = (text) => {
    const str = String(text || "");
    for (const m of str.matchAll(/(?:has_journal_entry|is_involved_in_journal_entry)\s*=\s*(\w+)/g)) wanted.add(m[1]);
    for (const m of str.matchAll(/add_journal_entry\s*=\s*\{[^}]*\btype\s*=\s*(\w+)/g)) wanted.add(m[1]);
    for (const m of str.matchAll(/\bje:([A-Za-z0-9_]+)/g)) wanted.add(m[1]);
  };
  for (const base of [gameRoot, vcRoot]) {
    for (const sub of scriptDirs) {
      walkTxtFiles(path.join(base, "common", sub), (full) => scanJe(fs.readFileSync(full, "utf8")));
    }
    walkTxtFiles(path.join(base, "events"), (full) => scanJe(fs.readFileSync(full, "utf8")));
  }
  for (const file of companyFiles) {
    if (!fs.existsSync(file)) continue;
    const cw = {};
    vm.runInNewContext(fs.readFileSync(file, "utf8"), { window: cw });
    for (const c of cw.VIC3_DATA_CHUNK.companies) for (const k of ["possible_raw", "potential_raw", "attainable_raw"]) scanJe(c[k]);
  }
  for (const key of [...wanted].sort()) {
    const icon = String(entries.get(key)?.icon || "").replace(/^gfx\/interface\/icons\//, "").replace(/\.dds$/i, "");
    const relIcon = `site/assets/event-icons/${icon}.webp`;
    if (icon && (fs.existsSync(path.join(root, relIcon)) || fs.existsSync(path.join(mainRoot, relIcon)))) {
      journalIcons[key] = `assets/event-icons/${icon}.webp`;
    }
  }
}
const toCrlf = (s) => String(s).replace(/\r?\n/g, "\r\n");
fs.writeFileSync(
  path.join(root, "site/app/paradox-script-modifier-icons.js"),
  toCrlf(`// Generated by scripts/build_pdx_script_localization.mjs — asset tables for the trigger interpreter. Do not edit by hand.\nwindow.PDX_MODIFIER_ICONS = ${JSON.stringify(modifierIcons)}; // static modifier key -> assets/modifier-icons/<name>.png\nwindow.PDX_JOURNAL_ICONS = ${JSON.stringify(journalIcons)}; // journal entry key -> site asset path\n`),
);

const pdxLocDir = path.join(root, "site/app/pdx-loc");
fs.mkdirSync(pdxLocDir, { recursive: true });

// 1. Shared structural metadata (`pdx-loc.meta.json`), fetched once on demand
const sharedMeta = {
  dynamicTooltips: out.dynamicTooltips,
  scriptedTriggers: out.scriptedTriggers,
  scriptedEffects: out.scriptedEffects,
  varSources: out.varSources || {},
  locEntities: out.locEntities || {},
  validCharacters: out.validCharacters || {},
};
fs.writeFileSync(path.join(pdxLocDir, "pdx-loc.meta.json"), JSON.stringify(sharedMeta), "utf8");

// 2. Per-locale lazy JSON bundles (`pdx-loc.<lang>.json`) for all 12 locales
const tradOverrides = loadModTradOverrides([vcRoot]);
const zhHantOut = {};
for (const [k, v] of Object.entries(out.zh)) {
  zhHantOut[k] = toZhHant(v, { key: k, mode: "game", overrides: tradOverrides });
}

const perLocaleCounts = {};
const writeLocaleJson = (code, dict) => {
  const filePath = path.join(pdxLocDir, `pdx-loc.${code}.json`);
  const text = JSON.stringify(dict);
  fs.writeFileSync(filePath, text, "utf8");
  perLocaleCounts[code] = {
    keys: Object.keys(dict).length,
    sizeKB: Number((Buffer.byteLength(text, "utf8") / 1024).toFixed(1)),
  };
};

writeLocaleJson("zh-Hans", out.zh);
writeLocaleJson("zh-Hant", zhHantOut);
writeLocaleJson("en", out.en);

const sortedIds = [...ids].sort();
for (const cfg of LOCALE_LIST) {
  if (cfg.code === "zh-Hans" || cfg.code === "zh-Hant" || cfg.code === "en") continue;
  const locMap = loadLocFromDirName(cfg.vic3Dir, false);
  const dict = {};
  for (const id of sortedIds) {
    if (locMap.has(id)) {
      const cleaned = clean(locMap.get(id), locMap, "en");
      if (cleaned && !/\$[A-Za-z0-9_]+\$/.test(cleaned)) dict[id] = cleaned;
    }
    const ttKey = `${id}_tt`;
    if (!ids.has(ttKey) && locMap.has(ttKey)) {
      const rawTt = locMap.get(ttKey);
      const cleanedTt = clean(rawTt, locMap, "en");
      if (
        cleanedTt &&
        cleanedTt.length <= 420 &&
        !/\$[A-Za-z0-9_]+\$/.test(cleanedTt) &&
        !isBrokenZeroArgMacroTooltip(rawTt, cleanedTt, locMap, "en")
      ) {
        dict[ttKey] = cleanedTt;
      }
    }
  }
  for (const [aliasTtKey, srcTtKey] of macroTooltipAliases.entries()) {
    const rawSrc = locMap.get(srcTtKey) || "";
    const cleanedSrc = dict[srcTtKey] || "";
    if (
      !dict[aliasTtKey] &&
      cleanedSrc &&
      cleanedSrc.length <= 460 &&
      !isBrokenZeroArgMacroTooltip(rawSrc, cleanedSrc, locMap, "en")
    ) {
      dict[aliasTtKey] = cleanedSrc;
    }
  }
  writeLocaleJson(cfg.code, dict);
}

if (WRITE_LEGACY_BUNDLE) {
  const target = path.join(root, "site/app/paradox-script-localization.js");
  fs.writeFileSync(
    target,
    toCrlf(`// Generated by scripts/build_pdx_script_localization.mjs — official zh/en text for script ids. Do not edit by hand.\nwindow.PDX_SCRIPT_LOC = ${JSON.stringify(out)};\n`),
  );
}
console.log(
  JSON.stringify(
    {
      ids: ids.size,
      modIcons: Object.keys(modifierIcons).length,
      jeIcons: Object.keys(journalIcons).length,
      metaSizeKB: Number((fs.statSync(path.join(pdxLocDir, "pdx-loc.meta.json")).size / 1024).toFixed(1)),
      perLocale: perLocaleCounts,
    },
    null,
    2,
  ),
);
