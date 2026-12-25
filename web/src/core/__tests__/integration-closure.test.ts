import { describe, expect, it } from "vitest";
import {
  buildSaveArmyComposerPreset,
  buildSaveNavyComposerPreset,
  buildSaveOutputCalculatorPreset,
  buildSavePopQualificationsPreset,
} from "../save-parser/adapters";
import { parseTextSaveStream } from "../save-parser/text-stream-parser";
import type { SaveSnapshot } from "../save-parser/types";
import { computeArmyComposition, computeFleetComposition } from "../domain/military-calc";
import {
  computePlannerPopNeedsSummary,
  computeSupplyDemandPriceOffsetPct,
} from "../domain/industry-planner-engine";
import {
  buildGoodBuildingPmReverseIndex,
  buildModifierReverseIndex,
  buildTechReverseAssociations,
  filterModifierReverseIndex,
} from "../domain/reverse-index-engine";
import { extractDiffLocKeys } from "@/pages/PatchDiffPage";
import { buildLibrarySwitchUrl, parseLocationUrl } from "../router";
import type { I18nRuntime } from "../i18n";
import type {
  BuildingRecord,
  CharacterTraitRecord,
  CombatUnitGroupRecord,
  CombatUnitTypeRecord,
  CompanyRecord,
  CountryRecord,
  DecisionRecord,
  GoodRecord,
  JournalEntryRecord,
  LawAmendmentRecord,
  LawRecord,
  MobilizationOptionRecord,
  NeedsDatasetSnapshot,
  ProductionMethodGroupRecord,
  ProductionMethodRecord,
  ShipModificationRecord,
  ShipTypeRecord,
  StateRegionRecord,
  StateTraitRecord,
  TechnologyRecord,
} from "../types";

const MOCK_I18N: I18nRuntime = {
  locale: "en",
  uiMessages: {},
  dataMessages: {},
};

