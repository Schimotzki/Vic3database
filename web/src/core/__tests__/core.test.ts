import { describe, expect, it } from "vitest";
import {
  buildCultureFilterCatalog,
  getCultureRelation,
  getCultureRelationForState,
  getReligionDevoutFlavorDisplayName,
  getReligionIconUrl,
  groupReligionsByHierarchy,
  isIndigenousCulture,
  matchesCultureFilters,
  normalizeGameRelativePath,
  resolveGroupedStartingObsessionTraces,
  resolveReligionFlavorScripts,
  resolveReligionFlavorScriptTrace,
  sortReligionDevoutFlavors,
  type CultureFilterState,
} from "../domain/culture-engine";
import {
  buildIdeologyUsageIndex,
  buildInterestGroupVariants,
  cleanGameDescriptionText,
  computePartyTone,
  filterAndSortIdeologies,
  formatPartyVariantName,
  getDevoutReligionKeyForVariant,
  getIdeologyTypeKey,
  getPartyDynamicMechanismNote,
  groupIdeologyLawStances,
  groupUniquePartyVariants,
  partitionPopAttractionEntries,
  resolveIdeologyIconUrl,
  resolveLawIconUrl,
  sortPartiesForBoard,
} from "../domain/politics-engine";
import {
  buildAmendmentDisambiguatorMap,
  buildAmendmentScriptGroups,
  buildAmendmentStartingCountriesMap,
  buildAmendmentTree,
  buildIdeologyDisambiguatorMap,
  buildLawIdeologyStances,
  buildLawScriptSections,
  buildLawTree,
  getAmendmentTaxModifierRows,
  lawAmendmentHasFeature,
  resolveLawModifierTone,
  resolveLawStanceSourceKey,
} from "../domain/law-engine";
import {
  buildCleanUrl,
  buildLibrarySwitchUrl,
  parseLocationUrl,
} from "../router";
import {
  aggregateStates,
  compareStateResourcesWithBaseline,
  getStateMapiBonus,
  hasPositiveResource,
  matchesRegionFilter,
  summarizeStateResources,
} from "../domain/region-resource-engine";
import {
  extractTraitTechRules,
  formatTraitExcelSummary,
  formatTraitModifier,
  getModifierEffectTone,
  getStateTraitCategoryLabel,
  getTraitSubtypeKeys,
} from "../domain/state-trait-engine";
import {
  evaluateStateIncorporation,
} from "../domain/incorporation-engine";
import { buildXlsxBytes } from "../export/xlsx-exporter";
import {
  decodeMapPayload,
  decodeRleDownsampledUint16,
  decodeRleDownsampledUint8,
} from "../map/map-engine";
import {
  getAcceptanceChurchLaws,
  getAcceptanceCitizenshipLaws,
} from "../domain/pop-qualifications-engine";
import { buildMapLayer, buildingIconUrlByKey, stateTraitIconUrl } from "../map/map-layers";
import { normalizeModChange } from "../site-manifest";
import type { CountryRecord } from "../types";
import type { I18nRuntime } from "../i18n";
import {
  characterPortraitUrl,
  evaluateCountryStartNameVariant,
  formatIgTraitModifierValue,
  getCountryCultureTraits,
  getCountryDefaultFlagUrl,
  getCountryDisplayName,
  getCountryLocationStrategicRegions,
  getCountryMapTerritory,
  getStrategicRegionContinentKey,
  ideologyIconUrl,
  isCivilWarCountry,
  isEasterEggCountry,
  matchesCountryFilters,
  sortCountries,
  sortIgTraitKeysByApproval,
  sortIgTraitsForCountry,
  summarizeCountryStartingResources,
  type CountryEngineContext,
  type CountryFilterState,
} from "../domain/country-engine";

describe("2.x router compatibility", () => {
  it("parses clean multilingual subsite paths", () => {
    const parsed = parseLocationUrl("/en/vc/law/law_peasant_levies", "?v=1.15.3", "");
    expect(parsed.locale).toBe("en");
    expect(parsed.siteId).toBe("victorian-century");
    expect(parsed.routePath).toBe("/law/law_peasant_levies");
    expect(parsed.versionParam).toBe("1.15.3");
  });

  it("parses legacy hash URLs with ?lang= and tool query parameters", () => {
    const parsed = parseLocationUrl(
      "/index.html",
      "?lang=en",
      "#/building/output?b=building_tooling_workshop&lvl=10&gt=25",
    );
    expect(parsed.fromLegacyHash).toBe(true);
    expect(parsed.locale).toBe("en");
    expect(parsed.siteId).toBe("vic3");
    expect(parsed.routePath).toBe("/building/output");
    expect(parsed.query.get("b")).toBe("building_tooling_workshop");
    expect(parsed.query.get("lvl")).toBe("10");
    expect(parsed.query.get("gt")).toBe("25");
  });

  it("preserves route and query params when switching vanilla <-> VC", () => {
    const current = parseLocationUrl(
      "/zh/building/output",
      "?b=building_steel_mills&lvl=5",
      "",
    );
    const vcUrl = buildLibrarySwitchUrl("victorian-century", current);
    expect(vcUrl).toBe("/zh/vc/building/output?b=building_steel_mills&lvl=5");
  });

  it("falls back to home when switching to a restricted subsite", () => {
    const current = parseLocationUrl("/zh/law/amendments", "", "");
    const erwrUrl = buildLibrarySwitchUrl("real-world-resources", current);
    expect(erwrUrl).toBe("/zh/explorable-real-world-resources");
  });

  it("builds canonical clean URLs", () => {
    const url = buildCleanUrl({
      siteId: "vic3",
      locale: "zh-Hans",
      routePath: "/law/amendments",
    });
    expect(url).toBe("/zh/law/amendments");
  });

  it("supports direct cross-site target URL construction preserving locale and query", () => {
    const current = parseLocationUrl("/zh/ra/modifiers", "?q=throughput", "");
    const vanillaTarget = buildCleanUrl({
      siteId: "vic3",
      locale: current.locale,
      routePath: current.routePath,
      query: current.query,
    });
    expect(vanillaTarget).toBe("/zh/modifiers?q=throughput");

    const vcWorkTarget = buildCleanUrl({
      siteId: "victorian-century",
      locale: current.locale,
      routePath: "/",
    });
    expect(vcWorkTarget).toBe("/zh/vc");

    const trrrWorkTarget = buildCleanUrl({
      siteId: "tr-rr-compat",
      locale: current.locale,
      routePath: "/region",
    });
    expect(trrrWorkTarget).toBe("/zh/tr-rr-compat/region");
  });

  it("routes /developer back to target site home on generic library switch", () => {
    const devRoute = parseLocationUrl("/zh/developer", "", "");
    expect(buildLibrarySwitchUrl("victorian-century", devRoute)).toBe("/zh/vc");
    expect(buildLibrarySwitchUrl("tr-rr-compat", devRoute)).toBe("/zh/tr-rr-compat");
  });
});

describe("RegionResourceEngine", () => {
  it("sums capped, discovered, and undiscovered resources accurately", () => {
    const summary = summarizeStateResources({
      key: "STATE_SILESIA",
      arable_land: 120,
      capped_resources: { bg_coal_mining: 40, bg_iron_mining: 0 },
      discoverable_resources: [
        { type: "bg_coal_mining", discovered_amount: 10, undiscovered_amount: 20 },
        { type: "bg_oil_extraction", discovered_amount: 0, undiscovered_amount: 15 },
      ],
    });
    expect(summary.arableLand).toBe(120);
    expect(summary.resources.bg_coal_mining).toEqual({
      key: "bg_coal_mining",
      capped: 40,
      discovered: 10,
      undiscovered: 20,
      totalPotential: 70,
    });
    expect(summary.resources.bg_iron_mining).toBeUndefined();
    expect(hasPositiveResource({ key: "STATE_SILESIA", capped_resources: { bg_iron_mining: 0 } }, "bg_iron_mining")).toBe(false);
  });

  it("computes native baseline vs mod resource deltas", () => {
    const diff = compareStateResourcesWithBaseline(
      { key: "STATE_TEST", arable_land: 80, capped_resources: { bg_coal_mining: 60 } },
      { key: "STATE_TEST", arable_land: 50, capped_resources: { bg_coal_mining: 40, bg_sulfur_mining: 12 } },
    );
    expect(diff.arable).toEqual({
      key: "arable_land",
      current: 80,
      baseline: 50,
      delta: 30,
      status: "increased",
    });
    expect(diff.resources).toEqual([
      { key: "bg_coal_mining", current: 60, baseline: 40, delta: 20, status: "increased" },
      { key: "bg_sulfur_mining", current: 0, baseline: 12, delta: -12, status: "removed" },
    ]);
  });
  it("supports real data-regions.js array structure for capped and discoverable resources", () => {
    const state = {
      key: "STATE_LOWER_SILESIA",
      arable_land: 95,
      starting_population: 2150000,
      capped_resources: [
        { key: "building_coal_mine", amount: 20 },
        { key: "building_iron_mine", amount: 20 },
        { key: "building_sulfur_mine", amount: 9 },
      ],
      discoverable_resources: [
        { key: "building_gold_field", discovered_amount: 4, undiscovered_amount: 6 },
        { key: "building_oil_rig", amount: 12, discovered_amount: null, undiscovered_amount: null },
      ],
      traits: [
        {
          key: "state_trait_oder_river",
          has_mapi: true,
          modifiers: [{ key: "state_market_access_price_impact", value: 0.05 }],
        },
      ],
      strategic_regions: [{ key: "region_north_germany" }],
    };

    const summary = summarizeStateResources(state);
    expect(summary.arableLand).toBe(95);
    expect(summary.resources.building_coal_mine?.totalPotential).toBe(20);
    expect(summary.resources.building_gold_field).toEqual({
      key: "building_gold_field",
      capped: 0,
      discovered: 4,
      undiscovered: 6,
      totalPotential: 10,
    });
    expect(summary.resources.building_oil_rig?.totalPotential).toBe(12);
    expect(getStateMapiBonus(state)).toBe(0.05);
    expect(hasPositiveResource(state, "building_coal_mine")).toBe(true);
    expect(hasPositiveResource(state, "building_rubber_plantation")).toBe(false);
  });

  it("compares mod state against compact VIC3_VANILLA_REGIONS baseline", () => {
    const modState = {
      key: "STATE_LOWER_SILESIA",
      arable_land: 165,
      capped_resources: [{ key: "building_logging_camp", amount: 28 }],
      discoverable_resources: [{ key: "building_iron_mine", discovered_amount: 24, undiscovered_amount: 0 }],
    };
    const vanillaBaseline = {
      capped: {
        building_logging_camp: 10,
        building_iron_mine: 20,
        building_sulfur_mine: 9,
      },
      discoverable: {},
    };
    const diff = compareStateResourcesWithBaseline(modState, vanillaBaseline);
    const byKey = new Map(diff.resources.map((r) => [r.key, r]));
    expect(byKey.get("building_logging_camp")).toEqual({
      key: "building_logging_camp",
      current: 28,
      baseline: 10,
      delta: 18,
      status: "increased",
    });
    expect(byKey.get("building_iron_mine")?.delta).toBe(4);
    expect(byKey.get("building_sulfur_mine")?.status).toBe("removed");
  });

  it("supports AND / OR multi-condition intersection filters and multi-state aggregation", () => {
    const s1 = {
      key: "STATE_A",
      arable_land: 60,
      starting_population: 1000000,
      capped_resources: [
        { key: "building_coal_mine", amount: 30 },
        { key: "building_iron_mine", amount: 20 },
      ],
      traits: [{ key: "state_trait_river", has_mapi: true, modifiers: [{ key: "state_market_access_price_impact", value: 0.05 }] }],
      strategic_regions: [{ key: "region_central_europe" }],
    };
    const s2 = {
      key: "STATE_B",
      arable_land: 40,
      starting_population: 500000,
      capped_resources: [{ key: "building_coal_mine", amount: 15 }],
      traits: [],
      strategic_regions: [{ key: "region_central_europe" }],
    };

    expect(
      matchesRegionFilter(s1, {
        resourceKeys: ["building_coal_mine", "building_iron_mine"],
        traitKeys: ["state_trait_river"],
        logic: "AND",
      }),
    ).toBe(true);
    expect(
      matchesRegionFilter(s2, {
        resourceKeys: ["building_coal_mine", "building_iron_mine"],
        logic: "AND",
      }),
    ).toBe(false);
    expect(
      matchesRegionFilter(s2, {
        resourceKeys: ["building_coal_mine", "building_iron_mine"],
        logic: "OR",
      }),
    ).toBe(true);

    const agg = aggregateStates([s1, s2]);
    expect(agg.stateCount).toBe(2);
    expect(agg.totalPopulation).toBe(1500000);
    expect(agg.totalArableLand).toBe(100);
    expect(agg.resources.building_coal_mine?.totalPotential).toBe(45);
    expect(agg.resources.building_iron_mine?.totalPotential).toBe(20);
    expect(agg.mapiStateCount).toBe(1);
  });
});

