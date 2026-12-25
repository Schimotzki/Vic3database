// Deep Clausewitz / Jomini Journal Entry & Scripted Progress Bar Syntax Audit for Pdx Interpreter v3:
//  1. 100% ZERO untranslated raw blocks or raw pairs across ALL 1,343 full-raw Journal Entry cards
//     (Vanilla 1.15.3: 447 + Victorian Century: 896) in both zh-Hans and en locales, including
//     newly unlocked `immediate`, `on_monthly_pulse` / `on_weekly_pulse` / `on_yearly_pulse`,
//     `random_events`, `status_desc` state machines, `modifiers_while_active`, `scaling_modifiers_while_active`,
//     and 1.15+ multi-branch `outcome` blocks.
//  2. 100% AST node consumption across all `scripted_progress_bars` `monthly_progress` formulas
//     (both embedded canonical torture cases and full vanilla + VC `common/scripted_progress_bars/*.txt` when available).
//  3. Targeted regression assertions for advanced Jomini constructs:
//     - Scope-penetrating formulas (`scope:target = { ... }`, `c:CHI ?= { ... }`), `define:Namespace|KEY` constants,
//       `progress_condition` gates, and `every_scope_state` formula accumulators
//     - Weighted probabilistic `random_events` exact percentage normalization (`200 = 0`, `chance_of_no_event`)
//       and dynamic inline formula `random = { chance = { ... } }`
//     - Cross-scope dynamic RHS comparisons (`c:CHI.naval_power_projection > c:JAP.naval_power_projection`),
//       parameterized trigger calls (`"ROOT.economic_dependence(top_overlord)" > 2.5`),
//       inline `script_value` RHS comparison blocks (`ig_clout <= { ... }`, `gdp >= { ... }`, `political_strength_share`),
//       and `set_variable` inline formula value blocks
//     - State-goods scope `sg:`, scope-chain `?= ` identity comparison (`c:BRZ.heir ?= ROOT.ruler`),
//       `save_temporary_scope_value_as`, `custom_tooltip_no_bullet`, and Clausewitz case-insensitive keys (`Name`/`Value`/`ID`/`any_scope_State`).
//
// Usage: node scripts/check_pdx_journal_deep_syntax.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

import {
  PDX_MODES,
  interpretParadoxScriptHtml,
  parseParadoxScript,
  pdxCollectUnused,
  pdxCreateContext,
  pdxWeightCards,
  renderJournalInterpreterHtml,
  renderParadoxWeightPlainHtml,
} from "./pdx-interpreter/index.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mainRepo = fs.existsSync(path.resolve(root, "../../site/versions/1.15.3"))
  ? path.resolve(root, "../..")
  : root;

globalThis.t = (k, fb) => (typeof fb === "string" ? fb : k);
globalThis.localeRuntime = { current: "zh-Hans" };

{
  const sb = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, "site/app/paradox-script-localization.js"), "utf8"), sb);
  vm.runInNewContext(fs.readFileSync(path.join(root, "site/app/paradox-script-modifier-icons.js"), "utf8"), sb);
  globalThis.PDX_SCRIPT_LOC = sb.window.PDX_SCRIPT_LOC;
  globalThis.PDX_MODIFIER_ICONS = sb.window.PDX_MODIFIER_ICONS;
  globalThis.PDX_JOURNAL_ICONS = sb.window.PDX_JOURNAL_ICONS;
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

// 1. Full-corpus Journal Entry full-raw card audit across Vanilla 1.15.3 + Victorian Century (zh-Hans & en)
const journalSources = [
  ["1.15.3", path.join(mainRepo, "site/versions/1.15.3/data-content.js")],
  ["vc", path.join(mainRepo, "site/vc/data-content.js")],
].filter(([, p]) => fs.existsSync(p));

assert.ok(journalSources.length > 0, "Expected at least one data-content.js journal corpus");

let totalJournalCardsChecked = 0;
let totalPlainSectionsChecked = 0;

