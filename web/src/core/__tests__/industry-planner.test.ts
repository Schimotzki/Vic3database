import { describe, expect, it } from "vitest";
import {
  buildPlannerMarkdownSummary,
  buildPlannerXlsxSheets,
  buildPresetEntries,
  computePlannerBundle,
  createEmptyPlannerState,
  loadIndustryPlannerEngine,
  OFFICIAL_COUNTRY_RANK_LABELS,
  type PlannerState,
} from "../domain/industry-planner-engine";
import { buildMultiSheetXlsxBytes } from "../export/xlsx-exporter";
import type {
  BuildingGroupRecord,
  BuildingRecord,
  GoodRecord,
  ProductionMethodGroupRecord,
  ProductionMethodRecord,
  StateRegionRecord,
} from "../types";

const GOODS: GoodRecord[] = [
  { key: "iron", price: 40, category: "industrial" },
  { key: "coal", price: 30, category: "industrial" },
  { key: "wood", price: 20, category: "staple" },
  { key: "tools", price: 40, category: "industrial" },
  { key: "steel", price: 50, category: "industrial" },
  { key: "fabric", price: 20, category: "staple" },
  { key: "grain", price: 20, category: "staple" },
];

const PMS: ProductionMethodRecord[] = [
  {
    key: "pm_iron_frame_buildings",
    effects: [
      { key: "goods_input_iron_add", value: 50, scaling: "workforce_scaled" },
      { key: "goods_input_wood_add", value: 40, scaling: "workforce_scaled" },
      { key: "goods_input_tools_add", value: 10, scaling: "workforce_scaled" },
      { key: "goods_input_fabric_add", value: 20, scaling: "workforce_scaled" },
      { key: "country_construction_add", value: 5, scaling: "workforce_scaled" },
      { key: "building_employment_laborers_add", value: 4000, scaling: "level_scaled" },
      { key: "building_employment_machinists_add", value: 1000, scaling: "level_scaled" },
    ],
  },
  {
    key: "pm_pick_and_shovel_iron",
    effects: [
      { key: "goods_output_iron_add", value: 20, scaling: "workforce_scaled" },
      { key: "building_employment_laborers_add", value: 4500, scaling: "level_scaled" },
      { key: "building_employment_engineers_add", value: 500, scaling: "level_scaled" },
    ],
  },
  {
    key: "pm_saw_mills",
    effects: [
      { key: "goods_output_wood_add", value: 30, scaling: "workforce_scaled" },
      { key: "building_employment_laborers_add", value: 4500, scaling: "level_scaled" },
    ],
  },
  {
    key: "pm_wrought_iron_tools",
    effects: [
      { key: "goods_input_wood_add", value: 30, scaling: "workforce_scaled" },
      { key: "goods_input_iron_add", value: 20, scaling: "workforce_scaled" },
      { key: "goods_output_tools_add", value: 60, scaling: "workforce_scaled" },
      { key: "building_employment_laborers_add", value: 3500, scaling: "level_scaled" },
      { key: "building_employment_machinists_add", value: 1500, scaling: "level_scaled" },
    ],
  },
  {
    key: "pm_cotton_default",
    effects: [
      { key: "goods_output_fabric_add", value: 40, scaling: "workforce_scaled" },
      { key: "building_employment_laborers_add", value: 4500, scaling: "level_scaled" },
    ],
  },
  {
    key: "pm_bessemer_process",
    effects: [
      { key: "goods_input_iron_add", value: 60, scaling: "workforce_scaled" },
      { key: "goods_input_coal_add", value: 30, scaling: "workforce_scaled" },
      { key: "goods_output_steel_add", value: 90, scaling: "workforce_scaled" },
      { key: "building_employment_laborers_add", value: 3000, scaling: "level_scaled" },
      { key: "building_employment_machinists_add", value: 2000, scaling: "level_scaled" },
    ],
  },
  {
    key: "pm_coal_default",
    effects: [
      { key: "goods_output_coal_add", value: 25, scaling: "workforce_scaled" },
      { key: "building_employment_laborers_add", value: 4500, scaling: "level_scaled" },
    ],
  },
];

