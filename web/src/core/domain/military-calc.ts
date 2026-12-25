/**
 * Pure domain calculation kernel for Victoria 3 Military Phase 2 (1.15.3+).
 * Zero DOM / React dependencies; strictly aligned with vanilla 1.15.3 defines,
 * command_values.txt, battle_conditions, naval_battle_conditions, and static_modifiers.
 */
import {
  MILITARY_SHIP_CORE_SLOTS,
  computeShipEffectiveStats,
  createDefaultShipConfig,
  parseMobilizationPenalties,
  type ShipConfigState,
} from "./military-engine";
import type {
  BattleConditionRecord,
  BuildingRecord,
  CharacterTraitRecord,
  CombatUnitGroupRecord,
  CombatUnitTypeRecord,
  CommanderOrderRecord,
  GoodRecord,
  MilitaryDefinesPayload,
  MilitaryExtendedData,
  MilitaryModifierEntry,
  MobilizationOptionRecord,
  NavalBattleConditionRecord,
  ProductionMethodGroupRecord,
  ProductionMethodRecord,
  ShipModificationRecord,
  ShipTypeRecord,
  ShipVeterancyLevelRecord,
  TechnologyRecord,
  TerrainCombatRecord,
  UnitExperienceLevelRecord,
} from "@/core/types";

/* ───────────────────────── Resolved 1.15.3 Defines ───────────────────────── */

export interface ResolvedMilitaryDefines {
  organizationSpecialUnitsAdd: number;
  organizationSupplyShortageThreshold: number;
  sailorsPerBuildingLevel: number;
  sailorsPerAssignmentSlot: number;
  shipUpkeepToConstructionFactor: number;
  shipMaintenanceToConstructionFactor: number;
  shipUpkeepDockedMult: number;
  shipConstructionModLevelFactor: number;
  fleetSpotBaseChance: number;
  fleetSpotScalingMultiplier: number;
  fleetSupplyReplenishMult: number;
  navalMissionSupplyScaling: number;
  navalMissionBaseMaxSeaRegions: number;
  survivalRate: number;
  dependentsRollMinPct: number;
  dependentsRollMaxPct: number;
  unscreenedDamageVulnDivisor: number;
  targetingScreeningMaxEffect: number;
  priorityShipsExposedThreshold: number;
  coldSupplyCostModerate: number;
  coldSupplyCostSevere: number;
  fleetSpeedModerateColdMult: number;
  fleetSpeedSevereColdMult: number;
  weeklyMaxUnitUpgradesArmy: number;
  weeklyMaxUnitUpgradesFleet: number;
  shipMaxVeterancyExp: number;
  shipVeterancyDecayRate: number;
  shipVeterancyMinDecay: number;
  mobilizationTogglePenaltyMinMob: number;
  mobilizationDiffOrgImpact: number;
  prestigeArmyOffenseMult: number;
  prestigeArmyDefenseMult: number;
  prestigeArmyMoraleRecoveryMult: number;
  prestigeNavyHullDamageMult: number;
  prestigeNavyCrewDamageMult: number;
  prestigeNavyArmorMult: number;
}

function readStaticMod(
  defines: MilitaryDefinesPayload | undefined,
  bucket: string,
  key: string,
  fallback: number,
): number {
  const list = defines?.static_modifiers?.[bucket];
  if (!Array.isArray(list)) return fallback;
  const hit = list.find((m) => m.key === key);
  const val = Number(hit?.value);
  return Number.isFinite(val) ? val : fallback;
}

export function resolveMilitaryDefines(
  ext?: MilitaryExtendedData | null,
): ResolvedMilitaryDefines {
  const d = ext?.defines;
  const nm = d?.NMilitary || {};
  const nb = d?.NBattle || {};
  const ns = d?.NSeasons || {};
  const num = (v: unknown, fb: number) => (typeof v === "number" && Number.isFinite(v) ? v : fb);

  return {
    organizationSpecialUnitsAdd: num(nm.MILITARY_FORMATION_ORGANIZATION_SPECIAL_UNITS_ADD, -50),
    organizationSupplyShortageThreshold: num(nm.MILITARY_FORMATION_ORGANIZATION_SUPPLY_SHORTAGE_EFFECT_THRESHOLD, 0.25),
    sailorsPerBuildingLevel: num(nm.SAILORS_PER_BUILDING_LEVEL, 1000),
    sailorsPerAssignmentSlot: num(nm.SAILORS_PER_ASSIGNMENT_SLOT, 50),
    shipUpkeepToConstructionFactor: num(nm.SHIP_UPKEEP_GOODS_TO_CONSTRUCTION_GOODS_FACTOR, 0.002),
    shipMaintenanceToConstructionFactor: num(nm.SHIP_MAINTENANCE_GOODS_TO_CONSTRUCTION_GOODS_FACTOR, 0.002),
    shipUpkeepDockedMult: num(nm.SHIP_UPKEEP_GOODS_DOCKED_MULT, -0.8),
    shipConstructionModLevelFactor: num(nm.SHIP_CONSTRUCTION_COST_MODIFICATION_LEVEL_FACTOR, 1.05),
    fleetSpotBaseChance: num(nm.FLEET_SPOT_BASE_CHANCE, 0.00005),
    fleetSpotScalingMultiplier: num(nm.FLEET_SPOT_SCALING_MULTIPLIER, 0.01),
    fleetSupplyReplenishMult: num(nm.FLEET_SUPPLY_REPLENISH_SHIP_MULT, 1.1),
    navalMissionSupplyScaling: num(nm.NAVAL_MISSION_SUPPLY_COST_FACTOR_SCALING, 0.1),
    navalMissionBaseMaxSeaRegions: num(nm.NAVAL_MISSION_BASE_MAX_SEA_REGIONS, 2),
    survivalRate: num(nb.SURVIVAL_RATE, 0.66),
    dependentsRollMinPct: num(nb.DEPENDENTS_ROLL_MIN_PERCENT, 0.1),
    dependentsRollMaxPct: num(nb.DEPENDENTS_ROLL_MAX_PERCENT, 0.3),
    unscreenedDamageVulnDivisor: num(nb.UNSCREENED_DAMAGE_VULNERABILITY_DIVISOR, 100),
    targetingScreeningMaxEffect: num(nb.TARGETING_SCREENING_MAX_EFFECT, 0.9),
    priorityShipsExposedThreshold: num(nb.PRIORITY_SHIPS_EXPOSED_FOR_RAIDING_THRESHOLD, 0.25),
    coldSupplyCostModerate: num(ns.COLD_SUPPLY_SHIP_COST_MODERATE_FACTOR, 0.33),
    coldSupplyCostSevere: num(ns.COLD_SUPPLY_SHIP_COST_SEVERE_FACTOR, 0.66),
    fleetSpeedModerateColdMult: num(ns.FLEET_SPEED_MODERATE_COLD_MULT, -0.5),
    fleetSpeedSevereColdMult: num(ns.FLEET_SPEED_SEVERE_COLD_MULT, -0.95),
    weeklyMaxUnitUpgradesArmy: num(nm.MILITARY_FORMATION_WEEKLY_MAX_UNIT_UPGRADES_ARMY, 0.1),
    weeklyMaxUnitUpgradesFleet: num(nm.MILITARY_FORMATION_WEEKLY_MAX_UNIT_UPGRADES_FLEET, 0.05),
    shipMaxVeterancyExp: num(nm.SHIP_MAX_VETERANCY_EXPERIENCE, 1000),
    shipVeterancyDecayRate: num(nm.SHIP_VETERANCY_EXPERIENCE_DECAY_RATE, 0.01),
    shipVeterancyMinDecay: num(nm.SHIP_VETERANCY_EXPERIENCE_MIN_DECAY, 1),
    mobilizationTogglePenaltyMinMob: num(nm.MOBILIZATION_OPTION_TOGGLE_PENALTY_MIN_MOBILIZATION, 0.5),
    mobilizationDiffOrgImpact: num(nm.MOBILIZATION_OPTION_DIFFERENCE_ORGANIZATION_IMPACT, 20),
    prestigeArmyOffenseMult: readStaticMod(d, "prestige_goods_supply_army", "unit_army_offense_mult", 0.15),
    prestigeArmyDefenseMult: readStaticMod(d, "prestige_goods_supply_army", "unit_army_defense_mult", 0.15),
    prestigeArmyMoraleRecoveryMult: readStaticMod(d, "prestige_goods_supply_army", "unit_morale_recovery_mult", 0.25),
    prestigeNavyHullDamageMult: readStaticMod(d, "prestige_goods_supply_navy", "ship_hull_damage_mult", 0.1),
    prestigeNavyCrewDamageMult: readStaticMod(d, "prestige_goods_supply_navy", "ship_crew_damage_mult", 0.1),
    prestigeNavyArmorMult: readStaticMod(d, "prestige_goods_supply_navy", "ship_armor_mult", 0.1),
  };
}

export const DEFAULT_UNIT_EXPERIENCE_LEVELS: readonly UnitExperienceLevelRecord[] = Object.freeze([
  { key: "no_veterancy", level: 0, needed_experience: 0, unit_modifiers: [], name_zh: "新兵蛋子", name_en: "Green" },
  {
    key: "veterancy1",
    level: 1,
    needed_experience: 100,
    unit_modifiers: [
      { key: "unit_offense_mult", value: 0.05, is_percent: true },
      { key: "unit_defense_mult", value: 0.05, is_percent: true },
    ],
    name_zh: "训练初成",
    name_en: "Seasoned",
  },
  {
    key: "veterancy2",
    level: 2,
    needed_experience: 100,
    unit_modifiers: [
      { key: "unit_offense_mult", value: 0.1, is_percent: true },
      { key: "unit_defense_mult", value: 0.1, is_percent: true },
    ],
    name_zh: "常备老兵",
    name_en: "Regular",
  },
  {
    key: "veterancy3",
    level: 3,
    needed_experience: 200,
    unit_modifiers: [
      { key: "unit_offense_mult", value: 0.15, is_percent: true },
      { key: "unit_defense_mult", value: 0.15, is_percent: true },
      { key: "unit_morale_damage_mult", value: 0.25, is_percent: true },
    ],
    name_zh: "百战精锐",
    name_en: "Veteran",
  },
  {
    key: "veterancy4",
    level: 4,
    needed_experience: 400,
    unit_modifiers: [
      { key: "unit_offense_mult", value: 0.25, is_percent: true },
      { key: "unit_defense_mult", value: 0.25, is_percent: true },
      { key: "unit_morale_damage_mult", value: 0.5, is_percent: true },
    ],
    name_zh: "王牌之师",
    name_en: "Elite",
  },
]);

