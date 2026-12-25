// Direct ES Module unit tests for scripts/pdx-interpreter/*.mjs (Pdx Interpreter v3)
// Verifies:
//  1. Pure ESM direct import & DAG execution without bundler
//  2. Parser edge cases (BOM, comments, 8 operators, escapes, multiline strings, line numbers, unused tracking)
//  3. Tri-modal rule registry invariants (duplicate key guard, homonymous Trigger vs Effect isolation, shared fallback)
//  4. Node `vm` sandbox contract compatibility (`build_wiki.mjs` & `build_pdx_script_localization.mjs` patterns)
//  5. Bundle determinism (`build_pdx_interpreter.mjs` output matches disk byte-for-byte with CRLF)
//
// Usage: node scripts/check_pdx_interpreter_modules.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

import {
  assertUniqueTopLevelSymbols,
  buildInterpreterBundleText,
  collectTopLevelSymbols,
  stripModuleSyntax,
} from "./build_pdx_interpreter.mjs";
import {
  PDX_DEFAULT_REGISTRY,
  PDX_MODES,
  PDX_MODULE_FILES,
  interpretParadoxScriptHtml,
  parseParadoxScript,
  pdxAnalyzeScript,
  pdxAstSignature,
  pdxCollectUnused,
  pdxCreateContext,
  pdxCreateRuleRegistry,
  pdxRegisterPairRules,
  pdxUnwrapSection,
  pdxWeightCards,
  renderLawAmendmentConditionInterpreterHtml,
  renderLawAmendmentEffectsInterpreterHtml,
  renderParadoxConditionCardHtml,
  renderParadoxNameVariantsHtml,
  renderParadoxWeightPlainHtml,
  renderPdxConditionNodesHtml,
} from "./pdx-interpreter/index.mjs";
import { pdxWeightCards as standaloneWeightCards } from "./pdx-interpreter/07-effect-and-weight.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Ensure global `t` fallback exists when running pure ESM outside browser
globalThis.t = globalThis.t || ((k, fb) => (typeof fb === "string" ? fb : k));
globalThis.localeRuntime = globalThis.localeRuntime || { current: "zh-Hans" };

// 1. Parser unit tests
{
  const src = `\uFEFF# leading comment\npossible = {\n  level >= 5\n  c:GBR ?= { has_war_with != root }\n  desc = "hello \\"world\\"\nline2"\n  values = { 10 20 }\n}`;
  const ast = parseParadoxScript(src);
  assert.equal(ast.length, 1);
  assert.equal(ast[0].kind, "block");
  assert.equal(ast[0].key, "possible");
  assert.equal(ast[0].line, 2);
  assert.equal(ast[0].endLine, 8);

  const unwrapped = pdxUnwrapSection(ast, "possible");
  assert.equal(unwrapped.length, 4);
  assert.deepEqual(
    unwrapped.map((n) => [n.kind, n.key || "", n.op || ""]),
    [
      ["pair", "level", ">="],
      ["block", "c:GBR", "?="],
      ["pair", "desc", "="],
      ["block", "values", "="],
    ],
  );
  assert.equal(unwrapped[2].value, 'hello "world"\nline2');
  assert.equal(unwrapped[3].children.length, 2);
  assert.equal(unwrapped[3].children[0].kind, "value");
  assert.equal(pdxCollectUnused(ast).length > 0, true);

  const sigA = pdxAstSignature(parseParadoxScript("any_scope_state = { level >= 5 }")[0]);
  const sigB = pdxAstSignature(parseParadoxScript("\n\nany_scope_state = {\n  level >= 5\n}\n")[0]);
  assert.equal(sigA, sigB, "pdxAstSignature must be invariant to whitespace and line numbers");
}

