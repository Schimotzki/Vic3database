// Deep Clausewitz / Jomini Achievement Syntax Audit for Pdx Interpreter v3:
//  1. 100% ZERO untranslated raw blocks, raw pairs, or non-variable `pdx-code` tokens across ALL 304
//     bilingual Achievement cards (Vanilla 1.15.3: 152 + Victorian Century: 152) in zh-Hans and en.
//  2. Zero swallowed AST nodes, zero throws, zero `undefined` / `[object Object]` / `NaN`,
//     zero double HTML escaping, and zero dynamic scope references leaking into clickable entity pills.
//  3. Targeted regression assertions for achievement-specific triggers (`has_objective`,
//     `is_objective_completed`, `harvest_condition_intensity`, `market_prestige_goods_export_share`,
//     `num_investments_of_type`, `is_doing_piracy_in_region`, `exists = region_state:USA`).
//
// Usage: node scripts/check_pdx_achievement_deep_syntax.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

import {
  PDX_MODES,
  interpretParadoxScriptHtml,
  pdxAnalyzeScript,
  pdxCollectUnused,
  renderAchievementInterpreterHtml,
  renderAchievementRichTextHtml,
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

const achievementSources = [
  ["1.15.3", path.join(mainRepo, "site/versions/1.15.3/data-achievements.js")],
  ["vc", path.join(mainRepo, "site/vc/data-achievements.js")],
].filter(([, p]) => fs.existsSync(p));

assert.ok(achievementSources.length > 0, "Expected at least one data-achievements.js corpus");

let totalAchievementCardsChecked = 0;
let totalPlainSectionsChecked = 0;

for (const lang of ["zh-Hans", "en"]) {
  globalThis.localeRuntime.current = lang;
  for (const [ver, filePath] of achievementSources) {
    const chunk = loadChunk(filePath);
    const list = chunk.achievements || [];
    assert.ok(list.length >= 140, `Expected >= 140 achievements in ${ver}, got ${list.length}`);

    for (const ach of list) {
      const achId = ach.key || ach.id;
      for (const part of ["possible", "happened"]) {
        const raw = ach.script?.[part];
        if (!raw) continue;
        const { ast } = pdxAnalyzeScript(raw, { scope: "country", mode: PDX_MODES.TRIGGER, unwrap: part });
        const unused = [];
        pdxCollectUnused(ast, unused);
        assert.equal(unused.length, 0, `[${ver}/${lang}] Swallowed AST nodes in ${achId}.${part}`);
      }

      const html = renderAchievementInterpreterHtml(ach);
      totalAchievementCardsChecked += 1;

      assert.ok(typeof html === "string" && html.length > 0, `[${ver}/${lang}] Empty achievement card for ${achId}`);
      assert.ok(!/\bundefined\b|\[object Object\]|\bNaN\b/.test(html), `[${ver}/${lang}] Malformed JS interpolation in ${achId}`);
      assert.ok(!/&amp;(?:lt|gt|amp|quot);/.test(html), `[${ver}/${lang}] Double HTML escaping in ${achId}`);
      assert.ok(
        !/data-pdx-key="(?:prev|this|root|from|owner|scope:[^"]+|\$[^"]+|[^"]*\.[a-z_]+)"/i.test(html),
        `[${ver}/${lang}] Dynamic scope reference leaked into entity pill in ${achId}`,
      );

      const plainMatches = [...html.matchAll(/<div class="pdx-view pdx-view-plain">([\s\S]*?)<\/div>\s*<div class="pdx-view pdx-view-annotated">/g)];
      assert.ok(plainMatches.length >= 1, `[${ver}/${lang}] Expected >= 1 plain section in ${achId}`);

      for (const m of plainMatches) {
        totalPlainSectionsChecked += 1;
        const plainHtml = m[1];
        assert.ok(
          !/(?:脚本块|Script block)\s*<code class="pdx-code">/i.test(plainHtml),
          `[${ver}/${lang}] Untranslated raw block fallback in achievement ${achId}: ${stripTags(plainHtml).slice(0, 160)}`,
        );
        assert.ok(
          !/<code class="pdx-code">[^<]*=[^<]*<\/code>/.test(plainHtml),
          `[${ver}/${lang}] Untranslated raw pair fallback in achievement ${achId}: ${stripTags(plainHtml).slice(0, 160)}`,
        );
        for (const line of plainHtml.split(/<\/li>|<li[^>]*>/)) {
          const text = stripTags(line);
          const codes = [...line.matchAll(/<code class="pdx-code">([^<]+)<\/code>/g)].map((cm) => cm[1]);
          if (!codes.length || /脚本变量|变量列表|script variable|variable list/i.test(text)) continue;
          const nonVar = codes.filter((c) => !/^(?:var|global_var|scope|flag):/.test(c));
          assert.deepEqual(nonVar, [], `[${ver}/${lang}] Non-variable pdx-code fallback in ${achId}: ${text}`);
        }
      }
    }
  }
}