export const DEFAULT_SHIP_VETERANCY_LEVELS: readonly ShipVeterancyLevelRecord[] = Object.freeze([
  { key: "ship_veterancy_none", level: 0, experience_threshold: 0, modifiers: [], name_zh: "新兵蛋子", name_en: "Green" },
  {
    key: "ship_veterancy_1",
    level: 1,
    experience_threshold: 100,
    modifiers: [
      { key: "ship_power_projection_mult", value: 0.05, is_percent: true },
      { key: "ship_accuracy_mult", value: 0.05, is_percent: true },
      { key: "ship_critical_hit_chance_add", value: 0.05, is_percent: true },
    ],
    name_zh: "训练初成",
    name_en: "Seasoned",
  },
  {
    key: "ship_veterancy_2",
    level: 2,
    experience_threshold: 200,
    modifiers: [
      { key: "ship_power_projection_mult", value: 0.1, is_percent: true },
      { key: "ship_accuracy_mult", value: 0.1, is_percent: true },
      { key: "ship_critical_hit_chance_add", value: 0.1, is_percent: true },
    ],
    name_zh: "常备老兵",
    name_en: "Regular",
  },
  {
    key: "ship_veterancy_3",
    level: 3,
    experience_threshold: 400,
    modifiers: [
      { key: "ship_power_projection_mult", value: 0.15, is_percent: true },
      { key: "ship_readiness_gain_mult", value: 0.1, is_percent: true },
      { key: "ship_accuracy_mult", value: 0.15, is_percent: true },
      { key: "ship_critical_hit_chance_add", value: 0.1, is_percent: true },
    ],
    name_zh: "百战精锐",
    name_en: "Veteran",
  },
  {
    key: "ship_veterancy_4",
    level: 4,
    experience_threshold: 800,
    modifiers: [
      { key: "ship_power_projection_mult", value: 0.2, is_percent: true },
      { key: "ship_readiness_gain_mult", value: 0.2, is_percent: true },
      { key: "ship_accuracy_mult", value: 0.25, is_percent: true },
      { key: "ship_critical_hit_chance_add", value: 0.15, is_percent: true },
    ],
    name_zh: "王牌之师",
    name_en: "Elite",
  },
]);

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return Math.max(lo, Math.min(hi, v));
}

function getEraNumber(era?: string | null): number {
  const m = String(era || "").match(/(\d+)/);
  return m ? Number(m[1]) : 1;
}

export function isUnlockedAtEra(
  unlockingTechs: ReadonlyArray<{ key?: string } | string> | undefined,
  byTech: ReadonlyMap<string, TechnologyRecord>,
  maxEra: number,
): boolean {
  if (!unlockingTechs || unlockingTechs.length === 0) return true;
  for (const ref of unlockingTechs) {
    const key = typeof ref === "string" ? ref : ref?.key || "";
    if (!key) continue;
    const tech = byTech.get(key);
    if (tech && getEraNumber(tech.era) > maxEra) return false;
  }
  return true;
}

/* ───────────────────────── 1. Fleet Composer Engine ───────────────────────── */

export type ColdSeaSeverity = "none" | "moderate" | "severe";
export type ShipLoadoutPresetTier = "medium" | "max";

export interface FleetShipEntry {
  id: string;
  shipKey: string;
  count: number;
  config: ShipConfigState;
}

export interface FleetComposerInput {
  entries: FleetShipEntry[];
  coldSeverity: ColdSeaSeverity;
  supplyFulfillmentPct: number; // 0..100
  veterancyLevel: number; // 0..4
  prestigeSupplyPct: number; // 0..100
  docked: boolean;
  seaRegionsCount: number; // >= 1
  priceOffsets?: Record<string, number>;
}

export interface FleetGoodRow {
  goodKey: string;
  amount: number;
  basePrice: number;
  effectivePrice: number;
  priceOffsetPct: number;
  weeklyCost: number;
}

export interface FleetEntryBreakdown {
  id: string;
  shipKey: string;
  count: number;
  hullDamagePerShip: number;
  crewDamagePerShip: number;
  hitPointsPerShip: number;
  armorPerShip: number;
  speed: number;
  screeningPerShip: number;
  vulnerabilityPerShip: number;
  detectionPerShip: number;
  visibilityPerShip: number;
  blockadePerShip: number;
  supplyPerShip: number;
  crewPerShip: number;
  carryingPerShip: number;
  marinePerShip: number;
  powerProjectionPerShip: number;
  isSubmarine: boolean;
  isCapital: boolean;
}

export interface FleetGroupBreakdown {
  capital: number;
  cruiser: number;
  torpedoSub: number;
  transport: number;
  other: number;
}

export interface FleetCompositionResult {
  totalShips: number;
  totalCrew: number;
  navalAdminLevelsNeeded: number;
  assignmentSlotsNeeded: number;
  totalPowerProjection: number;
  totalHullDamage: number;
  totalCrewDamage: number;
  totalHitPoints: number;
  totalBlockadeStrength: number;
  totalScreening: number;
  totalVulnerability: number;
  screeningDeficit: number;
  screeningRatio: number; // totalScreening / totalVulnerability (1 if vuln=0)
  effectiveScreeningCoverage: number; // clamped 0..1
  divertedAttackShare: number; // 0..0.9
  screeningStatus: "safe" | "under_screened" | "critical_exposed";
  maxUnscreenedExtraDamagePct: number;
  groupBreakdown: FleetGroupBreakdown;
  totalDetection: number;
  totalVisibility: number;
  avgDetection: number;
  avgVisibility: number;
  submarineCount: number;
  submarineShare: number;
  spotEnemySubChancePct: number; // estimated per-check spotting chance vs reference sub (vis=10)
  spottedByEnemyChancePct: number; // estimated per-check exposure vs reference patrol (det=30)
  baseMinSpeed: number;
  effectiveSpeed: number;
  coldSpeedPenaltyPct: number;
  slowestShipKey: string;
  carryingCapacity: number;
  marineCapacity: number;
  baseSupplyNeed: number;
  seaRegionSupplyMultiplier: number;
  coldSupplyMultiplier: number;
  effectiveSupplyNeed: number;
  supplyShipCapacity: number;
  supplyShipsRequired: number;
  supplyShipsReplenish: number;
  supplyFulfillmentPct: number;
  supplyStatus: "ok" | "warning_95" | "critical_org";
  constructionGoods: FleetGoodRow[];
  upkeepGoods: FleetGoodRow[];
  totalConstructionCost: number;
  weeklyUpkeepCost: number;
  weeklySupplyShipMaintenanceCost: number;
  entriesBreakdown: FleetEntryBreakdown[];
}

export function buildShipConfigForPreset(
  ship: ShipTypeRecord,
  tier: ShipLoadoutPresetTier,
  byShipMod: ReadonlyMap<string, ShipModificationRecord>,
  byTech: ReadonlyMap<string, TechnologyRecord>,
  maxEra = 5,
): ShipConfigState {
  if (tier === "medium") {
    const base = createDefaultShipConfig(ship);
    // Keep only mods unlocked at maxEra; fall back to earliest unlocked option in slot
    const slots: Record<string, string> = {};
    for (const slotKey of MILITARY_SHIP_CORE_SLOTS) {
      const options = ship.modifications?.[slotKey] || [];
      if (options.length === 0) continue;
      const unlocked = options.filter((mk) =>
        isUnlockedAtEra(byShipMod.get(mk)?.unlocking_technologies, byTech, maxEra),
      );
      const pool = unlocked.length > 0 ? unlocked : options;
      const preferred = base.slots[slotKey];
      if (preferred && pool.includes(preferred)) {
        slots[slotKey] = preferred;
      } else {
        slots[slotKey] = pool[Math.floor((pool.length - 1) / 2)];
      }
    }
    return { slots, utilities: [] };
  }

  // tier === "max": highest unlocked option per core slot + top unlocked utility mods up to slot limit
  const slots: Record<string, string> = {};
  for (const slotKey of MILITARY_SHIP_CORE_SLOTS) {
    const options = ship.modifications?.[slotKey] || [];
    if (options.length === 0) continue;
    const unlocked = options.filter((mk) =>
      isUnlockedAtEra(byShipMod.get(mk)?.unlocking_technologies, byTech, maxEra),
    );
    const pool = unlocked.length > 0 ? unlocked : options;
    const highKey = [...pool].reverse().find((k) => k.endsWith("_high"));
    slots[slotKey] = highKey || pool[pool.length - 1];
  }

  const utilityLimit = Math.max(0, Number(ship.utility_slot_count || 0));
  const utilities: string[] = [];
  if (utilityLimit > 0) {
    const candidateKeys = [
      ...(ship.modifications?.ship_mod_slot_utility_1 || []),
      ...(ship.modifications?.ship_mod_slot_utility_2 || []),
      ...(ship.modifications?.ship_mod_slot_utility_3 || []),
    ];
    const uniqueCandidates = [...new Set(candidateKeys)];
    for (const mk of uniqueCandidates) {
      if (utilities.length >= utilityLimit) break;
      const mod = byShipMod.get(mk);
      if (mod && isUnlockedAtEra(mod.unlocking_technologies, byTech, maxEra)) {
        utilities.push(mk);
      }
    }
  }
  return { slots, utilities };
}

function statFromComputed(
  effectiveModifiers: ReadonlyArray<{ key: string; final_value: number }>,
  extraModifiers: ReadonlyArray<{ key: string; value?: number | null }>,
  key: string,
): number {
  const hit = effectiveModifiers.find((m) => m.key === key);
  if (hit) return Number(hit.final_value || 0);
  const extra = extraModifiers.find((m) => m.key === key);
  return Number(extra?.value || 0);
}

