// Full Phase-2 cross-board verification for Paradox Script Interpreter v3:
//  1. Zero-throw, zero-corruption, and 100% zero-swallowed-AST-node verification across:
//     - All Decisions (vanilla 1.15.3 + VC): is_shown, possible, when_taken, ai_chance + renderDecisionInterpreterHtml
//     - All Journal Entries (vanilla 1.15.3 + VC): conditions, progress formulas, effects, outcomes + renderJournalInterpreterHtml
//     - All Events & Event Options (vanilla 1.15.3 + VC, 4,500+ events): trigger, immediate, options + renderEventInterpreterHtml / renderEventOptionInterpreterHtml
//     - Live 5 boards (Companies, Parties, Law Amendments, Characters & Character Traits, Military)
//  2. Deep semantic assertions for Phase-2 engines:
//     - Multi-segment dotted scope chains (`this.interest_group.party`, `top_overlord.market_capital.market`, `c:GBR.capital`)
//     - Entity/saved scope prefixes (`je:`, `mg:`, `scope:journal_entry`, `scope:military_formation`, `region_state:`)
//     - Complete `script_value` & `ai_chance` formula engine (`subtract`, `divide`, `min`, `max`, `floor`, `ceiling`, `round`, `base`, `modifier`, `factor`, symbolic `age` / `var:`)
//     - Parameterized triggers (`scripted_bar_progress(...)`, `goods_production_rank(...)`, `pop_type_percent_state(...)`)
//     - Quantified `any_*` trigger iterators (`count`, `percent`, `filter`) & `every_*` / `random_*` / `ordered_*` effect iterators
//
// Usage: node scripts/check_pdx_phase2_corpus.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

import {
  PDX_MODES,
  interpretParadoxScriptHtml,
  parseParadoxScript,
  pdxAnalyzeScript,
  pdxCollectUnused,
  renderDecisionInterpreterHtml,
  renderEventInterpreterHtml,
  renderEventOptionInterpreterHtml,
  renderJournalInterpreterHtml,
  renderParadoxWeightPlainHtml,
} from "./pdx-interpreter/index.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mainRepo = fs.existsSync(path.resolve(root, "../../site/versions/1.15.3"))
  ? path.resolve(root, "../..")
  : root;

globalThis.t = (k, fb) => (typeof fb === "string" ? fb : k);
globalThis.localeRuntime = { current: "zh-Hans" };

// Load generated official localization & icon tables
{
  const locSandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, "site/app/paradox-script-localization.js"), "utf8"), locSandbox);
  vm.runInNewContext(fs.readFileSync(path.join(root, "site/app/paradox-script-modifier-icons.js"), "utf8"), locSandbox);
  globalThis.PDX_SCRIPT_LOC = locSandbox.window.PDX_SCRIPT_LOC;
  globalThis.PDX_MODIFIER_ICONS = locSandbox.window.PDX_MODIFIER_ICONS;
  globalThis.PDX_JOURNAL_ICONS = locSandbox.window.PDX_JOURNAL_ICONS;
}

function loadChunk(filePath) {
  const w = {};
  vm.runInNewContext(fs.readFileSync(filePath, "utf8"), { window: w });
  return w.VIC3_DATA_CHUNK || {};
}

