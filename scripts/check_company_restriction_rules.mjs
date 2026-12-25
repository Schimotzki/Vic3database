import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = path.resolve(import.meta.dirname, "..");
const filtersSource = fs.readFileSync(path.join(root, "site/app/filters.js"), "utf8");

const regionsChunk = loadDataChunk(path.join(root, "site/versions/1.15.3/data-regions.js"));
const culturesChunk = loadDataChunk(path.join(root, "site/versions/1.15.3/data-cultures.js"));
const locationRulesSource = fs.readFileSync(path.join(root, "site/app/company-location-rules.js"), "utf8");

function loadDataChunk(filePath) {
  const code = fs.readFileSync(filePath, "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox, { filename: filePath });
  return sandbox.window.VIC3_DATA_CHUNK || {};
}

function loadCompaniesData(filePath) {
  return loadDataChunk(filePath).companies || [];
}

function createFilterHarness() {
  const cultures = culturesChunk.cultures || [];
  const stateRegions = regionsChunk.stateRegions || [];
  const strategicRegions = regionsChunk.strategicRegions || [];
  const geographicRegions = regionsChunk.geographicRegions || [];
  const context = {
    state: {},
    cultures,
    byCulture: new Map(cultures.map((c) => [c.key, c])),
    byTag: new Map(),
    stateRegions,
    seaStateRegionKeys: new Set(),
    byStateRegion: new Map(stateRegions.map((r) => [r.key, r])),
    byStrategicRegion: new Map(strategicRegions.map((r) => [r.key, r])),
    byGeographicRegion: new Map(geographicRegions.map((r) => [r.key, r])),
    buildingRecordByKey: new Map(),
    resourceFilterGroups: [],
    matchesVictorianCenturyChange: () => true,
  };
  vm.runInNewContext(locationRulesSource, context, { filename: "site/app/company-location-rules.js" });
  vm.runInNewContext(filtersSource, context, { filename: "site/app/filters.js" });
  return context;
}

const harness = createFilterHarness();
const {
  companyHasCultureOrCountryRestriction,
  companyRestrictionRefs,
  companyMatchesCountryPerspective,
  companyIncorporationYearsForCountry,
  companySpecialPrerequisiteBadges,
} = harness;

const vanillaCompanies = loadCompaniesData(path.join(root, "site/versions/1.15.3/data-companies.js"));
const vanillaByKey = new Map(vanillaCompanies.map((c) => [c.key, c]));

const expectedUnrestricted = [
  "company_oriental_development_company",
  "company_sunhwaguk",
  "company_uniao_fabril",
  "company_united_tobacco_factories",
  "company_opium_export_monopoly",
  "company_anglo_sicilian_sulphur_company",
];
for (const key of expectedUnrestricted) {
  const company = vanillaByKey.get(key);
  assert.ok(company, `vanilla dataset must contain ${key}`);
  assert.equal(companyHasCultureOrCountryRestriction(company), false, `${key} should not be flagged as culture/country restricted`);
  const refs = companyRestrictionRefs(company);
  assert.equal(refs.cultures.length, 0, `${key} should have 0 restricted cultures`);
  assert.equal(refs.countries.length, 0, `${key} should have 0 restricted countries`);
}

const expectedRestricted = [
  ["company_cfr", ["romanian"], []],
  ["company_iranian_state_railway", ["persian"], []],
  ["company_lanfang_kongsi", ["hakka"], []],
  ["company_argentinian_wine", [], ["ARG"]],
  ["company_prussian_state_railways", [], ["PRU"]],
  ["company_east_india_company", [], ["GBR"]],
  ["company_nhm", ["language_dutch"], []],
  ["company_russian_american_company", ["heritage_east_slavic"], []],
];
for (const [key, expCultures, expCountries] of expectedRestricted) {
  const company = vanillaByKey.get(key);
  assert.ok(company, `vanilla dataset must contain ${key}`);
  assert.equal(companyHasCultureOrCountryRestriction(company), true, `${key} should be flagged as restricted`);
  const refs = companyRestrictionRefs(company);
  assert.deepEqual(Array.from(refs.cultures, (c) => c.key), expCultures, `${key} restricted cultures`);
  assert.deepEqual(Array.from(refs.countries, (c) => c.tag || c.key), expCountries, `${key} restricted countries`);
}

const vanillaCountries = [
  ...loadCompaniesData(path.join(root, "site/versions/1.15.3/data-countries-1.js")).length
    ? []
    : [],
];
function loadCountriesData(dir) {
  const result = [];
  for (let i = 1; i <= 4; i += 1) {
    const filePath = path.join(dir, `data-countries-${i}.js`);
    if (!fs.existsSync(filePath)) continue;
    const code = fs.readFileSync(filePath, "utf8");
    const sandbox = { window: {} };
    vm.runInNewContext(code, sandbox, { filename: filePath });
    result.push(...(sandbox.window.VIC3_DATA_CHUNK.countries || []));
  }
  return result;
}
const countryByTag = new Map(loadCountriesData(path.join(root, "site/versions/1.15.3")).map((c) => [c.tag, c]));
const pru = countryByTag.get("PRU");
const net = countryByTag.get("NET");
const chi = countryByTag.get("CHI");
assert.ok(pru && net && chi, "1.15.3 country chunks must provide PRU, NET, CHI");
assert.equal(companyMatchesCountryPerspective(vanillaByKey.get("company_prussian_state_railways"), pru), true, "PRU matches Prussian State Railways");
assert.equal(companyMatchesCountryPerspective(vanillaByKey.get("company_east_india_company"), pru), false, "PRU excludes British East India Company");
assert.equal(companyMatchesCountryPerspective(vanillaByKey.get("company_nhm"), net), true, "NET matches NHM via language_dutch");
assert.equal(companyMatchesCountryPerspective(vanillaByKey.get("company_oriental_development_company"), chi), true, "CHI matches unrestricted company");

const gbr = countryByTag.get("GBR");
assert.ok(gbr, "1.15.3 country chunks must provide GBR");

assert.deepEqual({ ...companyIncorporationYearsForCountry(vanillaByKey.get("company_basic_steel"), pru) }, { requiresIncorporation: false, years: 0, startingOwned: false }, "generic company needs no specific-state incorporation");
assert.deepEqual({ ...companyIncorporationYearsForCountry(vanillaByKey.get("company_vodka_monopoly"), pru) }, { requiresIncorporation: false, years: 0, startingOwned: false }, "any-incorporated-state company needs no specific-state incorporation");
assert.deepEqual({ ...companyIncorporationYearsForCountry(vanillaByKey.get("company_krupp"), pru) }, { requiresIncorporation: true, years: 0, startingOwned: true }, "Krupp is in PRU starting core state (0y)");
assert.deepEqual({ ...companyIncorporationYearsForCountry(vanillaByKey.get("company_konigliche_porzellan_manufaktur_meissen"), pru) }, { requiresIncorporation: true, years: 2, startingOwned: false }, "Meissen in non-starting Saxony takes 2y for PRU");
assert.deepEqual({ ...companyIncorporationYearsForCountry(vanillaByKey.get("company_basf"), pru) }, { requiresIncorporation: true, years: 5, startingOwned: false }, "BASF takes 5y for PRU (same heritage & language)");
assert.deepEqual({ ...companyIncorporationYearsForCountry(vanillaByKey.get("company_ferranti_ltd"), pru) }, { requiresIncorporation: true, years: 15, startingOwned: false }, "Ferranti nested state scope takes 15y for PRU");
assert.deepEqual({ ...companyIncorporationYearsForCountry(vanillaByKey.get("company_ferranti_ltd"), gbr) }, { requiresIncorporation: true, years: 0, startingOwned: true }, "Ferranti is in GBR starting core state (0y)");
assert.deepEqual({ ...companyIncorporationYearsForCountry(vanillaByKey.get("company_ralli_brothers"), pru) }, { requiresIncorporation: true, years: 25, startingOwned: false }, "Ralli Brothers takes 25y for PRU");
assert.deepEqual({ ...companyIncorporationYearsForCountry(vanillaByKey.get("company_imperial_ethiopian_railways"), pru) }, { requiresIncorporation: true, years: 25, startingOwned: false }, "Ethiopian Railways AND-group takes 25y for PRU");
assert.deepEqual({ ...companyIncorporationYearsForCountry(vanillaByKey.get("company_krupp"), null) }, { requiresIncorporation: true, years: null, startingOwned: false }, "specific-state company without country returns null years");
assert.deepEqual({ ...companyIncorporationYearsForCountry({ possible_raw: "{ OR = { any_scope_state = { state_region = s:STATE_BOMBAY is_incorporated = yes } has_technology_researched = railways } }" }, pru) }, { requiresIncorporation: false, years: 0, startingOwned: false }, "OR block with non-incorporated alternative does not force incorporation");

assert.deepEqual([...companySpecialPrerequisiteBadges(vanillaByKey.get("company_construction_power_bloc"))], ["power_bloc"]);
assert.deepEqual([...companySpecialPrerequisiteBadges(vanillaByKey.get("company_mitsubishi"))], ["meiji_restoration"]);
assert.deepEqual([...companySpecialPrerequisiteBadges(vanillaByKey.get("company_allatini_mills"))], ["recognized", "no_sick_man"]);
assert.deepEqual([...companySpecialPrerequisiteBadges(vanillaByKey.get("company_vodka_monopoly"))], ["no_laissez_faire"]);

const mainRepoVcPath = path.resolve(root, "../../site/vc/data-companies.js");
if (fs.existsSync(mainRepoVcPath)) {
  const vcCompanies = loadCompaniesData(mainRepoVcPath);
  const vcByKey = new Map(vcCompanies.map((c) => [c.key, c]));
  for (const key of expectedUnrestricted) {
    const company = vcByKey.get(key);
    assert.ok(company, `VC dataset must contain ${key}`);
    assert.equal(companyHasCultureOrCountryRestriction(company), false, `VC ${key} should not be flagged as restricted`);
  }
  const kaiping = vcByKey.get("company_kaiping_mining");
  assert.ok(kaiping, "VC dataset must contain company_kaiping_mining");
  assert.equal(companyHasCultureOrCountryRestriction(kaiping), true, "VC company_kaiping_mining has han primary culture restriction");
  assert.equal(companyMatchesCountryPerspective(kaiping, chi), true, "CHI matches VC Kaiping Mining");
  assert.equal(companyMatchesCountryPerspective(kaiping, pru), false, "PRU excludes VC Kaiping Mining");
  const kaipingRefs = companyRestrictionRefs(kaiping);
  assert.deepEqual(Array.from(kaipingRefs.cultures, (c) => c.key), ["han"]);
  assert.deepEqual(Array.from(kaipingRefs.countries, (c) => c.tag || c.key), []);
  console.log("company restriction rules checks passed (vanilla 1.15.3 + VC)");
} else {
  console.log("company restriction rules checks passed (vanilla 1.15.3; VC dataset not present)");
}