export function computeFleetComposition(
  input: FleetComposerInput,
  ctx: {
    byShip: ReadonlyMap<string, ShipTypeRecord>;
    byShipMod: ReadonlyMap<string, ShipModificationRecord>;
    byGood: ReadonlyMap<string, GoodRecord>;
    militaryExtended?: MilitaryExtendedData | null;
  },
): FleetCompositionResult {
  const defs = resolveMilitaryDefines(ctx.militaryExtended);
  const vetLevels =
    ctx.militaryExtended?.ship_veterancy_levels?.length
      ? ctx.militaryExtended.ship_veterancy_levels
      : DEFAULT_SHIP_VETERANCY_LEVELS;
  const vetLevelIdx = clamp(Math.round(input.veterancyLevel), 0, vetLevels.length - 1);
  const vetRec = vetLevels[vetLevelIdx];
  const vetPowerMult = Number(
    vetRec?.modifiers?.find((m) => m.key === "ship_power_projection_mult")?.value || 0,
  );
  const prestigeRatio = clamp(input.prestigeSupplyPct, 0, 100) / 100;
  const hullPrestigeMult = 1 + defs.prestigeNavyHullDamageMult * prestigeRatio;
  const crewPrestigeMult = 1 + defs.prestigeNavyCrewDamageMult * prestigeRatio;
  const armorPrestigeMult = 1 + defs.prestigeNavyArmorMult * prestigeRatio;

  const supplyShipRec = ctx.byShip.get("ship_type_supply_ship");
  const supplyShipCapacity = Math.max(
    1,
    Number(
      supplyShipRec?.modifiers?.find((m) => m.key === "ship_supply_capacity_add")?.value || 500,
    ),
  );

  let totalShips = 0;
  let totalCrew = 0;
  let totalPowerProjection = 0;
  let totalHullDamage = 0;
  let totalCrewDamage = 0;
  let totalHitPoints = 0;
  let totalBlockadeStrength = 0;
  let totalScreening = 0;
  let totalVulnerability = 0;
  let totalDetection = 0;
  let totalVisibility = 0;
  let submarineCount = 0;
  let carryingCapacity = 0;
  let marineCapacity = 0;
  let rawSupplyNeed = 0;
  let baseMinSpeed = Number.POSITIVE_INFINITY;
  let slowestShipKey = "";
  let maxVulnShip = 0;
  const groupBreakdown: FleetGroupBreakdown = {
    capital: 0,
    cruiser: 0,
    torpedoSub: 0,
    transport: 0,
    other: 0,
  };

  const constructionTotals = new Map<string, number>();
  const upkeepTotals = new Map<string, number>();
  const entriesBreakdown: FleetEntryBreakdown[] = [];

  const dockedMult = input.docked ? Math.max(0, 1 + defs.shipUpkeepDockedMult) : 1;

  for (const entry of input.entries) {
    const count = Math.max(0, Math.floor(Number(entry.count) || 0));
    if (count <= 0) continue;
    const ship = ctx.byShip.get(entry.shipKey);
    if (!ship) continue;

    const computed = computeShipEffectiveStats(ship, entry.config, ctx.byShipMod);
    const getStat = (k: string) =>
      statFromComputed(computed.effectiveModifiers, computed.extraModifiers, k);

    const hullDamagePerShip = getStat("ship_hull_damage_add") * hullPrestigeMult;
    const crewDamagePerShip = getStat("ship_crew_damage_add") * crewPrestigeMult;
    const hitPointsPerShip = getStat("ship_hit_points_max_add");
    const armorPerShip = getStat("ship_armor_add") * armorPrestigeMult;
    const speed = Math.max(0, getStat("ship_movement_speed_add"));
    const screeningPerShip = Math.max(0, getStat("ship_screening_add"));
    const vulnerabilityPerShip = Math.max(0, getStat("ship_vulnerability_add"));
    const detectionPerShip = Math.max(0, getStat("ship_detection_add"));
    const visibilityPerShip = Math.max(0, getStat("ship_visibility_add"));
    const blockadePerShip = Math.max(0, getStat("ship_blockade_strength_add"));
    const supplyPerShip = Math.max(0, getStat("ship_supply_capacity_add"));
    const crewPerShip = Math.max(0, getStat("ship_crew_max_add"));
    const carryingPerShip = Math.max(0, getStat("ship_carrying_capacity_add"));
    const marinePerShip = Math.max(0, getStat("ship_marine_capacity_add"));
    const powerProjectionPerShip = Math.max(0, getStat("ship_power_projection_add")) * (1 + vetPowerMult);
    const isSubmarine = ship.key === "ship_type_submarine" || ship.ai_ship_category === "ai_ship_category_submarines";
    const isCapital = ship.ship_group === "ship_group_capital_ships";
    const isTransport =
      ship.key.includes("troop_ship") || ship.ai_ship_category === "ai_ship_category_troop_ships";

    if (isTransport) groupBreakdown.transport += count;
    else if (isCapital) groupBreakdown.capital += count;
    else if (ship.ship_group === "ship_group_cruisers") groupBreakdown.cruiser += count;
    else if (ship.ship_group === "ship_group_torpedo_craft") groupBreakdown.torpedoSub += count;
    else groupBreakdown.other += count;

    totalShips += count;
    totalCrew += crewPerShip * count;
    totalPowerProjection += powerProjectionPerShip * count;
    totalHullDamage += hullDamagePerShip * count;
    totalCrewDamage += crewDamagePerShip * count;
    totalHitPoints += hitPointsPerShip * count;
    totalBlockadeStrength += blockadePerShip * count;
    totalScreening += screeningPerShip * count;
    totalVulnerability += vulnerabilityPerShip * count;
    totalDetection += detectionPerShip * count;
    totalVisibility += visibilityPerShip * count;
    if (isSubmarine) submarineCount += count;
    carryingCapacity += carryingPerShip * count;
    marineCapacity += marinePerShip * count;
    rawSupplyNeed += supplyPerShip * count;
    if (vulnerabilityPerShip > maxVulnShip) maxVulnShip = vulnerabilityPerShip;

    if (speed > 0 && speed < baseMinSpeed) {
      baseMinSpeed = speed;
      slowestShipKey = ship.key;
    }

    // Construction goods + derived weekly upkeep (construction * 0.002 * dockedMult + materiel_goods * dockedMult)
    for (const g of computed.constructionGoods) {
      const gk = g.good_key || g.key;
      const qty = Math.max(0, Number(g.value || 0)) * count;
      if (qty > 0) {
        constructionTotals.set(gk, (constructionTotals.get(gk) || 0) + qty);
        const upkeepFromConstruction = qty * defs.shipUpkeepToConstructionFactor * dockedMult;
        upkeepTotals.set(gk, (upkeepTotals.get(gk) || 0) + upkeepFromConstruction);
      }
    }
    for (const g of ship.materiel_goods || []) {
      const gk = g.good_key || g.key;
      const qty = Math.max(0, Number(g.value || 0)) * count * dockedMult;
      if (qty > 0) {
        upkeepTotals.set(gk, (upkeepTotals.get(gk) || 0) + qty);
      }
    }
    for (const mod of computed.selectedMods) {
      for (const g of mod.materiel_goods || []) {
        const gk = g.good_key || g.key;
        const qty = Math.max(0, Number(g.value || 0)) * count * dockedMult;
        if (qty > 0) {
          upkeepTotals.set(gk, (upkeepTotals.get(gk) || 0) + qty);
        }
      }
    }

    entriesBreakdown.push({
      id: entry.id,
      shipKey: ship.key,
      count,
      hullDamagePerShip,
      crewDamagePerShip,
      hitPointsPerShip,
      armorPerShip,
      speed,
      screeningPerShip,
      vulnerabilityPerShip,
      detectionPerShip,
      visibilityPerShip,
      blockadePerShip,
      supplyPerShip,
      crewPerShip,
      carryingPerShip,
      marinePerShip,
      powerProjectionPerShip,
      isSubmarine,
      isCapital,
    });
  }

  if (!Number.isFinite(baseMinSpeed)) baseMinSpeed = 0;

  const coldSupplyMultiplier =
    input.coldSeverity === "severe"
      ? 1 + defs.coldSupplyCostSevere
      : input.coldSeverity === "moderate"
        ? 1 + defs.coldSupplyCostModerate
        : 1;
  const coldSpeedMult =
    input.coldSeverity === "severe"
      ? 1 + defs.fleetSpeedSevereColdMult
      : input.coldSeverity === "moderate"
        ? 1 + defs.fleetSpeedModerateColdMult
        : 1;
  const coldSpeedPenaltyPct =
    input.coldSeverity === "severe"
      ? defs.fleetSpeedSevereColdMult * 100
      : input.coldSeverity === "moderate"
        ? defs.fleetSpeedModerateColdMult * 100
        : 0;
  const effectiveSpeed = baseMinSpeed * Math.max(0.01, coldSpeedMult);

  const seaRegions = Math.max(1, Math.floor(Number(input.seaRegionsCount) || 1));
  const seaRegionSupplyMultiplier = 1 + (seaRegions - 1) * defs.navalMissionSupplyScaling;
  const baseSupplyNeed = rawSupplyNeed * seaRegionSupplyMultiplier;
  const effectiveSupplyNeed = input.docked ? 0 : baseSupplyNeed * coldSupplyMultiplier;
  const supplyShipsRequired = effectiveSupplyNeed > 0 ? Math.ceil(effectiveSupplyNeed / supplyShipCapacity) : 0;
  const supplyShipsReplenish =
    effectiveSupplyNeed > 0
      ? Math.ceil((effectiveSupplyNeed * defs.fleetSupplyReplenishMult) / supplyShipCapacity)
      : 0;

  const supplyFulfillmentPct = clamp(Number(input.supplyFulfillmentPct), 0, 100);
  const supplyStatus: FleetCompositionResult["supplyStatus"] =
    supplyFulfillmentPct < defs.organizationSupplyShortageThreshold * 100
      ? "critical_org"
      : supplyFulfillmentPct < 95
        ? "warning_95"
        : "ok";

  const screeningDeficit = Math.max(0, totalVulnerability - totalScreening);
  const screeningRatio =
    totalVulnerability > 0 ? totalScreening / totalVulnerability : totalShips > 0 ? 1 : 0;
  const effectiveScreeningCoverage = clamp(screeningRatio, 0, 1);
  const divertedAttackShare = effectiveScreeningCoverage * defs.targetingScreeningMaxEffect;
  const screeningStatus: FleetCompositionResult["screeningStatus"] =
    totalShips === 0 || screeningRatio >= 1
      ? "safe"
      : screeningRatio < defs.priorityShipsExposedThreshold
        ? "critical_exposed"
        : "under_screened";
  const maxUnscreenedExtraDamagePct =
    totalShips > 0
      ? (maxVulnShip / defs.unscreenedDamageVulnDivisor) * (1 - effectiveScreeningCoverage) * 100
      : 0;

  const avgDetection = totalShips > 0 ? totalDetection / totalShips : 0;
  const avgVisibility = totalShips > 0 ? totalVisibility / totalShips : 0;
  const submarineShare = totalShips > 0 ? submarineCount / totalShips : 0;

  // Per-check spotting estimate based on FLEET_SPOT_BASE_CHANCE * avgDet * targetVis * (1 + ships * 0.01)
  const scaleFactor = 1 + totalShips * defs.fleetSpotScalingMultiplier;
  const spotEnemySubChancePct =
    totalShips > 0 ? clamp(defs.fleetSpotBaseChance * avgDetection * 10 * scaleFactor * 100, 0, 100) : 0;
  const spottedByEnemyChancePct =
    totalShips > 0 ? clamp(defs.fleetSpotBaseChance * 30 * avgVisibility * scaleFactor * 100, 0, 100) : 0;

  const priceOffsets = input.priceOffsets || {};
  const toGoodRows = (map: Map<string, number>): FleetGoodRow[] =>
    [...map.entries()]
      .filter(([, amount]) => amount > 1e-6)
      .map(([goodKey, amount]) => {
        const good = ctx.byGood.get(goodKey);
        const basePrice = Number(good?.cost || 20);
        const rawOff = good?.fixed_price ? 0 : Number(priceOffsets[goodKey] ?? 0);
        const priceOffsetPct = Number.isFinite(rawOff) ? clamp(Math.round(rawOff), -75, 75) : 0;
        const effectivePrice = basePrice * (1 + priceOffsetPct / 100);
        return { goodKey, amount, basePrice, effectivePrice, priceOffsetPct, weeklyCost: amount * effectivePrice };
      })
      .sort((a, b) => b.weeklyCost - a.weeklyCost);

  const constructionGoods = toGoodRows(constructionTotals);
  const upkeepGoods = toGoodRows(upkeepTotals);
  const totalConstructionCost = constructionGoods.reduce((s, r) => s + r.weeklyCost, 0);
  const weeklyUpkeepCost = upkeepGoods.reduce((s, r) => s + r.weeklyCost, 0);
  const weeklySupplyShipMaintenanceCost = supplyShipsRequired * 1; // SUPPLY_SHIP_MAINTENANCE_COST_PER_SHIP = 1

  return {
    totalShips,
    totalCrew,
    navalAdminLevelsNeeded: Math.ceil(totalCrew / defs.sailorsPerBuildingLevel),
    assignmentSlotsNeeded: Math.ceil(totalCrew / defs.sailorsPerAssignmentSlot),
    totalPowerProjection,
    totalHullDamage,
    totalCrewDamage,
    totalHitPoints,
    totalBlockadeStrength,
    totalScreening,
    totalVulnerability,
    screeningDeficit,
    screeningRatio,
    effectiveScreeningCoverage,
    divertedAttackShare,
    screeningStatus,
    maxUnscreenedExtraDamagePct,
    groupBreakdown,
    totalDetection,
    totalVisibility,
    avgDetection,
    avgVisibility,
    submarineCount,
    submarineShare,
    spotEnemySubChancePct,
    spottedByEnemyChancePct,
    baseMinSpeed,
    effectiveSpeed,
    coldSpeedPenaltyPct,
    slowestShipKey,
    carryingCapacity,
    marineCapacity,
    baseSupplyNeed,
    seaRegionSupplyMultiplier,
    coldSupplyMultiplier,
    effectiveSupplyNeed,
    supplyShipCapacity,
    supplyShipsRequired,
    supplyShipsReplenish,
    supplyFulfillmentPct,
    supplyStatus,
    constructionGoods,
    upkeepGoods,
    totalConstructionCost,
    weeklyUpkeepCost,
    weeklySupplyShipMaintenanceCost,
    entriesBreakdown,
  };
}

