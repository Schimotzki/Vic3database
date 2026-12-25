import { describe, expect, it } from "vitest";
import {
  buildPlannerQueryFromMilitaryGoods,
  buildShipConfigForPreset,
  computeArmyComposition,
  computeAutoInfantryPlan,
  computeAutoScreenPlan,
  computeCombatWidth,
  computeFleetComposition,
  computeLandBattleConditionOdds,
  computeLandConditionExpectedModifiers,
  computeNavalBattleConditionOdds,
  computeNavalConditionExpectedModifiers,
  computeVeterancyDilution,
  decodeArmyComposerQuery,
  decodeFleetComposerQuery,
  encodeArmyComposerQuery,
  encodeFleetComposerQuery,
  resolveMilitaryDefines,
} from "@/core/domain/military-calc";
import type {
  BattleConditionRecord,
  BuildingRecord,
  CharacterTraitRecord,
  CombatUnitGroupRecord,
  CombatUnitTypeRecord,
  CommanderOrderRecord,
  GoodRecord,
  MobilizationOptionRecord,
  NavalBattleConditionRecord,
  ProductionMethodGroupRecord,
  ProductionMethodRecord,
  ShipModificationRecord,
  ShipTypeRecord,
  TechnologyRecord,
  TerrainCombatRecord,
} from "@/core/types";

const sampleShips: ShipTypeRecord[] = [
  {
    key: "ship_type_dreadnought",
    ship_group: "ship_group_capital_ships",
    utility_slot_count: 2,
    modifiers: [
      { key: "ship_hit_points_max_add", value: 12000 },
      { key: "ship_hull_damage_add", value: 450 },
      { key: "ship_crew_damage_add", value: 120 },
      { key: "ship_armor_add", value: 50 },
      { key: "ship_movement_speed_add", value: 6 },
      { key: "ship_screening_add", value: 10 },
      { key: "ship_vulnerability_add", value: 100 },
      { key: "ship_detection_add", value: 20 },
      { key: "ship_visibility_add", value: 60 },
      { key: "ship_blockade_strength_add", value: 1000 },
      { key: "ship_supply_capacity_add", value: 70 },
      { key: "ship_crew_max_add", value: 1200 },
      { key: "ship_carrying_capacity_add", value: 2.5 },
      { key: "ship_marine_capacity_add", value: 1.25 },
      { key: "ship_power_projection_add", value: 500 },
    ],
    construction_goods: [
      { key: "goods_input_steel_add", good_key: "steel", value: 2000 },
      { key: "goods_input_engines_add", good_key: "engines", value: 1000 },
    ],
    materiel_goods: [{ key: "goods_input_coal_add", good_key: "coal", value: 4 }],
    modifications: {
      ship_mod_slot_armor: ["mod_a_light", "mod_a_medium", "mod_a_high"],
      ship_mod_slot_utility_1: ["utility_mod_radar"],
      ship_mod_slot_utility_2: ["utility_mod_sonar"],
    },
  },
  {
    key: "ship_type_destroyer",
    ship_group: "ship_group_torpedo_craft",
    utility_slot_count: 1,
    modifiers: [
      { key: "ship_hit_points_max_add", value: 2200 },
      { key: "ship_hull_damage_add", value: 90 },
      { key: "ship_crew_damage_add", value: 40 },
      { key: "ship_armor_add", value: 12 },
      { key: "ship_movement_speed_add", value: 9 },
      { key: "ship_screening_add", value: 60 },
      { key: "ship_vulnerability_add", value: 20 },
      { key: "ship_detection_add", value: 60 },
      { key: "ship_visibility_add", value: 15 },
      { key: "ship_blockade_strength_add", value: 150 },
      { key: "ship_supply_capacity_add", value: 25 },
      { key: "ship_crew_max_add", value: 250 },
      { key: "ship_power_projection_add", value: 200 },
    ],
    construction_goods: [{ key: "goods_input_steel_add", good_key: "steel", value: 800 }],
    materiel_goods: [{ key: "goods_input_oil_add", good_key: "oil", value: 2 }],
    modifications: {},
  },
  {
    key: "ship_type_supply_ship",
    ship_group: "ship_group_supply_ships",
    modifiers: [{ key: "ship_supply_capacity_add", value: 500 }],
    construction_goods: [
      { key: "goods_input_hardwood_add", good_key: "hardwood", value: 25 },
      { key: "goods_input_fabric_add", good_key: "fabric", value: 25 },
    ],
    materiel_goods: [{ key: "goods_input_grain_add", good_key: "grain", value: 0.25 }],
  },
];

