import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = process.cwd();
const calc = require(path.join(root, "site/app/economy-calc.js"));

function loadChunk(relPath) {
  const txt = fs.readFileSync(path.join(root, relPath), "utf8");
  return JSON.parse(txt.slice(txt.indexOf("=") + 1).trim().replace(/;$/, ""));
}

const bdata = loadChunk("site/versions/1.15.3/data-buildings.js");
const gdata = loadChunk("site/versions/1.15.3/data-goods.js");
const rdata = loadChunk("site/versions/1.15.3/data-regions.js");
const tdata = loadChunk("site/versions/1.15.3/data-technologies.js");
const cdata = loadChunk("site/versions/1.15.3/data-companies.js");

const buildingByKey = new Map(bdata.buildings.map((b) => [b.key, b]));
const buildingGroupByKey = new Map(bdata.buildingGroups.map((g) => [g.key, g]));
const pmgByKey = new Map(bdata.productionMethodGroups.map((g) => [g.key, g]));
const pmByKey = new Map(bdata.productionMethods.map((m) => [m.key, m]));
const goodByKey = new Map(gdata.goods.map((g) => [g.key, g]));
const stateRegionByKey = new Map(rdata.stateRegions.map((r) => [r.key, r]));
const technologyByKey = new Map(tdata.technologies.map((t) => [t.key, t]));
const companyByKey = new Map(cdata.companies.map((c) => [c.key, c]));

// 1. Construction cost resolution & vanilla script_values consistency
assert.equal(calc.resolveBuildingConstructionCost(buildingByKey.get("building_construction_sector")), 25);
assert.equal(calc.resolveBuildingConstructionCost(buildingByKey.get("building_steel_mill")), 800);
assert.equal(calc.resolveBuildingConstructionCost(buildingByKey.get("building_coal_mine")), 400);
assert.equal(calc.resolveBuildingConstructionCost(buildingByKey.get("building_wheat_farm")), 200);
assert.equal(calc.resolveBuildingConstructionCost(buildingByKey.get("building_government_administration")), 100);

const vanillaBuildingValues = "D:\\SteamLibrary\\steamapps\\common\\Victoria 3\\game\\common\\script_values\\building_values.txt";
if (fs.existsSync(vanillaBuildingValues)) {
  const txt = fs.readFileSync(vanillaBuildingValues, "utf8");
  const matches = [...txt.matchAll(/^\s*(construction_cost_[a-z0-9_]+)\s*=\s*(\d+)/gm)];
  assert.ok(matches.length >= 9, "vanilla building_values.txt should define at least 9 construction_cost_* constants");
  for (const [, key, val] of matches) {
    assert.equal(calc.DEFAULT_CONSTRUCTION_COSTS[key], Number(val), `constant ${key} must match vanilla ${val}`);
  }
}

// 2. Throughput scaling vs workforce & economy of scale rules
assert.equal(calc.buildingSupportsEconomyOfScale(buildingByKey.get("building_steel_mill"), buildingGroupByKey), true);
assert.equal(calc.buildingSupportsEconomyOfScale(buildingByKey.get("building_coal_mine"), buildingGroupByKey), true);
assert.equal(calc.buildingSupportsEconomyOfScale(buildingByKey.get("building_government_administration"), buildingGroupByKey), true);
assert.equal(calc.buildingSupportsEconomyOfScale(buildingByKey.get("building_construction_sector"), buildingGroupByKey), false);
assert.equal(calc.buildingSupportsEconomyOfScale(buildingByKey.get("building_railway"), buildingGroupByKey), false);
assert.equal(calc.buildingSupportsEconomyOfScale(buildingByKey.get("building_barrack"), buildingGroupByKey), false);

const steelDefaults = calc.defaultMethodsForBuilding(buildingByKey.get("building_steel_mill"), pmgByKey, pmByKey);
const steelBase = calc.computeBuildingMetrics({
  building: buildingByKey.get("building_steel_mill"),
  level: 10,
  methodKeys: steelDefaults,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  globalThroughput: 0,
  economyOfScaleCap: 0,
});
const steelBoosted = calc.computeBuildingMetrics({
  building: buildingByKey.get("building_steel_mill"),
  level: 10,
  methodKeys: steelDefaults,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  globalThroughput: 25,
  economyOfScaleCap: 20, // 10 levels -> +10% (post-1.7: starts at level 1)
});
assert.equal(steelBoosted.totalEmployment, steelBase.totalEmployment, "throughput must NOT scale level_scaled employment");
assert.ok(Math.abs(steelBoosted.scaleBonus - 0.10) < 1e-9, "10-level steel mill should gain +10% EoS");
assert.ok(
  Math.abs(steelBoosted.outputs.get("steel") - steelBase.outputs.get("steel") * 1.35) < 1e-6,
  "throughput (+25% global + 10% EoS) must scale workforce_scaled goods output by 1.35x",
);
assert.ok(
  Math.abs(steelBoosted.annualGdp - steelBase.annualGdp * 1.35) < 1e-3,
  "throughput must scale value added (annual GDP) proportionally",
);
const steelEoS50 = calc.computeBuildingMetrics({
  building: buildingByKey.get("building_steel_mill"),
  level: 50,
  methodKeys: steelDefaults,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  economyOfScaleCap: 50,
});
assert.ok(Math.abs(steelEoS50.scaleBonus - 0.50) < 1e-9, "50-level steel mill should reach full +50% EoS");

const steelOutputBonus = calc.computeBuildingMetrics({
  building: buildingByKey.get("building_steel_mill"),
  level: 10,
  methodKeys: steelDefaults,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  localOutputBonus: 20,
  economyOfScaleCap: 0,
});
assert.ok(
  Math.abs(steelOutputBonus.outputs.get("steel") - steelBase.outputs.get("steel") * 1.2) < 1e-6,
  "localOutputBonus (+20%) must scale goods output by 1.2x",
);
assert.ok(
  Math.abs(steelOutputBonus.inputs.get("iron") - steelBase.inputs.get("iron")) < 1e-6,
  "localOutputBonus must NOT increase goods inputs",
);

// 3. GDP and pure consumption boundary (construction sector & govt admin must not yield negative GDP)
const csMetrics = calc.computeBuildingMetrics({
  building: buildingByKey.get("building_construction_sector"),
  level: 10,
  methodKeys: ["pm_iron_frame_buildings"],
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  globalThroughput: 20,
  economyOfScaleCap: 50,
});
assert.equal(csMetrics.scaleBonus, 0, "construction sector must not receive EoS bonus");
assert.equal(csMetrics.annualGdp, 0, "construction sector must not contribute negative GDP");
assert.ok(csMetrics.pureConsumptionWeeklyExpense > 0, "construction sector input expense must be tracked");
assert.equal(csMetrics.byproducts.country_construction_add, 10 * 5 * 1.2, "construction output must scale with global throughput");

// 4. Advanced simulation: price offsets, fixed_price, and weekly wage profit
const steelPriceUp = calc.computeBuildingMetrics({
  building: buildingByKey.get("building_steel_mill"),
  level: 10,
  methodKeys: steelDefaults,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  priceOffsets: { steel: 20, coal: -10 },
  avgWeeklyWage: 5,
});
assert.ok(steelPriceUp.annualGdp > steelBase.annualGdp, "+20% steel price & -10% coal price must increase GDP");
assert.ok(
  Math.abs(steelPriceUp.estimatedWeeklyProfit - (steelPriceUp.weeklyNetValue - steelPriceUp.totalEmployment * 5)) < 1e-6,
  "estimatedWeeklyProfit must equal weeklyNetValue - employment * avgWeeklyWage",
);
const goldGood = goodByKey.get("gold");
if (goldGood?.fixed_price) {
  assert.equal(calc.effectiveGoodPrice(goldGood, { gold: 50 }), goldGood.price, "fixed_price good must ignore price offset");
}

// 5A. Leontief closed-loop solve: 20-level iron construction sector
const ironEntries = [{
  id: "e1",
  buildingKey: "building_construction_sector",
  level: 20,
  methodKeys: ["pm_iron_frame_buildings"],
  localThroughput: 0,
  locked: true,
}];
const solveA = calc.solveLeontiefUpstream({
  entries: ironEntries,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  technologyByKey,
});
assert.equal(solveA.balanced, true, "iron construction upstream solve should balance cleanly");
assert.deepEqual(solveA.warnings, []);
const appliedA = calc.applyAdditionsToEntries(ironEntries, solveA.additions, true);
const summaryA = calc.computePlanSummary({
  entries: appliedA,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
});
assert.ok(summaryA.goodsBalance.every((g) => g.net >= -1e-6), "all goods deficits must be resolved after applying rounded additions");

// 5B. Leontief multi-cycle loop: 10 electric arc steel + 10 automotive
const heavyEntries = [
  { id: "h1", buildingKey: "building_steel_mill", level: 10, methodKeys: ["pm_electric_arc_process", "pm_rotary_valve_engine_building_steel_mill"], localThroughput: 0, locked: true },
  { id: "h2", buildingKey: "building_automotive_industry", level: 10, methodKeys: calc.defaultMethodsForBuilding(buildingByKey.get("building_automotive_industry"), pmgByKey, pmByKey), localThroughput: 0, locked: true },
];
const solveB = calc.solveLeontiefUpstream({
  entries: heavyEntries,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  technologyByKey,
});
assert.equal(solveB.balanced, true, "electric steel + automotive chain should balance cleanly");
assert.ok(solveB.additions.some((a) => a.buildingKey === "building_power_plant"));
assert.ok(solveB.additions.some((a) => a.buildingKey === "building_coal_mine"));
const appliedB = calc.applyAdditionsToEntries(heavyEntries, solveB.additions, true);
const summaryB = calc.computePlanSummary({
  entries: appliedB,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
});
assert.ok(summaryB.goodsBalance.every((g) => g.net >= -1e-6), "multi-cycle heavy chain must have zero remaining deficits");

// 5C. Locked producer protection
const lockedCoalEntries = [
  { id: "l1", buildingKey: "building_steel_mill", level: 10, methodKeys: steelDefaults, localThroughput: 0, locked: true },
  { id: "l2", buildingKey: "building_coal_mine", level: 1, methodKeys: calc.defaultMethodsForBuilding(buildingByKey.get("building_coal_mine"), pmgByKey, pmByKey), localThroughput: 0, locked: true },
];
const solveC = calc.solveLeontiefUpstream({
  entries: lockedCoalEntries,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
});
assert.ok(solveC.unresolvedDeficits.some((d) => d.goodKey === "coal" && d.reason === "locked_producer"), "locked coal mine must be respected and reported");
assert.ok(!solveC.additions.some((a) => a.buildingKey === "building_coal_mine"), "locked coal mine must not be modified");

// 5D. Singular linear system resilience
assert.equal(calc.solveLinearSystem([[1, -1], [-1, 1]], [10, 10]), null, "singular system must return null cleanly");

// 6. State constraints check (STATE_SHANXI)
const shanxi = stateRegionByKey.get("STATE_SHANXI");
assert.ok(shanxi, "STATE_SHANXI must exist");
const stateCheck = calc.evaluateStateConstraints({
  entries: [
    { id: "s1", buildingKey: "building_coal_mine", level: 200, methodKeys: [], localThroughput: 0, locked: false },
    { id: "s2", buildingKey: "building_wheat_farm", level: 400, methodKeys: [], localThroughput: 0, locked: false },
    { id: "s3", buildingKey: "building_cotton_plantation", level: 10, methodKeys: [], localThroughput: 0, locked: false },
  ],
  stateRegionsSelected: [shanxi],
  buildingByKey,
  totalEmployment: shanxi.starting_population + 50000,
});
assert.equal(stateCheck.hasViolation, true);
assert.equal(stateCheck.populationStatus, "over");
assert.equal(stateCheck.arableStatus, "over");
assert.ok(stateCheck.arableUnsupported.includes("building_cotton_plantation"), "Shanxi should reject cotton plantation");
assert.equal(stateCheck.resourceChecks.find((c) => c.buildingKey === "building_coal_mine")?.status, "over");
assert.ok(stateCheck.traits.length > 0, "Shanxi traits should be preserved");