export interface AutoScreenPlan {
  neededDeficit: number;
  escortShipKey: string;
  netScreenPerShip: number;
  shipsToAdd: number;
  nextEntries: FleetShipEntry[];
}

export function computeAutoScreenPlan(
  entries: ReadonlyArray<FleetShipEntry>,
  ctx: {
    byShip: ReadonlyMap<string, ShipTypeRecord>;
    byShipMod: ReadonlyMap<string, ShipModificationRecord>;
    byTech: ReadonlyMap<string, TechnologyRecord>;
    presetEra?: number;
  },
): AutoScreenPlan | null {
  let totalScreening = 0;
  let totalVulnerability = 0;
  let bestExisting: { idx: number; shipKey: string; net: number } | null = null;

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const count = Math.max(0, Math.floor(Number(entry.count) || 0));
    const ship = ctx.byShip.get(entry.shipKey);
    if (!ship) continue;
    const computed = computeShipEffectiveStats(ship, entry.config, ctx.byShipMod);
    const scr = Math.max(0, statFromComputed(computed.effectiveModifiers, computed.extraModifiers, "ship_screening_add"));
    const vuln = Math.max(0, statFromComputed(computed.effectiveModifiers, computed.extraModifiers, "ship_vulnerability_add"));
    if (count > 0) {
      totalScreening += scr * count;
      totalVulnerability += vuln * count;
    }
    const net = scr - vuln;
    if (net > 0 && (!bestExisting || net > bestExisting.net)) {
      bestExisting = { idx: i, shipKey: ship.key, net };
    }
  }

  const neededDeficit = Math.max(0, totalVulnerability - totalScreening);
  if (neededDeficit <= 0) return null;

  if (bestExisting) {
    const shipsToAdd = Math.ceil(neededDeficit / bestExisting.net);
    const nextEntries = entries.map((e, i) =>
      i === bestExisting!.idx ? { ...e, count: e.count + shipsToAdd } : e,
    );
    return {
      neededDeficit,
      escortShipKey: bestExisting.shipKey,
      netScreenPerShip: bestExisting.net,
      shipsToAdd,
      nextEntries,
    };
  }

  const era = clamp(Math.round(ctx.presetEra ?? 4), 1, 5);
  const eraCandidates =
    era >= 4
      ? [
          "ship_type_destroyer",
          "ship_type_light_cruiser",
          "ship_type_torpedo_boat_destroyer",
          "ship_type_protected_cruiser",
          "ship_type_frigate",
        ]
      : era === 3
        ? [
            "ship_type_torpedo_boat_destroyer",
            "ship_type_protected_cruiser",
            "ship_type_light_cruiser",
            "ship_type_iron_frigate",
            "ship_type_frigate",
          ]
        : ["ship_type_iron_frigate", "ship_type_frigate", "ship_type_protected_cruiser"];

  let chosen: { ship: ShipTypeRecord; config: ShipConfigState; net: number } | null = null;
  for (const key of eraCandidates) {
    const ship = ctx.byShip.get(key);
    if (!ship) continue;
    const config = buildShipConfigForPreset(ship, "medium", ctx.byShipMod, ctx.byTech, era);
    const computed = computeShipEffectiveStats(ship, config, ctx.byShipMod);
    const scr = Math.max(0, statFromComputed(computed.effectiveModifiers, computed.extraModifiers, "ship_screening_add"));
    const vuln = Math.max(0, statFromComputed(computed.effectiveModifiers, computed.extraModifiers, "ship_vulnerability_add"));
    const net = scr - vuln;
    if (net > 0) {
      chosen = { ship, config, net };
      break;
    }
  }

  if (!chosen) {
    for (const ship of ctx.byShip.values()) {
      if (ship.key === "ship_type_supply_ship") continue;
      const config = buildShipConfigForPreset(ship, "medium", ctx.byShipMod, ctx.byTech, era);
      const computed = computeShipEffectiveStats(ship, config, ctx.byShipMod);
      const scr = Math.max(0, statFromComputed(computed.effectiveModifiers, computed.extraModifiers, "ship_screening_add"));
      const vuln = Math.max(0, statFromComputed(computed.effectiveModifiers, computed.extraModifiers, "ship_vulnerability_add"));
      const net = scr - vuln;
      if (net > 0 && (!chosen || net > chosen.net)) {
        chosen = { ship, config, net };
      }
    }
  }

  if (!chosen) return null;
  const shipsToAdd = Math.ceil(neededDeficit / chosen.net);
  const nextEntries: FleetShipEntry[] = [
    ...entries,
    {
      id: `auto_screen_${chosen.ship.key}`,
      shipKey: chosen.ship.key,
      count: shipsToAdd,
      config: chosen.config,
    },
  ];
  return {
    neededDeficit,
    escortShipKey: chosen.ship.key,
    netScreenPerShip: chosen.net,
    shipsToAdd,
    nextEntries,
  };
}

/* ───────────────────────── 2. Army Composer Engine ───────────────────────── */

export interface ArmyUnitEntry {
  unitKey: string;
  regularCount: number;
  conscriptCount: number;
}

export interface ArmyComposerInput {
  entries: ArmyUnitEntry[];
  mobilizationKeys: string[];
  veterancyLevel: number; // 0..4
  prestigeSupplyPct: number; // 0..100
  navalInvasionMode: boolean;
  toggledMidWarKeys: string[];
  priceOffsets?: Record<string, number>;
}

export interface ArmyGoodRow {
  goodKey: string;
  peaceAmount: number;
  warAmount: number;
  basePrice: number;
  effectivePrice: number;
  priceOffsetPct: number;
  peaceWeeklyCost: number;
  warWeeklyCost: number;
}

export interface ArmyTogglePenaltySummary {
  optionKey: string;
  locked: boolean;
  orgDeltaPct: number;
  moraleDeltaPct: number;
}

export interface ArmyCompositionResult {
  totalBattalions: number;
  regularTotal: number;
  conscriptTotal: number;
  conscriptShare: number;
  barracksLevelsNeeded: number;
  conscriptionCentersNeeded: number;
  totalManpower: number;
  infantryCount: number; // infantry + marines (both default_group = yes)
  artilleryCount: number;
  cavalryCount: number;
  marineCount: number;
  infantryShare: number;
  specialUnitsShare: number;
  infantryDeficitTo50Pct: number;
  belowInfantryRedline: boolean;
  excessSpecialRatio: number;
  organizationPenaltyFromRatio: number;
  targetOrganization: number;
  lowOrgCombatPenaltyPct: number;
  avgLandingEfficiencyPenalty: number; // e.g. -0.25 for normal infantry, 0 for pure marines
  effectiveOffenseAvg: number;
  effectiveDefenseAvg: number;
  totalOffensePower: number;
  totalDefensePower: number;
  powerProjection: number;
  moraleDamageMult: number;
  moraleLossMult: number;
  moraleRecoveryMult: number;
  occupationMult: number;
  devastationMult: number;
  supplyConsumptionMult: number;
  // 1.15 Kill rate vs Recovery rate casualty model (per 1,000 casualties)
  avgKillRateAdd: number;
  avgRecoveryRateAdd: number;
  effectiveRecoveryShare: number; // 0.05..0.95
  kiaPer1000Casualties: number;
  recoveredPer1000Casualties: number;
  dependentsMinPer1000: number;
  dependentsMaxPer1000: number;
  enemyLethalityMultiplier: number; // 1 + avgKillRateAdd
  // Mobilization toggle penalties
  togglePenalties: ArmyTogglePenaltySummary[];
  totalToggleOrgDeltaPct: number;
  totalToggleMoraleDeltaPct: number;
  // Goods & budget
  goodsRows: ArmyGoodRow[];
  peaceWeeklyGoodsCost: number;
  warWeeklyGoodsCost: number;
  warExtraGoodsCost: number;
}

function readModifierSum(list: ReadonlyArray<MilitaryModifierEntry> | undefined, key: string): number {
  if (!list) return 0;
  let sum = 0;
  for (const m of list) {
    if (m.key === key) sum += Number(m.value || 0);
  }
  return sum;
}

