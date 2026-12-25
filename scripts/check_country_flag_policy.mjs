import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { applyDefaultFlagPolicy, assertUniqueTags, metadataForVariant, readFlagDefinitions } from "./lib/country_flag_policy.mjs";

assert.throws(() => assertUniqueTags([{ tag: "FRA" }, { tag: "FRA" }], "fixture"), /duplicate/);
const root = fs.mkdtempSync(path.join(os.tmpdir(), "vic3-flag-policy-"));
try {
  // A batch with unresolved textures must fail before touching isolated output
  // or the known-good baseline, even if its PNG directory is unavailable.
  const countriesFile = path.join(root, "countries.json");
  const baselineFile = path.join(root, "country-flags.js");
  const outDir = path.join(root, "overlay");
  const baselineSource = 'window.VIC3_VERSION_COUNTRY_FLAGS = { RUS: { tag: "RUS", source: "trusted-baseline", variants: [{ key: "RUS", image: "preserved.png" }] } };\n';
  fs.writeFileSync(countriesFile, JSON.stringify([{ tag: "RUS" }]));
  fs.writeFileSync(baselineFile, baselineSource);
  fs.writeFileSync(path.join(root, "manifest.json"), JSON.stringify({ tags: [{ tag: "RUS", file: "RUS.json", missingAssetReferences: 2 }] }));
  const rejected = spawnSync(process.execPath, [
    fileURLToPath(new URL("./build_version_flag_overlay.mjs", import.meta.url)),
    "1.15.3", root, path.join(root, "unavailable-pngs"),
    "--out-dir", outDir, "--countries", countriesFile, "--base-flags", baselineFile,
  ], { encoding: "utf8" });
  assert.ifError(rejected.error);
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stderr, /Missing textures: RUS/);
  assert.equal(fs.existsSync(outDir), false);
  assert.equal(fs.readFileSync(baselineFile, "utf8"), baselineSource);
  const first = path.join(root, "first.txt");
  const second = path.join(root, "second.txt");
  fs.writeFileSync(first, 'flag_definition = {\n coa = FRA\n priority = 1\n subject_canton = BASE\n}\n');
  fs.writeFileSync(second, 'flag_definition = {\n coa = FRA\n priority = 10\n subject_canton = REPUBLIC\n trigger = { regime = republic }\n}\nflag_definition = { trigger = { unrelated = yes } }\n');
  const definitions = readFlagDefinitions({ flagDefinitions: [
    { key: "FRA", file: first, line: 1, priority: 1 },
    { key: "FRA", file: second, line: 1, priority: 10 },
  ] });
  const metadata = metadataForVariant(definitions, "FRA");
  assert.equal(metadata.priority, 1);
  assert.equal(metadata.subjectCanton, "BASE");
  assert.equal(metadata.triggerRaw, "");
  assert.equal(metadata.sourceFile, first);
  assert.equal(metadata.definitions.length, 2);
  assert.match(metadata.definitions[1].triggerRaw, /regime = republic/);
  assert.doesNotMatch(metadata.definitions[1].triggerRaw, /unrelated/);
  const base = applyDefaultFlagPolicy("FRA", [{ key: "FRA", exportKey: "FRA", ...metadata }])[0];
  assert.equal(base.defaultKind, "base-coa");
  assert.equal(base.historicalStartFlag, false);
  const imperial = { key: "RUS_imperial", exportKey: "RUS_imperial", ...metadataForVariant([{ key: "RUS_imperial", priority: 1, triggerRaw: "", line: 1 }], "RUS_imperial") };
  const republic = { key: "RUS_republic", exportKey: "RUS_republic", priority: 100, triggerRaw: "trigger = { republic = yes }", definitions: [] };
  const selected = applyDefaultFlagPolicy("RUS", [republic, imperial])[0];
  assert.equal(selected.key, "RUS_imperial");
  assert.equal(selected.exportKey, "RUS_imperial");
  assert.equal(selected.coaKey, "RUS_imperial");
  assert.equal(selected.defaultKind, "unconditional-definition");
  assert.throws(() => applyDefaultFlagPolicy("RUS", [republic]), /explicit sourced default/);
  assert.throws(() => applyDefaultFlagPolicy("FRA", [base, base]), /Duplicate flag variant/);
  assert.equal(republic.key, "RUS_republic");
  console.log("country flag policy contracts: ok");
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
