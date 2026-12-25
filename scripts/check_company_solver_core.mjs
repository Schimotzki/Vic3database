import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {
  DEFAULT_MAX_SOLVER_RESULTS,
  createCompanySolverModel,
  solveCompanyCombinations,
  solveCompanyCombinationsAsync,
  sortCompanySolutions,
  summarizeCompanyUsage,
} from "../site/app/company-solver-core.mjs";

const companies = [
  {
    key: "company_alpha",
    name: "Alpha",
    building_types: [{ key: "building_a" }],
    extension_building_types: [{ key: "building_b" }, { key: "building_c" }],
  },
  {
    key: "company_beta",
    name: "Beta",
    building_types: [{ key: "building_b" }],
    extension_building_types: [],
  },
  {
    key: "company_gamma",
    name: "Gamma",
    building_types: [{ key: "building_c" }],
    extension_building_types: [],
  },
  {
    key: "company_delta",
    name: "Delta",
    building_types: [{ key: "building_a" }, { key: "building_b" }],
    extension_building_types: [],
  },
  {
    key: "company_extra",
    name: "Extra",
    building_types: [{ key: "building_a" }, { key: "building_x" }],
    extension_building_types: [{ key: "building_b" }],
  },
];

const model = createCompanySolverModel(companies, ["building_a", "building_b"]);
const oneTarget = solveCompanyCombinations(model, { maxResults: 100 });

assert.equal(oneTarget.total, 5, "a+b has three one-company and two two-company minimal states");
assert.deepEqual(oneTarget.solutions.map((solution) => solution.companyKeys), [
  ["company_extra"],
  ["company_alpha"],
  ["company_delta"],
  ["company_beta", "company_extra"],
  ["company_alpha", "company_beta"],
], "one-company solutions are sorted by extra coverage then stable names");
assert.equal(oneTarget.solutions[0].selectedExtensions[0].key, "building_b");
assert.deepEqual(oneTarget.solutions[0].extraCoverageKeys, ["building_x"]);
assert.equal(Object.hasOwn(oneTarget.solutions[0], "companies"), false, "result rows must not duplicate complete company records");
assert.equal(Object.hasOwn(oneTarget.solutions[0], "companyStates"), false, "result rows keep only compact extension choices");
assert.equal(new Set(oneTarget.solutions.map((solution) => solution.companyKeys.join("|"))).size, oneTarget.total, "each company combination appears once");

assert.deepEqual(summarizeCompanyUsage([
  { companyKeys: ["company_a", "company_b"], companyNames: ["A", "B"] },
  { companyKeys: ["company_a", "company_c"], companyNames: ["A", "C"] },
  { companyKeys: ["company_b", "company_c"], companyNames: ["B", "C"] },
  { companyKeys: ["company_a", "company_b"], companyNames: ["A", "B"] },
]), [
  { companyKey: "company_a", count: 3 },
  { companyKey: "company_b", count: 3 },
  { companyKey: "company_c", count: 2 },
], "company usage counts each company once per solution and sorts by usage count");

const oneCompanyOnly = solveCompanyCombinations(model, { companyCount: 1, maxResults: 100 });
assert.ok(oneCompanyOnly.total > 0, "companyCount 1 keeps one-company solutions");
assert.ok(oneCompanyOnly.solutions.every((solution) => solution.companyKeys.length === 1), "companyCount 1 excludes larger combinations");
const twoCompanyOnly = solveCompanyCombinations(createCompanySolverModel([companies[1], companies[2]], ["building_b", "building_c"]), { companyCount: 2, maxResults: 100 });
assert.equal(twoCompanyOnly.total, 1);
assert.deepEqual(twoCompanyOnly.solutions[0].companyKeys, ["company_beta", "company_gamma"]);

const choiceOnly = solveCompanyCombinations(createCompanySolverModel([
  { key: "company_choice_only", name: "Choice only", building_types: [], extension_building_types: [{ key: "building_b" }, { key: "building_c" }] },
], ["building_b", "building_c"]), { maxResults: 100 });
assert.equal(choiceOnly.total, 0, "one company cannot select two options from one choice group");

const duplicateChoiceStates = solveCompanyCombinations(createCompanySolverModel([
  {
    key: "company_choice_provider",
    name: "Choice provider",
    building_types: [{ key: "building_a" }],
    extension_building_types: [{ key: "building_b" }, { key: "building_c" }],
  },
  {
    key: "company_fixed_provider",
    name: "Fixed provider",
    building_types: [{ key: "building_b" }, { key: "building_c" }],
    extension_building_types: [],
  },
], ["building_a", "building_b", "building_c"]), { maxResults: 100 });
assert.equal(duplicateChoiceStates.total, 1, "one company combination is emitted once even when several valid extension choices cover the same targets");
assert.deepEqual(duplicateChoiceStates.solutions[0].companyKeys, ["company_choice_provider", "company_fixed_provider"]);

