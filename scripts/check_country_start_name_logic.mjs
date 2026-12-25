import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = process.cwd();
const versionDir = path.join(root, "site/versions/1.15.3");
const source = fs.readFileSync(path.join(root, "site/app/country-start-name.js"), "utf8").replace(/^\uFEFF/, "");

function loadChunk(file) {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(versionDir, file), "utf8"), sandbox);
  return sandbox.window.VIC3_DATA_CHUNK || {};
}

const countries = [];
for (const file of fs.readdirSync(versionDir).filter((name) => /^data-countries-\d+\.js$/.test(name))) {
  countries.push(...(loadChunk(file).countries || []));
}
const regions = loadChunk("data-regions.js");
const byTag = new Map(countries.map((country) => [country.tag, country]));
const byStateRegion = new Map((regions.stateRegions || []).map((row) => [row.key, row]));
const byGeographicRegion = new Map((regions.geographicRegions || []).map((row) => [row.key, row]));

const context = {
  console,
  window: {},
  byTag,
  byStateRegion,
  byGeographicRegion,
  geographicRegionStateRegions: (region) => (region?.state_regions || []).map((ref) => byStateRegion.get(ref.key) || ref).filter((row) => row?.key),
  entityText: (entity, field = "name", fallback = "") => entity?.name_key || fallback || entity?.tag || entity?.key || "",
};
vm.runInNewContext(`${source}
this.countryStartNameVariant = countryStartNameVariant;
this.countryStartName = countryStartName;
this.countryStartNamePdxParse = countryStartNamePdxParse;
this.countryStartNameTriAnd = countryStartNameTriAnd;
this.countryStartNameTriOr = countryStartNameTriOr;
this.countryStartNameTriNot = countryStartNameTriNot;
this.resetCountryStartNameCache = resetCountryStartNameCache;
this.countryStartNameEvalBlock = countryStartNameEvalBlock;`, context);

// --- parser ---------------------------------------------------------------
const parsed = context.countryStartNamePdxParse("{ a = yes # comment\n OR = { b = no c ?= { d >= 3 } } game_date < 1836.1.2 }");
assert.deepEqual(JSON.parse(JSON.stringify(parsed)), [
  { key: "a", op: "=", value: "yes" },
  { key: "OR", op: "=", value: [{ key: "b", op: "=", value: "no" }, { key: "c", op: "?=", value: [{ key: "d", op: ">=", value: "3" }] }] },
  { key: "game_date", op: "<", value: "1836.1.2" },
]);

// --- three-valued logic ---------------------------------------------------
assert.equal(context.countryStartNameTriAnd([true, null]), null);
assert.equal(context.countryStartNameTriAnd([false, null]), false);
assert.equal(context.countryStartNameTriOr([false, null]), null);
assert.equal(context.countryStartNameTriOr([true, null]), true);
assert.equal(context.countryStartNameTriNot(null), null);

// --- real 1836 start data -------------------------------------------------
const startKey = (tag) => context.countryStartNameVariant(byTag.get(tag))?.name_key || null;
const expected = {
  CHI: "dyn_c_great_qing",
  JAP: "dyn_c_tokugawa_shogunate",
  TUR: "dyn_c_ottoman_empire",
  USA: "dyn_c_united_states",
  KOR: "dyn_c_korea_joseon",
  BIC: "dyn_c_east_india_company",
  DEI: "dyn_c_east_indies",
  SIL: "dyn_c_british_west_africa",
  CAM: "dyn_c_tran_tay_thanh",
  FIN: "dyn_c_grand_duchy_of_finland",
  POL: "dyn_c_congress_poland",
  PAP: "dyn_c_papal_states",
  PAN: "dyn_c_sikh_empire",
  KAF: null,
  AUS: null,
  GBR: null,
  FRA: null,
  RUS: null,
};
for (const [tag, key] of Object.entries(expected)) {
  assert.ok(byTag.has(tag), `${tag} must exist in country data`);
  assert.equal(startKey(tag), key, `${tag} starting dynamic name`);
}