describe("2.x Map Engine & Layer Plugins", () => {
  it("streams RLE into downsampled Uint16Array/Uint8Array without full-res allocation", () => {
    // 4x4 grid: top 2 rows = state 1, bottom 2 rows = state 2
    const runs = [1, 8, 2, 8];
    const u16 = decodeRleDownsampledUint16(runs, 4, 4, 2);
    expect(Array.from(u16)).toEqual([1, 1, 2, 2]);

    const tRuns = [3, 4, 4, 4, 5, 8];
    const u8 = decodeRleDownsampledUint8(tRuns, 4, 4, 2);
    expect(Array.from(u8)).toEqual([3, 3, 5, 5]);
  });

  it("decodes MapDataPayload and builds resource, MAPI, terrain, and delta layers cleanly", () => {
    const grid = decodeMapPayload(
      {
        width: 4,
        height: 4,
        stateKeys: ["", "STATE_LOWER_SILESIA", "STATE_SEA_TEST"],
        ownerKeys: ["", "PRU"],
        terrainKeys: ["", "plains", "ocean"],
        runs: [1, 8, 2, 8],
        ownerRuns: [1, 8, 0, 8],
        terrainRuns: [1, 8, 2, 8],
        statePoles: { STATE_LOWER_SILESIA: { c: 4, p: [[2, 1]] } },
      },
      "desktop",
      new Set(["STATE_SEA_TEST"]),
    );

    expect(grid.width).toBe(4);
    expect(grid.stateIndexBuf[0]).toBe(1);
    expect(grid.statePoles.get("STATE_LOWER_SILESIA")?.x).toBe(2);

    const stateRegions = [
      {
        key: "STATE_LOWER_SILESIA",
        arable_land: 80,
        capped_resources: [{ key: "building_coal_mine", amount: 30 }],
        traits: [
          {
            key: "state_trait_river",
            has_mapi: true,
            modifiers: [{ key: "state_market_access_price_impact", value: 0.05 }],
          },
        ],
      },
      {
        key: "STATE_SEA_TEST",
        arable_land: null,
        strategic_regions: [{ key: "region_test_sea" }],
      },
    ];
    const i18n = { locale: "zh-Hans" as const, uiMessages: {}, dataMessages: {} };

    const resLayer = buildMapLayer({
      mode: "resource",
      siteId: "vic3",
      stateRegions,
      strategicRegions: [],
      i18n,
      resourceKey: "building_coal_mine",
    });
    expect(resLayer.metaByState.get("STATE_LOWER_SILESIA")?.value).toBe(30);
    expect(resLayer.labels[0]?.text).toBe("30");

    const deltaLayer = buildMapLayer({
      mode: "delta",
      siteId: "real-world-resources",
      stateRegions,
      strategicRegions: [],
      vanillaBaseline: { STATE_LOWER_SILESIA: { capped: { building_coal_mine: 20 } } },
      i18n,
      resourceKey: "building_coal_mine",
    });
    expect(deltaLayer.metaByState.get("STATE_LOWER_SILESIA")?.value).toBe(10);
    expect(deltaLayer.labels[0]?.text).toBe("+10");

    // Guard regression: switching from Delta (__all_delta) to Resource heatmap must never zero out the map
    const guardedResLayer = buildMapLayer({
      mode: "resource",
      siteId: "real-world-resources",
      stateRegions,
      strategicRegions: [],
      i18n,
      resourceKey: "__all_delta",
    });
    expect(guardedResLayer.metaByState.get("STATE_LOWER_SILESIA")?.value).toBe(80);
  });
});

describe("IncorporationEngine & XLSX Exporter", () => {
  it("computes incorporated / 2y / 5y / 10y / 15y / 25y accurately", () => {
    const cultures = new Map([
      [
        "north_german",
        {
          key: "north_german",
          heritage: { key: "heritage_germanic", group_key: "heritage_group_european" },
          language: { key: "language_germanophone", group_key: "language_group_germanic" },
          traditions: [{ key: "tradition_central_european" }],
        },
      ],
      [
        "south_german",
        {
          key: "south_german",
          heritage: { key: "heritage_germanic", group_key: "heritage_group_european" },
          language: { key: "language_germanophone", group_key: "language_group_germanic" },
          traditions: [],
        },
      ],
      [
        "dutch",
        {
          key: "dutch",
          heritage: { key: "heritage_germanic", group_key: "heritage_group_european" },
          language: { key: "language_dutch", group_key: "language_group_germanic" },
          traditions: [],
        },
      ],
      [
        "french",
        {
          key: "french",
          heritage: { key: "heritage_francophone", group_key: "heritage_group_european" },
          language: { key: "language_french", group_key: "language_group_romance" },
          traditions: [],
        },
      ],
      [
        "han",
        {
          key: "han",
          heritage: { key: "heritage_han", group_key: "heritage_group_east_asian" },
          language: { key: "language_chinese", group_key: "language_group_sinitic" },
          traditions: [],
        },
      ],
    ]);

    const pru = {
      tag: "PRU",
      capital: "STATE_BRANDENBURG",
      startingStates: ["STATE_BRANDENBURG", "STATE_POSEN"],
      primaryCultures: ["north_german"],
    };

    // Incorporated at start (owned + homeland)
    const r0 = evaluateStateIncorporation({
      state: { key: "STATE_BRANDENBURG", homeland_cultures: [{ key: "north_german" }] },
      country: pru,
      primaryCultureKeys: ["north_german"],
      culturesByKey: cultures,
    });
    expect(r0.incorporatedAtStart).toBe(true);
    expect(r0.years).toBe(2);

    // 5y (same heritage + same language)
    const r5 = evaluateStateIncorporation({
      state: { key: "STATE_BAVARIA", homeland_cultures: [{ key: "south_german" }] },
      country: pru,
      primaryCultureKeys: ["north_german"],
      culturesByKey: cultures,
    });
    expect(r5.incorporatedAtStart).toBe(false);
    expect(r5.years).toBe(5);

    // 10y (same heritage only)
    const r10 = evaluateStateIncorporation({
      state: { key: "STATE_HOLLAND", homeland_cultures: [{ key: "dutch" }] },
      country: pru,
      primaryCultureKeys: ["north_german"],
      culturesByKey: cultures,
    });
    expect(r10.years).toBe(10);

    // 15y (same heritage group)
    const r15 = evaluateStateIncorporation({
      state: { key: "STATE_ILE_DE_FRANCE", homeland_cultures: [{ key: "french" }] },
      country: pru,
      primaryCultureKeys: ["north_german"],
      culturesByKey: cultures,
    });
    expect(r15.years).toBe(15);

    // 25y (no shared group or tradition)
    const r25 = evaluateStateIncorporation({
      state: { key: "STATE_BEIJING", homeland_cultures: [{ key: "han" }] },
      country: pru,
      primaryCultureKeys: ["north_german"],
      culturesByKey: cultures,
    });
    expect(r25.years).toBe(25);
  });

  it("generates a valid PKZIP .xlsx workbook with UTF-8 headers and numeric cells", () => {
    const bytes = buildXlsxBytes({
      name: "地域列表",
      headers: ["地域", "人口", "煤矿"],
      rows: [
        ["下西里西亚", 1919162, 20],
        ["鲁尔", 1500000, 60],
      ],
    });
    // PK\x03\x04 ZIP local header signature
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);
    const decoded = new TextDecoder().decode(bytes);
    expect(decoded).toContain("下西里西亚");
    expect(decoded).toContain("<v>1919162</v>");
  });
});

describe("normalizeModChange", () => {
  it("normalizes legacy vc_change_kind into mod-agnostic mod_change", () => {
    expect(normalizeModChange({ vc_change_kind: "added" }, "victorian-century")).toEqual({
      source: "VC",
      kind: "added",
      fields: undefined,
    });
    expect(normalizeModChange({ vc_change_kind: "adjusted" }, "realism-ai")).toEqual({
      source: "RA",
      kind: "adjusted",
      fields: undefined,
    });
  });

  it("suppresses cross-entity bubble-up mod badges when only derived/reference fields changed", () => {
    expect(
      normalizeModChange(
        { vc_change_kind: "adjusted", vc_change_fields: ["amendments"] },
        "victorian-century",
      ),
    ).toBeNull();
    expect(
      normalizeModChange(
        { vc_change_kind: "adjusted", vc_change_fields: ["country_coverage_total", "unlock_sources"] },
        "victorian-century",
      ),
    ).toBeNull();
    expect(
      normalizeModChange(
        { vc_change_kind: "adjusted", vc_change_fields: ["same_trait_group_cultures", "related_countries"] },
        "victorian-century",
      ),
    ).toBeNull();
    expect(
      normalizeModChange(
        { vc_change_kind: "adjusted", vc_change_fields: ["amendments", "modifiers"] },
        "victorian-century",
      ),
    ).toEqual({
      source: "VC",
      kind: "adjusted",
      fields: ["modifiers"],
    });
  });
});