// 2. Tri-modal rule registry invariants (duplicate key guard + homonymous Trigger/Effect isolation)
{
  const reg = pdxCreateRuleRegistry();

  reg.registerPairRules("trigger", {
    sample_key: (node) => ({ kind: "leaf", html: `TRIGGER:${node.value}` }),
    only_trigger: (node) => ({ kind: "leaf", html: `ONLY_T:${node.value}` }),
  });
  reg.registerPairRules("effect", {
    sample_key: (node) => ({ kind: "leaf", html: `EFFECT:${node.value}` }),
    only_effect: (node) => ({ kind: "leaf", html: `ONLY_E:${node.value}` }),
  });
  reg.registerPairRules("shared", {
    shared_key: (node) => ({ kind: "leaf", html: `SHARED:${node.value}` }),
  });

  // Duplicate guards must throw immediately
  assert.throws(
    () => reg.registerPairRules("trigger", { sample_key: () => null }),
    /Duplicate pair rule "sample_key" registered in mode "trigger"/,
  );
  reg.registerBlockRules("effect", { sample_block: () => ({ kind: "leaf", html: "B_EFF" }) });
  assert.throws(
    () => reg.registerBlockRules("effect", { sample_block: () => null }),
    /Duplicate block rule "sample_block" registered in mode "effect"/,
  );
  reg.registerPairMatcher("trigger", "m1", () => undefined);
  assert.throws(
    () => reg.registerPairMatcher("trigger", "m1", () => undefined),
    /Duplicate pair matcher "m1"/,
  );
  reg.registerBlockMatcher("shared", "bm1", () => undefined);
  assert.throws(
    () => reg.registerBlockMatcher("shared", "bm1", () => undefined),
    /Duplicate block matcher "bm1"/,
  );
  assert.throws(
    () => reg.registerPairRules("invalid_mode", { a: () => null }),
    /Invalid Paradox interpreter rule mode/,
  );

  // Homonymous key dispatches to the active mode without collision
  const triggerCtx = pdxCreateContext({ mode: PDX_MODES.TRIGGER });
  const effectCtx = pdxCreateContext({ mode: PDX_MODES.EFFECT });
  assert.deepEqual(reg.dispatchPair({ key: "sample_key", value: "1" }, triggerCtx), {
    handled: true,
    value: { kind: "leaf", html: "TRIGGER:1" },
  });
  assert.deepEqual(reg.dispatchPair({ key: "sample_key", value: "1" }, effectCtx), {
    handled: true,
    value: { kind: "leaf", html: "EFFECT:1" },
  });

  // Shared key works in all modes; unambiguous effect-only key falls back cleanly
  assert.equal(reg.dispatchPair({ key: "shared_key", value: "x" }, triggerCtx).value.html, "SHARED:x");
  assert.equal(reg.dispatchPair({ key: "shared_key", value: "x" }, effectCtx).value.html, "SHARED:x");
  assert.equal(reg.dispatchPair({ key: "only_effect", value: "y" }, triggerCtx).value.html, "ONLY_E:y");

  // Active-mode dynamic Matcher MUST beat cross-mode fallback exact rules
  reg.registerPairMatcher("trigger", "prefix_foo_matcher", (node) => (
    node.key.startsWith("foo_") ? { kind: "leaf", html: `TRIG_MATCHER:${node.key}` } : undefined
  ));
  reg.registerPairRules("effect", {
    foo_bar: () => ({ kind: "leaf", html: "EFF_EXACT:foo_bar" }),
  });
  assert.equal(
    reg.dispatchPair({ key: "foo_bar", value: "yes" }, triggerCtx).value.html,
    "TRIG_MATCHER:foo_bar",
    "Active trigger matcher must not be hijacked by cross-mode effect exact rule",
  );
  assert.equal(
    reg.dispatchPair({ key: "foo_bar", value: "yes" }, effectCtx).value.html,
    "EFF_EXACT:foo_bar",
    "Effect mode still hits its own exact rule first",
  );

  // Pair returning explicit `null` must report `handled: true, value: null` (silent suppression)
  reg.registerPairRules("trigger", { silent_pair: () => null });
  assert.deepEqual(reg.dispatchPair({ key: "silent_pair", value: "1" }, triggerCtx), { handled: true, value: null });
  assert.deepEqual(reg.dispatchPair({ key: "unregistered_pair", value: "1" }, triggerCtx), { handled: false, value: null });

  // Block returning explicit `null` must report `handled: true` so dispatcher does not emit unknown-block fallback
  reg.registerBlockRules("trigger", { empty_or: () => null });
  const nullBlockRes = reg.dispatchBlock({ key: "empty_or", children: [] }, triggerCtx);
  assert.deepEqual(nullBlockRes, { handled: true, value: null });
  const unknownBlockRes = reg.dispatchBlock({ key: "totally_unknown_block", children: [] }, triggerCtx);
  assert.deepEqual(unknownBlockRes, { handled: false, value: null });

  const defaultStats = PDX_DEFAULT_REGISTRY.stats();
  assert.equal(defaultStats.pairCounts.trigger > 50, true, "Default trigger pair rules populated");
  assert.equal(defaultStats.pairCounts.effect >= 25, true, "Default effect pair rules populated");
  assert.equal(defaultStats.blockCounts.trigger >= 25, true, "Default trigger block rules populated");
  assert.equal(defaultStats.blockCounts.effect >= 10, true, "Default effect block rules populated");
  assert.equal(defaultStats.blockCounts.shared >= 7, true, "Default shared block rules populated (including limit)");
}