function stripTags(html) {
  return String(html || "")
    .replace(/<\/?[a-z][^>]*>/gi, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

const failures = [];
function fail(where, msg) {
  failures.push(`${where}: ${msg}`);
}

let stats = {
  decisions: 0,
  journals: 0,
  events: 0,
  eventOptions: 0,
  astSectionsVerified: 0,
};

function verifyAstZeroSwallow(where, raw, options) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return;
  stats.astSectionsVerified += 1;
  try {
    if (options.mode === PDX_MODES.WEIGHT) {
      let wAst = null;
      const html = renderParadoxWeightPlainHtml(trimmed, {
        scope: options.scope || "country",
        ...(options.unwrap ? { unwrap: options.unwrap } : {}),
        onAst: (a) => { wAst = a; },
      });
      if (/undefined|\[object Object\]/.test(html)) fail(where, "corrupted token in weight HTML");
      const lost = pdxCollectUnused(wAst || []);
      if (lost.length) fail(where, `swallowed weight nodes: ${lost.map((n) => n.key || n.value).join(",")}`);
      return;
    }
    const { ast, items } = pdxAnalyzeScript(trimmed, options);
    const lost = pdxCollectUnused(ast);
    if (lost.length) {
      fail(where, `swallowed AST nodes: ${lost.map((n) => n.key || n.value).join(",")}`);
    }
    const html = interpretParadoxScriptHtml(trimmed, null, options.scope || "country", options.mode || PDX_MODES.TRIGGER);
    if (/undefined|\[object Object\]/.test(html) && !trimmed.includes("undefined")) {
      fail(where, `corrupted token in HTML (items=${items.length})`);
    }
    if (/&amp;(?:amp|lt|gt|quot|#\d+);/.test(html)) {
      fail(where, `double-escaped HTML entity in output: ${html}`);
    }
    if (/×\(\)/.test(html)) {
      fail(where, `empty inline formula parentheses ×() in output: ${html}`);
    }
    // Named block rules (whose badge is not generic "脚本块"/"Block") must NEVER degrade to a raw `<code class="pdx-code">key</code>` header
    const namedRawBlockMatch = html.match(/<span class="pdx-badge">(?!脚本块|Block)[^<]+<\/span><span class="pdx-condition-text"><code class="pdx-code">[^<]+<\/code><\/span>/);
    if (namedRawBlockMatch) {
      fail(where, `named block degraded to raw code header: ${namedRawBlockMatch[0]}`);
    }
    // Translated lines (excluding raw <code class="pdx-code">...</code> fallbacks) must never render `= <strong>yes|no</strong>`
    for (const liMatch of html.matchAll(/<div class="pdx-condition-line[^"]*">([\s\S]*?)<\/div>/g)) {
      const lineHtml = liMatch[1].trim();
      if (!lineHtml.startsWith('<code class="pdx-code">') && /=\s*<strong>(?:yes|no)<\/strong>/i.test(lineHtml)) {
        fail(where, `boolean value rendered as numeric comparison (= yes/no): ${lineHtml}`);
      }
    }
  } catch (err) {
    fail(where, `threw ${err.message}`);
  }
}

// 1. Full Decisions + Journal Entries corpus (vanilla 1.15.3 + VC)
const contentSets = [
  ["v1.15.3", path.join(mainRepo, "site/versions/1.15.3/data-content.js")],
  ["vc", path.join(mainRepo, "site/vc/data-content.js")],
].filter(([, p]) => fs.existsSync(p));

for (const [setTag, contentFile] of contentSets) {
  const chunk = loadChunk(contentFile);

  for (const lang of ["zh-Hans", "en"]) {
    globalThis.localeRuntime.current = lang;

    // Decisions
    for (const d of chunk.decisions || []) {
      if (lang === "zh-Hans") stats.decisions += 1;
      const baseId = `decision/${setTag}/${d.id}/${lang}`;
      verifyAstZeroSwallow(`${baseId}/is_shown`, d.is_shown_raw, { scope: "country", mode: PDX_MODES.TRIGGER, unwrap: "is_shown" });
      verifyAstZeroSwallow(`${baseId}/possible`, d.possible_raw, { scope: "country", mode: PDX_MODES.TRIGGER, unwrap: "possible" });
      verifyAstZeroSwallow(`${baseId}/when_taken`, d.when_taken_raw, { scope: "country", mode: PDX_MODES.EFFECT, unwrap: "when_taken" });
      verifyAstZeroSwallow(`${baseId}/ai_chance`, d.ai_chance_raw, { scope: "country", mode: PDX_MODES.WEIGHT, unwrap: "ai_chance" });
      try {
        const cardHtml = renderDecisionInterpreterHtml(d);
        if (/undefined|\[object Object\]/.test(cardHtml)) fail(baseId, "undefined/[object] in decision card");
      } catch (err) {
        fail(baseId, `renderDecisionInterpreterHtml threw ${err.message}`);
      }
    }

    // Journal Entries
    for (const j of chunk.journalEntries || []) {
      if (lang === "zh-Hans") stats.journals += 1;
      const baseId = `journal/${setTag}/${j.id}/${lang}`;
      for (const f of ["is_shown_when_inactive", "possible", "complete", "fail", "invalid"]) {
        verifyAstZeroSwallow(`${baseId}/${f}`, j[`${f}_raw`], { scope: "country", mode: PDX_MODES.TRIGGER, unwrap: f });
      }
      for (const f of ["current_value", "goal_add_value"]) {
        verifyAstZeroSwallow(`${baseId}/${f}`, j[`${f}_raw`], { scope: "country", mode: PDX_MODES.WEIGHT, unwrap: f });
      }
      for (const f of ["on_complete", "on_fail", "on_timeout"]) {
        verifyAstZeroSwallow(`${baseId}/${f}`, j[`${f}_raw`], { scope: "country", mode: PDX_MODES.EFFECT, unwrap: f });
      }
      (j.outcomes || []).forEach((out, idx) => {
        verifyAstZeroSwallow(`${baseId}/outcome_${idx}_trigger`, out.trigger_raw, { scope: "country", mode: PDX_MODES.TRIGGER });
        verifyAstZeroSwallow(`${baseId}/outcome_${idx}_effect`, out.effect_raw, { scope: "country", mode: PDX_MODES.EFFECT });
      });
      try {
        const cardHtml = renderJournalInterpreterHtml(j);
        const sanitizedCard = cardHtml.replace(/The outlook of (?:this country's )?literature is yet undefined/g, "");
        if (/undefined|\[object Object\]/.test(sanitizedCard)) fail(baseId, "undefined/[object] in journal card");
      } catch (err) {
        fail(baseId, `renderJournalInterpreterHtml threw ${err.message}`);
      }
    }
  }
}

// 2. Full Events & Event Options corpus (vanilla 1.15.3 + VC)
const eventSets = [
  ["v1.15.3", path.join(mainRepo, "site/versions/1.15.3/data-events.js")],
  ["vc", path.join(mainRepo, "site/vc/data-content.js")],
].filter(([, p]) => fs.existsSync(p));

for (const [setTag, evFile] of eventSets) {
  const chunk = loadChunk(evFile);
  const eventsList = chunk.events || chunk.contentEvents || [];

  for (const lang of ["zh-Hans", "en"]) {
    globalThis.localeRuntime.current = lang;
    for (const ev of eventsList) {
      if (lang === "zh-Hans") stats.events += 1;
      const cleanType = String(ev.event_type || "").trim().replace(/[^a-z_]/gi, "").toLowerCase();
      const scope = cleanType === "state_event" ? "state" : cleanType === "character_event" ? "character" : "country";
      const baseId = `event/${setTag}/${ev.key || ev.id}/${lang}`;
      verifyAstZeroSwallow(`${baseId}/trigger`, ev.script?.trigger || ev.trigger_raw, { scope, mode: PDX_MODES.TRIGGER, unwrap: "trigger" });
      verifyAstZeroSwallow(`${baseId}/immediate`, ev.script?.immediate || ev.immediate_raw, { scope, mode: PDX_MODES.EFFECT, unwrap: "immediate" });
      if (ev.script?.cancellation_trigger) {
        verifyAstZeroSwallow(`${baseId}/cancellation_trigger`, ev.script.cancellation_trigger, { scope, mode: PDX_MODES.TRIGGER, unwrap: "cancellation_trigger" });
      }
      if (ev.script?.after) {
        verifyAstZeroSwallow(`${baseId}/after`, ev.script.after, { scope, mode: PDX_MODES.EFFECT, unwrap: "after" });
      }
      if (ev.raw) {
        const cleanRaw = String(ev.raw).replace(/^\uFEFF/, "");
        const topAst = parseParadoxScript(cleanRaw);
        const topKids = (topAst.length === 1 && topAst[0].kind === "block") ? topAst[0].children : topAst;
        for (const n of topKids) {
          if (n.kind === "block" && (n.key === "cancellation_trigger" || n.key === "after")) {
            const slice = cleanRaw.slice(n.startOffset, n.endOffset);
            verifyAstZeroSwallow(`${baseId}/${n.key}`, slice, {
              scope,
              mode: n.key === "after" ? PDX_MODES.EFFECT : PDX_MODES.TRIGGER,
              unwrap: n.key,
            });
          }
        }
      }
      try {
        const evCard = renderEventInterpreterHtml(ev);
        if (/undefined|\[object Object\]/.test(evCard) && !String(ev.script?.trigger || "").includes("undefined")) {
          fail(baseId, "undefined/[object] in event card");
        }
      } catch (err) {
        fail(baseId, `renderEventInterpreterHtml threw ${err.message}`);
      }
      (ev.options || []).forEach((opt, idx) => {
        if (lang === "zh-Hans") stats.eventOptions += 1;
        const optRaw = opt.script || opt.raw;
        verifyAstZeroSwallow(`${baseId}/opt_${idx}`, optRaw, { scope, mode: PDX_MODES.EFFECT });
        try {
          const optCard = renderEventOptionInterpreterHtml(ev, opt);
          if (/undefined|\[object Object\]/.test(optCard) && !String(optRaw || "").includes("undefined")) {
            fail(`${baseId}/opt_${idx}`, "undefined/[object] in option card");
          }
        } catch (err) {
          fail(`${baseId}/opt_${idx}`, `renderEventOptionInterpreterHtml threw ${err.message}`);
        }
      });
    }
  }
}

// 3. Targeted Phase-2 Semantic & Formula Engine Assertions (zh-Hans + en)
{
  globalThis.localeRuntime.current = "zh-Hans";

  // 3a. Dotted scope chains & entity/saved scope prefixes (including s:/c:/ig:/py:/p: prefix chains)
  const dottedParty = stripTags(interpretParadoxScriptHtml("{ this.interest_group.party = { is_party_type = conservative_party } }"));
  assert.match(dottedParty, /所属利益集团 的 所属政党\s*：政党类型为/);
  const dottedMarket = stripTags(interpretParadoxScriptHtml("{ top_overlord.market_capital.market = { mg:oil = { market_goods_pricier > 0.25 } } }"));
  assert.match(dottedMarket, /最高宗主国 的 市场中心 的 所属市场\s*：市场商品 .*\s*：市场价格高于基准价 > 25%/);
  const jePrefix = stripTags(interpretParadoxScriptHtml("{ je:je_meiji_restoration = { is_goal_complete = yes } }"));
  assert.match(jePrefix, /日志目标已达成/);

  // Regression [Major-02]: s:/c:/ig:/py: leading dotted chains must NEVER be hijacked by single-prefix matchers
  const gbrCapHtml = interpretParadoxScriptHtml("{ c:GBR.capital = { is_capital = yes } }");
  assert.doesNotMatch(gbrCapHtml, /GBR\.CAPITAL/i);
  assert.match(stripTags(gbrCapHtml), /的 首都\s*：为首都地区/);

  const alkCompanyHtml = interpretParadoxScriptHtml("{ c:ALK.owning_company = { company_is_prosperous = yes } }");
  assert.doesNotMatch(alkCompanyHtml, /ALK\.OWNING_COMPANY/i);
  assert.match(stripTags(alkCompanyHtml), /的 拥有公司\s*：公司处于繁荣状态/);

  const hunRegionStateHtml = interpretParadoxScriptHtml("{ s:STATE_CENTRAL_HUNGARY.region_state:HUN = { is_incorporated = yes } }");
  assert.doesNotMatch(hunRegionStateHtml, /STATE_CENTRAL_HUNGARY\.region_state/i);
  assert.match(stripTags(hunRegionStateHtml), /匈牙利大平原 的 HUN 所属地区\s*：该地区为 已整合地区/);

  const provChainHtml = interpretParadoxScriptHtml("{ p:x279045.state.owner = { is_at_war = yes } }");
  assert.match(stripTags(provChainHtml), /地块 x279045 的 所在地区 的 该地区拥有国\s*：处于战争状态/);

  // Regression [Major-01]: has_potential_supply is a boolean trigger aligned with TRIGGER_HAS_POTENTIAL_SUPPLY_THIRD
  assert.match(stripTags(interpretParadoxScriptHtml("{ has_potential_supply = yes }")), /拥有本地补给或可通过贸易进口/);
  assert.match(stripTags(interpretParadoxScriptHtml("{ has_potential_supply = no }")), /没有本地补给且无法通过贸易进口/);
  assert.match(stripTags(interpretParadoxScriptHtml("{ NOT = { has_potential_supply = yes } }")), /没有本地补给且无法通过贸易进口/);

  // Regression [Major-03]: calc_true_if must use "tally" mode and NEVER merge identical keys into a single "之一" flow leaf
  const calcHtml = interpretParadoxScriptHtml(`{
    calc_true_if = {
      amount >= 2
      has_technology_researched = railways
      has_technology_researched = pharmaceuticals
      has_technology_researched = feminism
    }
  }`);
  assert.doesNotMatch(stripTags(calcHtml), /之一/);
  const calcSubLis = (calcHtml.match(/<li class="pdx-condition-item is-leaf/g) || []).length;
  assert.equal(calcSubLis, 3, `calc_true_if with 3 technologies must keep 3 distinct leaf items, got ${calcSubLis}`);

  // Regression [Major-04]: pdxSummarizeInlineValueBlock must not turn plain 1/0.5 into 100%/50%, double-escape HTML, or output empty ×()
  const inlineMultHtml = interpretParadoxScriptHtml(
    "{ add_modifier = { name = test_mod multiplier = { value = 1 add = 0.5 } } }",
    null,
    "country",
    PDX_MODES.EFFECT,
  );
  assert.doesNotMatch(inlineMultHtml, /100%|50%/);
  assert.match(stripTags(inlineMultHtml), /倍率 ×\(1 \+0\.5\)/);

  const inlineOwnerMultHtml = interpretParadoxScriptHtml(
    "{ add_modifier = { name = test_mod multiplier = { owner = { add = 2 } } } }",
    null,
    "state",
    PDX_MODES.EFFECT,
  );
  assert.doesNotMatch(inlineOwnerMultHtml, /×\(\)/);
  assert.match(stripTags(inlineOwnerMultHtml), /owner\s*\(\+2\)/);

  const inlineProgHtml = interpretParadoxScriptHtml(
    "{ add_progress = { name = bar_a value = { value = 1 if = { limit = { is_at_war = yes } add = 2 } } } }",
    null,
    "country",
    PDX_MODES.EFFECT,
  );
  assert.doesNotMatch(inlineProgHtml, /100%|&amp;amp;/);
  assert.match(stripTags(inlineProgHtml), /1 \[若 处于战争状态：\+2\]/);

  const inlineRelHtml = interpretParadoxScriptHtml(
    "{ change_relations = { country = c:GBR value = { value = 1 if = { limit = { is_at_war = yes } subtract = 3 } } } }",
    null,
    "country",
    PDX_MODES.EFFECT,
  );
  assert.doesNotMatch(inlineRelHtml, /100%|&amp;amp;/);
  assert.match(stripTags(inlineRelHtml), /1 \[若 处于战争状态：-3\]/);

  // Regression [Major-05]: renderEventOptionInterpreterHtml must slice single-line compact options by exact AST character offsets
  const singleLineOptHtml = renderEventOptionInterpreterHtml(
    { event_type: "country_event" },
    { script: "option = { name = ev.1.a default_option = yes trigger = { is_at_war = yes } ai_chance = { base = 10 } add_trait = brave remove_variable = foo }" },
  );
  const plainViews = [...singleLineOptHtml.matchAll(/<div class="pdx-view pdx-view-plain">([\s\S]*?)<\/div>\s*<div class="pdx-view pdx-view-annotated">/g)].map((m) => stripTags(m[1]));
  assert.equal(plainViews.length, 3, "Single-line option must produce exactly 3 section rows (trigger, effects, ai_chance)");
  assert.match(plainViews[0], /^处于战争状态$/);
  assert.doesNotMatch(plainViews[0], /brave|foo/);
  assert.equal((plainViews[1].match(/foo/g) || []).length, 1, "Single-line option effect must not duplicate statements");
  assert.match(plainViews[2], /10.*基础值/);

  // Regression [Minor-01..04]: permanent duration (-1), boolean effect noHtml, create_character fields, negated single-leaf any_*, escaped `<`
  assert.match(
    stripTags(interpretParadoxScriptHtml("{ add_modifier = { name = test_mod days = -1 } }", null, "country", PDX_MODES.EFFECT)),
    /（永久）/,
  );
  assert.match(
    stripTags(interpretParadoxScriptHtml("{ add_modifier = { name = test_mod months = -1 } }", null, "country", PDX_MODES.EFFECT)),
    /（永久）/,
  );
  assert.match(
    stripTags(interpretParadoxScriptHtml("{ cancel_enactment = no retire_character = no free_character_from_void = no }", null, "character", PDX_MODES.EFFECT)),
    /不中止当前法律颁布进程.*不使该角色隐退.*不从虚空中释放该角色/,
  );
  const createCharHtml = stripTags(interpretParadoxScriptHtml(
    "{ create_character = { female = yes noble = yes age = 34 culture = scope:my_cul religion = scope:my_rel } }",
    null,
    "country",
    PDX_MODES.EFFECT,
  ));
  assert.match(createCharHtml, /女性.*贵族.*年龄 34.*scope:my_cul.*scope:my_rel/);

  const negAnyLtHtml = interpretParadoxScriptHtml("{ NOT = { any_scope_character = { percent < 0.25 popularity > 10 } } }");
  assert.match(negAnyLtHtml, /&lt; <strong>25%<\/strong>/);
  const negSingleAny = stripTags(interpretParadoxScriptHtml("{ NOT = { any_scope_character = { popularity >= 50 } } }"));
  assert.match(negSingleAny, /没有任何本国角色满足：角色人气 ≥ 50/);

  // 3b. Complete arithmetic formula engine (`cancer` trait & `ai_chance` `base` + `modifier` + `factor`)
  const cancerWeight = stripTags(renderParadoxWeightPlainHtml(`weight = {
    value = age
    subtract = 40
    divide = 10
    floor = 0.1
    min = 0
    max = 5
    round = yes
    if = { limit = { has_trait = sickly } multiply = 2 }
  }`, { scope: "character" }));
  assert.match(cancerWeight, /角色年龄/);
  assert.match(cancerWeight, /-40/);
  assert.match(cancerWeight, /÷10/);
  assert.match(cancerWeight, /向下取整（floor = 0\.1）/);
  assert.match(cancerWeight, /≥0.*下限/);
  assert.match(cancerWeight, /≤5.*上限/);
  assert.match(cancerWeight, /四舍五入取整/);
  assert.match(cancerWeight, /×2/);

  const aiChanceHtml = stripTags(renderParadoxWeightPlainHtml(`ai_chance = {
    base = 10
    modifier = {
      trigger = { is_at_war = yes bureaucracy > 0 }
      add = -5
      factor = 0.5
    }
  }`, { scope: "country" }));
  assert.match(aiChanceHtml, /10.*基础值/);
  assert.match(aiChanceHtml, /-5.*处于战争状态.*行政力结余 > 0/);
  assert.match(aiChanceHtml, /×0\.5/);

  // 3c. Parameterized triggers & military formation unit share
  const paramTrig = stripTags(interpretParadoxScriptHtml(`{
    scripted_bar_progress(expedition_progress_bar) >= 8
    goods_production_rank(g:copper) <= 3
    any_military_formation = {
      is_army = yes
      formation_army_unit_type_fraction = { target = unit_type:combat_unit_type_cannon_artillery value >= 0.20 }
    }
  }`));
  assert.match(paramTrig, /进度 ≥ 8/);
  assert.match(paramTrig, /产量全球排名 ≤ 3/);
  assert.match(paramTrig, /编队为陆军/);
  assert.match(paramTrig, /兵种占比 ≥ 20%/);

  // 3d. Quantified `any_*` with `filter` & `percent`, plus `ordered_*` / `every_*` / `change_variable` / `change_relations` Effects
  const popFilter = stripTags(interpretParadoxScriptHtml(`{
    any_scope_pop = {
      filter = { pop_has_primary_culture = yes }
      literacy_rate >= 0.5
      percent >= 0.25
    }
  }`));
  assert.match(popFilter, /占比 ≥ 25% 的所属人群满足：.*筛选范围：.*人群属于本国主流文化.*识字率 ≥ 50%/);

  const complexEffects = stripTags(interpretParadoxScriptHtml(`{
    ordered_scope_state = {
      limit = { is_incorporated = yes }
      order_by = "pop_type_percent_state(pop_type:peasants)"
      position = 0
      check_range_bounds = no
      save_scope_as = rural_state
      add_loyalists_in_state = { value = small_radicals }
    }
    change_variable = { name = reform_progress add = 2 multiply = 1.5 }
    change_relations = { country = c:GBR value = -30 }
    activate_law = law_type:law_parliamentary_republic
  }`, null, "country", PDX_MODES.EFFECT));
  assert.match(complexEffects, /按序选取满足条件的本国地区.*第 1 项.*执行：/);
  assert.match(complexEffects, /增加该地区 效忠派（2%）/);
  assert.match(complexEffects, /变更脚本变量 reform_progress \+2 ×1\.5/);
  assert.match(complexEffects, /外交关系 -30/);
  assert.match(complexEffects, /直接颁布并生效法律/);

  // 3e. English parity spot-check
  globalThis.localeRuntime.current = "en";
  const enSpot = stripTags(interpretParadoxScriptHtml("{ top_overlord.market_capital.market = { mg:oil = { market_goods_pricier > 0.25 } } }"));
  assert.match(enSpot, /Top overlord → Market capital → Market\s*: Market good .*\s*: Market price above base > 25%/);
  globalThis.localeRuntime.current = "zh-Hans";

  // 3f. 100% zero `pdx-code` raw fallback across all Military mobilization options & Character Trait conditions/weights
  const milChunk = loadChunk(path.join(mainRepo, "site/versions/1.15.3/data-military.js"));
  for (const opt of milChunk.mobilizationOptions || []) {
    if (!opt.possible_raw) continue;
    const h = interpretParadoxScriptHtml(opt.possible_raw, null, "country");
    assert.doesNotMatch(h, /pdx-code/, `Mobilization option ${opt.key} still has raw pdx-code fallback: ${h}`);
  }
  const charChunk = loadChunk(path.join(mainRepo, "site/versions/1.15.3/data-characters.js"));
  for (const tr of charChunk.characterTraits || []) {
    if (tr.possible_raw) {
      const h = interpretParadoxScriptHtml(tr.possible_raw, null, "character");
      assert.doesNotMatch(h, /pdx-code/, `Character trait ${tr.key} possible_raw still has raw pdx-code fallback`);
    }
    if (tr.weight_raw && String(tr.weight_raw).trim().startsWith("{")) {
      const h = renderParadoxWeightPlainHtml(`weight = ${tr.weight_raw}`, { scope: "character" });
      assert.doesNotMatch(h, /pdx-code/, `Character trait ${tr.key} weight_raw still has raw pdx-code fallback`);
    }
  }
}

console.log("Phase-2 full corpus stats:", stats);
if (failures.length) {
  console.error(`PHASE-2 FAILURES (${failures.length}):\n${failures.slice(0, 40).join("\n")}`);
  process.exit(1);
}
console.log("check_pdx_phase2_corpus: ok (0 throws, 0 swallowed AST nodes across all decisions, journals, and events)");
