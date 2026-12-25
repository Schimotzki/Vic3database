import { describe, expect, it } from "vitest";
import {
  computeShipEffectiveStats,
  createDefaultShipConfig,
  formatMilitaryModifierValue,
  getCombatUnitImageUrl,
  getMilitaryPolarityClass,
  getShipDefaultSlots,
  isShipConfigDefault,
  parseMilitaryRoute,
  parseMobilizationPenalties,
  parseShipConfigFromQuery,
  serializeShipConfigToQuery,
  summarizeMobilizationPenalty,
} from "@/core/domain/military-engine";
import type {
  CombatUnitTypeRecord,
  MobilizationOptionRecord,
  ShipModificationRecord,
  ShipTypeRecord,
} from "@/core/types";

describe("military-engine", () => {
  it("parses all army, navy, mobilization, modification, and general military routes", () => {
    expect(parseMilitaryRoute("/military")).toEqual({
      branch: "army",
      topic: "units",
      selectedKey: "",
    });
    expect(parseMilitaryRoute("/military/army/units/combat_unit_type_line_infantry")).toEqual({
      branch: "army",
      topic: "units",
      selectedKey: "combat_unit_type_line_infantry",
    });
    expect(parseMilitaryRoute("/military/army/mobilization/mobilization_option_forced_march")).toEqual({
      branch: "army",
      topic: "mobilization",
      selectedKey: "mobilization_option_forced_march",
    });
    expect(parseMilitaryRoute("/military/navy/ships/ship_type_dreadnought")).toEqual({
      branch: "navy",
      topic: "ships",
      selectedKey: "ship_type_dreadnought",
    });
    expect(parseMilitaryRoute("/military/navy/modifications")).toEqual({
      branch: "navy",
      topic: "modifications",
      selectedKey: "",
    });
    expect(parseMilitaryRoute("/military/general")).toEqual({
      branch: "general",
      topic: "overview",
      selectedKey: "",
    });
    expect(parseMilitaryRoute("/military/navy/composer")).toEqual({
      branch: "navy",
      topic: "composer",
      selectedKey: "",
    });
    expect(parseMilitaryRoute("/military/army/composer")).toEqual({
      branch: "army",
      topic: "composer",
      selectedKey: "",
    });
    expect(parseMilitaryRoute("/military/army/tactics")).toEqual({
      branch: "army",
      topic: "tactics",
      selectedKey: "",
    });
    expect(parseMilitaryRoute("/military/navy/tactics")).toEqual({
      branch: "navy",
      topic: "tactics",
      selectedKey: "",
    });
  });

  it("resolves culture graphics with graceful fallback", () => {
    const unit: CombatUnitTypeRecord = {
      key: "combat_unit_type_line_infantry",
      group: "combat_unit_group_infantry",
      combat_unit_images: [
        { site_path: "assets/combat-units/line_east_asian.webp", graphics: ["east_asian"] },
        { site_path: "assets/combat-units/line_default.webp", is_fallback: true },
      ],
    };
    expect(getCombatUnitImageUrl(unit, "east_asian")).toBe("/assets/combat-units/line_east_asian.webp");
    expect(getCombatUnitImageUrl(unit, "african")).toBe("/assets/combat-units/line_default.webp");
    expect(getCombatUnitImageUrl(unit, "default")).toBe("/assets/combat-units/line_default.webp");
  });

  it("correctly evaluates negative-is-good military stats and formats percentages", () => {
    expect(
      getMilitaryPolarityClass({ key: "unit_morale_loss_add", value: -5, color: "good" }),
    ).toBe("is-good");
    expect(
      getMilitaryPolarityClass({ key: "ship_vulnerability_add", value: 10, color: "good" }),
    ).toBe("is-bad");
    expect(
      formatMilitaryModifierValue(
        { key: "unit_offense_mult", value: 0.15, is_percent: true, decimals: 0 },
        "zh-Hans",
      ),
    ).toBe("+15%");
  });

  it("parses and summarizes mobilization organization and morale penalties", () => {
    const lockedOpt: MobilizationOptionRecord = {
      key: "mobilization_option_basic_supplies",
      group: "supplies",
      can_be_turned_off: false,
    };
    expect(summarizeMobilizationPenalty(lockedOpt, "zh-Hans")).toEqual({
      text: "不可关闭",
      locked: true,
    });

    const symmetricOpt: MobilizationOptionRecord = {
      key: "mobilization_option_forced_march",
      group: "transport",
      can_be_turned_off: true,
      on_activate_while_mobilized_raw: "{ add_organization = { value = organization multiply = -0.25 } }",
      on_deactivate_raw: "{ add_organization = { value = organization multiply = -0.25 } }",
    };
    const parsed = parseMobilizationPenalties(symmetricOpt);
    expect(parsed).toHaveLength(2);
    expect(summarizeMobilizationPenalty(symmetricOpt, "zh-Hans")).toEqual({
      text: "调整时 组织度 -25%",
      locked: false,
    });
  });

  it("computes live ship modification stats, deltas against medium default, and construction goods", () => {
    const ship: ShipTypeRecord = {
      key: "ship_type_frigate",
      ship_group: "ship_group_light_ships",
      utility_slot_count: 1,
      modifiers: [
        { key: "ship_hit_points_max_add", value: 100, color: "good" },
        { key: "ship_armor_add", value: 10, color: "good" },
      ],
      construction_goods: [{ key: "goods_input_hardwood_add", good_key: "hardwood", value: 20 }],
      modifications: {
        ship_mod_slot_armor: ["mod_armor_light", "mod_armor_medium", "mod_armor_heavy"],
        ship_mod_slot_utility_1: ["mod_util_scout"],
      },
    };

    const byMod = new Map<string, ShipModificationRecord>([
      [
        "mod_armor_light",
        {
          key: "mod_armor_light",
          modifiers: [{ key: "ship_armor_add", value: 5, color: "good" }],
          construction_goods: [{ key: "goods_input_hardwood_add", good_key: "hardwood", value: 5 }],
        },
      ],
      [
        "mod_armor_medium",
        {
          key: "mod_armor_medium",
          modifiers: [{ key: "ship_armor_add", value: 10, color: "good" }],
          construction_goods: [{ key: "goods_input_hardwood_add", good_key: "hardwood", value: 10 }],
        },
      ],
      [
        "mod_armor_heavy",
        {
          key: "mod_armor_heavy",
          modifiers: [
            { key: "ship_armor_add", value: 20, color: "good" },
            { key: "ship_hit_points_max_mult", value: 0.1, is_percent: true, color: "good" },
          ],
          construction_goods: [{ key: "goods_input_hardwood_add", good_key: "hardwood", value: 25 }],
        },
      ],
      [
        "mod_util_scout",
        {
          key: "mod_util_scout",
          is_utility: true,
          modifiers: [{ key: "ship_detection_add", value: 8, color: "good" }],
        },
      ],
    ]);

    expect(getShipDefaultSlots(ship)).toEqual({ ship_mod_slot_armor: "mod_armor_medium" });
    const defaultCfg = createDefaultShipConfig(ship);
    expect(isShipConfigDefault(ship, defaultCfg)).toBe(true);

    const baselineStats = computeShipEffectiveStats(ship, defaultCfg, byMod);
    expect(baselineStats.effectiveModifiers.find((m) => m.key === "ship_armor_add")?.final_value).toBe(20);
    expect(baselineStats.effectiveModifiers.find((m) => m.key === "ship_armor_add")?.delta).toBe(0);

    const heavyStats = computeShipEffectiveStats(
      ship,
      { slots: { ship_mod_slot_armor: "mod_armor_heavy" }, utilities: ["mod_util_scout"] },
      byMod,
    );
    expect(heavyStats.effectiveModifiers.find((m) => m.key === "ship_armor_add")?.final_value).toBe(30);
    expect(heavyStats.effectiveModifiers.find((m) => m.key === "ship_armor_add")?.delta).toBe(10);
    expect(heavyStats.effectiveModifiers.find((m) => m.key === "ship_hit_points_max_add")?.final_value).toBeCloseTo(110);
    expect(heavyStats.extraModifiers.find((m) => m.key === "ship_detection_add")?.value).toBe(8);
    expect(heavyStats.constructionGoods.find((g) => g.good_key === "hardwood")?.value).toBe(45);
    expect(heavyStats.constructionGoods.find((g) => g.good_key === "hardwood")?.delta).toBe(15);

    const customCfg = {
      slots: { ship_mod_slot_armor: "mod_armor_heavy" },
      utilities: ["mod_util_scout"],
    };
    const encoded = serializeShipConfigToQuery(ship, customCfg);
    expect(encoded.get("slots")).toContain("armor:mod_armor_heavy");
    expect(encoded.get("util")).toBe("mod_util_scout");
    expect(parseShipConfigFromQuery(ship, encoded)).toEqual(customCfg);

    const bareEncoded = serializeShipConfigToQuery(ship, { slots: {}, utilities: [] });
    expect(bareEncoded.get("bare")).toBe("1");
    expect(parseShipConfigFromQuery(ship, bareEncoded)).toEqual({ slots: {}, utilities: [] });
  });
});
