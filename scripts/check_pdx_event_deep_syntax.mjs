// Deep Clausewitz / Jomini Event & Option Syntax Audit for Pdx Interpreter v3:
//  1. 100% ZERO untranslated raw blocks or raw pairs across ALL 5,478 Events and ALL 11,686 Options
//     (Vanilla 1.15.3: 2,379 events / 5,177 options + Victorian Century: 3,099 events / 6,509 options)
//     in both zh-Hans and en locales (34,328 bilingual cards total), covering:
//     - `fire_only_once`, `cooldown`, `dlc`, `category`
//     - `trigger`, `cancellation_trigger` (including repeated blocks), `immediate`, `after`
//     - option `highlighted_option`, `fallback`, `show_as_unavailable`, `trigger`, effects, and `ai_chance`
//  2. Zero throws, zero `undefined` / `[object Object]` / `NaN`, zero double HTML escaping,
//     and zero dynamic scope references leaking into clickable entity pills.
//  3. Targeted regression assertions for newly unlocked Event & Option grammar constructs
//     and 1.15.3 `data-events.js` extracted fields (`after`, `cancellation_trigger`, `cooldown`).
//
// Usage: node scripts/check_pdx_event_deep_syntax.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

import {
  PDX_MODES,
  interpretParadoxScriptHtml,
  renderEventInterpreterHtml,
  renderEventOptionInterpreterHtml,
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

const eventSources = [
  ["1.15.3", path.join(mainRepo, "site/versions/1.15.3/data-events.js")],
  ["vc", path.join(mainRepo, "site/vc/data-content.js")],
].filter(([, p]) => fs.existsSync(p));

assert.ok(eventSources.length > 0, "Expected at least one event corpus");

let totalEventCardsChecked = 0;
let totalOptionCardsChecked = 0;
let totalPlainSectionsChecked = 0;

function assertCleanCardHtml(ver, lang, id, html, allowEmpty = false) {
  if (!allowEmpty) {
    assert.ok(typeof html === "string" && html.length > 0, `[${ver}/${lang}] Empty card for ${id}`);
  }
  if (!html) return;
  assert.ok(!/\bundefined\b|\[object Object\]|\bNaN\b/.test(html), `[${ver}/${lang}] Malformed JS interpolation in ${id}`);
  assert.ok(!/&amp;(?:lt|gt|amp|quot);/.test(html), `[${ver}/${lang}] Double HTML escaping in ${id}`);
  assert.ok(
    !/data-pdx-key="(?:prev|this|root|from|owner|scope:[^"]+|\$[^"]+|[^"]*\.[a-z_]+)"/i.test(html),
    `[${ver}/${lang}] Dynamic scope reference leaked into clickable entity pill in ${id}`,
  );
  for (const pm of html.matchAll(/<div class="pdx-view pdx-view-plain">([\s\S]*?)<\/div>\s*<div class="pdx-view pdx-view-annotated">/g)) {
    totalPlainSectionsChecked += 1;
    const plainHtml = pm[1];
    const rawBlockMatch = plainHtml.match(/<span class="pdx-badge">(?:脚本块|Block)<\/span><span class="pdx-condition-text"><code class="pdx-code">([^<]+)<\/code><\/span>/);
    assert.equal(rawBlockMatch, null, `[${ver}/${lang}] Untranslated raw block "${rawBlockMatch?.[1]}" in ${id}`);

    for (const m of plainHtml.matchAll(/<span class="pdx-condition-text">(<code class="pdx-code">([^<]+)<\/code>\s*(?:[=≠≥≤]|&lt;|&gt;)[\s\S]*?)<\/span>/g)) {
      const rawKey = m[2];
      if (/^(?:scope|var|global_var):/i.test(rawKey)) continue;
      assert.fail(`[${ver}/${lang}] Untranslated raw pair "${stripTags(m[1])}" in ${id}`);
    }
  }
}

for (const lang of ["zh-Hans", "en"]) {
  globalThis.localeRuntime.current = lang;
  for (const [ver, filePath] of eventSources) {
    const chunk = loadChunk(filePath);
    const list = chunk.events || chunk.contentEvents || [];
    assert.ok(list.length >= 2000, `Expected >= 2000 events in ${ver}, got ${list.length}`);

    if (ver === "1.15.3" && lang === "zh-Hans") {
      assert.ok(list.some((e) => e.script?.after), "1.15.3 data-events.js must expose extracted `after` scripts");
      assert.ok(list.some((e) => e.script?.cancellation_trigger), "1.15.3 data-events.js must expose extracted `cancellation_trigger` scripts");
      assert.ok(list.some((e) => e.script?.cooldown), "1.15.3 data-events.js must expose extracted `cooldown` scripts");
    }

    for (const ev of list) {
      const evId = ev.key || ev.id;
      const html = renderEventInterpreterHtml(ev);
      totalEventCardsChecked += 1;
      // Some debug/technical events might have empty trigger/immediate/after/mechanics
      assertCleanCardHtml(ver, lang, evId, html, true);

      (ev.options || []).forEach((opt, idx) => {
        const optHtml = renderEventOptionInterpreterHtml(ev, opt);
        totalOptionCardsChecked += 1;
        assertCleanCardHtml(ver, lang, `${evId}:opt_${idx}`, optHtml, true);
      });
    }
  }
}

