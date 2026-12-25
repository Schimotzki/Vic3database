import { describe, expect, it } from "vitest";
import type { I18nRuntime } from "../i18n";
import { normalizeModChange } from "../site-manifest";
import type { CountryRecord, Locale, StateRegionRecord, TechnologyRecord } from "../types";
import {
  DEFAULT_TECHNOLOGY_ERAS,
  buildTechnologyGraphLayout,
  buildTechnologyScriptSections,
  buildTechnologyStartingCountriesMap,
  buildTechnologyStateTraitImpactsMap,
  cleanTechnologyText,
  collectDirectTechRelations,
  collectTechLineageGraph,
  computeTechPathInnovationSummary,
  dedupeTechnologyReferences,
  estimateTechnologyResearchDuration,
  filterTechnologies,
  getCountryOwnedTechSet,
  getTechCountryResearchStatus,
  getTechnologyEraCost,
  getTechnologyEraLabel,
  groupTechnologyStateTraitImpacts,
  isTechnologyUnresearchable,
  normalizePartyKeyFromTechRef,
  parseTechnologyRoute,
  resolveTechnologyIconUrl,
  resolveTechnologyModifierTone,
  resolveTechnologyReferenceIconUrl,
  resolveTechnologyReferenceLabel,
  summarizeTechNodeMicroBadges,
} from "../domain/technology-engine";

import {
  DEFAULT_RESEARCH_SIMULATOR_CONFIG,
  computeResearchRates,
  computeTechAheadOfTimePenalty,
  extractCountryStartingLawConfig,
  simulateTechnologyResearchPlan,
  sortTechsTopologicallyForQueue,
  suggestOptimalSpreadQueue,
  toggleUnlockedTechWithDeps,
} from "../domain/technology-simulator";

function makeI18n(locale: Locale, dataMessages: Record<string, string> = {}): I18nRuntime {
  return {
    locale,
    uiMessages: {},
    dataMessages,
  };
}