for (const lang of ["zh-Hans", "en"]) {
  globalThis.localeRuntime.current = lang;
  for (const [ver, filePath] of journalSources) {
    const chunk = loadChunk(filePath);
    const entries = chunk.journalEntries || [];
    assert.ok(entries.length >= 400, `Expected >= 400 journal entries in ${ver}, got ${entries.length}`);

    for (const j of entries) {
      const jeId = j.id || j.script_key;
      const html = renderJournalInterpreterHtml(j);
      totalJournalCardsChecked += 1;

      assert.ok(typeof html === "string" && html.length > 0, `[${ver}/${lang}] Empty journal card for ${jeId}`);
      const sanitizedHtml = html.replace(/The outlook of (?:this country's )?literature is yet undefined/g, "");
      assert.ok(!/\bundefined\b|\[object Object\]|\bNaN\b/.test(sanitizedHtml), `[${ver}/${lang}] Malformed JS interpolation in ${jeId}`);
      assert.ok(!/&amp;(?:lt|gt|amp|quot);/.test(html), `[${ver}/${lang}] Double HTML escaping in ${jeId}`);
      assert.ok(
        !/data-pdx-key="(?:prev|this|root|from|owner|scope:[^"]+|\$[^"]+|[^"]*\.[a-z_]+)"/i.test(html),
        `[${ver}/${lang}] Dynamic scope reference leaked into clickable entity pill in ${jeId}`,
      );

      for (const pm of html.matchAll(/<div class="pdx-view pdx-view-plain">([\s\S]*?)<\/div>\s*<div class="pdx-view pdx-view-annotated">/g)) {
        totalPlainSectionsChecked += 1;
        const plainHtml = pm[1];
        const rawBlockMatch = plainHtml.match(/<span class="pdx-badge">(?:脚本块|Block)<\/span><span class="pdx-condition-text"><code class="pdx-code">([^<]+)<\/code><\/span>/);
        assert.equal(
          rawBlockMatch,
          null,
          `[${ver}/${lang}] Untranslated raw block "${rawBlockMatch?.[1]}" in journal ${jeId}`,
        );

        for (const m of plainHtml.matchAll(/<span class="pdx-condition-text">(<code class="pdx-code">([^<]+)<\/code>\s*(?:[=≠≥≤]|&lt;|&gt;)[\s\S]*?)<\/span>/g)) {
          const rawKey = m[2];
          if (/^(?:scope|var|global_var):/i.test(rawKey)) continue;
          assert.fail(`[${ver}/${lang}] Untranslated raw pair "${stripTags(m[1])}" in journal ${jeId}`);
        }
      }
    }
  }
}

globalThis.localeRuntime.current = "zh-Hans";

// 2. Scripted Progress Bars `monthly_progress` 100% AST consumption & deep formula semantics
{
  const tortureProgressFormula = `monthly_progress = {
    if = {
      limit = { exists = scope:target }
      scope:target = {
        if = {
          limit = {
            relations:root <= define:NDiplomacy|RELATIONS_THRESHOLD_HOSTILE
          }
          add = {
            desc = "hostile_progress_tt"
            subtract = relations:root
            multiply = 0.05
          }
        }
      }
    }
    progress_condition = {
      desc = "turmoil_condition_tt"
      is_Switched_on = {
        any_scope_state = { turmoil >= 0.10 }
      }
      every_scope_state = {
        limit = { turmoil >= 0.10 }
        add = this.turmoil
      }
    }
    c:CHI ?= {
      if = {
        limit = { is_subject = no }
        add = 1
      }
    }
  }`;
  const ast = parseParadoxScript(tortureProgressFormula);
  const mpNode = ast[0];
  mpNode.used = true;
  const cards = [];
  pdxWeightCards(mpNode.children, [], pdxCreateContext({ scope: "country", mode: PDX_MODES.WEIGHT }), cards);
  const unused = pdxCollectUnused(ast);
  assert.equal(unused.length, 0, `Expected 0 unused AST nodes in torture formula, got: ${JSON.stringify(unused.map((u) => u.key || u.value))}`);

  const formulaText = stripTags(renderParadoxWeightPlainHtml(tortureProgressFormula, { scope: "country", unwrap: "monthly_progress" }));
  assert.ok(formulaText.includes("-80") && formulaText.includes("敌意"), `Expected define constant resolution in formula: ${formulaText}`);
  assert.ok(formulaText.includes("每个本国地区") && formulaText.includes("动乱度"), `Expected every_scope_state accumulator in formula: ${formulaText}`);

  const candidateBarDirs = [
    process.env.VIC3_GAME_ROOT ? path.join(process.env.VIC3_GAME_ROOT, "common/scripted_progress_bars") : "D:/SteamLibrary/steamapps/common/Victoria 3/game/common/scripted_progress_bars",
    process.env.VIC3_VC_ROOT ? path.join(process.env.VIC3_VC_ROOT, "common/scripted_progress_bars") : "D:/SteamLibrary/steamapps/workshop/content/529340/3219394272/common/scripted_progress_bars",
  ].filter((d) => fs.existsSync(d));

  let barsChecked = 0;
  for (const dir of candidateBarDirs) {
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".txt")) continue;
      const barAst = parseParadoxScript(fs.readFileSync(path.join(dir, f), "utf8").replace(/^\uFEFF/, ""));
      for (const barDef of barAst) {
        if (barDef.kind !== "block") continue;
        for (const sub of barDef.children || []) {
          if (sub.kind === "block" && sub.key === "monthly_progress") {
            barsChecked += 1;
            sub.used = true;
            const barCards = [];
            pdxWeightCards(sub.children, [], pdxCreateContext({ scope: "country", mode: PDX_MODES.WEIGHT }), barCards);
            const barUnused = pdxCollectUnused([sub]);
            assert.equal(
              barUnused.length,
              0,
              `Unused AST nodes in scripted_progress_bar ${barDef.key} (${f}): ${barUnused.map((n) => `${n.kind}:${n.key || n.value}@L${n.line}`).join(", ")}`,
            );
          }
        }
      }
    }
  }
  if (candidateBarDirs.length > 0) {
    assert.ok(barsChecked >= 80, `Expected >= 80 monthly_progress blocks across game + VC, got ${barsChecked}`);
  }
}

