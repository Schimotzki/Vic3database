import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { strToU8, zipSync } from "fflate";
import { afterEach, describe, expect, it } from "vitest";
import {
  auditSnapshotUnknownEntities,
  buildSaveCompanySolverPreset,
  buildSaveIncorporationPreset,
  buildSaveIndustryPlannerPreset,
  buildSaveStateStatisticsPreset,
  buildSaveTechSimulatorPreset,
  clearActiveSaveSnapshot,
  clearBinaryDecoderPlugins,
  compareSaveSnapshots,
  consumePendingSaveFile,
  getSaveAdvisorSnapshot,
  loadSaveHistorySnapshot,
  parseSaveBytes,
  probeSaveHeader,
  queueSaveFileForImport,
  registerBinaryDecoderPlugin,
  removeSaveFromHistory,
  resetSaveAdvisorForTests,
  SaveParseError,
  selectActiveSaveCountry,
  setActiveSaveSnapshot,
  switchActiveSaveFromHistory,
} from "../save-parser";
import type {
  BuildingRecord,
  CompanyRecord,
  CountryRecord,
  GoodRecord,
  LawRecord,
  ProductionMethodGroupRecord,
  ProductionMethodRecord,
  StateRegionRecord,
  TechnologyRecord,
} from "../types";

function makeSavHeader(version: "01" | "02", typeCode: string, metaLength = 0): Uint8Array {
  const hexLen = metaLength.toString(16).padStart(8, "0");
  return strToU8(`SAV${version}${typeCode}1234abcd${hexLen}\n`);
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return out;
}

/**
 * Builds a minimal binary meta_data block (0x55ad) with a chosen game version & date
 * so we can test both unsupported binary version handling and Phase 2 WASM plugin hooks.
 */
function buildSyntheticBinaryMeta(version: string): Uint8Array {
  const parts: number[] = [];
  const pushU16 = (v: number) => {
    parts.push(v & 0xff, (v >>> 8) & 0xff);
  };
  const pushI32 = (v: number) => {
    const buf = new ArrayBuffer(4);
    new DataView(buf).setInt32(0, v, true);
    parts.push(...new Uint8Array(buf));
  };
  const pushStr = (s: string) => {
    const b = strToU8(s);
    pushU16(0x000f);
    pushU16(b.length);
    parts.push(...b);
  };
  // 0x55ad = { 0x00ee = "version" 0x3245 = rawDate(1836.01.01) 0x001b = "GBR" }
  pushU16(0x55ad);
  pushU16(0x0001);
  pushU16(0x0003);
  pushU16(0x00ee);
  pushU16(0x0001);
  pushStr(version);
  pushU16(0x3245);
  pushU16(0x0001);
  pushU16(0x000c);
  pushI32((5000 + 1836) * 365 * 24);
  pushU16(0x001b);
  pushU16(0x0001);
  pushStr("Great Britain");
  pushU16(0x0004);
  return new Uint8Array(parts);
}

const SAMPLE_TEXT_META = `meta_data={
  version="1.15.3"
  game_date=1878.6.14
  name="Prussia"
  mods={
    "Victorian Century"
    "Community UI Mod"
  }
}`;