// 2b. End-to-end tri-modal context switching probes (Weight reachability, Effect `if { limit }` -> Trigger switch, standalone 07 import, bundler guards)
{
  // Standalone sub-module 07 function works directly
  assert.equal(standaloneWeightCards, pdxWeightCards);
  const outCards = [];
  standaloneWeightCards(parseParadoxScript("if = { limit = { is_powerful = yes } add = 5 }"), [], pdxCreateContext({ mode: PDX_MODES.WEIGHT, scope: "ig" }), outCards);
  assert.equal(outCards.length, 1);

  // Register unique non-corpus probe keys in weight / trigger / effect on default registry
  pdxRegisterPairRules("weight", {
    __v3_weight_only_probe__: (node) => ({ kind: "leaf", html: `WEIGHT_PROBE:${node.value}` }),
    __v3_homonym_probe__: (node) => ({ kind: "leaf", html: `AS_WEIGHT:${node.value}` }),
  });
  pdxRegisterPairRules("trigger", {
    __v3_homonym_probe__: (node) => ({ kind: "leaf", html: `AS_TRIGGER:${node.value}` }),
    __v3_silent_probe__: () => null,
  });
  pdxRegisterPairRules("effect", {
    __v3_homonym_probe__: (node) => ({ kind: "leaf", html: `AS_EFFECT:${node.value}` }),
  });

  // Weight mode reaches `"weight"` rules, while `if { limit }` inside weight switches back to `"trigger"`, and `raw` weight cards render `card.items` (TechDebt D-02)
  const wCards = [];
  pdxWeightCards(
    parseParadoxScript("if = { limit = { __v3_homonym_probe__ = lim } add = 10 } __v3_weight_only_probe__ = 42"),
    [],
    pdxCreateContext({ mode: PDX_MODES.WEIGHT, scope: "ig" }),
    wCards,
  );
  assert.equal(wCards.length, 2);
  assert.equal(wCards[0].chain[0].items[0].html, "AS_TRIGGER:lim", "Weight if-limit must evaluate in trigger modality");
  assert.equal(wCards[1].items[0].html, "WEIGHT_PROBE:42", "Weight body must reach weight modality rules");
  const wRendered = renderParadoxWeightPlainHtml("join_weight = { value = 1 if = { limit = { __v3_homonym_probe__ = wlim } add = 3 } __v3_weight_only_probe__ = 99 }");
  assert.match(wRendered, /AS_TRIGGER:wlim/, "renderParadoxWeightPlainHtml must run in weight mode and switch limit to trigger");
  assert.match(wRendered, /WEIGHT_PROBE:99/, "TechDebt D-02: raw weight card must render card.items instead of dropping them");

  // TechDebt D-01: bare `if` without `limit` renders "执行：" / "Execute:" (not "否则，执行："), and `OR` enclosing `if` does not leak `inOrBranch` into `limit`
  const bareIfHtml = interpretParadoxScriptHtml("{ if = { set_variable = x } }", null, "country", PDX_MODES.EFFECT);
  assert.match(bareIfHtml, /执行：/);
  assert.doesNotMatch(bareIfHtml, /否则，执行：/);
  const orNestedIfHtml = interpretParadoxScriptHtml(
    "{ OR = { has_party = yes if = { limit = { trigger_if = { limit = { exists = c:GBR } c:GBR = { has_war_with = root } } } set_variable = y } } }",
    null,
    "country",
  );
  assert.doesNotMatch(orNestedIfHtml, /此项直接成立/, "inOrBranch must not leak from outer OR into if.limit");

  // Effect mode `if { limit }` and iterator `{ limit }` switch `limit` back to `"trigger"` while keeping body in `"effect"`
  const effIfHtml = interpretParadoxScriptHtml(
    "{ if = { limit = { __v3_homonym_probe__ = cond } __v3_homonym_probe__ = act } random_scope_state = { limit = { __v3_homonym_probe__ = iter_cond } __v3_homonym_probe__ = iter_act } }",
    null,
    "country",
    PDX_MODES.EFFECT,
  );
  assert.match(effIfHtml, /AS_TRIGGER:cond/, "Effect if.limit must evaluate as Trigger");
  assert.match(effIfHtml, /AS_EFFECT:act/, "Effect if body must evaluate as Effect");
  assert.match(effIfHtml, /AS_TRIGGER:iter_cond/, "Effect iterator limit block must evaluate as Trigger");
  assert.match(effIfHtml, /AS_EFFECT:iter_act/, "Effect iterator body must evaluate as Effect");

  // Card section auto-infers `effect` mode for `key: "on_created"` when caller omits `mode` (e.g. characters.js)
  const autoEffectCard = renderParadoxConditionCardHtml({
    sections: [
      { key: "inline_trigger", title: "触发条件", raw: "{ __v3_homonym_probe__ = in_trig }", scope: "country" },
      { key: "on_created", title: "创建效果", raw: "{ __v3_homonym_probe__ = in_created }", scope: "character" },
    ],
    scope: "country",
  });
  assert.match(autoEffectCard, /AS_TRIGGER:in_trig/);
  assert.match(autoEffectCard, /AS_EFFECT:in_created/, "on_created section must default to effect mode");

  // Silent null pair rule suppresses output instead of falling back to `<code>`
  const silentRes = pdxAnalyzeScript("{ __v3_silent_probe__ = 1 is_in_power_bloc = yes }");
  assert.equal(silentRes.items.length, 1);
  assert.doesNotMatch(renderPdxConditionNodesHtml(silentRes.items), /__v3_silent_probe__/);

  // Bundler lexical comment/string/regex safety & duplicate top-level symbol guard
  const commentWithKeywords = stripModuleSyntax(
    `import { a } from "./01-parser.mjs";\n/*\n  import tariffs and export duties\n*/\nconst re = /[\\s{}#="<>!?]/;\nconst msg = \`\nimport foo from "./bar"\nexport baz\`;\nexport function demoFn() { return [re, msg]; }\n`,
    "probe.mjs",
  );
  assert.match(commentWithKeywords, /function demoFn\(\)/);
  assert.deepEqual(collectTopLevelSymbols(commentWithKeywords), ["re", "msg", "demoFn"]);
  assert.throws(
    () => assertUniqueTopLevelSymbols([
      { fileName: "a.mjs", code: "function dupHelper() { return 1; }" },
      { fileName: "b.mjs", code: "function dupHelper() { return 2; }" },
    ]),
    /Duplicate top-level symbol "dupHelper" across a\.mjs and b\.mjs/,
  );
}

