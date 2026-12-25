import { describe, expect, it } from "vitest";
import { cleanVic3Markup } from "../i18n";
import {
  buildBuildingReverseRelations,
  buildCompanyBuildingFilterGroups,
  buildCompanyScriptSections,
  companyIconUrls,
  companyMatchesBuildingFilter,
  computeBuildingCombinationSummary,
  dlcIconUrl,
  extractLawKeyFromCondition,
  formatWealthLevelRanges,
  getSolTierForWealth,
  groupBuildingsForBoard,
  isPrestigeGoodHidden,
  parseGoodsSubRoute,
  prestigeGoodIconUrls,
  resolveBuildingConstructionCost,
  resolveBuildingGroupFlags,
  resolveCompanyLocationStates,
  resolveEconomyModifierTone,
  resolveGoodConsumptionTaxCost,
  solIconUrl,
} from "../domain/economy-boards-engine";
import { normalizeModChange } from "../site-manifest";
import type {
  BuildingRecord,
  CompanyRecord,
  GoodRecord,
  LawRecord,
  PrestigeGoodRecord,
  ProductionMethodRecord,
  StateRegionRecord,
} from "../types";

const ZH_I18N = {
  locale: "zh-Hans" as const,
  uiMessages: {},
  dataMessages: {
    "building:building_steel_mills.name": "炼钢厂",
    "building:building_coal_mine.name": "煤矿",
    "bg:urban.name": "城市建筑",
    "bg:rural.name": "农村建筑",
  },
};

describe("Mod-change anti-bubble rules for Economy Core Trio", () => {
  it("suppresses cross-entity bubble-up fields on buildings, goods, and prestige goods", () => {
    const buildingWithPmBubble = {
      key: "building_food_industry",
      vc_change_kind: "adjusted",
      vc_change_fields: ["production_method_values"],
    };
    expect(normalizeModChange(buildingWithPmBubble, "victorian-century")).toBeNull();

    const buildingWithCombBubble = {
      key: "building_banana_plantation",
      vc_change_kind: "adjusted",
      vc_change_fields: ["combination_count"],
    };
    expect(normalizeModChange(buildingWithCombBubble, "victorian-century")).toBeNull();

    const goodWithBubbleOnly = {
      key: "automobiles",
      vc_change_kind: "adjusted",
      vc_change_fields: ["obsessed_cultures", "pop_needs", "prestige_good_keys"],
    };
    expect(normalizeModChange(goodWithBubbleOnly, "victorian-century")).toBeNull();

    const prestigeWithCompanyBubble = {
      key: "prestige_good_generic_steel",
      vc_change_kind: "adjusted",
      vc_change_fields: ["companies"],
    };
    expect(normalizeModChange(prestigeWithCompanyBubble, "victorian-century")).toBeNull();
  });

  it("preserves intrinsic mod additions and edits on PMs, prestige goods, and companies", () => {
    const vcPm = {
      key: "pm_vc_custom",
      vc_change_kind: "adjusted",
      vc_change_fields: ["effects"],
    };
    expect(normalizeModChange(vcPm, "victorian-century")).toEqual({
      source: "VC",
      kind: "adjusted",
      fields: ["effects"],
    });

    const vcAddedPrestige = {
      key: "prestige_good_abus_guns",
      vc_change_kind: "added",
    };
    expect(normalizeModChange(vcAddedPrestige, "victorian-century")).toEqual({
      source: "VC",
      kind: "added",
      fields: undefined,
    });

    const vcAdjustedCompany = {
      key: "company_krupp",
      vc_change_kind: "adjusted",
      vc_change_fields: ["prosperity_modifiers", "referenced_buildings"],
    };
    expect(normalizeModChange(vcAdjustedCompany, "victorian-century")).toEqual({
      source: "VC",
      kind: "adjusted",
      fields: ["prosperity_modifiers"],
    });
  });
});