// 7. URL encode & decode roundtrip
const originalState = {
  entries: [
    { id: "u1", buildingKey: "building_steel_mill", level: 12, methodKeys: ["pm_electric_arc_process", "pm_rotary_valve_engine_building_steel_mill"], localThroughput: 15, locked: true },
    { id: "u2", buildingKey: "building_coal_mine", level: 8, methodKeys: calc.defaultMethodsForBuilding(buildingByKey.get("building_coal_mine"), pmgByKey, pmByKey), localThroughput: 0, locked: false },
  ],
  globalThroughput: 25,
  economyOfScaleCap: 30,
  selectedStateKeys: ["STATE_SHANXI"],
  priceOffsets: { steel: 20, coal: -15 },
  avgWeeklyWage: 4.5,
  producerOverrides: { wood: "building_logging_camp" },
  importedCompanyKeys: ["company_krupp"],
};
const query = calc.encodePlannerStateToQuery(originalState, {
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
});
const decoded = calc.decodePlannerQuery(query, {
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  stateRegionByKey,
  goodByKey,
});
assert.equal(decoded.entries.length, 2);
assert.equal(decoded.entries[0].level, 12);
assert.equal(decoded.entries[0].localThroughput, 15);
assert.equal(decoded.entries[0].locked, true);
assert.deepEqual(decoded.entries[0].methodKeys, originalState.entries[0].methodKeys);
assert.equal(decoded.globalThroughput, 25);
assert.equal(decoded.economyOfScaleCap, 30);
assert.deepEqual(decoded.selectedStateKeys, ["STATE_SHANXI"]);
assert.deepEqual(decoded.priceOffsets, { steel: 20, coal: -15 });
assert.equal(decoded.avgWeeklyWage, 4.5);
assert.deepEqual(decoded.producerOverrides, { wood: "building_logging_camp" });
assert.deepEqual(decoded.importedCompanyKeys, ["company_krupp"]);

const importDecoded = calc.decodePlannerQuery(new URLSearchParams("importBuildings=building_steel_mill,building_coal_mine&fromCompany=company_krupp"), {
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  stateRegionByKey,
  goodByKey,
});
assert.equal(importDecoded.entries.length, 2);
assert.deepEqual(importDecoded.importedCompanyKeys, ["company_krupp"]);

// 8. Fixed-point Leontief under Economy of Scale 50% (must eliminate tools deficit & avoid over-building)
const solveEos50 = calc.solveLeontiefUpstream({
  entries: ironEntries,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  technologyByKey,
  economyOfScaleCap: 50,
});
assert.equal(solveEos50.balanced, true, "EoS=50% Leontief must converge with zero warnings");
const appliedEos50 = calc.applyAdditionsToEntries(ironEntries, solveEos50.additions, true);
const sumEos50 = calc.computePlanSummary({
  entries: appliedEos50,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  economyOfScaleCap: 50,
});
assert.ok(sumEos50.goodsBalance.every((g) => g.net >= -1e-4), "EoS=50% rounded apply must have zero residual deficits");
const ironMineEos50 = solveEos50.additions.find((a) => a.buildingKey === "building_iron_mine");
assert.ok(ironMineEos50 && ironMineEos50.roundedDelta <= 40, "EoS=50% must require significantly fewer iron mines than linear 50");

// 9. Secondary PM producers catalog & hardwood upstream balancing
const catalog = calc.buildGoodProducerCatalog({
  buildings: bdata.buildings,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  technologyByKey,
});
for (const gk of ["hardwood", "steamers", "liquor", "luxury_clothes", "luxury_furniture", "porcelain", "radios", "tanks", "aeroplanes"]) {
  assert.ok((catalog.get(gk) || []).length > 0, `catalog must find producer for ${gk}`);
}
assert.equal(catalog.get("liquor")[0].buildingKey, "building_food_industry", "liquor must prefer food industry over cossack host");

const luxEntries = [
  { id: "lx1", buildingKey: "building_furniture_manufactory", level: 10, methodKeys: ["pm_lathe", "pm_luxury_furniture", "pm_automation_disabled"], localThroughput: 0, locked: true },
  { id: "lx2", buildingKey: "building_logging_camp", level: 5, methodKeys: ["pm_simple_forestry", "pm_no_hardwood", "pm_no_equipment", "pm_road_carts"], localThroughput: 0, locked: false },
];
const solveLux = calc.solveLeontiefUpstream({
  entries: luxEntries,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  technologyByKey,
  economyOfScaleCap: 20,
});
assert.equal(solveLux.balanced, true, "luxury furniture chain including hardwood must balance");
const appliedLux = calc.applyAdditionsToEntries(luxEntries, solveLux.additions, true);
assert.ok(
  appliedLux.some((e) => e.buildingKey === "building_logging_camp" && e.methodKeys.includes("pm_no_hardwood")),
  "original non-hardwood logging camp row must stay intact",
);
assert.ok(
  appliedLux.some((e) => e.buildingKey === "building_logging_camp" && e.methodKeys.includes("pm_increased_hardwood")),
  "hardwood logging camp row must be added cleanly",
);

// 10. Tech era preset must keep secondary branches untouched and separate automation
const textileBld = buildingByKey.get("building_textile_mill");
const textileBase = calc.defaultMethodsForBuilding(textileBld, pmgByKey, pmByKey);
const textileEra3Keep = calc.applyTechEraPresetToEntry({
  building: textileBld,
  currentMethodKeys: textileBase,
  techEraMax: 3,
  automationMode: "keep",
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  technologyByKey,
});
assert.equal(textileEra3Keep[0], "pm_sewing_machines");
assert.equal(textileEra3Keep[1], "pm_no_luxury_clothes");
assert.equal(textileEra3Keep[2], "pm_traditional_looms");

const textileEra3Auto = calc.applyTechEraPresetToEntry({
  building: textileBld,
  currentMethodKeys: textileEra3Keep,
  techEraMax: 3,
  automationMode: "era",
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  technologyByKey,
});
assert.equal(textileEra3Auto[2], "pm_mechanized_looms");

// 11. State availableResources & fromCountry roundtrip
const shanxiEmptyCheck = calc.evaluateStateConstraints({
  entries: [],
  stateRegionsSelected: [shanxi],
  buildingByKey,
  totalEmployment: 0,
});
assert.equal(shanxiEmptyCheck.availableResources.find((r) => r.buildingKey === "building_coal_mine")?.limit, 116);
assert.equal(shanxiEmptyCheck.availableResources.find((r) => r.buildingKey === "building_iron_mine")?.limit, 96);
assert.equal(shanxiEmptyCheck.availableResources.find((r) => r.buildingKey === "building_sulfur_mine")?.limit, 48);
assert.equal(shanxiEmptyCheck.availableResources.find((r) => r.buildingKey === "building_oil_rig")?.limit, 30);

const countryDecoded = calc.decodePlannerQuery(new URLSearchParams("importBuildings=building_steel_mill&fromCompany=company_krupp&fromCountry=PRU"), {
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  stateRegionByKey,
  goodByKey,
});
assert.equal(countryDecoded.importedCountryTag, "PRU");

// 12. sr @routeId + era + auto URL roundtrip fidelity
const routeRoundtripState = {
  entries: [
    { id: "r1", buildingKey: "building_furniture_manufactory", level: 4, methodKeys: ["pm_lathe", "pm_luxury_furniture", "pm_automation_disabled"], localThroughput: 0, locked: false },
  ],
  globalThroughput: 0,
  economyOfScaleCap: 20,
  selectedStateKeys: [],
  priceOffsets: {},
  avgWeeklyWage: 0,
  producerOverrides: {
    hardwood: "building_logging_camp@pm_increased_hardwood",
    fabric: "building_livestock_ranch@default",
  },
  importedCompanyKeys: [],
  techEraPreset: "3",
  automationPreset: "era",
};
const routeQuery = calc.encodePlannerStateToQuery(routeRoundtripState, {
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
});
const routeDecoded = calc.decodePlannerQuery(routeQuery, {
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  stateRegionByKey,
  goodByKey,
});
assert.deepEqual(routeDecoded.producerOverrides, routeRoundtripState.producerOverrides, "sr @routeId overrides must survive URL roundtrip");
assert.equal(routeDecoded.techEraPreset, "3", "techEraPreset must survive URL roundtrip");
assert.equal(routeDecoded.automationPreset, "era", "automationPreset must survive URL roundtrip");

// 13. Unlocked existing upstream building with custom PMs must be expanded instead of spawning default-PM copy
const coalBuilding = buildingByKey.get("building_coal_mine");
const upgradedCoalMethods = calc.applyTechEraPresetToEntry({
  building: coalBuilding,
  currentMethodKeys: calc.defaultMethodsForBuilding(coalBuilding, pmgByKey, pmByKey),
  techEraMax: 3,
  automationMode: "era",
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  technologyByKey,
});
const customCoalEntries = [
  { id: "cc1", buildingKey: "building_steel_mill", level: 10, methodKeys: ["pm_bessemer_process", "pm_rotary_valve_engine_building_steel_mill"], localThroughput: 0, locked: true },
  { id: "cc2", buildingKey: "building_coal_mine", level: 2, methodKeys: upgradedCoalMethods, localThroughput: 0, locked: false },
];
const solveCustomCoal = calc.solveLeontiefUpstream({
  entries: customCoalEntries,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  technologyByKey,
  economyOfScaleCap: 20,
});
assert.equal(solveCustomCoal.balanced, true);
const coalAddition = solveCustomCoal.additions.find((a) => a.buildingKey === "building_coal_mine");
assert.ok(coalAddition && coalAddition.currentLevel === 2, "must expand the existing 2-level upgraded coal mine");
assert.equal(
  solveCustomCoal.additions.filter((a) => a.buildingKey === "building_coal_mine").length,
  1,
  "must not spawn an extra picks-and-shovels coal mine row",
);
assert.deepEqual(coalAddition.methodKeys, upgradedCoalMethods);

const topUpCoal = calc.computeSingleGoodTopUp({
  goodKey: "coal",
  deficitAmount: 50,
  entries: customCoalEntries,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  technologyByKey,
  economyOfScaleCap: 20,
});
assert.ok(topUpCoal && topUpCoal.buildingKey === "building_coal_mine");
assert.deepEqual(topUpCoal.methodKeys, upgradedCoalMethods, "single-good top-up must also reuse custom-PM coal mine");

