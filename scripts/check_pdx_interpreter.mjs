// Full-corpus check for site/app/paradox-script-interpreter.js:
//  - every company trigger (vanilla 1.15.1 + VC) and every party script section parses and renders (zh + en)
//  - no AST node is silently swallowed (every node is either consumed by a rule or deliberately covered by a tooltip)
//  - key flattening sentences stay correct
// Usage: node scripts/check_pdx_interpreter.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const gameRoot = process.env.VIC3_GAME_ROOT || "D:/SteamLibrary/steamapps/common/Victoria 3/game";
const vcRoot = process.env.VICTORIAN_CENTURY_MOD_ROOT || "D:/SteamLibrary/steamapps/workshop/content/529340/3219394272";

const sandbox = { window: {}, console, localeRuntime: { current: "zh-Hans" }, t: (k, fb) => (typeof fb === "string" ? fb : k) };
sandbox.globalThis = sandbox;
const ctx = vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, "site/app/paradox-script-localization.js"), "utf8"), ctx);
vm.runInContext(`${fs.readFileSync(path.join(root, "site/app/paradox-script-interpreter.js"), "utf8")}
this.api = { parseParadoxScript, pdxAnalyzeScript, pdxCollectUnused, renderParadoxWeightPlainHtml, renderParadoxNameVariantsHtml, renderParadoxConditionCardHtml, interpretParadoxScriptHtml, renderCompanyConditionInterpreterHtml, pdxMarkAll };`, ctx);
const api = ctx.api;
const setLang = (lang) => { ctx.localeRuntime.current = lang; };
sandbox.window.PDX_SCRIPT_LOC = sandbox.PDX_SCRIPT_LOC = sandbox.window.PDX_SCRIPT_LOC;

const failures = [];
let rendered = 0;
function fail(where, message) { failures.push(`${where}: ${message}`); }

function loadCompanies(file) {
  const w = {};
  vm.runInNewContext(fs.readFileSync(file, "utf8"), { window: w });
  return w.VIC3_DATA_CHUNK.companies;
}
const mainRepoRoot = fs.existsSync(path.resolve(root, "../../site/versions/1.15.2/data-companies.js"))
  ? path.resolve(root, "../..")
  : root;
const companySets = [
  ["vanilla", loadCompanies(path.join(root, "site/versions/1.15.1/data-companies.js"))],
  ...(fs.existsSync(path.join(mainRepoRoot, "site/versions/1.15.2/data-companies.js"))
    ? [["vanilla-1.15.2", loadCompanies(path.join(mainRepoRoot, "site/versions/1.15.2/data-companies.js"))]]
    : []),
  ["vc", loadCompanies(path.join(mainRepoRoot, "Victorian Century Database/data-companies.js"))],
];

// swallowed = unused node that is not inside a node already covered by a custom_tooltip text
function swallowed(ast) {
  return api.pdxCollectUnused(ast);
}

