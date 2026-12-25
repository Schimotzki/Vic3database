import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const datasets = [
  { name: "vanilla", dir: path.join(root, "database", "vic3_1.15.3") },
  { name: "victorian_century", dir: path.join(root, "database", "victorian_century") },
];

const regularKeys = [
  "agrarian_party",
  "anarchist_party",
  "communist_party",
  "conservative_party",
  "fascist_party",
  "free_trade_party",
  "liberal_party",
  "military_party",
  "radical_party",
  "religious_party",
  "socialist_party",
];

const expectedKeys = new Set([...regularKeys, "revolutionary_party"]);
const loaded = datasets.map(({ name, dir }) => {
  const index = readJson(path.join(dir, "index.json"));
  assert.equal(index.files?.parties, "parties.json", `${name} index must declare parties.json`);
  const parties = readJson(path.join(dir, index.files.parties));
  assert.equal(parties.length, 12, `${name} must publish twelve party definitions`);
  assert.deepEqual(new Set(parties.map((party) => party.key)), expectedKeys, `${name} must publish the complete party key set`);
  assert.equal(parties.filter((party) => party.category === "regular").length, 11, `${name} must publish eleven regular parties`);
  assert.equal(parties.filter((party) => party.category === "special").length, 1, `${name} must publish one special party`);

  for (const party of parties) {
    for (const field of ["key", "color", "icon", "unlocking_technologies", "valid_for_country", "available_for_interest_group", "join_weight", "name_variants", "source", "loc"]) {
      assert(party[field] !== undefined, `${name}:${party.key} must contain ${field}`);
    }
    assert(party.loc?.name, `${name}:${party.key} must contain a localized default name`);
    assert.match(party.icon.path || "", /political_parties\//, `${name}:${party.key} must use a political party icon`);
    for (const variant of party.name_variants) {
      assert(variant.key, `${name}:${party.key} name variant must have a localization key`);
      if (party.category === "regular" && variant.key !== party.name?.key) assert(variant.trigger_raw, `${name}:${party.key}:${variant.key} must preserve its trigger`);
      assert(Number.isInteger(variant.source_line), `${name}:${party.key}:${variant.key} must preserve its source line`);
    }
    for (const entry of party.join_weight.entries) {
      assert(["add", "multiply"].includes(entry.operation), `${name}:${party.key} has an invalid join-weight operation`);
      assert(Number.isFinite(entry.value), `${name}:${party.key} join-weight entries need numeric values`);
      assert(Object.hasOwn(entry, "desc_key"), `${name}:${party.key} join-weight entries need description keys`);
      assert(entry.limit_raw, `${name}:${party.key} join-weight entries need conditions`);
    }
  }
  return parties;
});

assert.deepEqual(
  loaded[0].map((party) => party.key),
  loaded[1].map((party) => party.key),
  "vanilla and Victorian Century must use the same party order",
);

console.log(JSON.stringify({ party_database: "ok", parties: loaded[0].length, regular: regularKeys.length, special: 1 }, null, 2));

function readJson(file) {
  assert(fs.existsSync(file), `missing party database file: ${file}`);
  return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
}