// 14. Pareto-minimal rounding in complex high-era EoS=50% closed loop (no redundant overshoot)
const electricEra4Entries = ["building_automotive_industry", "building_electrics_industry", "building_power_plant", "building_railway"].map((bKey, idx) => {
  const b = buildingByKey.get(bKey);
  const lvl = (bKey === "building_automotive_industry" || bKey === "building_electrics_industry") ? 10 : 5;
  const methods = calc.applyTechEraPresetToEntry({
    building: b,
    currentMethodKeys: calc.defaultMethodsForBuilding(b, pmgByKey, pmByKey),
    techEraMax: 4,
    automationMode: "era",
    productionMethodGroupByKey: pmgByKey,
    productionMethodByKey: pmByKey,
    technologyByKey,
  });
  return { id: `ee${idx + 1}`, buildingKey: bKey, level: lvl, methodKeys: methods, localThroughput: 0, locked: false };
});
const solveEra4Eos50 = calc.solveLeontiefUpstream({
  entries: electricEra4Entries,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  technologyByKey,
  techEraMax: 4,
  globalThroughput: 30,
  economyOfScaleCap: 50,
});
assert.equal(solveEra4Eos50.balanced, true, "Era 4 + auto + EoS=50% + TP=+30% must balance");
const appliedEra4 = calc.applyAdditionsToEntries(electricEra4Entries, solveEra4Eos50.additions, true);
const sumEra4 = calc.computePlanSummary({
  entries: appliedEra4,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  globalThroughput: 30,
  economyOfScaleCap: 50,
});
assert.ok(sumEra4.goodsBalance.every((g) => g.net >= -1e-4), "Era 4 closed loop must have zero deficits");
for (const add of solveEra4Eos50.additions) {
  const reducedAdditions = solveEra4Eos50.additions.map((a) => (a.varKey === add.varKey ? { ...a, roundedDelta: Math.max(0, a.roundedDelta - 1) } : a));
  const reducedEntries = calc.applyAdditionsToEntries(electricEra4Entries, reducedAdditions, true);
  const reducedSummary = calc.computePlanSummary({
    entries: reducedEntries,
    buildingByKey,
    productionMethodGroupByKey: pmgByKey,
    productionMethodByKey: pmByKey,
    goodByKey,
    buildingGroupByKey,
    globalThroughput: 30,
    economyOfScaleCap: 50,
  });
  assert.ok(
    reducedSummary.goodsBalance.some((g) => g.net < -1e-4),
    `additions must be Pareto-minimal: reducing ${add.buildingKey} by 1 should expose a deficit`,
  );
}

// 15. Cossack host treated as subsistence variant; excluded non-planner buildings hidden
const cossack = buildingByKey.get("building_cossack_host");
assert.ok(cossack, "building_cossack_host must exist");
assert.equal(calc.SUBSISTENCE_BUILDING_GROUPS.has("bg_cossack_host"), true);
assert.equal(calc.isExcludedPlannerBuilding(cossack), false, "cossack host belongs under subsistence toggle, not hard exclusion");
assert.equal(calc.isSpecialPlannerBuilding(cossack), true, "cossack host must be hidden under special/subsistence toggle");
const cossackStateCheck = calc.evaluateStateConstraints({
  entries: [{ id: "cs1", buildingKey: "building_cossack_host", level: 2, methodKeys: [], localThroughput: 0, locked: false }],
  stateRegionsSelected: [shanxi],
  buildingByKey,
  totalEmployment: 10000,
});
assert.ok(!cossackStateCheck.arableUnsupported.includes("building_cossack_host"), "cossack host must not trigger arableUnsupported");

const urbanCenterVanilla = buildingByKey.get("building_urban_center");
assert.ok(urbanCenterVanilla, "building_urban_center must exist");
assert.equal(calc.isExcludedPlannerBuilding(urbanCenterVanilla), false, "urban center belongs under special toggle & output calc, not hard exclusion");
assert.equal(calc.isSpecialPlannerBuilding(urbanCenterVanilla), true, "urban center must be grouped under special toggle in planner catalog");
assert.equal(calc.EXCLUDED_PRODUCER_GROUPS.has("bg_service"), true, "bg_service must stay excluded from Leontief auto-balancing");

for (const exKey of ["building_gold_field", "building_eiffel_tower", "building_financial_district", "building_conscription_center", "building_army_logistics_center"]) {
  assert.equal(calc.isExcludedPlannerBuilding(buildingByKey.get(exKey)), true, `${exKey} must be excluded from planner`);
}

// 16. Rubber plantation default PM must choose default_labour instead of slave_exploitation_rubber
const rubberDefault = calc.defaultMethodsForBuilding(buildingByKey.get("building_rubber_plantation"), pmgByKey, pmByKey);
assert.ok(rubberDefault.includes("default_labour"), `rubber plantation must default to default_labour, got ${rubberDefault.join(",")}`);

// 17. State decrees + company own throughput + company prosperity throughput modifiers & URL roundtrip
const throughputModifiers = {
  activeDecrees: ["manufacturing", "resources"],
  decreeTier: 25,
  companyThroughputConfigs: [{ companyKey: "company_krupp", bonusPct: 20, selectedExtensions: [] }],
  companyProsperityKeys: ["company_anglo_persian_oil"],
  companyByKey,
};
const kruppSteelExtra = calc.computeExtraThroughputForBuilding({
  building: buildingByKey.get("building_steel_mill"),
  buildingGroupByKey,
  throughputModifiers,
});
assert.equal(kruppSteelExtra.decreePct, 25, "manufacturing decree +25% must apply to steel mill");
assert.equal(kruppSteelExtra.companyOwnPct, 20, "Krupp own throughput +20% must apply to steel mill");

const uncheckIronExtra = calc.computeExtraThroughputForBuilding({
  building: buildingByKey.get("building_iron_mine"),
  buildingGroupByKey,
  throughputModifiers,
});
assert.equal(uncheckIronExtra.decreePct, 25, "resources decree +25% must apply to iron mine");
assert.equal(uncheckIronExtra.companyOwnPct, 0, "unchecked Krupp extension iron mine must get 0% company own bonus");

const oilProsperityExtra = calc.computeExtraThroughputForBuilding({
  building: buildingByKey.get("building_oil_rig"),
  buildingGroupByKey,
  throughputModifiers,
});
assert.equal(oilProsperityExtra.decreePct, 25);
assert.equal(oilProsperityExtra.companyProsperityPct, 30, "Anglo-Persian Oil prosperity +30% must apply to bg_oil_extraction");

// Solve under manufacturing decree +25% must require fewer coal mines/tools than without buffs
const solveSteelNoBuff = calc.solveLeontiefUpstream({
  entries: [{ id: "sb1", buildingKey: "building_steel_mill", level: 20, methodKeys: ["pm_bessemer_process"], localThroughput: 0, locked: true }],
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  technologyByKey,
});
const solveSteelWithBuff = calc.solveLeontiefUpstream({
  entries: [{ id: "sb1", buildingKey: "building_steel_mill", level: 20, methodKeys: ["pm_bessemer_process"], localThroughput: 0, locked: true }],
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  technologyByKey,
  techEraMax: 4,
  automationMode: "era",
  throughputModifiers,
});
assert.equal(solveSteelWithBuff.balanced, true);
const buffIronAdd = solveSteelWithBuff.additions.find((a) => a.buildingKey === "building_iron_mine");
assert.ok(buffIronAdd && buffIronAdd.methodKeys.some((mk) => mk.includes("steam_donkey") || mk.includes("rail_transport")), "solver with automationMode=era must enable automation PMs on newly spawned mines");

// URL encode & decode for dec, decTier, ct, cp, fromExt
const buffQuery = calc.encodePlannerStateToQuery({
  entries: [{ id: "b1", buildingKey: "building_steel_mill", level: 10, methodKeys: steelDefaults, localThroughput: 0, locked: false }],
  activeDecrees: ["manufacturing", "resources"],
  decreeTier: 25,
  companyThroughputConfigs: [{ companyKey: "company_krupp", bonusPct: 20, selectedExtensions: ["building_iron_mine"] }],
  companyProsperityKeys: ["company_anglo_persian_oil"],
  importedCompanyKeys: ["company_krupp"],
  importedCompanyExtensions: { company_krupp: ["building_iron_mine"] },
}, { buildingByKey, productionMethodGroupByKey: pmgByKey, productionMethodByKey: pmByKey });
const buffDecoded = calc.decodePlannerQuery(buffQuery, {
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  stateRegionByKey,
  goodByKey,
});
assert.deepEqual(buffDecoded.activeDecrees, ["resources"].length ? ["manufacturing", "resources"] : []);
assert.equal(buffDecoded.decreeTier, 25);
assert.deepEqual(buffDecoded.companyThroughputConfigs, [{ companyKey: "company_krupp", useAutoBonus: false, bonusPct: 20, ownershipPct: 100, selectedExtensions: ["building_iron_mine"] }]);
assert.deepEqual(buffDecoded.companyProsperityKeys, ["company_anglo_persian_oil"]);
assert.deepEqual(buffDecoded.importedCompanyExtensions, { company_krupp: ["building_iron_mine"] });

// 18. V1.4 guarantees: services non-balanced, mining explosives activated, military excluded,
// company rank/prestige throughput auto-formula, 5 power bloc principles, rayon silk multi-route, URL pb/cr/prk/:auto roundtrip
assert.equal(calc.NON_BALANCED_GOODS.has("services"), true, "services must be marked non-balanced");
const skyscraperEntries = [{
  id: "sv1",
  buildingKey: "building_power_plant",
  level: 2,
  methodKeys: calc.defaultMethodsForBuilding(buildingByKey.get("building_power_plant"), pmgByKey, pmByKey),
  localThroughput: 0,
  locked: true,
}];
// Manually test an entry consuming services (if any) or simulate services deficit check via goodByKey/building
const barrackB = buildingByKey.get("building_barrack");
const navalB = buildingByKey.get("building_naval_base");
assert.equal(calc.isExcludedPlannerBuilding(barrackB), true, "building_barrack must be excluded");
assert.equal(calc.isExcludedPlannerBuilding(navalB), true, "building_naval_base must be excluded");

const ironMineB = buildingByKey.get("building_iron_mine");
const ironEra3 = calc.applyTechEraPresetToEntry({
  building: ironMineB,
  currentMethodKeys: calc.defaultMethodsForBuilding(ironMineB, pmgByKey, pmByKey),
  techEraMax: 3,
  automationMode: "keep",
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  technologyByKey,
  activePrinciples: [],
});
assert.ok(ironEra3.includes("pm_dynamite_building_iron_mine"), `Era 3 iron mine must activate dynamite PM, got ${ironEra3.join(",")}`);

const railwayB = buildingByKey.get("building_railway");
const railEra5Locked = calc.applyTechEraPresetToEntry({
  building: railwayB,
  currentMethodKeys: calc.defaultMethodsForBuilding(railwayB, pmgByKey, pmByKey),
  techEraMax: 5,
  automationMode: "keep",
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  technologyByKey,
  activePrinciples: [],
});
assert.equal(railEra5Locked.some((mk) => mk.includes("principle")), false, "principle PMs must stay blocked without transport principle");
const railEra5Unlocked = calc.applyTechEraPresetToEntry({
  building: railwayB,
  currentMethodKeys: calc.defaultMethodsForBuilding(railwayB, pmgByKey, pmByKey),
  techEraMax: 5,
  automationMode: "keep",
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  technologyByKey,
  activePrinciples: ["transport"],
});
assert.equal(railEra5Unlocked.some((mk) => mk.includes("principle_transport_3")), true, "transport principle must unlock principle_transport_3 on railway");

// Company auto throughput formula & EoS effective cap
assert.equal(calc.computeCountryCompanyThroughputPct({ prestigeRank: 1, activePrinciples: [] }).totalPct, 30);
assert.equal(calc.computeCountryCompanyThroughputPct({ prestigeRank: 10, activePrinciples: [] }).totalPct, 20);
assert.equal(calc.computeCountryCompanyThroughputPct({ prestigeRank: 50, activePrinciples: [] }).totalPct, 18.3);
assert.equal(calc.computeCountryCompanyThroughputPct({ prestigeRank: 50, activePrinciples: [], rankedCountryCount: 100 }).totalPct, 15);
assert.equal(calc.computeCountryCompanyThroughputPct({ prestigeRank: 1, activePrinciples: ["companies", "internal_trade"] }).totalPct, 45);
assert.equal(calc.effectiveEconomyOfScaleCap(0, ["transport"]), 0);
assert.equal(calc.effectiveEconomyOfScaleCap(20, ["transport"]), 30);
assert.equal(calc.effectiveEconomyOfScaleCap(50, ["transport"]), 60);