describe("2.x Technology & Era Tree Engine", () => {
  it("parses Clean URLs and legacy 1.x list/tree category routes accurately", () => {
    expect(parseTechnologyRoute("/technology", new URLSearchParams())).toEqual({
      mode: "list",
      orientation: null,
      category: null,
      selectedKey: "",
      countryTag: "",
    });
    expect(parseTechnologyRoute("/technology/list/military", new URLSearchParams())).toEqual({
      mode: "list",
      orientation: null,
      category: "military",
      selectedKey: "",
      countryTag: "",
    });
    expect(parseTechnologyRoute("/technology/tree/society", new URLSearchParams("layout=vertical"))).toEqual({
      mode: "tree",
      orientation: "vertical",
      category: "society",
      selectedKey: "",
      countryTag: "",
    });
    expect(parseTechnologyRoute("/technology/railways", new URLSearchParams("view=tree"))).toEqual({
      mode: "tree",
      orientation: null,
      category: null,
      selectedKey: "railways",
      countryTag: "",
    });
    expect(parseTechnologyRoute("/technology/railways", new URLSearchParams("from=tree"))).toEqual({
      mode: "tree",
      orientation: null,
      category: null,
      selectedKey: "railways",
      countryTag: "",
    });
    expect(parseTechnologyRoute("/technology/pan-nationalism", new URLSearchParams())).toEqual({
      mode: "list",
      orientation: null,
      category: null,
      selectedKey: "pan-nationalism",
      countryTag: "",
    });
  });

  it("cleans Paradox inline icon macros without duplicating localized terms", () => {
    const i18n = makeI18n("zh-Hans");
    expect(cleanTechnologyText("@inf!影响力", i18n)).toBe("影响力");
    expect(cleanTechnologyText("人口@bur!行政力花费乘数", i18n)).toBe("人口行政力花费乘数");
    expect(cleanTechnologyText("#bold 工业化#!与@aut!权威力", i18n)).toBe("工业化与权威力");
  });

  it("resolves modifier polarity accurately across positive, inverse, boolean, and neutral keys", () => {
    expect(
      resolveTechnologyModifierTone({
        key: "country_influence_mult",
        value: 0.25,
      }),
    ).toBe("positive");
    expect(
      resolveTechnologyModifierTone({
        key: "country_loan_interest_rate_add",
        value: -0.02,
      }),
    ).toBe("positive");
    expect(
      resolveTechnologyModifierTone({
        key: "state_bureaucracy_population_base_cost_factor_mult",
        value: 0.1,
      }),
    ).toBe("negative");
    expect(
      resolveTechnologyModifierTone({
        key: "country_higher_leverage_from_economic_dependence_bool",
        value_raw: "yes",
      }),
    ).toBe("positive");
    expect(
      resolveTechnologyModifierTone({
        key: "state_capitalists_pol_str_mult",
        value: 0.2,
      }),
    ).toBe("neutral");
  });

  it("prevents cross-entity Mod change bubble-up while keeping intrinsic VC/RA changes", () => {
    const intrinsicAdjusted: TechnologyRecord = {
      key: "railways",
      vc_change_kind: "adjusted",
      vc_change_fields: ["modifiers"],
    };
    const bubbleUpOnly: TechnologyRecord = {
      key: "stock_exchange",
      vc_change_kind: "adjusted",
      vc_change_fields: ["references", "referenced_companies"],
    };
    const vcAdded: TechnologyRecord = {
      key: "united_fruit_banana_tech",
      vc_change_kind: "added",
    };

    expect(normalizeModChange(intrinsicAdjusted, "victorian-century")).toEqual({
      source: "VC",
      kind: "adjusted",
      fields: ["modifiers"],
    });
    expect(normalizeModChange(bubbleUpOnly, "victorian-century")).toBeNull();
    expect(normalizeModChange(vcAdded, "victorian-century")).toEqual({
      source: "VC",
      kind: "added",
      fields: undefined,
    });
  });

  it("builds 5-era tree graph layout with fixed coordinates, auto-placement for modded techs, edges, and era lanes", () => {
    const i18n = makeI18n("zh-Hans", {
      "technology:manufacturies.name": "工场手工业",
      "technology:shaft_mining.name": "竖井采矿",
      "technology:custom_mod_tech.name": "自定义模组科技",
    });
    const techs: TechnologyRecord[] = [
      {
        key: "manufacturies",
        category: "production",
        era: "era_1",
        prerequisites: [],
        unlocks: ["shaft_mining"],
        loc: { name: "technology:manufacturies.name" },
      },
      {
        key: "shaft_mining",
        category: "production",
        era: "era_1",
        prerequisites: ["manufacturies"],
        unlocks: ["custom_mod_tech"],
        loc: { name: "technology:shaft_mining.name" },
      },
      {
        key: "custom_mod_tech",
        category: "production",
        era: "era_2",
        prerequisites: ["shaft_mining"],
        unlocks: [],
        loc: { name: "technology:custom_mod_tech.name" },
      },
    ];

    const layout = buildTechnologyGraphLayout(techs, "production", DEFAULT_TECHNOLOGY_ERAS, i18n, "horizontal");
    expect(layout.orientation).toBe("horizontal");
    expect(layout.nodes.size).toBe(3);
    expect(layout.edges).toHaveLength(2);
    expect(layout.eraLanes.map((l) => l.era.key)).toEqual(["era_1", "era_2"]);
    expect(layout.edges[0].path.startsWith("M")).toBe(true);
    // Horizontal flow: prerequisite sits strictly to the left of child even within the same era
    expect(layout.nodes.get("manufacturies")!.x).toBeLessThan(layout.nodes.get("shaft_mining")!.x);
    expect(layout.nodes.get("shaft_mining")!.x).toBeLessThan(layout.nodes.get("custom_mod_tech")!.x);

    const vLayout = buildTechnologyGraphLayout(techs, "production", DEFAULT_TECHNOLOGY_ERAS, i18n, "vertical");
    expect(vLayout.orientation).toBe("vertical");
    expect(vLayout.nodes.size).toBe(3);
    expect(vLayout.edges).toHaveLength(2);

    const byKey = new Map(techs.map((t) => [t.key, t]));
    const rel = collectDirectTechRelations("shaft_mining", byKey);
    expect([...rel.prereqKeys]).toEqual(["manufacturies"]);
    expect([...rel.unlockKeys]).toEqual(["custom_mod_tech"]);
  });

  it("computes recursive upstream/downstream lineage, cumulative innovation cost, country tech status, and micro-badges", () => {
    const i18n = makeI18n("zh-Hans", {
      "item:0:pm_test.name": "测试生产方式",
    });
    const techs: TechnologyRecord[] = [
      { key: "t1", category: "production", era: "era_1", era_cost: 7500, prerequisites: [], unlocks: ["t2"] },
      { key: "t2", category: "production", era: "era_2", era_cost: 10000, prerequisites: ["t1"], unlocks: ["t3"] },
      {
        key: "t3",
        category: "production",
        era: "era_3",
        era_cost: 12500,
        prerequisites: ["t2"],
        unlocks: ["t4"],
        modifiers: [{ key: "country_influence_mult", value: 0.1 }],
        references: {
          production_methods: [{ key: "pm_test", loc: { name: "item:0:pm_test.name" } }],
          buildings: [{ key: "building_steel_mills" }],
          laws: [{ key: "law_laissez_faire" }],
        },
      },
      { key: "t4", category: "production", era: "era_4", era_cost: 15000, prerequisites: ["t3"], unlocks: [] },
      { key: "sericulture", category: "production", era: "era_1", era_cost: 7500, prerequisites: [] },
    ];
    const byKey = new Map(techs.map((t) => [t.key, t]));

    const lineage = collectTechLineageGraph("t3", byKey);
    expect([...lineage.directPrereqKeys]).toEqual(["t2"]);
    expect([...lineage.indirectPrereqKeys]).toEqual(["t1"]);
    expect([...lineage.directUnlockKeys]).toEqual(["t4"]);
    expect(lineage.directPrereqEdgeIds.has("t2->t3")).toBe(true);
    expect(lineage.indirectPrereqEdgeIds.has("t1->t2")).toBe(true);
    expect(lineage.directUnlockEdgeIds.has("t3->t4")).toBe(true);

    const country: CountryRecord = {
      tag: "GBR",
      existsAtStart: true,
      startingTechnologyEras: ["era_1"],
    };
    const owned = getCountryOwnedTechSet(country, techs);
    expect(owned.has("t1")).toBe(true);
    expect(owned.has("sericulture")).toBe(false);
    expect(getTechCountryResearchStatus(techs[0], owned)).toBe("researched");
    expect(getTechCountryResearchStatus(techs[1], owned)).toBe("available");
    expect(getTechCountryResearchStatus(techs[2], owned)).toBe("locked");
    expect(getTechCountryResearchStatus(techs[4], owned)).toBe("locked");

    const summary = computeTechPathInnovationSummary("t3", byKey, DEFAULT_TECHNOLOGY_ERAS, owned);
    expect(summary).not.toBeNull();
    expect(summary!.totalTechCount).toBe(3);
    expect(summary!.prerequisiteCount).toBe(2);
    expect(summary!.totalInnovationCost).toBe(30000);
    expect(summary!.countryOwnedCount).toBe(1);
    expect(summary!.remainingInnovationCost).toBe(22500);

    const badges = summarizeTechNodeMicroBadges(techs[2], i18n);
    expect(badges.map((b) => `${b.kind}:${b.count}`)).toEqual(["pm:1", "building:1", "law:1", "modifier:1"]);
  });

  it("aggregates 1836 starting countries per technology sorted by Great Power rank and never grants unresearchable techs via era", () => {
    const i18n = makeI18n("zh-Hans");
    const techs: TechnologyRecord[] = [
      { key: "sericulture", category: "production", era: "era_1" },
      { key: "united_fruit_banana_tech", category: "production", era: "era_1" },
      { key: "enclosure", category: "production", era: "era_1" },
      { key: "railways", category: "production", era: "era_2" },
    ];
    const countries: CountryRecord[] = [
      {
        tag: "SIA",
        existsAtStart: true,
        countryType: "unrecognized",
        tier: "kingdom",
        startingPopulation: 5_000_000,
        startingTechnologies: [{ key: "sericulture" }],
      },
      {
        tag: "GBR",
        existsAtStart: true,
        countryType: "recognized",
        tier: "empire",
        startingPopulation: 25_000_000,
        startingTechnologyEras: ["era_1"],
        startingTechnologies: [{ key: "railways" }],
      },
      {
        tag: "CHI",
        existsAtStart: true,
        countryType: "unrecognized",
        tier: "empire",
        startingPopulation: 380_000_000,
        startingTechnologies: [{ key: "sericulture" }],
      },
      {
        tag: "GHOST",
        existsAtStart: false,
        countryType: "recognized",
        tier: "empire",
        startingTechnologies: [{ key: "railways" }],
      },
    ];

    const map = buildTechnologyStartingCountriesMap(techs, countries, {
      i18n,
      byStateRegion: new Map(),
    });

    // Unresearchable techs (sericulture, united_fruit_banana_tech) are NEVER granted by startingTechnologyEras: ["era_1"]
    expect(map.get("sericulture")?.map((c) => c.tag)).toEqual(["CHI", "SIA"]);
    expect(map.get("united_fruit_banana_tech")).toBeUndefined();
    // Normal era_1 tech IS granted by startingTechnologyEras
    expect(map.get("enclosure")?.map((c) => c.tag)).toEqual(["GBR"]);
    // Non-starting countries are excluded
    expect(map.get("railways")?.map((c) => c.tag)).toEqual(["GBR"]);
    expect(isTechnologyUnresearchable(techs[0])).toBe(true);
    expect(isTechnologyUnresearchable(techs[1])).toBe(true);
    expect(isTechnologyUnresearchable(techs[3])).toBe(false);
  });

  it("builds reverse state trait impacts index for modifier changes, disables, and colonization", () => {
    const i18n = makeI18n("zh-Hans", {
      "trait:state_trait_malaria.name": "疟疾",
      "trait:state_trait_alps.name": "阿尔卑斯山脉",
      "mod:state_construction_mult.name": "地区建造效率",
    });
    const regions: StateRegionRecord[] = [
      {
        key: "STATE_CONGO",
        traits: [
          {
            key: "state_trait_malaria",
            disabling_technologies: [{ key: "quinine" }],
            required_techs_for_colonization: [{ key: "quinine" }],
            loc: { name: "trait:state_trait_malaria.name" },
          },
        ],
      },
      {
        key: "STATE_SWITZERLAND",
        traits: [
          {
            key: "state_trait_alps",
            technology_modifiers: [
              {
                technologies: [{ key: "dynamite" }],
                modifiers: [
                  {
                    key: "state_construction_mult",
                    value: 0.1,
                    loc: { name: "mod:state_construction_mult.name" },
                  },
                ],
              },
            ],
            loc: { name: "trait:state_trait_alps.name" },
          },
        ],
      },
    ];

    const impacts = buildTechnologyStateTraitImpactsMap(regions, i18n);
    expect(impacts.get("quinine")?.map((e) => e.kind)).toEqual(["disable", "colonize"]);
    expect(impacts.get("dynamite")).toHaveLength(1);
    expect(impacts.get("dynamite")![0].traitName).toBe("阿尔卑斯山脉");
    expect(impacts.get("dynamite")![0].modifiers[0].tone).toBe("positive");

    const grouped = groupTechnologyStateTraitImpacts([
      impacts.get("dynamite")![0],
      {
        ...impacts.get("dynamite")![0],
        trait: { key: "state_trait_andes" },
        traitName: "安第斯山脉",
      },
    ]);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].traits.map((t) => t.traitName)).toEqual(["阿尔卑斯山脉", "安第斯山脉"]);
  });

  it("handles minimal RA technology payloads gracefully and resolves reference icons & labels", () => {
    const i18n = makeI18n("zh-Hans", {
      "item:0:mobilization_option_rail_transport.name": "铁路运输",
      "item:0:pm_dye_workshops.name": "染料工坊",
    });
    const raTech: TechnologyRecord = {
      key: "academia",
      era: "era_1",
      category: "society",
      icon: "gfx/interface/icons/invention_icons/academia.dds",
    };

    expect(getTechnologyEraCost(raTech, DEFAULT_TECHNOLOGY_ERAS)).toBe(7500);
    expect(getTechnologyEraLabel("era_1", DEFAULT_TECHNOLOGY_ERAS, i18n)).toBe("时代 I");
    expect(resolveTechnologyIconUrl(raTech.icon, raTech.key, "vic3")).toBe(
      "/assets/technologies/academia.webp",
    );
    expect(resolveTechnologyIconUrl(raTech.icon, raTech.key, "victorian-century")).toBe(
      "/vc/assets/technologies/academia.webp",
    );
    expect(
      resolveTechnologyIconUrl("gfx/interface/icons/invention_icons/kamikaze.png", "IUJ", "realism-ai"),
    ).toBe("/ra/assets/technologies/kamikaze.webp");
    expect(
      resolveTechnologyReferenceIconUrl(
        { key: "british_dominion", icon_path: "assets/diplomatic-actions/british_dominion.webp" },
        "diplomatic-action",
        "victorian-century",
      ),
    ).toBe("/vc/assets/diplomatic-actions/british_dominion.webp");
    expect(
      resolveTechnologyReferenceIconUrl(
        { key: "transfer_fleet_by_select_ship", icon_path: "assets/treaty-articles/transfer_fleet_by_select_ship.webp" },
        "treaty-article",
        "victorian-century",
      ),
    ).toBe("/vc/assets/treaty-articles/transfer_fleet_by_select_ship.webp");
    expect(
      resolveTechnologyReferenceLabel(
        { key: "mobilization_option_rail_transport", loc: { name: "mobilization_option_rail_transport" } },
        "mobilization-option",
        i18n,
      ),
    ).toBe("铁路运输");
    expect(
      resolveTechnologyReferenceIconUrl(
        { key: "law_monarchy" },
        "law",
        "vic3",
      ),
    ).toBe("/assets/laws/law_monarchy.webp");
    expect(
      resolveTechnologyReferenceIconUrl(
        { key: "law_monarchy" },
        "law",
        "victorian-century",
      ),
    ).toBe("/assets/laws/law_monarchy.webp");
    expect(
      resolveTechnologyReferenceIconUrl(
        { key: "law_imperial_examination", icon: "gfx/interface/icons/law_icons/imperial_examination.dds" },
        "law",
        "victorian-century",
      ),
    ).toBe("/vc/assets/laws/imperial_examination.webp");
    expect(
      resolveTechnologyReferenceIconUrl(
        { key: "company_test", icon: "gfx/interface/icons/company_icons/test_co.dds" },
        "company",
        "vic3",
      ),
    ).toBe("/assets/companies/test_co.png");
    expect(
      resolveTechnologyReferenceIconUrl(
        { key: "company_test", icon: "gfx/interface/icons/company_icons/test_co.dds" },
        "company",
        "victorian-century",
      ),
    ).toBe("/vc/assets/companies/test_co.png");
    expect(
      resolveTechnologyReferenceIconUrl(
        { key: "company_test", icon: "gfx/interface/icons/company_icons/test_co.dds" },
        "company",
        "realism-ai",
      ),
    ).toBe("/ra/assets/companies/test_co.png");
    expect(
      dedupeTechnologyReferences(
        [
          { key: "pm_dye_a", loc: { name: "item:0:pm_dye_workshops.name" } },
          { key: "pm_dye_b", loc: { name: "item:0:pm_dye_workshops.name" } },
        ],
        "production-method",
        i18n,
      ),
    ).toHaveLength(1);
    expect(normalizePartyKeyFromTechRef("free_trade")).toBe("free_trade_party");
    expect(normalizePartyKeyFromTechRef("free_trade_party")).toBe("free_trade_party");
  });

  it("extracts script sections and filters by category, era, mod change, and query", () => {
    const i18n = makeI18n("zh-Hans", {
      "technology:feminism.name": "女权主义",
      "technology:general_staff.name": "总参谋部",
    });
    const techs: TechnologyRecord[] = [
      {
        key: "feminism",
        category: "society",
        era: "era_3",
        on_researched: "{ set_variable = feminism_researched }",
        loc: { name: "technology:feminism.name" },
      },
      {
        key: "general_staff",
        category: "military",
        era: "era_2",
        ai_weight: "{ value = 100 }",
        vc_change_kind: "adjusted",
        vc_change_fields: ["ai_weight"],
        loc: { name: "technology:general_staff.name" },
      },
    ];

    expect(buildTechnologyScriptSections(techs[0], "zh-Hans")).toHaveLength(1);
    expect(buildTechnologyScriptSections(techs[1], "en")[0].mode).toBe("weight");

    expect(
      filterTechnologies(techs, {
        category: "military",
        modChange: "adjusted",
        searchQuery: "总参",
        siteId: "victorian-century",
        i18n,
      }).map((t) => t.key),
    ).toEqual(["general_staff"]);
  });

  it("never pierces any card interior across same-row or multi-row vertical and horizontal edges", () => {
    const parseOrthogonalVertices = (d: string): Array<{ x: number; y: number }> => {
      const pts: Array<{ x: number; y: number }> = [];
      const tokens = d.match(/[MLQ][^MLQ]*/g) || [];
      for (const tok of tokens) {
        const cmd = tok[0];
        const nums = tok
          .slice(1)
          .trim()
          .split(/[\s,]+/)
          .map(Number);
        if (cmd === "M" || cmd === "L") {
          pts.push({ x: nums[0], y: nums[1] });
        } else if (cmd === "Q") {
          // Corner vertex of the rounded bend is (nums[0], nums[1])
          pts.push({ x: nums[0], y: nums[1] });
          pts.push({ x: nums[2], y: nums[3] });
        }
      }
      return pts;
    };

    const segmentPiercesNodeInterior = (
      a: { x: number; y: number },
      b: { x: number; y: number },
      n: { x: number; y: number; width: number; height: number },
    ): boolean => {
      const eps = 1.5;
      const left = n.x + eps;
      const right = n.x + n.width - eps;
      const top = n.y + eps;
      const bottom = n.y + n.height - eps;
      if (Math.abs(a.y - b.y) < 0.5) {
        const y = a.y;
        const minX = Math.min(a.x, b.x);
        const maxX = Math.max(a.x, b.x);
        return y > top && y < bottom && maxX > left && minX < right;
      }
      if (Math.abs(a.x - b.x) < 0.5) {
        const x = a.x;
        const minY = Math.min(a.y, b.y);
        const maxY = Math.max(a.y, b.y);
        return x > left && x < right && maxY > top && minY < bottom;
      }
      return false;
    };

    // Reproduce exact society Era III same-row case: pan-nationalism -> corporatism across 3 intervening cards
    const i18n = makeI18n("zh-Hans", {});
    const societySample: TechnologyRecord[] = [
      { key: "nationalism", category: "society", era: "era_2", prerequisites: [] },
      { key: "egalitarianism", category: "society", era: "era_2", prerequisites: [] },
      { key: "labor_movement", category: "society", era: "era_2", prerequisites: ["egalitarianism"] },
      { key: "pan-nationalism", category: "society", era: "era_3", prerequisites: ["nationalism"] },
      { key: "human_rights", category: "society", era: "era_3", prerequisites: ["egalitarianism"] },
      { key: "civilizing_mission", category: "society", era: "era_3", prerequisites: ["nationalism"] },
      { key: "anarchy", category: "society", era: "era_3", prerequisites: ["egalitarianism"] },
      { key: "corporatism", category: "society", era: "era_3", prerequisites: ["pan-nationalism", "labor_movement"] },
      { key: "political_agitation", category: "society", era: "era_4", prerequisites: ["corporatism"] },
    ];

    for (const orientation of ["vertical", "horizontal"] as const) {
      const layout = buildTechnologyGraphLayout(
        societySample,
        "society",
        DEFAULT_TECHNOLOGY_ERAS,
        i18n,
        orientation,
      );
      for (const edge of layout.edges) {
        const verts = parseOrthogonalVertices(edge.path);
        for (let i = 0; i < verts.length - 1; i += 1) {
          for (const node of layout.orderedNodes) {
            expect(
              segmentPiercesNodeInterior(verts[i], verts[i + 1], node),
              `${orientation} edge ${edge.id} pierced node ${node.technology.key}: ${edge.path}`,
            ).toBe(false);
          }
        }
      }
    }
  });

  it("parses and sanitizes ?country=TAG query parameter and estimates research duration", () => {
    const parsedTree = parseTechnologyRoute(
      "/technology/steel_railway_cars",
      new URLSearchParams("view=tree&layout=vertical&country=gbr"),
    );
    expect(parsedTree.mode).toBe("tree");
    expect(parsedTree.orientation).toBe("vertical");
    expect(parsedTree.selectedKey).toBe("steel_railway_cars");
    expect(parsedTree.countryTag).toBe("GBR");

    const parsedDirty = parseTechnologyRoute(
      "/technology/tree/production",
      new URLSearchParams("country=<script>"),
    );
    expect(parsedDirty.countryTag).toBe("");

    expect(estimateTechnologyResearchDuration(12500, 125)).toEqual({ weeks: 100, years: 1.9 });
    expect(estimateTechnologyResearchDuration(10000, 50)).toEqual({ weeks: 200, years: 3.8 });
    expect(estimateTechnologyResearchDuration(0, 50)).toEqual({ weeks: 0, years: 0 });
    expect(estimateTechnologyResearchDuration(10000, 0)).toBeNull();
  });

  it("computes exact vanilla 1.15.3 innovation cap, excess-to-spread, and Power Bloc Advanced Research 1/2/3", () => {
    // 50% literacy -> cap = 50 + 75 = 125; 100 universities @ Philosophy (1.5) -> gross = 50 + 150 = 200
    // Power Bloc Tier 3 @ Lv.5 school -> +25% spread, -25% ahead penalty, +25 cap (cap becomes 150)
    // Philips prosperity -> +5% gross innovation (200 * 1.05 = 210), +15 cap (cap becomes 165)
    // Excess = 210 - 165 = 45 -> +9 spread; base spread = 25 + 37.5 + 9 = 71.5; * (1 + 0.25 PB + 0.25 Protected Speech) = 107.25
    const rates = computeResearchRates(
      {
        ...DEFAULT_RESEARCH_SIMULATOR_CONFIG,
        literacyPct: 50,
        universityLevels: 100,
        universityPm: "philosophy",
        powerBlocResearchTier: 3,
        schoolInstitutionLevel: 5,
        freeSpeechLaw: "protected_speech",
        activePresetIds: ["company_philips"],
      },
      "production",
    );
    expect(rates.grossWeeklyInnovation).toBeCloseTo(210, 4);
    expect(rates.innovationCap).toBeCloseTo(165, 4);
    expect(rates.effectiveActiveInnovation).toBeCloseTo(165, 4);
    expect(rates.excessInnovation).toBeCloseTo(45, 4);
    expect(rates.excessSpreadBonus).toBeCloseTo(9, 4);
    expect(rates.powerBlocSpreadMult).toBeCloseTo(0.25, 4);
    expect(rates.powerBlocAheadPenaltyMult).toBeCloseTo(-0.25, 4);
    expect(rates.powerBlocCapAdd).toBe(25);
    expect(rates.effectiveAheadPenaltyFactor).toBeCloseTo(0.75, 4);
    expect(rates.effectiveWeeklySpread).toBeCloseTo(107.25, 4);
  });

  it("calculates dynamic ahead-of-time penalty and compares no-spread vs targeted vs random spread", () => {
    const techs: TechnologyRecord[] = [
      { key: "e1_a", category: "production", era: "era_1", prerequisites: [] },
      { key: "e1_b", category: "production", era: "era_1", prerequisites: [] },
      { key: "e1_special", category: "production", era: "era_1", can_research: false, prerequisites: [] },
      { key: "e2_a", category: "production", era: "era_2", prerequisites: ["e1_a"] },
      { key: "e2_b", category: "production", era: "era_2", prerequisites: ["e1_a"] },
      { key: "e3_target", category: "production", era: "era_3", prerequisites: ["e2_a"] },
    ];
    const byKey = new Map(techs.map((t) => [t.key, t]));

    // With e1_a and e2_a researched, e1_b (era 1 -> gap 2) and e2_b (era 2 -> gap 1) are missing;
    // e1_special is can_research=false so it MUST NOT add ahead-of-time penalty!
    // Penalty = 12500 * 0.25 * (2 + 1) = 9375
    const pen = computeTechAheadOfTimePenalty(
      byKey.get("e3_target")!,
      techs,
      new Set(["e1_a", "e2_a"]),
      DEFAULT_TECHNOLOGY_ERAS,
      1,
    );
    expect(pen.unresearchedPriorCount).toBe(2);
    expect(pen.weightedEraGapSum).toBe(3);
    expect(pen.penaltyCost).toBe(9375);
    expect(pen.effectiveCost).toBe(21875);

    // Compare spread modes starting from e1_a already owned
    const owned = new Set(["e1_a"]);
    const baseCfg = {
      ...DEFAULT_RESEARCH_SIMULATOR_CONFIG,
      literacyPct: 60,
      universityLevels: 40,
      universityPm: "philosophy" as const,
      powerBlocResearchTier: 3 as const,
      schoolInstitutionLevel: 5,
    };
    const simNone = simulateTechnologyResearchPlan(
      "e3_target",
      techs,
      byKey,
      DEFAULT_TECHNOLOGY_ERAS,
      { ...baseCfg, spreadMode: "none" },
      owned,
    )!;
    const simSpecified = simulateTechnologyResearchPlan(
      "e3_target",
      techs,
      byKey,
      DEFAULT_TECHNOLOGY_ERAS,
      { ...baseCfg, spreadMode: "specified", specifiedSpreadQueue: ["e1_b", "e2_b"] },
      owned,
    )!;
    const simRandom = simulateTechnologyResearchPlan(
      "e3_target",
      techs,
      byKey,
      DEFAULT_TECHNOLOGY_ERAS,
      { ...baseCfg, spreadMode: "random", randomSeed: 1 },
      owned,
    )!;

    // Specified spread clears e1_b then e2_b -> strictly faster than no spread
    expect(simNone.totalAheadPenaltyCost).toBeGreaterThan(0);
    expect(simSpecified.totalWeeks).toBeLessThan(simNone.totalWeeks);
    expect(simSpecified.specifiedQueueConsumedCount).toBeGreaterThanOrEqual(1);
    expect(simRandom.p20Weeks).toBeLessThanOrEqual(simRandom.p50Weeks);
    expect(simRandom.p50Weeks).toBeLessThanOrEqual(simRandom.p80Weeks);
    expect(simRandom.totalWeeks).toBeLessThanOrEqual(simNone.totalWeeks);

    // Verify strict E1 -> E2 -> E3 era monotonicity for random spread steps (never skips E1 to spread E2+)
    const spreadSteps = simRandom.steps.filter((s) => s.completedBy === "spread");
    for (let i = 1; i < spreadSteps.length; i += 1) {
      expect(spreadSteps[i].eraNumber).toBeGreaterThanOrEqual(spreadSteps[i - 1].eraNumber);
    }

    // Verify toggleUnlockedTechWithDeps cascades prerequisites ON and dependents OFF
    const toggledOn = toggleUnlockedTechWithDeps(new Set(), "e3_target", techs, byKey);
    expect(toggledOn.has("e1_a")).toBe(true);
    expect(toggledOn.has("e2_a")).toBe(true);
    expect(toggledOn.has("e3_target")).toBe(true);
    const toggledOff = toggleUnlockedTechWithDeps(toggledOn, "e1_a", techs, byKey);
    expect(toggledOff.has("e1_a")).toBe(false);
    expect(toggledOff.has("e2_a")).toBe(false);
    expect(toggledOff.has("e3_target")).toBe(false);

    // Verify suggested optimal spread queue orders E1 before E2
    const suggested = suggestOptimalSpreadQueue("e3_target", techs, byKey, owned);
    expect(suggested[0]).toBe("e1_b");

    // Verify specified mode strictly honors player-designated spread target (never stolen by active research)
    const simSpecifiedDirect = simulateTechnologyResearchPlan(
      "e3_target",
      techs,
      byKey,
      DEFAULT_TECHNOLOGY_ERAS,
      { ...baseCfg, spreadMode: "specified", specifiedSpreadQueue: ["e3_target"] },
      new Set(["e1_a", "e2_a"]),
    )!;
    expect(simSpecifiedDirect.steps).toHaveLength(1);
    expect(simSpecifiedDirect.steps[0].completedBy).toBe("spread");

    // Verify 1836 country starting law extraction (e.g., CHI Canton System + Traditionalism + No Schools + Censorship)
    const chiLaws = extractCountryStartingLawConfig({
      tag: "CHI",
      startingLaws: [
        { key: "law_censorship" },
        { key: "law_canton_system" },
        { key: "law_traditionalism" },
        { key: "law_no_schools" },
      ],
    });
    expect(chiLaws).toEqual({
      freeSpeechLaw: "censorship",
      tradePolicyLaw: "canton_system",
      lawPresetIds: ["law_traditionalism", "law_no_schools"],
    });

    // Verify topological batch queue sorting puts same-era parents before children
    const sameEraChain: TechnologyRecord[] = [
      { key: "child_tech", category: "production", era: "era_2", prerequisites: ["parent_tech"] },
      { key: "parent_tech", category: "production", era: "era_2", prerequisites: [] },
    ];
    expect(sortTechsTopologicallyForQueue(sameEraChain, new Set())).toEqual([
      "parent_tech",
      "child_tech",
    ]);
  });
});