describe("StateTraitEngine & Trait Map Layer", () => {
  const i18nZh = {
    locale: "zh-Hans" as const,
    uiMessages: {
      "enum.stateTraitCategory.river": "河流",
      "enum.stateTraitCategory.disease_colony": "疾病/殖民",
    },
    dataMessages: {
      "state_trait:state_trait_tigris_river.name": "底格里斯河",
      "state_trait:state_trait_tigris_river:state_infrastructure_add.name": "基础设施",
      "state_trait:state_trait_tigris_river:state_infrastructure_add.value": "+20",
      "state_trait:state_trait_malaria.name": "疟疾",
      "state_trait:state_trait_malaria:state_non_homeland_mortality_mult.name": "非本土地区的死亡率",
      "state_trait:state_trait_malaria:state_non_homeland_mortality_mult.value": "+15%",
      "state_trait:state_trait_scottish_highlands.name": "苏格兰高地",
      "state_trait:state_trait_scottish_highlands:state_construction_mult.name": "地区建造力效率",
      "state_trait:state_trait_scottish_highlands:state_construction_mult.value": "-10%",
      "state_trait:state_trait_scottish_highlands:tech_mod:0:state_construction_mult.name": "地区建造力效率",
      "state_trait:state_trait_scottish_highlands:tech_mod:0:state_construction_mult.value": "+5%",
      "technology:quinine.name": "奎宁",
      "technology:dynamite.name": "黄色炸药",
      "technology:malaria_prevention.name": "疟疾预防",
    },
  };

  it("evaluates modifier polarity accurately including inverse-benefit mortality modifiers", () => {
    expect(getModifierEffectTone({ key: "state_infrastructure_add", value: 20 })).toBe("positive");
    expect(getModifierEffectTone({ key: "state_construction_mult", value: -0.1 })).toBe("negative");
    expect(getModifierEffectTone({ key: "state_non_homeland_mortality_mult", value: 0.15 })).toBe("negative");
    expect(getModifierEffectTone({ key: "building_coal_mine_throughput_add", value: 0.1 })).toBe("positive");
    expect(getModifierEffectTone({ key: "unknown_custom_mod", value: 0.5 })).toBe("neutral");

    const formatted = formatTraitModifier(
      {
        key: "state_non_homeland_mortality_mult",
        value: 0.15,
        loc: {
          name: "state_trait:state_trait_malaria:state_non_homeland_mortality_mult.name",
          value: "state_trait:state_trait_malaria:state_non_homeland_mortality_mult.value",
        },
      },
      i18nZh,
    );
    expect(formatted.name).toBe("非本土地区的死亡率");
    expect(formatted.valueText).toBe("+15%");
    expect(formatted.tone).toBe("negative");
  });

  it("extracts technology_modifiers, disabling_technologies, and required_techs_for_colonization", () => {
    const highland = {
      key: "state_trait_scottish_highlands",
      icon: "gfx/interface/icons/state_trait_icons/mountain.dds",
      categories: [{ key: "terrain_climate" }],
      modifiers: [
        {
          key: "state_construction_mult",
          value: -0.1,
          loc: {
            name: "state_trait:state_trait_scottish_highlands:state_construction_mult.name",
            value: "state_trait:state_trait_scottish_highlands:state_construction_mult.value",
          },
        },
      ],
      technology_modifiers: [
        {
          technologies: ["dynamite"],
          modifiers: [
            {
              key: "state_construction_mult",
              value: 0.05,
              loc: {
                name: "state_trait:state_trait_scottish_highlands:tech_mod:0:state_construction_mult.name",
                value: "state_trait:state_trait_scottish_highlands:tech_mod:0:state_construction_mult.value",
              },
            },
          ],
        },
      ],
    };
    const malaria = {
      key: "state_trait_malaria",
      icon: "gfx/interface/icons/state_trait_icons/malaria.dds",
      categories: [{ key: "disease_colony" }],
      disabling_technologies: ["quinine"],
      required_techs_for_colonization: ["malaria_prevention"],
      modifiers: [{ key: "state_non_homeland_mortality_mult", value: 0.15 }],
    };

    const techRulesHighland = extractTraitTechRules(highland, i18nZh);
    expect(techRulesHighland.technologyModifiers).toHaveLength(1);
    expect(techRulesHighland.technologyModifiers[0]?.techNames).toEqual(["黄色炸药"]);
    expect(techRulesHighland.technologyModifiers[0]?.modifiers[0]?.valueText).toBe("+5%");

    const techRulesMalaria = extractTraitTechRules(malaria, i18nZh);
    expect(techRulesMalaria.disablingTechnologies).toEqual([{ key: "quinine", name: "奎宁" }]);
    expect(techRulesMalaria.colonizationTechnologies).toEqual([
      { key: "malaria_prevention", name: "疟疾预防" },
    ]);
    expect(getStateTraitCategoryLabel("river", i18nZh)).toBe("河流");
  });

  it("filters states by trait categories and modifier dimensions with AND/OR logic and builds icon map layer", () => {
    const states = [
      {
        key: "STATE_DIYARBAKIR",
        arable_land: 45,
        capped_resources: [{ key: "building_iron_mine", amount: 12 }],
        traits: [
          {
            key: "state_trait_tigris_river",
            icon: "gfx/interface/icons/state_trait_icons/river.dds",
            has_mapi: false,
            categories: [{ key: "river" }, { key: "infrastructure_market" }],
            modifiers: [
              {
                key: "state_infrastructure_add",
                value: 20,
                loc: {
                  name: "state_trait:state_trait_tigris_river:state_infrastructure_add.name",
                  value: "state_trait:state_trait_tigris_river:state_infrastructure_add.value",
                },
              },
            ],
            loc: { name: "state_trait:state_trait_tigris_river.name" },
          },
        ],
      },
      {
        key: "STATE_CONGO",
        arable_land: 60,
        traits: [
          {
            key: "state_trait_malaria",
            icon: "gfx/interface/icons/state_trait_icons/malaria.dds",
            categories: [{ key: "disease_colony" }],
            disabling_technologies: ["quinine"],
            modifiers: [
              {
                key: "state_non_homeland_mortality_mult",
                value: 0.15,
                loc: {
                  name: "state_trait:state_trait_malaria:state_non_homeland_mortality_mult.name",
                  value: "state_trait:state_trait_malaria:state_non_homeland_mortality_mult.value",
                },
              },
            ],
            loc: { name: "state_trait:state_trait_malaria.name" },
          },
        ],
      },
    ];

    expect(
      matchesRegionFilter(states[0], {
        traitCategoryKeys: ["river"],
        traitModifierDimensions: ["dim_infrastructure"],
        logic: "AND",
      }),
    ).toBe(true);
    expect(
      matchesRegionFilter(states[0], {
        traitCategoryKeys: ["river"],
        traitModifierDimensions: ["dim_penalty"],
        logic: "AND",
      }),
    ).toBe(false);
    expect(
      matchesRegionFilter(states[1], {
        traitCategoryKeys: ["river"],
        traitModifierDimensions: ["dim_penalty"],
        logic: "OR",
      }),
    ).toBe(true);

    const layer = buildMapLayer({
      mode: "trait",
      siteId: "vic3",
      stateRegions: states,
      strategicRegions: [],
      i18n: i18nZh,
      traitCategoryKeys: ["river"],
    });
    expect(layer.specificTraitFilterActive).toBe(true);
    expect(layer.traitMatchStats).toEqual({ matchedTraitCount: 1, matchedStateCount: 1 });
    expect(layer.traitIconClusters).toHaveLength(1);
    expect(layer.traitIconClusters?.[0]?.stateKey).toBe("STATE_DIYARBAKIR");
    expect(layer.traitIconClusters?.[0]?.icons[0]?.url).toBe("/assets/state-traits/river.webp");
    const diyarMeta = layer.metaByState.get("STATE_DIYARBAKIR");
    expect(diyarMeta?.details[0]).toEqual({
      label: "底格里斯河 · 基础设施",
      value: "+20",
      tone: "positive",
    });
    expect(diyarMeta?.structuredTraits).toHaveLength(1);

    // Pure content-based classification verification (strictly from modifiers/tech rules, never icon/name)
    expect(getTraitSubtypeKeys(states[0].traits[0], i18nZh)).toEqual(["sub_infra_pos"]);
    expect(getTraitSubtypeKeys(states[1].traits[0], i18nZh)).toEqual(["sub_generic", "sub_colony"]);
    expect(
      getTraitSubtypeKeys(
        {
          key: "state_trait_ice_free_port",
          icon: "gfx/interface/icons/state_trait_icons/natural_harbors.dds",
          modifiers: [
            { key: "building_port_throughput_add", value: 0.2 },
            { key: "state_market_access_price_impact", value: 0.05 },
          ],
        },
        i18nZh,
      ),
    ).toEqual(["sub_mapi", "sub_generic", "sub_port_trade_pos"]);
    expect(
      getTraitSubtypeKeys(
        {
          key: "state_trait_oder_river",
          icon: "gfx/interface/icons/state_trait_icons/river.dds",
          has_mapi: true,
          modifiers: [
            { key: "state_infrastructure_add", value: 30 },
            { key: "state_market_access_price_impact", value: 0.025 },
            { key: "battle_defense_owned_province_mult", value: 0.025 },
          ],
        },
        i18nZh,
      ),
    ).toEqual(["sub_mapi", "sub_infra_pos", "sub_military_pos"]);
    // Regardless of misleading icon or name ("river", "gulf", "plain"), classify strictly by modifiers
    expect(
      getTraitSubtypeKeys(
        {
          key: "state_trait_powder_river_coalfield",
          icon: "gfx/interface/icons/state_trait_icons/river.dds",
          modifiers: [{ key: "building_coal_mine_throughput_add", value: 0.25 }],
        },
        i18nZh,
      ),
    ).toEqual(["sub_coal"]);
    expect(
      getTraitSubtypeKeys(
        {
          key: "state_trait_han_river_plain",
          icon: "gfx/interface/icons/state_trait_icons/good_soils.dds",
          modifiers: [
            { key: "building_group_bg_agriculture_throughput_add", value: 0.15 },
            { key: "building_group_bg_plantations_throughput_add", value: 0.15 },
            { key: "state_infrastructure_add", value: 30 },
          ],
        },
        i18nZh,
      ),
    ).toEqual(["sub_infra_pos", "sub_agri_pos", "sub_plantation_pos"]);
    expect(
      getTraitSubtypeKeys(
        {
          key: "state_trait_gulf_coast_oilfield",
          icon: "gfx/interface/icons/state_trait_icons/tropical_climate.dds",
          modifiers: [{ key: "building_group_bg_oil_extraction_throughput_add", value: 0.2 }],
        },
        i18nZh,
      ),
    ).toEqual(["sub_oil"]);
    expect(
      getTraitSubtypeKeys(
        {
          key: "state_trait_black_soil",
          icon: "gfx/interface/icons/state_trait_icons/good_soils.dds",
          modifiers: [{ key: "building_group_bg_agriculture_throughput_add", value: 0.1 }],
        },
        i18nZh,
      ),
    ).toEqual(["sub_agri_pos"]);
    expect(
      getTraitSubtypeKeys(
        {
          key: "state_trait_north_sea_fishing",
          icon: "gfx/interface/icons/state_trait_icons/resources_fish.dds",
          source_file: "00_generic_traits.txt",
          modifiers: [{ key: "building_group_bg_fishing_throughput_add", value: 0.2 }],
        },
        i18nZh,
      ),
    ).toEqual(["sub_fishery_pos"]);
    expect(
      getTraitSubtypeKeys(
        {
          key: "state_trait_hydroelectric_water_deposits",
          modifiers: [{ key: "building_renewable_energy_power_plant_throughput_add", value: 0.25 }],
        },
        i18nZh,
      ),
    ).toEqual(["sub_electricity_pos"]);
    expect(formatTraitExcelSummary(states[0].traits[0], i18nZh)).toBe("底格里斯河（基础设施 +20）");
    expect(
      matchesRegionFilter(states[0], {
        traitSubtypeKeys: ["sub_infra_pos"],
        i18n: i18nZh,
      }),
    ).toBe(true);
    expect(
      matchesRegionFilter(states[0], {
        traitSubtypeKeys: ["sub_coal"],
        i18n: i18nZh,
      }),
    ).toBe(false);
  });

  it("routes subsite-exclusive state trait icons under site basePath and filters exact ownerTag", () => {
    const hydroTrait = {
      key: "state_trait_hydroelectric_water_deposits",
      icon: "gfx/interface/icons/state_trait_icons/hydroelectric_water.dds",
    };
    const riverTrait = {
      key: "state_trait_river",
      icon: "gfx/interface/icons/state_trait_icons/river.dds",
    };
    expect(stateTraitIconUrl(hydroTrait, "vic3")).toBe(
      "/assets/state-traits/hydroelectric_water.webp",
    );
    expect(stateTraitIconUrl(hydroTrait, "victorian-century")).toBe(
      "/assets/state-traits/hydroelectric_water.webp",
    );
    expect(stateTraitIconUrl(hydroTrait, "real-world-resources")).toBe(
      "/assets/state-traits/hydroelectric_water.webp",
    );
    expect(stateTraitIconUrl(hydroTrait, "realism-ai")).toBe(
      "/assets/state-traits/hydroelectric_water.webp",
    );
    expect(stateTraitIconUrl(hydroTrait, "tr-rr-compat")).toBe(
      "/tr-rr-compat/assets/state-traits/hydroelectric_water.webp",
    );
    expect(stateTraitIconUrl(riverTrait, "tr-rr-compat")).toBe(
      "/assets/state-traits/river.webp",
    );
    expect(stateTraitIconUrl("state_trait_river", "victorian-century")).toBe(
      "/assets/state-traits/river.webp",
    );
    expect(stateTraitIconUrl("")).toBe("");

    // TR-RR exclusive resource buildings & vanilla subsistence buildings
    expect(buildingIconUrlByKey("building_water_plant", "tr-rr-compat")).toBe(
      "/tr-rr-compat/assets/buildings/water_plant.png",
    );
    expect(buildingIconUrlByKey("building_rare_earths_mine")).toBe(
      "/tr-rr-compat/assets/buildings/rare_earths_mine.png",
    );
    expect(buildingIconUrlByKey("building_advancedores_mine")).toBe(
      "/tr-rr-compat/assets/buildings/advancedores_mine.png",
    );
    expect(buildingIconUrlByKey("building_uranium_mine")).toBe(
      "/tr-rr-compat/assets/buildings/uranium_mine.png",
    );
    expect(buildingIconUrlByKey("building_bauxite_mine")).toBe(
      "/tr-rr-compat/assets/buildings/bauxite_mine.png",
    );
    expect(buildingIconUrlByKey("building_commonores_mine")).toBe(
      "/tr-rr-compat/assets/buildings/commonores_mine.png",
    );
    expect(buildingIconUrlByKey("building_natural_gas_rig")).toBe(
      "/tr-rr-compat/assets/buildings/natural_gas_rig.png",
    );
    expect(buildingIconUrlByKey("building_subsistence_rice_farm")).toBe(
      "/assets/buildings/building_subsistence_rice_farm.webp",
    );
    expect(buildingIconUrlByKey("building_subsistence_farm")).toBe(
      "/assets/buildings/building_subsistence_farm.webp",
    );

    const prussiaState = {
      key: "STATE_BRANDENBURG",
      starting_owners: [{ tag: "PRU" }],
    };
    const cyprusState = {
      key: "STATE_CYPRUS",
      starting_owners: [{ tag: "TUR" }],
    };
    expect(matchesRegionFilter(prussiaState, { ownerTag: "PRU" })).toBe(true);
    expect(matchesRegionFilter(cyprusState, { ownerTag: "PRU" })).toBe(false);
  });

  it("builds owner map labels anchored on each country's primary non-split state", () => {
    const ownerLayer = buildMapLayer({
      mode: "owner",
      siteId: "vic3",
      stateRegions: [
        {
          key: "STATE_JIANGXI",
          starting_population: 24_000_000,
          starting_owners: [{ tag: "CHI" }],
        },
        {
          key: "STATE_GUANGDONG",
          starting_population: 30_000_000,
          starting_owners: [{ tag: "CHI" }, { tag: "POR" }],
          starting_population_by_owner: [
            { tag: "CHI", population: 29_500_000 },
            { tag: "POR", population: 500_000 },
          ],
        },
        {
          key: "STATE_ESTREMADURA",
          starting_population: 1_500_000,
          starting_owners: [{ tag: "POR" }],
        },
      ],
      strategicRegions: [],
      countries: [
        { tag: "CHI", loc: { name: "country:CHI.name" }, colorHex: "#f5b82e" },
        { tag: "POR", loc: { name: "country:POR.name" }, colorHex: "#2e7d32" },
      ],
      i18n: {
        ...i18nZh,
        dataMessages: {
          ...i18nZh.dataMessages,
          "country:CHI.name": "中国",
          "country:POR.name": "葡萄牙",
        },
      },
    });

    const chiLabel = ownerLayer.labels.find((l) => l.text === "中国");
    const porLabel = ownerLayer.labels.find((l) => l.text === "葡萄牙");
    expect(chiLabel).toBeDefined();
    expect(chiLabel?.kind).toBe("name");
    expect(chiLabel?.stateKey).toBe("STATE_JIANGXI"); // prefers non-split sole state over split Guangdong
    expect(porLabel?.stateKey).toBe("STATE_ESTREMADURA");
    expect((chiLabel?.priority ?? 0) > (porLabel?.priority ?? 0)).toBe(true);
  });
});