const principleFoodAgriExtra = calc.computeExtraThroughputForBuilding({
  building: buildingByKey.get("building_wheat_farm"),
  buildingGroupByKey,
  throughputModifiers: { prestigeRank: 1, activePrinciples: ["food_standardization"] },
});
assert.equal(principleFoodAgriExtra.principlePct, 10, "food_standardization must grant +10% to agriculture");

const principleMilExtra = calc.computeExtraThroughputForBuilding({
  building: buildingByKey.get("building_automotive_industry"),
  buildingGroupByKey,
  throughputModifiers: { prestigeRank: 1, activePrinciples: ["military_industry"] },
});
assert.equal(principleMilExtra.principlePct, 10, "military_industry must grant +10% to automotive industry");

// Rayon included in silk producer catalog
const silkCatalog = calc.buildGoodProducerCatalog({
  buildings: bdata.buildings,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  techEraMax: 5,
  technologyByKey,
  automationMode: "keep",
  activePrinciples: [],
});
const silkRoutes = silkCatalog.get("silk") || [];
assert.ok(silkRoutes.some((opt) => opt.buildingKey === "building_synthetics_plant" && opt.switchedMethodKey === "pm_rayon"), "pm_rayon must appear in silk producer routes");

// URL roundtrip with pb, cr, prk, ct:auto
const autoQuery = calc.encodePlannerStateToQuery({
  entries: [{ id: "a1", buildingKey: "building_steel_mill", level: 10, methodKeys: steelDefaults, localThroughput: 0, locked: false }],
  countryRank: "minor_power",
  prestigeRank: 25,
  activePrinciples: ["companies", "transport"],
  companyThroughputConfigs: [{ companyKey: "company_krupp", useAutoBonus: true, bonusPct: null, selectedExtensions: ["building_iron_mine"] }],
}, { buildingByKey, productionMethodGroupByKey: pmgByKey, productionMethodByKey: pmByKey });
const autoDecoded = calc.decodePlannerQuery(autoQuery, {
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  stateRegionByKey,
  goodByKey,
});
assert.equal(autoDecoded.countryRank, "minor_power");
assert.equal(autoDecoded.prestigeRank, 25);
assert.deepEqual(autoDecoded.activePrinciples, ["companies", "transport"]);
assert.deepEqual(autoDecoded.companyThroughputConfigs, [{ companyKey: "company_krupp", useAutoBonus: true, bonusPct: null, ownershipPct: 100, selectedExtensions: ["building_iron_mine"] }]);

// Verify no building consuming services attempts to spawn urban center or port during solve
const adminB = buildingByKey.get("building_government_administration");
const adminMethods = calc.applyTechEraPresetToEntry({
  building: adminB,
  currentMethodKeys: calc.defaultMethodsForBuilding(adminB, pmgByKey, pmByKey),
  techEraMax: 4,
  automationMode: "keep",
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  technologyByKey,
});
const servicesConsumptionSolve = calc.solveLeontiefUpstream({
  entries: [{ id: "ga1", buildingKey: "building_government_administration", level: 5, methodKeys: adminMethods, localThroughput: 0, locked: true }],
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  technologyByKey,
  techEraMax: 4,
});
assert.equal(servicesConsumptionSolve.additions.some((a) => a.buildingKey === "building_port"), false, "solver must not spawn ports for services");
assert.equal((servicesConsumptionSolve.unresolvedDeficits || []).some((d) => d.goodKey === "services"), false, "services must not be flagged as unresolved deficit");

// 19. V1.5 additions: construction principle + 4-principle cap, state trait throughput math, company ownershipPct, URL stt/@share roundtrip
assert.equal(calc.MAX_POWER_BLOC_PRINCIPLES, 4);
const csB = buildingByKey.get("building_construction_sector");
const csMethods = calc.defaultMethodsForBuilding(csB, pmgByKey, pmByKey);
const csNoPrinciple = calc.computePlanSummary({
  entries: [
    { id: "cs0", buildingKey: "building_construction_sector", level: 10, methodKeys: csMethods, localThroughput: 0, locked: false },
    { id: "st0", buildingKey: "building_steel_mill", level: 10, methodKeys: steelDefaults, localThroughput: 0, locked: false },
  ],
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  throughputModifiers: { prestigeRank: 1, activePrinciples: [] },
});
const csWithPrinciple = calc.computePlanSummary({
  entries: [
    { id: "cs0", buildingKey: "building_construction_sector", level: 10, methodKeys: csMethods, localThroughput: 0, locked: false },
    { id: "st0", buildingKey: "building_steel_mill", level: 10, methodKeys: steelDefaults, localThroughput: 0, locked: false },
  ],
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  throughputModifiers: { prestigeRank: 1, activePrinciples: ["construction"] },
});
assert.ok(Math.abs((csWithPrinciple.totals.totalStateConstructionMult - csNoPrinciple.totals.totalStateConstructionMult) - 0.1) < 1e-6, "construction principle must add +0.1 state construction mult");
assert.ok(csWithPrinciple.totals.estimatedConstructionWeeks < csNoPrinciple.totals.estimatedConstructionWeeks, "construction principle must reduce estimated construction weeks");

// State trait throughput extraction & toggle
const shanxiTraitMods = calc.extractStateTraitThroughputModifiers([shanxi]);
assert.ok(shanxiTraitMods.some((m) => m.kind === "group" && m.target === "bg_agriculture" && m.valuePct === 15), "Shanxi loess plateau must yield +15% bg_agriculture");
assert.ok(shanxiTraitMods.some((m) => m.kind === "group" && m.target === "bg_plantations" && m.valuePct === 15), "Shanxi loess plateau must yield +15% bg_plantations");
const wheatWithTrait = calc.computeExtraThroughputForBuilding({
  building: buildingByKey.get("building_wheat_farm"),
  buildingGroupByKey,
  throughputModifiers: { prestigeRank: 1, selectedStateRegions: [shanxi], applyStateTraits: true },
});
assert.equal(wheatWithTrait.stateTraitPct, 15, "wheat farm must get +15% stateTraitPct when Shanxi trait applied");
const wheatWithoutTrait = calc.computeExtraThroughputForBuilding({
  building: buildingByKey.get("building_wheat_farm"),
  buildingGroupByKey,
  throughputModifiers: { prestigeRank: 1, selectedStateRegions: [shanxi], applyStateTraits: false },
});
assert.equal(wheatWithoutTrait.stateTraitPct, 0, "wheat farm must get 0 stateTraitPct when applyStateTraits=false");

// Company ownershipPct 50% halves auto +30% to +15%
const kruppHalfShare = calc.computeExtraThroughputForBuilding({
  building: buildingByKey.get("building_steel_mill"),
  buildingGroupByKey,
  throughputModifiers: {
    prestigeRank: 1,
    companyThroughputConfigs: [{ companyKey: "company_krupp", useAutoBonus: true, bonusPct: null, ownershipPct: 50, selectedExtensions: [] }],
    companyByKey,
  },
});
assert.equal(kruppHalfShare.companyOwnPct, 15, "50% ownership share of +30% company throughput must yield +15%");

// 4-principle cap & @ownership / stt URL roundtrip
const capQuery = calc.encodePlannerStateToQuery({
  entries: [{ id: "v15", buildingKey: "building_steel_mill", level: 10, methodKeys: steelDefaults, localThroughput: 0, locked: false }],
  activePrinciples: ["companies", "internal_trade", "transport", "food_standardization"],
  applyStateTraitsMode: "on",
  companyThroughputConfigs: [{ companyKey: "company_krupp", useAutoBonus: true, bonusPct: null, ownershipPct: 50, selectedExtensions: ["building_iron_mine"] }],
}, { buildingByKey, productionMethodGroupByKey: pmgByKey, productionMethodByKey: pmByKey });
const capQueryWithExtra = new URLSearchParams(capQuery.toString());
capQueryWithExtra.set("pb", "companies,internal_trade,transport,food_standardization,construction,military_industry");
const capDecoded = calc.decodePlannerQuery(capQueryWithExtra, {
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  stateRegionByKey,
  goodByKey,
});
assert.equal(capDecoded.activePrinciples.length, 4, "decoded activePrinciples must be capped at MAX_POWER_BLOC_PRINCIPLES=4");
assert.equal(capDecoded.applyStateTraitsMode, "on");
assert.deepEqual(capDecoded.companyThroughputConfigs, [{ companyKey: "company_krupp", useAutoBonus: true, bonusPct: null, ownershipPct: 50, selectedExtensions: ["building_iron_mine"] }]);

// 20. V1.6 additions: vanilla infra usage per level, construction principle -75% sector infra,
// internal_trade +10% state infra mult, Shanxi Yellow River +15 infra, railway top-up helper
assert.equal(calc.DEFAULT_INFRASTRUCTURE_USAGE_PER_LEVEL.bg_heavy_industry, 2.5);
assert.equal(calc.DEFAULT_INFRASTRUCTURE_USAGE_PER_LEVEL.bg_light_industry, 1.5);
assert.equal(calc.DEFAULT_INFRASTRUCTURE_USAGE_PER_LEVEL.bg_mining, 2);
assert.equal(calc.DEFAULT_INFRASTRUCTURE_USAGE_PER_LEVEL.bg_agriculture, 1);

const csInfraDefault = calc.resolveBuildingInfrastructureUsagePerLevel(csB, buildingGroupByKey, { activePrinciples: [] });
const csInfraPrinciple = calc.resolveBuildingInfrastructureUsagePerLevel(csB, buildingGroupByKey, { activePrinciples: ["construction"] });
assert.equal(csInfraDefault, 2, "construction sector default infra usage is 2 per level");
assert.equal(csInfraPrinciple, 0.5, "construction principle must reduce construction sector infra usage by -75% to 0.5");

assert.equal(calc.extractStateTraitInfrastructureAdd([shanxi]), 15, "Shanxi Yellow River must contribute +15 infrastructure");
const infraWithInternalTrade = calc.computePlanSummary({
  entries: [
    { id: "inf1", buildingKey: "building_construction_sector", level: 10, methodKeys: csMethods, localThroughput: 0, locked: false },
    { id: "inf2", buildingKey: "building_steel_mill", level: 10, methodKeys: steelDefaults, localThroughput: 0, locked: false },
  ],
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  throughputModifiers: {
    prestigeRank: 1,
    activePrinciples: ["internal_trade", "construction"],
    selectedStateRegions: [shanxi],
    applyStateTraits: true,
  },
});
// Shanxi base 3 + Yellow River 15 = 18; internal_trade +10% => 19.8 supply.
// Usage: 10 construction_sector * 0.5 + 10 steel_mill * 2.5 = 30. Net = -10.2.
assert.equal(infraWithInternalTrade.totals.stateBaseInfrastructure, 18);
assert.equal(infraWithInternalTrade.totals.totalInfrastructureSupply, 19.8);
assert.equal(infraWithInternalTrade.totals.totalInfrastructureUsage, 30);
assert.equal(infraWithInternalTrade.totals.netInfrastructure, -10.2);