const SAMPLE_TEXT_GAMESTATE = `${SAMPLE_TEXT_META}
# Cold block with nested braces, quoted braces, and comments
pops={
  database={
    1={ culture=north_german note="contains { fake } braces" wealth=14 }
    2={ culture=south_german # comment with { unmatched brace
      wealth=11
    }
  }
}
characters={
  database={
    10={ first_name="Otto" last_name="von Bismarck" traits={ ambitious } }
  }
}
history={
  events={ 1836.1.1={ triggered=yes } }
}
battle_manager={
  database={
    99={ location=1234 }
  }
}
country_manager={
  database={
    1={
      definition=PRU
      states={ 10 11 12 }
      market=100
      color=rgb { 20 40 80 }
    }
    2={
      definition=FRA
      states={ 20 }
      market=200
    }
    3={
      # Duplicate TAG late-game civil war country
      definition=PRU
      states={ 30 }
      market=100
    }
    4=none
  }
}
states={
  database={
    10={
      region=STATE_BRANDENBURG
      country=1
      incorporation=1
      arable_land=45
    }
    11={
      region=STATE_SILESIA
      country=1
      incorporation=1
      arable_land=60
    }
    12={
      region=STATE_TOGO
      country=1
      incorporation=0.35
      arable_land=25
    }
    20={
      region=STATE_ILE_DE_FRANCE
      country=2
      incorporation=1
    }
    30={
      # Split state region shared with country 1
      region=STATE_SILESIA
      country=3
      incorporation=1
    }
  }
}
building_manager={
  database={
    501={
      building=building_steel_mills
      state=11
      levels=12
      active_production_methods={ pm_bessemer_process pm_rail_transport }
    }
    502={
      building=building_coal_mine
      state=11
      levels=8
      active_production_methods={ pm_atmospheric_engine_pump }
    }
    503={
      building=building_vc_custom_arsenal
      state=10
      levels=4
      active_production_methods={ pm_vc_custom }
    }
    504={
      building=building_steel_mills
      state=10
      levels=0
      active_production_methods={ pm_bessemer_process }
    }
    505={
      building=building_coal_mine
      state=20
      levels=5
      active_production_methods={ pm_atmospheric_engine_pump }
    }
  }
}
technology={
  database={
    1={
      country=1
      acquired_technologies={ bessemer_process corporate_charters stock_exchange unknown_mod_tech }
    }
    2={
      country=2
      acquired_technologies={ stock_exchange }
    }
  }
}
laws={
  database={
    1={ country=1 law=law_laissez_faire active=yes }
    2={ country=1 law=law_monarchy active=yes }
    3={ country=1 law=law_interventionism active=no }
    4={ country=1 law=law_vc_custom_charter active=yes }
    5={ country=2 law=law_interventionism active=yes }
  }
}
companies={
  database={
    701={
      country=1
      type=company_krupp
      state_region=STATE_SILESIA
      building=501
      prosperity=100
    }
    702={
      country=1
      type=company_vc_kaiser_yard
      state_region=STATE_BRANDENBURG
      building=503
      prosperity=80
    }
  }
}
market_manager={
  database={
    100={
      owner=1
      market_goods={
        steel={ price=60 base_price=50 buy_orders=240 sell_orders=200 }
        coal={ price=24 base_price=30 buy_orders=120 sell_orders=160 }
        mod_rare_earth={ price=90 base_price=80 buy_orders=10 sell_orders=8 }
      }
    }
    200={
      owner=2
      prices={ steel=55 coal=33 }
      base_prices={ steel=50 coal=30 }
    }
  }
}
military_formation_manager={
  database={
    801={ country=1 type=army num_units=45 }
    802={ country=1 type=army num_units=30 }
    803={ country=1 type=fleet num_units=20 }
    804={ country=2 type=army num_units=50 }
  }
}
player_manager={
  database={
    0={ country=1 }
  }
}
`;

afterEach(() => {
  clearBinaryDecoderPlugins();
  resetSaveAdvisorForTests();
});