describe("Building board grouping, PM combination math & reverse relations", () => {
  it("groups and sorts buildings by board_group order", () => {
    const buildings: BuildingRecord[] = [
      {
        key: "building_coal_mine",
        board_group: { key: "rural", order: 2, loc: { name: "bg:rural.name" } },
        loc: { name: "building:building_coal_mine.name" },
      },
      {
        key: "building_steel_mills",
        board_group: { key: "urban", order: 1, loc: { name: "bg:urban.name" } },
        loc: { name: "building:building_steel_mills.name" },
      },
    ];
    const groups = groupBuildingsForBoard(buildings, "", new Set(), "vic3", ZH_I18N);
    expect(groups.map((g) => g.key)).toEqual(["urban", "rural"]);
    expect(groups[0].label).toBe("城市建筑");

    const searched = groupBuildingsForBoard(buildings, "炼钢", new Set(), "vic3", ZH_I18N);
    expect(searched).toHaveLength(1);
    expect(searched[0].buildings[0].key).toBe("building_steel_mills");
  });

  it("computes 1-level workforce, goods I/O, and annual profit per worker accurately", () => {
    const goods = new Map<string, GoodRecord>([
      ["iron", { key: "iron", price: 40 }],
      ["coal", { key: "coal", price: 30 }],
      ["steel", { key: "steel", price: 50 }],
    ]);
    const pms: ProductionMethodRecord[] = [
      {
        key: "pm_blister_steel",
        effects: [
          { key: "goods_input_iron_add", value: 30, scaling: "workforce_scaled" },
          { key: "goods_input_coal_add", value: 20, scaling: "workforce_scaled" },
          { key: "goods_output_steel_add", value: 60, scaling: "workforce_scaled" },
          { key: "building_employment_laborers_add", value: 4000, scaling: "level_scaled" },
          { key: "building_employment_machinists_add", value: 1000, scaling: "level_scaled" },
        ],
      },
    ];
    const summary = computeBuildingCombinationSummary(pms, goods);
    // Input = 30*40 + 20*30 = 1800, Output = 60*50 = 3000, Net = 1200, Workforce = 5000
    // Annual per worker = (1200 / 5000) * 52 = 12.48
    expect(summary.totalWorkforce).toBe(5000);
    expect(summary.annualProfitPerWorker).toBeCloseTo(12.48, 4);
    expect(summary.profitUnavailableReason).toBe("none");
  });

  it("finds primary/extension companies and disallowing/removing laws for a building", () => {
    const companies: CompanyRecord[] = [
      { key: "co_a", building_types: ["building_steel_mills"] },
      { key: "co_b", building_types: ["building_coal_mine"], extension_building_types: ["building_steel_mills"] },
    ];
    const laws: LawRecord[] = [
      { id: "l1", key: "law_a", group_key: "lg_1", disallowed_buildings: ["building_steel_mills"] },
      { id: "l2", key: "law_b", group_key: "lg_1", removed_buildings_on_activate: [{ key: "building_steel_mills" }] },
    ];
    const rel = buildBuildingReverseRelations("building_steel_mills", companies, laws);
    expect(rel.primaryCompanies.map((c) => c.key)).toEqual(["co_a"]);
    expect(rel.extensionCompanies.map((c) => c.key)).toEqual(["co_b"]);
    expect(rel.disallowingLaws.map((l) => l.key)).toEqual(["law_a"]);
    expect(rel.removingLaws.map((l) => l.key)).toEqual(["law_b"]);
  });
});

describe("Goods, prestige goods & needs helpers", () => {
  it("hides deprecated ironclads and Armstrong ships prestige variants", () => {
    const armstrong: PrestigeGoodRecord = { key: "prestige_good_armstrong_ships", base_good_key: "ironclads" };
    const kruppSteel: PrestigeGoodRecord = { key: "prestige_good_krupp_steel", base_good_key: "steel" };
    expect(isPrestigeGoodHidden(armstrong)).toBe(true);
    expect(isPrestigeGoodHidden(kruppSteel)).toBe(false);
  });

  it("formats contiguous wealth levels into compact ranges", () => {
    expect(formatWealthLevelRanges([1, 2, 3, 10, 11, 15], "zh-Hans")).toBe("1–3、10–11、15");
    expect(formatWealthLevelRanges([20, 21, 22], "en")).toBe("20–22");
  });

  it("resolves official DEFAULT_GOODS_TAX_COST (100) for taxable pop-need goods like wine", () => {
    expect(
      resolveGoodConsumptionTaxCost({
        consumption_tax_cost: null,
        pop_needs: [{ key: "popneed_luxury_drinks" }, { key: "popneed_intoxicants" }],
      }),
    ).toEqual({ taxable: true, cost: 100, isDefault: true });

    expect(
      resolveGoodConsumptionTaxCost({
        consumption_tax_cost: 500,
        pop_needs: [{ key: "popneed_basic_food" }],
      }),
    ).toEqual({ taxable: true, cost: 500, isDefault: false });

    expect(
      resolveGoodConsumptionTaxCost({
        consumption_tax_cost: null,
        pop_needs: [],
      }),
    ).toEqual({ taxable: false, cost: null, isDefault: false });
  });
});