function makeFixtureSave(): SaveSnapshot {
  return {
    schemaVersion: 2,
    id: "save_test_integration",
    importedAt: 1700000000000,
    source: {
      fileName: "pru_1875.v3",
      fileSizeBytes: 1200000,
      format: "text",
      gameVersion: "1.15.3",
      countryName: "Prussia",
      isModded: false,
    },
    date: "1875.5.1",
    players: [{ id: 1, countryId: 10, countryTag: "PRU" }],
    defaultCountryId: 10,
    countries: {
      10: {
        id: 10,
        tag: "PRU",
        ownedStateIds: [101, 102],
        ownedRegionKeys: ["STATE_BRANDENBURG", "STATE_SILESIA"],
        incorporatedStateIds: [101, 102],
        incorporatedRegionKeys: ["STATE_BRANDENBURG", "STATE_SILESIA"],
        controlledStateIds: [101, 102],
        partiallyControlledStateIds: [],
        laws: [
          "law_racial_segregation",
          "law_freedom_of_conscience",
          "law_public_schools",
          "law_professional_army",
        ],
        technologies: ["general_staff", "breech_loading_artillery", "ironclad_tech", "bessemer_process"],
        marketId: 50,
        companyIds: [301],
        militarySummary: {
          armyFormations: 3,
          navyFormations: 1,
          armyUnits: 120,
          navyUnits: 30,
        },
      },
    },
    states: {
      101: {
        id: 101,
        regionKey: "STATE_BRANDENBURG",
        ownerId: 10,
        ownerTag: "PRU",
        controllerId: 10,
        controllerTag: "PRU",
        controllerIds: [10],
        controlStatus: "uniform",
        incorporationProgress: 1,
        incorporated: true,
        marketId: 50,
        buildingIds: [201],
        arableLand: 50,
        population: 1850000,
        literacy: 68.5,
      },
      102: {
        id: 102,
        regionKey: "STATE_SILESIA",
        ownerId: 10,
        ownerTag: "PRU",
        controllerId: 10,
        controllerTag: "PRU",
        controllerIds: [10],
        controlStatus: "uniform",
        incorporationProgress: 1,
        incorporated: true,
        marketId: 50,
        buildingIds: [],
        arableLand: 40,
        population: null,
        literacy: null,
      },
    },
    buildings: {
      201: {
        id: 201,
        key: "building_steel_mill",
        stateId: 101,
        levels: 12,
        productionMethods: ["pm_bessemer_process"],
      },
    },
    companies: [
      {
        id: 301,
        key: "company_krupp",
        countryId: 10,
        countryTag: "PRU",
        headquartersRegionKey: "STATE_BRANDENBURG",
        headquartersBuildingId: 201,
        headquartersBuildingKey: "building_steel_mill",
        headquartersStateId: 101,
        prosperity: 100,
      },
    ],
    markets: {
      50: {
        id: 50,
        ownerId: 10,
        ownerTag: "PRU",
        countryIds: [10],
        goods: {
          small_arms: { goodKey: "small_arms", price: 78, basePrice: 60, priceOffsetPct: 30, buyOrders: 140, sellOrders: 100 },
          artillery: { goodKey: "artillery", price: 56, basePrice: 70, priceOffsetPct: -20, buyOrders: 80, sellOrders: 110 },
          steel: { goodKey: "steel", price: 65, basePrice: 50, priceOffsetPct: 30, buyOrders: 160, sellOrders: 120 },
          ironclads: { goodKey: "ironclads", price: 96, basePrice: 80, priceOffsetPct: 20, buyOrders: 60, sellOrders: 50 },
        },
      },
    },
    modHint: { detectedMods: [], recommendedSiteId: null, matchedReasons: [] },
    report: {
      parserMode: "text-stream",
      elapsedMs: 12,
      fileSizeBytes: 1200000,
      gamestateBytes: 1200000,
      skippedColdBlocks: ["pops"],
      supportedSections: ["countryManager", "states", "buildings", "technologies", "laws", "companies", "marketPrices", "militaryFormations"],
      unsupportedSections: [],
      warnings: [],
      unknownEntities: {
        buildings: [],
        nonProductiveBuildings: [],
        productionMethods: [],
        companies: [],
        technologies: [],
        laws: [],
        regions: [],
        goods: [],
      },
    },
  };
}

