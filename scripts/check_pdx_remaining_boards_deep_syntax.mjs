// Deep Clausewitz / Jomini Remaining-Boards Syntax Audit for Pdx Interpreter v3:
//  Verifies zero untranslated raw blocks or raw non-variable tokens across all 5 remaining boards
//  in zh-Hans and en:
//    1. Laws & Law Groups (`is_visible`, `can_enact`, `enable`, `change_allowed_trigger`)
//    2. Ideologies (`character_requirements`, `interest_group_leader_weight`, `non_interest_group_leader_weight`)
//    3. Interest Group Flavor Rules (`condition_raw`)
//    4. Country Variants (Flag variants, Dynamic country names, Dynamic map colors)
//    5. State Region Dynamic Names (`dynamic_name_variants` + ERWR slim standalone sandbox)
//
// Usage: node scripts/check_pdx_remaining_boards_deep_syntax.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mainRepo = fs.existsSync(path.resolve(root, "../../site/versions/1.15.3"))
  ? path.resolve(root, "../..")
  : root;

function loadChunk(filePath) {
  const w = {};
  vm.runInNewContext(fs.readFileSync(filePath, "utf8"), { window: w }, { filename: filePath });
  return w.VIC3_DATA_CHUNK || w.VIC3_COUNTRY_FLAGS || {};
}

function createSandbox(lang, useSlim = false, subsiteDir = "") {
  const sb = {
    window: {},
    document: { querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    localeRuntime: { current: lang },
    t: (k, fb) => (typeof fb === "string" ? fb : k),
    escapeHtml: (s) => String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m])),
    formatContentScript: (s) => String(s || "").trim(),
    entityText: (o) => o?.name || o?.key || "",
    conceptHref: (k, id) => `#/${k}/${id}`,
    conceptPill: ({ label }) => `<span>${label}</span>`,
    conceptTooltipMetadata: () => ({}),
    localizedNumber: (n) => String(n),
    console,
    URL,
    Set,
    Map,
  };
  sb.window = sb;
  sb.globalThis = sb;
  const ctx = vm.createContext(sb);
  if (!useSlim) {
    vm.runInContext(fs.readFileSync(path.join(root, "site/app/paradox-script-localization.js"), "utf8"), ctx);
    vm.runInContext(fs.readFileSync(path.join(root, "site/app/paradox-script-modifier-icons.js"), "utf8"), ctx);
  } else if (subsiteDir) {
    vm.runInContext(fs.readFileSync(path.join(subsiteDir, "app/paradox-script-localization.js"), "utf8"), ctx);
    vm.runInContext(fs.readFileSync(path.join(subsiteDir, "app/paradox-script-modifier-icons.js"), "utf8"), ctx);
    const msgs = {};
    for (const locFile of ["locale-regions.zh-Hans.js", "locale-countries-1.zh-Hans.js"]) {
      const fp = path.join(subsiteDir, locFile);
      if (!fs.existsSync(fp)) continue;
      const lw = { VIC3_LOCALE_CHUNKS: {} };
      vm.runInNewContext(fs.readFileSync(fp, "utf8"), { window: lw });
      for (const chunkObj of Object.values(lw.VIC3_LOCALE_CHUNKS || {})) {
        Object.assign(msgs, chunkObj?.messages || {});
      }
    }
    ctx.translateMessage = (k, fb = "") => msgs[k] || fb;
  }
  vm.runInContext(fs.readFileSync(path.join(root, "site/app/paradox-script-interpreter.js"), "utf8"), ctx);
  return ctx;
}

const baseDir = path.join(mainRepo, "site/versions/1.15.3");
const lawsChunk = loadChunk(path.join(baseDir, "data-laws.js"));
const ideoChunk = loadChunk(path.join(baseDir, "data-ideologies.js"));
const regionChunk = loadChunk(path.join(baseDir, "data-regions.js"));
const flagsData = loadChunk(path.join(mainRepo, "site/assets/flags/country-flags.js"));
const countryChunks = fs.readdirSync(baseDir)
  .filter((f) => /^data-countries(-\d+)?\.js$/.test(f))
  .map((f) => loadChunk(path.join(baseDir, f)));