// 3. Probabilistic Pulse Event Pools (`on_monthly_pulse` / `random_events` / block `delay` / `random` inline formula chance & uppercase `ID`)
{
  const pulseScript = `
    on_monthly_pulse = {
      random_events = {
        delay = { days = 7 }
        200 = 0
        10 = acw_events.1
        10 = acw_events.3
      }
      effect = {
        random = {
          chance = {
            add = 2
            multiply = raiding_level
          }
          trigger_event = {
            ID = mon_state_formation.17
            weeks = 1
          }
        }
      }
    }
  `;
  const text = stripTags(interpretParadoxScriptHtml(pulseScript, null, "country", PDX_MODES.EFFECT));
  assert.ok(text.includes("90.9%") && text.includes("无事件发生"), `Expected 200/220 = 90.9% no-event probability: ${text}`);
  assert.ok(text.includes("4.5%"), `Expected 10/220 = 4.5% event probability: ${text}`);
  assert.ok(text.includes("延迟 7 天"), `Expected block delay = { days = 7 } preservation: ${text}`);
  assert.ok(text.includes("1 周后") && !text.includes("ID ="), `Expected uppercase ID & weeks support in trigger_event: ${text}`);

  const dynamicPoolScript = `
    random_events = {
      delay = { days = { 0 30 } }
      100 = 0
      10 = acw_events.1
      if = {
        limit = { is_ai = yes }
        trigger_event = acw_events.3
      }
    }
  `;
  const dynPoolText = stripTags(interpretParadoxScriptHtml(dynamicPoolScript, null, "country", PDX_MODES.EFFECT));
  assert.ok(dynPoolText.includes("0~30 天"), `Expected range delay = { days = { 0 30 } }: ${dynPoolText}`);
  assert.ok(!dynPoolText.includes("概率"), `Expected static exact percentage suppressed when dynamic control-flow children exist: ${dynPoolText}`);
}

// 4. Dynamic `status_desc` State Machine (`first_valid` + `triggered_desc` + bare `desc` fallback) & Active Scaling Modifiers
{
  const statusAndModScript = `
    status_desc = {
      first_valid = {
        triggered_desc = {
          desc = je_communism_2_factory_councils
          trigger = { has_law = law_type:law_council_republic }
        }
        desc = je_communism_2_no_revolution
      }
    }
    scaling_modifiers_while_active = {
      modifier = modifier_montenegrin_disobedience
      multiplier = var:raiding_intensity
    }
  `;
  const text = stripTags(interpretParadoxScriptHtml(statusAndModScript, null, "country", PDX_MODES.EFFECT));
  assert.ok(text.includes("按先后顺序采用首个满足条件的文本") && text.includes("默认兜底显示"), `Expected status_desc first_valid + bare desc fallback: ${text}`);
  assert.ok(text.includes("日志生效期间提供缩放修正") && text.includes("动态缩放倍率"), `Expected scaling_modifiers_while_active translation: ${text}`);
}