export function computeArmyComposition(
  input: ArmyComposerInput,
  ctx: {
    byUnit: ReadonlyMap<string, CombatUnitTypeRecord>;
    byUnitGroup: ReadonlyMap<string, CombatUnitGroupRecord>;
    byMob: ReadonlyMap<string, MobilizationOptionRecord>;
    byGood: ReadonlyMap<string, GoodRecord>;
    militaryExtended?: MilitaryExtendedData | null;
  },
): ArmyCompositionResult {
  const defs = resolveMilitaryDefines(ctx.militaryExtended);
  const vetLevels =
    ctx.militaryExtended?.unit_experience_levels?.length
      ? ctx.militaryExtended.unit_experience_levels
      : DEFAULT_UNIT_EXPERIENCE_LEVELS;
  const vetIdx = clamp(Math.round(input.veterancyLevel), 0, vetLevels.length - 1);
  const vetMods = vetLevels[vetIdx]?.unit_modifiers || [];
  const vetOffenseMult = readModifierSum(vetMods, "unit_offense_mult");
  const vetDefenseMult = readModifierSum(vetMods, "unit_defense_mult");
  const vetMoraleDmgMult = readModifierSum(vetMods, "unit_morale_damage_mult");

  const prestigeRatio = clamp(input.prestigeSupplyPct, 0, 100) / 100;
  const prestigeOffMult = defs.prestigeArmyOffenseMult * prestigeRatio;
  const prestigeDefMult = defs.prestigeArmyDefenseMult * prestigeRatio;
  const prestigeMoraleRecMult = defs.prestigeArmyMoraleRecoveryMult * prestigeRatio;

  // Aggregate selected mobilization options
  const activeMobs: MobilizationOptionRecord[] = [];
  const seenMob = new Set<string>();
  for (const mk of input.mobilizationKeys) {
    if (seenMob.has(mk)) continue;
    const rec = ctx.byMob.get(mk);
    if (rec) {
      seenMob.add(mk);
      activeMobs.push(rec);
    }
  }

  let mobOffenseAdd = 0;
  let mobDefenseAdd = 0;
  let mobOffenseMult = 0;
  let mobDefenseMult = 0;
  let mobMoraleDmgMult = 0;
  let mobMoraleLossMult = 0;
  let mobMoraleRecMult = 0;
  let mobKillRateAdd = 0;
  let mobRecoveryRateAdd = 0;
  let mobOccupationMult = 0;
  let mobDevastationMult = 0;
  let mobSupplyMult = 0;

  for (const mob of activeMobs) {
    const um = mob.unit_modifiers || [];
    mobOffenseAdd += readModifierSum(um, "unit_offense_add") + readModifierSum(um, "unit_army_offense_add");
    mobDefenseAdd += readModifierSum(um, "unit_defense_add") + readModifierSum(um, "unit_army_defense_add");
    mobOffenseMult += readModifierSum(um, "unit_offense_mult") + readModifierSum(um, "unit_army_offense_mult");
    mobDefenseMult += readModifierSum(um, "unit_defense_mult") + readModifierSum(um, "unit_army_defense_mult");
    mobMoraleDmgMult += readModifierSum(um, "unit_morale_damage_mult");
    mobMoraleLossMult += readModifierSum(um, "unit_morale_loss_mult");
    mobMoraleRecMult += readModifierSum(um, "unit_morale_recovery_mult");
    mobKillRateAdd += readModifierSum(um, "unit_kill_rate_add");
    mobRecoveryRateAdd += readModifierSum(um, "unit_recovery_rate_add");
    mobOccupationMult += readModifierSum(um, "unit_occupation_mult");
    mobDevastationMult += readModifierSum(um, "unit_devastation_mult");
    mobSupplyMult += readModifierSum(um, "unit_supply_consumption_mult");
  }

  let regularTotal = 0;
  let conscriptTotal = 0;
  let infantryCount = 0;
  let artilleryCount = 0;
  let cavalryCount = 0;
  let marineCount = 0;

  let weightedBaseOffense = 0;
  let weightedBaseDefense = 0;
  let weightedUnitKillRate = 0;
  let weightedUnitRecoveryRate = 0;
  let weightedUnitMoraleDmg = 0;
  let weightedUnitMoraleLoss = 0;
  let weightedUnitOccupation = 0;
  let weightedUnitDevastation = 0;
  let weightedLandingPenalty = 0;

  const peaceGoods = new Map<string, number>();
  const warGoods = new Map<string, number>();

  for (const entry of input.entries) {
    const reg = Math.max(0, Math.floor(Number(entry.regularCount) || 0));
    const con = Math.max(0, Math.floor(Number(entry.conscriptCount) || 0));
    const total = reg + con;
    if (total <= 0) continue;
    const unit = ctx.byUnit.get(entry.unitKey);
    if (!unit) continue;

    regularTotal += reg;
    conscriptTotal += con;

    const grp = ctx.byUnitGroup.get(unit.group);
    const isDefaultInfantry = Boolean(grp?.default_group) || unit.group === "combat_unit_group_infantry" || unit.group === "combat_unit_group_marines";
    if (unit.group === "combat_unit_group_marines") {
      marineCount += total;
      infantryCount += total;
    } else if (isDefaultInfantry) {
      infantryCount += total;
    } else if (unit.group === "combat_unit_group_artillery") {
      artilleryCount += total;
    } else if (unit.group === "combat_unit_group_cavalry") {
      cavalryCount += total;
    }

    const bm = unit.battle_modifiers || [];
    const fm = unit.formation_modifiers || [];
    const baseOff = readModifierSum(bm, "unit_offense_add");
    const baseDef = readModifierSum(bm, "unit_defense_add");
    const unitKill = readModifierSum(bm, "unit_kill_rate_add");
    const unitRec = readModifierSum(bm, "unit_recovery_rate_add");
    const unitMoraleDmg = readModifierSum(bm, "unit_morale_damage_mult");
    const unitMoraleLoss = readModifierSum(bm, "unit_morale_loss_mult");
    const unitOcc = readModifierSum(bm, "unit_occupation_mult") + readModifierSum(fm, "unit_occupation_mult");
    const unitDev = readModifierSum(bm, "unit_devastation_mult");
    const unitLanding = readModifierSum(bm, "unit_naval_invasion_efficiency_mult");

    weightedBaseOffense += baseOff * total;
    weightedBaseDefense += baseDef * total;
    weightedUnitKillRate += unitKill * total;
    weightedUnitRecoveryRate += unitRec * total;
    weightedUnitMoraleDmg += unitMoraleDmg * total;
    weightedUnitMoraleLoss += unitMoraleLoss * total;
    weightedUnitOccupation += unitOcc * total;
    weightedUnitDevastation += unitDev * total;
    weightedLandingPenalty += unitLanding * total;

    for (const g of unit.upkeep_modifiers || []) {
      const gk = g.good_key || g.key;
      const perUnit = Math.max(0, Number(g.value || 0));
      if (perUnit <= 0) continue;
      if (reg > 0) peaceGoods.set(gk, (peaceGoods.get(gk) || 0) + perUnit * reg);
      warGoods.set(gk, (warGoods.get(gk) || 0) + perUnit * total);
    }
  }

  const totalBattalions = regularTotal + conscriptTotal;
  const conscriptShare = totalBattalions > 0 ? conscriptTotal / totalBattalions : 0;

  // Add mobilization option goods (scaled per battalion + unscaled per formation)
  if (totalBattalions > 0) {
    for (const mob of activeMobs) {
      for (const g of mob.upkeep_modifiers || []) {
        const gk = g.good_key || g.key;
        const perUnit = Math.max(0, Number(g.value || 0));
        if (perUnit > 0) {
          warGoods.set(gk, (warGoods.get(gk) || 0) + perUnit * totalBattalions);
        }
      }
      for (const g of mob.upkeep_modifiers_unscaled || []) {
        const gk = g.good_key || g.key;
        const flat = Math.max(0, Number(g.value || 0));
        if (flat > 0) {
          warGoods.set(gk, (warGoods.get(gk) || 0) + flat);
        }
      }
    }
  }

  const infantryShare = totalBattalions > 0 ? infantryCount / totalBattalions : 1;
  const specialUnitsShare = totalBattalions > 0 ? (artilleryCount + cavalryCount) / totalBattalions : 0;
  const infantryDeficitTo50Pct = Math.max(0, artilleryCount + cavalryCount - infantryCount);
  const belowInfantryRedline = totalBattalions > 0 && infantryShare < 0.5;
  const excessSpecialRatio = Math.max(0, specialUnitsShare - 0.5);
  // Target Org = 100 + excessRatio * (-50) (NMilitary.MILITARY_FORMATION_ORGANIZATION_SPECIAL_UNITS_ADD)
  const organizationPenaltyFromRatio = excessSpecialRatio * defs.organizationSpecialUnitsAdd;
  const targetOrganization = clamp(100 + organizationPenaltyFromRatio, 0, 100);
  // low_organization_army scales up to -75% offense/defense as organization drops from 100 to 0
  const lowOrgFraction = (100 - targetOrganization) / 100;
  const lowOrgCombatPenaltyPct = -0.75 * lowOrgFraction;

  const avgBaseOff = totalBattalions > 0 ? weightedBaseOffense / totalBattalions : 0;
  const avgBaseDef = totalBattalions > 0 ? weightedBaseDefense / totalBattalions : 0;
  const avgLandingEfficiencyPenalty = totalBattalions > 0 ? weightedLandingPenalty / totalBattalions : 0;
  const landingMult = input.navalInvasionMode ? avgLandingEfficiencyPenalty : 0;

  const totalOffMult = Math.max(0.05, 1 + vetOffenseMult + prestigeOffMult + mobOffenseMult + lowOrgCombatPenaltyPct + landingMult);
  const totalDefMult = Math.max(0.05, 1 + vetDefenseMult + prestigeDefMult + mobDefenseMult + lowOrgCombatPenaltyPct);

  const effectiveOffenseAvg = totalBattalions > 0 ? Math.max(1, (avgBaseOff + mobOffenseAdd) * totalOffMult) : 0;
  const effectiveDefenseAvg = totalBattalions > 0 ? Math.max(1, (avgBaseDef + mobDefenseAdd) * totalDefMult) : 0;
  const totalOffensePower = effectiveOffenseAvg * totalBattalions;
  const totalDefensePower = effectiveDefenseAvg * totalBattalions;
  const powerProjection = ((effectiveOffenseAvg + effectiveDefenseAvg) / 2) * totalBattalions;

  const avgKillRateAdd =
    (totalBattalions > 0 ? weightedUnitKillRate / totalBattalions : 0) + mobKillRateAdd;
  const avgRecoveryRateAdd =
    (totalBattalions > 0 ? weightedUnitRecoveryRate / totalBattalions : 0) + mobRecoveryRateAdd;
  const effectiveRecoveryShare = clamp(defs.survivalRate + avgRecoveryRateAdd, 0.05, 0.95);
  const kiaPer1000Casualties = Math.round(1000 * (1 - effectiveRecoveryShare));
  const recoveredPer1000Casualties = 1000 - kiaPer1000Casualties;
  const dependentsMinPer1000 = Math.round(kiaPer1000Casualties * defs.dependentsRollMinPct);
  const dependentsMaxPer1000 = Math.round(kiaPer1000Casualties * defs.dependentsRollMaxPct);
  const enemyLethalityMultiplier = Math.max(0.1, 1 + avgKillRateAdd);

  // Mid-war toggle penalties
  const togglePenalties: ArmyTogglePenaltySummary[] = [];
  let totalToggleOrgDeltaPct = 0;
  let totalToggleMoraleDeltaPct = 0;
  for (const mk of input.toggledMidWarKeys) {
    const mob = ctx.byMob.get(mk);
    if (!mob) continue;
    const locked = mob.can_be_turned_off === false;
    const parsed = parseMobilizationPenalties(mob);
    let orgDelta = 0;
    let moraleDelta = 0;
    const first = parsed[0];
    if (first) {
      for (const eff of first.effects) {
        if (eff.stat === "organization") orgDelta += eff.pct;
        if (eff.stat === "morale") moraleDelta += eff.pct;
      }
    }
    togglePenalties.push({ optionKey: mk, locked, orgDeltaPct: orgDelta, moraleDeltaPct: moraleDelta });
    totalToggleOrgDeltaPct += orgDelta;
    totalToggleMoraleDeltaPct += moraleDelta;
  }

  const priceOffsets = input.priceOffsets || {};
  const allGoodKeys = new Set([...peaceGoods.keys(), ...warGoods.keys()]);
  const goodsRows: ArmyGoodRow[] = [...allGoodKeys]
    .map((goodKey) => {
      const peaceAmount = peaceGoods.get(goodKey) || 0;
      const warAmount = warGoods.get(goodKey) || 0;
      const good = ctx.byGood.get(goodKey);
      const basePrice = Number(good?.cost || 20);
      const rawOff = good?.fixed_price ? 0 : Number(priceOffsets[goodKey] ?? 0);
      const priceOffsetPct = Number.isFinite(rawOff) ? clamp(Math.round(rawOff), -75, 75) : 0;
      const effectivePrice = basePrice * (1 + priceOffsetPct / 100);
      return {
        goodKey,
        peaceAmount,
        warAmount,
        basePrice,
        effectivePrice,
        priceOffsetPct,
        peaceWeeklyCost: peaceAmount * effectivePrice,
        warWeeklyCost: warAmount * effectivePrice,
      };
    })
    .filter((r) => r.peaceAmount > 1e-6 || r.warAmount > 1e-6)
    .sort((a, b) => b.warWeeklyCost - a.warWeeklyCost);

  const peaceWeeklyGoodsCost = goodsRows.reduce((s, r) => s + r.peaceWeeklyCost, 0);
  const warWeeklyGoodsCost = goodsRows.reduce((s, r) => s + r.warWeeklyCost, 0);

  return {
    totalBattalions,
    regularTotal,
    conscriptTotal,
    conscriptShare,
    barracksLevelsNeeded: regularTotal,
    conscriptionCentersNeeded: conscriptTotal,
    totalManpower: totalBattalions * 1000,
    infantryCount,
    artilleryCount,
    cavalryCount,
    marineCount,
    infantryShare,
    specialUnitsShare,
    infantryDeficitTo50Pct,
    belowInfantryRedline,
    excessSpecialRatio,
    organizationPenaltyFromRatio,
    targetOrganization,
    lowOrgCombatPenaltyPct,
    avgLandingEfficiencyPenalty,
    effectiveOffenseAvg,
    effectiveDefenseAvg,
    totalOffensePower,
    totalDefensePower,
    powerProjection,
    moraleDamageMult: (totalBattalions > 0 ? weightedUnitMoraleDmg / totalBattalions : 0) + mobMoraleDmgMult + vetMoraleDmgMult,
    moraleLossMult: (totalBattalions > 0 ? weightedUnitMoraleLoss / totalBattalions : 0) + mobMoraleLossMult,
    moraleRecoveryMult: prestigeMoraleRecMult + mobMoraleRecMult - lowOrgFraction,
    occupationMult: (totalBattalions > 0 ? weightedUnitOccupation / totalBattalions : 0) + mobOccupationMult,
    devastationMult: (totalBattalions > 0 ? weightedUnitDevastation / totalBattalions : 0) + mobDevastationMult,
    supplyConsumptionMult: mobSupplyMult,
    avgKillRateAdd,
    avgRecoveryRateAdd,
    effectiveRecoveryShare,
    kiaPer1000Casualties,
    recoveredPer1000Casualties,
    dependentsMinPer1000,
    dependentsMaxPer1000,
    enemyLethalityMultiplier,
    togglePenalties,
    totalToggleOrgDeltaPct,
    totalToggleMoraleDeltaPct,
    goodsRows,
    peaceWeeklyGoodsCost,
    warWeeklyGoodsCost,
    warExtraGoodsCost: warWeeklyGoodsCost - peaceWeeklyGoodsCost,
  };
}

