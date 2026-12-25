import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const runtime = read("site/app/runtime.js");
const index = read("site/index.html");
const sources = read("scripts/site_frontend_sources.mjs");
const solver = read("site/app/company-solver.js");
const boards = read("site/app/boards.js");
const styles = read("site/styles/company.css");
const styleEntry = read("site/styles.css");
const zhUi = read("site/locales/ui.zh-Hans.js");
const enUi = read("site/locales/ui.en.js");

const requiredGroups = [
  ["resources", ["building_coal_mine", "building_iron_mine", "building_lead_mine", "building_sulfur_mine", "building_gold_mine", "building_fishing_wharf", "building_whaling_station", "building_logging_camp", "building_rubber_plantation", "building_oil_rig"]],
  ["agriculture", ["building_wheat_farm", "building_rye_farm", "building_rice_farm", "building_maize_farm", "building_millet_farm", "building_livestock_ranch", "building_vineyard", "building_coffee_plantation", "building_tea_plantation", "building_tobacco_plantation", "building_opium_plantation", "building_banana_plantation", "building_sugar_plantation", "building_silk_plantation", "building_cotton_plantation", "building_dye_plantation"]],
  ["light_industry", ["building_glassworks", "building_textile_mill", "building_tooling_workshop", "building_furniture_manufactory", "building_food_industry", "building_shipyard", "building_paper_mill"]],
  ["heavy_military", ["building_electrics_industry", "building_motor_industry", "building_chemical_plant", "building_synthetics_plant", "building_steel_mill", "building_automotive_industry", "building_explosives_factory", "building_munition_plant", "building_artillery_foundry", "building_arms_industry"]],
  ["infrastructure", ["building_power_plant", "building_port", "building_trade_center", "building_railway", "building_art_academy"]],
];