describe("country-engine", () => {
  const sampleCultures = new Map([
    [
      "british",
      {
        key: "british",
        heritage: { key: "heritage_british", group_key: "heritage_group_european", type: "heritage" },
        language: { key: "language_anglophone", group_key: "language_group_germanic", type: "language" },
        traditions: [{ key: "tradition_maritime", type: "tradition" }],
      },
    ],
    [
      "north_german",
      {
        key: "north_german",
        heritage: { key: "heritage_german", group_key: "heritage_group_european", type: "heritage" },
        language: { key: "language_germanophone", group_key: "language_group_germanic", type: "language" },
        traditions: [],
      },
    ],
  ]);

  const sampleStates = new Map([
    [
      "STATE_HOME_COUNTIES",
      {
        key: "STATE_HOME_COUNTIES",
        arable_land: 45,
        strategic_regions: [{ key: "region_england" }],
        starting_owners: [{ tag: "GBR" }],
        starting_population: 4_500_000,
        capped_resources: [{ key: "bg_coal_mining", amount: 24 }],
        discoverable_resources: [{ key: "bg_oil_extraction", discovered_amount: 0, undiscovered_amount: 10 }],
        arable_resources: [{ key: "bg_wheat_farms" }],
      },
    ],
    [
      "STATE_SPLIT_COLONY",
      {
        key: "STATE_SPLIT_COLONY",
        arable_land: 20,
        strategic_regions: [{ key: "region_india" }],
        starting_owners: [{ tag: "GBR" }, { tag: "POR" }],
        starting_population: 2_000_000,
        starting_population_by_owner: [
          { tag: "GBR", population: 1_400_000 },
          { tag: "POR", population: 600_000 },
        ],
        capped_resources: [{ key: "bg_coal_mining", amount: 6 }],
      },
    ],
  ]);

  const sampleSrs = new Map([
    ["region_england", { key: "region_england" }],
    ["region_india", { key: "region_india" }],
  ]);

  const gbr = {
    tag: "GBR",
    existsAtStart: "是",
    countryType: "recognized",
    tier: "empire",
    tierPrestige: 50,
    capital: "STATE_HOME_COUNTIES",
    startingStates: ["STATE_HOME_COUNTIES", "STATE_SPLIT_COLONY"],
    startingStateCount: 2,
    startingLaws: [{ key: "law_monarchy" }, { key: "law_wealth_voting" }],
    primaryCultures: ["british"],
    dynamicNameVariants: [
      {
        name_key: "dyn_c_british_republic",
        priority: "5",
        order: 1,
        trigger_raw: "{ coa_def_republic_flag_trigger = yes }",
        loc: { name: "dyn:brit_rep" },
      },
      {
        name_key: "dyn_c_united_kingdom",
        priority: "3",
        order: 2,
        trigger_raw: "{ coa_def_monarchy_flag_trigger = yes }",
        loc: { name: "dyn:uk" },
      },
    ],
    loc: { name: "country:GBR.name" },
  };

  const erwrMinimal = {
    tag: "PRU",
    existsAtStart: "是",
    countryType: "recognized",
    tier: "kingdom",
    capital: "STATE_HOME_COUNTIES",
    startingStates: ["STATE_HOME_COUNTIES"],
    primaryCultures: ["north_german"],
    loc: { name: "country:PRU.name" },
  };

  const raMinimal = {
    tag: "FRA",
    capital: { key: "STATE_HOME_COUNTIES" },
    primary_cultures: [{ key: "british" }],
    location_strategic_regions: [{ key: "region_england" }],
    loc: { name: "country:FRA.name" },
  };

  const i18nCountry: I18nRuntime = {
    locale: "zh-Hans",
    uiMessages: {},
    dataMessages: {
      "country:GBR.name": "大不列颠",
      "country:PRU.name": "普鲁士",
      "country:FRA.name": "法兰西",
      "dyn:brit_rep": "不列颠联邦",
      "dyn:uk": "联合王国",
    },
  };

  const ctx: CountryEngineContext = {
    i18n: i18nCountry,
    siteId: "vic3",
    byTag: new Map<string, CountryRecord>([
      ["GBR", gbr],
      ["PRU", erwrMinimal],
      ["FRA", raMinimal],
    ]),
    byStateRegion: sampleStates,
    byStrategicRegion: sampleSrs,
    byCulture: sampleCultures,
  };

  it("evaluates 1836 starting dynamic country names by trigger & priority", () => {
    const chosen = evaluateCountryStartNameVariant(gbr, ctx);
    expect(chosen?.name_key).toBe("dyn_c_united_kingdom");
    const names = getCountryDisplayName(gbr, ctx);
    expect(names.displayName).toBe("联合王国");
    expect(names.baseName).toBe("大不列颠");
  });

  it("gracefully derives culture traits & strategic regions for ERWR/TR-RR/RA minimal schemas", () => {
    const pruTraits = getCountryCultureTraits(erwrMinimal, sampleCultures);
    expect(pruTraits.heritages.map((x) => x.key)).toEqual(["heritage_german"]);
    expect(pruTraits.heritageGroups.map((x) => x.key)).toEqual(["heritage_group_european"]);
    expect(pruTraits.languages.map((x) => x.key)).toEqual(["language_germanophone"]);

    const pruSrs = getCountryLocationStrategicRegions(erwrMinimal, sampleStates, sampleSrs);
    expect(pruSrs.map((x) => x.key)).toEqual(["region_england"]);

    const fraTraits = getCountryCultureTraits(raMinimal, sampleCultures);
    expect(fraTraits.heritages.map((x) => x.key)).toEqual(["heritage_british"]);
    const fraSrs = getCountryLocationStrategicRegions(raMinimal, sampleStates, sampleSrs);
    expect(fraSrs.map((x) => x.key)).toEqual(["region_england"]);
  });

  it("filters and sorts countries accurately across multi-criteria & localized names", () => {
    const baseFilters: CountryFilterState = {
      search: "联合王国",
      flags: new Set(["existsAtStart"]),
      types: new Set(["recognized"]),
      tiers: new Set(),
      strategicRegions: new Set(["region_england"]),
      heritageGroups: new Set(["heritage_group_european"]),
      heritages: new Set(),
      languageGroups: new Set(),
      languages: new Set(),
      tradition: "",
      modChangeKinds: new Set(),
      omitDecentralized: true,
      sortBy: "states",
      sortDir: "desc",
    };
    const nameMap = new Map([
      ["GBR", { displayName: "联合王国", baseName: "大不列颠" }],
      ["PRU", { displayName: "普鲁士", baseName: "普鲁士" }],
    ]);
    expect(matchesCountryFilters(gbr, baseFilters, ctx, nameMap)).toBe(true);
    expect(matchesCountryFilters(erwrMinimal, baseFilters, ctx, nameMap)).toBe(false);

    const sorted = sortCountries([erwrMinimal, gbr], "states", "desc", ctx, nameMap);
    expect(sorted.map((c) => c.tag)).toEqual(["GBR", "PRU"]);
  });

  it("aggregates starting population (owner-split aware) and state resources", () => {
    const summary = summarizeCountryStartingResources(gbr, sampleStates);
    expect(summary.stateCount).toBe(2);
    expect(summary.population).toBe(5_900_000); // 4.5M + 1.4M owner share
    expect(summary.arableLand).toBe(65);
    expect(summary.splitResourceExcluded).toBe(true);
    expect(summary.cappedResources.find((r) => r.key === "bg_coal_mining")?.amount).toBe(30);
    expect(summary.discoverableResources.find((r) => r.key === "bg_oil_extraction")?.undiscoveredAmount).toBe(10);
  });

  it("resolves default country flag and sorts interest group trait slots loyal->happy->unhappy", () => {
    const flagUrl = getCountryDefaultFlagUrl("GBR", {
      GBR: {
        tag: "GBR",
        variants: [
          { key: "GBR_republic", image: "/assets/flags/GBR/GBR_republic.png", priority: 15 },
          { key: "GBR", image: "/assets/flags/GBR/GBR.png", priority: 1 },
        ],
      },
    });
    expect(flagUrl).toBe("/assets/flags/GBR/GBR.webp");

    const ordered = sortIgTraitsForCountry([
      { key: "t_unhappy", max_approval: "unhappy" },
      { key: "t_loyal", min_approval: "loyal" },
      { key: "t_happy", min_approval: "happy" },
    ]);
    expect(ordered.map((x) => x.slot)).toEqual(["unhappy", "happy", "loyal"]);

    const orderedKeys = sortIgTraitKeysByApproval(
      ["ig_trait_da_wat", "ig_trait_pious_fiction", "ig_trait_sharia"],
      new Map([
        ["ig_trait_da_wat", { key: "ig_trait_da_wat", min_approval: "loyal" }],
        ["ig_trait_pious_fiction", { key: "ig_trait_pious_fiction", max_approval: "unhappy" }],
        ["ig_trait_sharia", { key: "ig_trait_sharia", min_approval: "happy" }],
      ]),
    );
    expect(orderedKeys).toEqual(["ig_trait_pious_fiction", "ig_trait_sharia", "ig_trait_da_wat"]);
  });

  it("resolves character portraits by dna_key and formats percentage IG trait modifiers", () => {
    const url = characterPortraitUrl(
      { key: "gbr_queen_victoria_template", dna_key: "dna_queen_victoria" },
      {
        dna_queen_victoria: {
          dna_key: "dna_queen_victoria",
          thumb: "assets/character-portraits/thumbs/dna_queen_victoria.webp",
        },
      },
      "vic3",
    );
    expect(url).toBe("/assets/character-portraits/thumbs/dna_queen_victoria.webp");

    expect(
      formatIgTraitModifierValue(
        { key: "country_company_throughput_bonus_add", value: 0.05, value_raw: "0.05" },
        i18nCountry,
      ),
    ).toBe("+5%");
    expect(
      formatIgTraitModifierValue(
        { key: "state_education_access_add", value: -0.1, value_raw: "-0.1" },
        i18nCountry,
      ),
    ).toBe("-10%");
    expect(
      formatIgTraitModifierValue(
        { key: "country_max_companies_add", value: 1, value_raw: "1" },
        i18nCountry,
      ),
    ).toBe("+1");
  });

  it("classifies civil war vs easter egg countries, matches dynamic flavor variants, and resolves formable territory", () => {
    const csa = { tag: "CSA", isSpecial: "是", loc: { name: "country:CSA.name" } };
    const tpg = { tag: "TPG", isSpecial: "是", loc: { name: "country:TPG.name" } };
    const ede = { tag: "EDE", isSpecial: "否", primaryCultures: ["promethean"], loc: { name: "country:EDE.name" } };
    const jan = { tag: "JAN", isSpecial: "否", loc: { name: "country:JAN.name" } };
    const byz = { tag: "BYZ", isSpecial: "否", loc: { name: "country:BYZ.name" } };
    const hreTag = { tag: "HRE", isSpecial: "否", loc: { name: "country:HRE.name" } };

    expect(isCivilWarCountry(csa)).toBe(true);
    expect(isCivilWarCountry(tpg)).toBe(true);
    expect(isEasterEggCountry(csa)).toBe(false);
    expect(isEasterEggCountry(tpg)).toBe(false);
    expect(isEasterEggCountry(ede)).toBe(true);
    expect(isEasterEggCountry(jan)).toBe(true);
    expect(isEasterEggCountry(byz)).toBe(true);
    expect(isEasterEggCountry(hreTag)).toBe(true);

    // Default rank sort: starting countries before non-starting; non-starting by tier desc then TAG asc
    const sorted = sortCountries(
      [
        { tag: "ZZZ", existsAtStart: "否", tier: "empire" },
        { tag: "AAA", existsAtStart: "否", tier: "empire" },
        { tag: "HRE", existsAtStart: "否", tier: "hegemony" },
        { tag: "GBR", existsAtStart: "是", countryType: "recognized", tier: "empire", tierPrestige: "25", startingStateCount: 26 },
        { tag: "CHI", existsAtStart: "是", countryType: "unrecognized", tier: "empire", tierPrestige: "25", startingStateCount: 43 },
      ],
      "rank",
      "asc",
      { i18n: i18nCountry, byStateRegion: new Map() },
    );
    expect(sorted.map((c) => c.tag)).toEqual(["GBR", "CHI", "HRE", "AAA", "ZZZ"]);

    expect(getStrategicRegionContinentKey("region_central_europe")).toBe("europe");
    expect(getStrategicRegionContinentKey("region_south_china")).toBe("asia");
    expect(getStrategicRegionContinentKey("region_brazil")).toBe("americas_oceania");
    expect(getStrategicRegionContinentKey("region_nile_basin")).toBe("africa");

    const hre = {
      tag: "HRE",
      existsAtStart: "否",
      startingStates: [],
      formationStateRegions: [{ key: "STATE_BRANDENBURG" }, { key: "STATE_AUSTRIA" }],
    };
    const terr = getCountryMapTerritory(hre);
    expect(terr.kind).toBe("formation");
    expect(terr.keys).toEqual(["STATE_BRANDENBURG", "STATE_AUSTRIA"]);

    const rus = {
      tag: "RUS",
      loc: { name: "country:RUS.name" },
      dynamicNameVariants: [{ name_key: "dyn_c_soviet_union", loc: { name: "dyn:sov.name" } }],
    };
    const variantI18n = {
      ...i18nCountry,
      dataMessages: { ...i18nCountry.dataMessages, "country:RUS.name": "俄罗斯", "dyn:sov.name": "苏联" },
    };
    const filterBase: CountryFilterState = {
      search: "苏联",
      flags: new Set(),
      types: new Set(),
      tiers: new Set(),
      strategicRegions: new Set(),
      heritageGroups: new Set(),
      heritages: new Set(),
      languageGroups: new Set(),
      languages: new Set(),
      tradition: "",
      modChangeKinds: new Set(),
      omitDecentralized: false,
      sortBy: "states",
      sortDir: "desc",
    };
    expect(
      matchesCountryFilters(rus, filterBase, {
        i18n: variantI18n,
        siteId: "vic3",
        byTag: new Map([["RUS", rus]]),
        byStateRegion: new Map(),
        byStrategicRegion: new Map(),
        byCulture: new Map(),
      }),
    ).toBe(true);
  });
});