const PM_GROUPS: ProductionMethodGroupRecord[] = [
  { key: "pmg_base_building_construction_sector", production_method_keys: ["pm_iron_frame_buildings"] },
  { key: "pmg_mining_equipment_iron", production_method_keys: ["pm_pick_and_shovel_iron"] },
  { key: "pmg_base_building_logging_camp", production_method_keys: ["pm_saw_mills"] },
  { key: "pmg_base_building_tooling_workshop", production_method_keys: ["pm_wrought_iron_tools"] },
  { key: "pmg_base_building_cotton_plantation", production_method_keys: ["pm_cotton_default"] },
  { key: "pmg_steelmaking_process", production_method_keys: ["pm_bessemer_process"] },
  { key: "pmg_mining_equipment_coal", production_method_keys: ["pm_coal_default"] },
];

const BUILDING_GROUPS: BuildingGroupRecord[] = [
  { key: "bg_construction" },
  { key: "bg_iron_mining" },
  { key: "bg_coal_mining" },
  { key: "bg_logging" },
  { key: "bg_heavy_industry" },
  { key: "bg_light_industry" },
  { key: "bg_plantations" },
];

const BUILDINGS: BuildingRecord[] = [
  {
    key: "building_construction_sector",
    required_construction_value: 100,
    building_group: { key: "bg_construction" },
    board_group: { key: "infrastructure", order: 2 },
    production_method_group_keys: ["pmg_base_building_construction_sector"],
  },
  {
    key: "building_iron_mine",
    required_construction_value: 400,
    resource_map_kind: "resource",
    building_group: { key: "bg_iron_mining" },
    board_group: { key: "resources", order: 3 },
    production_method_group_keys: ["pmg_mining_equipment_iron"],
  },
  {
    key: "building_coal_mine",
    required_construction_value: 400,
    resource_map_kind: "resource",
    building_group: { key: "bg_coal_mining" },
    board_group: { key: "resources", order: 3 },
    production_method_group_keys: ["pmg_mining_equipment_coal"],
  },
  {
    key: "building_logging_camp",
    required_construction_value: 200,
    resource_map_kind: "resource",
    building_group: { key: "bg_logging" },
    board_group: { key: "resources", order: 3 },
    production_method_group_keys: ["pmg_base_building_logging_camp"],
  },
  {
    key: "building_tooling_workshop",
    required_construction_value: 600,
    building_group: { key: "bg_light_industry" },
    board_group: { key: "industry", order: 1 },
    production_method_group_keys: ["pmg_base_building_tooling_workshop"],
  },
  {
    key: "building_cotton_plantation",
    required_construction_value: 200,
    resource_map_kind: "arable",
    building_group: { key: "bg_plantations" },
    board_group: { key: "agriculture", order: 4 },
    production_method_group_keys: ["pmg_base_building_cotton_plantation"],
  },
  {
    key: "building_steel_mill",
    required_construction_value: 800,
    building_group: { key: "bg_heavy_industry" },
    board_group: { key: "industry", order: 1 },
    production_method_group_keys: ["pmg_steelmaking_process"],
  },
];

const STATE_SILESIA: StateRegionRecord = {
  key: "STATE_SILESIA",
  starting_population: 2500000,
  arable_land: 120,
  capped_resources: [
    { key: "building_iron_mine", amount: 36 },
    { key: "building_coal_mine", amount: 80 },
    { key: "building_logging_camp", amount: 18 },
  ],
  arable_resources: [{ key: "building_wheat_farm" }],
  traits: [],
};

function makeMaps() {
  return {
    buildingByKey: new Map(BUILDINGS.map((b) => [b.key, b])),
    buildingGroupByKey: new Map(BUILDING_GROUPS.map((g) => [g.key, g])),
    pmGroupByKey: new Map(PM_GROUPS.map((g) => [g.key, g])),
    pmByKey: new Map(PMS.map((m) => [m.key, m])),
    goodByKey: new Map(GOODS.map((g) => [g.key, g])),
    stateByKey: new Map([[STATE_SILESIA.key, STATE_SILESIA]]),
    companyByKey: new Map(),
    technologyByKey: new Map(),
  };
}