export interface AutoInfantryPlan {
  deficit: number;
  unitKey: string;
  nextEntries: ArmyUnitEntry[];
}

export function computeAutoInfantryPlan(
  entries: ReadonlyArray<ArmyUnitEntry>,
  ctx: {
    byUnit: ReadonlyMap<string, CombatUnitTypeRecord>;
    byUnitGroup: ReadonlyMap<string, CombatUnitGroupRecord>;
  },
): AutoInfantryPlan | null {
  let infantryCount = 0;
  let specialCount = 0;
  let existingInfIdx = -1;
  let existingMarineIdx = -1;

  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i];
    const total = Math.max(0, Math.floor(e.regularCount || 0)) + Math.max(0, Math.floor(e.conscriptCount || 0));
    const unit = ctx.byUnit.get(e.unitKey);
    if (!unit) continue;
    const grp = ctx.byUnitGroup.get(unit.group);
    const isMarine = unit.group === "combat_unit_group_marines";
    const isInf =
      Boolean(grp?.default_group) ||
      unit.group === "combat_unit_group_infantry" ||
      isMarine;
    if (isInf) {
      infantryCount += total;
      if (!isMarine && existingInfIdx < 0) existingInfIdx = i;
      if (isMarine && existingMarineIdx < 0) existingMarineIdx = i;
    } else if (
      unit.group === "combat_unit_group_artillery" ||
      unit.group === "combat_unit_group_cavalry"
    ) {
      specialCount += total;
    }
  }

  const deficit = Math.max(0, specialCount - infantryCount);
  if (deficit <= 0) return null;

  const targetIdx = existingInfIdx >= 0 ? existingInfIdx : existingMarineIdx;
  if (targetIdx >= 0) {
    const unitKey = entries[targetIdx].unitKey;
    const nextEntries = entries.map((e, i) =>
      i === targetIdx ? { ...e, regularCount: e.regularCount + deficit } : e,
    );
    return { deficit, unitKey, nextEntries };
  }

  const preferredKeys = [
    "combat_unit_type_trench_infantry",
    "combat_unit_type_skirmish_infantry",
    "combat_unit_type_line_infantry",
    "combat_unit_type_squad_infantry",
    "combat_unit_type_irregular_infantry",
  ];
  let fallbackKey = preferredKeys.find((k) => ctx.byUnit.has(k)) || "";
  if (!fallbackKey) {
    for (const u of ctx.byUnit.values()) {
      const grp = ctx.byUnitGroup.get(u.group);
      if (grp?.default_group || u.group === "combat_unit_group_infantry") {
        fallbackKey = u.key;
        break;
      }
    }
  }
  if (!fallbackKey) return null;

  return {
    deficit,
    unitKey: fallbackKey,
    nextEntries: [...entries, { unitKey: fallbackKey, regularCount: deficit, conscriptCount: 0 }],
  };
}

/* ───────────────────────── 3. Combat Width Formula (command_values.txt) ───────────────────────── */

export interface CombatWidthInput {
  infrastructure: number;
  terrainCombatWidth: number;
  ownBattalions: number;
  enemyBattalions: number;
  frontLength: number;
  isNavalInvasion: boolean;
  hasCommander: boolean;
  extraCombatWidthMult?: number; // e.g. 0, -0.5
}

export interface CombatWidthResult {
  rawForceLimit: number;
  baseWidthCeil: number;
  dispersionMaxSubtract: number;
  afterDispersionMin: number;
  afterDispersionMax: number;
  cappedMin: number;
  cappedMax: number;
  numericAdvantageMaxMult: number;
  finalMin: number;
  finalMax: number;
}

export function computeCombatWidth(input: CombatWidthInput): CombatWidthResult {
  const infra = Math.max(0, Number(input.infrastructure) || 0);
  const terrainMult = Math.max(0.1, Number(input.terrainCombatWidth) || 1);
  const own = Math.max(1, Math.floor(Number(input.ownBattalions) || 1));
  const enemy = Math.max(0, Math.floor(Number(input.enemyBattalions) || 0));
  const frontLen = Math.max(1, Math.floor(Number(input.frontLength) || 1));
  const extraMult = 1 + (Number(input.extraCombatWidthMult) || 0);

  // province_terrain_infrastructure_force_limit = (5 + infra / 2) * terrain.combat_width
  const rawForceLimit = (5 + infra / 2) * terrainMult;
  const baseWidthCeil = Math.ceil(rawForceLimit);

  // BATTLE_SIZE_CONCENTRATION_ACROSS_LENGTH_OF_FRONT: floor(range[0, (N - N/L) / 2])
  const dispersionMaxSubtract = Math.floor((own - own / frontLen) / 2);
  const afterDispersionMin = Math.max(1, own - dispersionMaxSubtract);
  const afterDispersionMax = own;

  // Cap to province_terrain_infrastructure_force_limit (ceiling)
  const cappedMin = Math.min(afterDispersionMin, baseWidthCeil);
  const cappedMax = Math.min(afterDispersionMax, baseWidthCeil);

  // BATTLE_SIZE_NUMERIC_ADVANTAGE: min(3, 1 + 1.5 * (own / enemy - 1)) when land battle, has commander, own > enemy > 0
  let numericAdvantageMaxMult = 1;
  if (!input.isNavalInvasion && input.hasCommander && enemy > 0 && own > enemy) {
    numericAdvantageMaxMult = Math.min(3, 1 + 1.5 * (own / enemy - 1));
  }

  const withAdvMin = cappedMin; // fixed_range min = 1
  const withAdvMax = Math.ceil(cappedMax * numericAdvantageMaxMult);

  const finalMin = clamp(Math.floor(withAdvMin * Math.max(0.1, extraMult)), 1, own);
  const finalMax = clamp(Math.ceil(withAdvMax * Math.max(0.1, extraMult)), finalMin, own);

  return {
    rawForceLimit,
    baseWidthCeil,
    dispersionMaxSubtract,
    afterDispersionMin,
    afterDispersionMax,
    cappedMin,
    cappedMax,
    numericAdvantageMaxMult,
    finalMin,
    finalMax,
  };
}

/* ───────────────────────── 4. Battle Condition Odds Engine ───────────────────────── */

export interface LandConditionOddsInput {
  side: "attacker" | "defender";
  terrain: TerrainCombatRecord | null;
  order: CommanderOrderRecord | null;
  traits: ReadonlyArray<CharacterTraitRecord>;
  isGuerillaWar?: boolean;
}

export interface BattleConditionReason {
  kind: "terrain" | "label" | "trait" | "modifier";
  key: string;
  delta: number;
  isPercent?: boolean;
}

export interface BattleConditionOddsRow {
  condition: BattleConditionRecord;
  eligible: boolean;
  weight: number;
  probabilityPct: number;
  reasons: BattleConditionReason[];
}

export function computeLandBattleConditionOdds(
  conditions: ReadonlyArray<BattleConditionRecord>,
  input: LandConditionOddsInput,
): {
  regular: BattleConditionOddsRow[];
  instantSwitch: BattleConditionRecord[];
  totalWeight: number;
} {
  const instantSwitch = conditions.filter((c) => c.is_instant_switch);
  const isGuerilla = Boolean(input.isGuerillaWar);

  // Collect character_battle_condition_*_mult from order + selected traits
  const multSums = new Map<string, number>();
  const addMods = (mods?: ReadonlyArray<{ key: string; value?: number | null }>) => {
    for (const m of mods || []) {
      if (m.key.startsWith("character_battle_condition_") && m.key.endsWith("_mult")) {
        multSums.set(m.key, (multSums.get(m.key) || 0) + Number(m.value || 0));
      }
    }
  };
  addMods(input.order?.modifiers);
  for (const tr of input.traits) {
    addMods(tr.modifiers?.command || tr.modifiers?.command_modifier);
    addMods(tr.modifiers?.character || tr.modifiers?.character_modifier);
  }

  const traitSet = new Set(input.traits.map((t) => t.key));
  const terrainKey = input.terrain?.key || "";
  const terrainLabels = new Set(input.terrain?.labels || []);
  // Vanilla mud condition checks `farmlands` alias while terrain keys are farmland_rye/rice/millet
  const isFarmland = terrainKey.startsWith("farmland_") || terrainKey === "farmlands";

  const rows: BattleConditionOddsRow[] = [];
  let totalWeight = 0;

  for (const cond of conditions) {
    if (cond.is_instant_switch) continue;
    if (Boolean(cond.is_guerilla) !== isGuerilla) continue;

    const sideEligible =
      cond.side === "both" ||
      (cond.side === "attacker" && input.side === "attacker") ||
      (cond.side === "defender" && input.side === "defender");

    if (!sideEligible) {
      rows.push({ condition: cond, eligible: false, weight: 0, probabilityPct: 0, reasons: [] });
      continue;
    }

    let w = Number(cond.base_weight ?? 1);
    const reasons: BattleConditionReason[] = [];

    for (const tb of cond.terrain_bonuses || []) {
      if (tb.terrain === terrainKey || (tb.terrain === "farmlands" && isFarmland)) {
        w += tb.add;
        reasons.push({ kind: "terrain", key: tb.terrain, delta: tb.add });
      }
    }
    for (const lb of cond.label_bonuses || []) {
      if (terrainLabels.has(lb.label)) {
        w += lb.add;
        reasons.push({ kind: "label", key: lb.label, delta: lb.add });
      }
    }
    for (const tlb of cond.trait_label_bonuses || []) {
      if (traitSet.has(tlb.trait) && terrainLabels.has(tlb.label)) {
        w += tlb.add;
        reasons.push({ kind: "trait", key: tlb.trait, delta: tlb.add });
      }
    }

    let multDelta = 0;
    for (const mk of cond.modifier_mult_keys || []) {
      const d = multSums.get(mk) || 0;
      if (d !== 0) {
        multDelta += d;
        reasons.push({ kind: "modifier", key: mk, delta: Math.round(d * 100), isPercent: true });
      }
    }
    const finalWeight = Math.max(0, w * Math.max(0, 1 + multDelta));
    totalWeight += finalWeight;
    rows.push({ condition: cond, eligible: true, weight: finalWeight, probabilityPct: 0, reasons });
  }

  for (const r of rows) {
    if (r.eligible && totalWeight > 0) {
      r.probabilityPct = (r.weight / totalWeight) * 100;
    }
  }

  rows.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    if (b.probabilityPct !== a.probabilityPct) return b.probabilityPct - a.probabilityPct;
    return (a.condition.order || 0) - (b.condition.order || 0);
  });

  return { regular: rows, instantSwitch, totalWeight };
}

export interface NavalConditionOddsRow {
  condition: NavalBattleConditionRecord;
  weight: number;
  probabilityPct: number;
}

