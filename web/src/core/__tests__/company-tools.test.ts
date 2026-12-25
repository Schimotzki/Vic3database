import { describe, expect, it } from "vitest";
import {
  COMPANY_PREREQ_LABELS,
  buildCompanyToolBuildingGroups,
  buildComposerSummaryMarkdown,
  buildComposerSummaryXlsxSheets,
  buildSolverSolutionsMarkdown,
  buildSolverSolutionsXlsxSheets,
  companyMatchesComposerFilters,
  companyMatchesCountryPerspective,
  companyMatchesLocationFilter,
  companyMatchesModChangeFilter,
  composeCompanyBuildings,
  createCompanySolverModel,
  decodeComposerQueryToState,
  decodeSolverQueryToState,
  encodeComposerStateToQuery,
  encodeSolverStateToQuery,
  evaluateCompanyIncorporationForCountry,
  extractCompanyRestrictionRefs,
  formatComposedProsperityModifierValue,
  solveCompanyCombinations,
  solveCompanyCombinationsAsync,
  sortCompanySolutions,
  type SolverCompanyInput,
} from "../domain/company-tools-engine";
import { buildMultiSheetXlsxBytes } from "../export/xlsx-exporter";
import { matchesSearchWithPinyin } from "../pinyin";
import type { CompanyRecord, CountryRecord, CultureRecord, StateRegionRecord } from "../types";

// Load 1.x solver core directly to verify 100% golden parity
async function loadLegacySolverCore() {
  const mod = await import("@legacy-app/company-solver-core.js");
  return (
    (mod as Record<string, unknown>).default ||
    (globalThis as Record<string, unknown>).COMPANY_SOLVER_CORE
  ) as {
    createCompanySolverModel: typeof createCompanySolverModel;
    solveCompanyCombinations: typeof solveCompanyCombinations;
    sortCompanySolutions: typeof sortCompanySolutions;
  };
}

const SAMPLE_COMPANIES: CompanyRecord[] = [
  {
    key: "company_krupp",
    flavored_company: true,
    building_types: [{ key: "building_steel_mill" }, { key: "building_artillery_foundry" }],
    extension_building_types: [{ key: "building_iron_mine" }, { key: "building_coal_mine" }],
    possible_prestige_goods: [{ key: "prestige_good_krupp_guns" }],
    prosperity_modifiers: [
      { key: "building_steel_mill_throughput_add", value: 0.1, category: { key: "economy" } },
    ],
    potential_raw: `
      OR = {
        country_has_primary_culture = cu:north_german
        c:PRU ?= this
      }
      any_scope_state = {
        state_region = s:STATE_WESTPHALIA
        is_incorporated = yes
      }
    `,
    vc_change_kind: "adjusted",
    vc_change_fields: ["prosperity_modifiers"],
  },
  {
    key: "company_siemens",
    flavored_company: true,
    building_types: [{ key: "building_electrics_industry" }, { key: "building_railway" }],
    extension_building_types: [{ key: "building_motor_industry" }, { key: "building_steel_mill" }],
    possible_prestige_goods: [{ key: "prestige_good_siemens_telephones" }],
    prosperity_modifiers: [
      { key: "building_steel_mill_throughput_add", value: 0.05, category: { key: "economy" } },
      { key: "country_tech_spread_mult", value: 0.1, category: { key: "technology" } },
    ],
    potential_raw: `country_has_primary_culture = cu:north_german`,
  },
  {
    key: "company_generic_steel",
    flavored_company: false,
    building_types: [{ key: "building_steel_mill" }, { key: "building_iron_mine" }],
    extension_building_types: [{ key: "building_coal_mine" }],
    possible_prestige_goods: [{ key: "prestige_good_generic_steel" }],
    prosperity_modifiers: [],
  },
  {
    key: "company_generic_rail",
    flavored_company: false,
    building_types: [{ key: "building_railway" }, { key: "building_coal_mine" }],
    extension_building_types: [{ key: "building_motor_industry" }],
    possible_prestige_goods: [],
    prosperity_modifiers: [],
  },
  {
    key: "company_bubble_only",
    flavored_company: false,
    building_types: [{ key: "building_coal_mine" }],
    vc_change_kind: "adjusted",
    vc_change_fields: ["referenced_buildings"],
  },
];

const CULTURES: CultureRecord[] = [
  {
    key: "north_german",
    heritage: { key: "heritage_germanic", group_key: "heritage_group_european" },
    language: { key: "language_german", group_key: "language_group_germanic" },
  },
  {
    key: "french",
    heritage: { key: "heritage_francophone", group_key: "heritage_group_european" },
    language: { key: "language_french", group_key: "language_group_romance" },
  },
];

