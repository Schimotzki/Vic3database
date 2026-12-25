import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

export function syncMissingCountryFlags(targetSite, sourceSite, version = "1.15.3") {
  const targetFlagsFile = path.join(targetSite, "assets", "flags", "country-flags.js");
  const versionFlagsFile = path.join(sourceSite, "versions", version, "country-flags.js");
  const targetFlags = readGlobal(targetFlagsFile, "VIC3_COUNTRY_FLAGS");
  const versionFlags = readGlobal(versionFlagsFile, "VIC3_VERSION_COUNTRY_FLAGS");
  const supplementFile = path.join(targetSite, "assets", "victorian-century-flags.js");
  const supplementFlags = fs.existsSync(supplementFile)
    ? readGlobal(supplementFile, "VIC3_COUNTRY_FLAGS", [targetFlagsFile]) : {};
  const countryTags = new Set();
  for (let number = 1; number <= 4; number += 1) {
    const file = path.join(targetSite, `data-countries-${number}.js`);
    if (!fs.existsSync(file)) continue;
    const chunk = readGlobal(file, "VIC3_DATA_CHUNK");
    for (const country of chunk.countries || []) countryTags.add(country.tag);
  }

  const missing = [...countryTags].filter((tag) => !targetFlags[tag] && !supplementFlags[tag]);
  const unresolved = missing.filter((tag) => !versionFlags[tag]);
  if (unresolved.length) throw new Error(`No ${version} flag data for: ${unresolved.join(", ")}`);

  const supplement = {};
  for (const tag of missing) {
    const entry = structuredClone(versionFlags[tag]);
    entry.assetDir = `assets/flags/${tag}`;
    for (const variant of entry.variants || []) {
      const sourceImage = path.join(sourceSite, variant.image);
      const fileName = path.basename(variant.image);
      const targetImage = path.join(targetSite, "assets", "flags", tag, fileName);
      if (!fs.existsSync(sourceImage)) throw new Error(`Missing source flag image: ${sourceImage}`);
      fs.mkdirSync(path.dirname(targetImage), { recursive: true });
      fs.copyFileSync(sourceImage, targetImage);
      variant.image = `assets/flags/${tag}/${fileName}`;
    }
    supplement[tag] = entry;
  }
  if (missing.length) {
    fs.appendFileSync(targetFlagsFile,
      `\n/* Additional ${version} country flags for this dataset. */\nObject.assign(window.VIC3_COUNTRY_FLAGS, ${JSON.stringify(supplement)});\n`, "utf8");
  }
  return { countries: countryTags.size, added: missing, images: Object.values(supplement).reduce((n, entry) => n + entry.variants.length, 0) };
}

function readGlobal(file, key, preload = []) {
  const context = { window: {} };
  for (const source of preload) vm.runInNewContext(fs.readFileSync(source, "utf8"), context, { filename: source });
  vm.runInNewContext(fs.readFileSync(file, "utf8"), context, { filename: file });
  return context.window[key] || {};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [target, source, version] = process.argv.slice(2);
  if (!target || !source) throw new Error("Usage: node scripts/sync_missing_country_flags.mjs <target-site> <source-site> [version]");
  console.log(JSON.stringify(syncMissingCountryFlags(path.resolve(target), path.resolve(source), version), null, 2));
}