let checkedSections = 0;
const counts = {
  laws: 0,
  ideologyReq: 0,
  ideologyWeight: 0,
  igFlavor: 0,
  dynName: 0,
  mapColor: 0,
  flag: 0,
  stateName: 0,
};

function assertCleanCard(html, tag) {
  assert.ok(typeof html === "string", `[${tag}] Non-string output`);
  assert.doesNotMatch(html, /\bundefined\b|\[object Object\]|\bNaN\b/, `[${tag}] Malformed interpolation`);
  assert.doesNotMatch(html, /&amp;(?:lt|gt|amp|quot);/, `[${tag}] Double HTML escaping`);
  assert.doesNotMatch(
    html,
    /data-pdx-key="(?:prev|this|root|from|owner|scope:[^"]+|\$[^"]+|[^"]*\.[a-z_]+)"/i,
    `[${tag}] Dynamic scope reference leaked into clickable entity pill`,
  );
  for (const pm of html.matchAll(/<div class="pdx-view pdx-view-plain">([\s\S]*?)<\/div>\s*<div class="pdx-view pdx-view-annotated">/g)) {
    checkedSections += 1;
    const plain = pm[1];
    const rawBlock = plain.match(/<span class="pdx-badge">(?:脚本块|Block)<\/span><span class="pdx-condition-text"><code class="pdx-code">([^<]+)<\/code><\/span>/);
    assert.equal(rawBlock, null, `[${tag}] Untranslated raw block: ${rawBlock?.[1]}`);
    for (const m of plain.matchAll(/(.{0,35})<code class="pdx-code">([^<]+)<\/code>/g)) {
      const [, before, tok] = m;
      if (/变量|variable|flag|标记|作用域/.test(before) || /^(?:var|global_var|scope):/i.test(tok)) continue;
      assert.fail(`[${tag}] Untranslated non-variable pdx-code "${tok}" in context: ${before}`);
    }
  }
}