// Fallbacks: no variants -> default name; helper never throws on odd input.
assert.equal(context.countryStartName({ tag: "ZZZ", dynamicNameVariants: [] }, "ZZZ"), "ZZZ");
assert.equal(context.countryStartNameVariant(null), null);

// Sanity over every existing country: evaluation must never throw and winners must be real variants.
let evaluated = 0;
for (const country of countries) {
  if (!(country.existsAtStart === true || country.existsAtStart === "是")) continue;
  const variant = context.countryStartNameVariant(country);
  if (variant) assert.ok((country.dynamicNameVariants || []).includes(variant), `${country.tag} winner must come from its own variants`);
  evaluated += 1;
}
assert.ok(evaluated > 400, `expected 400+ starting countries, got ${evaluated}`);
assert.equal(Boolean(context.window.__startNameDiagnostics?.CHI?.error), false);
assert.equal((context.window.__startNameDiagnostics?.JAP?.unknownAtoms || []).includes("country_is_taikunate"), false, "country_is_taikunate must evaluate cleanly without unknown atom");

// Cache reset on version switch
const mockTag = "ZZM";
const mockVariantA = { name_key: "dyn_c_mock_a", priority: "10", order: "0", trigger_raw: "{ exists = scope:actor }" };
const mockVariantB = { name_key: "dyn_c_mock_b", priority: "10", order: "0", trigger_raw: "{ exists = scope:actor }" };
assert.equal(
  context.countryStartNameVariant({ tag: mockTag, existsAtStart: true, dynamicNameVariants: [mockVariantA] })?.name_key,
  "dyn_c_mock_a",
);
assert.equal(
  context.countryStartNameVariant({ tag: mockTag, existsAtStart: true, dynamicNameVariants: [mockVariantB] })?.name_key,
  "dyn_c_mock_a",
  "cached result returned before reset",
);
context.resetCountryStartNameCache();
assert.equal(
  context.countryStartNameVariant({ tag: mockTag, existsAtStart: true, dynamicNameVariants: [mockVariantB] })?.name_key,
  "dyn_c_mock_b",
  "resetCountryStartNameCache clears cached start name for version switches",
);

// game_date exact comparison against 1836.1.1
const evalWithCountry = (raw, countryObj) => context.countryStartNameEvalBlock(
  context.countryStartNamePdxParse(raw),
  { actor: countryObj, country: countryObj, state: null },
  new Set(),
);
const dummyCountry = { tag: "TST", existsAtStart: true, startingLaws: [{ key: "law_people_of_the_book" }, { key: "law_bakufu" }] };
assert.equal(evalWithCountry("{ game_date < 1836.1.2 }", dummyCountry), true);
assert.equal(evalWithCountry("{ game_date < 1836.1.1 }", dummyCountry), false);
assert.equal(evalWithCountry("{ game_date <= 1836.1.1 }", dummyCountry), true);
assert.equal(evalWithCountry("{ game_date > 1850.1.1 }", dummyCountry), false);
assert.equal(evalWithCountry("{ NOT = { game_date > 1850.1.1 } }", dummyCountry), true);

// has_law_or_variant matches parent laws even without lawByKey loaded
assert.equal(evalWithCountry("{ has_law_or_variant = law_type:law_state_religion }", dummyCountry), true);
assert.equal(evalWithCountry("{ has_law_or_variant = law_type:law_autocracy }", dummyCountry), true);
assert.equal(evalWithCountry("{ has_law = law_type:law_autocracy }", dummyCountry), false);

// country_is_taikunate evaluates against startingAmendments
assert.equal(evalWithCountry("{ country_is_taikunate = yes }", dummyCountry), false);
assert.equal(evalWithCountry("{ country_is_taikunate = no }", dummyCountry), true);
assert.equal(evalWithCountry("{ country_is_taikunate = yes }", { ...dummyCountry, startingAmendments: ["amendment_taikunate"] }), true);

console.log(`country start name logic: passed (${evaluated} starting countries evaluated)`);
