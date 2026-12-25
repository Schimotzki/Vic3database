import { describe, expect, it } from "vitest";
import {
  buildStateStatisticsRows,
  buildStateStatisticsXlsxSheet,
  collectDatasetResourceKeys,
  filterStateStatisticsRows,
  parseStateStatisticsQuery,
  serializeStateStatisticsQuery,
  sortStateStatisticsRows,
  summarizeStateStatisticsSelection,
} from "../domain/state-statistics-engine";
import {
  cleanAchievementLocText,
  extractAchievementDlcFeatures,
  filterAchievements,
  getAchievementModChange,
  groupAchievementsByDifficulty,
  parseAchievementRoute,
  resolveAchievementDlc,
} from "../domain/achievement-engine";
import {
  applyPopCalcQuery,
  createDefaultPopCalcState,
  derivePopCalcPatchFromCountry,
  evaluatePopAcceptance,
  evaluatePopQualification,
  getPopModifierModChange,
  parsePopRoute,
  serializePopCalcQuery,
} from "../domain/pop-qualifications-engine";
import {
  DEFAULT_SITE_PREFERENCES,
  isRaEasterEggCharacter,
  isRaEasterEggTrait,
  parseAchievedProgressJson,
  serializeAchievedProgress,
} from "../site-preferences";
import { parseGoodsSubRoute } from "../domain/economy-boards-engine";
import { parseSocietyRoute } from "../domain/society-engine";
import { getSiteManifest, isRouteSupportedBySite } from "../site-manifest";
import { buildMapLayer } from "../map/map-layers";
import {
  resolveTechnologyReferenceIconUrl,
  resolveTechnologyReferenceLabel,
} from "../domain/technology-engine";
import { buildXlsxBytes } from "../export/xlsx-exporter";
import type { I18nRuntime } from "../i18n";
import type {
  AchievementRecord,
  BuildingRecord,
  StateRegionRecord,
  StrategicRegionRecord,
  VanillaRegionBaselineEntry,
} from "../types";

const mockI18nZh: I18nRuntime = {
  locale: "zh-Hans",
  uiMessages: {},
  dataMessages: {
    "state:STATE_SILESIA.name": "西里西亚",
    "state:STATE_LANCASHIRE.name": "兰开夏",
    "state:STATE_ALSACE_LORRAINE.name": "阿尔萨斯-洛林",
    "sr:region_north_germany.name": "北德意志",
    "sr:region_england.name": "英格兰",
    "item:0:ship_mod_ironclad_armor.name": "铁甲舰装甲",
    "achievement:ach_gw.name": "大浪淘沙",
  },
};