const railFixEra3 = calc.computeRailwayLevelsForInfraDeficit({
  deficitInfra: -infraWithInternalTrade.totals.netInfrastructure,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  buildingGroupByKey,
  technologyByKey,
  techEraMax: 3,
  automationMode: "keep",
  activePrinciples: ["internal_trade", "construction"],
  stateInfrastructureMult: infraWithInternalTrade.totals.stateInfrastructureMult,
});
assert.ok(railFixEra3 && railFixEra3.levelsNeeded >= 1 && railFixEra3.perLevelInfra >= 10, `Era 3 railway top-up plan must compute valid levels: ${JSON.stringify(railFixEra3)}`);

// 21. V1.7 audit fixes: subsistence no-EoS, 291-country rank denominator, multi-company ownership sum <= 100%, goods_output_*_mult state trait
const subFarm = buildingByKey.get("building_subsistence_farm");
const subPasture = buildingByKey.get("building_subsistence_pasture");
assert.equal(calc.buildingSupportsEconomyOfScale(subFarm, buildingGroupByKey), false, "subsistence farm must not receive EoS");
assert.equal(calc.buildingSupportsEconomyOfScale(subPasture, buildingGroupByKey), false, "subsistence pasture must not receive EoS");
const subFarmMetrics = calc.computeBuildingMetrics({
  building: subFarm,
  level: 20,
  methodKeys: calc.defaultMethodsForBuilding(subFarm, pmgByKey, pmByKey),
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  economyOfScaleCap: 50,
});
assert.equal(subFarmMetrics.scaleBonus, 0, "subsistence farm at Lv.20 must have 0 scaleBonus");

assert.equal(calc.computeCountryCompanyThroughputPct({ prestigeRank: 120, activePrinciples: [] }).totalPct, 15.9, "rank 120 in 291 countries must still gain +5.9% rank bonus");

const stackedFullShare = calc.computeExtraThroughputForBuilding({
  building: buildingByKey.get("building_steel_mill"),
  buildingGroupByKey,
  throughputModifiers: {
    prestigeRank: 1,
    companyThroughputConfigs: [
      { companyKey: "company_krupp", useAutoBonus: false, bonusPct: 30, ownershipPct: 100, selectedExtensions: [] },
      { companyKey: "company_john_cockerill", useAutoBonus: false, bonusPct: 20, ownershipPct: 100, selectedExtensions: [] },
    ],
    companyByKey,
  },
});
assert.equal(stackedFullShare.companyOwnPct, 30, "when one 100%-owned company covers the building, max 30% applies");

const stackedSplitShare = calc.computeExtraThroughputForBuilding({
  building: buildingByKey.get("building_steel_mill"),
  buildingGroupByKey,
  throughputModifiers: {
    prestigeRank: 1,
    companyThroughputConfigs: [
      { companyKey: "company_krupp", useAutoBonus: false, bonusPct: 30, ownershipPct: 40, selectedExtensions: [] },
      { companyKey: "company_john_cockerill", useAutoBonus: false, bonusPct: 20, ownershipPct: 40, selectedExtensions: [] },
    ],
    companyByKey,
  },
});
assert.equal(stackedSplitShare.companyOwnPct, 20, "40% + 40% co-ownership must sum 30*0.4 + 20*0.4 = 20%");

const stackedOverCap = calc.computeExtraThroughputForBuilding({
  building: buildingByKey.get("building_steel_mill"),
  buildingGroupByKey,
  throughputModifiers: {
    prestigeRank: 1,
    companyThroughputConfigs: [
      { companyKey: "company_krupp", useAutoBonus: false, bonusPct: 30, ownershipPct: 70, selectedExtensions: [] },
      { companyKey: "company_john_cockerill", useAutoBonus: false, bonusPct: 20, ownershipPct: 50, selectedExtensions: [] },
    ],
    companyByKey,
  },
});
assert.equal(stackedOverCap.companyOwnPct, 27, "70% + 50% must cap total share at 100%: 30*0.7 + 20*0.3 = 27%");

const hydroState = [...stateRegionByKey.values()].find((sr) =>
  (sr.traits || []).some((tr) => (tr.modifiers || []).some((m) => m.key === "goods_output_electricity_mult" && Number(m.value) > 0)),
);
assert.ok(hydroState, "dataset must include a state with goods_output_electricity_mult trait");
const powerB = buildingByKey.get("building_power_plant");
const powerMethods = calc.defaultMethodsForBuilding(powerB, pmgByKey, pmByKey);
const powerNoHydro = calc.computeBuildingMetrics({
  building: powerB,
  level: 10,
  methodKeys: powerMethods,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  throughputModifiers: { selectedStateRegions: [hydroState], applyStateTraits: false },
});
const powerWithHydro = calc.computeBuildingMetrics({
  building: powerB,
  level: 10,
  methodKeys: powerMethods,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  throughputModifiers: { selectedStateRegions: [hydroState], applyStateTraits: true },
});
const expectedHydroRatio = calc.extractStateTraitGoodOutputModifiers([hydroState]).find((m) => m.goodKey === "electricity").valueRatio;
assert.ok(
  Math.abs((powerWithHydro.outputs.get("electricity") / powerNoHydro.outputs.get("electricity")) - (1 + expectedHydroRatio)) < 1e-6,
  "goods_output_electricity_mult must scale electricity output without inflating inputs",
);
for (const [inGood, inQty] of powerNoHydro.inputs.entries()) {
  assert.ok(Math.abs((powerWithHydro.inputs.get(inGood) || 0) - inQty) < 1e-6, "goods_output_mult must not increase input consumption");
}
const autoB = buildingByKey.get("building_automotive_industry");
const hydroSolve = calc.solveLeontiefUpstream({
  entries: [{ id: "hs1", buildingKey: "building_automotive_industry", level: 20, methodKeys: calc.defaultMethodsForBuilding(autoB, pmgByKey, pmByKey), localThroughput: 0, locked: true }],
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  technologyByKey,
  techEraMax: 4,
  producerOverrides: { electricity: "building_power_plant@default" },
  throughputModifiers: { selectedStateRegions: [hydroState], applyStateTraits: true },
});
assert.equal(hydroSolve.balanced, true, "solver with hydro state output multiplier must remain balanced");

// 22. State-aware multi-producer preference & free-arable-land auto subsistence calculation
const lowerSilesia = stateRegionByKey.get("STATE_LOWER_SILESIA");
const newYork = stateRegionByKey.get("STATE_NEW_YORK");
assert.ok(lowerSilesia && newYork, "STATE_LOWER_SILESIA and STATE_NEW_YORK must exist");

const silesiaCatalog = calc.buildGoodProducerCatalog({
  buildings: bdata.buildings,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  techEraMax: 5,
  technologyByKey,
  stateRegionsSelected: [lowerSilesia],
});
assert.equal((silesiaCatalog.get("grain") || [])[0]?.buildingKey, "building_rye_farm", "Lower Silesia must prefer rye_farm for grain");
assert.equal((silesiaCatalog.get("fabric") || [])[0]?.buildingKey, "building_livestock_ranch", "Lower Silesia has no cotton, must prefer livestock_ranch for fabric");
assert.equal((silesiaCatalog.get("dye") || [])[0]?.buildingKey, "building_synthetics_plant", "Lower Silesia has no dye plantation, must prefer synthetics_plant for dye");

const shanxiCatalog = calc.buildGoodProducerCatalog({
  buildings: bdata.buildings,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  techEraMax: 5,
  technologyByKey,
  stateRegionsSelected: [shanxi],
});
assert.equal((shanxiCatalog.get("grain") || [])[0]?.buildingKey, "building_wheat_farm", "Shanxi has wheat_farm (no rice_farm), must prefer wheat_farm for grain");
assert.equal((shanxiCatalog.get("oil") || [])[0]?.buildingKey, "building_oil_rig", "Shanxi has oil_rig, must prefer oil_rig for oil");

const nyCatalog = calc.buildGoodProducerCatalog({
  buildings: bdata.buildings,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  techEraMax: 5,
  technologyByKey,
  stateRegionsSelected: [newYork],
});
assert.equal((nyCatalog.get("grain") || [])[0]?.buildingKey, "building_wheat_farm", "New York must prefer wheat_farm for grain");
assert.equal((nyCatalog.get("oil") || [])[0]?.buildingKey, "building_whaling_station", "New York has whaling_station but no oil_rig, must prefer whaling_station for oil");

const foodB = buildingByKey.get("building_food_industry");
const silesiaGrainSolve = calc.solveLeontiefUpstream({
  entries: [{ id: "sg1", buildingKey: "building_food_industry", level: 10, methodKeys: calc.defaultMethodsForBuilding(foodB, pmgByKey, pmByKey), localThroughput: 0, locked: true }],
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  technologyByKey,
  stateRegionsSelected: [lowerSilesia],
});
assert.equal(silesiaGrainSolve.balanced, true, "food industry solve in Lower Silesia must balance");
assert.ok(silesiaGrainSolve.additions.some((a) => a.buildingKey === "building_rye_farm"), "Lower Silesia food industry upstream must select building_rye_farm for grain");
assert.equal(silesiaGrainSolve.additions.some((a) => a.buildingKey === "building_rice_farm"), false, "Lower Silesia food industry upstream must NOT select unavailable rice_farm");

// Free arable land subsistence calculation in Shanxi (375 arable_land, subsistence_rice_farm = 3 grain / level)
const subShanxiZero = calc.computeAutoSubsistenceSummary({
  entries: [],
  stateRegionsSelected: [shanxi],
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
});
assert.equal(subShanxiZero.arableLand, 375);
assert.equal(subShanxiZero.arableUsed, 0);
assert.equal(subShanxiZero.arableFree, 375);
assert.equal(subShanxiZero.entries[0]?.buildingKey, "building_subsistence_rice_farm");
assert.equal(subShanxiZero.entries[0]?.level, 375);
assert.equal(subShanxiZero.summary?.goodsBalance.find((g) => g.goodKey === "grain")?.output, 1125);

const subShanxiUsed = calc.computeAutoSubsistenceSummary({
  entries: [
    { id: "wf1", buildingKey: "building_wheat_farm", level: 25, methodKeys: calc.defaultMethodsForBuilding(buildingByKey.get("building_wheat_farm"), pmgByKey, pmByKey), localThroughput: 0, locked: false },
    { id: "ch1", buildingKey: "building_cossack_host", level: 10, methodKeys: [], localThroughput: 0, locked: false },
  ],
  stateRegionsSelected: [shanxi],
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
});
assert.equal(subShanxiUsed.arableUsed, 35, "wheat_farm 25 + cossack_host 10 = 35 arable land used");
assert.equal(subShanxiUsed.arableFree, 340);
assert.equal(subShanxiUsed.entries[0]?.level, 340);
assert.equal(subShanxiUsed.summary?.goodsBalance.find((g) => g.goodKey === "grain")?.output, 1020);

const subQuery = calc.encodePlannerStateToQuery({
  entries: [{ id: "sq1", buildingKey: "building_steel_mill", level: 5, methodKeys: steelDefaults, localThroughput: 0, locked: false }],
  selectedStateKeys: ["STATE_SHANXI"],
  includeAutoSubsistence: true,
}, { buildingByKey, productionMethodGroupByKey: pmgByKey, productionMethodByKey: pmByKey });
const subDecoded = calc.decodePlannerQuery(subQuery, {
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  stateRegionByKey,
  goodByKey,
});
assert.equal(subDecoded.includeAutoSubsistence, true, "URL parameter sub=1 must decode includeAutoSubsistence=true");