describe("Save Advisor New Tool Adapters (Army, Navy, Output Calc, Pop Qual)", () => {
  const byTech = new Map<string, TechnologyRecord>([
    ["general_staff", { key: "general_staff", era: "era_2", category: "military" }],
    ["breech_loading_artillery", { key: "breech_loading_artillery", era: "era_3", category: "military" }],
    ["trench_works", { key: "trench_works", era: "era_4", category: "military" }],
    ["ironclad_tech", { key: "ironclad_tech", era: "era_2", category: "military" }],
    ["dreadnought", { key: "dreadnought", era: "era_4", category: "military" }],
    ["bessemer_process", { key: "bessemer_process", era: "era_2", category: "production" }],
  ]);

  const byGood = new Map<string, GoodRecord>([
    ["small_arms", { key: "small_arms", cost: 60 }],
    ["artillery", { key: "artillery", cost: 70 }],
    ["steel", { key: "steel", cost: 50 }],
    ["ironclads", { key: "ironclads", cost: 80 }],
  ]);

  it("builds army composer preset with unlocked units, >=50% infantry redline, and live market prices", () => {
    const snap = makeFixtureSave();
    const groups: CombatUnitGroupRecord[] = [
      { key: "combat_unit_group_infantry", default_group: true },
      { key: "combat_unit_group_artillery", default_group: false },
      { key: "combat_unit_group_cavalry", default_group: false },
    ];
    const units: CombatUnitTypeRecord[] = [
      {
        key: "combat_unit_type_skirmish_infantry",
        group: "combat_unit_group_infantry",
        unlocking_technologies: ["general_staff"],
        battle_modifiers: [{ key: "unit_offense_add", value: 25 }, { key: "unit_defense_add", value: 35 }],
        upkeep_modifiers: [{ key: "goods_input_small_arms_add", good_key: "small_arms", value: 2 }],
      },
      {
        key: "combat_unit_type_trench_infantry",
        group: "combat_unit_group_infantry",
        unlocking_technologies: ["trench_works"],
        battle_modifiers: [{ key: "unit_offense_add", value: 40 }, { key: "unit_defense_add", value: 50 }],
      },
      {
        key: "combat_unit_type_shrapnel_artillery",
        group: "combat_unit_group_artillery",
        unlocking_technologies: ["breech_loading_artillery"],
        battle_modifiers: [{ key: "unit_offense_add", value: 45 }, { key: "unit_defense_add", value: 25 }],
        upkeep_modifiers: [{ key: "goods_input_artillery_add", good_key: "artillery", value: 2 }],
      },
      {
        key: "combat_unit_type_dragoons",
        group: "combat_unit_group_cavalry",
        unlocking_technologies: [],
        battle_modifiers: [{ key: "unit_offense_add", value: 20 }, { key: "unit_defense_add", value: 25 }],
      },
    ];
    const mobs: MobilizationOptionRecord[] = [
      { key: "mobilization_option_basic_supplies", group: "supplies", can_be_turned_off: false },
      { key: "mobilization_option_extra_supplies", group: "supplies", unlocking_technologies: ["general_staff"] },
      { key: "mobilization_option_tanks", group: "recon", unlocking_technologies: ["trench_works"] },
    ];

    const preset = buildSaveArmyComposerPreset(snap, 10, {
      combatUnitTypes: units,
      byUnitGroup: new Map(groups.map((g) => [g.key, g])),
      mobilizationOptions: mobs,
      byTech,
      byGood,
    });

    expect(preset).not.toBeNull();
    expect(preset!.techEra).toBe(3);
    expect(preset!.unlockedUnitKeys).toContain("combat_unit_type_skirmish_infantry");
    expect(preset!.unlockedUnitKeys).not.toContain("combat_unit_type_trench_infantry");
    expect(preset!.unlockedMobKeys).not.toContain("mobilization_option_tanks");
    expect(preset!.priceOffsets.small_arms).toBe(30);
    expect(preset!.priceOffsets.artillery).toBe(-20);

    const byUnit = new Map(units.map((u) => [u.key, u]));
    const byUnitGroup = new Map(groups.map((g) => [g.key, g]));
    const byMob = new Map(mobs.map((m) => [m.key, m]));
    const baseRes = computeArmyComposition(
      {
        entries: preset!.suggestedEntries,
        mobilizationKeys: preset!.suggestedMobilizationKeys,
        veterancyLevel: 0,
        prestigeSupplyPct: 0,
        navalInvasionMode: false,
        toggledMidWarKeys: [],
      },
      { byUnit, byUnitGroup, byMob, byGood, militaryExtended: null },
    );
    const liveRes = computeArmyComposition(
      {
        entries: preset!.suggestedEntries,
        mobilizationKeys: preset!.suggestedMobilizationKeys,
        veterancyLevel: 0,
        prestigeSupplyPct: 0,
        navalInvasionMode: false,
        toggledMidWarKeys: [],
        priceOffsets: preset!.priceOffsets,
      },
      { byUnit, byUnitGroup, byMob, byGood, militaryExtended: null },
    );

    expect(baseRes.belowInfantryRedline).toBe(false);
    expect(baseRes.totalBattalions).toBe(120);
    // small_arms +30% raises infantry goods cost vs base
    const smallArmsBase = baseRes.goodsRows.find((r) => r.goodKey === "small_arms")!;
    const smallArmsLive = liveRes.goodsRows.find((r) => r.goodKey === "small_arms")!;
    expect(smallArmsLive.priceOffsetPct).toBe(30);
    expect(smallArmsLive.peaceWeeklyCost).toBeCloseTo(smallArmsBase.peaceWeeklyCost * 1.3, 4);
  });

  it("builds navy composer preset filtering unlocked ship classes and applies live market prices", () => {
    const snap = makeFixtureSave();
    const ships: ShipTypeRecord[] = [
      {
        key: "ship_type_ironclad",
        ship_group: "ship_group_capital",
        unlocking_technologies: ["ironclad_tech"],
        materiel_goods: [{ key: "goods_input_ironclads_add", good_key: "ironclads", value: 1 }],
        modifiers: [{ key: "unit_navy_offense_add", value: 30 }],
      },
      {
        key: "ship_type_dreadnought",
        ship_group: "ship_group_capital",
        unlocking_technologies: ["dreadnought"],
        materiel_goods: [{ key: "goods_input_ironclads_add", good_key: "ironclads", value: 2 }],
        modifiers: [{ key: "unit_navy_offense_add", value: 90 }],
      },
      {
        key: "ship_type_frigate",
        ship_group: "ship_group_cruiser",
        unlocking_technologies: [],
        materiel_goods: [{ key: "goods_input_ironclads_add", good_key: "ironclads", value: 0.5 }],
        modifiers: [{ key: "unit_navy_offense_add", value: 15 }],
      },
    ];
    const byShipMod = new Map<string, ShipModificationRecord>();

    const preset = buildSaveNavyComposerPreset(snap, 10, {
      shipTypes: ships,
      byShipMod,
      byTech,
      byGood,
    });

    expect(preset).not.toBeNull();
    expect(preset!.unlockedShipKeys).toContain("ship_type_ironclad");
    expect(preset!.unlockedShipKeys).not.toContain("ship_type_dreadnought");
    expect(preset!.priceOffsets.ironclads).toBe(20);

    const byShip = new Map(ships.map((s) => [s.key, s]));
    const baseFleet = computeFleetComposition(
      {
        entries: preset!.suggestedEntries,
        coldSeverity: "none",
        supplyFulfillmentPct: 100,
        veterancyLevel: 0,
        prestigeSupplyPct: 0,
        docked: false,
        seaRegionsCount: 1,
      },
      { byShip, byShipMod, byGood, militaryExtended: null },
    );
    const liveFleet = computeFleetComposition(
      {
        entries: preset!.suggestedEntries,
        coldSeverity: "none",
        supplyFulfillmentPct: 100,
        veterancyLevel: 0,
        prestigeSupplyPct: 0,
        docked: false,
        seaRegionsCount: 1,
        priceOffsets: preset!.priceOffsets,
      },
      { byShip, byShipMod, byGood, militaryExtended: null },
    );
    expect(baseFleet.totalShips).toBe(30);
    expect(liveFleet.weeklyUpkeepCost).toBeCloseTo(baseFleet.weeklyUpkeepCost * 1.2, 4);
  });

  it("builds output calculator preset using actual state PMs, covering company, and market prices", () => {
    const snap = makeFixtureSave();
    const stateByKey = new Map<string, StateRegionRecord>([
      ["STATE_BRANDENBURG", { key: "STATE_BRANDENBURG", starting_population: 1200000 }],
      ["STATE_SILESIA", { key: "STATE_SILESIA", starting_population: 900000 }],
    ]);
    const buildingByKey = new Map<string, BuildingRecord>([
      ["building_steel_mill", { key: "building_steel_mill", production_method_group_keys: ["pmg_base_steel"] }],
    ]);
    const pmGroupByKey = new Map<string, ProductionMethodGroupRecord>([
      ["pmg_base_steel", { key: "pmg_base_steel", production_method_keys: ["pm_blister_steel", "pm_bessemer_process"] }],
    ]);
    const pmByKey = new Map<string, ProductionMethodRecord>([
      ["pm_blister_steel", { key: "pm_blister_steel" }],
      ["pm_bessemer_process", { key: "pm_bessemer_process", unlocking_technologies: ["bessemer_process"] }],
    ]);
    const companyByKey = new Map<string, CompanyRecord>([
      ["company_krupp", { key: "company_krupp", building_types: ["building_steel_mill"] }],
    ]);

    const preset = buildSaveOutputCalculatorPreset(
      snap,
      10,
      { stateByKey, buildingByKey, pmGroupByKey, pmByKey, goodByKey: byGood, companyByKey, techByKey: byTech },
      { buildingKey: "building_steel_mill" },
    );
    expect(preset).not.toBeNull();
    expect(preset!.selectedStateKey).toBe("STATE_BRANDENBURG");
    expect(preset!.methodSource).toBe("save_building");
    expect(preset!.recommendedMethodKeys).toEqual(["pm_bessemer_process"]);
    expect(preset!.matchedLevel).toBe(12);
    expect(preset!.matchedCompanyKey).toBe("company_krupp");
    expect(preset!.priceOffsets.steel).toBe(30);
  });

  it("builds pop qualifications preset from save state population/literacy and falls back cleanly to baseline", () => {
    const snap = makeFixtureSave();
    const countryByTag = new Map<string, CountryRecord>([
      ["PRU", { tag: "PRU", primaryCultures: ["north_german"], religion: "protestant" }],
    ]);
    const stateByKey = new Map<string, StateRegionRecord>([
      ["STATE_BRANDENBURG", { key: "STATE_BRANDENBURG", starting_population: 1200000, homeland_cultures: ["north_german"] }],
      ["STATE_SILESIA", { key: "STATE_SILESIA", starting_population: 900000, homeland_cultures: ["polish"] }],
    ]);
    const lawByKey = new Map<string, LawRecord>([
      ["law_racial_segregation", { id: "law_racial_segregation", key: "law_racial_segregation", group_key: "lawgroup_citizenship" }],
      ["law_freedom_of_conscience", { id: "law_freedom_of_conscience", key: "law_freedom_of_conscience", group_key: "lawgroup_church_and_state" }],
      ["law_public_schools", { id: "law_public_schools", key: "law_public_schools", group_key: "lawgroup_education_system" }],
    ]);

    const presetFromSave = buildSavePopQualificationsPreset(
      snap,
      10,
      { countryByTag, stateByKey, lawByKey },
      { targetStateId: 101 },
    );
    expect(presetFromSave).not.toBeNull();
    expect(presetFromSave!.lawPatch.citizenshipLaw).toBe("law_racial_segregation");
    expect(presetFromSave!.lawPatch.literacy).toBe(69);
    expect(presetFromSave!.lawPatch.isHomeland).toBe(true);
    expect(presetFromSave!.stateOptions.find((s) => s.stateId === 101)?.populationSource).toBe("save");

    const presetFallback = buildSavePopQualificationsPreset(
      snap,
      10,
      { countryByTag, stateByKey, lawByKey },
      { targetStateId: 102 },
    );
    expect(presetFallback!.stateOptions.find((s) => s.stateId === 102)?.populationSource).toBe("baseline");
    expect(presetFallback!.lawPatch.literacy).toBe(55); // public schools baseline
    expect(presetFallback!.lawPatch.isHomeland).toBe(false);
  });

  it("extracts lightweight state pop_statistics in text-stream parser without scanning pops", () => {
    const raw = `
SAV010500000000
date=1860.1.1
country_manager={
  database={
    1={ definition="PRU" }
  }
}
states={
  database={
    10={
      region="STATE_BRANDENBURG"
      country=1
      incorporation=1.0
      pop_statistics={
        population_lower=800000
        population_middle=150000
        population_upper=50000
        literacy=0.625
      }
    }
  }
}
`;
    const bytes = new TextEncoder().encode(raw);
    const snap = parseTextSaveStream({
      metaBytes: null,
      gamestateBytes: bytes,
      fileName: "tiny.v3",
      fileSizeBytes: bytes.byteLength,
      format: "text",
    });
    expect(snap.states[10]?.population).toBe(1000000);
    expect(snap.states[10]?.literacy).toBe(62.5);
  });
});