describe("state-statistics-engine", () => {
  const strategicRegions: StrategicRegionRecord[] = [
    { key: "region_north_germany", loc: { name: "sr:region_north_germany.name" } },
    { key: "region_england", loc: { name: "sr:region_england.name" } },
    { key: "region_north_sea", source_file: "water_strategic_regions.txt" },
  ];

  const states: StateRegionRecord[] = [
    {
      key: "STATE_SILESIA",
      arable_land: 120,
      starting_population: 2_500_000,
      starting_owners: [{ tag: "PRU" }],
      starting_population_by_owner: [{ tag: "PRU", population: 2_500_000 }],
      strategic_regions: [{ key: "region_north_germany" }],
      capped_resources: [
        { key: "building_coal_mine", amount: 80 },
        { key: "building_iron_mine", amount: 40 },
      ],
      discoverable_resources: [
        { key: "building_oil_rig", discovered_amount: 5, undiscovered_amount: 15 },
      ],
      traits: [{ key: "state_trait_silesian_coalfield", has_mapi: true }],
      loc: { name: "state:STATE_SILESIA.name" },
    },
    {
      key: "STATE_ALSACE_LORRAINE",
      arable_land: 90,
      starting_population: 1_800_000,
      starting_owners: [{ tag: "FRA" }, { tag: "PRU" }],
      starting_population_by_owner: [
        { tag: "FRA", population: 1_200_000 },
        { tag: "PRU", population: 600_000 },
      ],
      strategic_regions: [{ key: "region_north_germany" }],
      capped_resources: [{ key: "building_iron_mine", amount: 60 }],
      loc: { name: "state:STATE_ALSACE_LORRAINE.name" },
    },
    {
      key: "STATE_NORTH_SEA",
      is_sea: true,
      strategic_regions: [{ key: "region_north_sea" }],
    },
  ];

  const vanillaBaseline: Record<string, VanillaRegionBaselineEntry> = {
    STATE_SILESIA: {
      arable_land: 100,
      capped: { building_coal_mine: 60, building_iron_mine: 40 },
      discoverable: { building_oil_rig: 10 },
    },
  };

  it("filters out sea regions, computes ERWR/TR-RR vanilla deltas, and exports valid XLSX", () => {
    const resourceKeys = collectDatasetResourceKeys(states, strategicRegions);
    expect(resourceKeys).toContain("building_coal_mine");
    expect(resourceKeys).toContain("building_oil_rig");

    const rows = buildStateStatisticsRows({
      stateRegions: states,
      strategicRegions,
      geographicRegions: [],
      vanillaBaseline,
      i18n: mockI18nZh,
    });
    expect(rows).toHaveLength(2);
    const silesia = rows.find((r) => r.key === "STATE_SILESIA")!;
    expect(silesia.baselineDiff?.arable.delta).toBe(20);
    expect(silesia.baselineDiff?.resourcesByKey.building_coal_mine.delta).toBe(20);
    expect(silesia.baselineDiff?.resourcesByKey.building_oil_rig.delta).toBe(10);
    expect(silesia.baselineDiff?.totalResourceDelta).toBe(30);

    const onlySplit = filterStateStatisticsRows(rows, { splitMode: "split" });
    expect(onlySplit.map((r) => r.key)).toEqual(["STATE_ALSACE_LORRAINE"]);

    const sortedByCoal = sortStateStatisticsRows(rows, "resource:building_coal_mine", "desc", "zh-Hans");
    expect(sortedByCoal[0].key).toBe("STATE_SILESIA");

    // Country perspective excludes split-state resources by default
    const pruPerspectiveRows = buildStateStatisticsRows({
      stateRegions: states,
      strategicRegions,
      geographicRegions: [],
      vanillaBaseline,
      i18n: mockI18nZh,
      countryPerspectiveTag: "PRU",
    });
    const summaryExcluded = summarizeStateStatisticsSelection({
      selectedRows: pruPerspectiveRows,
      allLandRows: rows,
      countryPerspectiveTag: "PRU",
      includeSplitResources: false,
    });
    expect(summaryExcluded.population).toBe(3_100_000);
    expect(summaryExcluded.arableLand).toBe(120);
    expect(summaryExcluded.splitResourceExcluded).toBe(true);

    const summaryIncluded = summarizeStateStatisticsSelection({
      selectedRows: pruPerspectiveRows,
      allLandRows: rows,
      countryPerspectiveTag: "PRU",
      includeSplitResources: true,
    });
    expect(summaryIncluded.arableLand).toBe(210);
    expect(summaryIncluded.splitResourceExcluded).toBe(false);

    // XLSX export smoke check (PK zip signature)
    const sheet = buildStateStatisticsXlsxSheet({
      rows,
      resourceColumns: ["building_coal_mine", "building_iron_mine"],
      showDelta: true,
      i18n: mockI18nZh,
      buildingsByKey: new Map<string, BuildingRecord>(),
    });
    const bytes = buildXlsxBytes(sheet);
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  });

  it("round-trips shareable query params", () => {
    const q = serializeStateStatisticsQuery({
      countryTag: "GBR",
      stateKeys: ["STATE_HOME_COUNTIES", "STATE_LANCASHIRE"],
      countryDefaultStates: ["STATE_HOME_COUNTIES"],
      includeSplit: true,
    });
    const parsed = parseStateStatisticsQuery(new URLSearchParams(q));
    expect(parsed.countryTag).toBe("GBR");
    expect(parsed.stateKeys).toEqual(["STATE_HOME_COUNTIES", "STATE_LANCASHIRE"]);
    expect(parsed.includeSplit).toBe(true);
  });
});