describe("Culture & Religion Domain Engine + Map Layers", () => {
  const i18nCulture = {
    locale: "zh-Hans" as const,
    uiMessages: {
      "religion.group.abrahamic": "亚伯拉罕宗教",
      "religion.group.eastern": "东方宗教",
      "religion.group.naturalistic": "自然主义",
      "religion.group.nonSpiritual": "非宗教",
    },
    dataMessages: {
      "culture:french.name": "法兰西",
      "culture:occitan.name": "奥克",
      "culture:english.name": "英格兰",
      "culture:sioux.name": "苏族",
      "culture_trait:heritage_french.name": "法兰西传承",
      "culture_trait:heritage_group_european.name": "欧洲传承组",
      "culture_trait:language_francophone.name": "法语",
      "culture_trait:language_group_romance.name": "罗曼语族",
      "culture_trait:tradition_maritime.name": "航海传统",
    },
  };

  const french = {
    key: "french",
    color: { hex: "#2858a8" },
    religion: "catholic",
    starting_population: 32000000,
    heritage: { key: "heritage_french", group_key: "heritage_group_european", loc: { name: "culture_trait:heritage_french.name" } },
    heritage_group: { key: "heritage_group_european", loc: { name: "culture_trait:heritage_group_european.name" } },
    language: { key: "language_francophone", group_key: "language_group_romance", loc: { name: "culture_trait:language_francophone.name" } },
    language_group: { key: "language_group_romance", loc: { name: "culture_trait:language_group_romance.name" } },
    traditions: [{ key: "tradition_maritime", loc: { name: "culture_trait:tradition_maritime.name" } }],
    obsessions: [{ key: "wine" }],
    starting_obsessions: [{ key: "furniture", sources: [{ country_tags: ["FRA"] }] }],
    homeland_state_regions: [{ key: "STATE_ILE_DE_FRANCE" }],
    vc_change_kind: "adjusted",
    loc: { name: "culture:french.name" },
  };

  const occitan = {
    key: "occitan",
    starting_population: 7500000,
    heritage: { key: "heritage_french", group_key: "heritage_group_european" },
    heritage_group: { key: "heritage_group_european" },
    language: { key: "language_occitan", group_key: "language_group_romance" },
    language_group: { key: "language_group_romance" },
    homeland_state_regions: [{ key: "STATE_PROVENCE" }],
    loc: { name: "culture:occitan.name" },
  };

  const english = {
    key: "english",
    starting_population: 21000000,
    heritage: { key: "heritage_english", group_key: "heritage_group_european" },
    heritage_group: { key: "heritage_group_european" },
    language: { key: "language_anglophone", group_key: "language_group_germanic" },
    language_group: { key: "language_group_germanic" },
    homeland_state_regions: [{ key: "STATE_HOME_COUNTIES" }],
    loc: { name: "culture:english.name" },
  };

  const sioux = {
    key: "sioux",
    starting_population: 120000,
    heritage: { key: "heritage_plains", group_key: "heritage_group_indigenous_american" },
    heritage_group: { key: "heritage_group_indigenous_american" },
    loc: { name: "culture:sioux.name" },
  };

  it("evaluates 5-tier cultural affinity and indigenous classification accurately", () => {
    expect(getCultureRelation(french, french).rank).toBe(5);
    expect(getCultureRelation(french, occitan).rank).toBe(3);
    expect(getCultureRelation(french, english).rank).toBe(1);
    expect(getCultureRelation(french, sioux).rank).toBe(0);
    expect(isIndigenousCulture(sioux)).toBe(true);
    expect(isIndigenousCulture(french)).toBe(false);

    const byCulture = new Map([
      ["french", french],
      ["occitan", occitan],
      ["english", english],
      ["sioux", sioux],
    ]);
    const stProvence = { key: "STATE_PROVENCE", homeland_cultures: [{ key: "occitan" }] };
    expect(getCultureRelationForState(stProvence, french, byCulture).rank).toBe(3);
  });

  it("filters cultures by traits, consumption, VC changes, and indigenous toggle", () => {
    const baseFilter: CultureFilterState = {
      query: "",
      heritageGroups: new Set(),
      heritages: new Set(),
      languageGroups: new Set(),
      languages: new Set(),
      tradition: "",
      strategicRegion: "",
      religion: "",
      good: "",
      consumption: "",
      vcChange: "",
      omitIndigenous: true,
    };
    expect(matchesCultureFilters(sioux, baseFilter, i18nCulture, "vic3")).toBe(false);
    expect(matchesCultureFilters(french, baseFilter, i18nCulture, "vic3")).toBe(true);
    expect(
      matchesCultureFilters(
        french,
        { ...baseFilter, religion: "catholic", good: "wine", consumption: "obsession" },
        i18nCulture,
        "vic3",
      ),
    ).toBe(true);
    expect(
      matchesCultureFilters(
        french,
        { ...baseFilter, good: "coffee" },
        i18nCulture,
        "vic3",
      ),
    ).toBe(false);
    expect(
      matchesCultureFilters(
        french,
        { ...baseFilter, consumption: "starting_obsession", vcChange: "adjusted" },
        i18nCulture,
        "victorian-century",
      ),
    ).toBe(true);
    expect(
      matchesCultureFilters(
        occitan,
        { ...baseFilter, consumption: "starting_obsession" },
        i18nCulture,
        "victorian-century",
      ),
    ).toBe(false);

    const catalog = buildCultureFilterCatalog([french, occitan, english, sioux], i18nCulture);
    expect(catalog.heritageTree.length).toBeGreaterThanOrEqual(2);
    expect(catalog.traditions.some((tr) => tr.key === "tradition_maritime")).toBe(true);
    expect(catalog.religions.some((r) => r.key === "catholic")).toBe(true);
    expect(catalog.goods.some((g) => g.key === "wine")).toBe(true);
    expect(catalog.goodsByConsumption.obsession.some((g) => g.key === "wine")).toBe(true);
    expect(catalog.goodsByConsumption.starting_obsession.some((g) => g.key === "furniture")).toBe(true);
    expect(catalog.goodsByConsumption.taboo.length).toBe(0);
  });

  it("groups religions into 4 parent groups with fallback for mod-exclusive religions", () => {
    const sampleReligions = [
      { key: "catholic", heritage_key: "heritage_christian", heritage_group_key: "heritage_group_abrahamic", icon_source: "gfx/interface/icons/religion_icons/catholic.dds" },
      { key: "sunni", heritage_key: "heritage_islamic", heritage_group_key: "heritage_group_abrahamic", icon_source: "gfx/interface/icons/religion_icons/sunni.dds" },
      { key: "confucian", heritage_key: "heritage_taoic", heritage_group_key: "heritage_group_eastern", icon_source: "gfx/interface/icons/religion_icons/confucianism.dds" },
      { key: "zoroastrian", heritage_key: "heritage_mod", heritage_group_key: "heritage_group_mod" },
    ];
    const groups = groupReligionsByHierarchy(sampleReligions, i18nCulture);
    expect(groups.map((g) => g.groupKey)).toEqual([
      "heritage_group_abrahamic",
      "heritage_group_eastern",
      "other",
    ]);
    expect(getReligionIconUrl(sampleReligions[0])).toBe("/assets/event-icons/religion_icons/catholic.webp");
    expect(getReligionIconUrl(sampleReligions[2])).toBe("/assets/event-icons/religion_icons/confucianism.webp");
  });

  it("builds pure-vector culture and cultureFilter map layers cleanly", () => {
    const byCulture = new Map([
      ["french", french],
      ["occitan", occitan],
    ]);
    const states = [
      { key: "STATE_ILE_DE_FRANCE", homeland_cultures: [{ key: "french" }], starting_population: 2500000 },
      { key: "STATE_PROVENCE", homeland_cultures: [{ key: "occitan" }], starting_population: 900000 },
    ];

    const relLayer = buildMapLayer({
      mode: "culture",
      siteId: "vic3",
      stateRegions: states,
      strategicRegions: [],
      culturesByKey: byCulture,
      selectedCulture: french,
      i18n: i18nCulture,
    });
    expect(relLayer.stateColors.get("STATE_ILE_DE_FRANCE")).toBe("#1f5f8b");
    expect(relLayer.stateColors.get("STATE_PROVENCE")).toBe("#77b9a8");
    expect(relLayer.legend.length).toBe(6);

    const filterLayer = buildMapLayer({
      mode: "cultureFilter",
      siteId: "vic3",
      stateRegions: states,
      strategicRegions: [],
      culturesByKey: byCulture,
      matchingCultureKeys: new Set(["french"]),
      i18n: i18nCulture,
    });
    expect(filterLayer.metaByState.get("STATE_ILE_DE_FRANCE")?.active).toBe(true);
    expect(filterLayer.metaByState.get("STATE_PROVENCE")?.active).toBe(false);

    const relMap = new Map([
      ["catholic", { key: "catholic", color: { hex: "#ccaa22" } }],
      ["sunni", { key: "sunni", color: { hex: "#33aa55" } }],
    ]);
    const religionLayer = buildMapLayer({
      mode: "religion",
      siteId: "vic3",
      stateRegions: [
        { key: "STATE_ILE_DE_FRANCE", starting_owners: [{ tag: "FRA" }] },
        { key: "STATE_ANATOLIA", starting_owners: [{ tag: "TUR" }] },
      ],
      strategicRegions: [],
      countries: [
        { tag: "FRA", religion: "catholic" },
        { tag: "TUR", religion: "sunni" },
      ],
      religionsByKey: relMap,
      selectedReligionKey: "catholic",
      i18n: i18nCulture,
    });
    expect(religionLayer.ownerColors?.get("FRA")).toBe("#ccaa22");
    expect(religionLayer.metaByState.get("STATE_ILE_DE_FRANCE")?.active).toBe(true);
    expect(religionLayer.metaByState.get("STATE_ANATOLIA")?.active).toBe(false);

    const sortedFlavors = sortReligionDevoutFlavors(
      [
        { key: "unused_a", is_used_by_country: false, country_tags: [] },
        { key: "used_small", is_used_by_country: true, country_tags: ["TUR"] },
        { key: "used_big", is_used_by_country: true, country_tags: ["FRA", "SPA", "AUS"] },
      ],
      null,
      i18nCulture,
    );
    expect(sortedFlavors.map((f) => f.key)).toEqual(["used_big", "used_small", "unused_a"]);

    const mockDevout = {
      key: "ig_devout",
      potential_flavors: [
        {
          key: "ig_sunni_madrasahs",
          rules: [
            {
              condition_raw: "{\n  country_has_state_religion = rel:sunni\n}",
              source_file: "common/interest_groups/00_devout.txt",
            },
            {
              condition_raw: "{\n  c:MON ?= ROOT\n}",
              source_file: "events/balkans_events/montenegro_events.txt",
            },
          ],
        },
      ],
    };
    const mockTur = {
      tag: "TUR",
      interestGroups: [
        {
          key: "ig_devout",
          applied_rules: [
            {
              condition_raw: "{\n  owner = {\n    c:TUR ?= this\n  }\n}",
              source_file: "common/interest_groups/00_devout.txt",
              traits: [{ key: "ig_trait_mecelle" }],
            },
            {
              condition_raw: "{\n  OR = {\n    country_has_state_religion = rel:sunni\n    c:ZAN ?= this\n  }\n}",
              source_file: "common/interest_groups/00_devout.txt",
              names: [{ key: "ig_sunni_madrasahs" }],
            },
          ],
        },
      ],
    };
    const scripts = resolveReligionFlavorScripts(
      "sunni",
      {
        key: "ig_sunni_madrasahs:ig_trait_mecelle",
        country_tags: ["TUR"],
        traits: ["ig_trait_mecelle"],
      },
      mockDevout,
      new Map([["TUR", mockTur]]),
      false,
    );
    expect(scripts.length).toBe(4);
    expect(scripts[0].mode).toBe("trigger");
    expect(scripts[0].raw).toContain("rel:sunni");
    expect(scripts[1].mode).toBe("effect");
    expect(scripts[1].raw).toContain("set_interest_group_name = ig_sunni_madrasahs");
    expect(scripts[2].mode).toBe("trigger");
    expect(scripts[2].scope).toBe("country");
    expect(scripts[2].raw).toBe("c:TUR ?= this");
    expect(scripts[3].mode).toBe("effect");
    expect(scripts[3].raw).toContain("set_ig_trait = ig_trait:ig_trait_mecelle");
    expect(scripts.some((s) => s.raw.includes("c:MON"))).toBe(false);
    expect(
      normalizeGameRelativePath(
        "D:/SteamLibrary/steamapps/common/Victoria 3/game/common/interest_groups/00_devout.txt",
      ),
    ).toBe("common/interest_groups/00_devout.txt");

    // Verify flattened multi-block & sibling `else` ideology conditions (e.g. Hindu normal vs BIC)
    const mockAlw = {
      tag: "ALW",
      interestGroups: [
        {
          key: "ig_devout",
          applied_rules: [
            {
              condition_raw: "{\n  OR = {\n    country_has_state_religion = rel:hindu\n    c:BIC ?= this\n  }\n}",
              names: [{ key: "ig_hindu_priesthood" }],
              source_file: "common/interest_groups/00_devout.txt",
            },
            {
              condition_raw: "{\n  owner = {\n    country_has_state_religion = rel:hindu\n  }\n}",
              traits: [{ key: "ig_trait_asceticism" }],
              source_file: "common/interest_groups/00_devout.txt",
            },
            {
              condition_raw: "{\n  OR = {\n    country_has_state_religion = rel:hindu\n    c:BIC ?= this\n  }\n}\nelse",
              removed_ideologies: [{ key: "ideology_moralist" }],
              added_ideologies: [{ key: "ideology_hindu_moralist" }],
              source_file: "common/interest_groups/00_devout.txt",
            },
          ],
        },
      ],
    };
    const mockBic = {
      tag: "BIC",
      interestGroups: [
        {
          key: "ig_devout",
          applied_rules: [
            {
              condition_raw: "{\n  OR = {\n    country_has_state_religion = rel:hindu\n    c:BIC ?= this\n  }\n}",
              names: [{ key: "ig_hindu_priesthood" }],
              source_file: "common/interest_groups/00_devout.txt",
            },
            {
              condition_raw: "{\n  owner = {\n    c:BIC ?= this\n  }\n}",
              traits: [{ key: "ig_trait_asceticism" }],
              source_file: "common/interest_groups/00_devout.txt",
            },
            {
              condition_raw: "{\n  OR = {\n    country_has_state_religion = rel:hindu\n    c:BIC ?= this\n  }\n}\n{\n  owner = {\n    c:BIC ?= this\n  }\n}",
              removed_ideologies: [{ key: "ideology_moralist" }],
              added_ideologies: [{ key: "ideology_hindu_moralist_british_india" }],
              source_file: "common/interest_groups/00_devout.txt",
            },
          ],
        },
      ],
    };
    const hinduTrace = resolveReligionFlavorScriptTrace(
      "hindu",
      {
        key: "ig_hindu_priesthood",
        country_tags: ["ALW", "BIC"],
        traits: ["ig_trait_asceticism"],
      },
      mockDevout,
      new Map([
        ["ALW", mockAlw],
        ["BIC", mockBic],
      ]),
      false,
    );
    expect(hinduTrace.groups).toHaveLength(4);
    expect(hinduTrace.groups[2].sections[0].raw).toContain("NOT = {");
    expect(hinduTrace.groups[2].sections[0].raw).toContain("c:BIC ?= this");
    expect(hinduTrace.groups[3].sections[0].raw).toContain("country_has_state_religion = rel:hindu");
    expect(hinduTrace.groups[3].sections[0].raw).toMatch(/\nc:BIC \?= this$/);

    const enI18n: I18nRuntime = {
      locale: "en",
      uiMessages: {},
      dataMessages: { "interest_group_flavor:ig_sunni_madrasahs.name": "Sunni Ulema" },
    };
    expect(
      getReligionDevoutFlavorDisplayName(
        {
          key: "ig_sunni_madrasahs:ig_trait_da_wat|ig_trait_mecelle",
          name_zh: "逊尼派乌理玛",
        },
        mockDevout,
        enI18n,
      ),
    ).toBe("Sunni Ulema");

    const grouped = resolveGroupedStartingObsessionTraces(
      "han",
      [
        {
          key: "porcelain",
          sources: [{ key: "grand_council", country_tags: ["CHI"], journal_file: "common/journal_entries/china_dynasty.txt" }],
        },
        {
          key: "tea",
          sources: [{ key: "grand_council", country_tags: ["CHI"], journal_file: "common/journal_entries/china_dynasty.txt" }],
        },
      ],
      [
        {
          key: "grand_council",
          source_file: "common/journal_entries/china_dynasty.txt",
          source_line: 741,
          raw: "grand_council = {\n  immediate = {\n    cu:han = {\n      add_cultural_obsession = tea\n      add_cultural_obsession = porcelain\n    }\n  }\n}",
        },
      ],
      i18nCulture,
    );
    expect(grouped).toHaveLength(1);
    expect(grouped[0].obsessions.map((o) => o.key)).toEqual(["porcelain", "tea"]);
    expect(grouped[0].trace.sections[0]?.raw.startsWith("cu:han")).toBe(true);
  });
});