assert.match(runtime, /const\s+companySolverBuildingGroups\s*=/);
assert.match(runtime, /function\s+buildCompanyToolBuildingGroups\s*\(/);
assert.match(runtime, /function\s+companyToolsFeatureAvailable\s*\(/);
const solverDirectory = runtime.match(/const\s+companySolverBuildingGroups\s*=([\s\S]*?)const\s+companySolverBuildingByKey/)[1];
for (const [group, keys] of requiredGroups) {
  assert.match(solverDirectory, new RegExp(`key:\\s*["']${group}["']`));
  assert.match(solverDirectory, new RegExp(`labelKey:\\s*["']board\\.company\\.solverGroup`));
  for (const key of keys) assert.match(solverDirectory, new RegExp(`["']${key}["']`));
}
assert.doesNotMatch(solverDirectory, /["']building_gold_field["']/g);
assert.doesNotMatch(index, /companySolverTopbarButton/);
assert.match(index, /id=["']companySolverFilterPanel["']/);
assert.match(index, /id=["']companySolverEntry["']/);
assert.match(index, /id=["']companySolverDetailPane["']/);
assert.match(index, /app\/company-solver-core\.js\?v=[^"']+/);
assert.match(index, /app\/company-solver\.js\?v=[^"']+/);
assert.doesNotMatch(index, /company-solver-core-fallback\.js/);
assert.doesNotMatch(index, /company-solver-async-fallback\.js/);
assert.match(index, /styles\.css\?v=[^"']+/);
assert.match(sources, /app\/company-solver-core\.js/);
assert.match(sources, /app\/company-solver\.js/);
assert.equal(fs.existsSync(path.join(root, "site/app/company-solver-core.js")), true);
assert.equal(fs.existsSync(path.join(root, "site/app/company-solver-core.mjs")), true);
assert.equal(fs.existsSync(path.join(root, "site/app/company-solver-worker.js")), true);
assert.equal(fs.existsSync(path.join(root, "site/app/company-solver-core-fallback.js")), false);
assert.equal(fs.existsSync(path.join(root, "site/app/company-solver-async-fallback.js")), false);
assert.match(solver, /new Worker\(["']app\/company-solver-worker\.js\?v=[^"']+["']\)/);
assert.match(solver, /COMPANY_SOLVER_CORE/);
assert.match(solver, /runCompanySolverFallback/);
assert.match(solver, /solveCompanyCombinationsAsync/);
assert.doesNotMatch(solver, /"1\.13\.11"/, "solver must not hardcode version whitelists");
assert.doesNotMatch(boards, /const companyToolsAvailable\s*=.*1\.13\.11/, "boards must not hardcode version whitelists");
assert.match(solver, /function\s+companySolverAvailable\s*\(\)\s*\{\s*return companies\.length > 0;\s*\}/);
assert.match(solver, /buildCompanyToolBuildingGroups/);
assert.match(solver, /renderCompanyConditionInterpreterHtml/);
assert.match(solver, /companyRestrictionRefs/);
assert.match(solver, /\/goods\/prestige\//);
assert.match(solver, /data-company-solver-open-composer/);
assert.match(solver, /data-company-solver-share/);
assert.match(solver, /data-company-solver-truncated-notice/);
assert.match(solver, /data-company-solver-advanced-filter/);
assert.match(solver, /data-company-solver-require-company/);
assert.match(solver, /data-company-solver-exclude-company/);
assert.match(solver, /data-company-solver-kind/);
assert.match(solver, /data-company-solver-dlc/);
assert.match(solver, /applyCompanySolverQuery/);
assert.match(solver, /worker\.terminate\(\);[\s\S]*runCompanySolverFallback/);
assert.match(read("site/app/ui.js"), /typeof companySolverAvailable === ["']function["']/);
assert.match(read("site/app/ui.js"), /applyCompanySolverQuery/);
for (const marker of ["data-company-solver-building", "data-company-solver-run", "data-company-solver-page", "data-company-solver-open"]) {
  assert.match(solver, new RegExp(marker));
}
assert.match(solver, /company-solver-usage-item/);
assert.match(solver, /companyUsage/);
assert.match(runtime, /usageOpen:\s*false/);
assert.match(solver, /<details class="company-solver-usage"/);
assert.match(solver, /data-company-solver-usage/);
assert.match(solver, /usageDetails\.addEventListener\("toggle"/);
assert.match(solver, /state\.companySolver\.usageOpen\s*=\s*usageDetails\.open/);
assert.match(solver, /data-company-solver-exclude-construction/);
assert.match(solver, /data-company-solver-exclude-generic/);
assert.match(solver, /data-company-solver-exclude-easter-egg/);
assert.match(solver, /data-company-solver-country-search/);
assert.match(solver, /data-company-solver-select-country/);
assert.match(solver, /data-company-solver-clear-country/);
assert.match(solver, /data-company-solver-sort/);
assert.match(solver, /data-company-solver-goto-company/);
assert.match(solver, /companyMatchesCountryPerspective/);
assert.match(solver, /data-company-solver-prestige/);
assert.match(solver, /data-company-solver-prestige-filter/);
assert.doesNotMatch(solver, /data-company-solver-prestige-building/);
assert.doesNotMatch(solver, /solverPrestigeBuildingKeys/);
assert.match(solver, /data-company-solver-prestige-category/);
assert.match(solver, /prestigeFilterOpen/);
assert.match(solver, /requiredPrestigeGroups/);
assert.match(solver, /COMPANY_SOLVER_PAGE_SIZE\s*=\s*20/);
assert.match(solver, /\/company\//);
assert.match(solver, /\/building\//);
assert.match(solver, /\/goods\//);
assert.match(styles, /\.company-solver-building-grid/);
assert.match(styles, /\.company-solver-card/);
assert.match(styles, /\.cs-pill--c3/);
assert.match(styles, /\.cs-slot-track/);
assert.match(styles, /max-width:\s*700px/);
assert.match(styles, /company-solver-building-grid[^}]*grid-template-columns/);
assert.match(solver, /dynamicGroups\.map/);
assert.match(solver, /data-company-solver-slot/);
assert.match(solver, /data-company-solver-slot-custom/);
assert.match(solver, /data-company-solver-unrestricted-only/);
assert.match(solver, /data-company-solver-clear-buildings/);
assert.match(solver, /data-company-solver-toggle-picker/);
assert.match(solver, /COMPANY_SOLVER_PRESET_MAX\s*=\s*7/);
assert.match(solver, /COMPANY_SOLVER_MAX_COMPANIES\s*=\s*30/);
assert.match(solver, /company-solver-layout/);
assert.match(read("site/styles/shell.css"), /companySolverDetailPane/);
assert.match(styleEntry, /styles\/shell\.css\?v=[^"']+/);
assert.match(styleEntry, /styles\/company\.css\?v=[^"']+/);
assert.match(styles, /\.company-solver-usage summary/);
assert.match(styles, /\.company-solver-building\s*\{/);
for (const key of ["resources", "agriculture", "lightIndustry", "heavyMilitary", "infrastructure"]) {
  assert.match(zhUi, new RegExp(`board\\.company\\.solverGroup\\.${key}`));
  assert.match(enUi, new RegExp(`board\\.company\\.solverGroup\\.${key}`));
}
for (const key of [
  "solverUnrestrictedOnly",
  "solverExcludeGeneric",
  "solverExcludeEasterEgg",
  "solverCountryPerspective",
  "solverSortLabel",
  "solverAdvancedFilter",
  "solverRequiredCompanies",
  "solverExcludedCompanies",
  "solverTruncatedNotice",
  "solverOpenInComposer",
]) {
  assert.match(zhUi, new RegExp(`board\\.company\\.${key}`));
  assert.match(enUi, new RegExp(`board\\.company\\.${key}`));
}
console.log("company solver contract checks passed");