describe("achievement-engine", () => {
  const sampleAchievements: AchievementRecord[] = [
    {
      id: "achievement:ach_base",
      key: "ach_base",
      group_key: "easy_group",
      group_order: 1,
      source_file: "common/achievements/base_achievements.txt",
      script: { possible: "{}", happened: "{ game_date > 1935.12.30 }" },
      related_countries: [],
    },
    {
      id: "achievement:ach_gw",
      key: "ach_gw",
      group_key: "very_hard_group",
      group_order: 2,
      source_file: "common/achievements/ep2_the_great_wave_achievements.txt",
      script: {
        possible: "{ has_dlc_feature = ep2_content }",
        happened: "{ exists = c:JAP }",
      },
      related_countries: [{ tag: "JAP" }],
      vc_change_kind: "adjusted",
      vc_change_fields: ["related_countries"],
      loc: { name: "achievement:ach_gw.name" },
    },
  ];

  it("maps official DLC labels without fabricated Chinese titles and respects normalizeModChange", () => {
    const baseDlc = resolveAchievementDlc(sampleAchievements[0]);
    expect(baseDlc.meta.id).toBe("base");
    expect(baseDlc.requiresDlcFeature).toBe(false);

    const gwDlc = resolveAchievementDlc(sampleAchievements[1]);
    expect(gwDlc.meta.id).toBe("dlc018");
    expect(gwDlc.meta.labelZh).toBe("The Great Wave");
    expect(gwDlc.requiresDlcFeature).toBe(true);
    expect(extractAchievementDlcFeatures(sampleAchievements[1])).toEqual(["ep2_content"]);

    // related_countries is a derived field -> must NOT bubble up a VC badge
    expect(getAchievementModChange(sampleAchievements[1], "victorian-century")).toBeNull();
  });

  it("filters by difficulty/DLC/country and groups in canonical difficulty order", () => {
    const filtered = filterAchievements(
      sampleAchievements,
      { dlcId: "dlc018", onlyRequiresDlc: true, onlyHasCountries: true },
      mockI18nZh,
    );
    expect(filtered.map((a) => a.key)).toEqual(["ach_gw"]);

    const grouped = groupAchievementsByDifficulty(sampleAchievements);
    expect(grouped.map((g) => g.groupKey)).toEqual(["easy_group", "very_hard_group"]);

    expect(parseAchievementRoute("/achievement/ach_gw").selectedKey).toBe("ach_gw");
    expect(cleanAchievementLocText("#bold [Concept('concept_country','国家')]#!", "zh-Hans")).toBe("国家");
  });
});

describe("pop-qualifications-engine", () => {
  it("computes acceptance and faithful Victoria 3 qualification formulas", () => {
    const baseState = createDefaultPopCalcState();
    baseState.sourcePop = "clerks";
    baseState.workforce = 10000;
    baseState.literacy = 50;
    baseState.wealth = 20;
    baseState.citizenshipLaw = "law_multicultural";
    baseState.churchLaw = "law_freedom_of_conscience";
    baseState.isPrimaryCulture = true;
    baseState.religionMatch = "state";

    const acc = evaluatePopAcceptance(baseState, {
      laws: [],
      lawAmendments: [],
      cultures: [],
      religions: [],
      popsData: null,
      i18n: mockI18nZh,
    });
    expect(acc.combinedAcceptance).toBe(100);
    expect(acc.status.key).toBe("full_acceptance");

    // Academics from clerks: ((0.5 - 0.2)*20 + 20/10) * 5 = (6 + 2) * 5 = 40
    // Monthly = 10000 * 0.0003 * 40 = 120
    const acad = evaluatePopQualification("academics", baseState, acc);
    expect(acad.potential).toBeCloseTo(40, 5);
    expect(acad.monthlyChange).toBeCloseTo(120, 5);

    // Always-hire profession returns always_hire status
    const laborers = evaluatePopQualification("laborers", baseState, acc);
    expect(laborers.canAlwaysHire).toBe(true);
    expect(laborers.status).toBe("always_hire");

    // Serfdom blocks peasant promotion into capitalists
    const serfState = createDefaultPopCalcState();
    serfState.sourcePop = "peasants";
    serfState.isSerfdomPeasant = true;
    serfState.wealth = 20;
    const cap = evaluatePopQualification("capitalists", serfState, acc);
    expect(cap.status).toBe("blocked_serfdom");
    expect(cap.monthlyChange).toBe(0);
  });

  it("supports clean /pops and legacy /qualifications routes and query serialization", () => {
    expect(parsePopRoute("/pops")).toEqual({ tab: "professions", selectedKey: "" });
    expect(parsePopRoute("/pops/calculator")).toEqual({ tab: "calculator", selectedKey: "" });
    expect(parsePopRoute("/qualifications/professions/engineers")).toEqual({
      tab: "professions",
      selectedKey: "engineers",
    });

    const state = createDefaultPopCalcState();
    state.sourcePop = "machinists";
    state.literacy = 65;
    state.wealth = 19;
    state.stateMultPct = 25;
    const qs = serializePopCalcQuery(state, 2500, "strata", "engineers", "JAP");
    const restored = applyPopCalcQuery(new URLSearchParams(qs));
    expect(restored.calcState.sourcePop).toBe("machinists");
    expect(restored.calcState.literacy).toBe(65);
    expect(restored.calcState.wealth).toBe(19);
    expect(restored.calcState.stateMultPct).toBe(25);
    expect(restored.targetGoal).toBe(2500);
    expect(restored.sortMode).toBe("strata");
    expect(restored.focusPop).toBe("engineers");
    expect(restored.countryTag).toBe("JAP");

    expect(
      getPopModifierModChange(
        { id: "law:law_vc_test", key: "law_vc_test", category: "law", vc_change: "added" },
        "victorian-century",
      )?.kind,
    ).toBe("added");

    // 1836 starting country one-click loader
    const countryPatch = derivePopCalcPatchFromCountry(
      {
        tag: "RUS",
        primaryCultures: ["russian"],
        religion: "orthodox",
        startingLaws: [
          { key: "law_subjecthood" },
          { key: "law_state_religion" },
          { key: "law_serfdom" },
          { key: "law_peasant_levies" },
        ],
      },
      [],
    );
    expect(countryPatch.citizenshipLaw).toBe("law_subjecthood");
    expect(countryPatch.churchLaw).toBe("law_state_religion");
    expect(countryPatch.isSerfdomPeasant).toBe(true);
    expect(countryPatch.peasantLevies).toBe(true);
    expect(countryPatch.primaryCultureKey).toBe("russian");
    expect(countryPatch.stateReligionKey).toBe("orthodox");
  });
});