// 3. Direct ESM rendering across Trigger, Weight, and Effect modalities
{
  globalThis.localeRuntime.current = "zh-Hans";
  const trigHtml = interpretParadoxScriptHtml("has_technology_researched = railways", null, "country", PDX_MODES.TRIGGER);
  assert.match(trigHtml, /已研究科技/);

  const weightHtml = renderParadoxWeightPlainHtml(
    `join_weight = { value = 10 if = { limit = { is_powerful = yes } add = { value = 5 desc = "powerful_ig" } } }`,
    { scope: "ig" },
  );
  assert.match(weightHtml, /\+5/);
  assert.match(weightHtml, /举足轻重/);

  const variantHtml = renderParadoxNameVariantsHtml({
    title: "名称变体",
    raw: `name = { first_valid = { triggered_desc = { desc = party_a trigger = { country_has_monarchy_law = yes } } triggered_desc = { desc = party_b trigger = { always = yes } } } }`,
    scope: "country",
  });
  assert.match(variantHtml, /实行君主制/);

  const amendCondHtml = renderLawAmendmentConditionInterpreterHtml({
    key: "amendment_test",
    possible: { raw: "{ legitimacy >= 75 }" },
    ai_revoke_weight_modifier_raw: "ai_revoke_weight_modifier = { value = 0 add = 10 }",
  });
  assert.match(amendCondHtml, /政府合法性/);
  assert.match(amendCondHtml, /\+10/);

  const amendEffHtml = renderLawAmendmentEffectsInterpreterHtml({
    key: "amendment_test",
    on_activate_raw: "{ set_variable = { name = test_var years = 5 } }",
    on_deactivate_raw: "{ remove_variable = test_var }",
  });
  assert.match(amendEffHtml, /设置脚本变量/);
  assert.match(amendEffHtml, /清除脚本变量/);

  const emptyCard = renderParadoxConditionCardHtml({
    sections: [{ key: "possible", title: "可用条件", raw: "{ always = yes }" }],
  });
  assert.equal(emptyCard, "", "Trivial `always = yes` condition card must suppress empty shell");
}