for (const lang of ["zh-Hans", "en"]) {
  const ctx = createSandbox(lang);

  // 1. Laws
  for (const law of lawsChunk.laws || []) {
    const group = (lawsChunk.lawGroups || []).find((g) => g.key === law.group_key) || null;
    if (law.is_visible?.raw || law.can_enact?.raw || group?.enable?.raw || group?.change_allowed_trigger?.raw) {
      const html = ctx.renderLawConditionInterpreterHtml(law, group);
      counts.laws += 1;
      assertCleanCard(html, `${lang}:law:${law.key}`);
    }
  }

  // 2. Ideologies
  for (const ideo of ideoChunk.ideologies || []) {
    const req = ideo.character_requirements || {};
    if (req.country?.raw || req.interest_group_leader?.raw || req.non_interest_group_leader?.raw) {
      const html = ctx.renderIdeologyRequirementsInterpreterHtml(ideo);
      counts.ideologyReq += 1;
      assertCleanCard(html, `${lang}:ideo-req:${ideo.key}`);
    }
    for (const [wk, w] of [["ig", ideo.interest_group_leader_weight], ["country", ideo.non_interest_group_leader_weight]]) {
      for (const [idx, entry] of (w?.entries || []).entries()) {
        if (!entry.condition_raw) continue;
        const html = ctx.renderIdeologyWeightEntryConditionHtml(entry, wk);
        counts.ideologyWeight += 1;
        assert.ok(html.includes("pdx-card-compact"), `[${lang}:ideo-w:${ideo.key}:${idx}] Expected compact card`);
        assertCleanCard(html, `${lang}:ideo-w:${ideo.key}:${wk}[${idx}]`);
      }
    }
  }

  // 3. IG flavors
  for (const ig of ideoChunk.interestGroups || []) {
    for (const fl of ig.flavors || []) {
      for (const [idx, r] of (fl.rules || []).entries()) {
        if (!r.condition_raw) continue;
        const html = ctx.renderInterestGroupRuleConditionHtml(r);
        counts.igFlavor += 1;
        assertCleanCard(html, `${lang}:ig:${ig.key}:${fl.key}[${idx}]`);
      }
    }
  }

  // 4. Country dynamic names, map colors, and country IG applied rules
  for (const cd of countryChunks) {
    for (const c of cd.countries || []) {
      for (const [idx, v] of (c.dynamicNameVariants || []).entries()) {
        if (!v.trigger_raw) continue;
        const html = ctx.renderCountryVariantConditionHtml(v.trigger_raw, { key: "trigger", unwrap: "trigger" });
        counts.dynName += 1;
        assertCleanCard(html, `${lang}:dynName:${c.tag}[${idx}]`);
      }
      for (const [idx, r] of (c.dynamicMapColorRules || []).entries()) {
        if (!r.possible_raw) continue;
        const html = ctx.renderCountryVariantConditionHtml(r.possible_raw, { key: "possible", unwrap: "possible" });
        counts.mapColor += 1;
        assertCleanCard(html, `${lang}:mapColor:${c.tag}[${idx}]`);
      }
      for (const ig of c.interestGroups || []) {
        for (const [idx, r] of (ig.applied_rules || []).entries()) {
          if (!r.condition_raw) continue;
          const html = ctx.renderInterestGroupRuleConditionHtml(r);
          counts.igFlavor += 1;
          assertCleanCard(html, `${lang}:countryIg:${c.tag}:${ig.key}[${idx}]`);
        }
      }
    }
  }

  // 5. Country flags
  for (const [tag, info] of Object.entries(flagsData)) {
    for (const [idx, v] of (info?.variants || []).entries()) {
      if (!v.triggerRaw) continue;
      const html = ctx.renderCountryVariantConditionHtml(v.triggerRaw, { key: "trigger", unwrap: "trigger" });
      counts.flag += 1;
      assertCleanCard(html, `${lang}:flag:${tag}[${idx}]`);
    }
  }

  // 6. State dynamic names
  for (const sr of regionChunk.stateRegions || []) {
    for (const [idx, v] of (sr.dynamic_name_variants || []).entries()) {
      if (!v.trigger_raw) continue;
      const html = ctx.renderDynamicStateNameConditionHtml(v.trigger_raw);
      counts.stateName += 1;
      assertCleanCard(html, `${lang}:stateName:${sr.key}[${idx}]`);
    }
  }

  // Targeted phrase checks
  const sakhalinSr = (regionChunk.stateRegions || []).find((s) => s.key === "STATE_SAKHALIN");
  const sakhalinHtml = (sakhalinSr?.dynamic_name_variants || [])
    .filter((v) => v.trigger_raw)
    .map((v) => ctx.renderDynamicStateNameConditionHtml(v.trigger_raw))
    .join("\n");
  assert.match(sakhalinHtml, lang === "zh-Hans" ? /库页岛|千岛群岛/ : /Sakhalin|Kuril Islands/, "Expected Sakhalin/Kuril province group shortcut");
}

// 7. ERWR subsite inline dynamic state-name check (no full 2.7MB localization table)
const erwrDir = path.join(mainRepo, "site/explorable-real-world-resources");
let erwrInlineChecked = 0;
if (fs.existsSync(erwrDir)) {
  const erwrCtx = createSandbox("zh-Hans", true, erwrDir);
  const erwrRegions = loadChunk(path.join(erwrDir, "data-regions.js"));
  for (const sr of erwrRegions.stateRegions || []) {
    for (const [idx, v] of (sr.dynamic_name_variants || []).entries()) {
      if (!v.trigger_raw) continue;
      const html = erwrCtx.renderDynamicStateNameConditionHtml(v.trigger_raw, { inline: true });
      erwrInlineChecked += 1;
      assert.ok(html.includes("pdx-inline-list"), `Expected inline list for ERWR state ${sr.key}[${idx}]`);
      assert.doesNotMatch(html, /\bx[0-9A-Fa-f]{6}\b/, `Hex province code leaked in ERWR state ${sr.key}[${idx}]`);
      assert.doesNotMatch(html, /\bundefined\b|\[object Object\]/, `Malformed ERWR output for ${sr.key}[${idx}]`);
    }
  }
}

console.log(JSON.stringify({
  check_pdx_remaining_boards_deep_syntax: "ok",
  checkedSections,
  counts,
  erwrInlineChecked,
}, null, 2));