describe("site-preferences & map overlord color integration", () => {
  it("detects RA player easter-egg traits and characters accurately", () => {
    const sponsorTrait = { key: "ra_sponsor_test", source_file: "common/character_traits/ra_sponsor_traits.txt" };
    const normalTrait = { key: "brave", source_file: "common/character_traits/personality_traits.txt" };
    expect(isRaEasterEggTrait(sponsorTrait)).toBe(true);
    expect(isRaEasterEggTrait(normalTrait)).toBe(false);

    const hiddenTraits = new Set(["ra_sponsor_test"]);
    expect(
      isRaEasterEggCharacter(
        { key: "c1", traits: ["ra_sponsor_test"] } as never,
        hiddenTraits,
      ),
    ).toBe(true);
    expect(
      isRaEasterEggCharacter(
        { key: "c2", source_files: ["common/character_templates/dsk_leaders_asia.txt"] } as never,
        hiddenTraits,
      ),
    ).toBe(true);
    expect(
      isRaEasterEggCharacter(
        { key: "c3", traits: ["brave"] } as never,
        hiddenTraits,
      ),
    ).toBe(false);
  });

  it("colors lower subjects with their overlord map color when subjectOverlordColors is enabled", () => {
    const countries = [
      { tag: "GBR", colorHex: "#d45566" },
      {
        tag: "BIC",
        colorHex: "#55aa77",
        startingOverlordTag: "GBR",
        startingSubjectType: "subject_type_dominion",
        startingSubjectUsesOverlordColor: true,
      },
    ];
    const normal = buildMapLayer({
      mode: "owner",
      siteId: "vic3",
      stateRegions: [],
      strategicRegions: [],
      countries,
      subjectOverlordColors: false,
      i18n: mockI18nZh,
    });
    const overlord = buildMapLayer({
      mode: "owner",
      siteId: "vic3",
      stateRegions: [],
      strategicRegions: [],
      countries,
      subjectOverlordColors: true,
      i18n: mockI18nZh,
    });
    expect(normal.ownerColors?.get("BIC")).toBe("#55aa77");
    expect(overlord.ownerColors?.get("BIC")).toBe("#d45566");
  });

  it("serializes and safely parses achievement checklist JSON backups", () => {
    const valid = new Set(["victorian_century", "great_game", "luxurious_luxembourg"]);
    const exported = serializeAchievedProgress(new Set(["great_game", "victorian_century"]));
    const roundTrip = parseAchievedProgressJson(exported, valid);
    expect(roundTrip.error).toBeUndefined();
    expect(roundTrip.keys).toEqual(["great_game", "victorian_century"]);
    expect(roundTrip.ignored).toBe(0);

    // Supports bare array format and filters unknown keys
    const bare = parseAchievedProgressJson(
      JSON.stringify(["victorian_century", "nonexistent_ach", ""]),
      valid,
    );
    expect(bare.error).toBeUndefined();
    expect(bare.keys).toEqual(["victorian_century"]);
    expect(bare.ignored).toBe(2);

    // Gracefully rejects invalid JSON
    expect(parseAchievedProgressJson("{broken", valid).error).toBe("invalid_json");
    expect(parseAchievedProgressJson('{"foo":123}', valid).error).toBe("invalid_format");
  });
});