describe("Pure-Frontend .v3 Save Parser & Tool Adapters", () => {
  it("probes bare text, SAV01/SAV02 text & compressed headers, binary headers, and rejects garbage", () => {
    expect(probeSaveHeader(strToU8(SAMPLE_TEXT_GAMESTATE)).format).toBe("text");
    expect(probeSaveHeader(concatBytes(makeSavHeader("02", "00"), strToU8(SAMPLE_TEXT_GAMESTATE))).format).toBe("text");
    expect(probeSaveHeader(concatBytes(makeSavHeader("02", "04"), zipSync({ gamestate: strToU8("a=1") }))).format).toBe("zip_text_all");
    expect(probeSaveHeader(concatBytes(makeSavHeader("01", "05"), zipSync({ gamestate: new Uint8Array([1, 2]) }))).format).toBe("zip_binary_all");
    expect(probeSaveHeader(concatBytes(makeSavHeader("01", "03", 4), new Uint8Array([1, 2, 3, 4]), zipSync({ gamestate: new Uint8Array([1]) }))).format).toBe("zip_binary_split");
    expect(probeSaveHeader(strToU8("not a valid v3 save at all")).format).toBe("unknown");
  });

  it("streams plain text saves, skips cold blocks, preserves dynamic IDs, and extracts all hot domains", async () => {
    const snap = await parseSaveBytes({
      bytes: strToU8(SAMPLE_TEXT_GAMESTATE),
      fileName: "prussia_1878.v3",
    });

    expect(snap.schemaVersion).toBe(2);
    expect(snap.date).toBe("1878.06.14");
    expect(snap.source.gameVersion).toBe("1.15.3");
    expect(snap.report.parserMode).toBe("text-stream");
    expect(snap.report.skippedColdBlocks).toEqual(
      expect.arrayContaining(["pops", "characters", "history", "battle_manager"]),
    );

    // Preserves duplicate TAG countries under distinct dynamic IDs
    expect(Object.keys(snap.countries)).toHaveLength(3);
    expect(snap.countries[1].tag).toBe("PRU");
    expect(snap.countries[3].tag).toBe("PRU");
    expect(snap.defaultCountryId).toBe(1);

    // Laws only include active = yes
    expect(snap.countries[1].laws).toEqual([
      "law_laissez_faire",
      "law_monarchy",
      "law_vc_custom_charter",
    ]);
    expect(snap.countries[1].technologies).toEqual([
      "bessemer_process",
      "corporate_charters",
      "stock_exchange",
      "unknown_mod_tech",
    ]);

    // Market prices & offsets
    expect(snap.markets[100].goods?.steel.priceOffsetPct).toBe(20);
    expect(snap.markets[100].goods?.coal.priceOffsetPct).toBe(-20);
    expect(snap.markets[200].goods?.steel.priceOffsetPct).toBe(10);

    // Military summary
    expect(snap.countries[1].militarySummary).toEqual({
      armyFormations: 2,
      navyFormations: 1,
      armyUnits: 75,
      navyUnits: 20,
    });

    // Mod subsite detection
    expect(snap.modHint.recommendedSiteId).toBe("victorian-century");
    expect(snap.modHint.detectedMods).toContain("Victorian Century");
  });

  it("decompresses and parses SAV02 zip_text_all and zip_text_split archives via fflate", async () => {
    // zip_text_all
    const zipAll = zipSync({
      meta: strToU8(SAMPLE_TEXT_META),
      gamestate: strToU8(SAMPLE_TEXT_GAMESTATE),
    });
    const allBytes = concatBytes(makeSavHeader("02", "04", 0), zipAll);
    const snapAll = await parseSaveBytes({ bytes: allBytes, fileName: "prussia_zip_all.v3" });
    expect(snapAll.source.format).toBe("zip_text_all");
    expect(snapAll.date).toBe("1878.06.14");
    expect(snapAll.countries[1].ownedRegionKeys).toContain("STATE_SILESIA");

    // zip_text_split (uncompressed meta followed by ZIP gamestate)
    const metaBytes = strToU8(SAMPLE_TEXT_META);
    const zipSplit = zipSync({ gamestate: strToU8(SAMPLE_TEXT_GAMESTATE) });
    const splitBytes = concatBytes(makeSavHeader("02", "02", metaBytes.byteLength), metaBytes, zipSplit);
    const snapSplit = await parseSaveBytes({ bytes: splitBytes, fileName: "prussia_zip_split.v3" });
    expect(snapSplit.source.format).toBe("zip_text_split");
    expect(snapSplit.countries[2].tag).toBe("FRA");
  });

  it("reports BINARY_UNSUPPORTED with version for unsupported binary saves and supports Phase 2 WASM plugins", async () => {
    const fakeMeta = buildSyntheticBinaryMeta("1.18.0");
    const fakeZip = zipSync({ meta: fakeMeta, gamestate: fakeMeta });
    const binBytes = concatBytes(makeSavHeader("01", "05", 0), fakeZip);

    await expect(
      parseSaveBytes({ bytes: binBytes, fileName: "future_118_binary.v3" }),
    ).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof SaveParseError &&
        err.code === "BINARY_UNSUPPORTED" &&
        err.gameVersion === "1.18.0"
      );
    });

    // Verify Phase 2 WASM decoder plugin hook intercepts the 1.18.0 binary save cleanly
    registerBinaryDecoderPlugin({
      name: "mock-wasm-118",
      supportsVersion: (ver) => ver === "1.18.0",
      async decode({ fileName }) {
        const snap = await parseSaveBytes({
          bytes: strToU8(SAMPLE_TEXT_GAMESTATE),
          fileName,
        });
        snap.report.parserMode = "wasm-plugin";
        snap.source.gameVersion = "1.18.0";
        return snap;
      },
    });
    const decoded = await parseSaveBytes({ bytes: binBytes, fileName: "future_118_binary.v3" });
    expect(decoded.report.parserMode).toBe("wasm-plugin");
    expect(decoded.source.gameVersion).toBe("1.18.0");
  });

  it("audits unknown Mod entities leniently and supports multi-country switching in save-store", async () => {
    const snap = await parseSaveBytes({
      bytes: strToU8(SAMPLE_TEXT_GAMESTATE),
      fileName: "modded_vc.v3",
    });

    const unknown = auditSnapshotUnknownEntities(snap, {
      buildings: new Set(["building_steel_mills", "building_coal_mine"]),
      productionMethods: new Set(["pm_bessemer_process", "pm_rail_transport", "pm_atmospheric_engine_pump"]),
      companies: new Set(["company_krupp"]),
      technologies: new Set(["bessemer_process", "corporate_charters", "stock_exchange"]),
      laws: new Set(["law_laissez_faire", "law_monarchy", "law_interventionism"]),
      regions: new Set(["STATE_BRANDENBURG", "STATE_SILESIA", "STATE_TOGO", "STATE_ILE_DE_FRANCE"]),
      goods: new Set(["steel", "coal"]),
    });

    expect(unknown.buildings).toEqual(["building_vc_custom_arsenal"]);
    expect(unknown.productionMethods).toEqual(["pm_vc_custom"]);
    expect(unknown.companies).toEqual(["company_vc_kaiser_yard"]);
    expect(unknown.technologies).toEqual(["unknown_mod_tech"]);
    expect(unknown.laws).toEqual(["law_vc_custom_charter"]);
    expect(unknown.goods).toEqual(["mod_rare_earth"]);

    // Verify vanilla monuments & company HQs are separated from unknown Mod buildings
    const withMonument = {
      ...snap,
      buildings: {
        ...snap.buildings,
        901: { id: 901, key: "building_big_ben", stateId: 10, levels: 1, productionMethods: [] },
        902: { id: 902, key: "building_company_dmc", stateId: 10, levels: 1, productionMethods: [] },
      },
    };
    const auditedMon = auditSnapshotUnknownEntities(withMonument, {
      buildings: new Set(["building_steel_mills", "building_coal_mine"]),
    });
    expect(auditedMon.buildings).toEqual(["building_vc_custom_arsenal"]);
    expect(auditedMon.nonProductiveBuildings).toEqual(["building_big_ben", "building_company_dmc"]);

    await setActiveSaveSnapshot(snap);
    expect(getSaveAdvisorSnapshot().selectedCountryId).toBe(1);
    selectActiveSaveCountry(2);
    expect(getSaveAdvisorSnapshot().selectedCountryId).toBe(2);
    await clearActiveSaveSnapshot();
    expect(getSaveAdvisorSnapshot().snapshot).toBeNull();
  });

  it("adapts SaveSnapshot cleanly to Company Solver, Industry Planner, Incorporation, and State Statistics", async () => {
    const snap = await parseSaveBytes({
      bytes: strToU8(SAMPLE_TEXT_GAMESTATE),
      fileName: "adapters_test.v3",
    });

    const countryByTag = new Map<string, CountryRecord>([
      ["PRU", { tag: "PRU", id: "country:PRU" } as CountryRecord],
      ["FRA", { tag: "FRA", id: "country:FRA" } as CountryRecord],
    ]);
    const stateByKey = new Map<string, StateRegionRecord>([
      ["STATE_BRANDENBURG", { key: "STATE_BRANDENBURG" } as StateRegionRecord],
      ["STATE_SILESIA", { key: "STATE_SILESIA" } as StateRegionRecord],
      ["STATE_TOGO", { key: "STATE_TOGO" } as StateRegionRecord],
      ["STATE_ILE_DE_FRANCE", { key: "STATE_ILE_DE_FRANCE" } as StateRegionRecord],
    ]);
    const companyByKey = new Map<string, CompanyRecord>([
      ["company_krupp", { key: "company_krupp" } as CompanyRecord],
    ]);
    const techByKey = new Map<string, TechnologyRecord>([
      [
        "corporate_charters",
        {
          key: "corporate_charters",
          era: "era_2",
          modifiers: [{ key: "country_max_companies_add", value: 1 }],
        } as TechnologyRecord,
      ],
      [
        "bessemer_process",
        {
          key: "bessemer_process",
          era: "era_3",
        } as TechnologyRecord,
      ],
    ]);
    const lawByKey = new Map<string, LawRecord>([
      [
        "law_laissez_faire",
        {
          id: "law:law_laissez_faire",
          key: "law_laissez_faire",
          group_key: "lawgroup_economic_system",
          modifiers: [{ key: "country_max_companies_add", value: 1 }],
        } as LawRecord,
      ],
    ]);
    const buildingByKey = new Map<string, BuildingRecord>([
      [
        "building_steel_mills",
        {
          key: "building_steel_mills",
          production_method_group_keys: ["pmg_steel", "pmg_transport"],
        } as BuildingRecord,
      ],
      [
        "building_coal_mine",
        {
          key: "building_coal_mine",
          production_method_group_keys: ["pmg_coal"],
        } as BuildingRecord,
      ],
    ]);
    const pmGroupByKey = new Map<string, ProductionMethodGroupRecord>([
      ["pmg_steel", { key: "pmg_steel", production_method_keys: ["pm_bessemer_process"] }],
      ["pmg_transport", { key: "pmg_transport", production_method_keys: ["pm_rail_transport"] }],
      ["pmg_coal", { key: "pmg_coal", production_method_keys: ["pm_atmospheric_engine_pump"] }],
    ]);
    const pmByKey = new Map<string, ProductionMethodRecord>([
      ["pm_bessemer_process", { key: "pm_bessemer_process" }],
      ["pm_rail_transport", { key: "pm_rail_transport" }],
      ["pm_atmospheric_engine_pump", { key: "pm_atmospheric_engine_pump" }],
    ]);
    const goodByKey = new Map<string, GoodRecord>([
      ["steel", { key: "steel", cost: 50 }],
      ["coal", { key: "coal", cost: 30 }],
    ]);

    // 1. Company Solver adapter
    const solver = buildSaveCompanySolverPreset(snap, 1, {
      countryByTag,
      stateByKey,
      companyByKey,
      techByKey,
      lawByKey,
    });
    expect(solver).not.toBeNull();
    expect(solver!.matchedCountryTag).toBe("PRU");
    expect(solver!.incorporatedStateRegionKeys).toEqual(["STATE_BRANDENBURG", "STATE_SILESIA"]);
    expect(solver!.knownExistingCompanyKeys).toEqual(["company_krupp"]);
    expect(solver!.unknownExistingCompanyKeys).toEqual(["company_vc_kaiser_yard"]);
    // 1 base + 1 corporate_charters + 1 laissez_faire = 3 slots; 2 existing companies -> 1 free
    expect(solver!.estimatedTotalSlots).toBe(3);
    expect(solver!.usedSlots).toBe(2);
    expect(solver!.availableSlots).toBe(1);

    // 2. Industry Planner adapter (all owned states vs single state)
    const plannerAll = buildSaveIndustryPlannerPreset(snap, 1, {
      countryByTag,
      stateByKey,
      buildingByKey,
      pmGroupByKey,
      pmByKey,
      goodByKey,
      companyByKey,
      techByKey,
    });
    expect(plannerAll).not.toBeNull();
    expect(plannerAll!.entries).toHaveLength(2); // steel 12 + coal 8 (zero-level skipped, vc_arsenal excluded)
    expect(plannerAll!.excludedBuildings.map((e) => e.buildingKey)).toEqual(["building_vc_custom_arsenal"]);
    expect(plannerAll!.inactiveBuildingCount).toBe(1);
    expect(plannerAll!.techEraPreset).toBe("3");
    expect(plannerAll!.hasLiveMarketPrices).toBe(true);
    expect(plannerAll!.priceOffsets).toEqual({ steel: 20, coal: -20 });
    expect(plannerAll!.companyThroughputConfigs.map((c) => c.companyKey)).toEqual(["company_krupp"]);
    expect(plannerAll!.companyProsperityKeys).toEqual(["company_krupp"]);

    const plannerSilesia = buildSaveIndustryPlannerPreset(
      snap,
      1,
      {
        countryByTag,
        stateByKey,
        buildingByKey,
        pmGroupByKey,
        pmByKey,
        goodByKey,
        companyByKey,
        techByKey,
      },
      { targetStateId: 11 },
    );
    expect(plannerSilesia!.selectedStateKeys).toEqual(["STATE_SILESIA"]);
    expect(plannerSilesia!.entries).toHaveLength(2);
    expect(plannerSilesia!.excludedBuildings).toHaveLength(0);

    // Regression: stale targetStateId from a previous country falls back safely to "all" instead of 0 entries
    const plannerStaleState = buildSaveIndustryPlannerPreset(
      snap,
      2,
      {
        countryByTag,
        stateByKey,
        buildingByKey,
        pmGroupByKey,
        pmByKey,
        goodByKey,
        companyByKey,
        techByKey,
      },
      { targetStateId: 11 }, // state 11 belongs to PRU (id=1), not FRA (id=2)
    );
    expect(plannerStaleState!.targetStateId).toBe("all");
    expect(plannerStaleState!.selectedStateKeys).toEqual(["STATE_ILE_DE_FRANCE"]);
    expect(plannerStaleState!.entries).toHaveLength(1);

    // 5. Tech Simulator adapter
    const techSim = buildSaveTechSimulatorPreset(snap, 1, { countryByTag, techByKey });
    expect(techSim!.matchedCountryTag).toBe("PRU");
    expect(techSim!.unlockedTechKeys).toEqual(["bessemer_process", "corporate_charters"]);
    expect(techSim!.unknownTechKeys).toEqual(["stock_exchange", "unknown_mod_tech"]);

    // 6. Multi-save history slots (max 3) & cross-year timeline comparison
    const laterSnap = await parseSaveBytes({
      bytes: strToU8(SAMPLE_TEXT_GAMESTATE.replace("1878.6.14", "1892.1.1").replace("levels=12", "levels=22")),
      fileName: "prussia_1892.v3",
    });
    await setActiveSaveSnapshot(snap);
    await setActiveSaveSnapshot(laterSnap);
    expect(getSaveAdvisorSnapshot().history).toHaveLength(2);
    expect(getSaveAdvisorSnapshot().history[0].fileName).toBe("prussia_1892.v3");
    const loadedEarlier = await loadSaveHistorySnapshot(snap.id);
    expect(loadedEarlier?.date).toBe("1878.06.14");
    const diff = compareSaveSnapshots(laterSnap, loadedEarlier!, 1);
    expect(diff).not.toBeNull();
    expect(diff!.fromDate).toBe("1878.06.14");
    expect(diff!.toDate).toBe("1892.01.01");
    expect(diff!.buildingLevelDelta).toBe(10);
    await switchActiveSaveFromHistory(snap.id);
    expect(getSaveAdvisorSnapshot().snapshot?.id).toBe(snap.id);
    await removeSaveFromHistory(laterSnap.id);
    expect(getSaveAdvisorSnapshot().history).toHaveLength(1);

    // Regression: switching back to an earlier save where prevTag exists with 0 owned states falls back to defaultCountryId
    const earlyNoGerSnap = await parseSaveBytes({
      bytes: strToU8(`meta_data={ version="1.15.3" game_date=1836.1.1 name="Great Britain" }\ncountry_manager={ database={ 1={ definition=GBR states={ 10 } } 2={ definition=GER } } }\nstates={ database={ 10={ region=STATE_HOME_COUNTIES country=1 incorporation=1 } } }\n`),
      fileName: "gbr_1836.v3",
    });
    const lateWithGerSnap = await parseSaveBytes({
      bytes: strToU8(`meta_data={ version="1.15.3" game_date=1936.1.1 name="Germany" }\ncountry_manager={ database={ 1={ definition=GBR states={ 10 } } 2={ definition=GER states={ 11 } } } }\nstates={ database={ 10={ region=STATE_HOME_COUNTIES country=1 incorporation=1 } 11={ region=STATE_BRANDENBURG country=2 incorporation=1 } } }\n`),
      fileName: "ger_1936.v3",
    });
    await setActiveSaveSnapshot(earlyNoGerSnap);
    await setActiveSaveSnapshot(lateWithGerSnap, 2);
    expect(getSaveAdvisorSnapshot().selectedCountryId).toBe(2);
    await switchActiveSaveFromHistory(earlyNoGerSnap.id);
    expect(getSaveAdvisorSnapshot().snapshot?.id).toBe(earlyNoGerSnap.id);
    expect(getSaveAdvisorSnapshot().selectedCountryId).toBe(earlyNoGerSnap.defaultCountryId);
    expect(earlyNoGerSnap.countries[getSaveAdvisorSnapshot().selectedCountryId!]?.tag).toBe("GBR");
    await removeSaveFromHistory(lateWithGerSnap.id);
    await removeSaveFromHistory(earlyNoGerSnap.id);

    // Regression: non-ASCII unquoted tokens decode safely as UTF-8
    const nonAsciiSnap = await parseSaveBytes({
      bytes: strToU8(`meta_data={ version="1.15.3" game_date=1850.1.1 name=Württemberg }\ncountry_manager={ database={ 1={ definition=WUR states={ 1 } } } }\nstates={ database={ 1={ region=STATE_WURTTEMBERG country=1 incorporation=1 } } }\n`),
      fileName: "wur_utf8.v3",
    });
    expect(nonAsciiSnap.source.countryName).toBe("Württemberg");

    // Regression: global drag-and-drop file queueing & consumption
    const mockFile = new File(["meta_data={}"], "dropped.v3");
    queueSaveFileForImport(mockFile);
    expect(getSaveAdvisorSnapshot().dialogOpen).toBe(true);
    expect(consumePendingSaveFile()?.name).toBe("dropped.v3");
    expect(consumePendingSaveFile()).toBeNull();

    // 3. Incorporation adapter
    const inc = buildSaveIncorporationPreset(snap, 1, { countryByTag, stateByKey });
    expect(inc!.matchedCountryTag).toBe("PRU");
    expect(inc!.incorporatedStateKeys).toEqual(["STATE_BRANDENBURG", "STATE_SILESIA"]);
    expect(inc!.unincorporatedStateKeys).toEqual(["STATE_TOGO"]);

    // 4. State Statistics adapter
    const stats = buildSaveStateStatisticsPreset(snap, 1, {
      countryByTag,
      landStateKeySet: new Set(stateByKey.keys()),
    });
    expect(stats!.matchedCountryTag).toBe("PRU");
    expect(stats!.selectedStateKeys).toEqual(["STATE_BRANDENBURG", "STATE_SILESIA", "STATE_TOGO"]);

    // Switch observed country to AI nation (FRA = id 2)
    const statsFra = buildSaveStateStatisticsPreset(snap, 2, {
      countryByTag,
      landStateKeySet: new Set(stateByKey.keys()),
    });
    expect(statsFra!.matchedCountryTag).toBe("FRA");
    expect(statsFra!.selectedStateKeys).toEqual(["STATE_ILE_DE_FRANCE"]);
  });

  it("parses real local 1.15.3 binary saves (SAV0105 manual & SAV0103 autosave) when present on disk", async () => {
    const saveDir = path.join(os.homedir(), "Documents", "Paradox Interactive", "Victoria 3", "save games");
    const manualPath = path.join(saveDir, "大不列颠_1836_01_01·test.v3");
    const autoPath = path.join(saveDir, "autosave.v3");

    if (fs.existsSync(manualPath)) {
      const snap = await parseSaveBytes({
        bytes: new Uint8Array(fs.readFileSync(manualPath)),
        fileName: "大不列颠_1836_01_01·test.v3",
      });
      expect(snap.report.parserMode).toBe("binary-115");
      expect(snap.source.gameVersion).toBe("1.15.3");
      expect(snap.date).toBe("1836.01.01");
      expect(Object.keys(snap.countries).length).toBeGreaterThan(500);
      expect(Object.keys(snap.states).length).toBeGreaterThan(1000);
      expect(snap.defaultCountryId).not.toBeNull();
    }

    if (fs.existsSync(autoPath)) {
      const hdr = probeSaveHeader(new Uint8Array(fs.readFileSync(autoPath).subarray(0, 64)));
      expect(hdr.format).toBe("zip_binary_split");
      const snap = await parseSaveBytes({
        bytes: new Uint8Array(fs.readFileSync(autoPath)),
        fileName: "autosave.v3",
      });
      expect(snap.report.parserMode).toBe("binary-115");
      expect(snap.source.gameVersion).toBe("1.15.3");
      expect(Object.keys(snap.countries).length).toBeGreaterThan(50);
    }
  });
});