const COUNTRIES: CountryRecord[] = [
  {
    tag: "PRU",
    primaryCultures: ["north_german"],
    startingStates: ["STATE_BRANDENBURG", "STATE_WESTPHALIA"],
  },
  {
    tag: "FRA",
    primaryCultures: ["french"],
    startingStates: ["STATE_ILE_DE_FRANCE"],
  },
];

const STATES: StateRegionRecord[] = [
  { key: "STATE_WESTPHALIA", homeland_cultures: [{ key: "north_german" }] },
  { key: "STATE_BRANDENBURG", homeland_cultures: [{ key: "north_german" }] },
  { key: "STATE_ILE_DE_FRANCE", homeland_cultures: [{ key: "french" }] },
];

describe("Company Solver Core (100% golden parity with 1.x company-solver-core.js)", () => {
  it("produces identical solutions, extension selections, and usage statistics as 1.x", async () => {
    const legacy = await loadLegacySolverCore();
    const targets = ["building_steel_mill", "building_railway", "building_coal_mine"];
    const inputs: SolverCompanyInput[] = SAMPLE_COMPANIES.map((c) => ({
      key: c.key,
      name: c.key,
      building_types: c.building_types,
      extension_building_types: c.extension_building_types,
      possible_prestige_goods: c.possible_prestige_goods,
    }));

    const v2Model = createCompanySolverModel(inputs, targets);
    const v2Result = solveCompanyCombinations(v2Model, { companyCount: 2 });

    const legacyModel = legacy.createCompanySolverModel(inputs, targets);
    const legacyResult = legacy.solveCompanyCombinations(legacyModel, { companyCount: 2 });

    expect(v2Result.total).toBe(legacyResult.total);
    expect(v2Result.solutions.map((s) => s.companyKeys)).toEqual(
      legacyResult.solutions.map((s) => s.companyKeys),
    );
    expect(v2Result.solutions.map((s) => s.selectedExtensionKeys)).toEqual(
      legacyResult.solutions.map((s) => s.selectedExtensionKeys),
    );
    expect(v2Result.companyUsage).toEqual(legacyResult.companyUsage);

    const asyncResult = await solveCompanyCombinationsAsync(v2Model, { companyCount: 2 });
    expect(asyncResult.total).toBe(v2Result.total);
    expect(asyncResult.solutions.map((s) => s.companyKeys)).toEqual(
      v2Result.solutions.map((s) => s.companyKeys),
    );
  });

  it("matches 1.x sorting across prestige, unrestricted, no_extension, and incorporation modes", async () => {
    const legacy = await loadLegacySolverCore();
    const targets = ["building_steel_mill", "building_railway", "building_coal_mine"];
    const inputs: SolverCompanyInput[] = SAMPLE_COMPANIES.map((c) => ({
      key: c.key,
      name: c.key,
      building_types: c.building_types,
      extension_building_types: c.extension_building_types,
      possible_prestige_goods: c.possible_prestige_goods,
    }));

    const meta = new Map([
      [
        "company_krupp",
        {
          _hasRestriction: true,
          _prestigeKeys: ["prestige_good_krupp_guns"],
          _specialPrestigeKeys: ["prestige_good_krupp_guns"],
          _requiresStateIncorporation: true,
          _incorporationYears: 0,
        },
      ],
      [
        "company_siemens",
        {
          _hasRestriction: true,
          _prestigeKeys: ["prestige_good_siemens_telephones"],
          _specialPrestigeKeys: ["prestige_good_siemens_telephones"],
          _requiresStateIncorporation: false,
          _incorporationYears: 0,
        },
      ],
      [
        "company_generic_steel",
        {
          _hasRestriction: false,
          _prestigeKeys: ["prestige_good_generic_steel"],
          _specialPrestigeKeys: [],
          _requiresStateIncorporation: false,
          _incorporationYears: 0,
        },
      ],
      [
        "company_generic_rail",
        {
          _hasRestriction: false,
          _prestigeKeys: [],
          _specialPrestigeKeys: [],
          _requiresStateIncorporation: false,
          _incorporationYears: 0,
        },
      ],
    ]);

    const res = solveCompanyCombinations(createCompanySolverModel(inputs, targets), {
      companyCount: 2,
    });

    for (const sortMode of ["prestige", "unrestricted", "no_extension", "incorporation"] as const) {
      const v2Sorted = sortCompanySolutions(res.solutions, sortMode, meta);
      const legacySorted = legacy.sortCompanySolutions(res.solutions, sortMode, meta);
      expect(v2Sorted.map((s) => s.companyKeys)).toEqual(
        legacySorted.map((s) => s.companyKeys),
      );
    }
  });

  it("evaluates country perspective and incorporation duration accurately", () => {
    const ctx = {
      countryByTag: new Map(COUNTRIES.map((c) => [c.tag, c])),
      cultureByKey: new Map(CULTURES.map((c) => [c.key, c])),
      stateByKey: new Map(STATES.map((s) => [s.key, s])),
      stateRegions: STATES,
    };

    const pru = COUNTRIES[0];
    const fra = COUNTRIES[1];
    const krupp = SAMPLE_COMPANIES[0];

    const refs = extractCompanyRestrictionRefs(krupp, ctx);
    expect(refs.countries.map((c) => c.tag)).toContain("PRU");
    expect(refs.cultures.map((c) => c.key)).toContain("north_german");

    expect(companyMatchesCountryPerspective(krupp, pru, ctx)).toBe(true);
    expect(companyMatchesCountryPerspective(krupp, fra, ctx)).toBe(false);

    // Prussia starts owning Westphalia (homeland of north_german) -> 0 years (already incorporated)
    const pruInc = evaluateCompanyIncorporationForCountry(krupp, pru, ctx);
    expect(pruInc).toEqual({ requiresIncorporation: true, years: 0, startingOwned: true });

    // France shares heritage_group_european with north_german -> 15 years
    const fraInc = evaluateCompanyIncorporationForCountry(krupp, fra, ctx);
    expect(fraInc).toEqual({ requiresIncorporation: true, years: 15, startingOwned: false });
  });
});

