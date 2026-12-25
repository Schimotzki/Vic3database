import { describe, expect, it } from "vitest";
import {
  buildAvailableDiffSources,
  buildSplitScriptRows,
  canonicalizeValue,
  compareEntityLists,
  computeLineDiff,
  extractDatasetEntities,
  filterDiffItems,
  filterDiffLinesWithContext,
  formatModifierScalar,
  formatUnifiedDiffText,
  getDiffFieldLabel,
  isPercentModifierKey,
  parseDiffQuery,
  parseDiffSourceId,
  serializeDiffQuery,
} from "../domain/diff-engine";
import type { LoadedDataset } from "../types";

const SRC_A = parseDiffSourceId("vic3:1.15.2");
const SRC_B = parseDiffSourceId("vic3:1.15.3");
const SRC_VC = parseDiffSourceId("victorian-century:1.15.3");

describe("diff-engine", () => {
  it("builds available sources from versionConfig plus 4 mod subsites", () => {
    const sources = buildAvailableDiffSources({
      site_title: "Vic3database",
      default_version: "1.15.3",
      versions: [
        { version: "1.15.3", label: "1.15.3", data_index: "versions/1.15.3/data-index.js" },
        { version: "1.15.2", label: "1.15.2", data_index: "versions/1.15.2/data-index.js" },
      ],
    });
    expect(sources.map((s) => s.id)).toEqual([
      "vic3:1.15.3",
      "vic3:1.15.2",
      "victorian-century:1.15.3",
      "real-world-resources:1.15.3",
      "tr-rr-compat:1.15.3",
      "realism-ai:1.15.3",
    ]);
  });

  it("canonicalizes entity wrappers and empty values to prevent false-positive diffs", () => {
    expect(canonicalizeValue({ key: "bg_agriculture", loc: { name: "x" } })).toBe("bg_agriculture");
    expect(canonicalizeValue([])).toBeNull();
    expect(canonicalizeValue(undefined)).toBeNull();
    expect(
      canonicalizeValue([
        { key: "trait_b", loc: { name: "B" } },
        { key: "trait_a", loc: { name: "A" } },
      ]),
    ).toEqual(["trait_a", "trait_b"]);
  });

  it("filters out non-intrinsic bubble-up fields and exporter schema additions", () => {
    const sharedA = Array.from({ length: 12 }, (_, i) => ({
      key: `law_${i}`,
      progressiveness: 10,
      amendments: [],
      disallowed_buildings: undefined,
      source_file: "00_laws.txt",
    }));
    const sharedB = Array.from({ length: 12 }, (_, i) => ({
      key: `law_${i}`,
      progressiveness: i === 0 ? 25 : 10,
      // Cross-entity bubble-up field (must NOT trigger a diff)
      amendments: i === 1 ? [{ key: "vc_amendment_new" }] : [],
      // Exporter schema addition present in 100% of B and 0% of A (must be auto-skipped)
      required_construction_value: 200,
      disallowed_buildings: [],
      vc_change_kind: "adjusted",
      vc_change_fields: ["amendments"],
      source_file: "vc_laws.txt",
    }));

    const res = compareEntityLists({
      sourceA: SRC_A,
      sourceB: SRC_VC,
      entityType: "law",
      listA: sharedA,
      listB: sharedB,
      messagesA: { "law:law_0.name": "示例法律" },
      messagesB: { "law:law_0.name": "示例法律" },
      locale: "zh-Hans",
    });

    expect(res.skippedSchemaFields).toContain("required_construction_value");
    expect(res.counts.modified).toBe(1);
    expect(res.counts.unchanged).toBe(11);
    expect(res.items[0].key).toBe("law_0");
    expect(res.items[0].fieldDiffs).toHaveLength(1);
    expect(res.items[0].fieldDiffs[0]).toMatchObject({
      field: "progressiveness",
      kind: "number",
      beforeText: "10",
      afterText: "25",
      numericDelta: 15,
      sentiment: "positive",
    });
  });

  it("computes modifier diffs with polarity-aware positive/negative sentiment", () => {
    const res = compareEntityLists({
      sourceA: SRC_A,
      sourceB: SRC_B,
      entityType: "law",
      listA: [
        {
          key: "law_tax",
          modifiers: [
            { key: "country_authority_add", value: 100, polarity: "good" },
            { key: "state_radicals_from_sol_change_mult", value: 0.1, polarity: "bad" },
          ],
        },
      ],
      listB: [
        {
          key: "law_tax",
          modifiers: [
            { key: "country_authority_add", value: 150, polarity: "good" },
            { key: "state_radicals_from_sol_change_mult", value: 0.25, polarity: "bad" },
            { key: "country_bureaucracy_mult", value: 0.05, polarity: "good" },
          ],
        },
      ],
      messagesA: {},
      messagesB: { country_authority_add: "行政力" },
      locale: "zh-Hans",
    });

    expect(res.items).toHaveLength(1);
    const modField = res.items[0].fieldDiffs.find((f) => f.kind === "modifiers");
    expect(modField?.modifierRows).toHaveLength(3);
    const auth = modField!.modifierRows!.find((r) => r.key === "country_authority_add");
    const rad = modField!.modifierRows!.find((r) => r.key === "state_radicals_from_sol_change_mult");
    const bur = modField!.modifierRows!.find((r) => r.key === "country_bureaucracy_mult");
    expect(auth).toMatchObject({ delta: 50, sentiment: "positive", label: "行政力" });
    // Increasing a "bad" polarity modifier is negative sentiment
    expect(rad).toMatchObject({ delta: 0.15, sentiment: "negative" });
    expect(bur).toMatchObject({ changeKind: "added", sentiment: "positive" });
  });

  it("detects stateRegion resource map deltas and added/removed entities", () => {
    const res = compareEntityLists({
      sourceA: SRC_B,
      sourceB: parseDiffSourceId("real-world-resources:1.15.3"),
      entityType: "stateRegion",
      listA: [
        {
          key: "STATE_SILESIA",
          arable_land: 90,
          capped_resources: { bg_coal_mining: 60, bg_iron_mining: 36 },
        },
        { key: "STATE_REMOVED", arable_land: 10 },
      ],
      listB: [
        {
          key: "STATE_SILESIA",
          arable_land: 120,
          capped_resources: { bg_coal_mining: 100, bg_iron_mining: 36, bg_sulfur_mining: 20 },
        },
        { key: "STATE_ADDED", arable_land: 45 },
      ],
      messagesA: {},
      messagesB: {},
      locale: "en",
    });

    expect(res.counts).toMatchObject({ added: 1, removed: 1, modified: 1, unchanged: 0 });
    const silesia = res.items.find((i) => i.key === "STATE_SILESIA")!;
    const resField = silesia.fieldDiffs.find((f) => f.field === "capped_resources")!;
    expect(resField.kind).toBe("resourceMap");
    expect(resField.modifierRows?.find((r) => r.key === "bg_coal_mining")).toMatchObject({
      before: 60,
      after: 100,
      delta: 40,
      sentiment: "positive",
    });
    expect(resField.modifierRows?.find((r) => r.key === "bg_sulfur_mining")).toMatchObject({
      changeKind: "added",
      delta: 20,
    });
  });

  it("adapts legacy snapshot schemas (contentEvents & historicalCharacters)", () => {
    const legacyDataset = {
      events: [],
      contentEvents: [{ id: "ev_1", title: "Legacy Event" }],
      characters: [],
      historicalCharacters: [{ key: "char_1" }],
    } as unknown as LoadedDataset;

    expect(extractDatasetEntities(legacyDataset, "event")).toHaveLength(1);
    expect(extractDatasetEntities(legacyDataset, "character")).toHaveLength(1);
  });

  it("computes line-level LCS script diff accurately", () => {
    const lines = computeLineDiff(
      "trigger = {\n  has_law = law_monarchy\n  gdp > 1000000\n}",
      "trigger = {\n  has_law = law_monarchy\n  gdp > 2500000\n  is_player = yes\n}",
    );
    expect(lines.filter((l) => l.kind === "same").map((l) => l.text)).toEqual([
      "trigger = {",
      "  has_law = law_monarchy",
      "}",
    ]);
    expect(lines.filter((l) => l.kind === "removed").map((l) => l.text)).toEqual([
      "  gdp > 1000000",
    ]);
    expect(lines.filter((l) => l.kind === "added").map((l) => l.text)).toEqual([
      "  gdp > 2500000",
      "  is_player = yes",
    ]);
  });

  it("round-trips diff URL query parameters and filters items", () => {
    const qs = serializeDiffQuery({
      sourceA: "vic3:1.15.3",
      sourceB: "victorian-century:1.15.3",
      entityType: "company",
      changeFilter: "added",
      search: "krupp",
      selectedKey: "company_krupp",
    });
    const parsed = parseDiffQuery(qs);
    expect(parsed).toEqual({
      sourceA: "vic3:1.15.3",
      sourceB: "victorian-century:1.15.3",
      entityType: "company",
      changeFilter: "added",
      search: "krupp",
      selectedKey: "company_krupp",
    });

    const filtered = filterDiffItems(
      [
        {
          key: "company_krupp",
          entityType: "company",
          changeKind: "added",
          nameA: "",
          nameB: "Krupp",
          displayName: "Krupp",
          hasScriptDiff: false,
          hasNumericDiff: false,
          fieldDiffs: [],
          summaryTags: [],
          routeA: null,
          routeB: "/company/company_krupp",
          rawA: null,
          rawB: {},
        },
        {
          key: "company_other",
          entityType: "company",
          changeKind: "modified",
          nameA: "Other",
          nameB: "Other",
          displayName: "Other",
          hasScriptDiff: true,
          hasNumericDiff: false,
          fieldDiffs: [],
          summaryTags: [],
          routeA: "/company/company_other",
          routeB: "/company/company_other",
          rawA: {},
          rawB: {},
        },
      ],
      { changeFilter: "added", search: "krupp" },
    );
    expect(filtered.map((x) => x.key)).toEqual(["company_krupp"]);
  });

  it("suppresses embedded building_group schema noise, formats *_mult as percent, and detects missing snapshots", () => {
    expect(formatModifierScalar("country_bureaucrats_pol_str_mult", 0.5, true)).toBe("+50%");
    expect(formatModifierScalar("country_bureaucrats_pol_str_mult", -0.25, true)).toBe("-25%");
    expect(formatModifierScalar("country_authority_add", 100, true)).toBe("+100");

    const buildingRes = compareEntityLists({
      sourceA: SRC_B,
      sourceB: SRC_VC,
      entityType: "building",
      listA: [
        {
          key: "building_iron_mine",
          building_group: { key: "bg_mining", category_key: "resource", order: 10 },
        },
      ],
      listB: [
        {
          key: "building_iron_mine",
          building_group: {
            key: "bg_mining",
            category_key: "resource",
            order: 10,
            economy_of_scale: true,
            is_government_funded: false,
          },
        },
      ],
      messagesA: {},
      messagesB: {},
      locale: "zh-Hans",
    });
    expect(buildingRes.counts.modified).toBe(0);
    expect(buildingRes.counts.unchanged).toBe(1);

    const missingRes = compareEntityLists({
      sourceA: SRC_A,
      sourceB: SRC_B,
      entityType: "lawAmendment",
      listA: [],
      listB: Array.from({ length: 15 }, (_, i) => ({ key: `amend_${i}` })),
      messagesA: {},
      messagesB: {},
      locale: "zh-Hans",
    });
    expect(missingRes.missingSnapshotSide).toBe("A");
    expect(missingRes.items).toHaveLength(0);

    const split = buildSplitScriptRows("a\nb\nc", "a\nx\ny\nc");
    expect(split).toEqual([
      { leftLine: 1, leftText: "a", leftKind: "same", rightLine: 1, rightText: "a", rightKind: "same" },
      { leftLine: 2, leftText: "b", leftKind: "removed", rightLine: 2, rightText: "x", rightKind: "added" },
      { leftLine: null, leftText: "", leftKind: "empty", rightLine: 3, rightText: "y", rightKind: "added" },
      { leftLine: 3, leftText: "c", leftKind: "same", rightLine: 4, rightText: "c", rightKind: "same" },
    ]);
  });

  it("diffs ideology law_stances structurally and formats context-focused unified diffs", () => {
    const res = compareEntityLists({
      sourceA: SRC_B,
      sourceB: SRC_VC,
      entityType: "ideology",
      listA: [
        {
          key: "ideology_test",
          law_stances: [
            { law_key: "law_monarchy", stance: "strongly_approve" },
            { law_key: "law_republic", stance: "disapprove" },
          ],
        },
      ],
      listB: [
        {
          key: "ideology_test",
          law_stances: [
            { law_key: "law_monarchy", stance: "approve" },
            { law_key: "law_republic", stance: "disapprove" },
            { law_key: "law_council_republic", stance: "strongly_disapprove" },
          ],
        },
      ],
      messagesA: { "law:law_monarchy.name": "君主制" },
      messagesB: { "law:law_monarchy.name": "君主制" },
      locale: "zh-Hans",
    });

    const stanceField = res.items[0].fieldDiffs.find((f) => f.kind === "stances");
    expect(stanceField?.stanceRows).toHaveLength(2);
    expect(stanceField!.stanceRows![0]).toMatchObject({
      lawKey: "law_council_republic",
      before: "",
      after: "strongly_disapprove",
      changeKind: "added",
    });
    expect(stanceField!.stanceRows![1]).toMatchObject({
      lawKey: "law_monarchy",
      lawLabel: "君主制",
      before: "strongly_approve",
      after: "approve",
    });

    const longBefore = Array.from({ length: 20 }, (_, i) => `line_${i}`).join("\n");
    const longAfter = Array.from({ length: 20 }, (_, i) => (i === 10 ? "line_10_changed" : `line_${i}`)).join("\n");
    const focused = filterDiffLinesWithContext(computeLineDiff(longBefore, longAfter), 2);
    expect(focused.some((x) => x.kind === "separator")).toBe(true);
    const unified = formatUnifiedDiffText("a\nb", "a\nc", "A", "B");
    expect(unified).toBe("--- A\n+++ B\n a\n-b\n+c");
  });

  it("formats PM flat goods/employment *_add modifiers as flat integers, diffs options/interestGroups structurally, and filters debug events", () => {
    // Regression: goods_input_*_add / goods_output_*_add / building_employment_*_add are flat amounts, NEVER percentages
    expect(isPercentModifierKey("goods_input_transportation_add")).toBe(false);
    expect(isPercentModifierKey("goods_output_fruit_add")).toBe(false);
    expect(isPercentModifierKey("building_employment_laborers_add")).toBe(false);
    expect(formatModifierScalar("goods_input_transportation_add", 5, true)).toBe("+5");
    expect(formatModifierScalar("goods_output_fruit_add", 45, true)).toBe("+45");
    expect(formatModifierScalar("building_employment_laborers_add", -500, true)).toBe("-500");
    expect(formatModifierScalar("building_throughput_add", 0.2, true)).toBe("+20%");

    // Field labels distinguish character traits vs stateRegion traits
    expect(getDiffFieldLabel("traits", true, "character")).toBe("人物特质");
    expect(getDiffFieldLabel("traits", true, "stateRegion")).toBe("地区特质");
    expect(getDiffFieldLabel("interestGroups", true, "country")).toBe("利益集团配置");

    // Debug events filtered out
    const datasetWithDebug = {
      events: [
        { key: "debug.1", is_debug: true },
        { key: "debug.99" },
        { key: "test_evt", is_test: true },
        { key: "real_event.1", options: [{ name: "opt_a", default_option: true, effect_raw: "add_treasury = 100" }] },
      ],
      contentEvents: [],
    } as unknown as LoadedDataset;
    expect(extractDatasetEntities(datasetWithDebug, "event").map((e) => e.key)).toEqual(["real_event.1"]);

    // Event options structured diff + internal metadata filtered
    const evtRes = compareEntityLists({
      sourceA: SRC_A,
      sourceB: SRC_B,
      entityType: "event",
      listA: [
        {
          key: "real_event.1",
          country_scope_evidence: ["A"],
          options: [
            { name: "opt_a", default_option: true, effect_raw: "add_treasury = 100" },
          ],
        },
      ],
      listB: [
        {
          key: "real_event.1",
          country_scope_evidence: ["A", "B"],
          options: [
            { name: "opt_a", default_option: true, effect_raw: "add_treasury = 500" },
            { name: "opt_b", effect_raw: "add_radicals = 0.05" },
          ],
        },
      ],
      messagesA: {},
      messagesB: {},
      locale: "zh-Hans",
    });
    expect(evtRes.items).toHaveLength(1);
    expect(evtRes.items[0].fieldDiffs.some((f) => f.field === "country_scope_evidence")).toBe(false);
    const optField = evtRes.items[0].fieldDiffs.find((f) => f.kind === "options");
    expect(optField?.optionRows).toHaveLength(2);
    expect(optField?.optionRows?.find((r) => r.optionKey === "opt_a")?.changeKind).toBe("modified");
    expect(optField?.optionRows?.find((r) => r.optionKey === "opt_b")?.changeKind).toBe("added");

    // Country interestGroups structured diff
    const countryRes = compareEntityLists({
      sourceA: SRC_B,
      sourceB: SRC_VC,
      entityType: "country",
      listA: [
        {
          key: "GBR",
          interestGroups: [
            { key: "ig_landowners", in_government: true, ideologies: ["ideology_paternalistic"], traits: [] },
          ],
        },
      ],
      listB: [
        {
          key: "GBR",
          interestGroups: [
            {
              key: "ig_landowners",
              in_government: false,
              ideologies: ["ideology_paternalistic", "ideology_vc_extra"],
              traits: [],
            },
          ],
        },
      ],
      messagesA: {},
      messagesB: { ig_landowners: "地主" },
      locale: "zh-Hans",
    });
    const igField = countryRes.items[0].fieldDiffs.find((f) => f.kind === "interestGroups");
    expect(igField?.igRows).toHaveLength(1);
    expect(igField!.igRows![0]).toMatchObject({
      igKey: "ig_landowners",
      igLabel: "地主",
      govBefore: "yes",
      govAfter: "no",
    });
    expect(igField!.igRows![0].ideologiesAdded.map((x) => x.key)).toEqual(["ideology_vc_extra"]);

    // Side-by-side split view also supports onlyChanged ±context folding
    const longA = Array.from({ length: 18 }, (_, i) => `row_${i}`).join("\n");
    const longB = Array.from({ length: 18 }, (_, i) => (i === 9 ? "row_9_mod" : `row_${i}`)).join("\n");
    const foldedSplit = buildSplitScriptRows(longA, longB, true, 2);
    expect(foldedSplit.some((r) => "kind" in r && r.kind === "separator")).toBe(true);
    expect(foldedSplit.length).toBeLessThan(18);
  });
});