// 4. `build_wiki.mjs` & `build_pdx_script_localization.mjs` Node vm sandbox contract test
{
  const bundlePath = path.join(root, "site", "app", "paradox-script-interpreter.js");
  const bundleCode = fs.readFileSync(bundlePath, "utf8");

  // Simulate build_wiki.mjs line 543-586 (`vm.runInNewContext` accessing `ctx.pdxAnalyzeScript` & `ctx.renderPdxConditionNodesHtml`)
  const wikiCtx = {
    window: {},
    globalThis: {},
    console,
    localeRuntime: { current: "zh-Hans" },
    t: (key) => key,
    escapeHtml: (v) => String(v ?? ""),
  };
  wikiCtx.window = wikiCtx;
  wikiCtx.globalThis = wikiCtx;
  vm.runInNewContext(bundleCode, wikiCtx, { filename: bundlePath });
  assert.equal(typeof wikiCtx.pdxAnalyzeScript, "function");
  assert.equal(typeof wikiCtx.renderPdxConditionNodesHtml, "function");
  assert.equal(typeof wikiCtx.parseParadoxScript, "function");
  const analyzed = wikiCtx.pdxAnalyzeScript("{ is_in_power_bloc = yes }", { scope: "country" });
  const fp = wikiCtx.renderPdxConditionNodesHtml(analyzed.items).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  assert.equal(fp, "已加入某个国家集团");
  assert.equal(renderPdxConditionNodesHtml(pdxAnalyzeScript("{ is_in_power_bloc = yes }").items).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), fp);
}

