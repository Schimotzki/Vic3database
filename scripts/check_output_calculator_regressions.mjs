import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();

function loadUiLocale(filePath) {
  const code = fs.readFileSync(path.join(ROOT, filePath), "utf8");
  const sandbox = { window: { VICDATA_UI_LOCALES: {} } };
  vm.runInNewContext(code, sandbox);
  const first = Object.values(sandbox.window.VICDATA_UI_LOCALES)[0];
  return first?.messages || {};
}

function loadChunk(relPath) {
  const txt = fs.readFileSync(path.join(ROOT, relPath), "utf8");
  return JSON.parse(txt.slice(txt.indexOf("=") + 1).trim().replace(/;$/, ""));
}

const zhMessages = loadUiLocale("site/locales/ui.zh-Hans.js");
const enMessages = loadUiLocale("site/locales/ui.en.js");
const bdata = loadChunk("site/versions/1.15.3/data-buildings.js");
const gdata = loadChunk("site/versions/1.15.3/data-goods.js");

function createOutputCalcHarness(locale, messages) {
  const ecoCode = fs.readFileSync(path.join(ROOT, "site/app/economy-calc.js"), "utf8");
  const ocCode = fs.readFileSync(path.join(ROOT, "site/app/output-calculator.js"), "utf8");
  const buildingRecordByKey = new Map(bdata.buildings.map((b) => [b.key, b]));
  const buildingGroupByKey = new Map(bdata.buildingGroups.map((g) => [g.key, g]));
  const productionMethodGroupByKey = new Map(bdata.productionMethodGroups.map((g) => [g.key, g]));
  const productionMethodByKey = new Map(bdata.productionMethods.map((m) => [m.key, m]));
  const goodByKey = new Map(gdata.goods.map((g) => [g.key, g]));

  const sandbox = {
    console,
    Intl,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    escapeHtml: (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
    translateMessage: (key, fallback = "") => (Object.hasOwn(messages, key) ? messages[key] : fallback),
    t: (key, fallback = "") => (Object.hasOwn(messages, key) ? messages[key] : fallback),
    localeRuntime: { current: locale },
    state: {},
    buildings: bdata.buildings,
    buildingRecordByKey,
    buildingGroupByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
    goodByKey,
    countries: Array.from({ length: 291 }, (_, i) => ({ tag: `C${i}` })),
    companies: [],
    stateRegions: [],
    byCompany: new Map(),
    byStateRegion: new Map(),
    economyDisplayName: (obj) => (typeof obj === "string" ? obj : obj?.display_name || obj?.key || ""),
    economyAsset: (kind, key) => `assets/${kind}/${key}.png`,
    entityText: (obj) => obj?.display_name || obj?.key || "",
    localizedCompare: (a, b) => String(a).localeCompare(String(b)),
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(ecoCode, sandbox);
  vm.runInContext(ocCode, sandbox);
  return sandbox;
}

// 1. Verify no undefined outCalcFormatCompact and single-scenario profit 5x5 matrix renders cleanly on real 1.15.3 data
{
  const h = createOutputCalcHarness("en", enMessages);
  h.outputCalcEnsureInitialized();
  h.state.outputCalculator.avgWeeklyWage = 10;
  const computed = h.outCalcComputeAll();
  const html = h.outCalcRenderThresholdsHtml(computed);
  assert.ok(html.includes("outcalc-matrix-table"), "5x5 matrix table should render when avgWeeklyWage > 0");
  assert.ok(!html.includes("££"), "matrix cells must not duplicate £ symbol");
  assert.ok(html.includes(" \\ "), "matrix corner header must contain escaped backslash separator");
  assert.ok(html.includes('data-current-good="'), "matrix axis selects must carry data-current-good for initial swap");
}

// 2. Verify all 3 decrees (including 'resources'), 6 principles, and 7 ranks localize properly in English (no Chinese fallback, no raw keys)
{
  const h = createOutputCalcHarness("en", enMessages);
  const cjk = /[\u4e00-\u9fff]/;
  for (const id of ["manufacturing", "agriculture", "resources"]) {
    const label = h.outCalcDecreeLabel(id);
    assert.ok(label && label !== id && !cjk.test(label), `English decree label failed for ${id}: ${label}`);
  }
  for (const id of ["companies", "internal_trade", "transport", "food_standardization", "military_industry", "construction"]) {
    const label = h.outCalcPrincipleLabel(id);
    assert.ok(label && label !== id && !cjk.test(label), `English principle label failed for ${id}: ${label}`);
  }
  for (const id of [
    "great_power", "major_power", "minor_power", "insignificant_power",
    "unrecognized_major_power", "unrecognized_regional_power", "unrecognized_power",
  ]) {
    const label = h.outCalcRankLabel(id);
    assert.ok(label && label !== id && !cjk.test(label), `English rank label failed for ${id}: ${label}`);
  }
}

// 3. Verify auto company throughput hint renders a real percentage (not "—")
{
  const h = createOutputCalcHarness("zh-Hans", zhMessages);
  h.outputCalcEnsureInitialized();
  h.state.outputCalculator.buffsOpen = true;
  const computed = h.outCalcComputeAll();
  const html = h.outCalcRenderThroughputSectionHtml(computed.results[0]);
  assert.ok(!html.includes("按位阶自动算：+—%"), "auto company throughput hint must not render +—%");
  assert.match(html, /按位阶自动算：\+\d+(?:\.\d+)?%/, "auto company throughput hint must render a numeric percentage");
}

// 4. Verify all 5 sites have identical shared calculator & i18n files
{
  const sharedFiles = [
    "app/economy-calc.js",
    "app/output-calculator.js",
    "app/industry-planner.js",
    "app/i18n.js",
    "styles/output-calculator.css",
  ];
  for (const rel of sharedFiles) {
    const mainContent = fs.readFileSync(path.join(ROOT, "site", rel), "utf8");
    for (const dir of [
      "site/vc",
      "site/explorable-real-world-resources",
      "site/ra",
      "site/tr-rr-compat",
      "Victorian Century Database",
    ]) {
      const target = path.join(ROOT, dir, rel);
      if (fs.existsSync(target)) {
        assert.equal(fs.readFileSync(target, "utf8"), mainContent, `${rel} out of sync in ${dir}`);
      }
    }
  }
}

// 5. Verify SEO meta includes new tool & board subroutes for main & vc
{
  const requiredRoutes = [
    "building/output",
    "building/planner",
    "goods/prestige",
    "military/army/units",
    "military/army/mobilization",
    "military/navy/ships",
    "military/navy/modifications",
    "qualifications",
    "qualifications/professions",
    "qualifications/calculator",
    "qualifications/modifiers",
  ];
  for (const metaPath of ["site/seo-meta/meta-vic3.json", "site/seo-meta/meta-vc.json"]) {
    const meta = JSON.parse(fs.readFileSync(path.join(ROOT, metaPath), "utf8"));
    for (const r of requiredRoutes) {
      assert.ok(Object.hasOwn(meta.routes, r), `${metaPath} missing route: ${r}`);
    }
  }
}

// 6. Verify VC state trait & company prosperity employee_mult + prosperity indexing/recommendation
{
  const vcBdata = loadChunk("site/vc/data-buildings.js");
  const vcGdata = loadChunk("site/vc/data-goods.js");
  const vcRdata = loadChunk("site/vc/data-regions.js");
  const vcCdata = loadChunk("site/vc/data-companies.js");
  const vcZh = loadUiLocale("site/vc/locales/ui.zh-Hans.js");

  const ecoCode = fs.readFileSync(path.join(ROOT, "site/app/economy-calc.js"), "utf8");
  const ocCode = fs.readFileSync(path.join(ROOT, "site/app/output-calculator.js"), "utf8");
  const sb = {
    console, Intl, Math, Number, String, Array, Object, Set, Map, URLSearchParams, setTimeout, clearTimeout,
    escapeHtml: (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
    translateMessage: (key, fallback = "") => (Object.hasOwn(vcZh, key) ? vcZh[key] : fallback),
    t: (key, fallback = "") => (Object.hasOwn(vcZh, key) ? vcZh[key] : fallback),
    localeRuntime: { current: "zh-Hans" },
    state: {},
    buildings: vcBdata.buildings,
    buildingRecordByKey: new Map(vcBdata.buildings.map((b) => [b.key, b])),
    buildingGroupByKey: new Map(vcBdata.buildingGroups.map((g) => [g.key, g])),
    productionMethodGroupByKey: new Map(vcBdata.productionMethodGroups.map((g) => [g.key, g])),
    productionMethodByKey: new Map(vcBdata.productionMethods.map((m) => [m.key, m])),
    goodByKey: new Map(vcGdata.goods.map((g) => [g.key, g])),
    countries: Array.from({ length: 291 }, (_, i) => ({ tag: `C${i}` })),
    companies: vcCdata.companies || [],
    stateRegions: vcRdata.stateRegions || [],
    byCompany: new Map((vcCdata.companies || []).map((c) => [c.key, c])),
    byStateRegion: new Map((vcRdata.stateRegions || []).map((r) => [r.key, r])),
    economyDisplayName: (obj) => (typeof obj === "string" ? obj : obj?.display_name || obj?.key || ""),
    economyAsset: (kind, key) => `assets/${kind}/${key}.png`,
    entityText: (obj, field = "name", fallback = "") => obj?.display_name || obj?.loc?.[field]?.["zh-Hans"] || obj?.key || fallback,
    localizedCompare: (a, b) => String(a).localeCompare(String(b)),
  };
  sb.window = sb;
  sb.globalThis = sb;
  vm.createContext(sb);
  vm.runInContext(ecoCode, sb);
  vm.runInContext(ocCode, sb);

  const calc = sb.ECONOMY_CALC;
  const london = vcRdata.stateRegions.find((r) => (r.traits || []).some((tr) => tr.key === "state_trait_london_docklands"));
  assert.ok(london, "VC should have a state with state_trait_london_docklands");
  sb.outputCalcEnsureInitialized();
  sb.state.outputCalculator.buffsOpen = true;
  const s = sb.state.outputCalculator.scenarios[0];
  s.buildingKey = "building_shipyard";
  s.level = 1;
  s.methodKeys = calc.defaultMethodsForBuilding(sb.buildingRecordByKey.get("building_shipyard"), sb.productionMethodGroupByKey, sb.productionMethodByKey);
  const before = sb.outCalcComputeAll().results[0].metrics;
  s.selectedStateKey = london.key;
  const after = sb.outCalcComputeAll().results[0].metrics;
  assert.equal(before.totalEmployment, 5000, "base shipyard level 1 employment should be 5000");
  assert.equal(after.totalEmployment, 3750, "London Docklands -25% employee_mult should reduce shipyard employment to 3750");
  assert.ok(after.productivity > before.productivity * 1.3, "productivity should reflect both throughput and -25% employment");
  const tpHtml = sb.outCalcRenderThroughputSectionHtml(sb.outCalcComputeAll().results[0]);
  assert.ok(tpHtml.includes("就业修正"), "UI should display effective employment modifier");
  assert.ok(tpHtml.includes("outcalc-selected-traits"), "UI should display selected state's traits");

  // Company prosperity employee_mult-only companies must be indexed & apply
  const idx = sb.outCalcSearchIndex();
  const indexedKeys = new Set(idx.prosperityCompanies.map((x) => x.item.key));
  assert.ok(indexedKeys.has("company_orient_express"), "company_orient_express must be indexed in prosperityCompanies");
  assert.ok(indexedKeys.has("company_societe_mokta_el_hadid"), "company_societe_mokta_el_hadid must be indexed in prosperityCompanies");

  s.selectedStateKey = "";
  s.buildingKey = "building_iron_mine";
  s.methodKeys = calc.defaultMethodsForBuilding(sb.buildingRecordByKey.get("building_iron_mine"), sb.productionMethodGroupByKey, sb.productionMethodByKey);
  const mineBefore = sb.outCalcComputeAll().results[0].metrics;
  s.companyProsperityKeys = ["company_societe_mokta_el_hadid"];
  const mineAfter = sb.outCalcComputeAll().results[0].metrics;
  assert.equal(mineAfter.totalEmployment, mineBefore.totalEmployment * 0.9, "Mokta El Hadid -10% mining employee_mult should reduce iron mine employment by 10%");
}

// 7. Verify per-good output bonuses for multi-output buildings (e.g. building_synthetics_plant) + URL round-trip
{
  const h = createOutputCalcHarness("zh-Hans", zhMessages);
  const calc = h.ECONOMY_CALC;
  h.outputCalcEnsureInitialized();
  const oc = h.state.outputCalculator;
  const s = oc.scenarios[0];
  const synth = h.buildingRecordByKey.get("building_synthetics_plant");
  assert.ok(synth, "building_synthetics_plant should exist in 1.15.3");
  s.buildingKey = synth.key;
  s.level = 1;
  // Pick a PM combo that outputs both dye and silk (pm_rayon)
  const defaultMks = calc.defaultMethodsForBuilding(synth, h.productionMethodGroupByKey, h.productionMethodByKey);
  const rayonGroupIdx = (synth.production_method_group_keys || []).findIndex((gk) => (h.productionMethodGroupByKey.get(gk)?.production_method_keys || []).includes("pm_rayon"));
  if (rayonGroupIdx >= 0) defaultMks[rayonGroupIdx] = "pm_rayon";
  s.methodKeys = defaultMks;

  const baseM = h.outCalcComputeAll().results[0].metrics;
  assert.ok(baseM.outputs.has("dye") && baseM.outputs.has("silk"), "synthetics plant with pm_rayon should output both dye and silk");
  const baseDye = baseM.outputs.get("dye");
  const baseSilk = baseM.outputs.get("silk");

  s.goodOutputBonuses = { dye: 50 };
  const boostedM = h.outCalcComputeAll().results[0].metrics;
  assert.ok(Math.abs(boostedM.outputs.get("dye") - baseDye * 1.5) < 1e-6, "dye output should increase by 50%");
  assert.ok(Math.abs(boostedM.outputs.get("silk") - baseSilk) < 1e-6, "silk output should remain unchanged");

  const tpHtml = h.outCalcRenderThroughputSectionHtml(h.outCalcComputeAll().results[0]);
  assert.ok(tpHtml.includes('data-outcalc-good-out="dye"') && tpHtml.includes('data-outcalc-good-out="silk"'), "multi-output building should render separate per-good output bonus inputs");

  const encoded = calc.encodeOutputCalcStateToQuery(oc, {
    buildingByKey: h.buildingRecordByKey,
    productionMethodGroupByKey: h.productionMethodGroupByKey,
    productionMethodByKey: h.productionMethodByKey,
  });
  const decoded = calc.decodeOutputCalcQuery(encoded, {
    buildingByKey: h.buildingRecordByKey,
    productionMethodGroupByKey: h.productionMethodGroupByKey,
    productionMethodByKey: h.productionMethodByKey,
    goodByKey: h.goodByKey,
  });
  assert.deepEqual({ ...decoded.scenarios[0].goodOutputBonuses }, { dye: 50 }, "per-good output bonuses must round-trip via share URL");
}

// 8. Verify manual local/global employee_mult, VC technology employee_mult, floor clamp, profit/threshold impact, and URL round-trip
{
  const vcBdata = loadChunk("site/vc/data-buildings.js");
  const vcGdata = loadChunk("site/vc/data-goods.js");
  const vcRdata = loadChunk("site/vc/data-regions.js");
  const vcCdata = loadChunk("site/vc/data-companies.js");
  const vcTdata = loadChunk("site/vc/data-technologies.js");
  const vcZh = loadUiLocale("site/vc/locales/ui.zh-Hans.js");

  const ecoCode = fs.readFileSync(path.join(ROOT, "site/app/economy-calc.js"), "utf8");
  const ocCode = fs.readFileSync(path.join(ROOT, "site/app/output-calculator.js"), "utf8");
  const sb = {
    console, Intl, Math, Number, String, Array, Object, Set, Map, URLSearchParams, setTimeout, clearTimeout,
    escapeHtml: (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
    translateMessage: (key, fallback = "") => (Object.hasOwn(vcZh, key) ? vcZh[key] : fallback),
    t: (key, fallback = "") => (Object.hasOwn(vcZh, key) ? vcZh[key] : fallback),
    localeRuntime: { current: "zh-Hans" },
    state: {},
    buildings: vcBdata.buildings,
    buildingRecordByKey: new Map(vcBdata.buildings.map((b) => [b.key, b])),
    buildingGroupByKey: new Map(vcBdata.buildingGroups.map((g) => [g.key, g])),
    productionMethodGroupByKey: new Map(vcBdata.productionMethodGroups.map((g) => [g.key, g])),
    productionMethodByKey: new Map(vcBdata.productionMethods.map((m) => [m.key, m])),
    goodByKey: new Map(vcGdata.goods.map((g) => [g.key, g])),
    countries: Array.from({ length: 291 }, (_, i) => ({ tag: `C${i}` })),
    companies: vcCdata.companies || [],
    stateRegions: vcRdata.stateRegions || [],
    technologies: vcTdata.technologies || [],
    byCompany: new Map((vcCdata.companies || []).map((c) => [c.key, c])),
    byStateRegion: new Map((vcRdata.stateRegions || []).map((r) => [r.key, r])),
    byTechnology: new Map((vcTdata.technologies || []).map((t) => [t.key, t])),
    economyDisplayName: (obj) => (typeof obj === "string" ? obj : obj?.display_name || obj?.key || ""),
    economyAsset: (kind, key) => `assets/${kind}/${key}.png`,
    entityText: (obj, field = "name", fallback = "") => obj?.display_name || obj?.loc?.[field]?.["zh-Hans"] || obj?.key || fallback,
    localizedCompare: (a, b) => String(a).localeCompare(String(b)),
  };
  sb.window = sb;
  sb.globalThis = sb;
  vm.createContext(sb);
  vm.runInContext(ecoCode, sb);
  vm.runInContext(ocCode, sb);

  const calc = sb.ECONOMY_CALC;
  sb.outputCalcEnsureInitialized();
  const oc = sb.state.outputCalculator;
  const s = oc.scenarios[0];

  // 8a. VC technology employee_mult on building_urban_center (bg_service): organized_sports -5%, elevator -10%, paved_roads -10%
  const urban = sb.buildingRecordByKey.get("building_urban_center");
  assert.ok(urban, "VC should have building_urban_center");
  s.buildingKey = urban.key;
  s.level = 1;
  s.methodKeys = calc.defaultMethodsForBuilding(urban, sb.productionMethodGroupByKey, sb.productionMethodByKey);
  oc.avgWeeklyWage = 2;

  const baseUrban = sb.outCalcComputeAll().results[0].metrics;
  const serviceTechs = ["organized_sports", "elevator", "paved_roads"];
  for (const tk of serviceTechs) {
    const tech = sb.byTechnology.get(tk);
    assert.ok(tech, `VC should have technology ${tk}`);
    const mods = calc.extractTechnologyEmployeeModifiers(tech);
    assert.ok(mods.some((m) => m.target === "bg_service" && m.valueRatio < 0), `${tk} should expose negative bg_service employee_mult`);
  }

  s.activeTechnologyKeys = serviceTechs;
  const techUrban = sb.outCalcComputeAll().results[0].metrics;
  assert.equal(techUrban.technologyEmployeeBonus, -0.25, "3 VC service techs should total -25% employee_mult");
  assert.equal(techUrban.employmentMultiplier, 0.75, "employmentMultiplier should be 0.75");
  assert.ok(Math.abs(techUrban.totalEmployment - baseUrban.totalEmployment * 0.75) < 1e-6, "employment should shrink to 75%");
  assert.equal(techUrban.weeklyOutputValue, baseUrban.weeklyOutputValue, "full-employment output value must stay unchanged");
  assert.equal(techUrban.weeklyInputValue, baseUrban.weeklyInputValue, "full-employment input value must stay unchanged");
  assert.ok(
    Math.abs(techUrban.estimatedWeeklyProfit - (baseUrban.estimatedWeeklyProfit + baseUrban.totalEmployment * 0.25 * 2)) < 1e-6,
    "weekly profit should increase by saved wages",
  );

  // 8b. Stack manual local (-15%) + global (-10%) on top of VC techs (-25%) => -50% (x0.5)
  s.localEmployeeBonus = -15;
  oc.globalEmployeeBonus = -10;
  const stackedUrban = sb.outCalcComputeAll().results[0].metrics;
  assert.equal(stackedUrban.localEmployeeBonus, -0.15);
  assert.equal(stackedUrban.globalEmployeeBonus, -0.1);
  assert.equal(stackedUrban.totalEmployeeBonus, -0.5);
  assert.equal(stackedUrban.employmentMultiplier, 0.5);
  assert.ok(Math.abs(stackedUrban.totalEmployment - baseUrban.totalEmployment * 0.5) < 1e-6);
  assert.ok(Math.abs(stackedUrban.productivity - baseUrban.productivity * 2) < 1e-6, "halving employment must double productivity");

  const tpHtml = sb.outCalcRenderThroughputSectionHtml(sb.outCalcComputeAll().results[0]);
  assert.ok(tpHtml.includes("data-outcalc-local-emp") && tpHtml.includes("data-outcalc-global-emp"), "1.x UI should render local and global employment modifier inputs");

  // 8c. URL round-trip for localEmployeeBonus, globalEmployeeBonus (ge), and activeTechnologyKeys
  const encoded = calc.encodeOutputCalcStateToQuery(oc, {
    buildingByKey: sb.buildingRecordByKey,
    productionMethodGroupByKey: sb.productionMethodGroupByKey,
    productionMethodByKey: sb.productionMethodByKey,
  });
  assert.equal(encoded.get("ge"), "-10", "globalEmployeeBonus must encode to ge=-10");
  const decoded = calc.decodeOutputCalcQuery(encoded, {
    buildingByKey: sb.buildingRecordByKey,
    productionMethodGroupByKey: sb.productionMethodGroupByKey,
    productionMethodByKey: sb.productionMethodByKey,
    goodByKey: sb.goodByKey,
    stateRegionByKey: sb.byStateRegion,
    technologyByKey: sb.byTechnology,
  });
  assert.equal(decoded.globalEmployeeBonus, -10);
  assert.equal(decoded.scenarios[0].localEmployeeBonus, -15);
  assert.deepEqual([...decoded.scenarios[0].activeTechnologyKeys], serviceTechs);

  // 8d. Extreme negative stacking must floor at 0.05 (5% employment)
  s.localEmployeeBonus = -95;
  oc.globalEmployeeBonus = -50;
  const floored = sb.outCalcComputeAll().results[0].metrics;
  assert.equal(floored.employmentMultiplier, 0.05, "employmentMultiplier must clamp at 0.05 floor");
  assert.ok(floored.totalEmployment > 0 && Number.isFinite(floored.productivity), "floored employment and productivity must stay finite and positive");

  // 8e. Default zero values must not pollute URL query
  s.localEmployeeBonus = 0;
  s.activeTechnologyKeys = [];
  oc.globalEmployeeBonus = 0;
  const cleanEncoded = calc.encodeOutputCalcStateToQuery(oc, {
    buildingByKey: sb.buildingRecordByKey,
    productionMethodGroupByKey: sb.productionMethodGroupByKey,
    productionMethodByKey: sb.productionMethodByKey,
  });
  assert.equal(cleanEncoded.get("ge"), null, "zero globalEmployeeBonus must be omitted from URL");
  assert.ok(!cleanEncoded.get("s").endsWith("~"), "default scenario token must not contain trailing empty tildes");
}

console.log("PASS check_output_calculator_regressions: all 8 regression suites passed");