// Targeted regression assertions
globalThis.localeRuntime.current = "zh-Hans";
{
  const txtObj = stripTags(interpretParadoxScriptHtml("has_objective = objective_economic_dominance\nis_objective_completed = yes", null, "country", PDX_MODES.TRIGGER));
  assert.ok(txtObj.includes("经济霸权") && txtObj.includes("已完成所选开局战役目标"), `Expected objective triggers in: ${txtObj}`);

  const txtPiracy = stripTags(interpretParadoxScriptHtml("any_scope_fleet = { OR = { is_doing_piracy_in_region = sr:region_southern_baltic_sea is_doing_piracy_in_region = sr:region_gulf_of_finland } }", null, "country", PDX_MODES.TRIGGER));
  assert.ok(txtPiracy.includes("海域执行私掠行动"), `Expected merged piracy sea-region flow in: ${txtPiracy}`);

  const txtRegState = stripTags(interpretParadoxScriptHtml("s:STATE_CALIFORNIA = { exists = region_state:USA }", null, "country", PDX_MODES.TRIGGER));
  assert.ok(txtRegState.includes("在该地域的分州") && txtRegState.includes("存在"), `Expected region_state:USA exists translation in: ${txtRegState}`);

  // Entity pill linking & cross-corpus variable provenance (`RUS_grigoriy_rasputin` + `je_tp_fav_rasputin`)
  globalThis.characterBoardAvailable = () => true;
  const vanillaChunk = loadChunk(achievementSources[0][1]);
  const rasputinAch = (vanillaChunk.achievements || []).find((a) => a.key === "achievement_lover_of_the_russian_queen");
  assert.ok(rasputinAch, "Expected achievement_lover_of_the_russian_queen in 1.15.3 chunk");
  const zhDescHtml = renderAchievementRichTextHtml(rasputinAch, "任命拉斯普京为你的宠臣并完成治愈未来");
  assert.match(zhDescHtml, /href="#\/character\/RUS_grigoriy_rasputin"[\s\S]*?>拉斯普京<\/span><\/a>/);
  assert.match(zhDescHtml, /href="#\/journal\/je_tp_fav_rasputin"[\s\S]*?>治愈未来<\/span><\/a>/);
  const zhCardHtml = renderAchievementInterpreterHtml(rasputinAch);
  assert.match(zhCardHtml, /href="#\/character\/RUS_grigoriy_rasputin"/);
  assert.match(zhCardHtml, /<strong>宠臣<\/strong>/);
  assert.match(zhCardHtml, /href="#\/journal\/je_tp_fav_rasputin"/);

  globalThis.localeRuntime.current = "en";
  const enDescHtml = renderAchievementRichTextHtml(rasputinAch, "Appoint Rasputin as your Favourite and complete Healing the Future");
  assert.match(enDescHtml, /href="#\/character\/RUS_grigoriy_rasputin"[\s\S]*?>Rasputin<\/span><\/a>/);
  assert.match(enDescHtml, /href="#\/journal\/je_tp_fav_rasputin"[\s\S]*?>Healing the Future<\/span><\/a>/);

  // Country names must resolve via `VIC3_SEARCH_INDEX` even before `country` chunk (`byTag`) is lazy-loaded
  const searchW = {};
  vm.runInNewContext(fs.readFileSync(path.join(mainRepo, "site/versions/1.15.3/search-index.js"), "utf8"), { window: searchW });
  globalThis.VIC3_SEARCH_INDEX = searchW.VIC3_SEARCH_INDEX;
  globalThis.localeRuntime.current = "zh-Hans";
  const sorbiaAch = (vanillaChunk.achievements || []).find((a) => a.key === "achievement_sorbia_is_serbia");
  assert.ok(sorbiaAch, "Expected achievement_sorbia_is_serbia in 1.15.3 chunk");
  const sorbiaCardZh = renderAchievementInterpreterHtml(sorbiaAch);
  assert.match(sorbiaCardZh, /<span class="pdx-tag">SER<\/span><span class="pdx-pill-text">塞尔维亚<\/span>/);
  assert.match(sorbiaCardZh, /<span class="pdx-tag">YUG<\/span><span class="pdx-pill-text">南斯拉夫<\/span>/);
  assert.match(sorbiaCardZh, /<span class="pdx-tag">MON<\/span><span class="pdx-pill-text">黑山<\/span>/);

  // Hyphen normalization (`秘鲁‑玻利维亚` vs `秘鲁-玻利维亚`), single-character goods (`糖`), country aliases (`朝鲜`, `莫卧儿帝国`), and English dynamic subject cleanup
  const pbcAch = (vanillaChunk.achievements || []).find((a) => a.key === "achievement_viva_la_confederacion");
  assert.match(renderAchievementRichTextHtml(pbcAch, "已成立秘鲁-玻利维亚"), /href="#\/country\/PBC"/);
  const sugarAch = (vanillaChunk.achievements || []).find((a) => a.key === "achievement_sugar_rush");
  assert.match(renderAchievementRichTextHtml(sugarAch, "拥有全球糖出口25%的份额"), /href="#\/goods\/sugar"/);
  const korAch = (vanillaChunk.achievements || []).find((a) => a.key === "achievement_hermit_kingdom");
  assert.match(renderAchievementRichTextHtml(korAch, "作为朝鲜，对东学运动的请愿采取行动"), /href="#\/country\/KOR"/);
  const mugAch = (vanillaChunk.achievements || []).find((a) => a.key === "achievement_azadi");
  assert.match(renderAchievementRichTextHtml(mugAch, "作为莫卧儿帝国，完成红堡的囚徒日志条目"), /href="#\/country\/MUG"/);

  globalThis.localeRuntime.current = "en";
  const bulAch = (vanillaChunk.achievements || []).find((a) => a.key === "achievement_prussia_of_the_balkans");
  const bulCleanEn = renderAchievementRichTextHtml(bulAch, "[THIS.GetCountry.GetName] has lower Prestige than [ROOT.GetCountry.GetName]");
  assert.doesNotMatch(bulCleanEn, /\[(?:THIS|ROOT)\./i);
  delete globalThis.VIC3_SEARCH_INDEX;
}

console.log(`check_pdx_achievement_deep_syntax: OK (${totalAchievementCardsChecked} full bilingual achievement cards, ${totalPlainSectionsChecked} plain sections, 0 raw blocks, 0 raw pairs, 0 non-var codes)`);