describe("Industry Planner Engine (1.x economy-calc.js parity)", () => {
  it("matches 1.x Leontief upstream balancing for locked iron-frame construction sector", async () => {
    const calc = await loadIndustryPlannerEngine();
    const maps = makeMaps();
    const { entries } = buildPresetEntries({
      calc,
      presetId: "ironConstruction",
      buildings: BUILDINGS,
      buildingByKey: maps.buildingByKey,
      pmGroupByKey: maps.pmGroupByKey,
      pmByKey: maps.pmByKey,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0].buildingKey).toBe("building_construction_sector");
    expect(entries[0].level).toBe(20);
    expect(entries[0].locked).toBe(true);

    const solved = calc.solveLeontiefUpstream({
      entries,
      buildingByKey: maps.buildingByKey,
      productionMethodGroupByKey: maps.pmGroupByKey,
      productionMethodByKey: maps.pmByKey,
      goodByKey: maps.goodByKey,
      buildingGroupByKey: maps.buildingGroupByKey,
      economyOfScaleCap: 20,
    });

    expect(solved.alreadyBalanced).toBe(false);
    expect(solved.balanced).toBe(true);
    expect(solved.additions.length).toBeGreaterThanOrEqual(4);

    // Apply rounded additions and verify zero deficits remain
    const balancedEntries = calc.applyAdditionsToEntries(entries, solved.additions, true);
    const summary = calc.computePlanSummary({
      entries: balancedEntries,
      buildingByKey: maps.buildingByKey,
      productionMethodGroupByKey: maps.pmGroupByKey,
      productionMethodByKey: maps.pmByKey,
      goodByKey: maps.goodByKey,
      buildingGroupByKey: maps.buildingGroupByKey,
      economyOfScaleCap: 20,
    });

    const deficits = summary.goodsBalance.filter((g) => g.net < -1e-4);
    expect(deficits).toHaveLength(0);
    expect(summary.totals.annualGdp).toBeGreaterThan(0);
    expect(summary.totals.totalConstructionOutput).toBeGreaterThan(0);
  });

  it("enforces Economy of Scale cap and Power Bloc Transport +10% EoS expansion", async () => {
    const calc = await loadIndustryPlannerEngine();
    const maps = makeMaps();
    const state: PlannerState = {
      ...createEmptyPlannerState(),
      economyOfScaleCap: 20,
      entries: [
        {
          id: "steel_1",
          buildingKey: "building_steel_mill",
          level: 35,
          methodKeys: ["pm_bessemer_process"],
          localThroughput: 0,
          localOutputBonus: 0,
          localEmployeeBonus: 0,
          locked: false,
        },
      ],
    };

    const baseBundle = computePlannerBundle({
      calc,
      state,
      ...maps,
      countries: [],
    });
    expect(baseBundle.summary.rows[0].metrics.scaleBonus).toBeCloseTo(0.2, 6);

    const transportBundle = computePlannerBundle({
      calc,
      state: { ...state, activePrinciples: ["transport"] },
      ...maps,
      countries: [],
    });
    expect(transportBundle.summary.rows[0].metrics.scaleBonus).toBeCloseTo(0.3, 6);
    expect(transportBundle.summary.totals.annualGdp).toBeGreaterThan(
      baseBundle.summary.totals.annualGdp,
    );
  });

  it("evaluates state region resource caps, unsupported arable crops, and workforce limits", async () => {
    const calc = await loadIndustryPlannerEngine();
    const maps = makeMaps();
    const state: PlannerState = {
      ...createEmptyPlannerState(),
      selectedStateKeys: ["STATE_SILESIA"],
      entries: [
        {
          id: "iron_over",
          buildingKey: "building_iron_mine",
          level: 50,
          methodKeys: ["pm_pick_and_shovel_iron"],
          localThroughput: 0,
          localOutputBonus: 0,
          localEmployeeBonus: 0,
          locked: false,
        },
        {
          id: "cotton_unsup",
          buildingKey: "building_cotton_plantation",
          level: 10,
          methodKeys: ["pm_cotton_default"],
          localThroughput: 0,
          localOutputBonus: 0,
          localEmployeeBonus: 0,
          locked: false,
        },
      ],
    };

    const bundle = computePlannerBundle({
      calc,
      state,
      ...maps,
      countries: [],
    });

    expect(bundle.stateCheck).not.toBeNull();
    expect(bundle.stateCheck?.hasViolation).toBe(true);
    expect(bundle.stateCheck?.arableUnsupported).toContain("building_cotton_plantation");
    const ironCheck = bundle.stateCheck?.resourceChecks.find(
      (r) => r.buildingKey === "building_iron_mine",
    );
    expect(ironCheck?.status).toBe("over");
    expect(ironCheck?.limit).toBe(36);
  });

  it("round-trips 1.x compatible URL query encoding/decoding and Markdown summary", async () => {
    const calc = await loadIndustryPlannerEngine();
    const maps = makeMaps();
    const original: PlannerState = {
      ...createEmptyPlannerState(),
      globalThroughput: 15,
      globalOutputBonus: 5,
      economyOfScaleCap: 30,
      selectedStateKeys: ["STATE_SILESIA"],
      activeDecrees: ["manufacturing"],
      decreeTier: 25,
      activePrinciples: ["transport", "construction"],
      priceOffsets: { steel: 20, iron: -10 },
      avgWeeklyWage: 0.08,
      entries: [
        {
          id: "planner_building_steel_mill_1",
          buildingKey: "building_steel_mill",
          level: 12,
          methodKeys: ["pm_bessemer_process"],
          localThroughput: 10,
          localOutputBonus: 5,
          localEmployeeBonus: 0,
          locked: true,
        },
      ],
    };

    const encoded = calc.encodePlannerStateToQuery(original, {
      buildingByKey: maps.buildingByKey,
      productionMethodGroupByKey: maps.pmGroupByKey,
      productionMethodByKey: maps.pmByKey,
    });
    const decoded = calc.decodePlannerQuery(encoded, {
      buildingByKey: maps.buildingByKey,
      productionMethodGroupByKey: maps.pmGroupByKey,
      productionMethodByKey: maps.pmByKey,
      stateRegionByKey: maps.stateByKey,
      goodByKey: maps.goodByKey,
    });

    expect(decoded).not.toBeNull();
    expect(decoded?.globalThroughput).toBe(15);
    expect(decoded?.globalOutputBonus).toBe(5);
    expect(decoded?.economyOfScaleCap).toBe(30);
    expect(decoded?.selectedStateKeys).toEqual(["STATE_SILESIA"]);
    expect(decoded?.activeDecrees).toEqual(["manufacturing"]);
    expect(decoded?.decreeTier).toBe(25);
    expect(decoded?.activePrinciples).toEqual(["transport", "construction"]);
    expect(decoded?.priceOffsets).toEqual({ steel: 20, iron: -10 });
    expect(decoded?.avgWeeklyWage).toBeCloseTo(0.08, 4);
    expect(decoded?.entries[0].buildingKey).toBe("building_steel_mill");
    expect(decoded?.entries[0].level).toBe(12);
    expect(decoded?.entries[0].locked).toBe(true);
    expect(decoded?.entries[0].localThroughput).toBe(10);
    expect(decoded?.entries[0].localOutputBonus).toBe(5);

    const bundle = computePlannerBundle({ calc, state: original, ...maps, countries: [] });
    const md = buildPlannerMarkdownSummary({
      computed: bundle,
      state: original,
      i18n: { locale: "zh-Hans", uiMessages: {}, dataMessages: {} },
      locale: "zh-Hans",
      pmByKey: maps.pmByKey,
      goodByKey: maps.goodByKey,
      stateByKey: maps.stateByKey,
    });
    expect(md).toContain("# 产业链规划器");
    expect(md).toContain("building_steel_mill");
  });

  it("uses official Victoria 3 zh-Hans country rank terminology (zero unofficial translations)", () => {
    const allZh = Object.values(OFFICIAL_COUNTRY_RANK_LABELS).map((item) => item.zh).join(" ");
    expect(allZh).not.toContain("未受承认");
    expect(allZh).not.toContain("受承认");
    expect(OFFICIAL_COUNTRY_RANK_LABELS.unrecognized_power.zh).toBe("未受认可国家");
    expect(OFFICIAL_COUNTRY_RANK_LABELS.unrecognized_major_power.zh).toBe("未受认可的主要政权");
    expect(OFFICIAL_COUNTRY_RANK_LABELS.unrecognized_regional_power.zh).toBe("未受认可的区域政权");
  });

  it("builds a valid 4-sheet XLSX workbook for planner export", async () => {
    const calc = await loadIndustryPlannerEngine();
    const maps = makeMaps();
    const state: PlannerState = {
      ...createEmptyPlannerState(),
      selectedStateKeys: ["STATE_SILESIA"],
      entries: [
        {
          id: "steel_xlsx",
          buildingKey: "building_steel_mill",
          level: 10,
          methodKeys: ["pm_bessemer_process"],
          localThroughput: 0,
          localOutputBonus: 0,
          localEmployeeBonus: 0,
          locked: false,
        },
      ],
    };
    const bundle = computePlannerBundle({ calc, state, ...maps, countries: [] });
    const sheets = buildPlannerXlsxSheets({
      computed: bundle,
      state,
      i18n: {
        locale: "zh-Hans",
        uiMessages: {
          "enum.popType.laborers": "劳工",
          "enum.popType.machinists": "技工",
        },
        dataMessages: {},
      },
      locale: "zh-Hans",
      pmByKey: maps.pmByKey,
      goodByKey: maps.goodByKey,
      stateByKey: maps.stateByKey,
    });
    expect(sheets).toHaveLength(4);
    const workforceRows = sheets[3].rows;
    const popLabels = workforceRows.map((r) => r[0]);
    expect(popLabels).toContain("劳工");
    expect(popLabels).toContain("技工");
    expect(popLabels).not.toContain("laborers");
    expect(popLabels).not.toContain("machinists");

    const bytes = buildMultiSheetXlsxBytes(sheets);
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    const decoded = new TextDecoder().decode(bytes);
    expect(decoded).toContain("xl/worksheets/sheet4.xml");
    expect(decoded).toContain("劳工");
    expect(decoded).toContain("技工");
  });

  it("applies local, global, VC technology, company prosperity, and state trait employee_mult across planner bundle", async () => {
    const calc = await loadIndustryPlannerEngine();
    const maps = makeMaps();
    const urbanGroup = { key: "bg_service", parent_group_key: "" } as BuildingGroupRecord;
    maps.buildingGroupByKey.set("bg_service", urbanGroup);
    maps.pmGroupByKey.set("pmg_urban_base", {
      key: "pmg_urban_base",
      production_method_keys: ["pm_urban_market_stalls"],
    } as ProductionMethodGroupRecord);
    maps.pmByKey.set("pm_urban_market_stalls", {
      key: "pm_urban_market_stalls",
      effects: [
        { key: "goods_output_steel_add", value: 10, scaling: "workforce_scaled" },
        { key: "building_employment_laborers_add", value: 4000, scaling: "level_scaled" },
        { key: "building_employment_machinists_add", value: 1000, scaling: "level_scaled" },
      ],
    } as unknown as ProductionMethodRecord);
    maps.buildingByKey.set("building_urban_center", {
      key: "building_urban_center",
      building_group: { key: "bg_service" },
      production_method_group_keys: ["pmg_urban_base"],
      required_construction: 100,
    } as unknown as BuildingRecord);
    maps.technologyByKey.set("organized_sports", {
      key: "organized_sports",
      modifiers: [{ key: "building_group_bg_service_employee_mult", value: -0.05 }],
    } as unknown as Parameters<typeof maps.technologyByKey.set>[1]);
    maps.technologyByKey.set("elevator", {
      key: "elevator",
      modifiers: [{ key: "building_group_bg_service_employee_mult", value: -0.1 }],
    } as unknown as Parameters<typeof maps.technologyByKey.set>[1]);
    maps.technologyByKey.set("paved_roads", {
      key: "paved_roads",
      modifiers: [{ key: "building_group_bg_service_employee_mult", value: -0.1 }],
    } as unknown as Parameters<typeof maps.technologyByKey.set>[1]);
    maps.companyByKey.set("vc_service_co", {
      key: "vc_service_co",
      prosperity_modifiers: [{ key: "building_urban_center_employee_mult", value: -0.1 }],
    } as unknown as Parameters<typeof maps.companyByKey.set>[1]);
    maps.stateByKey.set("STATE_EMP_TEST", {
      key: "STATE_EMP_TEST",
      starting_population: 500000,
      arable_land: 50,
      traits: [
        {
          key: "state_trait_emp_test",
          modifiers: [{ key: "building_group_bg_service_employee_mult", value: -0.05 }],
        },
      ],
    } as unknown as StateRegionRecord);

    const baseState: PlannerState = {
      ...createEmptyPlannerState(),
      avgWeeklyWage: 0.2,
      entries: [
        {
          id: "uc_1",
          buildingKey: "building_urban_center",
          level: 2,
          methodKeys: ["pm_urban_market_stalls"],
          localThroughput: 0,
          localOutputBonus: 0,
          localEmployeeBonus: 0,
          locked: false,
        },
      ],
    };
    const baseBundle = computePlannerBundle({ calc, state: baseState, ...maps, countries: [] });
    expect(baseBundle.summary.totals.totalEmployment).toBe(10000);

    // -5% (trait) - 10% (prosperity) - 25% (3 VC techs) - 10% (global) - 15% (local) = -65% => x0.35
    const stackedState: PlannerState = {
      ...baseState,
      globalEmployeeBonus: -10,
      selectedStateKeys: ["STATE_EMP_TEST"],
      applyStateTraitsMode: "on",
      companyProsperityKeys: ["vc_service_co"],
      activeTechnologyKeys: ["organized_sports", "elevator", "paved_roads"],
      entries: [{ ...baseState.entries[0], localEmployeeBonus: -15 }],
    };
    const stackedBundle = computePlannerBundle({ calc, state: stackedState, ...maps, countries: [] });
    const rowMetrics = stackedBundle.summary.rows[0].metrics;
    expect(rowMetrics.stateTraitEmployeeBonus).toBe(-0.05);
    expect(rowMetrics.companyProsperityEmployeeBonus).toBe(-0.1);
    expect(rowMetrics.technologyEmployeeBonus).toBe(-0.25);
    expect(rowMetrics.globalEmployeeBonus).toBe(-0.1);
    expect(rowMetrics.localEmployeeBonus).toBe(-0.15);
    expect(rowMetrics.totalEmployeeBonus).toBe(-0.65);
    expect(rowMetrics.employmentMultiplier).toBeCloseTo(0.35, 6);
    expect(stackedBundle.summary.totals.totalEmployment).toBeCloseTo(3500, 6);
    expect(stackedBundle.stateCheck?.totalEmployment).toBeCloseTo(3500, 6);
    expect(stackedBundle.summary.totals.averageProductivity).toBeCloseTo(
      (baseBundle.summary.totals.averageProductivity ?? 0) / 0.35,
      4,
    );
    expect(stackedBundle.summary.totals.estimatedWeeklyProfit).toBeCloseTo(
      (baseBundle.summary.totals.estimatedWeeklyProfit ?? 0) + 6500 * 0.2,
      4,
    );
  });

  it("handles NaN/Infinity/-95% floor, URL round-trip, legacy link compatibility, and OutputCalc handoff", async () => {
    const calc = await loadIndustryPlannerEngine();
    const maps = makeMaps();
    maps.technologyByKey.set("organized_sports", {
      key: "organized_sports",
      modifiers: [{ key: "building_group_bg_manufacturing_employee_mult", value: -0.05 }],
    } as unknown as Parameters<typeof maps.technologyByKey.set>[1]);

    // Exact -95% and extreme stacking floor at 0.05
    const flooredState: PlannerState = {
      ...createEmptyPlannerState(),
      globalEmployeeBonus: -50,
      entries: [
        {
          id: "floor_1",
          buildingKey: "building_steel_mill",
          level: 1,
          methodKeys: ["pm_bessemer_process"],
          localThroughput: 0,
          localOutputBonus: 0,
          localEmployeeBonus: -95,
          locked: false,
        },
      ],
    };
    const flooredBundle = computePlannerBundle({ calc, state: flooredState, ...maps, countries: [] });
    expect(flooredBundle.summary.rows[0].metrics.employmentMultiplier).toBe(0.05);
    expect(flooredBundle.summary.totals.totalEmployment).toBe(250);

    // NaN / Infinity safely normalize to 0 without polluting URL
    const dirtyState: PlannerState = {
      ...createEmptyPlannerState(),
      globalEmployeeBonus: Number.NaN,
      entries: [
        {
          id: "dirty_1",
          buildingKey: "building_steel_mill",
          level: 5,
          methodKeys: ["pm_bessemer_process"],
          localThroughput: 0,
          localOutputBonus: 0,
          localEmployeeBonus: Number.POSITIVE_INFINITY,
          locked: false,
        },
      ],
    };
    const dirtyEncoded = calc.encodePlannerStateToQuery(dirtyState, {
      buildingByKey: maps.buildingByKey,
      productionMethodGroupByKey: maps.pmGroupByKey,
      productionMethodByKey: maps.pmByKey,
    });
    expect(dirtyEncoded.get("ge")).toBeNull();
    expect(dirtyEncoded.get("tech")).toBeNull();
    expect(dirtyEncoded.get("b")).toBe("building_steel_mill:5");

    // Non-zero employee_mult + tech URL round-trip (also mirrors OutputCalc -> Planner handoff)
    const handoffState: PlannerState = {
      ...createEmptyPlannerState(),
      globalEmployeeBonus: -10,
      activeTechnologyKeys: ["organized_sports"],
      entries: [
        {
          id: "handoff_1",
          buildingKey: "building_steel_mill",
          level: 8,
          methodKeys: ["pm_bessemer_process"],
          localThroughput: 0,
          localOutputBonus: 0,
          localEmployeeBonus: -15,
          locked: false,
        },
      ],
    };
    const handoffEncoded = calc.encodePlannerStateToQuery(handoffState, {
      buildingByKey: maps.buildingByKey,
      productionMethodGroupByKey: maps.pmGroupByKey,
      productionMethodByKey: maps.pmByKey,
    });
    expect(handoffEncoded.get("ge")).toBe("-10");
    expect(handoffEncoded.get("tech")).toBe("organized_sports");
    expect(handoffEncoded.get("b")).toBe("building_steel_mill:8::0:0:0:-15");

    const handoffDecoded = calc.decodePlannerQuery(handoffEncoded, {
      buildingByKey: maps.buildingByKey,
      productionMethodGroupByKey: maps.pmGroupByKey,
      productionMethodByKey: maps.pmByKey,
      stateRegionByKey: maps.stateByKey,
      goodByKey: maps.goodByKey,
      technologyByKey: maps.technologyByKey,
    });
    expect(handoffDecoded?.globalEmployeeBonus).toBe(-10);
    expect(handoffDecoded?.activeTechnologyKeys).toEqual(["organized_sports"]);
    expect(handoffDecoded?.entries[0]?.localEmployeeBonus).toBe(-15);

    // Legacy 5-part and 6-part planner URLs must decode cleanly with 0 / [] defaults
    const legacyDecoded = calc.decodePlannerQuery(
      "b=building_steel_mill:10::5:1|building_iron_mine:6::0:0:10&gt=10&ge=Infinity",
      {
        buildingByKey: maps.buildingByKey,
        productionMethodGroupByKey: maps.pmGroupByKey,
        productionMethodByKey: maps.pmByKey,
        stateRegionByKey: maps.stateByKey,
        goodByKey: maps.goodByKey,
        technologyByKey: maps.technologyByKey,
      },
    );
    expect(legacyDecoded?.globalEmployeeBonus).toBe(0);
    expect(legacyDecoded?.activeTechnologyKeys).toEqual([]);
    expect(legacyDecoded?.entries[0]?.localEmployeeBonus).toBe(0);
    expect(legacyDecoded?.entries[1]?.localOutputBonus).toBe(10);
    expect(legacyDecoded?.entries[1]?.localEmployeeBonus).toBe(0);
  });
});
