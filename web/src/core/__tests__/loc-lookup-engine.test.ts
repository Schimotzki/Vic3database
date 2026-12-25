import { describe, expect, it } from "vitest";
import {
  cleanPdxLocText,
  collectRuntimeDatasetRefs,
  extractNestedLookupKey,
  formatParadoxYmlSnippet,
  hydrateLocMetaEntries,
  LOC_CAT_CONCEPT,
  LOC_CAT_SCRIPT,
  LOC_CAT_TOOLTIP,
  normalizeCompareLocales,
  parseLocQuery,
  searchLocEntries,
  serializeLocQuery,
  tokenizeRawPdxText,
  type LocLookupMetaPayload,
} from "../domain/loc-lookup-engine";
import type { LoadedDataset } from "../types";

const SAMPLE_META: LocLookupMetaPayload = {
  version: "1.15.3",
  generatedAt: "2026-12-24T00:00:00Z",
  totalKeys: 3,
  vanillaKeys: 2,
  vcAddedKeys: 1,
  vcOverrideKeys: 1,
  files: ["content_104_l_<lang>.yml", "concepts_l_<lang>.yml", "vc_tooltips_l_<lang>.yml"],
  entries: [
    ["ethno_nationalist_leaders.tt", LOC_CAT_TOOLTIP | LOC_CAT_SCRIPT, 0, 0],
    ["concept_political_movement", LOC_CAT_CONCEPT, 2, 1, 2],
    ["vc_custom_reform_tt", LOC_CAT_TOOLTIP, 1, 2],
  ],
  refs: {
    "ethno_nationalist_leaders.tt": [["event", "fascism_events.6", 0]],
    vc_custom_reform_tt: [["journal", "je_vc_reform", 1]],
  },
};

const SAMPLE_ZH: Record<string, string> = {
  "ethno_nationalist_leaders.tt":
    "[SCOPE.gsInterestGroup('ethno_nationalist_ig').GetName]在受到相应[concept_political_movement]的[Concept('concept_political_movement_pressure', '$concept_political_movement_pressured_short|q$')]时会更有可能选择族裔民族主义者领袖。",
  concept_political_movement: "政治运动",
  concept_political_movement_pressured_short: "施压",
  vc_custom_reform_tt: "#V 维多利亚世纪#!：完成@gold!财政改革\\n解锁新决议。",
};

const SAMPLE_EN: Record<string, string> = {
  "ethno_nationalist_leaders.tt":
    "The [SCOPE.gsInterestGroup('ethno_nationalist_ig').GetName] will be much more likely to select Ethno-Nationalist leaders when [Concept('concept_political_movement_pressure', '$concept_political_movement_pressured_short|q$')] by an applicable [concept_political_movement].",
  concept_political_movement: "Political Movement",
  concept_political_movement_pressured_short: "Pressured",
  vc_custom_reform_tt: "#V Victorian Century#!: Complete @gold! fiscal reform\\nUnlocks new decision.",
};

const SAMPLE_VC_OVERRIDE_ZH: Record<string, string> = {
  concept_political_movement: "政治运动（VC修订）",
};

