/**
 * Verifies the lazy-loaded `/loc` localization lookup dataset under `site/app/loc-lookup/`
 * and optionally prints a `deploy_release.sh`-compatible relative file list (`--print-release-list`).
 *
 * Usage:
 *   node scripts/check_loc_lookup_bundle.mjs
 *   node scripts/check_loc_lookup_bundle.mjs --print-release-list
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LOCALE_LIST } from "./lib/locales-config.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const outDir = path.join(repoRoot, "site", "app", "loc-lookup");
const printList = process.argv.includes("--print-release-list");

const expectedFiles = [
  "loc-lookup.meta.json",
  ...LOCALE_LIST.map((l) => `loc-lookup.${l.code}.json`),
  "loc-lookup.vc-overrides.zh-Hans.json",
  "loc-lookup.vc-overrides.zh-Hant.json",
  "loc-lookup.vc-overrides.en.json",
];

const failures = [];
let meta = null;
let totalBytes = 0;

for (const name of expectedFiles) {
  const full = path.join(outDir, name);
  if (!fs.existsSync(full)) {
    failures.push(`missing file: site/app/loc-lookup/${name} (run: node scripts/build_loc_lookup_index.mjs)`);
    continue;
  }
  const stat = fs.statSync(full);
  totalBytes += stat.size;
  if (stat.size < 2) {
    failures.push(`empty file: site/app/loc-lookup/${name}`);
    continue;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(full, "utf8"));
    if (name === "loc-lookup.meta.json") {
      meta = parsed;
      if (!Array.isArray(parsed.entries) || parsed.entries.length < 10000) {
        failures.push(`meta.entries unexpectedly small: ${parsed.entries?.length ?? 0}`);
      }
      if (parsed.totalKeys !== parsed.entries?.length) {
        failures.push(`meta.totalKeys (${parsed.totalKeys}) !== meta.entries.length (${parsed.entries?.length})`);
      }
    } else if (name === "loc-lookup.zh-Hans.json" || name === "loc-lookup.en.json") {
      const cnt = Object.keys(parsed).length;
      if (cnt < 10000) {
        failures.push(`${name} key count unexpectedly small: ${cnt}`);
      }
    }
  } catch (err) {
    failures.push(`invalid JSON in site/app/loc-lookup/${name}: ${err.message}`);
  }
}

if (failures.length > 0) {
  for (const f of failures) console.error(`[check_loc_lookup_bundle] ${f}`);
  process.exit(1);
}

if (printList) {
  for (const name of expectedFiles) {
    console.log(`app/loc-lookup/${name}`);
  }
} else {
  console.log(
    JSON.stringify(
      {
        check_loc_lookup_bundle: "ok",
        files: expectedFiles.length,
        totalSizeMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
        totalKeys: meta?.totalKeys || 0,
        vanillaKeys: meta?.vanillaKeys || 0,
        vcAddedKeys: meta?.vcAddedKeys || 0,
        vcOverrideKeys: meta?.vcOverrideKeys || 0,
        raTraitKeys: meta?.raTraitKeys || 0,
        trrrAddedKeys: meta?.trrrAddedKeys || 0,
      },
      null,
      2,
    ),
  );
}