// 23. V1.9 bug-fix regressions (items 1-9)
// 23.1 Dynamic subsistence displacement during Leontief solve in Shanxi (30 locked textile mills)
const textile30Entries = [{
  id: "tx30",
  buildingKey: "building_textile_mill",
  level: 30,
  methodKeys: calc.defaultMethodsForBuilding(buildingByKey.get("building_textile_mill"), pmgByKey, pmByKey),
  localThroughput: 0,
  locked: true,
}];
const solveShanxiSub = calc.solveLeontiefUpstream({
  entries: textile30Entries,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  technologyByKey,
  stateRegionsSelected: [shanxi],
  includeAutoSubsistence: true,
});
assert.equal(solveShanxiSub.balanced, true, "Shanxi 30 textile mills with auto subsistence must balance in one pass");
const appliedShanxiRounded = calc.applyAdditionsToEntries(textile30Entries, solveShanxiSub.additions, true);
const subAfterRounded = calc.computeAutoSubsistenceSummary({
  entries: appliedShanxiRounded,
  stateRegionsSelected: [shanxi],
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
});
const sumShanxiRounded = calc.computePlanSummary({
  entries: [...appliedShanxiRounded, ...subAfterRounded.entries],
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
});
assert.ok(sumShanxiRounded.goodsBalance.every((g) => g.net >= -1e-4), `Shanxi auto-subsistence rounded apply must close all deficits: ${JSON.stringify(sumShanxiRounded.goodsBalance.filter((g) => g.net < -1e-4).map((g) => [g.goodKey, g.net]))}`);

// 23.2 VC company prosperity goods_output_*_mult extraction & application (56 companies)
const vcCompaniesData = loadChunk("site/vc/data-companies.js");
const vcCompanyByKey = new Map(vcCompaniesData.companies.map((c) => [c.key, c]));
const vcGoodOutCompanies = vcCompaniesData.companies.filter((c) =>
  calc.extractCompanyProsperityThroughputModifiers(c).some((m) => m.kind === "good_output"),
);
assert.ok(vcGoodOutCompanies.length >= 50, `VC must extract >=50 companies with goods_output_*_mult prosperity, got ${vcGoodOutCompanies.length}`);
const vcKrupp = vcCompanyByKey.get("company_krupp");
assert.ok(vcKrupp, "VC company_krupp must exist");
const vcKruppMods = calc.extractCompanyProsperityThroughputModifiers(vcKrupp);
assert.ok(vcKruppMods.some((m) => m.kind === "good_output" && m.goodKey === "small_arms"), "VC Krupp prosperity must include small_arms output mult");
assert.ok(vcKruppMods.some((m) => m.kind === "good_output" && m.goodKey === "artillery"), "VC Krupp prosperity must include artillery output mult");
const armsB = buildingByKey.get("building_arms_industry");
const armsBase = calc.computeBuildingMetrics({
  building: armsB,
  level: 10,
  methodKeys: calc.defaultMethodsForBuilding(armsB, pmgByKey, pmByKey),
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
});
const armsKrupp = calc.computeBuildingMetrics({
  building: armsB,
  level: 10,
  methodKeys: calc.defaultMethodsForBuilding(armsB, pmgByKey, pmByKey),
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  throughputModifiers: { companyProsperityKeys: ["company_krupp"], companyByKey: vcCompanyByKey },
});
const expectedArmsMult = 1 + vcKruppMods.find((m) => m.goodKey === "small_arms").valueRatio;
assert.ok(Math.abs((armsKrupp.outputs.get("small_arms") / armsBase.outputs.get("small_arms")) - expectedArmsMult) < 1e-6, "VC Krupp prosperity must boost small_arms output");
for (const [gk, qty] of armsBase.inputs.entries()) {
  assert.ok(Math.abs((armsKrupp.inputs.get(gk) || 0) - qty) < 1e-6, "VC prosperity goods_output_mult must not inflate input usage");
}
assert.ok((armsKrupp.goodOutputSources.small_arms || []).includes("prosperity"), "goodOutputSources must tag prosperity source");

// 23.3 Era 1 farming skips herring meal, Era 2 food canning picks meat cannery, tobacco defaults to default_labour_tobacco, VC united_fruit_banana blocked
const riceB = buildingByKey.get("building_rice_farm");
const riceEra1 = calc.applyTechEraPresetToEntry({
  building: riceB,
  currentMethodKeys: calc.defaultMethodsForBuilding(riceB, pmgByKey, pmByKey),
  techEraMax: 1,
  automationMode: "keep",
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  technologyByKey,
});
assert.equal(riceEra1[0], "pm_simple_farming_building_rice_farm", "Era 1 rice farm must NOT pick herring meal farming");
const foodEra2 = calc.applyTechEraPresetToEntry({
  building: foodB,
  currentMethodKeys: calc.defaultMethodsForBuilding(foodB, pmgByKey, pmByKey),
  techEraMax: 2,
  automationMode: "keep",
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  technologyByKey,
});
assert.equal(foodEra2[1], "pm_cannery", "Era 2 food industry must pick standard meat cannery instead of fish cannery");
const solveFoodEra1 = calc.solveLeontiefUpstream({
  entries: [{ id: "fe1", buildingKey: "building_food_industry", level: 10, methodKeys: calc.defaultMethodsForBuilding(foodB, pmgByKey, pmByKey), localThroughput: 0, locked: true }],
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  technologyByKey,
  techEraMax: 1,
});
assert.equal(solveFoodEra1.additions.some((a) => a.buildingKey === "building_fishing_wharf"), false, "Era 1 food industry upstream must not pull fishing wharf");
assert.equal(solveFoodEra1.additions.some((a) => a.buildingKey === "building_shipyard"), false, "Era 1 food industry upstream must not pull shipyard");
const tobaccoDefault = calc.defaultMethodsForBuilding(buildingByKey.get("building_tobacco_plantation"), pmgByKey, pmByKey);
assert.ok(tobaccoDefault.includes("default_labour_tobacco"), `tobacco plantation must default to default_labour_tobacco, got ${tobaccoDefault.join(",")}`);

const vcBuildingsData = loadChunk("site/vc/data-buildings.js");
const vcTechData = loadChunk("site/vc/data-technologies.js");
const vcPmgByKey = new Map(vcBuildingsData.productionMethodGroups.map((g) => [g.key, g]));
const vcPmByKey = new Map(vcBuildingsData.productionMethods.map((m) => [m.key, m]));
const vcTechByKey = new Map(vcTechData.technologies.map((t) => [t.key, t]));
assert.equal(calc.isEventLockedMethod(vcPmByKey.get("united_fruit_banana"), vcTechByKey), true, "united_fruit_banana must be event-locked");
const vcBananaCatalog = calc.buildGoodProducerCatalog({
  buildings: vcBuildingsData.buildings,
  productionMethodGroupByKey: vcPmgByKey,
  productionMethodByKey: vcPmByKey,
  goodByKey,
  techEraMax: 1,
  technologyByKey: vcTechByKey,
});
assert.equal((vcBananaCatalog.get("fruit") || []).some((c) => c.switchedMethodKey === "united_fruit_banana"), false, "catalog must skip event-locked united_fruit_banana");

// 23.4 Catalog checks building unlocking_technologies era & flags unavailableInStates on additions
const era1Catalog = calc.buildGoodProducerCatalog({
  buildings: bdata.buildings,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  techEraMax: 1,
  technologyByKey,
});
assert.equal((era1Catalog.get("oil") || [])[0]?.buildingKey, "building_whaling_station", "Era 1 oil producer must be whaling station, not Era 3 oil rig");
assert.equal((era1Catalog.get("oil") || []).some((c) => c.buildingKey === "building_oil_rig"), false, "Era 1 catalog must exclude building_oil_rig");
assert.equal((era1Catalog.get("electricity") || []).length, 0, "Era 1 catalog must exclude building_power_plant");
assert.equal((era1Catalog.get("rubber") || []).length, 0, "Era 1 catalog must exclude building_rubber_plantation");
const foodEra2Shanxi = calc.solveLeontiefUpstream({
  entries: [{
    id: "fe2s",
    buildingKey: "building_food_industry",
    level: 10,
    methodKeys: ["pm_bakery", "pm_cannery_fish", "pm_no_distillery", "pm_manual_dough_processing"],
    localThroughput: 0,
    locked: true,
  }],
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  technologyByKey,
  techEraMax: 2,
  stateRegionsSelected: [shanxi],
});
const fishAddInShanxi = foodEra2Shanxi.additions.find((a) => a.buildingKey === "building_fishing_wharf");
assert.ok(fishAddInShanxi && fishAddInShanxi.availableInStates === false, "fishing wharf added in inland Shanxi must be flagged availableInStates=false");

// 23.5 Single-good top-up EoS 50% exact level (20 iron construction + 20 iron mine -> 37, not 39) & railway existing-PM math
const ironTopUpEntries = [
  { id: "it1", buildingKey: "building_construction_sector", level: 20, methodKeys: ["pm_iron_frame_buildings"], localThroughput: 0, locked: true },
  { id: "it2", buildingKey: "building_iron_mine", level: 20, methodKeys: calc.defaultMethodsForBuilding(ironMineB, pmgByKey, pmByKey), localThroughput: 0, locked: false },
];
const ironTopUpSum = calc.computePlanSummary({
  entries: ironTopUpEntries,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  economyOfScaleCap: 50,
});
const ironDef = -ironTopUpSum.goodsBalance.find((g) => g.goodKey === "iron").net;
const ironTopUpRes = calc.computeSingleGoodTopUp({
  goodKey: "iron",
  deficitAmount: ironDef,
  entries: ironTopUpEntries,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  technologyByKey,
  economyOfScaleCap: 50,
});
assert.equal(ironTopUpRes.roundedDelta, 17, `20 iron mines at EoS=50% should only need +17 (to 37), got +${ironTopUpRes.roundedDelta}`);

const railEarlyPlan = calc.computeRailwayLevelsForInfraDeficit({
  deficitInfra: 98,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  buildingGroupByKey,
  technologyByKey,
  techEraMax: 5,
  entries: [{ id: "rl1", buildingKey: "building_railway", level: 1, methodKeys: ["pm_early_trains"], localThroughput: 0, locked: false }],
});
assert.equal(railEarlyPlan.targetEntryId, "rl1", "railway top-up must target existing unlocked railway row");
assert.equal(railEarlyPlan.perLevelInfra, 20, "existing early trains railway must use +20 infra/level instead of Era 5 diesel +40");
assert.equal(railEarlyPlan.levelsNeeded, 5, "98 infra deficit on early trains (+20/lvl) must request +5 levels");

// 23.6 Productive vs government expense split (20 iron construction sector + wage=0.08)
const sumIronWage = calc.computePlanSummary({
  entries: appliedA,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  avgWeeklyWage: 0.08,
});
assert.ok(sumIronWage.totals.pureConsumptionWeeklyExpense > 0, "construction sector expense must be tracked");
assert.ok(
  Math.abs((sumIronWage.totals.weeklyOutputValue - sumIronWage.totals.productiveWeeklyInputValue) * 52 - sumIronWage.totals.annualGdp) < 1e-2,
  "productive (output - input) * 52 must match annualGdp",
);
assert.ok(sumIronWage.totals.estimatedWeeklyProfit > 0, `industrial weekly profit with wage=0.08 must be positive, got ${sumIronWage.totals.estimatedWeeklyProfit}`);
assert.ok(sumIronWage.totals.governmentWeeklyTotalExpense > sumIronWage.totals.pureConsumptionWeeklyExpense, "gov total expense must include gov wages");

