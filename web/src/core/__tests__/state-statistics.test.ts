import { describe, expect, it } from "vitest";
import {
  buildStateStatisticsSummaryText,
  buildStateStatisticsXlsxSheets,
  decodeStateStatisticsQuery,
  encodeStateStatisticsQuery,
  summarizeStateRegions,
} from "../domain/state-statistics-engine";
import { buildMultiSheetXlsxBytes } from "../export/xlsx-exporter";
import type { BuildingRecord, StateRegionRecord } from "../types";

const MOCK_STATES: StateRegionRecord[] = [
  {
    key: "STATE_SILESIA",
    starting_population: 2_500_000,
    arable_land: 120,
    starting_owners: [{ tag: "PRU" }],
    starting_population_by_owner: [{ tag: "PRU", population: 2_500_000 }],
    capped_resources: [
      { key: "building_iron_mine", amount: 36 },
      { key: "building_coal_mine", amount: 80 },
    ],
    discoverable_resources: [
      { key: "building_oil_rig", discovered_amount: 0, undiscovered_amount: 20 },
    ],
    arable_resources: [{ key: "building_wheat_farm" }],
  },
  {
    key: "STATE_POSEN",
    starting_population: 1_200_000,
    arable_land: 90,
    starting_owners: [{ tag: "PRU" }, { tag: "RUS" }],
    starting_population_by_owner: [
      { tag: "PRU", population: 900_000 },
      { tag: "RUS", population: 300_000 },
    ],
    capped_resources: [{ key: "building_coal_mine", amount: 24 }],
    discoverable_resources: [],
    arable_resources: [{ key: "building_wheat_farm" }],
  },
  {
    key: "STATE_SEA_BALTIC",
    is_sea: true,
    starting_population: 0,
    arable_land: 0,
  },
];

const MOCK_BUILDINGS = new Map<string, BuildingRecord>([
  ["building_iron_mine", { key: "building_iron_mine" }],
  ["building_coal_mine", { key: "building_coal_mine" }],
  ["building_oil_rig", { key: "building_oil_rig" }],
]);

describe("State Statistics Engine (1.x state-statistics.js parity)", () => {
  it("ignores sea regions, aggregates resources, and handles split states under country perspective", () => {
    const allSummary = summarizeStateRegions(MOCK_STATES);
    expect(allSummary.stateCount).toBe(2);
    expect(allSummary.population).toBe(3_700_000);
    expect(allSummary.arableLand).toBe(210);
    expect(allSummary.splitStateCount).toBe(1);
    expect(allSummary.splitResourceExcluded).toBe(false);
    // Coal: 80 + 24 = 104, Iron: 36, Oil: 20 -> total 160
    expect(allSummary.totalResourceSlots).toBe(160);

    // Country perspective without split resources: Posen population counted for PRU (900k), Posen resources/arable excluded
    const pruExcluded = summarizeStateRegions(MOCK_STATES, "PRU", { includeSplitResources: false });
    expect(pruExcluded.population).toBe(3_400_000);
    expect(pruExcluded.arableLand).toBe(120);
    expect(pruExcluded.splitResourceExcluded).toBe(true);
    expect(pruExcluded.totalResourceSlots).toBe(136);

    // Country perspective with split resources enabled
    const pruIncluded = summarizeStateRegions(MOCK_STATES, "PRU", { includeSplitResources: true });
    expect(pruIncluded.population).toBe(3_400_000);
    expect(pruIncluded.arableLand).toBe(210);
    expect(pruIncluded.splitResourceExcluded).toBe(false);
    expect(pruIncluded.totalResourceSlots).toBe(160);
  });

  it("round-trips URL query parameters cleanly", () => {
    const query = encodeStateStatisticsQuery({
      selectedStateKeys: ["STATE_SILESIA", "STATE_POSEN"],
      selectedCountryTag: "PRU",
      includeSplitResources: true,
    });
    const decoded = decodeStateStatisticsQuery(query, new Set(["STATE_SILESIA", "STATE_POSEN"]));
    expect(decoded).toEqual({
      selectedStateKeys: ["STATE_SILESIA", "STATE_POSEN"],
      selectedCountryTag: "PRU",
      includeSplitResources: true,
    });
  });

  it("builds valid 3-sheet XLSX workbook bytes and markdown summary", () => {
    const summary = summarizeStateRegions(MOCK_STATES);
    const i18n = { locale: "zh-Hans" as const, uiMessages: {}, dataMessages: {} };
    const sheets = buildStateStatisticsXlsxSheets({
      summary,
      globalSummary: summary,
      i18n,
      locale: "zh-Hans",
      buildingByKey: MOCK_BUILDINGS,
      stateByKey: new Map(MOCK_STATES.map((s) => [s.key, s])),
    });
    expect(sheets).toHaveLength(3);
    const bytes = buildMultiSheetXlsxBytes(sheets);
    // ZIP magic bytes: PK\x03\x04
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);
    const decodedXml = new TextDecoder().decode(bytes);
    expect(decodedXml).toContain("xl/worksheets/sheet1.xml");
    expect(decodedXml).toContain("xl/worksheets/sheet2.xml");
    expect(decodedXml).toContain("xl/worksheets/sheet3.xml");

    const md = buildStateStatisticsSummaryText({
      summary,
      globalSummary: summary,
      i18n,
      locale: "zh-Hans",
      buildingByKey: MOCK_BUILDINGS,
    });
    expect(md).toContain("地域资源与人口统计");
    expect(md).toContain("100.0%");
  });
});
