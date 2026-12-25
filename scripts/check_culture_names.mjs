import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const reportPath = path.join(root, "output", "culture-names", "culture-names.json");

assert.ok(fs.existsSync(reportPath), `missing culture name report: ${reportPath}`);
const report = JSON.parse(fs.readFileSync(reportPath, "utf8").replace(/^\uFEFF/, ""));

assert.equal(report.schema_version, 2, "expected schema_version 2");
assert.equal(report.source_game_version, "1.15.3", "unexpected game version");
assert.equal(report.stats.cultures, 322, "unexpected culture count");
assert.equal(report.cultures.length, report.stats.cultures, "culture count does not match stats");
assert.equal(report.stats.name_pool_entries, 35422, "unexpected total name pool entry count");
assert.equal(report.stats.unique_name_keys, 25164, "unexpected unique name key count");
assert.equal(report.stats.invalid_name_pool_entries, 0, "name pools contain invalid entries");
assert.equal(report.stats.last_first_cultures, 20, "unexpected last_first culture count");
assert.equal(report.stats.female_last_name_cultures, 3, "unexpected female last name culture count");
assert.equal(report.stats.localization_missing_zh, 0, "Chinese name localization should be complete");
assert.equal(report.stats.localization_missing_en, 0, "English name localization should be complete");
assert.equal(report.stats.historical_culture_keys_without_definition, 0, "historical character culture references should normalize to culture definitions");

const cultureKeys = new Set(report.cultures.map((culture) => culture.key));
assert.equal(cultureKeys.size, report.cultures.length, "culture keys must be unique");

const expectedPools = [
  "male_common_first_names",
  "female_common_first_names",
  "male_noble_first_names",
  "female_noble_first_names",
  "male_regal_first_names",
  "female_regal_first_names",
  "common_last_names",
  "female_common_last_names",
  "noble_last_names",
  "female_noble_last_names",
  "regal_last_names",
  "female_regal_last_names",
];
for (const culture of report.cultures) {
  assert.deepEqual(Object.keys(culture.name_pools), expectedPools, `${culture.key} has unexpected name pool keys`);
  assert.ok(Array.isArray(culture.historical_characters), `${culture.key} historical character refs must be an array`);
  assert.ok(["official_non_latin", "official_latin", "latin_from_en", "romanized_only"].includes(culture.native_source), `${culture.key} invalid native_source: ${culture.native_source}`);
  for (const poolKey of expectedPools) {
    const pool = culture.name_pools[poolKey];
    assert.equal(pool.count, pool.entries.length, `${culture.key}.${poolKey} count mismatch`);
    for (const entry of pool.entries) {
      assert.ok(entry.key, `${culture.key}.${poolKey} contains an empty name key`);
      assert.equal(typeof entry.name_zh, "string", `${culture.key}.${poolKey} Chinese name must be a string`);
      assert.equal(typeof entry.name_en, "string", `${culture.key}.${poolKey} English name must be a string`);
      assert.equal(typeof entry.name_native, "string", `${culture.key}.${poolKey} native name must be a string`);
    }
  }
}

const byKey = new Map(report.cultures.map((culture) => [culture.key, culture]));

const northGerman = byKey.get("north_german");
assert.ok(northGerman, "missing north_german culture");
assert.equal(northGerman.native_source, "official_latin");
assert.equal(northGerman.native_locale, "german");
assert.equal(northGerman.name_pools.male_common_first_names.entries[0].key, "Adelbert");
assert.equal(northGerman.name_pools.male_common_first_names.entries[0].name_zh, "阿德尔贝特");
assert.ok(northGerman.historical_characters.some((character) => character.culture_key_source === "cu:north_german"));

const japanese = byKey.get("japanese");
assert.equal(japanese.native_source, "official_non_latin");
assert.equal(japanese.name_format, "last_first");
assert.ok(japanese.name_pools.male_common_first_names.entries.some((e) => e.key === "Gonnohyoe" && e.name_native === "権兵衛"));

const korean = byKey.get("korean");
assert.equal(korean.native_source, "official_non_latin");
assert.equal(korean.name_format, "last_first");
assert.ok(korean.name_pools.male_common_first_names.entries.some((e) => e.key === "Bak" && e.name_native === "박"));

const russian = byKey.get("russian");
assert.equal(russian.native_source, "official_non_latin");
assert.equal(russian.has_female_last_names, true);
assert.ok(russian.name_pools.female_common_last_names.count > 200);
assert.ok(russian.name_pools.male_common_first_names.entries.some((e) => e.key === "Aleksandr" && e.name_native === "Александр"));

const han = byKey.get("han");
assert.equal(han.native_source, "official_non_latin");
assert.equal(han.name_format, "last_first");
assert.ok(han.name_pools.male_common_first_names.entries.some((e) => e.key === "Chen" && e.name_native === "陈"));

const turkish = byKey.get("turkish");
assert.equal(turkish.native_source, "official_latin");
assert.ok(turkish.name_pools.male_common_first_names.entries.some((e) => e.key === "Abdulhamid" && e.name_native === "Abdülhamid"));

const marathi = byKey.get("marathi");
assert.equal(marathi.native_source, "romanized_only");
assert.equal(marathi.name_pools.common_last_names.count, 27, "marathi duplicate blocks must merge cleanly");
assert.ok(marathi.name_pools.common_last_names.entries.some((e) => e.key === "Appa_Sahib"));
assert.ok(marathi.name_pools.common_last_names.entries.some((e) => e.key === "Areeb"));

const mashriqi = byKey.get("mashriqi");
assert.equal(mashriqi.native_source, "romanized_only");
assert.equal(mashriqi.name_pools.male_common_first_names.entries[0].name_native, "");

console.log(`culture name audit check passed: ${report.cultures.length} cultures, ${report.stats.name_pool_entries} entries`);