const sampleMods: ShipModificationRecord[] = [
  { key: "mod_a_light", modifiers: [{ key: "ship_armor_add", value: 5 }] },
  { key: "mod_a_medium", modifiers: [{ key: "ship_armor_add", value: 10 }] },
  {
    key: "mod_a_high",
    modifiers: [{ key: "ship_armor_add", value: 25 }],
    unlocking_technologies: [{ key: "tech_era4" }],
  },
  {
    key: "utility_mod_radar",
    is_utility: true,
    modifiers: [{ key: "ship_detection_add", value: 15 }],
    unlocking_technologies: [{ key: "tech_era5" }],
  },
  {
    key: "utility_mod_sonar",
    is_utility: true,
    modifiers: [{ key: "ship_detection_add", value: 10 }],
    unlocking_technologies: [{ key: "tech_era3" }],
  },
];

const byShip = new Map(sampleShips.map((s) => [s.key, s]));
const byShipMod = new Map(sampleMods.map((m) => [m.key, m]));
const byTech = new Map<string, TechnologyRecord>([
  ["tech_era3", { key: "tech_era3", era: "era_3" }],
  ["tech_era4", { key: "tech_era4", era: "era_4" }],
  ["tech_era5", { key: "tech_era5", era: "era_5" }],
]);
const byGood = new Map<string, GoodRecord>([
  ["steel", { key: "steel", cost: 50 }],
  ["engines", { key: "engines", cost: 60 }],
  ["coal", { key: "coal", cost: 30 }],
  ["oil", { key: "oil", cost: 40 }],
  ["small_arms", { key: "small_arms", cost: 60 }],
  ["artillery", { key: "artillery", cost: 70 }],
  ["ammunition", { key: "ammunition", cost: 50 }],
  ["groceries", { key: "groceries", cost: 30 }],
]);