const multiGroup = solveCompanyCombinations(createCompanySolverModel([
  {
    key: "company_multi_group",
    name: "Multi group",
    building_types: [],
    choice_groups: [
      { min: 0, max: 1, options: [{ key: "building_d" }, { key: "building_e" }] },
      { min: 0, max: 1, options: [{ key: "building_f" }, { key: "building_g" }] },
    ],
  },
], ["building_d", "building_f"]), { maxResults: 100 });
assert.equal(multiGroup.total, 1, "independent choice groups can each contribute one required building");
assert.deepEqual(multiGroup.solutions[0].selectedExtensionKeys, [["building_d", "building_f"]]);

const twoTargets = solveCompanyCombinations(createCompanySolverModel([companies[1], companies[2]], ["building_b", "building_c"]), { maxResults: 100 });
assert.equal(twoTargets.total, 1, "two fixed providers cover two targets");
assert.deepEqual(twoTargets.solutions[0].companyKeys, ["company_beta", "company_gamma"]);

const noSolution = solveCompanyCombinations(createCompanySolverModel(companies, ["building_missing"]), { maxResults: 100 });
assert.equal(noSolution.total, 0);
assert.deepEqual(noSolution.solutions, []);

const prestigeFiltered = solveCompanyCombinations(createCompanySolverModel([
  { key: "company_car", name: "Car", building_types: [{ key: "building_a" }], possible_prestige_goods: [{ key: "prestige_car_a" }] },
  { key: "company_tool", name: "Tool", building_types: [{ key: "building_a" }], possible_prestige_goods: [{ key: "prestige_tool" }] },
], ["building_a"]), { requiredPrestigeGroups: [["prestige_car_a", "prestige_car_b"]], maxResults: 100 });
assert.equal(prestigeFiltered.total, 1, "a prestige-good group accepts any selected prestige good in the same group");
assert.deepEqual(prestigeFiltered.solutions[0].companyKeys, ["company_car"]);

const prestigeNecessaryCompanies = [
  { key: "company_crystal", name: "Crystal", building_types: [{ key: "building_a" }], possible_prestige_goods: [{ key: "prestige_crystal" }] },
  { key: "company_complete", name: "Complete", building_types: [{ key: "building_a" }, { key: "building_b" }], possible_prestige_goods: [] },
  { key: "company_irrelevant_crystal", name: "Irrelevant crystal", building_types: [{ key: "building_x" }], possible_prestige_goods: [{ key: "prestige_crystal" }] },
];
const prestigeNecessaryModel = createCompanySolverModel(prestigeNecessaryCompanies, ["building_a", "building_b"]);
assert.deepEqual(prestigeNecessaryModel.companies.map((company) => company.key), ["company_crystal", "company_complete"], "companies without any target-building coverage are removed from the solver model");
const prestigeNecessary = solveCompanyCombinations(prestigeNecessaryModel, {
  companyCount: 2,
  requiredPrestigeGroups: [["prestige_crystal"]],
  maxResults: 100,
});
assert.equal(prestigeNecessary.total, 1, "a company required only by the prestige condition remains in the solution");
assert.deepEqual(prestigeNecessary.solutions[0].companyKeys, ["company_complete", "company_crystal"]);

assert.equal(DEFAULT_MAX_SOLVER_RESULTS, 5000, "default maxResults cap must be 5000");

const singleCoreContext = { globalThis: null, setTimeout };
singleCoreContext.globalThis = singleCoreContext;
vm.runInNewContext(fs.readFileSync(new URL("../site/app/company-solver-core.js", import.meta.url), "utf8"), singleCoreContext);
const singleCoreApi = singleCoreContext.COMPANY_SOLVER_CORE;

const fallbackModel = singleCoreApi.createCompanySolverModel([
  { key: "company_crystal", name: "Crystal", building_types: [{ key: "building_glassworks" }], possible_prestige_goods: [{ key: "prestige_crystal" }] },
], ["building_glassworks"]);
const fallbackPrestige = singleCoreApi.solveCompanyCombinations(fallbackModel, {
  companyCount: 1,
  requiredPrestigeGroups: [["prestige_crystal"]],
  maxResults: 100,
});
assert.equal(fallbackPrestige.total, 1, "the unified core preserves company prestige goods");
assert.deepEqual([...fallbackPrestige.solutions[0].companyKeys], ["company_crystal"]);

const fallbackPrestigeNecessaryModel = singleCoreApi.createCompanySolverModel(prestigeNecessaryCompanies, ["building_a", "building_b"]);
const fallbackPrestigeNecessary = await singleCoreApi.solveCompanyCombinationsAsync(fallbackPrestigeNecessaryModel, {
  companyCount: 2,
  requiredPrestigeGroups: [["prestige_crystal"]],
  maxResults: 100,
});
assert.equal(fallbackPrestigeNecessary.total, 1, "asynchronous search prioritizes a required prestige provider before complete building coverage");
assert.deepEqual([...fallbackPrestigeNecessary.solutions[0].companyKeys], ["company_complete", "company_crystal"]);

