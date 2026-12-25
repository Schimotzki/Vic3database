import { describe, expect, it } from "vitest";
import { loadEconomyEngine } from "../domain/economy-engine";
import type {
  BuildingGroupRecord,
  BuildingRecord,
  CompanyRecord,
  GoodRecord,
  ProductionMethodGroupRecord,
  ProductionMethodRecord,
  StateRegionRecord,
  TechnologyRecord,
} from "../types";

const MOCK_GOODS = new Map<string, GoodRecord>([
  ["iron", { key: "iron", price: 40 } as GoodRecord],
  ["tools", { key: "tools", price: 40 } as GoodRecord],
]);

const MOCK_GROUPS = new Map<string, BuildingGroupRecord>([
  ["bg_manufacturing", { key: "bg_manufacturing", parent_group_key: "" } as BuildingGroupRecord],
  ["bg_heavy_industry", { key: "bg_heavy_industry", parent_group_key: "bg_manufacturing" } as BuildingGroupRecord],
  ["bg_service", { key: "bg_service", parent_group_key: "" } as BuildingGroupRecord],
]);

const MOCK_PM_GROUPS = new Map<string, ProductionMethodGroupRecord>([
  [
    "pmg_base_tooling",
    { key: "pmg_base_tooling", production_method_keys: ["pm_wrought_iron_tools"] } as ProductionMethodGroupRecord,
  ],
]);

const MOCK_PMS = new Map<string, ProductionMethodRecord>([
  [
    "pm_wrought_iron_tools",
    {
      key: "pm_wrought_iron_tools",
      effects: [
        { key: "goods_input_iron_add", value: 20, scaling: "workforce_scaled" },
        { key: "goods_output_tools_add", value: 60, scaling: "workforce_scaled" },
        { key: "building_employment_laborers_add", value: 3000, scaling: "level_scaled" },
        { key: "building_employment_machinists_add", value: 1000, scaling: "level_scaled" },
      ],
    } as unknown as ProductionMethodRecord,
  ],
]);

const MOCK_BUILDING: BuildingRecord = {
  key: "building_tooling_workshop",
  building_group: { key: "bg_heavy_industry" },
  production_method_group_keys: ["pmg_base_tooling"],
  required_construction: 600,
} as unknown as BuildingRecord;

const MOCK_BUILDINGS = new Map<string, BuildingRecord>([[MOCK_BUILDING.key, MOCK_BUILDING]]);

const MOCK_TECH: TechnologyRecord = {
  key: "vc_precision_assembly",
  modifiers: [{ key: "building_group_bg_manufacturing_employee_mult", value: -0.1 }],
} as unknown as TechnologyRecord;

const MOCK_COMPANY: CompanyRecord = {
  key: "vc_tooling_co",
  prosperity_modifiers: [{ key: "building_tooling_workshop_employee_mult", value: -0.15 }],
} as unknown as CompanyRecord;

const MOCK_STATE: StateRegionRecord = {
  key: "STATE_TEST_HARBOR",
  traits: [
    {
      key: "state_trait_test_dock",
      modifiers: [{ key: "building_group_bg_heavy_industry_employee_mult", value: -0.05 }],
    },
  ],
} as unknown as StateRegionRecord;

