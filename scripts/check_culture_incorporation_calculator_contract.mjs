import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8").replace(/^\uFEFF/, "");
const runtime = read("site/app/runtime.js");
const ui = read("site/app/ui.js");
const presentation = read("site/app/presentation.js");
const map = read("site/app/map.js");
const indexHtml = read("site/index.html");
const calculator = fs.existsSync(path.join(root, "site/app/culture-incorporation.js")) ? read("site/app/culture-incorporation.js") : "";

assert.match(runtime, /incorporationCalculatorCultures: new Set\(\)/);
assert.match(runtime, /incorporationCalculatorAppliedCultures: new Set\(\)/);
assert.match(runtime, /incorporationCalculatorHomelandEffects: new Set\(\)/);
assert.match(runtime, /incorporationCalculatorTraditionEffects: new Set\(\)/);
assert.match(runtime, /incorporationCalculatorManualTraditions: new Map\(\)/);
assert.match(runtime, /incorporationCalculatorFiltersOpen: false/);
assert.match(ui, /parts\[1\] === "incorporation"/);
assert.match(calculator, /function incorporationCalculatorCandidates\(country\)/);
assert.match(map, /function buildCultureIncorporationMapFeatures\(\)/);
assert.match(indexHtml, /app\/culture-incorporation\.js/);
assert.match(indexHtml, /app\/culture-incorporation\.js\?v=[^"]+/);
assert.match(indexHtml, /assets\/pinyin-pro\.min\.js\?v=[^"]+/);
assert.match(indexHtml, /id="mapCultureContext"/);
assert.match(indexHtml, /id="countryIncorporationMapLegend"/);
assert.match(indexHtml, /id="bottomPanelToggle"/);
assert.match(indexHtml, /id="countryIncorporationMapButton"/);
assert.match(indexHtml, /id="cultureIncorporationEntry"/);
assert.match(indexHtml, /data-i18n="nav.cultureIncorporationEntry"/);
assert.doesNotMatch(runtime, /countryIncorporationScenario/);
assert.doesNotMatch(presentation, /data-primary-culture-scenario-route/);
assert.doesNotMatch(ui, /data-country-incorporation-scenario-clear/);
assert.match(calculator, /data-incorporation-selected-culture/);
assert.match(calculator, /data-incorporation-candidate/);
assert.match(calculator, /data-incorporation-filter-heritage-group/);
assert.match(calculator, /data-incorporation-filter-language-group/);
assert.match(calculator, /data-incorporation-filter-tradition/);
assert.match(calculator, /data-incorporation-filter-culture/);
assert.match(calculator, /data-incorporation-homeland-effect/);
assert.match(calculator, /data-incorporation-dynamic-effect/);
assert.match(calculator, /data-incorporation-search/);
assert.match(calculator, /event\.key !== "Enter" \|\| event\.isComposing/);
assert.match(calculator, /searchInput\?\.addEventListener\("input", \(\) => \{ state\.incorporationCalculatorSearch = searchInput\.value; \}\)/);
assert.match(calculator, /window\.pinyinPro/);
assert.match(calculator, /data-incorporation-filter-panel/);
assert.match(calculator, /clearCultureIncorporationCalculatorState\(\);[\s\S]*state\.detailKind = "culture";[\s\S]*cultureIncorporationPanel\) els\.cultureIncorporationPanel\.hidden = true/);
assert.doesNotMatch(calculator, /function renderCultureIncorporationCalculator\(\)[\s\S]*cultureIncorporationPanel\) els\.cultureIncorporationPanel\.hidden = false/);
assert.match(ui, /cultureIncorporationPanel\.style\.display = cultureCalculator \? "" : "none"/);
assert.match(ui, /if \(!cultureCalculator\) els\.cultureIncorporationPanel\.replaceChildren\(\)/);
assert.match(read("site/styles/records.css"), /\.culture-incorporation-panel\[hidden\]\s*\{[\s\S]*display:\s*none\s*!important/);
assert.match(calculator, /data-incorporation-filter-group/);
assert.doesNotMatch(calculator, /data-incorporation-legend-item/);
assert.match(calculator, /data-incorporation-filter-results-title/);
assert.match(calculator, /data-incorporation-filter-results-divider/);
assert.match(calculator, /data-incorporation-start/);
assert.match(calculator, /data-incorporation-back/);
assert.match(calculator, /class="detail-title culture-incorporation-calculator-title"/);
assert.match(calculator, /assets\/lucide\/icons\/arrow-left\.svg/);
assert.doesNotMatch(calculator, /culture-incorporation-back/);
assert.doesNotMatch(calculator, /culture-incorporation-start[^\n]*order/);
assert.match(calculator, /incorporationCalculatorAppliedCultures/);
assert.doesNotMatch(calculator, /data-incorporation-results/);
assert.doesNotMatch(calculator, /board\.culture\.incorporation\.results/);
assert.match(presentation, /data-incorporation-country/);
assert.doesNotMatch(presentation, /culture\/incorporation\/\$\{/);

const versionsSource = read("site/versions.js");
const defaultVersion = versionsSource.match(/default_version:\s*"([^"]+)"/)?.[1] || "1.15.3";
const versionDir = path.join(root, "site/versions", defaultVersion);
let ausRecord = null;
for (const file of fs.readdirSync(versionDir).filter((file) => /^data-countries-\d+\.js$/.test(file))) {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(versionDir, file), "utf8"), sandbox);
  ausRecord = (sandbox.window.VIC3_DATA_CHUNK?.countries || []).find((country) => country?.tag === "AUS") || null;
  if (ausRecord) break;
}
const ausChunk = ausRecord ? JSON.stringify(ausRecord) : "";
assert.ok(ausRecord, `default version (${defaultVersion}) must contain AUS country record`);
assert.equal((ausRecord.primaryCultures || []).includes("south_german"), true, "AUS must retain south_german as primary culture");
assert.equal(Array.isArray(ausRecord.primaryCultureExpansionPaths), true, "AUS must expose primaryCultureExpansionPaths array");
if (ausRecord.primaryCultureExpansionPaths.length > 0) {
  for (const key of ["hungarian", "czech", "slovak", "croat", "serb", "slovene", "polish", "romanian", "ukrainian", "north_italian", "szekely"]) {
    assert.ok(ausChunk.includes(`"culture":"${key}"`), `AUS candidate data must retain ${key}`);
  }
}
assert.match(map, /cultureIncorporation/);
assert.match(map, /state\.mapMode === "cultureIncorporation"[\s\S]*incorporationCalculatorAppliedCultures/);
assert.match(map, /function incorporationCalculatorHomelandCulturesForStateRegion\(/);
assert.match(map, /incorporationCalculatorAppliedHomelandEffects/);
assert.match(map, /state\.mapMode === "cultureIncorporation"[\s\S]*incorporationCalculatorAppliedHomelandEffects/);
assert.match(map, /function renderMapCultureContext\(/);
assert.match(map, /mapCultureContext/);
assert.match(map, /state\.view === "culture" && state\.detailKind === "cultureIncorporation"/);
assert.match(indexHtml, /app\/map\.js\?v=[^"]+/);
assert.match(calculator, /empty/);
assert.match(calculator, /data-incorporation-country-card/);
assert.match(calculator, /data-incorporation-summary/);
assert.match(calculator, /data-incorporation-tier-filter/);
assert.match(calculator, /function incorporationCalculatorInspectState\(/);
assert.match(calculator, /function cultureIncorporationRoutePath\(/);
assert.match(calculator, /function applyCultureIncorporationQuery\(/);
assert.match(map, /data-incorporation-legend-years/);
assert.match(map, /function drawInspectedStateOutline\(/);
assert.match(map, /const CULTURE_TRADITION_EFFECTS = Object\.freeze\(/);
assert.match(map, /function incorporationCalculatorEffectiveCulture\(/);
for (const branch of ["bulgarian", "greek", "albanian", "serb", "romanian", "bosniak", "armenian"]) {
  assert.ok(map.includes(`event:joi_flavor_tur.63:${branch}`), `VC national assembly branch for ${branch} should exist`);
}
assert.match(calculator, /data-incorporation-tradition-effect/);
assert.match(calculator, /data-incorporation-manual-tradition/);
assert.match(calculator, /params\.set\("trad_effects"/);
assert.match(calculator, /params\.set\("manual_trad"/);

const reasonSource = calculator.match(/function incorporationCalculatorRelationReason\s*\([\s\S]*?\r?\n}\r?\n/)[0];
const filterOptionsSource = calculator.match(/function incorporationCalculatorFilterOptions\s*\([\s\S]*?\r?\n}\r?\n/)[0];
const calcContext = {
  t: (_key, fallback = "") => fallback,
  entityText: (item) => item?.name || item?.key || "",
  localizedCompare: (a, b) => String(a).localeCompare(String(b)),
  cultures: [
    { key: "c1", traditions: [{ key: "trad_a", name: "Trad A" }, { key: "trad_b", name: "Trad B" }] },
    { key: "c2", traditions: [{ key: "trad_c", name: "Trad C" }] },
  ],
};
vm.runInNewContext(`${reasonSource}\n${filterOptionsSource}\nthis.incorporationCalculatorRelationReason = incorporationCalculatorRelationReason;\nthis.incorporationCalculatorFilterOptions = incorporationCalculatorFilterOptions;`, calcContext);
const reason = calcContext.incorporationCalculatorRelationReason;
const filterOptions = calcContext.incorporationCalculatorFilterOptions;

assert.equal(
  reason(
    [{ key: "p", heritage: { group_key: "hg1" }, language: { group_key: "lg1" }, traditions: [{ key: "trad_a" }] }],
    { key: "h", heritage: { group_key: "hg2" }, language: { group_key: "lg2" }, traditions: [{ key: "trad_a" }] },
    15,
  ),
  "同传统",
  "15-year reason for shared tradition only",
);
assert.equal(
  reason(
    [{ key: "p", heritage: { group_key: "hg1" }, language: { group_key: "lg1" }, traditions: [{ key: "trad_a" }] }],
    { key: "h", heritage: { group_key: "hg1" }, language: { group_key: "lg2" }, traditions: [{ key: "trad_a" }] },
    15,
  ),
  "同传承组、同传统",
  "15-year reason should list all matched groups and traditions",
);
assert.equal(
  reason(
    [{ key: "p", heritage: { group_key: "hg1" }, language: { group_key: "lg1" }, traditions: [{ key: "trad_a" }] }],
    { key: "h", heritage: { group_key: "hg2" }, language: { group_key: "lg2" }, traditions: [{ key: "trad_b" }] },
    25,
  ),
  "无共同传承组、语言组或传统",
  "25-year reason should mention tradition",
);
assert.deepEqual(
  [...filterOptions((culture) => culture.traditions || []).map((item) => item.key)],
  ["trad_a", "trad_b", "trad_c"],
  "filter options must collect all traditions including non-first entries",
);

console.log("culture incorporation calculator contract passed");