// Required company (even with 0 target coverage) and excluded company checks
const constraintCompanies = [
  ...companies,
  { key: "company_pinned_zero", name: "Pinned Zero", building_types: [{ key: "building_unrelated" }], extension_building_types: [] },
];
const pinnedModel = createCompanySolverModel(constraintCompanies, ["building_a", "building_b"], {
  requiredCompanyKeys: ["company_pinned_zero"],
  excludedCompanyKeys: ["company_extra"],
});
const pinnedRes = solveCompanyCombinations(pinnedModel, {
  companyCount: 2,
  requiredCompanyKeys: ["company_pinned_zero"],
  maxResults: 100,
});
assert.ok(pinnedRes.total >= 1, "required zero-coverage company stays in solution without being pruned as redundant");
assert.ok(pinnedRes.solutions.every((s) => s.companyKeys.includes("company_pinned_zero") && !s.companyKeys.includes("company_extra")));

const pinnedAsyncRes = await solveCompanyCombinationsAsync(pinnedModel, {
  companyCount: 2,
  requiredCompanyKeys: ["company_pinned_zero"],
  maxResults: 100,
});
assert.deepEqual(
  pinnedAsyncRes.solutions.map((s) => s.companyKeys),
  pinnedRes.solutions.map((s) => s.companyKeys),
  "sync and async solvers produce identical results with constraints",
);

const missingPinned = solveCompanyCombinations(createCompanySolverModel(constraintCompanies, ["building_a"], {
  requiredCompanyKeys: ["company_extra"],
  excludedCompanyKeys: ["company_extra"],
}), { requiredCompanyKeys: ["company_extra"] });
assert.equal(missingPinned.total, 0, "excluding a required company yields 0 solutions");

const truncatedRes = solveCompanyCombinations(model, { maxResults: 2 });
assert.equal(truncatedRes.total, 2);
assert.equal(truncatedRes.truncated, true, "exceeding maxResults marks truncated=true");
assert.equal(oneTarget.truncated, false, "within maxResults marks truncated=false");

const sortTestSolutions = [
  { companyKeys: ["c_gen"], companyNames: ["Gen"], selectedExtensionKeys: [["b1"]], extraCoverageKeys: ["x1", "x2"] },
  { companyKeys: ["c_spec"], companyNames: ["Spec"], selectedExtensionKeys: [[]], extraCoverageKeys: [] },
  { companyKeys: ["c_free"], companyNames: ["Free"], selectedExtensionKeys: [[]], extraCoverageKeys: ["x1"] },
];
const sortMeta = new Map([
  ["c_gen", { _hasRestriction: true, _prestigeKeys: ["prestige_good_generic_tools"], _specialPrestigeKeys: [] }],
  ["c_spec", { _hasRestriction: true, _prestigeKeys: ["prestige_good_krupp_guns"], _specialPrestigeKeys: ["prestige_good_krupp_guns"] }],
  ["c_free", { _hasRestriction: false, _prestigeKeys: [], _specialPrestigeKeys: [] }],
]);
assert.deepEqual(
  sortCompanySolutions(sortTestSolutions, "prestige", sortMeta).map((s) => s.companyKeys[0]),
  ["c_spec", "c_gen", "c_free"],
  "prestige sort prioritizes special prestige goods then total prestige goods",
);
assert.deepEqual(
  sortCompanySolutions(sortTestSolutions, "unrestricted", sortMeta).map((s) => s.companyKeys[0]),
  ["c_free", "c_gen", "c_spec"],
  "unrestricted sort places zero-restriction combinations first",
);
assert.deepEqual(
  sortCompanySolutions(sortTestSolutions, "no_extension", sortMeta).map((s) => s.companyKeys[0]),
  ["c_free", "c_spec", "c_gen"],
  "no_extension sort places combinations using fewer extensions first",
);