export function computeNavalBattleConditionOdds(
  conditions: ReadonlyArray<NavalBattleConditionRecord>,
  activeSeaHarvestCondition: string,
): { rows: NavalConditionOddsRow[]; totalWeight: number } {
  let totalWeight = 0;
  const rows: NavalConditionOddsRow[] = conditions.map((cond) => {
    let w = Number(cond.base_weight ?? 1);
    for (const hb of cond.harvest_bonuses || []) {
      if (hb.harvest_condition === activeSeaHarvestCondition) {
        if (typeof hb.multiply === "number") w *= hb.multiply;
        if (typeof hb.add === "number") w += hb.add;
      }
    }
    w = Math.max(0, w);
    totalWeight += w;
    return { condition: cond, weight: w, probabilityPct: 0 };
  });

  for (const r of rows) {
    r.probabilityPct = totalWeight > 0 ? (r.weight / totalWeight) * 100 : 0;
  }
  rows.sort((a, b) => b.probabilityPct - a.probabilityPct);
  return { rows, totalWeight };
}

/* ───────────────────────── 4b. Expected Condition Modifiers (EV) & Veterancy Dilution ───────────────────────── */

export interface LandConditionExpectedModifiers {
  offenseMult: number;
  defenseMult: number;
  moraleDamageMult: number;
  moraleLossMult: number;
  casualtiesMult: number;
  killRateAdd: number;
  provincesCapturedMult: number;
}

export function computeLandConditionExpectedModifiers(
  rows: ReadonlyArray<BattleConditionOddsRow>,
): LandConditionExpectedModifiers {
  const out: LandConditionExpectedModifiers = {
    offenseMult: 0,
    defenseMult: 0,
    moraleDamageMult: 0,
    moraleLossMult: 0,
    casualtiesMult: 0,
    killRateAdd: 0,
    provincesCapturedMult: 0,
  };
  for (const row of rows) {
    if (!row.eligible || row.probabilityPct <= 0) continue;
    const p = row.probabilityPct / 100;
    for (const m of row.condition.modifiers || []) {
      const v = Number(m.value || 0);
      if (!Number.isFinite(v) || v === 0) continue;
      if (m.key === "unit_offense_mult" || m.key === "unit_army_offense_mult") out.offenseMult += v * p;
      else if (m.key === "unit_defense_mult" || m.key === "unit_army_defense_mult") out.defenseMult += v * p;
      else if (m.key === "unit_morale_damage_mult") out.moraleDamageMult += v * p;
      else if (m.key === "unit_morale_loss_mult") out.moraleLossMult += v * p;
      else if (m.key === "battle_casualties_mult") out.casualtiesMult += v * p;
      else if (m.key === "unit_kill_rate_add") out.killRateAdd += v * p;
      else if (m.key === "unit_provinces_captured_mult") out.provincesCapturedMult += v * p;
    }
  }
  return out;
}

export interface NavalConditionExpectedModifiers {
  accuracyMult: number;
  speedMult: number;
  screeningMult: number;
  readinessGainMult: number;
  expectedStormHullDmg: number;
  expectedStormCrewDmg: number;
}

export function computeNavalConditionExpectedModifiers(
  rows: ReadonlyArray<NavalConditionOddsRow>,
): NavalConditionExpectedModifiers {
  const out: NavalConditionExpectedModifiers = {
    accuracyMult: 0,
    speedMult: 0,
    screeningMult: 0,
    readinessGainMult: 0,
    expectedStormHullDmg: 0,
    expectedStormCrewDmg: 0,
  };
  for (const row of rows) {
    if (row.probabilityPct <= 0) continue;
    const p = row.probabilityPct / 100;
    for (const m of row.condition.modifiers || []) {
      const v = Number(m.value || 0);
      if (!Number.isFinite(v) || v === 0) continue;
      if (m.key === "ship_accuracy_mult") out.accuracyMult += v * p;
      else if (m.key === "ship_movement_speed_mult") out.speedMult += v * p;
      else if (m.key === "ship_screening_mult") out.screeningMult += v * p;
      else if (m.key === "ship_readiness_gain_mult") out.readinessGainMult += v * p;
    }
    if (row.condition.max_hull_damage) out.expectedStormHullDmg += Number(row.condition.max_hull_damage) * p;
    if (row.condition.max_crew_damage) out.expectedStormCrewDmg += Number(row.condition.max_crew_damage) * p;
  }
  return out;
}

export interface VeterancyDilutionInput {
  currentExp: number;
  replacementPct: number; // 0..100
  isNavy: boolean;
  defines?: ResolvedMilitaryDefines;
  armyLevels?: ReadonlyArray<UnitExperienceLevelRecord>;
  navyLevels?: ReadonlyArray<ShipVeterancyLevelRecord>;
}

export interface VeterancyDilutionResult {
  maxExp: number;
  beforeExp: number;
  afterExp: number;
  beforeLevel: number;
  afterLevel: number;
  levelDropped: number;
  upgradeWeeks: number;
  navyIdleDecayWeeksToDrop: number | null;
}

export function computeVeterancyDilution(input: VeterancyDilutionInput): VeterancyDilutionResult {
  const defs = input.defines || resolveMilitaryDefines(null);
  const thresholds: number[] = [];
  if (input.isNavy) {
    const list = input.navyLevels?.length ? input.navyLevels : DEFAULT_SHIP_VETERANCY_LEVELS;
    for (const lv of list) thresholds.push(Math.max(0, Number(lv.experience_threshold || 0)));
  } else {
    const list = input.armyLevels?.length ? input.armyLevels : DEFAULT_UNIT_EXPERIENCE_LEVELS;
    let cum = 0;
    for (const lv of list) {
      cum += Math.max(0, Number(lv.needed_experience || 0));
      thresholds.push(cum);
    }
  }

  const maxThreshold = thresholds.length ? thresholds[thresholds.length - 1] : 800;
  const maxExp = input.isNavy ? Math.max(defs.shipMaxVeterancyExp, maxThreshold) : Math.max(800, maxThreshold);
  const beforeExp = clamp(Number(input.currentExp) || 0, 0, maxExp);
  const repPct = clamp(Number(input.replacementPct) || 0, 0, 100);
  const afterExp = Math.max(0, beforeExp * (1 - repPct / 100));

  const levelOf = (xp: number): number => {
    let lv = 0;
    for (let i = 0; i < thresholds.length; i += 1) {
      if (xp + 1e-6 >= thresholds[i]) lv = i;
    }
    return lv;
  };

  const beforeLevel = levelOf(beforeExp);
  const afterLevel = levelOf(afterExp);
  const weeklyRate = input.isNavy ? defs.weeklyMaxUnitUpgradesFleet : defs.weeklyMaxUnitUpgradesArmy;
  const upgradeWeeks = repPct > 0 && weeklyRate > 0 ? Math.ceil((repPct / 100) / weeklyRate) : 0;

  let navyIdleDecayWeeksToDrop: number | null = null;
  if (input.isNavy && beforeLevel > 0) {
    const floorThreshold = thresholds[beforeLevel] ?? 0;
    let exp = beforeExp;
    let weeks = 0;
    while (exp >= floorThreshold && weeks < 500) {
      const loss = Math.max(defs.shipVeterancyMinDecay, exp * defs.shipVeterancyDecayRate);
      exp = Math.max(0, exp - loss);
      weeks += 1;
    }
    navyIdleDecayWeeksToDrop = weeks;
  }

  return {
    maxExp,
    beforeExp,
    afterExp,
    beforeLevel,
    afterLevel,
    levelDropped: Math.max(0, beforeLevel - afterLevel),
    upgradeWeeks,
    navyIdleDecayWeeksToDrop,
  };
}

/* ───────────────────────── 5. URL Query Codecs & Planner Bridge ───────────────────────── */

const SLOT_SHORT: Record<string, string> = {
  ship_mod_slot_armor: "a",
  ship_mod_slot_guns: "g",
  ship_mod_slot_propulsion: "p",
  ship_mod_slot_range: "r",
};
const SLOT_LONG: Record<string, string> = {
  a: "ship_mod_slot_armor",
  g: "ship_mod_slot_guns",
  p: "ship_mod_slot_propulsion",
  r: "ship_mod_slot_range",
};

export function encodeFleetComposerQuery(input: FleetComposerInput): URLSearchParams {
  const params = new URLSearchParams();
  const shipTokens: string[] = [];
  for (const e of input.entries) {
    if (!e.shipKey || e.count <= 0) continue;
    const slotPart = MILITARY_SHIP_CORE_SLOTS.map((sk) =>
      e.config.slots?.[sk] ? `${SLOT_SHORT[sk]}=${e.config.slots[sk]}` : "",
    )
      .filter(Boolean)
      .join(".");
    const utilPart = (e.config.utilities || []).join("+");
    const seg = [e.shipKey, String(e.count)];
    if (slotPart || utilPart) seg.push(slotPart);
    if (utilPart) seg.push(utilPart);
    shipTokens.push(seg.join("~"));
  }
  if (shipTokens.length) params.set("f", shipTokens.join("|"));
  if (input.coldSeverity !== "none") params.set("cold", input.coldSeverity);
  if (input.supplyFulfillmentPct !== 100) params.set("sup", String(Math.round(input.supplyFulfillmentPct)));
  if (input.veterancyLevel > 0) params.set("vet", String(input.veterancyLevel));
  if (input.prestigeSupplyPct > 0) params.set("pg", String(Math.round(input.prestigeSupplyPct)));
  if (input.docked) params.set("dock", "1");
  if (input.seaRegionsCount > 1) params.set("sr", String(input.seaRegionsCount));
  return params;
}

export function decodeFleetComposerQuery(
  query: URLSearchParams,
  byShip: ReadonlyMap<string, ShipTypeRecord>,
): Partial<FleetComposerInput> | null {
  const rawF = query.get("f");
  const addShip = query.get("addShip");
  if (!rawF && !addShip && !query.get("cold") && !query.get("vet")) return null;

  const entries: FleetShipEntry[] = [];
  if (rawF) {
    let idx = 0;
    for (const token of rawF.split("|")) {
      if (!token) continue;
      const [shipKey, cntRaw, slotPart = "", utilPart = ""] = token.split("~");
      const ship = byShip.get(shipKey);
      if (!ship) continue;
      const count = Math.max(1, Math.floor(Number(cntRaw) || 1));
      let config = createDefaultShipConfig(ship);
      if (slotPart) {
        const slots: Record<string, string> = {};
        for (const kv of slotPart.split(".")) {
          const [s, mk] = kv.split("=");
          const fullSlot = SLOT_LONG[s];
          if (fullSlot && mk && (ship.modifications?.[fullSlot] || []).includes(mk)) {
            slots[fullSlot] = mk;
          }
        }
        config = { slots, utilities: [] };
      }
      if (utilPart) {
        const allowed = new Set(
          ["ship_mod_slot_utility_1", "ship_mod_slot_utility_2", "ship_mod_slot_utility_3"].flatMap(
            (k) => ship.modifications?.[k] || [],
          ),
        );
        config.utilities = utilPart
          .split("+")
          .filter((mk) => mk && allowed.has(mk))
          .slice(0, Math.max(0, Number(ship.utility_slot_count || 0)));
      }
      idx += 1;
      entries.push({ id: `ship_${idx}_${shipKey}`, shipKey, count, config });
    }
  }

  // Support single-ship handoff from ship detail page: ?addShip=ship_type_dreadnought&slots=armor:...,guns:...&util=...
  if (addShip && byShip.has(addShip)) {
    const ship = byShip.get(addShip)!;
    const config = createDefaultShipConfig(ship);
    const slotsRaw = query.get("slots");
    if (query.get("bare") === "1") {
      config.slots = {};
      config.utilities = [];
    } else if (slotsRaw) {
      const shortMap: Record<string, string> = {
        armor: "ship_mod_slot_armor",
        guns: "ship_mod_slot_guns",
        prop: "ship_mod_slot_propulsion",
        range: "ship_mod_slot_range",
      };
      const slots: Record<string, string> = {};
      for (const part of slotsRaw.split(",")) {
        const i = part.indexOf(":");
        if (i <= 0) continue;
        const full = shortMap[part.slice(0, i).trim()];
        const mk = part.slice(i + 1).trim();
        if (full && mk && (ship.modifications?.[full] || []).includes(mk)) {
          slots[full] = mk;
        }
      }
      config.slots = slots;
    }
    const utilRaw = query.get("util");
    if (utilRaw) {
      config.utilities = utilRaw.split(",").map((s) => s.trim()).filter(Boolean);
    }
    entries.push({ id: `ship_add_${addShip}`, shipKey: addShip, count: 1, config });
  }

  const coldRaw = query.get("cold");
  const coldSeverity: ColdSeaSeverity =
    coldRaw === "moderate" || coldRaw === "severe" ? coldRaw : "none";
  return {
    ...(entries.length > 0 ? { entries } : {}),
    coldSeverity,
    supplyFulfillmentPct: query.has("sup") ? clamp(Number(query.get("sup")), 0, 100) : 100,
    veterancyLevel: query.has("vet") ? clamp(Number(query.get("vet")), 0, 4) : 0,
    prestigeSupplyPct: query.has("pg") ? clamp(Number(query.get("pg")), 0, 100) : 0,
    docked: query.get("dock") === "1",
    seaRegionsCount: query.has("sr") ? clamp(Number(query.get("sr")), 1, 10) : 1,
  };
}

