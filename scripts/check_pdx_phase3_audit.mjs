// Phase-3 comprehensive cross-board & multi-subsite audit for Paradox Script Interpreter v3:
//  1. 100% ZERO untranslated raw `<code class="pdx-code">` fallback lines across ALL 5 live boards
//     (Companies 1.15.1..1.15.3+VC, Parties, Law Amendments, Historical Characters & Traits, Military)
//  2. 100% ZERO missing static icon files across all 3,900+ modifier icons & 250+ journal entry icons
//  3. Deep regression assertions for Phase-3 bug fixes:
//     - `!=` operator negation fallback on rules without explicit `negHtml` (e.g. `owner != root`, `PARTY != ...`)
//     - Dynamic relative/chained scope references passed to `pdxPill` (`prev`, `root.religion`, `owner.currently_enacting_law.type`) never produce 404 entity links
//     - `random_list` nested `trigger` & dynamic `modifier` weight adjustments
//     - Event `option` dynamic `name = { trigger text }` blocks suppressed from effect list + `show_as_unavailable`
//     - Localization macro `[Concept('...', '...')]` preservation, hyphenated keys (`pan-nationalism`), `party_<stem>s` (`radical_party` -> `激进党`), numeric-prefixed modifiers (`1848_*`), and all 26 vanilla `has_dlc_feature` keys (`lobbies`, `agitators`, etc.)
//     - Political Lobbies, Treaties (`create_treaty`, `target_country`), Power Bloc Leverage (`add_leverage`), Country Creation, Danubian Federation, Russian Literature (`rlit_*`), and VC `Chief Justice` (`joi_assign_chief_justice_effect`)
//  4. Downstream `build_wiki.mjs` Node `vm` semantic-fingerprint sandbox contract smoke test
//
// Usage: node scripts/check_pdx_phase3_audit.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

