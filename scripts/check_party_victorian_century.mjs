import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = process.cwd();
const files = [
  path.join(root, "Victorian Century Database", "data-parties.js"),
  path.join(root, "site", "vc", "data-parties.js"),
];
const expected = new Set(["conservative_party", "liberal_party", "radical_party", "religious_party"]);

for (const file of files) {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(file, "utf8"), sandbox, { filename: file });
  const parties = sandbox.window.VIC3_DATA_CHUNK?.parties || [];
  const adjusted = parties.filter((party) => party.vc_change_kind === "adjusted");
  assert.equal(adjusted.length, 4, `${file} must mark four adjusted party definitions`);
  assert.deepEqual(new Set(adjusted.map((party) => party.key)), expected, `${file} must mark the four VC party overrides`);
  for (const party of adjusted) assert(party.vc_change_fields?.length, `${file}:${party.key} must list changed fields`);
}

console.log("party_victorian_century: ok");