describe("military-technology cross-linking helpers", () => {
  it("resolves ship-modification labels and icons cleanly", () => {
    const label = resolveTechnologyReferenceLabel(
      { key: "ship_mod_ironclad_armor" },
      "ship-modification",
      mockI18nZh,
    );
    expect(label).toBe("铁甲舰装甲");

    const icon = resolveTechnologyReferenceIconUrl(
      { key: "ship_mod_ironclad_armor", icon_path: "assets/ship-modifications/ship_designer_armor_low.webp" },
      "ship-modification",
      "vic3",
    );
    expect(icon).toBe("/assets/ship-modifications/ship_designer_armor_low.webp");
  });
});

describe("legacy route aliases & 5-site manifest route guards", () => {
  it("parses legacy /pop/needs, /content/*, and /pop/* aliases accurately", () => {
    expect(parseGoodsSubRoute("/pop/needs/wealth")).toEqual({ panel: "wealth", key: "" });
    expect(parseGoodsSubRoute("/pop/needs/substitutes")).toEqual({ panel: "needs", key: "" });
    expect(parseGoodsSubRoute("/pop/needs")).toEqual({ panel: "needs", key: "" });
    expect(parseSocietyRoute("/content/decision/dec_test")).toEqual({ tab: "decision", itemId: "dec_test" });
    expect(parseSocietyRoute("/content/event/ev_1848")).toEqual({ tab: "event", itemId: "ev_1848" });
    expect(parsePopRoute("/pop/calculator")).toEqual({ tab: "calculator", selectedKey: "" });
    expect(parsePopRoute("/pop/professions/academics")).toEqual({ tab: "professions", selectedKey: "academics" });
  });

  it("enforces module boundaries across all five database editions", () => {
    const vic3 = getSiteManifest("vic3");
    const vc = getSiteManifest("victorian-century");
    const erwr = getSiteManifest("real-world-resources");
    const ra = getSiteManifest("realism-ai");
    const trrr = getSiteManifest("tr-rr-compat");

    for (const full of [vic3, vc]) {
      expect(isRouteSupportedBySite(full, "/law")).toBe(true);
      expect(isRouteSupportedBySite(full, "/building/planner")).toBe(true);
      expect(isRouteSupportedBySite(full, "/company/solver")).toBe(true);
      expect(isRouteSupportedBySite(full, "/region/statistics")).toBe(true);
      expect(isRouteSupportedBySite(full, "/achievement")).toBe(true);
      expect(isRouteSupportedBySite(full, "/pops")).toBe(true);
    }

    for (const resSite of [erwr, trrr]) {
      expect(isRouteSupportedBySite(resSite, "/region")).toBe(true);
      expect(isRouteSupportedBySite(resSite, "/region/statistics")).toBe(true);
      expect(isRouteSupportedBySite(resSite, "/state-region/STATE_SILESIA")).toBe(true);
      expect(isRouteSupportedBySite(resSite, "/settings")).toBe(true);
      expect(isRouteSupportedBySite(resSite, "/about")).toBe(true);
      expect(isRouteSupportedBySite(resSite, "/law")).toBe(false);
      expect(isRouteSupportedBySite(resSite, "/building/planner")).toBe(false);
      expect(isRouteSupportedBySite(resSite, "/achievement")).toBe(false);
    }

    expect(isRouteSupportedBySite(ra, "/character")).toBe(true);
    expect(isRouteSupportedBySite(ra, "/character/traits")).toBe(true);
    expect(isRouteSupportedBySite(ra, "/settings")).toBe(true);
    expect(isRouteSupportedBySite(ra, "/about")).toBe(true);
    expect(isRouteSupportedBySite(ra, "/law")).toBe(false);
    expect(isRouteSupportedBySite(ra, "/region/statistics")).toBe(false);
    expect(DEFAULT_SITE_PREFERENCES.fontStyle).toBe("serif");
    expect(DEFAULT_SITE_PREFERENCES.fontScale).toBe("normal");
  });
});