// 23.7 Deep chain exact decimal 4-digit precision eliminates rounding deficit
const era5Chain = ["building_arms_industry", "building_artillery_foundry", "building_munition_plant", "building_automotive_industry"].map((bk, idx) => {
  const b = buildingByKey.get(bk);
  return {
    id: `d5_${idx}`,
    buildingKey: bk,
    level: 5,
    methodKeys: calc.applyTechEraPresetToEntry({
      building: b,
      currentMethodKeys: calc.defaultMethodsForBuilding(b, pmgByKey, pmByKey),
      techEraMax: 5,
      automationMode: "era",
      productionMethodGroupByKey: pmgByKey,
      productionMethodByKey: pmByKey,
      technologyByKey,
    }),
    localThroughput: 0,
    locked: true,
  };
});
const solveEra5Exact = calc.solveLeontiefUpstream({
  entries: era5Chain,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  technologyByKey,
  techEraMax: 5,
  automationMode: "era",
});
const appliedEra5Exact = calc.applyAdditionsToEntries(era5Chain, solveEra5Exact.additions, false);
const sumEra5Exact = calc.computePlanSummary({
  entries: appliedEra5Exact,
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
});
assert.ok(
  sumEra5Exact.goodsBalance.every((g) => g.net >= -0.02),
  `Era 5 exact decimal apply must keep residual deficits negligible: ${JSON.stringify(sumEra5Exact.goodsBalance.filter((g) => g.net < -0.02).map((g) => [g.goodKey, g.net]))}`,
);

// 23.8 Sugar refinement & tobacco manufacture classified as base, not automation + mountain trait infra/construction mult
assert.equal(calc.classifyProductionMethodGroup("pmg_refinement_building_sugar_plantation", 1, pmgByKey, pmByKey), "base");
assert.equal(calc.classifyProductionMethodGroup("pmg_manufacture_tobacco", 1, pmgByKey, pmByKey), "base");
const mountainState = [...stateRegionByKey.values()].find((sr) =>
  (sr.traits || []).some((tr) => (tr.modifiers || []).some((m) => m.key === "state_infrastructure_mult" && Number(m.value) !== 0))
  && (sr.traits || []).some((tr) => (tr.modifiers || []).some((m) => m.key === "state_construction_mult" && Number(m.value) !== 0)),
);
assert.ok(mountainState, "dataset must include a state with both state_infrastructure_mult and state_construction_mult traits");
assert.notEqual(calc.extractStateTraitInfrastructureMult([mountainState]), 0);
assert.notEqual(calc.extractStateTraitConstructionMult([mountainState]), 0);
const mtnSummary = calc.computePlanSummary({
  entries: [{ id: "m1", buildingKey: "building_steel_mill", level: 2, methodKeys: steelDefaults, localThroughput: 0, locked: false }],
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  throughputModifiers: { selectedStateRegions: [mountainState], applyStateTraits: true },
});
assert.equal(mtnSummary.totals.stateInfrastructureMult, calc.extractStateTraitInfrastructureMult([mountainState]));
assert.equal(mtnSummary.totals.totalStateConstructionMult, calc.extractStateTraitConstructionMult([mountainState]));

// 23.9 Prestige rank > 150 URL roundtrip (200 stays 200)
const prk200Query = calc.encodePlannerStateToQuery({
  entries: [{ id: "pk1", buildingKey: "building_steel_mill", level: 5, methodKeys: steelDefaults, localThroughput: 0, locked: false }],
  prestigeRank: 200,
}, { buildingByKey, productionMethodGroupByKey: pmgByKey, productionMethodByKey: pmByKey });
assert.equal(prk200Query.get("prk"), "200", "prestigeRank 200 must not be truncated to 150");
const prk200Decoded = calc.decodePlannerQuery(prk200Query, {
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  stateRegionByKey,
  goodByKey,
});
assert.equal(prk200Decoded.prestigeRank, 200, "prestigeRank 200 must survive URL roundtrip");

// 24. Global output bonus (outputs only, URL go=, solver), custom EoS cap, and 2D dual-good price sensitivity matrix
const steelB = buildingByKey.get("building_steel_mill");
const steelBaseMetrics = calc.computeBuildingMetrics({
  building: steelB,
  level: 10,
  methodKeys: steelDefaults,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  economyOfScaleCap: 0,
});
const steelGlobalOutMetrics = calc.computeBuildingMetrics({
  building: steelB,
  level: 10,
  methodKeys: steelDefaults,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  globalOutputBonus: 20,
  localOutputBonus: 10,
  economyOfScaleCap: 0,
});
assert.ok(
  Math.abs((steelGlobalOutMetrics.outputs.get("steel") / steelBaseMetrics.outputs.get("steel")) - 1.3) < 1e-6,
  "globalOutputBonus +20% + localOutputBonus +10% must yield 1.30x steel output",
);
for (const [gk, qty] of steelBaseMetrics.inputs.entries()) {
  assert.ok(Math.abs((steelGlobalOutMetrics.inputs.get(gk) || 0) - qty) < 1e-6, "globalOutputBonus must not alter inputs");
}
const customEos75Metrics = calc.computeBuildingMetrics({
  building: steelB,
  level: 75,
  methodKeys: steelDefaults,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  goodByKey,
  buildingGroupByKey,
  economyOfScaleCap: 75,
});
assert.ok(Math.abs(customEos75Metrics.scaleBonus - 0.75) < 1e-6, "custom EoS cap 75% at Lv.75 must yield +75% scaleBonus");

const goEosQuery = calc.encodePlannerStateToQuery({
  entries: [{ id: "go1", buildingKey: "building_steel_mill", level: 10, methodKeys: steelDefaults, localThroughput: 0, localOutputBonus: 10, locked: false }],
  globalOutputBonus: 25,
  economyOfScaleCap: 75,
}, { buildingByKey, productionMethodGroupByKey: pmgByKey, productionMethodByKey: pmByKey });
assert.equal(goEosQuery.get("go"), "25");
assert.equal(goEosQuery.get("eos"), "75");
const goEosDecoded = calc.decodePlannerQuery(goEosQuery, {
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  stateRegionByKey,
  goodByKey,
});
assert.equal(goEosDecoded.globalOutputBonus, 25, "planner URL go=25 must roundtrip");
assert.equal(goEosDecoded.economyOfScaleCap, 75, "planner URL eos=75 must roundtrip");

const ocGoQuery = calc.encodeOutputCalcStateToQuery({
  scenarios: [{ id: "out_1", buildingKey: "building_steel_mill", level: 75, methodKeys: steelDefaults, localThroughput: 0, localOutputBonus: 5, economyOfScaleCap: 75 }],
  globalOutputBonus: 15,
}, { buildingByKey, productionMethodGroupByKey: pmgByKey, productionMethodByKey: pmByKey });
assert.equal(ocGoQuery.get("go"), "15");
const ocGoDecoded = calc.decodeOutputCalcQuery(ocGoQuery, {
  buildingByKey,
  productionMethodGroupByKey: pmgByKey,
  productionMethodByKey: pmByKey,
  stateRegionByKey,
  goodByKey,
});
assert.equal(ocGoDecoded.globalOutputBonus, 15, "output calc URL go=15 must roundtrip");
assert.equal(ocGoDecoded.scenarios[0]?.economyOfScaleCap, 75, "output calc custom EoS cap 75 must roundtrip");

const dualGrid = calc.computeDualGoodPriceGrid({
  baseArgs: {
    building: steelB,
    level: 10,
    methodKeys: steelDefaults,
    productionMethodGroupByKey: pmgByKey,
    productionMethodByKey: pmByKey,
    goodByKey,
    buildingGroupByKey,
  },
  targetArgs: {
    building: steelB,
    level: 10,
    methodKeys: ["pm_bessemer_process", ...steelDefaults.slice(1)],
    productionMethodGroupByKey: pmgByKey,
    productionMethodByKey: pmByKey,
    goodByKey,
    buildingGroupByKey,
  },
  rowGoodKey: "steel",
  colGoodKey: "iron",
});
assert.ok(dualGrid && dualGrid.rows.length === 5 && dualGrid.rows[0].cells.length === 5, "dual-good price grid must be 5x5");
assert.ok(
  dualGrid.rows[4].cells[0].delta > dualGrid.rows[0].cells[4].delta,
  "higher steel price & lower iron price must improve Bessemer vs default steel mill delta",
);

