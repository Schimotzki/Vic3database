import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { readChunkedSiteData, readSiteDataIndex } from "./site_data_reader.mjs";

const root = process.cwd();
const data = readChunkedSiteData(root, "site/versions/1.15.0");
const index = readSiteDataIndex("site/versions/1.15.0/data-index.js");
assert.equal(index.meta.victoria3_version, "1.15.0");
for (const [key, count] of Object.entries({ countries: 735, cultures: 322, stateRegions: 782, companies: 231, laws: 148, technologies: 179, achievements: 152, buildings: 103, productionMethods: 450, goods: 54, prestigeGoods: 76, journalEntries: 447, contentEvents: 2372, decisions: 61 })) {
  assert.equal(data[key].length, count, key);
  assert.equal(new Set(data[key].map((row) => row.key || row.tag || row.id)).size, count, `${key} duplicate IDs`);
}
const methods = new Map(data.productionMethods.map((row) => [row.key, row]));
const methodGroups = new Map(data.productionMethodGroups.map((row) => [row.key, row]));
for (const building of data.buildings) {
  assert(building.board_group?.key, `missing category: ${building.key}`);
  for (const ref of building.production_method_groups || []) assert(methodGroups.has(ref.key || ref), `unknown production group: ${building.key}`);
}
for (const group of methodGroups.values()) {
  for (const ref of group.production_methods || []) assert(methods.has(ref.key || ref), `unknown production method: ${group.key}`);
}
assert.equal(data.buildings.find((row) => row.key === "building_cossack_host").board_group.key, "agriculture");
assert(data.goods.some((row) => row.key === "copper"));
assert(data.buildings.some((row) => row.key === "building_copper_mine"));
const journal = data.journalEntries.find((row) => row.id === "je_abolish_monarchy");
assert.equal(journal.outcomes.length, 2);
assert(journal.outcomes[0].trigger_raw && journal.outcomes[0].effect_raw.includes("1848.2"));
const tsar = data.journalEntries.find((row) => row.id === "je_tsarpoints_master");
assert.equal(tsar.locales.zhHans.name, "皇帝与专制君主");
assert.equal(tsar.locales.en.name, "Emperor and Autocrat");
const achievements = JSON.parse(fs.readFileSync("database/vic3_1.15.0/achievements.json", "utf8").replace(/^\uFEFF/, ""));
assert(achievements.find((row) => row.key === "achievement_micromanager").details.some((detail) => detail.key === "achievement_micromanager_1_tt"));
const protectionFile = "output/rebuild-1.15.0/protected-before.json";
let protectedFiles = 0;
if (fs.existsSync(protectionFile)) {
  const previous = JSON.parse(fs.readFileSync(protectionFile, "utf8"));
  const actual = {};
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile()) actual[file] = crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
    }
  }
  for (const dir of ["site/vc", "Victorian Century Database"]) walk(dir);
  assert.deepEqual(actual, previous, "VC or historical version files changed");
  protectedFiles = Object.keys(actual).length;
}
const result = { vanilla_115_upgrade: "ok", protectedFiles, journalOutcomes: data.journalEntries.filter((row) => row.outcomes?.length).length };
fs.mkdirSync("output/rebuild-1.15.0", { recursive: true });
fs.writeFileSync("output/rebuild-1.15.0/upgrade-check.json", JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