const incSortSolutions = [
  { companyKeys: ["c_slow"], companyNames: ["Slow"], selectedExtensionKeys: [[]], extraCoverageKeys: [] },
  { companyKeys: ["c_mid"], companyNames: ["Mid"], selectedExtensionKeys: [[]], extraCoverageKeys: [] },
  { companyKeys: ["c_fast"], companyNames: ["Fast"], selectedExtensionKeys: [[]], extraCoverageKeys: [] },
  { companyKeys: ["c_none"], companyNames: ["None"], selectedExtensionKeys: [[]], extraCoverageKeys: [] },
  { companyKeys: ["c_fast", "c_none"], companyNames: ["Fast", "None"], selectedExtensionKeys: [[], []], extraCoverageKeys: [] },
  { companyKeys: ["c_fast", "c_fast2"], companyNames: ["Fast", "Fast2"], selectedExtensionKeys: [[], []], extraCoverageKeys: [] },
];
const incSortMeta = new Map([
  ["c_none", { _requiresStateIncorporation: false, _incorporationYears: 0 }],
  ["c_fast", { _requiresStateIncorporation: true, _incorporationYears: 2 }],
  ["c_fast2", { _requiresStateIncorporation: true, _incorporationYears: 2 }],
  ["c_mid", { _requiresStateIncorporation: true, _incorporationYears: 10 }],
  ["c_slow", { _requiresStateIncorporation: true, _incorporationYears: 25 }],
]);
assert.deepEqual(
  sortCompanySolutions(incSortSolutions, "incorporation", incSortMeta).map((s) => s.companyKeys.join("+")),
  ["c_none", "c_fast", "c_mid", "c_slow", "c_fast+c_none", "c_fast+c_fast2"],
  "incorporation sort ranks 0 < 2 < 10 < 25 and uses total incorporation years as tie-breaker",
);
const incNullMeta = new Map([
  ["c_none", { _requiresStateIncorporation: false, _incorporationYears: 0 }],
  ["c_fast", { _requiresStateIncorporation: true, _incorporationYears: null }],
]);
assert.deepEqual(
  sortCompanySolutions(incSortSolutions.slice(2, 4), "incorporation", incNullMeta).map((s) => s.companyKeys[0]),
  ["c_none", "c_fast"],
  "incorporation sort without selected country puts zero-incorporation solutions before null-year state-specific ones",
);

const dupExtCompanies = [
  {
    key: "company_dup_a",
    name: "Dup A",
    building_types: [{ key: "building_a" }],
    extension_building_types: [{ key: "building_b" }],
  },
  {
    key: "company_dup_b",
    name: "Dup B",
    building_types: [{ key: "building_b" }, { key: "building_c" }],
    extension_building_types: [],
  },
];
const dupExtModel = createCompanySolverModel(dupExtCompanies, ["building_a", "building_b", "building_c"]);
const dupExtSync = solveCompanyCombinations(dupExtModel, { maxResults: 100 });
assert.equal(dupExtSync.total, 1);
assert.deepEqual(dupExtSync.solutions[0].companyKeys, ["company_dup_a", "company_dup_b"]);
assert.deepEqual(
  dupExtSync.solutions[0].selectedExtensionKeys,
  [[], []],
  "duplicate company combination retains the variant with fewer used extensions",
);
const dupExtAsync = await solveCompanyCombinationsAsync(dupExtModel, { maxResults: 100 });
assert.deepEqual(
  dupExtAsync.solutions[0].selectedExtensionKeys,
  [[], []],
  "async solver also retains the duplicate combination with fewer used extensions",
);

const incUnknownRankSolutions = [
  { companyKeys: ["c_unknown"], companyNames: ["Unknown"], selectedExtensionKeys: [[]], extraCoverageKeys: [] },
  { companyKeys: ["c_slow"], companyNames: ["Slow"], selectedExtensionKeys: [[]], extraCoverageKeys: [] },
  { companyKeys: ["c_fast"], companyNames: ["Fast"], selectedExtensionKeys: [[]], extraCoverageKeys: [] },
  { companyKeys: ["c_none"], companyNames: ["None"], selectedExtensionKeys: [[]], extraCoverageKeys: [] },
  { companyKeys: ["c_unknown", "c_unknown2"], companyNames: ["Unknown", "Unknown2"], selectedExtensionKeys: [[], []], extraCoverageKeys: [] },
  { companyKeys: ["c_unknown", "c_none"], companyNames: ["Unknown", "None"], selectedExtensionKeys: [[], []], extraCoverageKeys: [] },
];
const incUnknownRankMeta = new Map([
  ["c_none", { _requiresStateIncorporation: false, _incorporationYears: 0 }],
  ["c_fast", { _requiresStateIncorporation: true, _incorporationYears: 2 }],
  ["c_slow", { _requiresStateIncorporation: true, _incorporationYears: 25 }],
  ["c_unknown", { _requiresStateIncorporation: true, _incorporationYears: null }],
  ["c_unknown2", { _requiresStateIncorporation: true, _incorporationYears: null }],
]);
assert.deepEqual(
  sortCompanySolutions(incUnknownRankSolutions, "incorporation", incUnknownRankMeta).map((s) => s.companyKeys.join("+")),
  ["c_none", "c_fast", "c_slow", "c_unknown", "c_unknown+c_none", "c_unknown+c_unknown2"],
  "incorporation sort ranks known years (0 < 2 < 25) before unknown-year state-specific solutions",
);

console.log("company solver core checks passed");