describe("Company location rules, script ordering & cross-site icon fallbacks", () => {
  it("enforces frozen DESIGN_LANGUAGE.md condition section order", () => {
    const company: CompanyRecord = {
      key: "company_krupp",
      possible_raw: "has_technology_researched = bessemer_process",
      potential_raw: "always = yes",
      attainable_raw: "any_scope_state = { state_region = s:STATE_WESTPHALIA }",
      prestige_goods_trigger_raw: "company_prosperity >= 100",
    };
    const sections = buildCompanyScriptSections(company, "zh-Hans");
    expect(sections.map((s) => s.key)).toEqual([
      "potential",
      "attainable",
      "possible",
      "prestige_goods_trigger",
    ]);
  });

  it("applies manual audit rules and HQ distinctions for company location maps", () => {
    const states: StateRegionRecord[] = [
      { key: "STATE_PENNSYLVANIA" },
      { key: "STATE_OHIO" },
      { key: "STATE_FLORIDA" },
      { key: "STATE_ALABAMA" },
      { key: "STATE_MISSISSIPPI" },
      { key: "STATE_NEW_YORK" },
    ];
    const stateByKey = new Map(states.map((s) => [s.key, s]));

    const powerBlocCo: CompanyRecord = {
      key: "company_construction_power_bloc",
      preferred_headquarters: [{ key: "STATE_NEW_YORK" }],
    };
    const disabledLoc = resolveCompanyLocationStates(powerBlocCo, {
      stateRegions: states,
      stateByKey,
      strategicByKey: new Map(),
      geographicByKey: new Map(),
    });
    expect(disabledLoc.enabled).toBe(false);

    const stdOil: CompanyRecord = {
      key: "company_standard_oil",
      preferred_headquarters: [{ key: "STATE_OHIO" }],
      referenced_state_regions: [{ key: "STATE_NEW_YORK" }],
    };
    const loc = resolveCompanyLocationStates(stdOil, {
      stateRegions: states,
      stateByKey,
      strategicByKey: new Map(),
      geographicByKey: new Map(),
    });
    expect(loc.enabled).toBe(true);
    expect(loc.hqKeys.has("STATE_OHIO")).toBe(true);
    // replaceDerivedLocations replaces NEW_YORK with the audited 5 states
    expect(loc.allKeys).not.toContain("STATE_NEW_YORK");
    expect(loc.eligibleKeys.has("STATE_PENNSYLVANIA")).toBe(true);
  });

  it("resolves VC/RA-prefixed company PNG icon URLs with vanilla fallbacks and DLC WebP URLs", () => {
    const vcCo: CompanyRecord = {
      key: "company_benz_cie",
      icon: "gfx/interface/icons/joi_icons/benz_cie.png",
    };
    expect(companyIconUrls(vcCo, "vic3")).toEqual({
      src: "/assets/companies/benz_cie.png",
    });
    expect(companyIconUrls(vcCo, "victorian-century")).toEqual({
      src: "/vc/assets/companies/benz_cie.png",
      fallback: "/assets/companies/benz_cie.png",
    });
    expect(companyIconUrls(vcCo, "realism-ai")).toEqual({
      src: "/ra/assets/companies/benz_cie.png",
      fallback: "/assets/companies/benz_cie.png",
    });
    expect(
      companyIconUrls(
        { key: "company_krupp", icon: { site_path: "assets/companies/company_krupp.png" } },
        "victorian-century",
      ),
    ).toEqual({
      src: "/vc/assets/companies/company_krupp.png",
      fallback: "/assets/companies/company_krupp.png",
    });
    expect(
      companyIconUrls(
        { key: "company_krupp", icon: { site_path: "vc/assets/companies/company_krupp.webp" } },
        "victorian-century",
      ),
    ).toEqual({
      src: "/vc/assets/companies/company_krupp.png",
      fallback: "/assets/companies/company_krupp.png",
    });

    expect(dlcIconUrl("base")).toBe("/assets/dlc/v3.webp");
    expect(dlcIconUrl(" Base ")).toBe("/assets/dlc/v3.webp");
    expect(dlcIconUrl("dlc008")).toBe("/assets/dlc/dlc008.webp");
    expect(dlcIconUrl("dlc014")).toBe("/assets/dlc/dlc014.webp");
    expect(dlcIconUrl("v3.png")).toBe("/assets/dlc/v3.webp");
    expect(dlcIconUrl("dlc013.webp")).toBe("/assets/dlc/dlc013.webp");
    expect(dlcIconUrl("   ")).toBe("");

    const vcPg: PrestigeGoodRecord = {
      key: "prestige_good_abus_guns",
      base_good_key: "small_arms",
      icon: { site_path: "assets/prestige-goods/prestige_good_abus_guns.webp" },
    };
    expect(prestigeGoodIconUrls(vcPg, "victorian-century")).toEqual({
      src: "/vc/assets/prestige-goods/prestige_good_abus_guns.webp",
      fallback: "/assets/prestige-goods/prestige_good_abus_guns.webp",
    });
  });

  it("strips Vic3 icon/concept/color macros and evaluates inverse radicalism modifiers as positive", () => {
    expect(cleanVic3Markup("@tanks! #bold 坦克#! 与 [Concept('concept_good', '汽车')] @automobiles!")).toBe(
      "坦克 与 汽车",
    );
    expect(
      resolveEconomyModifierTone({
        key: "state_radicalism_increases_violent_hostility_mult",
        value: -0.05,
      }),
    ).toBe("positive");

    expect(
      resolveBuildingConstructionCost({
        key: "building_steel_mill",
        required_construction: "construction_cost_very_high",
      }),
    ).toBe(800);

    const groupMap = new Map([
      ["bg_manufacturing", { key: "bg_manufacturing", economy_of_scale: true, is_government_funded: false }],
      ["bg_heavy_industry", { key: "bg_heavy_industry", parent_group_key: "bg_manufacturing" }],
    ]);
    expect(
      resolveBuildingGroupFlags(
        { key: "building_steel_mill", building_group: { key: "bg_heavy_industry" } },
        groupMap,
      ),
    ).toEqual({ economyOfScale: true, isGovernmentFunded: false });
  });

  it("parses goods sub-routes including wealth & prestige_good aliases, resolves default consumption tax, SoL icons, and PM law keys", () => {
    expect(parseGoodsSubRoute("/goods/needs/wealth")).toEqual({ panel: "wealth", key: "" });
    expect(parseGoodsSubRoute("/goods/wealth")).toEqual({ panel: "wealth", key: "" });
    expect(parseGoodsSubRoute("/goods/prestige/prestige_good_satsuma_ware")).toEqual({
      panel: "prestige",
      key: "prestige_good_satsuma_ware",
    });
    expect(parseGoodsSubRoute("/goods/prestige_good_satsuma_ware")).toEqual({
      panel: "prestige",
      key: "prestige_good_satsuma_ware",
    });
    expect(parseGoodsSubRoute("/goods/wine")).toEqual({ panel: "list", key: "wine" });
    expect(parseGoodsSubRoute("/goods/needs")).toEqual({ panel: "needs", key: "" });

    expect(
      resolveGoodConsumptionTaxCost({
        pop_needs: [{ key: "popneed_luxury_drinks" }],
      }),
    ).toEqual({ taxable: true, cost: 100, isDefault: true });
    expect(
      resolveGoodConsumptionTaxCost({
        pop_needs: [],
      }),
    ).toEqual({ taxable: false, cost: null, isDefault: false });

    expect(getSolTierForWealth(20).key).toBe("secure");
    expect(solIconUrl("secure")).toBe("/assets/sol/secure.webp");

    expect(extractLawKeyFromCondition({ raw: "has_law = law_type:law_slavery_banned" })).toBe(
      "law_slavery_banned",
    );
    expect(extractLawKeyFromCondition({ law_key: "law_slave_trade" })).toBe("law_slave_trade");
    expect(extractLawKeyFromCondition({ raw: "unknown" })).toBe("");
  });

  it("builds 7-group company building filter catalog excluding gold fields & subsistence, and filters with industry charter toggle", () => {
    const sampleCompanies: CompanyRecord[] = [
      {
        key: "company_mining_co",
        building_types: [
          { key: "building_gold_mine" },
          { key: "building_gold_field" },
          { key: "building_coal_mine" },
        ],
        extension_building_types: [{ key: "building_steel_mill" }],
      },
      {
        key: "company_arms_co",
        building_types: [{ key: "building_arms_industry" }, { key: "subsistence_buildings" }],
        extension_building_types: [{ key: "building_explosives_factory" }],
      },
      {
        key: "company_mod_custom",
        building_types: [{ key: "building_mod_tin_mine" }, { key: "building_railway" }],
        extension_building_types: [],
      },
    ];
    const bMap = new Map<string, BuildingRecord>([
      ["building_mod_tin_mine", { key: "building_mod_tin_mine", board_group: { key: "mines", item_order: 99 } }],
    ]);

    const groups = buildCompanyBuildingFilterGroups(sampleCompanies, bMap);
    const allKeys = groups.flatMap((g) => g.buildingKeys);
    expect(allKeys).not.toContain("building_gold_field");
    expect(allKeys).not.toContain("subsistence_buildings");
    expect(allKeys).toContain("building_gold_mine");
    expect(allKeys).toContain("building_coal_mine");
    expect(allKeys).toContain("building_steel_mill");
    expect(allKeys).toContain("building_arms_industry");
    expect(allKeys).toContain("building_mod_tin_mine");

    // Verify 7-group separation (mines, heavy_industry, military_industry, infrastructure)
    expect(groups.find((g) => g.key === "mines")?.buildingKeys).toEqual([
      "building_coal_mine",
      "building_gold_mine",
      "building_mod_tin_mine",
    ]);
    expect(groups.find((g) => g.key === "heavy_industry")?.buildingKeys).toEqual([
      "building_steel_mill",
      "building_explosives_factory",
    ]);
    expect(groups.find((g) => g.key === "military_industry")?.buildingKeys).toEqual([
      "building_arms_industry",
    ]);
    expect(groups.find((g) => g.key === "infrastructure")?.buildingKeys).toEqual([
      "building_railway",
    ]);

    // Primary-only matching (includeIndustryCharter = false)
    const miningCo = sampleCompanies[0];
    const armsCo = sampleCompanies[1];
    expect(companyMatchesBuildingFilter(miningCo, new Set(), false)).toBe(true);
    expect(companyMatchesBuildingFilter(miningCo, new Set(["building_gold_mine"]), false)).toBe(true);
    expect(companyMatchesBuildingFilter(miningCo, new Set(["building_steel_mill"]), false)).toBe(false);
    // With industry charter enabled (includeIndustryCharter = true), extension buildings match
    expect(companyMatchesBuildingFilter(miningCo, new Set(["building_steel_mill"]), true)).toBe(true);
    // Multi-select OR semantics
    expect(
      companyMatchesBuildingFilter(armsCo, new Set(["building_coal_mine", "building_arms_industry"]), false),
    ).toBe(true);
    expect(
      companyMatchesBuildingFilter(armsCo, new Set(["building_coal_mine", "building_explosives_factory"]), false),
    ).toBe(false);
    expect(
      companyMatchesBuildingFilter(armsCo, new Set(["building_coal_mine", "building_explosives_factory"]), true),
    ).toBe(true);
  });
});