describe("Industry Planner 2.0 (Supply/Demand Pricing & Pop Needs Loop)", () => {
  it("computes Vic3 ±75% capped supply-demand price offsets accurately", () => {
    expect(computeSupplyDemandPriceOffsetPct(100, 100)).toBe(0);
    expect(computeSupplyDemandPriceOffsetPct(100, 0)).toBe(75);
    expect(computeSupplyDemandPriceOffsetPct(0, 100)).toBe(-75);
    // buy=150, sell=100 => 0.75 * 50 / 100 = +37.5% => +38%
    expect(computeSupplyDemandPriceOffsetPct(150, 100)).toBe(38);
    // buy=100, sell=250 => 0.75 * (-150) / 100 = -112.5% => capped -75%
    expect(computeSupplyDemandPriceOffsetPct(100, 250)).toBe(-75);
    // fixed_price goods always remain 0%
    expect(computeSupplyDemandPriceOffsetPct(200, 0, true)).toBe(0);
  });

  it("computes Pop Needs domestic demand, self-sufficiency, and digestion rates", () => {
    const goodByKey = new Map<string, GoodRecord>([
      ["grain", { key: "grain", cost: 20 }],
      ["clothes", { key: "clothes", cost: 30 }],
      ["furniture", { key: "furniture", cost: 30 }],
    ]);
    const needsSnapshot: NeedsDatasetSnapshot = {
      needs: [
        { key: "popneed_basic_food", default_good_key: "grain", entries: [{ goods_key: "grain", weight: 1 }] },
        { key: "popneed_standard_clothing", default_good_key: "clothes", entries: [{ goods_key: "clothes", weight: 1 }] },
        { key: "popneed_household_items", default_good_key: "furniture", entries: [{ goods_key: "furniture", weight: 1 }] },
      ],
      packages: [
        { level: 15, values: { popneed_basic_food: 160, popneed_standard_clothing: 90, popneed_household_items: 60 } },
        { level: 19, values: { popneed_basic_food: 120, popneed_standard_clothing: 120, popneed_household_items: 90 } },
        { level: 25, values: { popneed_basic_food: 80, popneed_standard_clothing: 150, popneed_household_items: 150 } },
      ],
    };

    const res = computePlannerPopNeedsSummary({
      employmentByPop: [
        { popKey: "laborers", count: 8000, share: 0.8, isHighQualification: false },
        { popKey: "engineers", count: 2000, share: 0.2, isHighQualification: true },
      ],
      goodsBalance: [
        { goodKey: "grain", good: goodByKey.get("grain")!, input: 0, output: 10, net: 10, basePrice: 20, effectivePrice: 20, netValue: 200, isLocal: false, fixedPrice: false, category: "staple" },
        { goodKey: "clothes", good: goodByKey.get("clothes")!, input: 0, output: 20, net: 20, basePrice: 30, effectivePrice: 30, netValue: 600, isLocal: false, fixedPrice: false, category: "staple" },
      ],
      goodByKey,
      needsSnapshot,
      baseWealthLevel: 15,
    });

    expect(res).not.toBeNull();
    expect(res!.workforceTotal).toBe(10000);
    expect(res!.estimatedTotalPop).toBe(40000);
    // lower: 8000*2.5/10000 = 2 packages @ lv15 -> grain spend 320, clothes 180, furniture 120
    // middle: 2000*2.5/10000 = 0.5 packages @ lv19 -> grain spend 60, clothes 60, furniture 45
    // total grain demand = 380 / 20 = 19 units; plan net supply = 10 -> selfSufficiency = 10/19, digestion = 100%
    const grainRow = res!.rows.find((r) => r.goodKey === "grain")!;
    expect(grainRow.demandUnits).toBeCloseTo(19, 3);
    expect(grainRow.selfConsumedUnits).toBeCloseTo(10, 3);
    expect(grainRow.digestionRate).toBe(1);
    expect(grainRow.selfSufficiencyRate).toBeCloseTo(10 / 19, 3);

    // total clothes demand = 240 / 30 = 8 units; plan net supply = 20 -> selfSufficiency = 100%, digestion = 8/20 = 40%
    const clothesRow = res!.rows.find((r) => r.goodKey === "clothes")!;
    expect(clothesRow.demandUnits).toBeCloseTo(8, 3);
    expect(clothesRow.selfSufficiencyRate).toBe(1);
    expect(clothesRow.digestionRate).toBeCloseTo(0.4, 3);
  });
});