export function encodeArmyComposerQuery(input: ArmyComposerInput): URLSearchParams {
  const params = new URLSearchParams();
  const uTokens = input.entries
    .filter((e) => e.unitKey && (e.regularCount > 0 || e.conscriptCount > 0))
    .map((e) => `${e.unitKey}:${e.regularCount}:${e.conscriptCount}`);
  if (uTokens.length) params.set("u", uTokens.join("|"));
  if (input.mobilizationKeys.length) params.set("m", input.mobilizationKeys.join(","));
  if (input.veterancyLevel > 0) params.set("vet", String(input.veterancyLevel));
  if (input.prestigeSupplyPct > 0) params.set("pg", String(Math.round(input.prestigeSupplyPct)));
  if (input.navalInvasionMode) params.set("inv", "1");
  return params;
}

export function decodeArmyComposerQuery(
  query: URLSearchParams,
  byUnit: ReadonlyMap<string, CombatUnitTypeRecord>,
  byMob: ReadonlyMap<string, MobilizationOptionRecord>,
): Partial<ArmyComposerInput> | null {
  const rawU = query.get("u");
  const rawM = query.get("m");
  if (!rawU && !rawM && !query.get("vet") && !query.get("pg")) return null;

  const entries: ArmyUnitEntry[] = [];
  if (rawU) {
    for (const token of rawU.split("|")) {
      const [unitKey, regRaw, conRaw] = token.split(":");
      if (!unitKey || !byUnit.has(unitKey)) continue;
      const regularCount = Math.max(0, Math.floor(Number(regRaw) || 0));
      const conscriptCount = Math.max(0, Math.floor(Number(conRaw) || 0));
      if (regularCount > 0 || conscriptCount > 0) {
        entries.push({ unitKey, regularCount, conscriptCount });
      }
    }
  }
  const mobilizationKeys = rawM
    ? rawM.split(",").map((s) => s.trim()).filter((k) => byMob.has(k))
    : [];

  return {
    ...(entries.length > 0 ? { entries } : {}),
    ...(rawM !== null ? { mobilizationKeys } : {}),
    veterancyLevel: query.has("vet") ? clamp(Number(query.get("vet")), 0, 4) : 0,
    prestigeSupplyPct: query.has("pg") ? clamp(Number(query.get("pg")), 0, 100) : 0,
    navalInvasionMode: query.get("inv") === "1",
  };
}

/**
 * Maps military goods demand (e.g. small_arms, artillery, ammunition, tanks, radios,
 * manowars, ironclads, groceries, liquor, etc.) into standard Industry Planner `?b=...&era=...`
 * query parameters without touching planner source code (Decision A).
 */
const PREFERRED_PRODUCER_BY_GOOD: Readonly<Record<string, string>> = {
  small_arms: "building_arms_industry",
  artillery: "building_artillery_foundry",
  ammunition: "building_munition_plant",
  tanks: "building_war_machine_industry",
  aeroplanes: "building_war_machine_industry",
  automobiles: "building_automotive_industry",
  radios: "building_electrics_industry",
  telephones: "building_electrics_industry",
  manowars: "building_military_shipyard",
  ironclads: "building_military_shipyard",
  steel: "building_steel_mill",
  engines: "building_motor_industry",
  iron: "building_iron_mine",
  coal: "building_coal_mine",
  oil: "building_oil_rig",
  rubber: "building_rubber_plantation",
  hardwood: "building_logging_camp",
  wood: "building_logging_camp",
  fabric: "building_cotton_plantation",
  grain: "building_wheat_farm",
  groceries: "building_food_industry",
  liquor: "building_food_industry",
  sugar: "building_sugar_plantation",
  tobacco: "building_tobacco_plantation",
  opium: "building_opium_plantation",
  tea: "building_tea_plantation",
  coffee: "building_coffee_plantation",
  fruit: "building_banana_plantation",
  chocolate: "building_food_industry",
  wine: "building_vineyard_plantation",
  meat: "building_livestock_ranch",
  fish: "building_fishing_wharf",
  transportation: "building_railway",
  tools: "building_tooling_workshop",
  explosives: "building_explosives_factory",
};

function getMinUnlockEra(
  unlockingTechs: ReadonlyArray<{ key?: string } | string> | undefined,
  byTech: ReadonlyMap<string, TechnologyRecord>,
): number {
  if (!unlockingTechs || unlockingTechs.length === 0) return 1;
  let maxRequired = 1;
  for (const ref of unlockingTechs) {
    const key = typeof ref === "string" ? ref : ref?.key || "";
    if (!key) continue;
    const tech = byTech.get(key);
    if (tech) maxRequired = Math.max(maxRequired, getEraNumber(tech.era));
  }
  return maxRequired;
}

function findBestProducerForGood(
  goodKey: string,
  era: number,
  buildings: ReadonlyArray<BuildingRecord>,
  byPmGroup: ReadonlyMap<string, ProductionMethodGroupRecord>,
  byPm: ReadonlyMap<string, ProductionMethodRecord>,
  byTech: ReadonlyMap<string, TechnologyRecord>,
): { buildingKey: string; methodKey: string; outputPerLevel: number; requiredEra: number } | null {
  const preferredKey = PREFERRED_PRODUCER_BY_GOOD[goodKey];
  const candidates = buildings.filter(
    (b) =>
      b.key === preferredKey ||
      (!preferredKey && (b.production_method_group_keys || []).length > 0),
  );
  const ordered = preferredKey
    ? [...candidates, ...buildings.filter((b) => b.key !== preferredKey)]
    : candidates;

  // Pass 1: find best producer unlocked at or before requested era
  for (const b of ordered) {
    let bestMethodKey = "";
    let bestOutput = 0;
    for (const pmgKey of b.production_method_group_keys || []) {
      const pmg = byPmGroup.get(pmgKey);
      for (const pmKey of pmg?.production_method_keys || []) {
        const pm = byPm.get(pmKey);
        if (!pm) continue;
        if (!isUnlockedAtEra(pm.unlocking_technologies, byTech, era)) continue;
        const outKey = `goods_output_${goodKey}_add`;
        const outRow = (pm.effects || []).find((e) => e.key === outKey);
        const outVal = Number(outRow?.value || 0);
        if (outVal > bestOutput) {
          bestOutput = outVal;
          bestMethodKey = pmKey;
        }
      }
    }
    if (bestOutput > 0) {
      return { buildingKey: b.key, methodKey: bestMethodKey, outputPerLevel: bestOutput, requiredEra: era };
    }
  }

  // Pass 2: if a late-era good (e.g. automobiles/tanks/radios) is not unlocked yet at `era`,
  // automatically pick the earliest unlocked producer PM and elevate effective era so no factory is silently dropped.
  let fallbackBest: { buildingKey: string; methodKey: string; outputPerLevel: number; requiredEra: number } | null = null;
  for (const b of ordered) {
    for (const pmgKey of b.production_method_group_keys || []) {
      const pmg = byPmGroup.get(pmgKey);
      for (const pmKey of pmg?.production_method_keys || []) {
        const pm = byPm.get(pmKey);
        if (!pm) continue;
        const outKey = `goods_output_${goodKey}_add`;
        const outRow = (pm.effects || []).find((e) => e.key === outKey);
        const outVal = Number(outRow?.value || 0);
        if (outVal <= 0) continue;
        const reqEra = Math.max(
          getMinUnlockEra(b.unlocking_technologies, byTech),
          getMinUnlockEra(pm.unlocking_technologies, byTech),
        );
        if (
          !fallbackBest ||
          reqEra < fallbackBest.requiredEra ||
          (reqEra === fallbackBest.requiredEra && outVal > fallbackBest.outputPerLevel)
        ) {
          fallbackBest = { buildingKey: b.key, methodKey: pmKey, outputPerLevel: outVal, requiredEra: reqEra };
        }
      }
    }
    if (fallbackBest && b.key === preferredKey) return fallbackBest;
  }
  return fallbackBest;
}

export function buildPlannerQueryFromMilitaryGoods(
  goodsDemands: ReadonlyArray<{ goodKey: string; amount: number }>,
  ctx: {
    era: number;
    buildings: ReadonlyArray<BuildingRecord>;
    byPmGroup: ReadonlyMap<string, ProductionMethodGroupRecord>;
    byPm: ReadonlyMap<string, ProductionMethodRecord>;
    byTech: ReadonlyMap<string, TechnologyRecord>;
  },
): { params: URLSearchParams; mappedCount: number; effectiveEra: number } {
  const baseEra = clamp(Math.round(ctx.era || 3), 1, 5);
  let effectiveEra = baseEra;
  const byBuilding = new Map<string, { level: number; methods: Set<string> }>();

  for (const row of goodsDemands) {
    if (!row.goodKey || !(row.amount > 0)) continue;
    const producer = findBestProducerForGood(
      row.goodKey,
      baseEra,
      ctx.buildings,
      ctx.byPmGroup,
      ctx.byPm,
      ctx.byTech,
    );
    if (!producer) continue;
    if (producer.requiredEra > effectiveEra) {
      effectiveEra = producer.requiredEra;
    }
    const neededLevels = Math.max(1, Math.ceil(row.amount / producer.outputPerLevel));
    const prev = byBuilding.get(producer.buildingKey);
    if (prev) {
      prev.level = Math.max(prev.level, neededLevels);
      if (producer.methodKey) prev.methods.add(producer.methodKey);
    } else {
      byBuilding.set(producer.buildingKey, {
        level: neededLevels,
        methods: new Set(producer.methodKey ? [producer.methodKey] : []),
      });
    }
  }

  const tokens = [...byBuilding.entries()].map(([bk, info]) => {
    const pmStr = [...info.methods].join("+");
    return pmStr ? `${bk}:${info.level}:${pmStr}:0:1` : `${bk}:${info.level}::0:1`;
  });

  const params = new URLSearchParams();
  if (tokens.length > 0) params.set("b", tokens.join("|"));
  params.set("era", String(effectiveEra));
  return { params, mappedCount: tokens.length, effectiveEra };
}
