import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createHash } from "node:crypto";

const root = process.cwd();
const database = path.join(root, "database/real_resources_1.15.3");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const index = readJson(path.join(database, "index.json"));
const source = index.source_paths.mod_data;
const rows = readJson(path.join(database, "state_regions.json"));
const readGlobal = (file, key) => {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(file, "utf8"), context);
  return context.window[key];
};

// Independently read the released state definitions, including repeated resource blocks.
function parse(text) {
  const tokens = text.match(/#[^\r\n]*|"(?:\\.|[^"\\])*"|[{}=]|[^\s{}=#]+/g).filter((token) => !token.startsWith("#"));
  let position = 0;
  function block() {
    const result = [];
    while (position < tokens.length) {
      const key = tokens[position++];
      if (key === "}") return result;
      if (tokens[position] === "=") {
        position++;
        const value = tokens[position++];
        result.push([key.replaceAll('"', ""), value === "{" ? block() : value.replaceAll('"', "")]);
      } else result.push(["", key.replaceAll('"', "")]);
    }
    return result;
  }
  return block();
}
const values = (node, key) => node.filter(([k]) => k === key).map(([, value]) => value);
const one = (node, key) => values(node, key)[0];
const itemKeys = (node) => (node || []).map(([, value]) => value).sort();
const sort = (items) => items.sort((a, b) => a.key.localeCompare(b.key));
const defined = new Map();
for (const file of fs.readdirSync(path.join(source, "map_data/state_regions"))) {
  if (!file.endsWith(".txt")) continue;
  for (const [key, node] of parse(fs.readFileSync(path.join(source, "map_data/state_regions", file), "utf8"))) {
    if (key.startsWith("STATE_")) { assert(!defined.has(key), `duplicate source ${key}`); defined.set(key, node); }
  }
}
assert.equal(rows.length, 782);
assert.equal(defined.size, rows.length);
const provinces = new Set();
const totals = {};
for (const row of rows) {
  const node = defined.get(row.key);
  assert(node, `unexpected state ${row.key}`);
  assert.equal(row.arable_land || 0, Number(one(node, "arable_land") || 0), row.key);
  assert.equal(row.subsistence_building, one(node, "subsistence_building") || "", row.key);
  assert.deepEqual(row.arable_resources.map((x) => x.key).sort(), itemKeys(one(node, "arable_resources")), row.key);
  assert.deepEqual(row.traits.map((x) => x.key).sort(), itemKeys(one(node, "traits")), row.key);
  assert.deepEqual(row.province_colors.map((x) => x.toUpperCase()).sort(), itemKeys(one(node, "provinces")).map((x) => x.toUpperCase()).sort(), row.key);
  assert.deepEqual(sort(row.capped_resources.map(({ key, amount }) => ({ key, amount }))), sort((one(node, "capped_resources") || []).map(([key, amount]) => ({ key, amount: Number(amount) }))), row.key);
  assert.deepEqual(sort(row.discoverable_resources.map(({ key, discovered_amount, undiscovered_amount }) => ({ key, discovered: discovered_amount || 0, undiscovered: undiscovered_amount || 0 }))), sort(values(node, "resource").map((n) => ({ key: one(n, "type"), discovered: Number(one(n, "discovered_amount") || 0), undiscovered: Number(one(n, "undiscovered_amount") || 0) }))), row.key);
  for (const color of row.province_colors) { assert(!provinces.has(color), `overlapping province ${color}`); provinces.add(color); }
  for (const owner of row.starting_province_owners) for (const color of owner.province_colors) assert(row.province_colors.includes(color), `owner outside state ${row.key}`);
  for (const item of row.capped_resources) totals[item.key] = (totals[item.key] || 0) + (item.amount || 0);
  for (const item of row.discoverable_resources) totals[item.key] = (totals[item.key] || 0) + (item.discovered_amount || 0) + (item.undiscovered_amount || 0);
}
assert.equal(totals.building_copper_mine, 8767);
assert.equal(rows.reduce((sum, row) => sum + (row.arable_land || 0), 0), 150864);
for (const site of ["site/explorable-real-world-resources"]) {
  const siteIndex = readGlobal(path.join(site, "data-index.js"), "VIC3_DATA_INDEX");
  const config = readGlobal(path.join(site, "victorian-century-config.js"), "VICTORIAN_CENTURY_SITE_CONFIG");
  const regions = readGlobal(path.join(site, "data-regions.js"), "VIC3_DATA_CHUNK").stateRegions;
  const search = readGlobal(path.join(site, "search-index.js"), "VIC3_SEARCH_INDEX");
  const map = readGlobal(path.join(site, "map-data.js"), "VIC3_MAP_DATA");
  assert.equal(config.resourcesOnly, true);
  assert.equal(siteIndex.meta.victoria3_version, "1.15.3");
  assert.match(siteIndex.meta.mod_path, /[\\/]3459869359$/, "ERWR data must come from the Explorable Real-World Resources workshop item");
  assert(!siteIndex.chunks.content && !siteIndex.chunks.event);
  assert(search.entries.every((entry) => ["region", "strategicRegion", "geographicRegion"].includes(entry.kind)));
  const searchKinds = search.entries.reduce((counts, entry) => ({ ...counts, [entry.kind]: (counts[entry.kind] || 0) + 1 }), {});
  assert.deepEqual(searchKinds, { region: 782, strategicRegion: 142, geographicRegion: 162 }, "ERWR search index holds only region entries");
  assert.equal(map.width, 8192); assert.equal(map.height, 3616);
  assert.equal(new Set(map.stateKeys.slice(1)).size, 782);
  assert.deepEqual([...map.stateKeys.slice(1)].sort(), rows.map((row) => row.key).sort());
  for (const key of ["runs", "ownerRuns", "terrainRuns"]) {
    let pixels = 0;
    for (let i = 1; i < map[key].length; i += 2) pixels += map[key][i];
    assert.equal(pixels, map.width * map.height, key);
  }
  const mappedStates = new Set();
  for (let i = 0; i < map.runs.length; i += 2) if (map.runs[i]) mappedStates.add(map.stateKeys[map.runs[i]]);
  assert.equal(mappedStates.size, 782, "all states have map pixels");
  for (const region of regions) for (const trait of region.traits) {
    const icon = path.basename(trait.icon).replace(/\.dds$/i, ".png");
    assert(fs.existsSync(path.join(site, "assets/state-traits", icon)), icon);
  }
  for (const locale of siteIndex.locales.supported) for (const board of Object.values(siteIndex.locales.chunks[locale])) for (const file of board.files) {
    assert.equal(createHash("sha256").update(fs.readFileSync(path.join(site, file.path), "utf8")).digest("hex"), file.sha256, file.path);
  }
}
console.log(JSON.stringify({ real_resources: "ok", states: rows.length, traits: new Set(rows.flatMap((row) => row.traits.map((trait) => trait.key))).size, arable_land: 150864, resource_totals: totals }, null, 2));