describe("Company Composer, Mod Attribution & URL Serialization", () => {
  it("composes buildings, overlap sources, extensions, and stacks numeric prosperity modifiers", () => {
    const groups = buildCompanyToolBuildingGroups(SAMPLE_COMPANIES).map((g) => ({
      key: g.key,
      buildingKeys: g.items.map((i) => i.buildingKey),
    }));
    const summary = composeCompanyBuildings({
      companies: SAMPLE_COMPANIES,
      selectedCompanyKeys: ["company_krupp", "company_siemens"],
      selectedExtensions: { company_krupp: ["building_iron_mine"], company_siemens: ["building_steel_mill"] },
      buildingGroups: groups,
    });

    expect(summary.selectedCompanies).toHaveLength(2);
    // Steel mill covered by both Krupp (fixed) and Siemens (selected extension)
    expect(summary.buildingSources["building_steel_mill"]).toEqual([
      "company_krupp",
      "company_siemens",
    ]);
    // Stacked steel mill throughput: 0.1 + 0.05 = 0.15 -> formatted as +15%
    const econGroup = summary.prosperityGroups.find((g) => g.key === "economy");
    const steelMod = econGroup?.modifiers.find((m) => m.key === "building_steel_mill_throughput_add");
    expect(steelMod?.value).toBeCloseTo(0.15, 6);
    expect(steelMod?.sourceCompanyKeys).toEqual(["company_krupp", "company_siemens"]);
    const mockI18n = {
      locale: "zh-Hans" as const,
      uiMessages: {},
      dataMessages: { "mod:kill.val": "+10%" },
    };
    expect(formatComposedProsperityModifierValue(steelMod!, mockI18n)).toBe("+15%");

    // Stacked percent modifier whose key does not end with _mult (e.g. unit_kill_rate_add)
    const stackedPct = composeCompanyBuildings({
      companies: [
        {
          key: "c1",
          prosperity_modifiers: [
            { key: "unit_kill_rate_add", value: 0.1, loc: { value: "mod:kill.val" }, category: { key: "mil" } },
          ],
        },
        {
          key: "c2",
          prosperity_modifiers: [
            { key: "unit_kill_rate_add", value: 0.1, loc: { value: "mod:kill.val" }, category: { key: "mil" } },
          ],
        },
      ],
      selectedCompanyKeys: ["c1", "c2"],
      selectedExtensions: {},
    });
    const killMod = stackedPct.prosperityGroups[0].modifiers[0];
    expect(formatComposedProsperityModifierValue(killMod, mockI18n)).toBe("+20%");
    expect(killMod._stackedCount).toBe(2);
  });

  it("enforces normalizeModChange anti-bubble rule on company filters", () => {
    const intrinsic = SAMPLE_COMPANIES[0]; // prosperity_modifiers edited
    const bubbleOnly = SAMPLE_COMPANIES[4]; // only referenced_buildings

    expect(companyMatchesModChangeFilter(intrinsic, new Set(["adjusted"]), "victorian-century")).toBe(true);
    expect(companyMatchesModChangeFilter(bubbleOnly, new Set(["adjusted"]), "victorian-century")).toBe(false);
  });

  it("round-trips 1.x compatible Solver & Composer URL queries and uses official zh-Hans terminology", () => {
    const companyByKey = new Map(SAMPLE_COMPANIES.map((c) => [c.key, c]));
    const countryByTag = new Map(COUNTRIES.map((c) => [c.tag, c]));

    const solverParams = encodeSolverStateToQuery({
      selectedBuildings: ["building_steel_mill", "building_railway"],
      autoCompanyCount: false,
      companyCount: 3,
      selectedPrestigeGoods: ["prestige_good_krupp_guns"],
      unrestrictedOnly: false,
      excludeConstructionCompany: true,
      excludeGenericCompanies: true,
      excludeEasterEggCompanies: false,
      selectedCountryTag: "PRU",
      selectedStrategicRegions: ["region_north_germany"],
      selectedStateRegions: ["STATE_WESTPHALIA"],
      sortBy: "incorporation",
      requiredCompanies: ["company_krupp"],
      excludedCompanies: ["company_generic_rail"],
      selectedKinds: ["historical"],
      selectedDlcs: ["dlc013"],
      selectedModChanges: ["adjusted"],
    });
    const decodedSolver = decodeSolverQueryToState(solverParams, {
      validBuildingKeys: new Set(["building_steel_mill", "building_railway"]),
      companyByKey,
      countryByTag,
    });
    expect(decodedSolver?.selectedBuildings).toEqual(["building_steel_mill", "building_railway"]);
    expect(decodedSolver?.companyCount).toBe(3);
    expect(decodedSolver?.autoCompanyCount).toBe(false);
    expect(decodedSolver?.selectedCountryTag).toBe("PRU");
    expect(decodedSolver?.selectedStrategicRegions).toEqual(["region_north_germany"]);
    expect(decodedSolver?.selectedStateRegions).toEqual(["STATE_WESTPHALIA"]);
    expect(decodedSolver?.sortBy).toBe("incorporation");
    expect(decodedSolver?.requiredCompanies).toEqual(["company_krupp"]);
    expect(decodedSolver?.excludedCompanies).toEqual(["company_generic_rail"]);

    const composerParams = encodeComposerStateToQuery({
      selectedCompanyKeys: ["company_krupp", "company_siemens"],
      selectedExtensions: { company_krupp: ["building_iron_mine"] },
      selectedCountryTag: "PRU",
    });
    const decodedComposer = decodeComposerQueryToState(composerParams, {
      companyByKey,
      countryByTag,
    });
    expect(decodedComposer).toEqual({
      selectedCompanyKeys: ["company_krupp", "company_siemens"],
      selectedExtensions: { company_krupp: ["building_iron_mine"] },
      selectedCountryTag: "PRU",
    });

    // Official terminology guard
    expect(COMPANY_PREREQ_LABELS.recognized.zh).toBe("需受认可国家");
    expect(COMPANY_PREREQ_LABELS.recognized.zh).not.toContain("受承认");

    // Strategic/state location filter & pinyin search fallback
    const locCtx = {
      countryByTag,
      cultureByKey: new Map(CULTURES.map((c) => [c.key, c])),
      stateByKey: new Map(STATES.map((s) => [s.key, s])),
      stateRegions: STATES,
    };
    const krupp = SAMPLE_COMPANIES[0]; // anchored to STATE_WESTPHALIA
    const genericSteel = SAMPLE_COMPANIES[2]; // no state anchor -> matches any region
    expect(companyMatchesLocationFilter(krupp, new Set(["STATE_WESTPHALIA"]), locCtx)).toBe(true);
    expect(companyMatchesLocationFilter(krupp, new Set(["STATE_ILE_DE_FRANCE"]), locCtx)).toBe(false);
    expect(companyMatchesLocationFilter(genericSteel, new Set(["STATE_ILE_DE_FRANCE"]), locCtx)).toBe(true);
    // Strict region-bound mode excludes generic companies without HQ/state constraint
    expect(companyMatchesLocationFilter(genericSteel, new Set(["STATE_ILE_DE_FRANCE"]), locCtx, true)).toBe(false);
    expect(companyMatchesLocationFilter(krupp, new Set(["STATE_WESTPHALIA"]), locCtx, true)).toBe(true);

    // sro=1 URL roundtrip
    const strictParams = encodeSolverStateToQuery({
      ...decodedSolver!,
      strictLocationOnly: true,
    });
    expect(strictParams.get("sro")).toBe("1");
    const decodedStrict = decodeSolverQueryToState(strictParams, {
      validBuildingKeys: new Set(["building_steel_mill", "building_railway"]),
      companyByKey,
      countryByTag,
    });
    expect(decodedStrict?.strictLocationOnly).toBe(true);

    // Solver & Composer XLSX + Markdown exporters
    const mockI18n = { locale: "zh-Hans" as const, uiMessages: {}, dataMessages: {} };
    const bMap = new Map([
      ["building_steel_mill", { key: "building_steel_mill" }],
      ["building_railway", { key: "building_railway" }],
    ]);
    const pMap = new Map([["prestige_good_krupp_guns", { key: "prestige_good_krupp_guns" }]]);
    const solverSheets = buildSolverSolutionsXlsxSheets({
      solutions: [
        {
          companyKeys: ["company_krupp", "company_siemens"],
          companyNames: ["company_krupp", "company_siemens"],
          selectedExtensions: [null, null],
          selectedExtensionKeys: [[], []],
          extraCoverageKeys: ["building_artillery_foundry", "building_electrics_industry"],
        },
      ],
      targetBuildingKeys: ["building_steel_mill", "building_railway"],
      companyByKey,
      buildingByKey: bMap,
      prestigeByKey: pMap,
      metaByKey: new Map(),
      i18n: mockI18n,
      locale: "zh-Hans",
    });
    expect(solverSheets).toHaveLength(2);
    const solverXlsx = buildMultiSheetXlsxBytes(solverSheets);
    expect(solverXlsx[0]).toBe(0x50);
    expect(solverXlsx[1]).toBe(0x4b);
    expect(
      buildSolverSolutionsMarkdown({
        solutions: [
          {
            companyKeys: ["company_krupp"],
            companyNames: ["company_krupp"],
            selectedExtensions: [null],
            selectedExtensionKeys: [[]],
            extraCoverageKeys: ["building_artillery_foundry"],
          },
        ],
        targetBuildingKeys: ["building_steel_mill"],
        companyByKey,
        buildingByKey: bMap,
        prestigeByKey: pMap,
        metaByKey: new Map(),
        i18n: mockI18n,
        locale: "zh-Hans",
        total: 1,
      }),
    ).toContain("company_krupp");

    const compSummary = composeCompanyBuildings({
      companies: SAMPLE_COMPANIES,
      selectedCompanyKeys: ["company_krupp", "company_siemens"],
      selectedExtensions: {},
    });
    const compSheets = buildComposerSummaryXlsxSheets({
      summary: compSummary,
      buildingByKey: bMap,
      prestigeByKey: pMap,
      i18n: mockI18n,
      locale: "zh-Hans",
    });
    expect(compSheets).toHaveLength(3);
    const compXlsx = buildMultiSheetXlsxBytes(compSheets);
    expect(compXlsx[0]).toBe(0x50);
    expect(compXlsx[1]).toBe(0x4b);
    expect(
      buildComposerSummaryMarkdown({
        summary: compSummary,
        buildingByKey: bMap,
        prestigeByKey: pMap,
        i18n: mockI18n,
        locale: "zh-Hans",
      }),
    ).toContain("公司建筑组合器汇总");

    expect(matchesSearchWithPinyin("steel", "炼钢厂", "building_steel_mill")).toBe(true);
    expect(matchesSearchWithPinyin("炼钢", "炼钢厂", "building_steel_mill")).toBe(true);
    expect(matchesSearchWithPinyin("不存在", "炼钢厂", "building_steel_mill")).toBe(false);

    // Company composer building filter + industry charter toggle
    const baseComposerParams = {
      company: krupp,
      searchQuery: "",
      companyName: "Krupp",
      selectedCountry: null,
      selectedKinds: new Set<string>(),
      selectedCategories: new Set<string>(),
      selectedPrestigeFilter: "all",
      selectedDlcs: new Set<string>(),
      selectedModChanges: new Set<string>(),
      restrictionFilter: "all" as const,
      unincorporatedOnly: false,
      siteId: "vic3" as const,
      ruleCtx: locCtx,
    };
    expect(
      companyMatchesComposerFilters({
        ...baseComposerParams,
        selectedBuildings: new Set(["building_steel_mill"]),
        includeIndustryCharter: false,
      }),
    ).toBe(true);
    expect(
      companyMatchesComposerFilters({
        ...baseComposerParams,
        selectedBuildings: new Set(["building_iron_mine"]),
        includeIndustryCharter: false,
      }),
    ).toBe(false);
    expect(
      companyMatchesComposerFilters({
        ...baseComposerParams,
        selectedBuildings: new Set(["building_iron_mine"]),
        includeIndustryCharter: true,
      }),
    ).toBe(true);
  });
});