let companyCount = 0;
for (const lang of ["zh-Hans", "en"]) {
  setLang(lang);
  for (const [setName, companies] of companySets) {
    for (const company of companies) {
      if (lang === "zh-Hans") companyCount += 1;
      for (const field of ["possible_raw", "potential_raw", "attainable_raw", "prestige_goods_trigger_raw"]) {
        const raw = company[field];
        if (!raw || !String(raw).trim()) continue;
        const where = `${setName}/${company.key}/${field}/${lang}`;
        try {
          const { ast, items } = api.pdxAnalyzeScript(raw, { company, scope: "country" });
          rendered += 1;
          const lost = swallowed(ast);
          if (lost.length) fail(where, `swallowed ${lost.map((n) => n.key || n.value).join(",")}`);
          const html = api.interpretParadoxScriptHtml(raw, company);
          if (/undefined|\[object/.test(html)) fail(where, "undefined/[object] in output");
        } catch (error) {
          fail(where, `threw ${error.message}`);
        }
      }
      try { api.renderCompanyConditionInterpreterHtml(company); } catch (e) { fail(`${company.key}/card/${lang}`, `threw ${e.message}`); }
    }
  }
}

// parties
const partyFiles = [];
for (const base of [gameRoot, vcRoot]) {
  const dir = path.join(base, "common", "parties");
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".txt"))) partyFiles.push([base === gameRoot ? "vanilla" : "vc", path.join(dir, f)]);
}
const lhs = new Set();
let partyCount = 0;
for (const lang of ["zh-Hans", "en"]) {
  setLang(lang);
  for (const [setName, file] of partyFiles) {
    const top = api.parseParadoxScript(fs.readFileSync(file, "utf8"));
    for (const party of top) {
      if (lang === "zh-Hans") partyCount += 1;
      for (const sec of party.children || []) {
        if (!["name", "valid_for_country", "available_for_interest_group", "join_weight"].includes(sec.key)) continue;
        const where = `${setName}/${party.key}/${sec.key}/${lang}`;
        const raw = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).slice(sec.line - 1, sec.endLine).join("\n");
        try {
          let ast;
          if (sec.key === "join_weight") {
            let wAst = null;
            const html = api.renderParadoxWeightPlainHtml(raw, { scope: "ig", onAst: (a) => { wAst = a; } });
            if (/undefined|\[object/.test(html)) fail(where, "undefined/[object] in weight output");
            if (html.length < 40) fail(where, "weight output empty");
            const lostW = swallowed(wAst || []);
            if (lostW.length) fail(where, `swallowed ${lostW.map((n) => n.key || n.value).join(",")}`);
          } else if (sec.key === "name") {
            let nAst = null;
            const html = api.renderParadoxNameVariantsHtml({ title: "name", raw, scope: "country", onAst: (a) => { nAst = a; } });
            if (!html) fail(where, "empty name output");
            const lostN = swallowed(nAst || []);
            if (lostN.length) fail(where, `swallowed ${lostN.map((n) => n.key || n.value).join(",")}`);
          } else {
            const { ast: a, items } = api.pdxAnalyzeScript(raw, { scope: sec.key === "valid_for_country" ? "country" : "ig", unwrap: sec.key });
            const lost = swallowed(a);
            if (lost.length) fail(where, `swallowed ${lost.map((n) => n.key || n.value).join(",")}`);
          }
        } catch (error) {
          fail(where, `threw ${error.message}`);
        }
      }
    }
  }
}

// weight-renderer swallow check: walk the AST after rendering
{
  setLang("zh-Hans");
  const probeSrc = `join_weight = { value = { value = -5 desc = "base_value" } if = { limit = { has_ideology = ideology:ideology_communist } add = { value = 50 desc = "from_communist_ig" } } }`;
  const html = api.renderParadoxWeightPlainHtml(probeSrc, { scope: "ig" });
  assert.match(html, /共产主义意识形态/);
  assert.match(html, /基础值/);
}