// Targeted regression assertions (zh-Hans & en)
{
  globalThis.localeRuntime.current = "zh-Hans";

  // 1. Reversed numeric LHS comparison (both parameterized function and simple metric)
  const revHtml = stripTags(interpretParadoxScriptHtml(`{
    0.1 > "enactment_chance_for_law(imposed_law.type)"
    0.10 < enactment_chance
  }`, null, "country", PDX_MODES.TRIGGER));
  assert.match(revHtml, /颁布 .* 的成功率 < 10%/);
  assert.match(revHtml, /当前法律颁布成功率 > 10%/);

  // 2. `can_create_treaty` + `add_acceptance` nested `max` formula
  const treatyHtml = stripTags(interpretParadoxScriptHtml(`{
    can_create_treaty = {
      first_country = root
      second_country = c:AFG
      is_draft = no
      binding_period = { years = 2 }
      articles_to_create = {
        { article = military_assistance source_country = root target_country = c:AFG }
      }
    }
  }`, null, "country", PDX_MODES.TRIGGER));
  assert.match(treatyHtml, /满足缔结条约条件/);
  assert.match(treatyHtml, /2 年/);

  const acceptHtml = stripTags(interpretParadoxScriptHtml(`{
    add_acceptance = {
      target = cu:afro_american
      value = { add = 5 max = { add = "cultural_acceptance_delta(cu:afro_american)" multiply = -1 } }
    }
  }`, null, "state", PDX_MODES.EFFECT));
  assert.match(acceptHtml, /调整对 .* 的文化接纳度/);
  assert.match(acceptHtml, /\+5/);

  // 3. Multiple `alternative_limit`, `random_*` with `weight`, `while`, `create_pop`, `move_partial_pop`
  const iterHtml = stripTags(interpretParadoxScriptHtml(`{
    random_scope_State = {
      limit = { is_incorporated = yes }
      alternative_limit = { is_capital = yes }
      alternative_limit = { is_coastal = yes }
      weight = { base = 10 }
      create_pop = { culture = han size = 5000 }
    }
    while = {
      limit = { var:cnt < 3 }
      move_partial_pop = { state = scope:dst population_ratio = 0.25 }
    }
  }`, null, "country", PDX_MODES.EFFECT));
  assert.match(iterHtml, /备选筛选 1/);
  assert.match(iterHtml, /备选筛选 2/);
  assert.match(iterHtml, /按权重 10/);
  assert.match(iterHtml, /生成人口（ 5000/);
  assert.match(iterHtml, /当条件成立时循环执行：/);
  assert.match(iterHtml, /迁移比例 25%/);

  // 4. `show_as_unavailable`, `highlighted_option`, and repeated `cancellation_trigger`
  const optCard = stripTags(renderEventOptionInterpreterHtml({ event_type: "country_event" }, {
    script: `option = {
      name = test.1.a
      highlighted_option = yes
      trigger = { enacting_any_law = no }
      show_as_unavailable = { always = yes }
      add_electoral_confidence = je_zaibatsu_electoral_confidence_bonus
    }`,
  }));
  assert.match(optCard, /高亮推荐选项/);
  assert.match(optCard, /不满足可用前提时作为灰显选项展示/);
  assert.doesNotMatch(optCard, /NaN/);

  const multiCancelCard = stripTags(renderEventInterpreterHtml({
    event_type: "country_event",
    fire_only_once: true,
    dlc: "dlc016",
    script: {
      cooldown: "cooldown = { days = normal_modifier_time }",
      cancellation_trigger: "cancellation_trigger = { is_at_war = yes }\ncancellation_trigger = { is_subject = yes }",
      after: "after = { clear_debt = yes }",
    },
  }));
  assert.match(multiCancelCard, /单局仅触发一次/);
  assert.match(multiCancelCard, /自动取消条件/);
  assert.match(multiCancelCard, /选项后统一执行/);
  assert.doesNotMatch(multiCancelCard, /脚本块/);

  globalThis.localeRuntime.current = "en";
  const enCard = stripTags(renderEventInterpreterHtml({
    event_type: "country_event",
    fire_only_once: true,
    script: {
      cooldown: "cooldown = { years = 1 }",
      after: "after = { update_party_support = yes }",
    },
  }));
  assert.match(enCard, /Fires only once/);
  assert.match(enCard, /Cooldown: 1 years/);
  assert.match(enCard, /After any option/);
  assert.match(enCard, /Update party support/);
}

console.log(
  `check_pdx_event_deep_syntax: OK (${totalEventCardsChecked} bilingual event cards, ${totalOptionCardsChecked} bilingual option cards, ${totalPlainSectionsChecked} plain sections, 0 raw blocks, 0 raw pairs)`,
);