import {
  PDX_MODES,
  interpretParadoxScriptHtml,
  renderEventOptionInterpreterHtml,
  renderLawAmendmentConditionInterpreterHtml,
  renderLawAmendmentEffectsInterpreterHtml,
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

// 1. Verify 100% zero missing static icon files across all modifier & journal entry icons
let checkedIcons = 0;
{
  const missing = [];
  for (const [modKey, ico] of Object.entries(globalThis.PDX_MODIFIER_ICONS || {})) {
    checkedIcons += 1;
    const rel = `site/assets/modifier-icons/${ico}.png`;
    if (!fs.existsSync(path.join(root, rel)) && !fs.existsSync(path.join(mainRepo, rel))) {
      missing.push(`modifier:${modKey} -> ${rel}`);
    }
  }
  for (const [jeKey, relAsset] of Object.entries(globalThis.PDX_JOURNAL_ICONS || {})) {
    checkedIcons += 1;
    const rel = `site/${relAsset}`;
    if (!fs.existsSync(path.join(root, rel)) && !fs.existsSync(path.join(mainRepo, rel))) {
      missing.push(`journal:${jeKey} -> ${rel}`);
    }
  }
  assert.deepEqual(missing, [], `Missing static icon assets:\n${missing.slice(0, 20).join("\n")}`);
  assert.equal(checkedIcons > 4000, true, `Expected >4000 modifier/journal icons verified, got ${checkedIcons}`);
}

// 1b. Verify PDX_SCRIPT_LOC dictionary hygiene across all 30,000+ zh/en entries (0 empty strings, 0 `#!`, 0 `,xxx_tt` remnants, 0 empty parens)
let checkedLocEntries = 0;
{
  const locIssues = [];
  for (const lang of ["zh", "en"]) {
    for (const [k, v] of Object.entries(globalThis.PDX_SCRIPT_LOC?.[lang] || {})) {
      checkedLocEntries += 1;
      if (!v || !String(v).trim()) locIssues.push(`${lang}.${k}: empty string`);
      if (String(v).includes("#!")) locIssues.push(`${lang}.${k}: residual #! in "${v}"`);
      if (/,modifier_[A-Za-z0-9_]+|,[A-Za-z0-9_]+_tt\b/.test(v)) locIssues.push(`${lang}.${k}: tooltip header remnant in "${v}"`);
      if (/\(\s*\)|（\s*）|【\s*】|「\s*」|\[\s*\]/.test(v)) locIssues.push(`${lang}.${k}: empty brackets in "${v}"`);
    }
  }
  assert.deepEqual(locIssues, [], `PDX_SCRIPT_LOC hygiene issues:\n${locIssues.slice(0, 20).join("\n")}`);
  assert.equal(checkedLocEntries > 28000, true, `Expected >28000 localization entries verified, got ${checkedLocEntries}`);
}

// 2. Verify 100% ZERO untranslated raw `<code class="pdx-code">` fallback lines across all 5 live boards (zh-Hans + en)
let liveSectionsChecked = 0;
{
  const rawLeaks = [];
  const checkLiveHtml = (where, html) => {
    if (!html) return;
    liveSectionsChecked += 1;
    for (const m of html.matchAll(/<span class="pdx-condition-text">(<code class="pdx-code">[^<]+<\/code>\s*(?:[=≠≥≤]|&lt;|&gt;)[\s\S]*?)<\/span>/g)) {
      if (!/<code class="pdx-code">(?:scope|var|global_var):/i.test(m[1])) {
        rawLeaks.push(`${where}: ${m[1]}`);
      }
    }
    for (const m of html.matchAll(/<span class="pdx-badge">(?:脚本块|Block)<\/span><span class="pdx-condition-text">(<code class="pdx-code">[^<]+<\/code>)/g)) {
      rawLeaks.push(`${where}: BLOCK ${m[1]}`);
    }
    for (const m of html.matchAll(/<span class="pdx-badge">(?!脚本块|Block)[^<]+<\/span><span class="pdx-condition-text">(<code class="pdx-code">[^<]+<\/code>)<\/span>/g)) {
      rawLeaks.push(`${where}: NAMED_BLOCK_RAW_HEAD ${m[1]}`);
    }
  };

  for (const lang of ["zh-Hans", "en"]) {
    globalThis.localeRuntime.current = lang;
    for (const [ver, dir] of [
      ["1.15.1", path.join(root, "site/versions/1.15.1")],
      ["1.15.2", path.join(mainRepo, "site/versions/1.15.2")],
      ["1.15.3", path.join(mainRepo, "site/versions/1.15.3")],
      ["vc", path.join(mainRepo, "site/vc")],
    ]) {
      if (!fs.existsSync(dir)) continue;
      if (fs.existsSync(path.join(dir, "data-companies.js"))) {
        const comp = loadChunk(path.join(dir, "data-companies.js"));
        for (const c of comp.companies || []) {
          for (const f of ["potential_raw", "attainable_raw", "possible_raw"]) {
            if (c[f]) checkLiveHtml(`comp/${ver}/${lang}/${c.key}/${f}`, interpretParadoxScriptHtml(c[f], c, "country"));
          }
        }
      }
      if (ver !== "1.15.3" && ver !== "vc") continue;
      if (fs.existsSync(path.join(dir, "data-parties.js"))) {
        const pt = loadChunk(path.join(dir, "data-parties.js"));
        for (const p of pt.parties || []) {
          if (p.available_for_interest_group?.raw) {
            checkLiveHtml(`party/${ver}/${lang}/${p.key}/avail_ig`, interpretParadoxScriptHtml(p.available_for_interest_group.raw, null, "ig"));
          }
          if (p.valid_for_country?.raw) {
            checkLiveHtml(`party/${ver}/${lang}/${p.key}/valid_country`, interpretParadoxScriptHtml(p.valid_for_country.raw, null, "country"));
          }
          if (p.join_weight?.raw) {
            checkLiveHtml(`party/${ver}/${lang}/${p.key}/weight`, renderParadoxWeightPlainHtml(p.join_weight.raw, { scope: "ig" }));
          }
          (p.name_variants || []).forEach((nv, idx) => {
            if (nv?.trigger?.raw) {
              checkLiveHtml(`party/${ver}/${lang}/${p.key}/variant_${idx}`, interpretParadoxScriptHtml(nv.trigger.raw, null, "country"));
            }
          });
        }
      }
      if (fs.existsSync(path.join(dir, "data-laws.js"))) {
        const lw = loadChunk(path.join(dir, "data-laws.js"));
        for (const a of lw.amendments || lw.lawAmendments || []) {
          checkLiveHtml(`amend/${ver}/${lang}/${a.key}/cond`, renderLawAmendmentConditionInterpreterHtml(a));
          checkLiveHtml(`amend/${ver}/${lang}/${a.key}/eff`, renderLawAmendmentEffectsInterpreterHtml(a));
        }
      }
      if (fs.existsSync(path.join(dir, "data-characters.js"))) {
        const ch = loadChunk(path.join(dir, "data-characters.js"));
        for (const c of ch.characters || ch.historicalCharacters || []) {
          for (const ub of c.usage_blocks || []) {
            for (const k of ["country_trigger_raw", "interest_group_trigger_raw", "company_trigger_raw"]) {
              if (ub[k]) checkLiveHtml(`char/${ver}/${lang}/${c.key}/${k}`, interpretParadoxScriptHtml(ub[k], null, "country"));
            }
          }
          if (c.inline_trigger_raw) checkLiveHtml(`char/${ver}/${lang}/${c.key}/inline`, interpretParadoxScriptHtml(c.inline_trigger_raw, null, "country"));
          if (c.on_created_raw) checkLiveHtml(`char/${ver}/${lang}/${c.key}/on_created`, interpretParadoxScriptHtml(c.on_created_raw, null, "character", PDX_MODES.EFFECT));
        }
        for (const tr of ch.characterTraits || []) {
          if (tr.possible_raw) checkLiveHtml(`trait/${ver}/${lang}/${tr.key}`, interpretParadoxScriptHtml(tr.possible_raw, null, "character"));
          if (tr.weight_raw && String(tr.weight_raw).trim().startsWith("{")) {
            checkLiveHtml(`trait/${ver}/${lang}/${tr.key}/w`, renderParadoxWeightPlainHtml(`weight = ${tr.weight_raw}`, { scope: "character" }));
          }
        }
      }
      if (fs.existsSync(path.join(dir, "data-military.js"))) {
        const ml = loadChunk(path.join(dir, "data-military.js"));
        for (const m of ml.mobilizationOptions || []) {
          if (m.possible_raw) checkLiveHtml(`mob/${ver}/${lang}/${m.key}`, interpretParadoxScriptHtml(m.possible_raw, null, "country"));
        }
        for (const u of [...(ml.combatUnitTypes || []), ...(ml.shipTypes || [])]) {
          for (const f of ["is_obsolete_raw", "is_very_obsolete_raw"]) {
            if (u[f]) checkLiveHtml(`unit/${ver}/${lang}/${u.key}/${f}`, interpretParadoxScriptHtml(u[f], null, "country"));
          }
        }
      }
    }
  }
  globalThis.localeRuntime.current = "zh-Hans";
  assert.deepEqual(rawLeaks, [], `Live 5 boards still have untranslated raw pdx-code fallbacks:\n${rawLeaks.slice(0, 20).join("\n")}`);
}

// 3. Targeted Phase-3 Semantic & Hardening Regression Assertions
{
  globalThis.localeRuntime.current = "zh-Hans";

  // 3a. `!=` operator structural `opHandled` negation safety (including values containing "not" / "不是")
  assert.match(stripTags(interpretParadoxScriptHtml("{ owner != root }", null, "ig")), /所属国家不是 本国/);
  assert.match(stripTags(interpretParadoxScriptHtml("{ PARTY != conservative_party }", null, "ig")), /政党不是 保守党/);
  assert.match(stripTags(interpretParadoxScriptHtml("{ age != 30 }", null, "character")), /年龄 ≠ 30/);
  globalThis.localeRuntime.current = "en";
  assert.match(stripTags(interpretParadoxScriptHtml("{ custom_tooltip != ruler_is_not_ferdinand_i_tt }", null, "country")), /^Not:\s*Ruler is not\b/);
  assert.doesNotMatch(stripTags(interpretParadoxScriptHtml("{ age != 30 }", null, "character")), /^Not:/);
  globalThis.localeRuntime.current = "zh-Hans";
  assert.match(stripTags(interpretParadoxScriptHtml("{ custom_tooltip != ruler_is_not_ferdinand_i_tt }", null, "country")), /^不满足：统治者不是/);

  // 3b. Dynamic relative/chained scope references in `pdxPill` (never 404 `#/.../prev` or `#/law/owner.currently_enacting_law.type`)
  const dynRefHtml = interpretParadoxScriptHtml(`{
    activate_law = owner.currently_enacting_law.type
    change_character_religion = root.religion
    add_lobby_member = prev
  }`, null, "country", PDX_MODES.EFFECT);
  assert.doesNotMatch(dynRefHtml, /href="#\/[^"]*(?:prev|root\.religion|currently_enacting_law)/i);
  assert.match(stripTags(dynRefHtml), /当前正在颁布的法律.*本国国教.*上一作用域对象/);

  // 3c. `random_list` with nested `trigger` & dynamic `modifier` weight adjustments
  const randListHtml = stripTags(interpretParadoxScriptHtml(`{
    random_list = {
      50 = {
        trigger = { is_at_war = yes }
        modifier = {
          if = { limit = { prestige >= 100 } add = 25 }
        }
        add_trait = brave
      }
      50 = { add_trait = cautious }
    }
  }`, null, "character", PDX_MODES.EFFECT));
  assert.match(randListHtml, /可用前提：.*处于战争状态.*动态权重 \+25\s*（当 威望 ≥ 100\s*）.*获得角色特质/);

  // 3d. Event `option` with conditional `name = { trigger text }` blocks & `show_as_unavailable`
  const condNameOptHtml = renderEventOptionInterpreterHtml(
    { event_type: "country_event" },
    {
      script: `option = {
        name = { trigger = { c:SPA ?= this } text = ev.1.a }
        name = { trigger = { c:SPC ?= this } text = ev.1.b }
        show_as_unavailable = { always = yes }
        add_civil_war_progress = 0.15
      }`,
    },
  );
  assert.doesNotMatch(condNameOptHtml, /<code class="pdx-code">name<\/code>/);
  assert.match(stripTags(condNameOptHtml), /不满足可用前提时作为灰显选项展示.*内战进度 \+15%/);

  // 3e. Localization dictionary upgrades: `[Concept('...', '...')]`, hyphenated `pan-nationalism`, `party_radicals`, `1848_*`, `lobbies` DLC
  const dictCheckHtml = stripTags(interpretParadoxScriptHtml(`{
    has_dlc_feature = lobbies
    can_research = pan-nationalism
    is_party_type = radical_party
    has_modifier = 1848_popular_radical
  }`));
  assert.match(dictCheckHtml, /(?:Sphere of Influence|dlc010).*泛民族主义.*激进党.*激进主义流行/);
  assert.doesNotMatch(dictCheckHtml, /1848 popular radical/);

  // 3f. Political Lobbies, Treaties, Power Bloc Leverage, Danubian Federation, Russian Literature (`rlit_*`), VC Chief Justice
  const crossMechanicsHtml = stripTags(interpretParadoxScriptHtml(`{
    create_treaty = {
      first_country = root
      second_country = c:CIR
      binding_period = { years = 2 }
      articles_to_create = {
        { article = military_assistance source_country = root target_country = c:CIR }
      }
    }
    root.power_bloc = { add_leverage = { target = c:CIR value = 25 } }
    create_political_lobby = { type = lobby_pro_country target = c:GBR }
    danubian_federation_anger_culture = { CULTURE = cu:czech DEGREE = medium_radicals }
    rlit_outlook_official_up_minor = { VALUE = 1 }
    joi_assign_chief_justice_effect = yes
  }`, null, "country", PDX_MODES.EFFECT));
  assert.match(crossMechanicsHtml, /缔结条约.*持续 2 年.*包含条款：/);
  assert.match(crossMechanicsHtml, /国家集团影响 \+25/);
  assert.match(crossMechanicsHtml, /成立政治游说团/);
  assert.match(crossMechanicsHtml, /引发多瑙联邦境内 .* 不满\s*（激进派 \+5%\s*）/);
  assert.match(crossMechanicsHtml, /专制文学观获得呼声\s*（\s*\+1\s*）/);
  assert.match(crossMechanicsHtml, /任命为 首席大法官/);

  // 3g. Phase-3 Review Round-1 Regressions:
  // [Major-01] Named blocks with extra child keys (`lobby_formation_reason`, `timeout`, `subsidized` + `add_ownership`) & missing-required fallback
  const namedBlocksExtraHtml = stripTags(interpretParadoxScriptHtml(`{
    create_political_lobby = {
      type = lobby_pro_country
      target = c:GBR
      lobby_formation_reason = diplomacy
    }
    add_amendment = {
      type = amendment_tradition_of_free_elections
      sponsor = PREV
      timeout = 600
    }
    create_building = {
      building = building_railway
      level = 2
      subsidized = yes
      add_ownership = {
        country = { country = ROOT levels = 2 }
      }
    }
  }`, null, "state", PDX_MODES.EFFECT));
  assert.match(namedBlocksExtraHtml, /成立政治游说团.*成因：外交/);
  assert.match(namedBlocksExtraHtml, /为该法律添加修正案.*发起方：.*PREV.*限时 600 个月/);
  assert.match(namedBlocksExtraHtml, /建造.*铁路.*等级 2，开启补贴.*产权归属：国有持股 · 本国 · 2 级/);

  // Missing required parameter (`type`) in named block must roll back `used` via `pdxFallbackRawBlock` and NEVER swallow `target`
  const fallbackLobbyHtml = interpretParadoxScriptHtml(
    "{ create_political_lobby = { target = c:GBR } }",
    null,
    "country",
    PDX_MODES.EFFECT,
  );
  assert.match(stripTags(fallbackLobbyHtml), /create_political_lobby.*GBR/);

  // [Major-02] `set_capital` with bare `STATE_*`, `s:STATE_*`, and dynamic `scope:*` (no double `s:s:`, no 404 `#/state-region/scope%3A`)
  const setCapBareHtml = interpretParadoxScriptHtml("{ set_capital = STATE_HOME_COUNTIES }", null, "country", PDX_MODES.EFFECT);
  const setCapPrefHtml = interpretParadoxScriptHtml("{ set_capital = s:STATE_HOME_COUNTIES }", null, "country", PDX_MODES.EFFECT);
  const setCapScopeHtml = interpretParadoxScriptHtml("{ set_capital = scope:new_cap set_capital = scope:new_cap.state_region }", null, "country", PDX_MODES.EFFECT);
  assert.doesNotMatch(setCapPrefHtml, /s:s:/i);
  assert.equal(stripTags(setCapBareHtml), stripTags(setCapPrefHtml));
  assert.doesNotMatch(setCapScopeHtml, /href="#\/state-region\/scope/i);
  assert.match(stripTags(setCapScopeHtml), /迁都至 scope:new_cap 迁都至 scope:new_cap\.state_region/);

  // [Minor-01] & [Suggestion-01] Dynamic `_tt` unwrapping when wrapping real child script (`create_treaty` + `inputs`), while standalone leaf `_tt` preserves full subject/object
  const amazonasOptHtml = interpretParadoxScriptHtml(`{
    custom_tooltip = {
      text = treaty_of_ayacucho_mato_grosso_tt
      create_treaty = {
        name = treaty_name_treaty_of_ayacucho
        first_country = ROOT
        second_country = scope:bolivia_border_treaty_country_scope
        binding_period = { years = 5 }
        articles_to_create = {
          {
            article = state_transfer
            source_country = scope:bolivia_border_treaty_country_scope
            target_country = ROOT
            inputs = { { state = scope:ceded_amazonas_scope } }
          }
          {
            article = goods_transfer
            source_country = ROOT
            target_country = scope:bolivia_border_treaty_country_scope
            inputs = { { goods = g:coal quantity = 50 } }
          }
        }
      }
    }
    custom_tooltip = treaty_of_ayacucho_indemnity_tt
  }`, null, "country", PDX_MODES.EFFECT);
  assert.match(stripTags(amazonasOptHtml), /缔结条约「 阿亚库乔条约 」.*持续 5 年.*地区转让.*scope:ceded_amazonas_scope.*商品输送.*煤炭 · 数量 50/);
  assert.match(stripTags(amazonasOptHtml), /本国会在5年内每周向对应国家支付1000补偿金/);
  assert.equal(globalThis.PDX_SCRIPT_LOC.zh.je_tenpo_crisis_success_2_tt.includes("#!"), false);
  assert.doesNotMatch(globalThis.PDX_SCRIPT_LOC.zh["event_effects_austria_events.1_tt"] || "", /,modifier_/);

  // 3h. Deep-nesting flattening & stateRegion subject accuracy (Bombay Burmah 1.15.3, non-root s:STATE_*, IG adjectives, neutral law_stance, single-limit effect iterators)
  const bombay1153 = loadChunk(path.join(mainRepo, "site/versions/1.15.3/data-companies.js")).companies.find(
    (c) => c.key === "company_bombay_burmah_trading_corporation",
  );
  const bombayPossHtml = interpretParadoxScriptHtml(bombay1153.possible_raw, bombay1153, "country");
  assert.match(stripTags(bombayPossHtml), /从拥有全部或部分 .* 地域的国家或其最高宗主国获得了 贸易特权/);
  assert.doesNotMatch(stripTags(bombayPossHtml), /当前对象不是 本国/);

  const transvaalNotHtml = stripTags(interpretParadoxScriptHtml(`{
    s:STATE_TRANSVAAL = {
      NOT = {
        any_scope_state = {
          owner = { country_has_primary_culture = cu:boer }
        }
      }
    }
    s:STATE_EASTERN_THRACE = {
      any_scope_state = {
        NOT = { owner = ROOT }
      }
    }
    s:STATE_KANSAI ?= {
      any_scope_state = {
        is_treaty_port = yes
      }
    }
  }`));
  assert.doesNotMatch(transvaalNotHtml, /本国.*拥有任意地区|存在在/);
  assert.match(transvaalNotHtml, /存在任意地区满足.*在 .* 存在任意地区满足.*该地区为条约港/);

  const igFlatHtml = stripTags(interpretParadoxScriptHtml(`{
    any_interest_group = {
      is_in_government = yes
      law_enactment_stance = { law = law_type:law_slavery_banned value > neutral }
    }
    any_interest_group = {
      is_marginal = no
      law_stance = { law = law_type:law_censorship value < neutral }
    }
  }`));
  assert.match(igFlatHtml, /任意执政利益集团：支持颁布法律/);
  assert.match(igFlatHtml, /任意非边缘利益集团：反对现行法律/);

  const singleLimEffHtml = stripTags(interpretParadoxScriptHtml(`{
    random_scope_state = {
      limit = { state_region = s:STATE_BASQUE_COUNTRY }
      add_modifier = { name = test_mod }
    }
  }`, null, "country", PDX_MODES.EFFECT));
  assert.match(singleLimEffHtml, /随机选取满足「所属地域为 .*」的本国地区：/);

  // Ensure `<` in `pdxCompareText` / `pdxOpSymbol` is always HTML-escaped as `&lt;`
  assert.match(interpretParadoxScriptHtml("{ infamy < 25 }"), /&lt;\s*<strong>25<\/strong>/);
}

// 4. `build_wiki.mjs` Node `vm.runInNewContext` condition semantic fingerprint sandbox contract
{
  const bundleCode = fs.readFileSync(path.join(root, "site/app/paradox-script-interpreter.js"), "utf8");
  const wikiSandbox = {
    window: {},
    console,
    localeRuntime: { current: "zh-Hans" },
    t: (k, fb) => (typeof fb === "string" ? fb : k),
    PDX_SCRIPT_LOC: globalThis.PDX_SCRIPT_LOC,
    PDX_MODIFIER_ICONS: globalThis.PDX_MODIFIER_ICONS,
    PDX_JOURNAL_ICONS: globalThis.PDX_JOURNAL_ICONS,
  };
  wikiSandbox.globalThis = wikiSandbox;
  vm.runInNewContext(bundleCode, wikiSandbox, { filename: "paradox-script-interpreter.js" });
  assert.equal(typeof wikiSandbox.pdxAnalyzeScript, "function");
  assert.equal(typeof wikiSandbox.renderPdxConditionNodesHtml, "function");

  const comp153 = loadChunk(path.join(mainRepo, "site/versions/1.15.3/data-companies.js"));
  let fingerprinted = 0;
  for (const c of comp153.companies || []) {
    if (!c.possible_raw) continue;
    const { items } = wikiSandbox.pdxAnalyzeScript(c.possible_raw, { company: c, scope: "country" });
    const html = wikiSandbox.renderPdxConditionNodesHtml(items);
    assert.equal(typeof html, "string");
    fingerprinted += 1;
  }
  assert.equal(fingerprinted > 200, true, `Expected >200 companies fingerprinted in wiki sandbox, got ${fingerprinted}`);
}

// 5. ERWR subsite contract: `paradox-script-interpreter.js` loaded standalone WITHOUT `paradox-script-localization.js` or `paradox-script-modifier-icons.js`
{
  const bundleCode = fs.readFileSync(path.join(root, "site/app/paradox-script-interpreter.js"), "utf8");
  const erwrSandbox = {
    window: {},
    console,
    localeRuntime: { current: "zh-Hans" },
    t: (k, fb) => (typeof fb === "string" ? fb : k),
  };
  erwrSandbox.globalThis = erwrSandbox;
  vm.runInNewContext(bundleCode, erwrSandbox, { filename: "paradox-script-interpreter.erwr-probe.js" });
  const erwrCard = erwrSandbox.renderCompanyConditionInterpreterHtml({
    key: "company_erwr_probe",
    potential_raw: "{ has_dlc_feature = lobbies has_interest_marker_in_region = sr:region_south_europe }",
    attainable_raw: "{ hidden_trigger = { any_scope_state = { is_incorporated = yes } } }",
    possible_raw: "{ any_scope_state = { any_scope_building = { is_building_type = building_coal_mine level >= 5 } } }",
  });
  assert.equal(typeof erwrCard, "string");
  assert.equal(erwrCard.includes("pdx-card"), true);
  assert.doesNotMatch(erwrCard, /undefined|\[object Object\]/);
}

// 6. Pop Qualifications board audit (`data-pops.js` `qualifications_raw` in both zh-Hans and en)
let popSectionsChecked = 0;
{
  const popsFile = path.join(mainRepo, "site/versions/1.15.3/data-pops.js");
  assert.equal(fs.existsSync(popsFile), true, "Expected 1.15.3 data-pops.js");
  const popsData = loadChunk(popsFile).popsData || {};
  const popsList = popsData.popTypes || popsData.pop_types || popsData.professions || [];
  const bundleCode = fs.readFileSync(path.join(root, "site/app/paradox-script-interpreter.js"), "utf8");
  for (const lang of ["zh-Hans", "en"]) {
    const sb = {
      window: {},
      console,
      localeRuntime: { current: lang },
      t: (k, fb) => (typeof fb === "string" ? fb : k),
      PDX_SCRIPT_LOC: globalThis.PDX_SCRIPT_LOC,
      PDX_MODIFIER_ICONS: globalThis.PDX_MODIFIER_ICONS,
      PDX_JOURNAL_ICONS: globalThis.PDX_JOURNAL_ICONS,
    };
    sb.globalThis = sb;
    vm.runInNewContext(bundleCode, sb, { filename: "paradox-script-interpreter.pops.js" });
    for (const pop of popsList) {
      if (!pop?.qualifications_raw) continue;
      const html = sb.renderPopQualificationsInterpreterHtml(pop);
      assert.equal(typeof html === "string" && html.includes("pdx-card"), true, `Empty pop qualification card for ${pop.key} (${lang})`);
      assert.doesNotMatch(html, /\bundefined\b|\[object Object\]|\bNaN\b/);
      assert.doesNotMatch(html, /pdx-raw-fallback|未识别|未译/);
      popSectionsChecked += 1;
    }
  }
  assert.ok(popSectionsChecked >= 20, `Expected >= 20 pop qualification cards checked, got ${popSectionsChecked}`);
}

console.log(`check_pdx_phase3_audit: ok (${liveSectionsChecked} live board sections + ${popSectionsChecked} pop qualification cards with 0 raw fallbacks, ${checkedIcons} static icons with 0 missing files, wiki & ERWR standalone sandboxes verified)`);
