import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = process.cwd();
const siteDir = path.join(root, "site", "tr-rr-compat");
const summaryPath = process.env.TR_RR_SUMMARY_PATH || "output/tr-rr-compat/build_summary.json";

function readGlobal(filePath, globalName) {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(filePath, "utf8"), ctx, { filename: filePath });
  return ctx.window[globalName];
}

const buildSummary = JSON.parse(fs.readFileSync(summaryPath, "utf8"));
const siteIndex = readGlobal(path.join(siteDir, "data-index.js"), "VIC3_DATA_INDEX");
const siteManifest = readGlobal(path.join(siteDir, "site-manifest.js"), "VICDATA_SITE_MANIFEST");
const regionsChunk = readGlobal(path.join(siteDir, "data-regions.js"), "VIC3_DATA_CHUNK");
const buildingsChunk = readGlobal(path.join(siteDir, "data-buildings.js"), "VIC3_DATA_CHUNK");
const mapData = readGlobal(path.join(siteDir, "map-data.js"), "VIC3_MAP_DATA");

const stateRegions = regionsChunk.stateRegions || [];
assert.equal(stateRegions.length, 782, "Expected 782 state regions");
assert.equal(siteManifest.id, "tr-rr-compat");
assert.equal(siteManifest.slug, "tr-rr-compat");
assert.equal(siteManifest.home?.mode, "resources");
assert.equal(siteManifest.extraResources.length, 7);

// 1. 核对 7 种资源覆盖州数与总等级与 build_summary.json 逐一精确相等
const totals = {};
const stateCounts = {};
let hydroCount = 0;
let renewableModCount = 0;
const renewableTraitsSeen = new Set();

for (const region of stateRegions) {
  for (const item of region.capped_resources || []) {
    totals[item.key] = (totals[item.key] || 0) + (item.amount || 0);
    stateCounts[item.key] = (stateCounts[item.key] || 0) + 1;
  }
  for (const item of region.discoverable_resources || []) {
    const amt = (item.discovered_amount || 0) + (item.undiscovered_amount || 0);
    totals[item.key] = (totals[item.key] || 0) + amt;
    stateCounts[item.key] = (stateCounts[item.key] || 0) + 1;
  }
  for (const trait of region.traits || []) {
    if (trait.key === "state_trait_hydroelectric_water_deposits") hydroCount += 1;
    if ((trait.modifiers || []).some((m) => m.key === "building_renewable_energy_power_plant_throughput_add")) {
      renewableModCount += 1;
      renewableTraitsSeen.add(trait.key);
    }
  }
}

for (const [bKey, meta] of Object.entries(buildSummary.minerals_summary)) {
  assert.equal(totals[bKey], meta.total_levels, `${bKey} total_levels mismatch`);
  assert.equal(stateCounts[bKey], meta.state_count, `${bKey} state_count mismatch`);
}

assert.equal(totals.building_water_plant, buildSummary.freshwater_summary.total_levels, "water plant total mismatch");
assert.equal(stateCounts.building_water_plant, buildSummary.freshwater_summary.state_count, "water plant state count mismatch");
assert.equal(hydroCount, buildSummary.freshwater_summary.hydroelectric_states.length, "hydroelectric states count mismatch");
const allStateTraitKeys = new Set(stateRegions.flatMap((r) => (r.traits || []).map((t) => t.key)));
const expectedOnMapRenewableTraits = (buildSummary.renewable_traits_fixed || []).filter((k) => allStateTraitKeys.has(k));
assert.equal(renewableTraitsSeen.size, expectedOnMapRenewableTraits.length, "every renewable trait present on states must be patched");

// 铜矿历史保底 5 州（且保留真实资源原有总量 + 保底增量）
for (const [stKey, floorAmt] of Object.entries(buildSummary.copper_history_floor_patches)) {
  const sr = stateRegions.find((r) => r.key === stKey);
  assert(sr, `Missing copper floor state ${stKey}`);
  const copper = (sr.discoverable_resources || []).find((r) => r.key === "building_copper_mine");
  assert(copper && (copper.discovered_amount || 0) + (copper.undiscovered_amount || 0) >= floorAmt, `Copper floor missing in ${stKey}`);
}

// 2. 建筑定义与图标资产存在性校验
const buildingKeys = new Set((buildingsChunk.buildings || []).map((b) => b.key));
for (const res of siteManifest.extraResources) {
  assert(buildingKeys.has(res.key), `Missing building definition for ${res.key}`);
  assert(fs.existsSync(path.join(siteDir, "assets", "buildings", res.icon)), `Missing building icon ${res.icon}`);
}
for (const region of stateRegions) {
  for (const trait of region.traits || []) {
    const icon = path.basename(trait.icon).replace(/\.dds$/i, ".png");
    assert(fs.existsSync(path.join(siteDir, "assets", "state-traits", icon)), `Missing state trait icon ${icon}`);
  }
}

// 3. 地图像素校验
assert.equal(mapData.width, 8192);
assert.equal(mapData.height, 3616);
assert.equal(new Set(mapData.stateKeys.slice(1)).size, 782);

// 4. 语言包 SHA-256 指纹与新增键校验
for (const locale of siteIndex.locales.supported) {
  for (const board of Object.values(siteIndex.locales.chunks[locale])) {
    for (const file of board.files) {
      const fp = path.join(siteDir, file.path);
      const actualSha = createHash("sha256").update(fs.readFileSync(fp, "utf8")).digest("hex");
      assert.equal(actualSha, file.sha256, `SHA mismatch for ${file.path}`);
    }
  }
}

const zhLoc = readGlobal(path.join(siteDir, "locale-regions.zh-Hans.js"), "VIC3_LOCALE_CHUNKS")["zh-Hans:region:locale-regions"].messages;
const enLoc = readGlobal(path.join(siteDir, "locale-regions.en.js"), "VIC3_LOCALE_CHUNKS")["en:region:locale-regions"].messages;
assert.equal(zhLoc["state_trait:state_trait_hydroelectric_water_deposits.name"], "水力发电潜力");
assert.equal(enLoc["state_trait:state_trait_hydroelectric_water_deposits.name"], "Hydroelectric Potential");
assert.equal(zhLoc["state_trait:state_trait_sahara_desert:building_renewable_energy_power_plant_throughput_add.name"], "可再生能源发电厂吞吐量");
assert.equal(enLoc["state_trait:state_trait_sahara_desert:building_renewable_energy_power_plant_throughput_add.name"], "Renewable Energy Power Plants Throughput");

// 5. 复合下载包存在性检查
for (const zipName of ["tr-rr-compat-bundle-zh.zip", "tr-rr-compat-bundle-en.zip"]) {
  const zp = path.join(siteDir, "downloads", zipName);
  assert(fs.existsSync(zp) && fs.statSync(zp).size > 100 * 1024 * 1024, `Invalid or missing composite bundle ${zipName}`);
}

console.log(JSON.stringify({
  tr_rr_compat: "ok",
  states: stateRegions.length,
  hydro_states: hydroCount,
  renewable_traits_patched: renewableTraitsSeen.size,
  renewable_trait_instances: renewableModCount,
  totals: {
    bauxite: totals.building_bauxite_mine,
    uranium: totals.building_uranium_mine,
    rare_earths: totals.building_rare_earths_mine,
    natural_gas: totals.building_natural_gas_rig,
    commonores: totals.building_commonores_mine,
    advancedores: totals.building_advancedores_mine,
    water_plant: totals.building_water_plant,
  },
}, null, 2));