// 5. Cross-Scope Dynamic RHS, Nested `if` Inline `script_value` RHS Blocks, `sg:` State Goods, `?= ` Identity, Defines & Macro Guards
{
  const deepTriggerScript = `
    c:CHI.naval_power_projection > c:JAP.naval_power_projection
    "ROOT.economic_dependence(top_overlord)" > 2.5
    c:BRZ.heir ?= ROOT.ruler
    age > define:NCharacters|PROMINENCE_NOTEWORTHY_THRESHOLD
    ig:ig_landowners ?= {
      ig_clout <= {
        value = scope:journal_entry.var:landowners_clout_target
        subtract = 0.10
      }
    }
    political_strength_share = {
      pop_type = aristocrats
      value <= {
        value = scope:journal_entry.var:aristocrats_polstr_target
        subtract = 0.10
        if = {
          limit = { is_ai = yes }
          subtract = 0.05
        }
      }
    }
    gdp >= {
      value = global_gdp
      if = {
        limit = { is_ai = yes }
        multiply = 1.5
      }
    }
    capital = {
      sg:grain = {
        or = {
          import_tariff_level = low_subventions
        }
      }
    }
    any_scope_State = {
      GDP >= 1000000
    }
    five_year_plan_heavy_industry_goal_met = yes
    red_summer_radical_victory_trigger = yes
  `;
  const trigHtml = interpretParadoxScriptHtml(deepTriggerScript, null, "country", PDX_MODES.TRIGGER);
  const trigText = stripTags(trigHtml);
  assert.ok(!/<span class="pdx-badge">脚本块<\/span>/.test(trigHtml), `Expected 0 raw block fallbacks in deep trigger test: ${trigText}`);
  assert.ok(trigText.includes("海军力量投射"), `Expected cross-scope naval_power_projection comparison: ${trigText}`);
  assert.ok(trigText.includes("经济依赖度"), `Expected parameterized economic_dependence trigger: ${trigText}`);
  assert.ok(trigText.includes("继承人") && trigText.includes("统治者"), `Expected scope-chain ?= identity comparison: ${trigText}`);
  assert.ok(trigText.includes("10（知名地位阈值）"), `Expected PROMINENCE_NOTEWORTHY_THRESHOLD = 10: ${trigText}`);
  assert.ok(trigText.includes("集团影响力") && trigText.includes("政治力量占比"), `Expected inline formula RHS comparison blocks: ${trigText}`);
  assert.ok(trigText.includes("若 由 AI 控制") && trigText.includes("×1.5"), `Expected nested if inside gdp >= { ... } & political_strength_share preserved without swallowing: ${trigText}`);
  assert.ok(trigText.includes("地区商品") && trigText.includes("进口关税档位"), `Expected sg: state-good scope & lowercase or: ${trigText}`);
  assert.ok(trigText.includes("已达成五年计划重工业扩建目标") && !trigText.includes("至少级"), `Expected clean five_year_plan_heavy_industry_goal_met without hollow template: ${trigText}`);
  assert.ok(trigText.includes("达成「红色之夏」激进派胜利条件"), `Expected full red_summer_radical_victory_trigger without partial tooltip hijack: ${trigText}`);

  // Verify macro tooltip bridge hygiene in generated dictionary (both zh and en)
  assert.equal(globalThis.PDX_SCRIPT_LOC.zh.ottoman_autocratic_rule_effect_tt, undefined, "Must never bridge limit custom_tooltip into effect macro");
  assert.equal(globalThis.PDX_SCRIPT_LOC.zh.red_summer_radical_victory_trigger_tt, undefined, "Must never bridge 1-of-6 AND clause tooltip as whole trigger macro");
  assert.equal(globalThis.PDX_SCRIPT_LOC.zh.eastern_crisis_3_event_effects_tt, undefined, "Must never bridge partial effect tooltip when sibling visible effects exist");
  assert.equal(globalThis.PDX_SCRIPT_LOC.zh.five_year_plan_heavy_industry_goal_met_tt, undefined, "Must reject hollow bracket-stripped tooltip for zero-arg macro");
  assert.equal(globalThis.PDX_SCRIPT_LOC.en.poland_whites_strong_trigger_tt, undefined, "Must preserve unknown ScriptValue brackets in preStrip and reject hollow English macro tooltip");
  assert.equal(globalThis.PDX_SCRIPT_LOC.en.destroy_barracks_tt, undefined, "Must reject unknown ScriptValue hollow English macro tooltip");

  // Verify English unilateral `in [ROOT.GetCountry.GetNameNoFlag]` preposition safety & symmetric English tooltip length budget
  globalThis.localeRuntime.current = "en";
  const enPopMacroText = stripTags(interpretParadoxScriptHtml("add_medium_european_loyalists = yes", null, "country", PDX_MODES.EFFECT));
  assert.ok(enPopMacroText.includes("in this country") && !enPopMacroText.includes("Pops in become"), `Expected grammatical English unilateral root country preposition: ${enPopMacroText}`);
  const enSepoyText = stripTags(interpretParadoxScriptHtml("sepoy_mutiny_bengal_effect_critical = yes", null, "country", PDX_MODES.EFFECT));
  assert.ok(!/[\u4e00-\u9fff]/.test(enSepoyText) && enSepoyText.includes("Bengal"), `Expected full English tooltip without Chinese fallback for sepoy_mutiny_bengal_effect_critical: ${enSepoyText}`);
  globalThis.localeRuntime.current = "zh-Hans";
  const zhIndianPopText = stripTags(interpretParadoxScriptHtml("add_large_indian_radicals = yes", null, "country", PDX_MODES.EFFECT));
  assert.ok(zhIndianPopText.includes("南亚") && !/South Asian/i.test(zhIndianPopText), `Expected symmetric Chinese tooltip without English fallback for add_large_indian_radicals: ${zhIndianPopText}`);

  const deepEffectScript = `
    set_variable = {
      Name = army_projection_target
      Value = 1000
    }
    set_variable = {
      name = five_year_target
      value = {
        value = var:init_gdp
        multiply = 1.5
        round = yes
      }
    }
    save_temporary_scope_value_as = {
      name = involved_country_delay
      value = {
        value = scope:involved_country_delay
        add = 1
      }
    }
    custom_tooltip_no_bullet = {
      text = je_tp_fav_rasputin_alexei_health_tt
    }
    ottoman_autocratic_rule_effect = yes
    great_game_russia_progress_10 = yes
  `;
  const effHtml = interpretParadoxScriptHtml(deepEffectScript, null, "country", PDX_MODES.EFFECT);
  const effText = stripTags(effHtml);
  assert.ok(!/<span class="pdx-badge">脚本块<\/span>/.test(effHtml), `Expected 0 raw block fallbacks in deep effect test: ${effText}`);
  assert.ok(effText.includes("army_projection_target = 1000"), `Expected case-insensitive Name/Value in set_variable: ${effText}`);
  assert.ok(effText.includes("five_year_target = (") && effText.includes("×1.5"), `Expected inline formula value block in set_variable: ${effText}`);
  assert.ok(effText.includes("计算并临时保存数值作用域"), `Expected save_temporary_scope_value_as translation: ${effText}`);
  assert.ok(!effText.includes("在战争中被击败"), `Effect macro ottoman_autocratic_rule_effect must not invert into limit trigger text: ${effText}`);
}

// 6. Multi-Outcome 1.15+ & Multi-Involved Situation Card Section Verification
if (journalSources.length > 0) {
  const vanillaEntries = loadChunk(journalSources[0][1]).journalEntries || [];
  const ukraineJe = vanillaEntries.find((j) => (j.id || j.script_key) === "je_ukraine_cultural_renaissance");
  if (ukraineJe) {
    const cardText = stripTags(renderJournalInterpreterHtml(ukraineJe));
    assert.ok(cardText.includes("局势卷入条件"), "Expected situation involvement section in je_ukraine_cultural_renaissance");
    assert.ok(cardText.includes("每月结算脉冲"), "Expected monthly pulse section in je_ukraine_cultural_renaissance");
    assert.ok(cardText.includes("对所有日志卷入国执行"), "Expected effect_all_involved in je_ukraine_cultural_renaissance");
  }
}

console.log(
  `check_pdx_journal_deep_syntax: OK (${totalJournalCardsChecked} full bilingual journal cards, ${totalPlainSectionsChecked} plain sections, 0 raw blocks, 0 raw pairs)`,
);