// 25. Planner employee_mult (local/global/VC tech/multi-source), boundaries, URL roundtrip & legacy compatibility, Leontief preview linkage
{
  // 25a. Single & global employee_mult + NaN/Infinity/-95% floor clamp on vanilla dataset
  const basePlan = calc.computePlanSummary({
    entries: [{ id: "emp_s1", buildingKey: "building_steel_mill", level: 10, methodKeys: steelDefaults, localThroughput: 0, localOutputBonus: 0, localEmployeeBonus: 0, locked: false }],
    buildingByKey,
    productionMethodGroupByKey: pmgByKey,
    productionMethodByKey: pmByKey,
    goodByKey,
    buildingGroupByKey,
    avgWeeklyWage: 1,
  });
  const empPlan = calc.computePlanSummary({
    entries: [{ id: "emp_s1", buildingKey: "building_steel_mill", level: 10, methodKeys: steelDefaults, localThroughput: 0, localOutputBonus: 0, localEmployeeBonus: -15, locked: false }],
    buildingByKey,
    productionMethodGroupByKey: pmgByKey,
    productionMethodByKey: pmByKey,
    goodByKey,
    buildingGroupByKey,
    globalEmployeeBonus: -10,
    avgWeeklyWage: 1,
  });
  assert.equal(empPlan.rows[0].metrics.localEmployeeBonus, -0.15);
  assert.equal(empPlan.rows[0].metrics.globalEmployeeBonus, -0.1);
  assert.equal(empPlan.rows[0].metrics.employmentMultiplier, 0.75);
  assert.ok(Math.abs(empPlan.totals.totalEmployment - basePlan.totals.totalEmployment * 0.75) < 1e-6);
  assert.ok(
    Math.abs(empPlan.totals.estimatedWeeklyProfit - (basePlan.totals.estimatedWeeklyProfit + basePlan.totals.totalEmployment * 0.25)) < 1e-6,
    "reduced workforce must increase estimatedWeeklyProfit by saved wages",
  );

  // Exact -95% & extreme negative floor at 0.05; NaN/Infinity normalize to 0
  const floorPlan = calc.computePlanSummary({
    entries: [{ id: "emp_f1", buildingKey: "building_steel_mill", level: 1, methodKeys: steelDefaults, localThroughput: 0, localOutputBonus: 0, localEmployeeBonus: -95, locked: false }],
    buildingByKey,
    productionMethodGroupByKey: pmgByKey,
    productionMethodByKey: pmByKey,
    goodByKey,
    buildingGroupByKey,
    globalEmployeeBonus: -40,
  });
  assert.equal(floorPlan.rows[0].metrics.employmentMultiplier, 0.05);
  const dirtyPlan = calc.computePlanSummary({
    entries: [{ id: "emp_d1", buildingKey: "building_steel_mill", level: 1, methodKeys: steelDefaults, localThroughput: 0, localOutputBonus: 0, localEmployeeBonus: Number.POSITIVE_INFINITY, locked: false }],
    buildingByKey,
    productionMethodGroupByKey: pmgByKey,
    productionMethodByKey: pmByKey,
    goodByKey,
    buildingGroupByKey,
    globalEmployeeBonus: Number.NaN,
  });
  assert.equal(dirtyPlan.rows[0].metrics.employmentMultiplier, 1);

  // 25b. Leontief preview totals must reflect globalEmployeeBonus & localEmployeeBonus
  const solveNoEmp = calc.solveLeontiefUpstream({
    entries: [{ id: "lv_1", buildingKey: "building_steel_mill", level: 10, methodKeys: steelDefaults, localThroughput: 0, localOutputBonus: 0, localEmployeeBonus: 0, locked: true }],
    buildingByKey,
    productionMethodGroupByKey: pmgByKey,
    productionMethodByKey: pmByKey,
    goodByKey,
    buildingGroupByKey,
    globalEmployeeBonus: 0,
  });
  const solveWithEmp = calc.solveLeontiefUpstream({
    entries: [{ id: "lv_1", buildingKey: "building_steel_mill", level: 10, methodKeys: steelDefaults, localThroughput: 0, localOutputBonus: 0, localEmployeeBonus: 0, locked: true }],
    buildingByKey,
    productionMethodGroupByKey: pmgByKey,
    productionMethodByKey: pmByKey,
    goodByKey,
    buildingGroupByKey,
    globalEmployeeBonus: -20,
  });
  assert.ok(
    Math.abs(solveWithEmp.previewRoundedTotals.totalEmployment - solveNoEmp.previewRoundedTotals.totalEmployment * 0.8) < 1e-4,
    "solveLeontiefUpstream previewRoundedTotals.totalEmployment must scale with globalEmployeeBonus",
  );

  // 25c. URL round-trip (ge, tech, b localEmployeeBonus) + clean defaults + legacy backward compatibility
  const cleanQuery = calc.encodePlannerStateToQuery({
    entries: [{ id: "c1", buildingKey: "building_steel_mill", level: 10, methodKeys: steelDefaults, localThroughput: 0, localOutputBonus: 0, localEmployeeBonus: 0, locked: false }],
    globalEmployeeBonus: 0,
    activeTechnologyKeys: [],
  }, { buildingByKey, productionMethodGroupByKey: pmgByKey, productionMethodByKey: pmByKey });
  assert.equal(cleanQuery.get("ge"), null, "default globalEmployeeBonus=0 must not pollute URL");
  assert.equal(cleanQuery.get("tech"), null, "empty activeTechnologyKeys must not pollute URL");
  assert.equal(cleanQuery.get("b"), "building_steel_mill:10", "default localEmployeeBonus=0 must preserve compact token");

  const legacyDecoded = calc.decodePlannerQuery("b=building_steel_mill:10::5:1|building_iron_mine:6::0:0:10&gt=10", {
    buildingByKey,
    productionMethodGroupByKey: pmgByKey,
    productionMethodByKey: pmByKey,
    stateRegionByKey,
    goodByKey,
    technologyByKey,
  });
  assert.equal(legacyDecoded.globalEmployeeBonus, 0);
  assert.deepEqual(legacyDecoded.activeTechnologyKeys, []);
  assert.equal(legacyDecoded.entries[0].localEmployeeBonus, 0);
  assert.equal(legacyDecoded.entries[1].localEmployeeBonus, 0);

  // 25d. VC dataset real technology employee_mult + multi-source stacking + OutputCalc handoff round-trip
  const vcTechPath = path.join(root, "site/vc/data-technologies.js");
  if (fs.existsSync(vcTechPath)) {
    const vcBdata = loadChunk("site/vc/data-buildings.js");
    const vcGdata = loadChunk("site/vc/data-goods.js");
    const vcRdata = loadChunk("site/vc/data-regions.js");
    const vcTdata = loadChunk("site/vc/data-technologies.js");
    const vcCdata = loadChunk("site/vc/data-companies.js");
    const vcBuildingByKey = new Map(vcBdata.buildings.map((b) => [b.key, b]));
    const vcBuildingGroupByKey = new Map(vcBdata.buildingGroups.map((g) => [g.key, g]));
    const vcPmgByKey = new Map(vcBdata.productionMethodGroups.map((g) => [g.key, g]));
    const vcPmByKey = new Map(vcBdata.productionMethods.map((m) => [m.key, m]));
    const vcGoodByKey = new Map(vcGdata.goods.map((g) => [g.key, g]));
    const vcStateByKey = new Map(vcRdata.stateRegions.map((r) => [r.key, r]));
    const vcTechByKey = new Map(vcTdata.technologies.map((t) => [t.key, t]));
    const vcCompanyByKey = new Map(vcCdata.companies.map((c) => [c.key, c]));

    const urban = vcBuildingByKey.get("building_urban_center");
    assert.ok(urban, "VC dataset must include building_urban_center");
    const urbanDefaults = calc.defaultMethodsForBuilding(urban, vcPmgByKey, vcPmByKey);
    const serviceTechs = ["organized_sports", "elevator", "paved_roads"];

    const vcBase = calc.computePlanSummary({
      entries: [{ id: "uc_1", buildingKey: "building_urban_center", level: 2, methodKeys: urbanDefaults, localThroughput: 0, localOutputBonus: 0, localEmployeeBonus: 0, locked: false }],
      buildingByKey: vcBuildingByKey,
      productionMethodGroupByKey: vcPmgByKey,
      productionMethodByKey: vcPmByKey,
      goodByKey: vcGoodByKey,
      buildingGroupByKey: vcBuildingGroupByKey,
    });
    const vcStacked = calc.computePlanSummary({
      entries: [{ id: "uc_1", buildingKey: "building_urban_center", level: 2, methodKeys: urbanDefaults, localThroughput: 0, localOutputBonus: 0, localEmployeeBonus: -15, locked: false }],
      buildingByKey: vcBuildingByKey,
      productionMethodGroupByKey: vcPmgByKey,
      productionMethodByKey: vcPmByKey,
      goodByKey: vcGoodByKey,
      buildingGroupByKey: vcBuildingGroupByKey,
      globalEmployeeBonus: -10,
      throughputModifiers: {
        activeTechnologyKeys: serviceTechs,
        technologyByKey: vcTechByKey,
        companyByKey: vcCompanyByKey,
      },
    });
    assert.equal(vcStacked.rows[0].metrics.technologyEmployeeBonus, -0.25, "VC 3 urban techs must total -25%");
    assert.equal(vcStacked.rows[0].metrics.totalEmployeeBonus, -0.5, "VC techs -25% + global -10% + local -15% must total -50%");
    assert.ok(Math.abs(vcStacked.totals.totalEmployment - vcBase.totals.totalEmployment * 0.5) < 1e-6);

    const vcEncoded = calc.encodePlannerStateToQuery({
      entries: [{ id: "uc_1", buildingKey: "building_urban_center", level: 2, methodKeys: urbanDefaults, localThroughput: 0, localOutputBonus: 0, localEmployeeBonus: -15, locked: false }],
      globalEmployeeBonus: -10,
      activeTechnologyKeys: serviceTechs,
    }, { buildingByKey: vcBuildingByKey, productionMethodGroupByKey: vcPmgByKey, productionMethodByKey: vcPmByKey });
    assert.equal(vcEncoded.get("ge"), "-10");
    assert.equal(vcEncoded.get("tech"), serviceTechs.join(","));
    const vcDecoded = calc.decodePlannerQuery(vcEncoded, {
      buildingByKey: vcBuildingByKey,
      productionMethodGroupByKey: vcPmgByKey,
      productionMethodByKey: vcPmByKey,
      stateRegionByKey: vcStateByKey,
      goodByKey: vcGoodByKey,
      technologyByKey: vcTechByKey,
    });
    assert.equal(vcDecoded.globalEmployeeBonus, -10);
    assert.equal(vcDecoded.entries[0].localEmployeeBonus, -15);
    assert.deepEqual(vcDecoded.activeTechnologyKeys, serviceTechs);

    // 25e. 1.x industry-planner.js end-to-end VM check: applyIndustryPlannerQuery -> plannerComputeAll -> industryPlannerRoutePath
    const ecoSrc = fs.readFileSync(path.join(root, "site/app/economy-calc.js"), "utf8");
    const plannerSrc = fs.readFileSync(path.join(root, "site/app/industry-planner.js"), "utf8");
    const sb = {
      console, Intl, Math, Number, String, Array, Object, Set, Map, URLSearchParams,
      addEventListener: () => {},
      document: { addEventListener: () => {}, querySelector: () => null, querySelectorAll: () => [] },
      escapeHtml: (s) => String(s ?? ""),
      translateMessage: (_k, fb = "") => fb,
      t: (_k, fb = "") => fb,
      localeRuntime: { current: "zh-Hans" },
      state: {
        view: "building",
        detailKind: "industryPlanner",
        industryPlanner: {
          initialized: false,
          entries: [],
          nextEntrySeq: 1,
          globalThroughput: 0,
          globalOutputBonus: 0,
          globalEmployeeBonus: 0,
          economyOfScaleCap: 20,
          selectedStateKeys: [],
          priceOffsets: {},
          avgWeeklyWage: 0,
          producerOverrides: {},
          activeDecrees: [],
          decreeTier: 20,
          countryRank: "great_power",
          prestigeRank: 1,
          activePrinciples: [],
          companyThroughputConfigs: [],
          companyProsperityKeys: [],
          activeTechnologyKeys: [],
          importedCompanyKeys: [],
          importedCompanyExtensions: {},
          importedCountryTag: "",
          applyStateTraitsMode: "auto",
          includeAutoSubsistence: false,
        },
      },
      buildings: vcBdata.buildings,
      buildingRecordByKey: vcBuildingByKey,
      buildingGroupByKey: vcBuildingGroupByKey,
      productionMethodGroupByKey: vcPmgByKey,
      productionMethodByKey: vcPmByKey,
      goodByKey: vcGoodByKey,
      byStateRegion: vcStateByKey,
      byCompany: vcCompanyByKey,
      technologyByKey: vcTechByKey,
      countries: [],
      entityText: (o, _f, fb = "") => o?.display_name || o?.key || fb,
      economyDisplayName: (o) => o?.display_name || o?.key || "",
      economyAsset: () => "",
      localizedCompare: (a, b) => String(a).localeCompare(String(b)),
    };
    sb.window = sb;
    sb.globalThis = sb;
    vm.createContext(sb);
    vm.runInContext(ecoSrc, sb);
    vm.runInContext(plannerSrc, sb);

    assert.equal(sb.applyIndustryPlannerQuery(vcEncoded), true, "1.x applyIndustryPlannerQuery must decode handoff query");
    assert.equal(sb.state.industryPlanner.globalEmployeeBonus, -10, "1.x planner must retain globalEmployeeBonus");
    assert.deepEqual([...sb.state.industryPlanner.activeTechnologyKeys], serviceTechs, "1.x planner must retain activeTechnologyKeys");
    assert.equal(sb.state.industryPlanner.entries[0].localEmployeeBonus, -15, "1.x planner must retain entry localEmployeeBonus");
    const legacyComputed = sb.plannerComputeAll();
    assert.ok(
      Math.abs(legacyComputed.summary.totals.totalEmployment - vcBase.totals.totalEmployment * 0.5) < 1e-6,
      "1.x plannerComputeAll must apply local + global + VC tech employee_mult",
    );
    const roundTripPath = sb.industryPlannerRoutePath();
    assert.ok(roundTripPath.includes("ge=-10"), "1.x industryPlannerRoutePath must preserve ge=-10");
    assert.ok(roundTripPath.includes("tech=organized_sports"), "1.x industryPlannerRoutePath must preserve tech=");
    assert.ok(roundTripPath.includes("-15"), "1.x industryPlannerRoutePath must preserve localEmployeeBonus=-15");
  }
}

console.log(JSON.stringify({
  industry_planner_core: "ok",
  iron_additions: solveA.additions.length,
  heavy_additions: solveB.additions.length,
  eos50_iron_delta: ironMineEos50.roundedDelta,
  era4_eos50_additions: solveEra4Eos50.additions.map((a) => `${a.buildingKey}:${a.roundedDelta}(exact:${a.exactDelta})`),
}, null, 2));