describe("military-calc", () => {
  it("resolves vanilla 1.15.3 defines fallbacks accurately", () => {
    const defs = resolveMilitaryDefines(null);
    expect(defs.organizationSpecialUnitsAdd).toBe(-50);
    expect(defs.coldSupplyCostModerate).toBe(0.33);
    expect(defs.coldSupplyCostSevere).toBe(0.66);
    expect(defs.fleetSpeedModerateColdMult).toBe(-0.5);
    expect(defs.fleetSpeedSevereColdMult).toBe(-0.95);
    expect(defs.survivalRate).toBe(0.66);
  });

  it("computes fleet screening, cold sea 3-tier supply/speed, sailors, carrying/marine capacity, and query roundtrip", () => {
    const maxEra3 = buildShipConfigForPreset(sampleShips[0], "max", byShipMod, byTech, 3);
    expect(maxEra3.slots.ship_mod_slot_armor).toBe("mod_a_medium");
    expect(maxEra3.utilities).toEqual(["utility_mod_sonar"]);

    const maxEra5 = buildShipConfigForPreset(sampleShips[0], "max", byShipMod, byTech, 5);
    expect(maxEra5.slots.ship_mod_slot_armor).toBe("mod_a_high");
    expect(maxEra5.utilities).toEqual(["utility_mod_radar", "utility_mod_sonar"]);

    // Unscreened capital fleet (10 dreadnoughts: screen 100 vs vuln 1000 -> ratio 0.1 < 0.25 critical)
    const exposed = computeFleetComposition(
      {
        entries: [{ id: "e1", shipKey: "ship_type_dreadnought", count: 10, config: { slots: {}, utilities: [] } }],
        coldSeverity: "none",
        supplyFulfillmentPct: 90,
        veterancyLevel: 0,
        prestigeSupplyPct: 0,
        docked: false,
        seaRegionsCount: 1,
      },
      { byShip, byShipMod, byGood },
    );
    expect(exposed.screeningRatio).toBeCloseTo(0.1);
    expect(exposed.screeningStatus).toBe("critical_exposed");
    expect(exposed.supplyStatus).toBe("warning_95");
    expect(exposed.navalAdminLevelsNeeded).toBe(12); // 12000 crew / 1000
    expect(exposed.carryingCapacity).toBeCloseTo(25);
    expect(exposed.marineCapacity).toBeCloseTo(12.5);
    expect(exposed.baseMinSpeed).toBe(6);

    // Balanced fleet in severe cold sea (+66% supply, -95% speed) with 25 destroyers covering screening
    const balancedSevere = computeFleetComposition(
      {
        entries: [
          { id: "e1", shipKey: "ship_type_dreadnought", count: 10, config: { slots: { ship_mod_slot_armor: "mod_a_medium" }, utilities: [] } },
          { id: "e2", shipKey: "ship_type_destroyer", count: 25, config: { slots: {}, utilities: [] } },
        ],
        coldSeverity: "severe",
        supplyFulfillmentPct: 100,
        veterancyLevel: 4,
        prestigeSupplyPct: 100,
        docked: false,
        seaRegionsCount: 2,
      },
      { byShip, byShipMod, byGood },
    );
    expect(balancedSevere.screeningStatus).toBe("safe");
    expect(balancedSevere.screeningRatio).toBeGreaterThanOrEqual(1);
    expect(balancedSevere.baseMinSpeed).toBe(6); // bottlenecked by dreadnought
    expect(balancedSevere.effectiveSpeed).toBeCloseTo(0.3, 2); // 6 * (1 - 0.95)
    expect(balancedSevere.coldSupplyMultiplier).toBeCloseTo(1.66);
    expect(balancedSevere.seaRegionSupplyMultiplier).toBeCloseTo(1.1);
    // Raw supply = 10*70 + 25*25 = 1325; *1.1 = 1457.5; *1.66 = 2419.45 -> ceil(2419.45 / 500) = 5 supply ships
    expect(balancedSevere.supplyShipsRequired).toBe(5);
    expect(balancedSevere.supplyStatus).toBe("ok");

    // URL query roundtrip
    const qs = encodeFleetComposerQuery({
      entries: [
        { id: "e1", shipKey: "ship_type_dreadnought", count: 4, config: maxEra5 },
      ],
      coldSeverity: "moderate",
      supplyFulfillmentPct: 92,
      veterancyLevel: 3,
      prestigeSupplyPct: 50,
      docked: true,
      seaRegionsCount: 3,
    });
    const decoded = decodeFleetComposerQuery(qs, byShip);
    expect(decoded?.coldSeverity).toBe("moderate");
    expect(decoded?.supplyFulfillmentPct).toBe(92);
    expect(decoded?.veterancyLevel).toBe(3);
    expect(decoded?.prestigeSupplyPct).toBe(50);
    expect(decoded?.docked).toBe(true);
    expect(decoded?.seaRegionsCount).toBe(3);
    expect(decoded?.entries?.[0].shipKey).toBe("ship_type_dreadnought");
    expect(decoded?.entries?.[0].count).toBe(4);
    expect(decoded?.entries?.[0].config.utilities).toEqual(["utility_mod_radar", "utility_mod_sonar"]);
  });

  it("computes army 50% infantry redline, mobilization toggles, 1.15 kill/recovery casualties, and peace/war budget", () => {
    const groups: CombatUnitGroupRecord[] = [
      { key: "combat_unit_group_infantry", default_group: true },
      { key: "combat_unit_group_artillery", default_group: false },
      { key: "combat_unit_group_marines", default_group: true },
    ];
    const units: CombatUnitTypeRecord[] = [
      {
        key: "combat_unit_type_trench_infantry",
        group: "combat_unit_group_infantry",
        battle_modifiers: [
          { key: "unit_offense_add", value: 30 },
          { key: "unit_defense_add", value: 40 },
          { key: "unit_naval_invasion_efficiency_mult", value: -0.25 },
        ],
        upkeep_modifiers: [
          { key: "goods_input_small_arms_add", good_key: "small_arms", value: 1 },
          { key: "goods_input_ammunition_add", good_key: "ammunition", value: 1 },
        ],
      },
      {
        key: "combat_unit_type_shrapnel_artillery",
        group: "combat_unit_group_artillery",
        battle_modifiers: [
          { key: "unit_offense_add", value: 70 },
          { key: "unit_defense_add", value: 25 },
          { key: "unit_kill_rate_add", value: 0.3 },
          { key: "unit_naval_invasion_efficiency_mult", value: -0.25 },
        ],
        upkeep_modifiers: [
          { key: "goods_input_artillery_add", good_key: "artillery", value: 2 },
          { key: "goods_input_ammunition_add", good_key: "ammunition", value: 2 },
        ],
      },
      {
        key: "combat_unit_type_mid_tier_marines",
        group: "combat_unit_group_marines",
        battle_modifiers: [
          { key: "unit_offense_add", value: 35 },
          { key: "unit_defense_add", value: 35 },
        ],
        upkeep_modifiers: [{ key: "goods_input_small_arms_add", good_key: "small_arms", value: 1 }],
      },
      {
        key: "combat_unit_type_lancers",
        group: "combat_unit_group_cavalry",
        battle_modifiers: [
          { key: "unit_offense_add", value: 30 },
          { key: "unit_defense_add", value: 20 },
          { key: "unit_occupation_mult", value: 0.3 },
        ],
        upkeep_modifiers: [{ key: "goods_input_grain_add", good_key: "grain", value: 2 }],
      },
    ];
    const mobs: MobilizationOptionRecord[] = [
      {
        key: "mobilization_option_field_hospitals",
        group: "medical",
        can_be_turned_off: true,
        on_activate_while_mobilized_raw: "{ add_organization = { value = organization multiply = -0.2 } }",
        unit_modifiers: [{ key: "unit_recovery_rate_add", value: 0.2 }],
        upkeep_modifiers: [{ key: "goods_input_groceries_add", good_key: "groceries", value: 0.5 }],
      },
    ];
    const byUnitGroup = new Map(groups.map((g) => [g.key, g]));
    const byUnit = new Map(units.map((u) => [u.key, u]));
    const byMob = new Map(mobs.map((m) => [m.key, m]));

    // 40 infantry + 60 artillery -> special ratio 0.6 > 0.5 -> excess 0.1 -> org penalty -5 -> target org 95
    const redline = computeArmyComposition(
      {
        entries: [
          { unitKey: "combat_unit_type_trench_infantry", regularCount: 30, conscriptCount: 10 },
          { unitKey: "combat_unit_type_shrapnel_artillery", regularCount: 50, conscriptCount: 10 },
        ],
        mobilizationKeys: ["mobilization_option_field_hospitals"],
        veterancyLevel: 4,
        prestigeSupplyPct: 100,
        navalInvasionMode: true,
        toggledMidWarKeys: ["mobilization_option_field_hospitals"],
      },
      { byUnit, byUnitGroup, byMob, byGood },
    );

    expect(redline.totalBattalions).toBe(100);
    expect(redline.belowInfantryRedline).toBe(true);
    expect(redline.excessSpecialRatio).toBeCloseTo(0.1);
    expect(redline.organizationPenaltyFromRatio).toBeCloseTo(-5);
    expect(redline.targetOrganization).toBeCloseTo(95);
    expect(redline.avgLandingEfficiencyPenalty).toBeCloseTo(-0.25);
    // Recovery = 0.66 + 0.2 = 0.86 -> KIA 140 / 1000, recovered 860 / 1000
    expect(redline.effectiveRecoveryShare).toBeCloseTo(0.86);
    expect(redline.kiaPer1000Casualties).toBe(140);
    expect(redline.recoveredPer1000Casualties).toBe(860);
    expect(redline.warWeeklyGoodsCost).toBeGreaterThan(redline.peaceWeeklyGoodsCost);
    expect(redline.totalToggleOrgDeltaPct).toBeCloseTo(-20);

    // Cavalry occupation bonus in battle_modifiers is aggregated into occupationMult
    const cavMix = computeArmyComposition(
      {
        entries: [
          { unitKey: "combat_unit_type_trench_infantry", regularCount: 10, conscriptCount: 0 },
          { unitKey: "combat_unit_type_lancers", regularCount: 10, conscriptCount: 0 },
        ],
        mobilizationKeys: [],
        veterancyLevel: 0,
        prestigeSupplyPct: 0,
        navalInvasionMode: false,
        toggledMidWarKeys: [],
      },
      { byUnit, byUnitGroup, byMob, byGood },
    );
    expect(cavMix.occupationMult).toBeCloseTo(0.15);

    // Pure marines have 0 landing penalty & no infantry redline
    const marinesOnly = computeArmyComposition(
      {
        entries: [{ unitKey: "combat_unit_type_mid_tier_marines", regularCount: 20, conscriptCount: 0 }],
        mobilizationKeys: [],
        veterancyLevel: 0,
        prestigeSupplyPct: 0,
        navalInvasionMode: true,
        toggledMidWarKeys: [],
      },
      { byUnit, byUnitGroup, byMob, byGood },
    );
    expect(marinesOnly.belowInfantryRedline).toBe(false);
    expect(marinesOnly.avgLandingEfficiencyPenalty).toBe(0);

    // Query roundtrip
    const qs = encodeArmyComposerQuery({
      entries: [{ unitKey: "combat_unit_type_trench_infantry", regularCount: 50, conscriptCount: 25 }],
      mobilizationKeys: ["mobilization_option_field_hospitals"],
      veterancyLevel: 2,
      prestigeSupplyPct: 80,
      navalInvasionMode: true,
      toggledMidWarKeys: [],
    });
    const decoded = decodeArmyComposerQuery(qs, byUnit, byMob);
    expect(decoded?.entries).toEqual([
      { unitKey: "combat_unit_type_trench_infantry", regularCount: 50, conscriptCount: 25 },
    ]);
    expect(decoded?.mobilizationKeys).toEqual(["mobilization_option_field_hospitals"]);
    expect(decoded?.veterancyLevel).toBe(2);
    expect(decoded?.prestigeSupplyPct).toBe(80);
    expect(decoded?.navalInvasionMode).toBe(true);
  });

  it("computes exact Victoria 3 command_values.txt combat width ranges", () => {
    // Plains (1.5), infra 100 -> (5 + 50)*1.5 = 82.5 -> ceil = 83
    // Own 100, enemy 50 (ratio 2 -> adv max mult = min(3, 1 + 1.5*1) = 2.5), frontLength = 4 -> disp max sub = floor((100-25)/2) = 37
    const res = computeCombatWidth({
      infrastructure: 100,
      terrainCombatWidth: 1.5,
      ownBattalions: 100,
      enemyBattalions: 50,
      frontLength: 4,
      isNavalInvasion: false,
      hasCommander: true,
    });
    expect(res.baseWidthCeil).toBe(83);
    expect(res.dispersionMaxSubtract).toBe(37);
    expect(res.afterDispersionMin).toBe(63);
    expect(res.numericAdvantageMaxMult).toBeCloseTo(2.5);
    expect(res.finalMin).toBe(63);
    expect(res.finalMax).toBe(100); // capped at ownBattalions

    // Mountain (0.4), infra 40 -> (5 + 20)*0.4 = 10; naval invasion disables numeric advantage
    const mtn = computeCombatWidth({
      infrastructure: 40,
      terrainCombatWidth: 0.4,
      ownBattalions: 80,
      enemyBattalions: 10,
      frontLength: 1,
      isNavalInvasion: true,
      hasCommander: true,
    });
    expect(mtn.baseWidthCeil).toBe(10);
    expect(mtn.numericAdvantageMaxMult).toBe(1);
    expect(mtn.finalMax).toBe(10);
  });

  it("computes land and naval battle condition probability percentages summing to 100%", () => {
    const landConds: BattleConditionRecord[] = [
      {
        key: "battle_condition_dug_in",
        side: "defender",
        base_weight: 1,
        modifier_mult_keys: ["character_battle_condition_dug_in_mult"],
      },
      {
        key: "battle_condition_camouflaged",
        side: "defender",
        base_weight: 1,
        trait_label_bonuses: [{ trait: "forest_commander", label: "label_forested", add: 2 }],
      },
      {
        key: "battle_condition_rapid_advance",
        side: "attacker",
        base_weight: 1,
      },
      {
        key: "battle_condition_pursuit",
        side: "both",
        is_instant_switch: true,
        base_weight: 1,
      },
    ];
    const terrain: TerrainCombatRecord = {
      key: "forest",
      combat_width: 0.6,
      labels: ["label_forested"],
    };
    const order: CommanderOrderRecord = {
      key: "defend_dig_in",
      behavior: "defend",
      modifiers: [{ key: "character_battle_condition_dug_in_mult", value: 1 }],
    };
    const trait: CharacterTraitRecord = {
      key: "forest_commander",
      modifiers: {},
    };
    const landOdds = computeLandBattleConditionOdds(landConds, {
      side: "defender",
      terrain,
      order,
      traits: [trait],
    });
    // dug_in = 1 * (1+1) = 2; camouflaged = 1 + 2 = 3; total = 5 -> 60% / 40%
    expect(landOdds.instantSwitch).toHaveLength(1);
    expect(landOdds.totalWeight).toBeCloseTo(5);
    const cam = landOdds.regular.find((r) => r.condition.key === "battle_condition_camouflaged");
    const dug = landOdds.regular.find((r) => r.condition.key === "battle_condition_dug_in");
    const rap = landOdds.regular.find((r) => r.condition.key === "battle_condition_rapid_advance");
    expect(cam?.probabilityPct).toBeCloseTo(60);
    expect(dug?.probabilityPct).toBeCloseTo(40);
    expect(rap?.eligible).toBe(false);

    const navalConds: NavalBattleConditionRecord[] = [
      { key: "naval_condition_calm_waters", base_weight: 1, harvest_bonuses: [{ harvest_condition: "calm_waters", multiply: 10 }] },
      { key: "naval_condition_fog", base_weight: 1, harvest_bonuses: [{ harvest_condition: "fog", multiply: 10 }] },
      { key: "naval_condition_cyclone", base_weight: 0, harvest_bonuses: [{ harvest_condition: "cyclone", add: 15 }] },
    ];
    const navalOdds = computeNavalBattleConditionOdds(navalConds, "cyclone");
    // calm 1, fog 1, cyclone 15 -> total 17
    expect(navalOdds.totalWeight).toBe(17);
    expect(navalOdds.rows[0].condition.key).toBe("naval_condition_cyclone");
    expect(navalOdds.rows[0].probabilityPct).toBeCloseTo((15 / 17) * 100);
  });

  it("maps military goods demand to Industry Planner ?b=...&era=... query cleanly", () => {
    const buildings: BuildingRecord[] = [
      { key: "building_arms_industry", production_method_group_keys: ["pmg_arms"] },
      { key: "building_munition_plant", production_method_group_keys: ["pmg_ammo"] },
      { key: "building_automotive_industry", production_method_group_keys: ["pmg_auto"] },
    ];
    const byPmGroup = new Map<string, ProductionMethodGroupRecord>([
      ["pmg_arms", { key: "pmg_arms", production_method_keys: ["pm_bolt_action"] }],
      ["pmg_ammo", { key: "pmg_ammo", production_method_keys: ["pm_percussion_caps"] }],
      ["pmg_auto", { key: "pmg_auto", production_method_keys: ["pm_automobile_production"] }],
    ]);
    const byPm = new Map<string, ProductionMethodRecord>([
      ["pm_bolt_action", { key: "pm_bolt_action", effects: [{ key: "goods_output_small_arms_add", value: 60 }] }],
      ["pm_percussion_caps", { key: "pm_percussion_caps", effects: [{ key: "goods_output_ammunition_add", value: 50 }] }],
      ["pm_automobile_production", { key: "pm_automobile_production", unlocking_technologies: [{ key: "tech_era4" }], effects: [{ key: "goods_output_automobiles_add", value: 25 }] }],
    ]);

    const mapped = buildPlannerQueryFromMilitaryGoods(
      [
        { goodKey: "small_arms", amount: 150 },
        { goodKey: "ammunition", amount: 90 },
        { goodKey: "automobiles", amount: 35 },
      ],
      { era: 3, buildings, byPmGroup, byPm, byTech },
    );
    expect(mapped.mappedCount).toBe(3);
    expect(mapped.effectiveEra).toBe(4);
    expect(mapped.params.get("era")).toBe("4");
    expect(mapped.params.get("b")).toContain("building_arms_industry:3:pm_bolt_action:0:1");
    expect(mapped.params.get("b")).toContain("building_munition_plant:2:pm_percussion_caps:0:1");
    expect(mapped.params.get("b")).toContain("building_automotive_industry:2:pm_automobile_production:0:1");
  });

  it("computes auto-screen deficit & escort plan, auto-infantry 50% top-up, condition EVs, and veterancy dilution", () => {
    // 1. Auto-screen plan: 10 dreadnoughts (screen 100, vuln 1000 -> deficit 900). Destroyer net = 60 - 20 = 40 -> ceil(900/40) = 23 destroyers.
    const rawFleet = [
      { id: "e1", shipKey: "ship_type_dreadnought", count: 10, config: { slots: {}, utilities: [] } },
    ];
    const fleetBefore = computeFleetComposition(
      {
        entries: rawFleet,
        coldSeverity: "none",
        supplyFulfillmentPct: 100,
        veterancyLevel: 0,
        prestigeSupplyPct: 0,
        docked: false,
        seaRegionsCount: 1,
      },
      { byShip, byShipMod, byGood },
    );
    expect(fleetBefore.screeningDeficit).toBe(900);
    expect(fleetBefore.groupBreakdown.capital).toBe(10);

    const screenPlan = computeAutoScreenPlan(rawFleet, { byShip, byShipMod, byTech, presetEra: 4 });
    expect(screenPlan).not.toBeNull();
    expect(screenPlan!.escortShipKey).toBe("ship_type_destroyer");
    expect(screenPlan!.netScreenPerShip).toBe(40);
    expect(screenPlan!.shipsToAdd).toBe(23);
    const fleetAfter = computeFleetComposition(
      {
        entries: screenPlan!.nextEntries,
        coldSeverity: "none",
        supplyFulfillmentPct: 100,
        veterancyLevel: 0,
        prestigeSupplyPct: 0,
        docked: false,
        seaRegionsCount: 1,
      },
      { byShip, byShipMod, byGood },
    );
    expect(fleetAfter.screeningDeficit).toBe(0);
    expect(fleetAfter.screeningStatus).toBe("safe");

    // 2. Auto-infantry plan: 30 infantry + 50 artillery -> deficit 20 infantry
    const groups: CombatUnitGroupRecord[] = [
      { key: "combat_unit_group_infantry", default_group: true },
      { key: "combat_unit_group_artillery", default_group: false },
    ];
    const units: CombatUnitTypeRecord[] = [
      { key: "combat_unit_type_trench_infantry", group: "combat_unit_group_infantry" },
      { key: "combat_unit_type_shrapnel_artillery", group: "combat_unit_group_artillery" },
    ];
    const byUnitGroup = new Map(groups.map((g) => [g.key, g]));
    const byUnit = new Map(units.map((u) => [u.key, u]));
    const byMob = new Map<string, MobilizationOptionRecord>();

    const armyBefore = computeArmyComposition(
      {
        entries: [
          { unitKey: "combat_unit_type_trench_infantry", regularCount: 30, conscriptCount: 0 },
          { unitKey: "combat_unit_type_shrapnel_artillery", regularCount: 40, conscriptCount: 10 },
        ],
        mobilizationKeys: [],
        veterancyLevel: 0,
        prestigeSupplyPct: 0,
        navalInvasionMode: false,
        toggledMidWarKeys: [],
      },
      { byUnit, byUnitGroup, byMob, byGood },
    );
    expect(armyBefore.infantryDeficitTo50Pct).toBe(20);
    expect(armyBefore.barracksLevelsNeeded).toBe(70);
    expect(armyBefore.conscriptionCentersNeeded).toBe(10);
    expect(armyBefore.totalManpower).toBe(80000);

    const infPlan = computeAutoInfantryPlan(
      [
        { unitKey: "combat_unit_type_trench_infantry", regularCount: 30, conscriptCount: 0 },
        { unitKey: "combat_unit_type_shrapnel_artillery", regularCount: 40, conscriptCount: 10 },
      ],
      { byUnit, byUnitGroup },
    );
    expect(infPlan?.deficit).toBe(20);
    expect(infPlan?.nextEntries[0].regularCount).toBe(50);

    // 3. Expected modifiers (EV)
    const landEv = computeLandConditionExpectedModifiers([
      {
        condition: {
          key: "c1",
          side: "attacker",
          modifiers: [
            { key: "unit_offense_mult", value: 0.2 },
            { key: "battle_casualties_mult", value: -0.1 },
          ],
        },
        eligible: true,
        weight: 6,
        probabilityPct: 60,
        reasons: [],
      },
      {
        condition: {
          key: "c2",
          side: "attacker",
          modifiers: [{ key: "unit_offense_mult", value: -0.1 }],
        },
        eligible: true,
        weight: 4,
        probabilityPct: 40,
        reasons: [],
      },
    ]);
    expect(landEv.offenseMult).toBeCloseTo(0.08);
    expect(landEv.casualtiesMult).toBeCloseTo(-0.06);

    const navalEv = computeNavalConditionExpectedModifiers([
      {
        condition: {
          key: "n1",
          modifiers: [{ key: "ship_accuracy_mult", value: -0.2 }],
          max_hull_damage: 100,
          max_crew_damage: 50,
        },
        weight: 5,
        probabilityPct: 50,
      },
    ]);
    expect(navalEv.accuracyMult).toBeCloseTo(-0.1);
    expect(navalEv.expectedStormHullDmg).toBeCloseTo(50);
    expect(navalEv.expectedStormCrewDmg).toBeCloseTo(25);

    // 4. Veterancy dilution & navy decay
    const armyDil = computeVeterancyDilution({ currentExp: 500, replacementPct: 40, isNavy: false });
    expect(armyDil.beforeLevel).toBe(3); // >= 400
    expect(armyDil.afterExp).toBeCloseTo(300);
    expect(armyDil.afterLevel).toBe(2); // >= 200, < 400
    expect(armyDil.levelDropped).toBe(1);
    expect(armyDil.upgradeWeeks).toBe(4); // 40% / 10%
    expect(armyDil.navyIdleDecayWeeksToDrop).toBeNull();

    const navyDil = computeVeterancyDilution({ currentExp: 900, replacementPct: 50, isNavy: true });
    expect(navyDil.beforeLevel).toBe(4); // >= 800
    expect(navyDil.afterExp).toBeCloseTo(450);
    expect(navyDil.afterLevel).toBe(3); // >= 400
    expect(navyDil.upgradeWeeks).toBe(10); // 50% / 5%
    expect(navyDil.navyIdleDecayWeeksToDrop).toBeGreaterThan(0);
  });
});
