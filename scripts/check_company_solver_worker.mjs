import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const worker = fs.readFileSync(path.join(root, "site/app/company-solver-worker.js"), "utf8");
assert.match(worker, /importScripts\(\s*["']\.\/company-solver-core\.js\?v=[^"']+["']\s*\)/);
for (const type of ["run", "page", "sort", "cancel", "progress", "complete"]) assert.match(worker, new RegExp(`["']${type}["']`));
assert.match(worker, /sortCompanySolutions/);
assert.match(worker, /PAGE_SIZE\s*=\s*20/);
assert.match(worker, /companyCount/);
assert.match(worker, /companyCount:\s*message\.companyCount/);
assert.match(worker, /requiredCompanyKeys:\s*message\.requiredCompanyKeys\s*\|\|\s*\[\]/);
assert.match(worker, /excludedCompanyKeys:\s*message\.excludedCompanyKeys\s*\|\|\s*\[\]/);
assert.match(worker, /requiredPrestigeGroups:\s*message\.requiredPrestigeGroups\s*\|\|\s*\[\]/);
assert.match(worker, /truncated:\s*Boolean\(result\.truncated\)/);
console.log("company solver worker checks passed");
