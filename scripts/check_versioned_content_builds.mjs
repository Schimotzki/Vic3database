import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const version = "1.13.11";
const database = path.join(root, "database", `vic3_${version}`);
const site = path.join(root, "site", "versions", version);

const beforeBuildIndex = readGlobal(path.join(site, "data-index.js"), "VIC3_DATA_INDEX");
assert(beforeBuildIndex.chunks?.event, "versioned event chunk is not registered before rebuilding");
assert(beforeBuildIndex.chunks?.content, "versioned shared content chunk is not registered before rebuilding");
assert(beforeBuildIndex.locales?.chunks?.["zh-Hans"]?.event, "versioned Chinese event locale is not registered before rebuilding");
assert(beforeBuildIndex.locales?.chunks?.en?.event, "versioned English event locale is not registered before rebuilding");
assert(beforeBuildIndex.locales?.content, "versioned shared content locale metadata is not registered before rebuilding");

const result = spawnSync(process.execPath, [
  path.join(root, "scripts", "build_vanilla_content_site_data.mjs"),
  "--version", version,
  "--database", database,
  "--site", site,
], { cwd: root, encoding: "utf8" });

assert.equal(result.status, 0, `versioned content build failed:\n${result.stdout}\n${result.stderr}`);
assert(fs.existsSync(path.join(site, "data-events.js")), "versioned event chunk is missing");
assert(fs.existsSync(path.join(site, "data-content.js")), "versioned shared content chunk is missing");
assert(fs.existsSync(path.join(site, "locale-events.zh-Hans.js")), "versioned Chinese event locale is missing");
assert(fs.existsSync(path.join(site, "locale-events.en.js")), "versioned English event locale is missing");

const afterBuildIndex = readGlobal(path.join(site, "data-index.js"), "VIC3_DATA_INDEX");
assert(afterBuildIndex.chunks.content.counts.journalEntries > 0, "versioned journal entries are empty");
assert(afterBuildIndex.chunks.content.counts.decisions > 0, "versioned decisions are empty");
for (const file of fs.readdirSync(site).filter((name) => name.startsWith("data-") && name.endsWith(".js"))) {
  const source = fs.readFileSync(path.join(site, file), "utf8");
  assert.doesNotMatch(source, /vc_change_kind|vc_change_fields/, `original version data must not contain Victorian Century change fields: ${file}`);
}
const searchIndex = readGlobal(path.join(site, "search-index.js"), "VIC3_SEARCH_INDEX");
assert(searchIndex.entries.some((entry) => entry.kind === "journal" && entry.key === "je_abolish_monarchy"), "versioned journal search entries are missing");
assert(searchIndex.entries.some((entry) => entry.kind === "decision" && entry.key === "revive_olympic_games_decision"), "versioned decision search entries are missing");

console.log(JSON.stringify({ versioned_content_builds: "ok", version }, null, 2));

function readGlobal(file, name) {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(file, "utf8"), sandbox, { filename: file });
  return sandbox.window[name];
}
