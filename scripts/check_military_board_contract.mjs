import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = process.cwd();
const versionDir = path.join(root, "site", "versions", "1.15.3");

function readGlobal(file, name) {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(file, "utf8"), sandbox, { filename: file });
  return sandbox.window[name];
}

const dataIndex = readGlobal(path.join(versionDir, "data-index.js"), "VIC3_DATA_INDEX");
const militaryChunk = readGlobal(path.join(versionDir, "data-military.js"), "VIC3_DATA_CHUNK");
const searchIndex = readGlobal(path.join(versionDir, "search-index.js"), "VIC3_SEARCH_INDEX");

const zhChunk = readGlobal(path.join(versionDir, "locale-military.zh-Hans.js"), "VIC3_LOCALE_CHUNKS")["zh-Hans:military:locale-military"];
const enChunk = readGlobal(path.join(versionDir, "locale-military.en.js"), "VIC3_LOCALE_CHUNKS")["en:military:locale-military"];

assert.equal(militaryChunk.combatUnitGroups.length, 4, "expected 4 combatUnitGroups");
assert.equal(militaryChunk.combatUnitTypes.length, 19, "expected 19 combatUnitTypes");
assert.equal(militaryChunk.mobilizationOptionGroups.length, 6, "expected 6 mobilizationOptionGroups");
assert.equal(militaryChunk.mobilizationOptions.length, 18, "expected 18 mobilizationOptions");
assert.equal(militaryChunk.shipGroups.length, 4, "expected 4 shipGroups");
assert.equal(militaryChunk.shipModificationSlots.length, 7, "expected 7 shipModificationSlots");
assert.equal(militaryChunk.shipModifications.length, 271, "expected 271 shipModifications");
assert.equal(militaryChunk.shipTypes.length, 22, "expected 22 shipTypes");

const utilityMods = militaryChunk.shipModifications.filter((m) => m.is_utility);
assert.equal(utilityMods.length, 11, "expected 11 utility ship modifications");

const dreadnought = militaryChunk.shipTypes.find((s) => s.key === "ship_type_dreadnought");
assert.ok(dreadnought, "ship_type_dreadnought must exist");
const speedMod = dreadnought.modifiers.find((m) => m.key === "ship_movement_speed_add");
const critMod = dreadnought.modifiers.find((m) => m.key === "ship_critical_hit_chance_add");
assert.equal(speedMod?.is_percent, false, "ship_movement_speed_add must not be percent");
assert.equal(critMod?.is_percent, true, "ship_critical_hit_chance_add must be percent");
assert.ok(Number.isInteger(dreadnought.utility_slot_count) && dreadnought.utility_slot_count === 2, "dreadnought should expose utility_slot_count === 2");

const searchlights = utilityMods.find((m) => m.key === "utility_mod_searchlights");
const penaltyMod = searchlights?.modifiers?.find((m) => m.key === "ship_battle_condition_accuracy_penalty_mult");
assert.equal(penaltyMod?.color, "bad", "ship_battle_condition_accuracy_penalty_mult color must be bad so -50% renders green");

for (const unit of militaryChunk.combatUnitTypes) {
  assert.ok((unit.combat_unit_images || []).length >= 1, `combat unit missing combat_unit_images: ${unit.key}`);
  for (const imgItem of unit.combat_unit_images || []) {
    assert.ok(imgItem.site_path && fs.existsSync(path.join(root, "site", imgItem.site_path)), `missing unit variant icon: ${imgItem.site_path}`);
  }
}

assert.equal(dataIndex.locales.chunks["zh-Hans"].military.missing, 0, "zh-Hans military locale must have 0 missing strings");
assert.equal(dataIndex.locales.chunks.en.military.missing, 0, "en military locale must have 0 missing strings");
assert.ok(zhChunk?.messages && Object.values(zhChunk.messages).every((v) => String(v || "").length > 0), "all zh-Hans military messages must be non-empty");
assert.ok(enChunk?.messages && Object.values(enChunk.messages).every((v) => String(v || "").length > 0), "all en military messages must be non-empty");

for (const [kind, expectedCount] of [["combatUnit", 19], ["mobilizationOption", 18], ["shipType", 22], ["shipModification", 11]]) {
  const actual = searchIndex.entries.filter((e) => e.kind === kind).length;
  assert.equal(actual, expectedCount, `search-index ${kind} count mismatch: ${actual} !== ${expectedCount}`);
}

for (const ship of militaryChunk.shipTypes) {
  if (ship.icon?.site_path) {
    assert.ok(fs.existsSync(path.join(root, "site", ship.icon.site_path)), `missing ship icon: ${ship.icon.site_path}`);
  }
}
for (const mod of militaryChunk.shipModifications) {
  if (mod.icon?.site_path) {
    assert.ok(fs.existsSync(path.join(root, "site", mod.icon.site_path)), `missing ship mod icon: ${mod.icon.site_path}`);
  }
}
for (const group of militaryChunk.shipGroups) {
  if (group.icon?.site_path) {
    assert.ok(fs.existsSync(path.join(root, "site", group.icon.site_path)), `missing ship group icon: ${group.icon.site_path}`);
  }
}

console.log(JSON.stringify({
  military_board_contract: "ok",
  combatUnitTypes: militaryChunk.combatUnitTypes.length,
  mobilizationOptions: militaryChunk.mobilizationOptions.length,
  shipTypes: militaryChunk.shipTypes.length,
  shipModifications: militaryChunk.shipModifications.length,
  utilityModifications: utilityMods.length,
}, null, 2));
