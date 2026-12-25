import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const api = require("./company-solver-core.js");

export const DEFAULT_MAX_SOLVER_RESULTS = api.DEFAULT_MAX_SOLVER_RESULTS;
export const createCompanySolverModel = api.createCompanySolverModel;
export const solveCompanyCombinations = api.solveCompanyCombinations;
export const solveCompanyCombinationsAsync = api.solveCompanyCombinationsAsync;
export const sortCompanySolutions = api.sortCompanySolutions;
export const summarizeCompanyUsage = api.summarizeCompanyUsage;