describe("2.x politics boards (interest groups, ideologies, parties)", () => {
  const zhI18n: I18nRuntime = {
    locale: "zh-Hans",
    uiMessages: {},
    dataMessages: {
      "ig:ig_devout.name": "虔信者",
      "ig:ig_armed_forces.name": "军队",
      "flavor:ig_sunni_madrasahs.name": "逊尼派乌理玛",
      "party:month.name": "[SCOPE.GetCustom('portugal_month')]",
      "party:tories.name": "托利党",
      "ideo:ideology_liberal.name": "自由主义者",
      "ideo:ideology_republican.name": "共和主义者",
      "ideo:ideology_communist.name": "共产主义者",
      "law:law_monarchy.name": "君主制",
      "law:law_presidential_republic.name": "总统共和制",
      "lg:lawgroup_governance_principles.name": "治理原则",
    },
  };

  it("computes party tone with charcoal-silver fallback for pure black anarchist party", () => {
    const anarchistTone = computePartyTone({
      key: "anarchist_party",
      color: { hex: "#000000", rgb: [0, 0, 0] },
    });
    expect(anarchistTone).toEqual({
      hex: "#2a2826",
      stroke: "#8c8479",
      glow: "#787167",
      ink: "#e2dcd0",
    });

    const liberalTone = computePartyTone({
      key: "liberal_party",
      color: { hex: "#ffc800", rgb: [255, 200, 0] },
    });
    expect(liberalTone.hex).toBe("#ffc800");
    expect(liberalTone.stroke).toMatch(/^#[0-9a-f]{6}$/);
    expect(liberalTone.ink).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("formats dynamic party names, merges multi-branch variants, and orders 12 parties by frozen color order", () => {
    expect(
      formatPartyVariantName(
        { key: "party_month_of_revolution", loc: { name: "party:month.name" } },
        zhI18n,
      ),
    ).toBe("…党");

    expect(getPartyDynamicMechanismNote("party_month_of_revolution", "zh-Hans")).toContain(
      "portugal_revolution_month",
    );
    expect(getPartyDynamicMechanismNote("party_taikunate_liberal", "en")).toContain("Taikunate");

    const grouped = groupUniquePartyVariants({
      key: "conservative_party",
      name_variants: [
        { key: "party_tories", country_tags: ["GBR"], loc: { name: "party:tories.name" } },
        { key: "party_tories", country_tags: ["ENG"], loc: { name: "party:tories.name" } },
        { key: "party_carlists", country_tags: ["SPA"] },
      ],
    });
    expect(grouped).toHaveLength(2);
    expect(grouped[0]).toHaveLength(2);

    const sorted = sortPartiesForBoard([
      { key: "conservative_party" },
      { key: "anarchist_party" },
      { key: "liberal_party" },
    ]);
    expect(sorted.map((p) => p.key)).toEqual([
      "anarchist_party",
      "liberal_party",
      "conservative_party",
    ]);
  });

  it("aggregates interest group variants with red->green->gold traits and devout religion mapping", () => {
    expect(getDevoutReligionKeyForVariant("ig_sunni_madrasahs_turkey")).toBe("sunni");
    expect(getDevoutReligionKeyForVariant("ig_catholic_church:extra")).toBe("catholic");

    const devoutGroup = {
      key: "ig_devout",
      loc: { name: "ig:ig_devout.name" },
      base_traits: [
        { key: "ig_trait_loyal", min_approval: "loyal" },
        { key: "ig_trait_happy", min_approval: "happy" },
        { key: "ig_trait_unhappy", max_approval: "unhappy" },
      ],
      ideologies: [{ key: "ideology_moralist" }],
      potential_flavors: [],
      condition_variants: [],
    };

    const turCountry: CountryRecord = {
      tag: "TUR",
      interestGroups: [
        {
          key: "ig_devout",
          display_name: {
            key: "ig_sunni_madrasahs",
            is_flavored: true,
            loc: { name: "flavor:ig_sunni_madrasahs.name" },
          },
          active_traits: [
            { key: "ig_trait_loyal_tur", min_approval: "loyal" },
            { key: "ig_trait_unhappy_tur", max_approval: "unhappy" },
            { key: "ig_trait_happy_tur", min_approval: "happy" },
          ],
          active_ideologies: [{ key: "ideology_moralist" }],
          applied_rules: [],
        },
      ],
    };

    const variants = buildInterestGroupVariants(devoutGroup, {
      countries: [turCountry],
      byTag: new Map([["TUR", turCountry]]),
      byGeoRegion: new Map(),
      i18n: zhI18n,
      siteId: "vic3",
    });

    expect(variants).toHaveLength(1);
    expect(variants[0].key).toBe("ig_sunni_madrasahs_turkey");
    expect(variants[0].religion).toBe("sunni");
    // Strictly red (unhappy) -> green (happy) -> gold (loyal)
    expect(variants[0].traits.map((t) => t.key)).toEqual([
      "ig_trait_unhappy_tur",
      "ig_trait_happy_tur",
      "ig_trait_loyal_tur",
    ]);
  });

  it("classifies ideologies, builds replacement usage index, groups 5-level stances, and resolves VC/RA icon paths", () => {
    expect(resolveIdeologyIconUrl("gfx/interface/icons/ideology_icons/liberal.dds", "vic3")).toBe(
      "/assets/ideologies/liberal.png",
    );
    expect(
      resolveIdeologyIconUrl("gfx/interface/icons/ideology_icons/vc_custom.dds", "victorian-century"),
    ).toBe("/vc/assets/ideologies/vc_custom.png");
    expect(
      resolveIdeologyIconUrl("gfx/interface/icons/ideology_icons/ra_custom.dds", "realism-ai"),
    ).toBe("/ra/assets/ideologies/ra_custom.png");
    expect(resolveIdeologyIconUrl("", "vic3")).toBe("/assets/ideologies/no_ideology.png");
    expect(resolveLawIconUrl("gfx/interface/icons/law_icons/imperial_examination.dds", "victorian-century")).toBe(
      "/vc/assets/laws/imperial_examination.webp",
    );
    expect(resolveLawIconUrl("gfx/interface/icons/law_icons/monarchy.dds", "victorian-century")).toBe(
      "/assets/laws/monarchy.webp",
    );
    expect(resolveLawIconUrl("gfx/interface/icons/law_icons/law_chi_gonganpaichusuo.dds", "realism-ai")).toBe(
      "/ra/assets/laws/law_chi_gonganpaichusuo.webp",
    );
    expect(resolveLawIconUrl("gfx/interface/icons/law_icons/monarchy.dds", "realism-ai")).toBe(
      "/assets/laws/monarchy.webp",
    );
    expect(
      getReligionIconUrl(
        { key: "cheondoism", icon_source: "gfx/interface/icons/religion_icons/cheondoism.dds" },
        "realism-ai",
      ),
    ).toBe("/ra/assets/event-icons/religion_icons/cheondoism.webp");

    const sampleI18n: I18nRuntime = {
      locale: "zh-Hans",
      uiMessages: {},
      dataMessages: {},
    };
    const citOpts = getAcceptanceCitizenshipLaws(
      [
        { id: "law:law_subjecthood", key: "law_subjecthood", group_key: "lawgroup_citizenship", icon: "gfx/interface/icons/law_icons/imperial_subjecthood.dds", modifiers: [] },
        { id: "law:law_pan_islamism", key: "law_pan_islamism", group_key: "lawgroup_citizenship", icon: "gfx/interface/icons/law_icons/pan_islamism.dds", modifiers: [] },
      ],
      sampleI18n,
      "victorian-century",
    );
    expect(citOpts.map((o) => o.icon)).toEqual([
      "/assets/laws/imperial_subjecthood.webp",
      "/vc/assets/laws/pan_islamism.webp",
    ]);
    const chOpts = getAcceptanceChurchLaws(
      [
        { id: "law:law_millet_system", key: "law_millet_system", group_key: "lawgroup_church_and_state", icon: "gfx/interface/icons/law_icons/people_of_the_book.dds", modifiers: [] },
      ],
      sampleI18n,
      "vic3",
    );
    expect(chOpts[0]?.icon).toBe("/assets/laws/people_of_the_book.webp");

    expect(ideologyIconUrl("gfx/interface/icons/ideology_icons/liberal.dds", "vic3")).toBe(
      "/assets/ideologies/liberal.png",
    );
    expect(
      ideologyIconUrl("gfx/interface/icons/ideology_icons/vc_custom.dds", "victorian-century"),
    ).toBe("/vc/assets/ideologies/vc_custom.png");
    expect(ideologyIconUrl("gfx/interface/icons/ideology_icons/ra_custom.dds", "realism-ai")).toBe(
      "/ra/assets/ideologies/ra_custom.png",
    );
    expect(ideologyIconUrl(null)).toBe("/assets/ideologies/no_ideology.png");

    const ideoLib = {
      key: "ideology_liberal",
      source_file: "common/ideologies/00_ig_ideologies.txt",
      law_stances: [
        { law_key: "law_monarchy", law_group_key: "lawgroup_governance_principles", stance: "disapprove" },
        {
          law_key: "law_presidential_republic",
          law_group_key: "lawgroup_governance_principles",
          stance: "strongly_approve",
        },
      ],
      loc: { name: "ideo:ideology_liberal.name" },
    };
    const ideoComm = {
      key: "ideology_communist",
      character_ideology: true,
      source_file: "common/ideologies/00_leader_ideologies_character.txt",
      vc_change_kind: "added",
      loc: { name: "ideo:ideology_communist.name" },
    };

    expect(getIdeologyTypeKey(ideoLib)).toBe("interestGroup");
    expect(getIdeologyTypeKey(ideoComm)).toBe("character");

    const groupedStances = groupIdeologyLawStances(
      ideoLib,
      new Map([["lawgroup_governance_principles", { id: "lg:1", key: "lawgroup_governance_principles", category: "power_structure", sort_order: 1, loc: { name: "lg:lawgroup_governance_principles.name" } }]]),
      new Map([
        ["law_monarchy", { id: "l:1", key: "law_monarchy", group_key: "lawgroup_governance_principles", loc: { name: "law:law_monarchy.name" } }],
        ["law_presidential_republic", { id: "l:2", key: "law_presidential_republic", group_key: "lawgroup_governance_principles", loc: { name: "law:law_presidential_republic.name" } }],
      ]),
      zhI18n,
    );
    expect(groupedStances).toHaveLength(1);
    expect(groupedStances[0].byStance.map((s) => s.stance)).toEqual(["strongly_approve", "disapprove"]);

    const usage = buildIdeologyUsageIndex(
      [{ key: "ig_intelligentsia", ideologies: [{ key: "ideology_liberal" }] }],
      [
        {
          tag: "FRA",
          interestGroups: [
            {
              key: "ig_intelligentsia",
              active_ideologies: [{ key: "ideology_republican" }],
              added_ideologies: [{ key: "ideology_republican" }],
              removed_ideologies: [{ key: "ideology_liberal" }],
            },
          ],
        },
      ],
    );
    expect(usage.get("ideology_liberal")?.baseInterestGroups).toEqual(["ig_intelligentsia"]);
    expect(usage.get("ideology_republican")?.flavorUsage).toEqual([
      { kind: "replaces", ideologyKey: "ideology_liberal", countries: ["FRA"] },
    ]);
    expect(usage.get("ideology_liberal")?.flavorUsage).toEqual([
      { kind: "replaced_by", ideologyKey: "ideology_republican", countries: ["FRA"] },
    ]);

    const filteredVcAdded = filterAndSortIdeologies(
      [ideoLib, ideoComm],
      { search: "", type: "all", interestGroupKey: "", lawGroupKey: "", occurrence: "all", modChange: "added" },
      usage,
      { i18n: zhI18n, siteId: "victorian-century", byLaw: new Map() },
    );
    expect(filteredVcAdded.map((x) => x.key)).toEqual(["ideology_communist"]);

    expect(
      cleanGameDescriptionText("支持 #bold [Concept('concept_law','law_monarchy')]#!。", zhI18n, {
        byLaw: new Map([["law_monarchy", { id: "l:1", key: "law_monarchy", group_key: "lawgroup_governance_principles", loc: { name: "law:law_monarchy.name" } }]]),
      }),
    ).toBe("支持 君主制。");
  });

  it("partitions pop attraction into merged base pop weights and genuine conditional script entries", () => {
    const popI18n: I18nRuntime = {
      locale: "zh-Hans",
      uiMessages: {},
      dataMessages: {
        "pop:aristocrats": "贵族",
        "pop:farmers": "农民",
        "pop:soldiers": "士兵",
        "lbl:POP_ARISTOCRATS": "贵族职业",
        "lbl:POP_FARMERS": "农民职业",
        "lbl:POP_SOLDIERS": "士兵职业",
        "lbl:POP_BASE": "基础吸引力",
      },
    };
    const res = partitionPopAttractionEntries(
      [
        {
          label_key: "POP_BASE",
          value_raw: "25",
          loc: { label: "lbl:POP_BASE" },
        },
        {
          label_key: "POP_ARISTOCRATS",
          value_raw: "250",
          pop_types: [{ key: "aristocrats", loc: { name: "pop:aristocrats" } }],
          condition_raw: "{ is_pop_type = aristocrats }",
          loc: { label: "lbl:POP_ARISTOCRATS" },
        },
        {
          label_key: "POP_FARMERS",
          value_raw: "25",
          pop_types: [{ key: "farmers", loc: { name: "pop:farmers" } }],
          condition_raw: "{ is_pop_type = farmers }",
          loc: { label: "lbl:POP_FARMERS" },
        },
        {
          label_key: "POP_FARMERS",
          value_raw: "this.standard_of_living",
          pop_types: [{ key: "farmers", loc: { name: "pop:farmers" } }],
          condition_raw: "{ is_pop_type = farmers }",
          loc: { label: "lbl:POP_FARMERS" },
        },
        {
          label_key: "POP_SOLDIERS",
          value_raw: "50",
          pop_types: [{ key: "soldiers", loc: { name: "pop:soldiers" } }],
          condition_raw: "{ is_pop_type = soldiers } { owner = { has_law_or_variant = law_type:law_professional_army } }",
          loc: { label: "lbl:POP_SOLDIERS" },
        },
      ],
      popI18n,
    );

    expect(res.baseItems).toEqual([
      { key: "base:POP_BASE", popKey: null, label: "基础吸引力", values: ["25"] },
      { key: "pop:aristocrats", popKey: "aristocrats", label: "贵族", values: ["250"] },
      { key: "pop:farmers", popKey: "farmers", label: "农民", values: ["25", "生活水平"] },
    ]);
    expect(res.conditionalItems).toHaveLength(1);
    expect(res.conditionalItems[0].groupLabel).toBe("士兵职业");
    expect(res.conditionalItems[0].valueLabel).toBe("50");
    expect(res.conditionalItems[0].normalizedRaw).toContain("has_law_or_variant = law_type:law_professional_army");

    const enRes = partitionPopAttractionEntries(
      [
        {
          label_key: "POP_NOT_DISCRIMINATED",
          value_raw: "25",
          condition_raw: "{ pop_acceptance >= acceptance_status_4 }",
          loc: { label: "missing:en.label" },
        },
        {
          label_key: "POP_SOLDIERS",
          value_raw: "50",
          condition_raw: "{ is_pop_type = soldiers } { owner = { has_law_or_variant = law_type:law_professional_army } }",
          loc: { label: "missing:en2.label" },
        },
      ],
      { locale: "en", uiMessages: {}, dataMessages: { "missing:en.label": "" } },
    );
    expect(enRes.conditionalItems.map((x) => x.groupLabel)).toEqual([
      "Not Discriminated",
      "Servicemen Profession",
    ]);
  });
});

describe("Law & Amendment Engine (2.x)", () => {
  const zhI18n: I18nRuntime = {
    locale: "zh-Hans",
    uiMessages: {},
    dataMessages: {
      "law:base.name": "农民征召",
      "law:var.name": "武士阶级",
      "lg:army.name": "军队模式",
      "ideo:jingo.name": "沙文主义者",
      "ideo:pacifist.name": "和平主义者",
      "amd:sec.name": "第二修正案",
      "amd:gen.name": "通用修正案",
    },
  };

  it("inherits ideology stances along law.parent and separates IG vs character ideologies", () => {
    const baseLaw = {
      id: "law:law_peasant_levies",
      key: "law_peasant_levies",
      group_key: "lawgroup_army_model",
      sort_order: 1,
      loc: { name: "law:base.name" },
    };
    const variantLaw = {
      id: "law:law_warrior_caste",
      key: "law_warrior_caste",
      group_key: "lawgroup_army_model",
      parent: "law_peasant_levies",
      sort_order: 2,
      loc: { name: "law:var.name" },
    };
    const lawByKey = new Map([
      [baseLaw.key, baseLaw],
      [variantLaw.key, variantLaw],
    ]);
    expect(resolveLawStanceSourceKey(variantLaw, lawByKey)).toBe("law_peasant_levies");

    const stances = buildLawIdeologyStances(
      variantLaw,
      [
        {
          key: "ideology_jingoist",
          law_stances: [{ law_key: "law_peasant_levies", stance: "approve" }],
          loc: { name: "ideo:jingo.name" },
        },
        {
          key: "ideology_pacifist",
          character_ideology: true,
          law_stances: [{ law_key: "law_peasant_levies", stance: "disapprove" }],
          loc: { name: "ideo:pacifist.name" },
        },
      ],
      lawByKey,
      zhI18n,
    );
    expect(stances.inheritedFromParent).toBe(true);
    expect(stances.buckets.map((b) => b.stance)).toEqual(["approve", "disapprove"]);
    expect(stances.buckets[0].interestGroup.map((x) => x.key)).toEqual(["ideology_jingoist"]);
    expect(stances.buckets[1].character.map((x) => x.key)).toEqual(["ideology_pacifist"]);
  });

  it("extracts amendment tax_modifiers, starting countries, features, and grouped IG/country scripts", () => {
    const group = {
      id: "lg:1",
      key: "lawgroup_army_model",
      category: "power_structure",
      sort_order: 1,
      enable: { raw: "{ always = yes }" },
      loc: { name: "lg:army.name" },
    };
    const law = {
      id: "law:1",
      key: "law_presidential_republic",
      group_key: "lawgroup_army_model",
      sort_order: 1,
      can_enact: { raw: "{ always = yes }" },
    };
    const amd = {
      id: "amd:1",
      key: "amendment_redemption_payments",
      parent_law: "law_presidential_republic",
      sponsor_modifiers: [{ key: "interest_group_pol_str_mult", value: 0.15 }],
      tax_modifiers: {
        high: [{ key: "tax_land_add", value: 0.12 }],
      },
      possible: { raw: "{ has_law = law_type:law_presidential_republic }" },
      would_sponsor: { raw: "{ is_interest_group_type = ig_landowners }" },
      on_activate_raw: "add_treasury = 100",
      loc: { name: "amd:sec.name" },
    };
    const genericAmd = {
      id: "amd:2",
      key: "amendment_generic",
      loc: { name: "amd:gen.name" },
    };

    const startingMap = buildAmendmentStartingCountriesMap([
      {
        tag: "USA",
        startRank: 5,
        startingLaws: [
          {
            key: "law_presidential_republic",
            starting_amendments: [{ key: "amendment_redemption_payments" }],
          },
        ],
      } as CountryRecord,
    ]);

    expect(startingMap.get("amendment_redemption_payments")?.[0]?.country.tag).toBe("USA");
    expect(getAmendmentTaxModifierRows(amd)).toHaveLength(1);
    expect(lawAmendmentHasFeature(amd, "starting", startingMap)).toBe(true);
    expect(lawAmendmentHasFeature(amd, "sponsorModifier", startingMap)).toBe(true);
    expect(lawAmendmentHasFeature(amd, "taxModifier", startingMap)).toBe(true);
    expect(lawAmendmentHasFeature(amd, "scriptEffect", startingMap)).toBe(true);

    const lawTree = buildLawTree([law], new Map([[group.key, group]]));
    expect(lawTree).toHaveLength(1);
    expect(lawTree[0].category).toBe("power_structure");

    const amdTree = buildAmendmentTree(
      [amd, genericAmd],
      new Map([[law.key, law]]),
      new Map([[group.key, group]]),
      zhI18n,
    );
    expect(amdTree.map((c) => c.category)).toEqual(["power_structure", "generic"]);

    const lawSections = buildLawScriptSections(law, group, "zh-Hans");
    expect(lawSections.map((s) => s.key)).toEqual(["can_enact", "enable"]);

    const amdGroups = buildAmendmentScriptGroups(amd, "zh-Hans");
    expect(amdGroups.map((g) => g.key)).toEqual(["conditions", "lifecycle"]);
    expect(amdGroups[0].sections.find((s) => s.key === "would_sponsor")?.scope).toBe("ig");

    expect(resolveLawModifierTone({ key: "state_radicals_from_sol_change_mult", value: 0.2 })).toBe("negative");
    expect(resolveLawModifierTone({ key: "state_mortality_mult", value: -0.1 })).toBe("positive");
    expect(resolveLawModifierTone({ key: "tax_land_add", value: 0.12 })).toBe("neutral");

    const disambig = buildAmendmentDisambiguatorMap(
      [
        { id: "a1", key: "amendment_generic_sponsor_polstr_increase", loc: { name: "amd:gen.name" } },
        { id: "a2", key: "amendment_generic_sponsor_polstr_approval_increase", loc: { name: "amd:gen.name" } },
        { id: "a3", key: "amendment_generic_sponsor_polstr_increase_negotiation_1", loc: { name: "amd:gen.name" } },
      ],
      zhI18n,
    );
    expect(disambig.get("amendment_generic_sponsor_polstr_increase")).toBe("#1");
    expect(disambig.get("amendment_generic_sponsor_polstr_approval_increase")).toBe("#2");
    expect(disambig.get("amendment_generic_sponsor_polstr_increase_negotiation_1")).toBe("#3");

    const disambigWithLaw = buildAmendmentDisambiguatorMap(
      [
        {
          id: "b1",
          key: "amendment_metternich_reform",
          loc: { name: "amd:gen.name" },
          parent_law: "law_autocracy",
        },
        {
          id: "b2",
          key: "amendment_kolowrat_reform",
          loc: { name: "amd:gen.name" },
          parent_law: "law_oligarchy",
        },
      ],
      zhI18n,
      {
        lawByKey: new Map([
          ["law_autocracy", { key: "law_autocracy", loc: { name: "law:autocracy.name" } } as never],
          ["law_oligarchy", { key: "law_oligarchy", loc: { name: "law:oligarchy.name" } } as never],
        ]),
      },
    );
    expect(disambigWithLaw.get("amendment_metternich_reform")).not.toContain("metternich");
    expect(disambigWithLaw.get("amendment_kolowrat_reform")).not.toContain("kolowrat");
    expect(disambigWithLaw.get("amendment_metternich_reform")).not.toBe(
      disambigWithLaw.get("amendment_kolowrat_reform"),
    );

    const ideoDisambig = buildIdeologyDisambiguatorMap(
      [
        { key: "ideology_carlist_ig", loc: { name: "ideo:jingo.name" } },
        { key: "ideology_carlist_absolutist", loc: { name: "ideo:jingo.name" } },
      ],
      zhI18n,
    );
    expect(ideoDisambig.get("ideology_carlist_ig")).toBe("ig");
    expect(ideoDisambig.get("ideology_carlist_absolutist")).toBe("absolutist");
  });
});