// flattening spot checks
function plain(raw, company) { return api.interpretParadoxScriptHtml(raw, company).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(); }
setLang("zh-Hans");
const sulphur = companySets[0][1].find((c) => c.key === "company_anglo_sicilian_sulphur_company");
if (sulphur) {
  const text = ["possible_raw", "attainable_raw", "potential_raw"].map((f) => plain(sulphur[f], sulphur)).join(" | ");
  assert.doesNotMatch(text, /本国拥有任意一个州满足/, "s: scope must not be mislabeled");
  assert.match(text, /拥有任意地区|拥有.*地区/, "STATE scope should flatten to 'owns any state'");
  assert.match(text, /已整合/, "is_incorporated inside has_building_levels_in_state_region must be rendered");
  assert.match(text, /未与.*处于战争状态/, "NOT c:GBR has_war_with root should flatten to a single negative sentence");
  console.log("sulphur:", text);
}
// exact sentences the user signed off on (entity names are absent in this bare vm, so compare with names stripped)
{
  setLang("zh-Hans");
  const get = (key) => companySets.flatMap(([, list]) => list).find((c) => c.key === key);
  // names come from PDX_SCRIPT_LOC for translated state regions, or fall back to "STATE ..." in this bare vm
  const zhStateNames = Object.entries(sandbox.PDX_SCRIPT_LOC?.zh || {})
    .filter(([k, v]) => k.startsWith("STATE_") && v)
    .map(([, v]) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .sort((a, b) => b.length - a.length);
  const stateMaskRe = new RegExp(`(?<=^| )(?:STATE(?: [A-Z]+)+|${zhStateNames.join("|")})(?= |$)`, "g");
  const norm = (s) => s.replace(stateMaskRe, "[地域]").replace(/\s+/g, " ").trim();
  const expect = (company, field, pattern, why) => {
    const text = norm(plain(get(company)[field], get(company)));
    assert.match(text, pattern, `${company}.${field}: ${why}\n  got: ${text}`);
  };
  expect("company_allatini_mills", "possible_raw", /\[地域\] 已整合，并在 \[地域\] 拥有至少 5 级的/, "incorporated + at-least-5-levels folded into one sentence");
  expect("company_anglo_sicilian_sulphur_company", "attainable_raw", /^本国在 \[地域\] 拥有任意地区$/, "s:STATE any_scope_state owner=root");
  expect("company_prussian_state_railways", "possible_raw", /地理区域内，本国至少 3 个已整合地区有至少 5 级的/, "geographic region + count + incorporated flattened");
  expect("company_mantetsu", "possible_raw", /已完成日志条目/, "journal tooltip");
  expect("company_tashkent_railroad", "possible_raw", /\[地域\] 已整合，并在 \[地域\] 拥有至少 5 级的/, "custom_tooltip(level>=5) unwrapped into the building sentence");
  const levelHtml = api.interpretParadoxScriptHtml(get("company_secn").possible_raw, get("company_secn"));
  assert.match(levelHtml, /pdx-num-special">3</, "level 3 must be underlined");
  const plain5 = api.interpretParadoxScriptHtml(get("company_allatini_mills").possible_raw, get("company_allatini_mills"));
  assert.doesNotMatch(plain5, /pdx-num-special">5</, "the usual level 5 must not be underlined");
  const bareEn = (() => { setLang("en"); const t2 = plain(get("company_allatini_mills").possible_raw, get("company_allatini_mills")); setLang("zh-Hans"); return t2; })();
  assert.match(bareEn, /is incorporated, and this country has, in .*at least level 5/, "english folds the same way");
  // operators and counts must never be lost or inverted (review round 2)
  const mask = (s) => plain(s).replace(stateMaskRe, "[地域]");
  const building = "is_building_type = building_iron_mine";
  assert.match(mask(`any_scope_state = { any_scope_building = { ${building} level != 5 } count >= 3 }`), /至少 3 个地区有等级不为 5 的/, "level != keeps its meaning");
  assert.match(mask(`any_scope_state = { any_scope_building = { ${building} level = 1 } }`), /任一地区有 铁矿$/, "level 1 reads as plain 'has'");
  assert.match(mask(`any_scope_state = { state_region = s:STATE_A count >= 3 any_scope_building = { ${building} level >= 5 } }`), /\[地域\] 地域内，本国至少 3 个地区有至少 5 级的/, "a counted single region keeps its count");
  assert.match(mask("any_scope_state = { is_incorporated != yes }"), /未整合/, "is_incorporated != yes means unincorporated");
  assert.match(mask("any_scope_state = { custom_tooltip = { text = has_at_least_5_levels_of_railway_tt any_scope_building = { is_building_type = building_railway level >= 3 } } }"), /至少 3 级的/, "tooltip with a different real level keeps the real level");
  assert.match(mask(`country_has_building_type_levels = { target = building_iron_mine value != 5 }`), /不等于 5 级/, "nationwide != keeps its meaning");
  // interest wording: official concept is “利益”
  assert.match(plain("{ has_interest_marker_in_region = sr:region_balkans }"), /拥有利益/, "interest wording");
  assert.doesNotMatch(plain("{ has_interest_marker_in_region = sr:region_balkans }"), /声明/, "no invented '声明'");

  // round 3 user-confirmed flattening rules
  expect("company_bombay_burmah_trading_corporation", "possible_raw", /\[地域\] 已整合.*从拥有全部或部分 \[地域\] 地域的国家或其最高宗主国获得了.*本国至少 2 个有 .* 特质的地区有至少 5 级的/, "Bombay Burmah treaty + trait flattening");
  expect("company_nhm", "possible_raw", /在 \[地域\] 拥有至少 5 级的 .* \/ .* \/ .* 在 \[地域\] 地域拥有地区，或与在 \[地域\] 地域拥有地区的国家关系不小于 20（善意） 存在具有 .* 特质的主流文化/, "NHM slash buildings + Holland cordial relations + Dutch language trait");
  assert.doesNotMatch(plain(get("company_nhm").possible_raw, get("company_nhm")), /之一/, "building slash list must omit redundant '之一'");
  expect("company_ralli_brothers", "possible_raw", /\[地域\] 或 \[地域\] 已整合 .* 地理区域内，本国至少 4 个地区有至少 5 级的 .* \/ /, "Ralli Brothers incorporated OR + outer building OR");
  expect("company_ynchausti_y_compania", "possible_raw", /^\[地域\] 和 \[地域\] 分别有至少 5 级的 .* \/ .* \/ /, "Ynchausti pigeonhole 'each have'");
  expect("company_lanfang_kongsi", "possible_raw", /基础文化接纳度不低于 二等公民（60）/, "Lanfang acceptance_status_4 translated");
  expect("company_getzner_mutter", "possible_raw", /拥有 发电厂 与 至少 5 级的 纺织厂/, "unleveled building placed before leveled building to avoid ambiguity");
  expect("company_russian_american_company", "possible_raw", /^本国 \/ 本国的附属国 \/ 本国附属国的附属国 在 .* 战略区域 任意地区有至少 5 级的 .* \/ .* \/ /, "Russian-American subject chain");
  expect("company_national_iranian_oil", "possible_raw", /本国主流文化不含 .*，且不与主流文化包含 .* 的国家结盟 当前未成立 /, "National Iranian Oil ally NOR + unestablished company");
  expect("company_anglo_persian_oil", "possible_raw", /本国或任一盟友的主流文化包含 .* 当前未成立 /, "Anglo-Persian Oil ally OR + unestablished company");
  const vcMassey = companySets.find(([n]) => n === "vc")[1].find((c) => c.key === "company_massey_harris");
  assert.match(norm(plain(vcMassey.possible_raw, vcMassey)), /本国在 \[地域\] 持有至少 5 级的 动力机械厂$/, "VC Massey-Harris country-held building");
  const vcAllatini = companySets.find(([n]) => n === "vc")[1].find((c) => c.key === "company_allatini_mills");
  assert.equal((norm(plain(vcAllatini.possible_raw, vcAllatini)).match(/已整合/g) || []).length, 1, "VC duplicate incorporated check deduplicated");
  const vcKaiping = companySets.find(([n]) => n === "vc")[1].find((c) => c.key === "company_kaiping_mining");
  assert.match(norm(plain(vcKaiping.possible_raw, vcKaiping)), /若 GBR 存在：其与本国关系不小于 20\s*，且与 CHI 存在包含条款 .* 的外交条约 （注：\s*GBR 不存在时此项直接成立）/, "VC Kaiping Mining Option A flattened trigger_if in OR");

  // round 3 independent-review edge-case regressions
  assert.doesNotMatch(mask("any_state = { state_region = s:STATE_SUEZ any_scope_building = { is_building_type = building_suez_canal level >= 1 } }"), /本国/, "global any_state without levels_owned_by_country must not claim root ownership");
  assert.match(mask("any_state = { state_region = s:STATE_ONTARIO is_coastal = yes }"), /\[地域\].*沿海/, "global any_state must preserve state_region");
  assert.match(mask("any_scope_state = { state_region = s:STATE_MACEDONIA is_incorporated = yes is_coastal = no }"), /内陆/, "is_coastal = no must not be erased by pureIncorporatedRegion");
  const notLeak = mask("any_scope_state = { state_region = s:STATE_MACEDONIA is_incorporated = yes } NOT = { any_scope_state = { state_region = s:STATE_MACEDONIA is_incorporated = yes any_scope_building = { is_building_type = building_wheat_farm level >= 5 } } }");
  assert.equal((notLeak.match(/已整合/g) || []).length >= 2, true, "NOT block must never deduplicate a positive incorporated check");
  const mixedBld = mask("any_scope_state = { any_scope_building = { is_building_type = building_iron_mine level >= 5 } any_scope_building = { is_building_type = building_coal_mine cash_reserves > 0 } }");
  assert.match(mixedBld, /铁矿.*煤矿/, "failing sibling building block must not erase simple sibling's building type");
  const ufZhHtml = api.interpretParadoxScriptHtml(get("company_united_fruit").possible_raw, get("company_united_fruit"));
  assert.match(ufZhHtml, /#\/geographic-region\/geographic_region_latin_america/, "United Fruit links geographic_region_latin_america");
  expect("company_united_fruit", "possible_raw", /本国在 .* 地理区域内任一地区持有至少 5 级的 香蕉种植园/, "United Fruit Latin America pill + hold phrasing");
  const dupPigeon = mask("any_scope_state = { OR = { state_region = s:STATE_LUZON state_region = s:STATE_LUZON state_region = s:STATE_VISAYAS } count = 2 any_scope_building = { is_building_type = building_iron_mine level >= 5 } }");
  assert.equal((dupPigeon.match(/\[地域\]/g) || []).length, 2, "duplicate state_region in OR deduplicated cleanly in pigeonhole output: " + dupPigeon);
  setLang("en");
  const cfrEn = plain(get("company_cfr").possible_raw, get("company_cfr"));
  assert.match(cfrEn, /states of this country that are .* homelands have/, "English plural homeland agreement + word order");
  const ufEn = plain(get("company_united_fruit").possible_raw, get("company_united_fruit"));
  assert.match(ufEn, /This country holds at least level 5 Banana Plantations in any state in the .* geographic region/, "English United Fruit geographic region phrasing");
  const vcBudapest = companySets.find(([n]) => n === "vc")[1].find((c) => c.key === "company_elso_budapesti_gozmalom");
  assert.match(plain(vcBudapest.possible_raw, vcBudapest), /at least level 5 country-held/, "English puts level before country-held");
  const lanfangEn = plain(get("company_lanfang_kongsi").possible_raw, get("company_lanfang_kongsi"));
  assert.match(lanfangEn, /Second-class Citizen \(60\)/, "English uses ASCII parentheses");
  setLang("zh-Hans");
}

const flat = plain(`{ NOR = { has_ideology = ideology:ideology_a has_ideology = ideology:ideology_b has_ideology = ideology:ideology_c } }`);
assert.match(flat, /意识形态不是.*中的任何一个/, "NOR of has_ideology must merge into one flow: " + flat);
assert.equal(((flat.match(/意识形态/g)) || []).length, 1, "merged flow should state 'ideology' once");

console.log(`companies=${companyCount} (zh+en renders, ${rendered} sections) parties=${partyCount} files=${partyFiles.length}`);
if (failures.length) {
  console.error(`FAILURES (${failures.length}):\n${failures.slice(0, 60).join("\n")}`);
  process.exit(1);
}
console.log("check_pdx_interpreter: ok");
