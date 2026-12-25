// Deep Clausewitz / Jomini Decision Syntax Audit for Pdx Interpreter v3:
//  1. 100% ZERO untranslated raw blocks or raw pairs across ALL 168 Decision cards
//     (Vanilla 1.15.3: 62 + Victorian Century: 106) in both zh-Hans and en locales (336 cards total).
//  2. Zero throws, zero `undefined` / `[object Object]` / `NaN`, zero double HTML escaping,
//     and zero dynamic scope references leaking into clickable entity pills.
//  3. Targeted regression assertions for key decision constructs (`create_bidirectional_truce`,
//     `has_strategy`, `produced_bureaucracy`, `owns_treaty_port_in`, `set_pop_literacy`).
//
// Usage: node scripts/check_pdx_decision_deep_syntax.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

import {
  PDX_MODES,
  interpretParadoxScriptHtml,
  renderDecisionInterpreterHtml,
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

const decisionSources = [
  ["1.15.3", path.join(mainRepo, "site/versions/1.15.3/data-content.js")],
  ["vc", path.join(mainRepo, "site/vc/data-content.js")],
].filter(([, p]) => fs.existsSync(p));

assert.ok(decisionSources.length > 0, "Expected at least one data-content.js decision corpus");

let totalDecisionCardsChecked = 0;
let totalPlainSectionsChecked = 0;

for (const lang of ["zh-Hans", "en"]) {
  globalThis.localeRuntime.current = lang;
  for (const [ver, filePath] of decisionSources) {
    const chunk = loadChunk(filePath);
    const list = chunk.decisions || [];
    assert.ok(list.length >= 60, `Expected >= 60 decisions in ${ver}, got ${list.length}`);

    for (const d of list) {
      const decId = d.id || d.script_key;
      const html = renderDecisionInterpreterHtml(d);
      totalDecisionCardsChecked += 1;

      assert.ok(typeof html === "string" && html.length > 0, `[${ver}/${lang}] Empty decision card for ${decId}`);
      assert.ok(!/\bundefined\b|\[object Object\]|\bNaN\b/.test(html), `[${ver}/${lang}] Malformed JS interpolation in decision ${decId}`);
      assert.ok(!/&amp;(?:lt|gt|amp|quot);/.test(html), `[${ver}/${lang}] Double HTML escaping in decision ${decId}`);
      assert.ok(
        !/data-pdx-key="(?:prev|this|root|from|owner|scope:[^"]+|\$[^"]+|[^"]*\.[a-z_]+)"/i.test(html),
        `[${ver}/${lang}] Dynamic scope reference leaked into clickable entity pill in decision ${decId}`,
      );

      for (const pm of html.matchAll(/<div class="pdx-view pdx-view-plain">([\s\S]*?)<\/div>\s*<div class="pdx-view pdx-view-annotated">/g)) {
        totalPlainSectionsChecked += 1;
        const plainHtml = pm[1];
        const rawBlockMatch = plainHtml.match(/<span class="pdx-badge">(?:脚本块|Block)<\/span><span class="pdx-condition-text"><code class="pdx-code">([^<]+)<\/code><\/span>/);
        assert.equal(
          rawBlockMatch,
          null,
          `[${ver}/${lang}] Untranslated raw block "${rawBlockMatch?.[1]}" in decision ${decId}`,
        );

        for (const m of plainHtml.matchAll(/<span class="pdx-condition-text">(<code class="pdx-code">([^<]+)<\/code>\s*(?:[=≠≥≤]|&lt;|&gt;)[\s\S]*?)<\/span>/g)) {
          const rawKey = m[2];
          if (/^(?:scope|var|global_var):/i.test(rawKey)) continue;
          assert.fail(`[${ver}/${lang}] Untranslated raw pair "${stripTags(m[1])}" in decision ${decId}`);
        }
      }
    }
  }
}

// Targeted regression assertions (zh-Hans & en)
{
  globalThis.localeRuntime.current = "zh-Hans";
  const trigHtml = stripTags(interpretParadoxScriptHtml(`{
    has_strategy = ai_strategy_armed_isolationism
    produced_bureaucracy > 1000
    owns_treaty_port_in = STATE_SINAI
  }`, null, "country", PDX_MODES.TRIGGER));
  assert.match(trigHtml, /AI 战略倾向为/);
  assert.match(trigHtml, /官僚机构产出 > 1000/);
  assert.match(trigHtml, /在以下地域拥有条约港：/);

  const effHtml = stripTags(interpretParadoxScriptHtml(`{
    create_bidirectional_truce = { country = c:GBR months = 300 }
    set_pop_literacy = { literacy_rate = { value = 0.75 } }
  }`, null, "country", PDX_MODES.EFFECT));
  assert.match(effHtml, /签署双向停战协议（持续 300 个月）/);
  assert.match(effHtml, /将该人群识字率设为/);

  globalThis.localeRuntime.current = "en";
  const enHtml = stripTags(interpretParadoxScriptHtml(`{
    create_bidirectional_truce = { country = c:GBR months = 300 }
    produced_bureaucracy > 1000
  }`, null, "country", PDX_MODES.EFFECT));
  assert.match(enHtml, /Establish bidirectional truce with .* \(for 300 months\)/);
  assert.match(enHtml, /Produced bureaucracy > 1000/);
}

console.log(
  `check_pdx_decision_deep_syntax: OK (${totalDecisionCardsChecked} full bilingual decision cards, ${totalPlainSectionsChecked} plain sections, 0 raw blocks, 0 raw pairs)`,
);