describe("loc-lookup-engine", () => {
  it("hydrates compact meta tuples with categories, source flags, files, and routes", () => {
    const entries = hydrateLocMetaEntries(SAMPLE_META);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({
      key: "ethno_nationalist_leaders.tt",
      source: "vanilla",
      sourceFile: "content_104_l_<lang>.yml",
      categories: ["tooltip", "script"],
    });
    expect(entries[0].refs[0]).toMatchObject({
      kind: "event",
      entityKey: "fascism_events.6",
      siteId: "vic3",
      routePath: "/event/fascism_events.6",
    });
    expect(entries[1]).toMatchObject({
      source: "vc-override",
      sourceFile: "concepts_l_<lang>.yml",
      vcSourceFile: "vc_tooltips_l_<lang>.yml",
    });
    expect(entries[2].refs[0]).toMatchObject({
      kind: "journal",
      entityKey: "je_vc_reform",
      siteId: "victorian-century",
      routePath: "/journal/je_vc_reform",
    });
  });

  it("tokenizes raw PDX localization losslessly with semantic token kinds", () => {
    const raw = SAMPLE_ZH["vc_custom_reform_tt"];
    const tokens = tokenizeRawPdxText(raw);
    expect(tokens.map((t) => t.text).join("")).toBe(raw);
    expect(tokens.some((t) => t.kind === "color" && t.text === "#V")).toBe(true);
    expect(tokens.some((t) => t.kind === "icon" && t.text === "@gold!")).toBe(true);
    expect(tokens.some((t) => t.kind === "newline" && t.text === "\\n")).toBe(true);

    const ethnoTokens = tokenizeRawPdxText(SAMPLE_ZH["ethno_nationalist_leaders.tt"]);
    expect(ethnoTokens.map((t) => t.text).join("")).toBe(SAMPLE_ZH["ethno_nationalist_leaders.tt"]);
    expect(ethnoTokens.filter((t) => t.kind === "bracket").length).toBe(3);
  });

  it("cleans raw PDX text by expanding macros, concepts, scopes, and stripping markup", () => {
    const cleanedZh = cleanPdxLocText(SAMPLE_ZH["ethno_nationalist_leaders.tt"], SAMPLE_ZH, "zh-Hans");
    expect(cleanedZh).toBe("〈目标利益集团〉在受到相应政治运动的施压时会更有可能选择族裔民族主义者领袖。");

    const cleanedEn = cleanPdxLocText(SAMPLE_EN["ethno_nationalist_leaders.tt"], SAMPLE_EN, "en");
    expect(cleanedEn).toBe(
      "The <Interest Group> will be much more likely to select Ethno-Nationalist leaders when Pressured by an applicable Political Movement.",
    );

    const cleanedVc = cleanPdxLocText(SAMPLE_ZH["vc_custom_reform_tt"], SAMPLE_ZH, "zh-Hans");
    expect(cleanedVc).toBe("维多利亚世纪：完成财政改革\n解锁新决议。");
  });

  it("supports exact/prefix/fuzzy key lookup and reverse lookup by translated text or VC override", () => {
    const entries = hydrateLocMetaEntries(SAMPLE_META);
    const dicts = { "zh-Hans": SAMPLE_ZH, en: SAMPLE_EN };
    const overrides = { "zh-Hans": SAMPLE_VC_OVERRIDE_ZH };

    // Exact key lookup
    const byKey = searchLocEntries({
      entries,
      query: "ethno_nationalist_leaders.tt",
      category: "all",
      source: "all",
      onlyReferenced: false,
      searchLocales: ["zh-Hans", "en"],
      dictsByLocale: dicts,
      overridesByLocale: overrides,
    });
    expect(byKey.hits[0].entry.key).toBe("ethno_nationalist_leaders.tt");
    expect(byKey.hits[0].matchedIn).toBe("key");
    expect(byKey.hits[0].score).toBeGreaterThanOrEqual(1000);

    // Reverse lookup by Chinese translation (including Traditional Chinese input normalized)
    const byZh = searchLocEntries({
      entries,
      query: "族裔民族主義者領袖",
      category: "all",
      source: "all",
      onlyReferenced: false,
      searchLocales: ["zh-Hans", "en"],
      dictsByLocale: dicts,
      overridesByLocale: overrides,
    });
    expect(byZh.hits).toHaveLength(1);
    expect(byZh.hits[0].entry.key).toBe("ethno_nationalist_leaders.tt");
    expect(byZh.hits[0].matchedIn).toBe("value");

    // Reverse lookup by VC override text
    const byOv = searchLocEntries({
      entries,
      query: "VC修订",
      category: "all",
      source: "vc-override",
      onlyReferenced: false,
      searchLocales: ["zh-Hans", "en"],
      dictsByLocale: dicts,
      overridesByLocale: overrides,
    });
    expect(byOv.hits).toHaveLength(1);
    expect(byOv.hits[0].entry.key).toBe("concept_political_movement");
    expect(byOv.hits[0].matchedIn).toBe("override");
  });

  it("collects live reverse references from loaded dataset", () => {
    const mockDataset = {
      siteId: "vic3",
      events: [{ key: "fascism_events.6", options: [{ tooltip: "ethno_nationalist_leaders.tt" }] }],
      contentEvents: [],
      journalEntries: [],
      decisions: [],
      companies: [{ key: "company_test", possible_raw: "custom_tooltip = ethno_nationalist_leaders.tt" }],
    } as unknown as LoadedDataset;

    const refs = collectRuntimeDatasetRefs(mockDataset, "ethno_nationalist_leaders.tt");
    expect(refs.map((r) => `${r.kind}:${r.entityKey}`)).toEqual([
      "event:fascism_events.6",
      "company:company_test",
    ]);
  });

  it("normalizes compareLocales (1-4 cap) and round-trips URL queries", () => {
    expect(normalizeCompareLocales(null, "zh-Hans")).toEqual(["zh-Hans", "en"]);
    expect(normalizeCompareLocales(null, "en")).toEqual(["en", "zh-Hans"]);
    expect(normalizeCompareLocales("zh-Hans,en,de,ja,fr,invalid", "zh-Hans")).toEqual([
      "zh-Hans",
      "en",
      "de",
      "ja",
    ]);

    const qs = serializeLocQuery(
      {
        q: "ethno_nationalist_leaders.tt",
        category: "tooltip",
        source: "vanilla",
        onlyReferenced: true,
        compareLocales: ["zh-Hans", "en", "de"],
        selectedKey: "ethno_nationalist_leaders.tt",
      },
      "zh-Hans",
    );
    expect(parseLocQuery(qs, "zh-Hans")).toEqual({
      q: "ethno_nationalist_leaders.tt",
      category: "tooltip",
      source: "vanilla",
      onlyReferenced: true,
      compareLocales: ["zh-Hans", "en", "de"],
      selectedKey: "ethno_nationalist_leaders.tt",
    });
  });

  it("cleans *_no_icon macros, localized scope placeholders in de/ja, and isolates VC entries in vanilla mode", () => {
    const cleanedDe = cleanPdxLocText(
      "[SCOPE.gsInterestGroup('ig').GetName] & $bureaucrats_no_icon$ [SCOPE.ScriptValue('large_radicals')|+=1%]",
      { bureaucrats: "Bürokraten" },
      "de",
    );
    expect(cleanedDe).toBe("<Interessengruppe> & Bürokraten 10%");

    const entries = hydrateLocMetaEntries(SAMPLE_META);
    const vanillaOnly = searchLocEntries({
      entries,
      query: "",
      category: "all",
      source: "vanilla",
      onlyReferenced: false,
      searchLocales: ["zh-Hans"],
      dictsByLocale: { "zh-Hans": SAMPLE_ZH },
      overridesByLocale: { "zh-Hans": SAMPLE_VC_OVERRIDE_ZH },
    });
    expect(vanillaOnly.hits.some((h) => h.entry.key === "vc_custom_reform_tt")).toBe(false);
    expect(vanillaOnly.hits[0].entry.key).toBe("ethno_nationalist_leaders.tt");

    // Advanced cleaning + nested lookup + Paradox .yml export
    const cleanedAdv = cleanPdxLocText(
      "[GetPlayer.GetTooltipTag]$EFFECT_LIST_BULLET$[ROOT.GetCountry.GetCapital.GetName] $NUM$ [SelectLocalization(cond, 'concept_political_movement', 'fallback')]",
      { concept_political_movement: "政治运动" },
      "zh-Hans",
    );
    expect(cleanedAdv).toBe("• 〈首都〉 〈数值〉 政治运动");

    const known = new Set(["concept_political_movement", "bureaucrats"]);
    expect(extractNestedLookupKey({ kind: "bracket", text: "[concept_political_movement]" }, known)).toBe(
      "concept_political_movement",
    );
    expect(extractNestedLookupKey({ kind: "macro", text: "$bureaucrats_no_icon|v$" }, known)).toBe(
      "bureaucrats",
    );
    const yml = formatParadoxYmlSnippet("concept_political_movement", ["zh-Hans", "en"], {
      "zh-Hans": SAMPLE_ZH,
      en: SAMPLE_EN,
    });
    expect(yml).toContain(' concept_political_movement:0 "政治运动"');
    expect(yml).toContain(' concept_political_movement:0 "Political Movement"');
  });

  it("supports multi-term space AND search, quoted phrase search, cyclic macro guards, German pipe/GetAltName, and VC override yml export", () => {
    const entries = hydrateLocMetaEntries(SAMPLE_META);
    const dicts = { "zh-Hans": SAMPLE_ZH, en: SAMPLE_EN };
    const overrides = { "zh-Hans": SAMPLE_VC_OVERRIDE_ZH };

    // Space-separated multi-term AND matching on translated text
    const multiAnd = searchLocEntries({
      entries,
      query: "政治运动 族裔民族主义者",
      category: "all",
      source: "all",
      onlyReferenced: false,
      searchLocales: ["zh-Hans"],
      dictsByLocale: dicts,
      overridesByLocale: overrides,
    });
    expect(multiAnd.hits).toHaveLength(1);
    expect(multiAnd.hits[0].entry.key).toBe("ethno_nationalist_leaders.tt");

    // Quoted exact phrase matching
    const phraseHit = searchLocEntries({
      entries,
      query: '"族裔民族主义者领袖"',
      category: "all",
      source: "all",
      onlyReferenced: false,
      searchLocales: ["zh-Hans"],
      dictsByLocale: dicts,
      overridesByLocale: overrides,
    });
    expect(phraseHit.hits).toHaveLength(1);
    expect(phraseHit.hits[0].entry.key).toBe("ethno_nationalist_leaders.tt");

    // Self-recursive macro must NOT infinite-loop and German |l / GetAltName / GetDefine clean cleanly
    const cyclicDict = {
      self_loop: "prefix $self_loop$ suffix",
      bureaucrats: "@bureaucrats! $bureaucrats_no_icon$",
      bureaucrats_no_icon: "Bürokraten",
    };
    expect(cleanPdxLocText("$self_loop$", cyclicDict, "en")).toContain("prefix");
    expect(
      cleanPdxLocText(
        "Die [GetPlayer.GetAltName('NOM')] mit $bureaucrats|l$ ([GetDefine('NEconomy', 'MAX_TAX')])",
        cyclicDict,
        "de",
      ),
    ).toBe("Die <Land> mit Bürokraten (<Define:MAX_TAX>)");

    // Empty-query ranking demotes numeric-prefixed keys below normal cited entries
    const numericMeta: LocLookupMetaPayload = {
      ...SAMPLE_META,
      entries: [
        ["1_percent_of_pops_tt", LOC_CAT_TOOLTIP, 0, 0],
        ...SAMPLE_META.entries,
      ],
    };
    const ranked = searchLocEntries({
      entries: hydrateLocMetaEntries(numericMeta),
      query: "",
      category: "all",
      source: "vanilla",
      onlyReferenced: false,
      searchLocales: ["zh-Hans"],
      dictsByLocale: dicts,
      overridesByLocale: overrides,
    });
    expect(ranked.hits[0].entry.key).toBe("ethno_nationalist_leaders.tt");
    expect(ranked.hits[ranked.hits.length - 1].entry.key).toBe("1_percent_of_pops_tt");

    // Paradox .yml export prefers VC override text when preferOverride=true
    const ymlOverride = formatParadoxYmlSnippet(
      "concept_political_movement",
      ["zh-Hans", "en"],
      dicts,
      overrides,
      true,
    );
    expect(ymlOverride).toContain(' concept_political_movement:0 "政治运动（VC修订）"');
    expect(ymlOverride).toContain(' concept_political_movement:0 "Political Movement"');
  });

  it("matches single concept word inside [concept_*] via lazy expanded index and hydrates RA trait & TR-RR compat sources", () => {
    const entries = hydrateLocMetaEntries({
      ...SAMPLE_META,
      raTraitKeys: 1,
      trrrAddedKeys: 1,
      entries: [
        ...SAMPLE_META.entries,
        ["1_rawiner", LOC_CAT_SCRIPT, 3, 0],
        ["building_water_plant", LOC_CAT_SCRIPT, 4, 0],
      ],
      refs: {
        ...SAMPLE_META.refs,
        "1_rawiner": [["character", "char_ra_hero", 3]],
        building_water_plant: [["building", "building_water_plant", 4]],
      },
    });
    const dicts = {
      "zh-Hans": {
        ...SAMPLE_ZH,
        "1_rawiner": "常胜将军",
        building_water_plant: "水厂",
      },
      en: {
        ...SAMPLE_EN,
        "1_rawiner": "Victorious General",
        building_water_plant: "Water Plant",
      },
    };

    // Single-word search for "政治运动" must hit BOTH concept_political_movement AND ethno_nationalist_leaders.tt (which stores [concept_political_movement])
    const singleConcept = searchLocEntries({
      entries,
      query: "政治运动",
      category: "all",
      source: "vanilla",
      onlyReferenced: false,
      searchLocales: ["zh-Hans"],
      dictsByLocale: dicts,
      overridesByLocale: {},
    });
    expect(singleConcept.hits.map((h) => h.entry.key)).toEqual([
      "concept_political_movement",
      "ethno_nationalist_leaders.tt",
    ]);

    // RA trait source filtering & siteId route hydration
    const raOnly = searchLocEntries({
      entries,
      query: "",
      category: "all",
      source: "ra-trait",
      onlyReferenced: false,
      searchLocales: ["zh-Hans"],
      dictsByLocale: dicts,
      overridesByLocale: {},
    });
    expect(raOnly.hits).toHaveLength(1);
    expect(raOnly.hits[0].entry.source).toBe("ra-trait");
    expect(raOnly.hits[0].entry.refs[0]).toMatchObject({
      kind: "character",
      siteId: "realism-ai",
      routePath: "/character/char_ra_hero",
    });

    // TR-RR compat source filtering & siteId route hydration
    const trrrOnly = searchLocEntries({
      entries,
      query: "水厂",
      category: "all",
      source: "trrr-added",
      onlyReferenced: false,
      searchLocales: ["zh-Hans"],
      dictsByLocale: dicts,
      overridesByLocale: {},
    });
    expect(trrrOnly.hits).toHaveLength(1);
    expect(trrrOnly.hits[0].entry.source).toBe("trrr-added");
    expect(trrrOnly.hits[0].entry.refs[0]).toMatchObject({
      kind: "building",
      siteId: "tr-rr-compat",
      routePath: "/building/building_water_plant",
    });
  });
});