describe("Global Reverse Indexes & Cross-Page Workflow Helpers", () => {
  it("indexes producing and consuming buildings + PMs for a good with era metadata", () => {
    const buildings: BuildingRecord[] = [
      {
        key: "building_steel_mill",
        board_group: { key: "industry" },
        production_method_group_keys: ["pmg_steel"],
      },
      {
        key: "building_tooling_workshop",
        board_group: { key: "industry" },
        production_method_group_keys: ["pmg_tools"],
      },
    ];
    const pmGroupByKey = new Map<string, ProductionMethodGroupRecord>([
      ["pmg_steel", { key: "pmg_steel", production_method_keys: ["pm_blister_steel", "pm_bessemer"] }],
      ["pmg_tools", { key: "pmg_tools", production_method_keys: ["pm_steel_tools"] }],
    ]);
    const pmByKey = new Map<string, ProductionMethodRecord>([
      ["pm_blister_steel", { key: "pm_blister_steel", effects: [{ key: "goods_output_steel_add", value: 65 }] }],
      ["pm_bessemer", { key: "pm_bessemer", unlocking_technologies: ["bessemer_process"], effects: [{ key: "goods_output_steel_add", value: 90 }] }],
      ["pm_steel_tools", { key: "pm_steel_tools", unlocking_technologies: ["steelworking"], effects: [{ key: "goods_input_steel_add", value: 20 }] }],
    ]);
    const techByKey = new Map<string, TechnologyRecord>([
      ["bessemer_process", { key: "bessemer_process", era: "era_2" }],
      ["steelworking", { key: "steelworking", era: "era_1" }],
    ]);

    const idx = buildGoodBuildingPmReverseIndex("steel", {
      buildings,
      pmGroupByKey,
      pmByKey,
      techByKey,
    });
    expect(idx.producers).toHaveLength(1);
    expect(idx.producers[0].pms.map((p) => p.pmKey)).toEqual(["pm_blister_steel", "pm_bessemer"]);
    expect(idx.consumers).toHaveLength(1);
    expect(idx.consumers[0].pms[0].amount).toBe(20);
    expect(idx.availableEras).toEqual([0, 1, 2]);
  });

  it("extracts reverse journals, decisions, and company conditions for a technology", () => {
    const journals: JournalEntryRecord[] = [
      { key: "je_railroad_boom", possible_raw: "has_technology_researched = railways" },
      { key: "je_unrelated", possible_raw: "has_technology_researched = steelworking" },
    ];
    const decisions: DecisionRecord[] = [
      { key: "dec_transcontinental", is_shown_raw: "has_technology_researched = railways" },
    ];
    const companies: CompanyRecord[] = [
      { key: "company_rail_req", required_technologies: ["railways"] },
      { key: "company_rail_cond", possible_raw: "has_technology_researched = railways" },
      { key: "company_rail_pg", prestige_goods_trigger_raw: "has_technology_researched = railways" },
    ];

    const assoc = buildTechReverseAssociations("railways", { journals, decisions, companies } as unknown as {
      journalEntries: JournalEntryRecord[];
      decisions: DecisionRecord[];
      companies: CompanyRecord[];
    });
    // Also verify exact property name journalEntries
    const exactAssoc = buildTechReverseAssociations("railways", {
      journalEntries: journals,
      decisions,
      companies,
    });
    expect(assoc.journals).toHaveLength(0);
    expect(exactAssoc.journals.map((j) => j.key)).toEqual(["je_railroad_boom"]);
    expect(exactAssoc.decisions.map((d) => d.key)).toEqual(["dec_transcontinental"]);
    expect(exactAssoc.companies.map((c) => `${c.key}:${c.relation}`)).toEqual([
      "company_rail_req:required",
      "company_rail_cond:condition",
      "company_rail_pg:prestige",
    ]);
  });

  it("aggregates cross-entity modifier sources across laws, amendments, techs, companies, state traits, and character traits", () => {
    const laws: LawRecord[] = [
      { id: "law_public_schools", key: "law_public_schools", group_key: "lawgroup_education_system", modifiers: [{ key: "state_education_access_add", value: 0.1 }] },
    ];
    const lawAmendments: LawAmendmentRecord[] = [
      { id: "amend_literacy", key: "amend_literacy", modifiers: [{ key: "state_education_access_add", value: 0.05 }] },
    ];
    const technologies: TechnologyRecord[] = [
      { key: "dialectics", category: "society", modifiers: [{ key: "state_education_access_add", value: 0.15 }] },
    ];
    const companies: CompanyRecord[] = [
      { key: "company_press", prosperity_modifiers: [{ key: "state_education_access_add", value: 0.05 }] },
    ];
    const stateTraits: StateTraitRecord[] = [
      { key: "state_trait_uni", modifiers: [{ key: "state_education_access_add", value: 0.1 }] },
    ];
    const characterTraits: CharacterTraitRecord[] = [
      { key: "literary", modifiers: { character: [{ key: "state_education_access_add", value: 0.05 }] } },
    ];

    const index = buildModifierReverseIndex(
      { laws, lawAmendments, technologies, companies, stateTraits, characterTraits },
      MOCK_I18N,
      "en",
    );
    const edu = index.find((e) => e.key === "state_education_access_add");
    expect(edu).toBeDefined();
    expect(edu!.totalSources).toBe(6);
    expect(edu!.byKindCounts.law).toBe(1);
    expect(edu!.byKindCounts.amendment).toBe(1);
    expect(edu!.byKindCounts.technology).toBe(1);
    expect(edu!.byKindCounts.company).toBe(1);
    expect(edu!.byKindCounts.state_trait).toBe(1);
    expect(edu!.byKindCounts.character_trait).toBe(1);

    const filtered = filterModifierReverseIndex(index, { query: "dialectics", sourceKind: "technology" });
    expect(filtered).toHaveLength(1);

    // Negative-is-good modifier (e.g. unit_morale_loss_mult -0.15 => positive tone)
    const lossIndex = buildModifierReverseIndex(
      {
        characterTraits: [
          {
            key: "resolute",
            modifiers: {
              command: [{ key: "unit_morale_loss_mult", value: -0.15 }],
            },
          },
        ],
      },
      MOCK_I18N,
      "en",
    );
    expect(lossIndex[0].occurrences[0].tone).toBe("positive");
  });

  it("extracts *.tt, *_tt, concept_*, and custom_tooltip assignment keys from /diff scripts for /loc lookup", () => {
    const script = `
      custom_tooltip = {
        text = ethno_nationalist_leaders.tt
        has_modifier = concept_radicalism
      }
      trigger_else = {
        custom_tooltip = my_special_event_tt
        custom_tooltip = rail_boom_custom_hint
        text = ethno_nationalist_leaders.tt
      }
    `;
    const keys = extractDiffLocKeys(script);
    expect(keys).toEqual([
      "ethno_nationalist_leaders.tt",
      "concept_radicalism",
      "my_special_event_tt",
      "rail_boom_custom_hint",
    ]);
  });

  it("preserves tool route and query parameters when switching between vanilla and /vc/", () => {
    const cur = parseLocationUrl("/zh/building/planner", "?pm=sd&pw=20&pnp=1&gt=15", "", "zh-Hans");
    const vcUrl = buildLibrarySwitchUrl("victorian-century", cur);
    expect(vcUrl).toBe("/zh/vc/building/planner?pm=sd&pw=20&pnp=1&gt=15");
    const backUrl = buildLibrarySwitchUrl(
      "vic3",
      parseLocationUrl("/zh/vc/building/planner", "?pm=sd&pw=20&pnp=1&gt=15", "", "zh-Hans"),
    );
    expect(backUrl).toBe("/zh/building/planner?pm=sd&pw=20&pnp=1&gt=15");
  });
});