// 5. Full-corpus zero-swallowed-node check & exact flattening assertions via direct ESM imports
{
  const mainRepoRoot = fs.existsSync(path.resolve(root, "../../site/versions/1.15.3"))
    ? path.resolve(root, "../..")
    : root;
  const gameRoot = process.env.VIC3_GAME_ROOT || "D:/SteamLibrary/steamapps/common/Victoria 3/game";
  const vcRoot = process.env.VICTORIAN_CENTURY_MOD_ROOT || "D:/SteamLibrary/steamapps/workshop/content/529340/3219394272";

  // Load official script localization table into globalThis so ESM pills resolve official zh/en names
  const locCtx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, "site/app/paradox-script-localization.js"), "utf8"), locCtx);
  vm.runInNewContext(fs.readFileSync(path.join(root, "site/app/paradox-script-modifier-icons.js"), "utf8"), locCtx);
  globalThis.PDX_SCRIPT_LOC = locCtx.window.PDX_SCRIPT_LOC;
  globalThis.PDX_MODIFIER_ICONS = locCtx.window.PDX_MODIFIER_ICONS;
  globalThis.PDX_JOURNAL_ICONS = locCtx.window.PDX_JOURNAL_ICONS;

  const loadChunk = (p) => {
    const w = {};
    vm.runInNewContext(fs.readFileSync(p, "utf8"), { window: w });
    return w.VIC3_DATA_CHUNK || {};
  };

  const companySets = [
    ["v1.15.1", path.join(root, "site/versions/1.15.1/data-companies.js")],
    ["v1.15.2", path.join(mainRepoRoot, "site/versions/1.15.2/data-companies.js")],
    ["v1.15.3", path.join(mainRepoRoot, "site/versions/1.15.3/data-companies.js")],
    ["vc", path.join(mainRepoRoot, "Victorian Century Database/data-companies.js")],
  ].filter(([, p]) => fs.existsSync(p)).map(([tag, p]) => [tag, loadChunk(p).companies || []]);

  let checkedAstSections = 0;
  for (const lang of ["zh-Hans", "en"]) {
    globalThis.localeRuntime.current = lang;
    for (const [setName, companies] of companySets) {
      for (const company of companies) {
        for (const field of ["possible_raw", "potential_raw", "attainable_raw", "prestige_goods_trigger_raw"]) {
          const raw = company[field];
          if (!raw || !String(raw).trim()) continue;
          const { ast } = pdxAnalyzeScript(raw, { company, scope: "country" });
          checkedAstSections += 1;
          const lost = pdxCollectUnused(ast);
          assert.equal(lost.length, 0, `Swallowed AST nodes in ${setName}/${company.key}/${field}/${lang}: ${lost.map((n) => n.key || n.value).join(",")}`);
        }
      }
    }
  }

  // Raw party files zero-swallow check
  for (const base of [gameRoot, vcRoot]) {
    const dir = path.join(base, "common", "parties");
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".txt"))) {
      const fileText = fs.readFileSync(path.join(dir, f), "utf8");
      const lines = fileText.replace(/^\uFEFF/, "").split(/\r?\n/);
      for (const lang of ["zh-Hans", "en"]) {
        globalThis.localeRuntime.current = lang;
        const top = parseParadoxScript(fileText);
        for (const party of top) {
          for (const sec of party.children || []) {
            if (!["name", "valid_for_country", "available_for_interest_group", "join_weight"].includes(sec.key)) continue;
            const raw = lines.slice(sec.line - 1, sec.endLine).join("\n");
            let ast = null;
            if (sec.key === "join_weight") {
              renderParadoxWeightPlainHtml(raw, { scope: "ig", onAst: (a) => { ast = a; } });
            } else if (sec.key === "name") {
              renderParadoxNameVariantsHtml({ title: "name", raw, scope: "country", onAst: (a) => { ast = a; } });
            } else {
              ast = pdxAnalyzeScript(raw, { scope: sec.key === "valid_for_country" ? "country" : "ig", unwrap: sec.key }).ast;
            }
            checkedAstSections += 1;
            const lost = pdxCollectUnused(ast || []);
            assert.equal(lost.length, 0, `Swallowed AST nodes in party ${f}/${party.key}/${sec.key}/${lang}`);
          }
        }
      }
    }
  }

  // Law amendments (Conditions + Effects) zero-swallow check
  const lawPath = path.join(mainRepoRoot, "site/versions/1.15.3/data-laws.js");
  if (fs.existsSync(lawPath)) {
    const amendments = loadChunk(lawPath).lawAmendments || [];
    for (const lang of ["zh-Hans", "en"]) {
      globalThis.localeRuntime.current = lang;
      for (const am of amendments) {
        for (const [secKey, raw, mode, scope] of [
          ["possible", am.possible?.raw, PDX_MODES.TRIGGER, "country"],
          ["would_sponsor", am.would_sponsor?.raw, PDX_MODES.TRIGGER, "ig"],
          ["can_repeal", am.can_repeal?.raw, PDX_MODES.TRIGGER, "country"],
          ["ai_will_revoke", am.ai_will_revoke?.raw, PDX_MODES.TRIGGER, "country"],
          ["on_activate", am.on_activate_raw, PDX_MODES.EFFECT, "country"],
          ["on_deactivate", am.on_deactivate_raw, PDX_MODES.EFFECT, "country"],
        ]) {
          if (!raw || !String(raw).trim()) continue;
          const { ast } = pdxAnalyzeScript(raw, { scope, mode });
          checkedAstSections += 1;
          const lost = pdxCollectUnused(ast);
          assert.equal(lost.length, 0, `Swallowed AST nodes in lawAmendment/${am.key}/${secKey}/${lang}`);
        }
      }
    }
  }

  // Key operator & exact localized sentence regressions
  globalThis.localeRuntime.current = "zh-Hans";
  const plain = (raw, company = null) => interpretParadoxScriptHtml(raw, company).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const getVanilla = (key) => companySets[0][1].find((c) => c.key === key);
  assert.match(plain(getVanilla("company_allatini_mills").possible_raw), /马其顿 已整合，并在 马其顿 拥有至少 5 级的 小麦农场/);
  assert.match(plain(getVanilla("company_anglo_sicilian_sulphur_company").attainable_raw), /^本国在 西西里 拥有任意地区$/);
  assert.match(plain(getVanilla("company_ynchausti_y_compania").possible_raw), /^吕宋 和 米沙鄢 分别有至少 5 级的 /);
  assert.match(plain("any_scope_state = { any_scope_building = { is_building_type = building_iron_mine level != 5 } count >= 3 }"), /至少 3 个地区有等级不为 5 的/);
  assert.match(plain("any_scope_state = { is_incorporated != yes }"), /未整合/);
  assert.match(plain("{ NOR = { has_ideology = ideology:ideology_a has_ideology = ideology:ideology_b } }"), /意识形态不是.*中的任何一个/);
  assert.equal(checkedAstSections > 4000, true, `Expected >4000 AST sections checked for zero-swallow, got ${checkedAstSections}`);
}

// 6. Bundle determinism & CRLF line-ending check
{
  const bundlePath = path.join(root, "site", "app", "paradox-script-interpreter.js");
  const diskText = fs.readFileSync(bundlePath, "utf8");
  const rebuiltText = buildInterpreterBundleText();
  assert.equal(diskText, rebuiltText, "Bundled site/app/paradox-script-interpreter.js must match modular sources byte-for-byte");
  assert.equal(diskText.includes("\r\n"), true, "Bundled file must preserve CRLF line endings");
  assert.equal(/(?<!\r)\n/.test(diskText), false, "Bundled file must not contain mixed bare LF line endings");
}

console.log(`check_pdx_interpreter_modules: ok (${PDX_MODULE_FILES.length} ESM modules, registry guards, >4000 zero-swallow AST sections & vm contracts verified)`);