describe("Output Calculator Employment Modifier (%) APIs", () => {
  it("combines local, global, technology, company prosperity, and state trait employee_mult additively", async () => {
    const engine = await loadEconomyEngine();
    const baseArgs = {
      building: MOCK_BUILDING,
      level: 1,
      methodKeys: ["pm_wrought_iron_tools"],
      productionMethodGroupByKey: MOCK_PM_GROUPS,
      productionMethodByKey: MOCK_PMS,
      goodByKey: MOCK_GOODS,
      buildingGroupByKey: MOCK_GROUPS,
      avgWeeklyWage: 0.2,
    };

    const base = engine.computeBuildingMetrics(baseArgs);
    expect(base.totalEmployment).toBe(4000);
    expect(base.employmentMultiplier).toBe(1);

    const modded = engine.computeBuildingMetrics({
      ...baseArgs,
      localEmployeeBonus: -10,
      globalEmployeeBonus: -5,
      throughputModifiers: {
        activeTechnologyKeys: [MOCK_TECH.key],
        technologyByKey: new Map([[MOCK_TECH.key, MOCK_TECH]]),
        companyProsperityKeys: [MOCK_COMPANY.key],
        companyByKey: new Map([[MOCK_COMPANY.key, MOCK_COMPANY]]),
        selectedStateRegions: [MOCK_STATE],
        applyStateTraits: true,
      },
    });

    // -10% (local) - 5% (global) - 10% (tech) - 15% (prosperity) - 5% (state trait) = -45% => x0.55
    expect(modded.localEmployeeBonus).toBe(-0.1);
    expect(modded.globalEmployeeBonus).toBe(-0.05);
    expect(modded.technologyEmployeeBonus).toBe(-0.1);
    expect(modded.companyProsperityEmployeeBonus).toBe(-0.15);
    expect(modded.stateTraitEmployeeBonus).toBe(-0.05);
    expect(modded.totalEmployeeBonus).toBe(-0.45);
    expect(modded.employmentMultiplier).toBeCloseTo(0.55, 6);
    expect(modded.totalEmployment).toBeCloseTo(2200, 6);
    expect(modded.weeklyOutputValue).toBe(base.weeklyOutputValue);
    expect(modded.weeklyInputValue).toBe(base.weeklyInputValue);
    expect(modded.productivity).toBeCloseTo(base.productivity / 0.55, 6);
    expect(modded.estimatedWeeklyProfit).toBeCloseTo((base.estimatedWeeklyProfit ?? 0) + 1800 * 0.2, 6);

    const diff = engine.computeScenarioDiff(base, modded);
    expect(diff?.totalEmployment).toBeCloseTo(-1800, 6);
    expect(diff?.totalEmployeeBonus).toBeCloseTo(-0.45, 6);
  });

  it("clamps extreme negative employee_mult safely at 0.05 floor and round-trips URL query", async () => {
    const engine = await loadEconomyEngine();
    const floored = engine.computeBuildingMetrics({
      building: MOCK_BUILDING,
      level: 1,
      methodKeys: ["pm_wrought_iron_tools"],
      productionMethodGroupByKey: MOCK_PM_GROUPS,
      productionMethodByKey: MOCK_PMS,
      goodByKey: MOCK_GOODS,
      buildingGroupByKey: MOCK_GROUPS,
      localEmployeeBonus: -95,
      globalEmployeeBonus: -50,
    });
    expect(floored.employmentMultiplier).toBe(0.05);
    expect(floored.totalEmployment).toBeCloseTo(200, 6);
    expect(Number.isFinite(floored.productivity)).toBe(true);

    const techByKey = new Map([[MOCK_TECH.key, MOCK_TECH]]);
    const encoded = engine.encodeOutputCalcStateToQuery(
      {
        scenarios: [
          {
            id: "out_1",
            buildingKey: MOCK_BUILDING.key,
            level: 2,
            methodKeys: ["pm_wrought_iron_tools"],
            localThroughput: 0,
            localOutputBonus: 0,
            localEmployeeBonus: -25,
            economyOfScaleCap: 20,
            activeDecrees: [],
            selectedStateKey: "",
            companyKey: "",
            companyUseAutoBonus: true,
            companyBonusPct: null,
            companyOwnershipPct: 100,
            companyProsperityKeys: [],
            activeTechnologyKeys: [MOCK_TECH.key],
          },
        ],
        priceOffsets: {},
        globalThroughput: 0,
        globalOutputBonus: 0,
        globalEmployeeBonus: -10,
        avgWeeklyWage: 0,
        decreeTier: 20,
        countryRank: "great_power",
        prestigeRank: 1,
        activePrinciples: [],
        baselineIndex: 0,
        activeIndex: 0,
      },
      {
        buildingByKey: MOCK_BUILDINGS,
        productionMethodGroupByKey: MOCK_PM_GROUPS,
        productionMethodByKey: MOCK_PMS,
      },
    );

    expect(encoded.get("ge")).toBe("-10");
    const decoded = engine.decodeOutputCalcQuery(encoded, {
      buildingByKey: MOCK_BUILDINGS,
      productionMethodGroupByKey: MOCK_PM_GROUPS,
      productionMethodByKey: MOCK_PMS,
      goodByKey: MOCK_GOODS,
      technologyByKey: techByKey,
    });
    expect(decoded.globalEmployeeBonus).toBe(-10);
    expect(decoded.scenarios[0]?.localEmployeeBonus).toBe(-25);
    expect(decoded.scenarios[0]?.activeTechnologyKeys).toEqual([MOCK_TECH.key]);
  });

  it("handles NaN/Infinity/tiny values safely and avoids floating-point drift at -95%", async () => {
    const engine = await loadEconomyEngine();

    // Exact -95% must yield exact 0.05 without IEEE-754 drift (0.050000000000000044)
    const exactFloor = engine.computeBuildingMetrics({
      building: MOCK_BUILDING,
      level: 1,
      methodKeys: ["pm_wrought_iron_tools"],
      productionMethodGroupByKey: MOCK_PM_GROUPS,
      productionMethodByKey: MOCK_PMS,
      goodByKey: MOCK_GOODS,
      buildingGroupByKey: MOCK_GROUPS,
      localEmployeeBonus: -95,
    });
    expect(exactFloor.employmentMultiplier).toBe(0.05);
    expect(exactFloor.totalEmployment).toBe(200);

    // Non-finite inputs (NaN / Infinity / invalid strings) must safely normalize to 0 (never -95%)
    const invalidInput = engine.computeBuildingMetrics({
      building: MOCK_BUILDING,
      level: 1,
      methodKeys: ["pm_wrought_iron_tools"],
      productionMethodGroupByKey: MOCK_PM_GROUPS,
      productionMethodByKey: MOCK_PMS,
      goodByKey: MOCK_GOODS,
      buildingGroupByKey: MOCK_GROUPS,
      localEmployeeBonus: Number.POSITIVE_INFINITY,
      globalEmployeeBonus: Number.NaN,
    });
    expect(invalidInput.localEmployeeBonus).toBe(0);
    expect(invalidInput.globalEmployeeBonus).toBe(0);
    expect(invalidInput.employmentMultiplier).toBe(1);

    // Encode tiny / invalid values must not emit ge=-95 or ge=0
    const dirtyEncoded = engine.encodeOutputCalcStateToQuery(
      {
        scenarios: [
          {
            id: "out_1",
            buildingKey: MOCK_BUILDING.key,
            level: 1,
            methodKeys: ["pm_wrought_iron_tools"],
            localThroughput: 0,
            localOutputBonus: 0,
            localEmployeeBonus: 0.01,
            economyOfScaleCap: 20,
            activeDecrees: [],
            selectedStateKey: "",
            companyKey: "",
            companyUseAutoBonus: true,
            companyBonusPct: null,
            companyOwnershipPct: 100,
            companyProsperityKeys: [],
            activeTechnologyKeys: [],
          },
        ],
        priceOffsets: {},
        globalThroughput: 0,
        globalOutputBonus: 0,
        globalEmployeeBonus: "abc" as unknown as number,
        avgWeeklyWage: 0,
        decreeTier: 20,
        countryRank: "great_power",
        prestigeRank: 1,
        activePrinciples: [],
        baselineIndex: 0,
        activeIndex: 0,
      },
      {
        buildingByKey: MOCK_BUILDINGS,
        productionMethodGroupByKey: MOCK_PM_GROUPS,
        productionMethodByKey: MOCK_PMS,
      },
    );
    expect(dirtyEncoded.get("ge")).toBeNull();
    expect(dirtyEncoded.get("s")).toBe("building_tooling_workshop~1~~0~20");

    // Decode dirty URL query (?ge=Infinity) must normalize to 0
    const dirtyDecoded = engine.decodeOutputCalcQuery("b=building_tooling_workshop&ge=Infinity", {
      buildingByKey: MOCK_BUILDINGS,
      productionMethodGroupByKey: MOCK_PM_GROUPS,
      productionMethodByKey: MOCK_PMS,
      goodByKey: MOCK_GOODS,
    });
    expect(dirtyDecoded.globalEmployeeBonus).toBe(0);
  });
});
