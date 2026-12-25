import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { applyDefaultFlagPolicy, assertUniqueTags, metadataForVariant, readFlagDefinitions } from "./lib/country_flag_policy.mjs";

const [version, batchRoot, pngRoot, ...options] = process.argv.slice(2);
const args = {};
for (let index = 0; index < options.length; index += 2) {
  const option = options[index];
  if (!["--out-dir", "--countries", "--base-flags"].includes(option) || !options[index + 1]) throw new Error(`Invalid option: ${option}`);
  args[option] = options[index + 1];
}
if (!/^\d+\.\d+\.\d+$/.test(version || "") || !batchRoot || !pngRoot) {
  throw new Error("Usage: node scripts/build_version_flag_overlay.mjs <version> <batch-dir> <png-dir> [--out-dir DIR] [--countries JSON] [--base-flags JS]");
}
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const versionDir = args["--out-dir"] || path.join("site", "versions", version);
const countriesFile = args["--countries"] || path.join("database", `vic3_${version}`, "countries.json");
const countries = read(countriesFile);
if (!Array.isArray(countries) || !countries.length) throw new Error(`No version countries: ${countriesFile}`);
assertUniqueTags(countries, countriesFile);
const countryTags = new Set(countries.map((country) => country.tag));
// Reuse only this version's existing mapping unless a baseline is explicitly
// supplied. A missing historical baseline must never fall through to latest.
const baseFile = args["--base-flags"] || path.join("site", "versions", version, "country-flags.js");
const context = { window: {} };
vm.runInNewContext(fs.readFileSync(baseFile, "utf8"), context, { filename: baseFile });
const baseline = context.window.VIC3_VERSION_COUNTRY_FLAGS || context.window.VIC3_COUNTRY_FLAGS;
if (!baseline || typeof baseline !== "object") throw new Error(`No flag baseline: ${baseFile}`);
const payload = Object.fromEntries(Object.entries(baseline).filter(([tag]) => countryTags.has(tag)));
const manifest = read(path.join(batchRoot, "manifest.json"));
assertUniqueTags(manifest.tags, "Flag manifest");
const copies = [];
for (const entry of manifest.tags) {
  if (!countryTags.has(entry.tag)) throw new Error(`Flag country absent from ${version}: ${entry.tag}`);
  if (entry.missingAssetReferences) throw new Error(`Missing textures: ${entry.tag}`);
  const record = read(path.join(batchRoot, entry.file));
  if (record.tag !== entry.tag) throw new Error(`Manifest/record tag mismatch: ${entry.tag}/${record.tag}`);
  const definitions = readFlagDefinitions(record);
  const variants = applyDefaultFlagPolicy(record.tag, record.variants.map((variant) => {
    const metadata = metadataForVariant(definitions, variant.key);
    const exportKey = variant.exportKey || variant.key;
    const fileName = `${exportKey.replace(/[<>:"/\\|?*]/g, "_")}.png`;
    const source = path.join(pngRoot, record.tag, fileName);
    if (!fs.existsSync(source)) throw new Error(`Missing flag PNG: ${source}`);
    copies.push({ source, target: path.join(versionDir, "flags", record.tag, fileName) });
    return {
      key: variant.key, exportKey, image: `versions/${version}/flags/${record.tag}/${fileName}`,
      ...metadata,
      triggerSummary: metadata.triggerRaw ? "条件旗帜" : "无条件候选",
    };
  }));
  payload[record.tag] = {
    ...baseline[record.tag],
    tag: record.tag, name: baseline[record.tag]?.name || record.tag,
    source: record.source || baseline[record.tag]?.source || (record.sourceFiles || []).join("; "),
    assetDir: `versions/${version}/flags/${record.tag}`, variants,
  };
}
for (const tag of countryTags) {
  if (!payload[tag]?.variants?.length) throw new Error(`Missing flag coverage for ${version}/${tag}`);
}
// Validate the entire plan before writing, including sanitized filename collisions.
const targets = copies.map((copy) => copy.target.toLowerCase());
if (new Set(targets).size !== targets.length) throw new Error("Duplicate output flag filename");
for (const { source, target } of copies) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
}
fs.mkdirSync(versionDir, { recursive: true });
fs.writeFileSync(path.join(versionDir, "country-flags.js"), `window.VIC3_VERSION_COUNTRY_FLAGS = ${JSON.stringify(payload)};\n`);
console.log(JSON.stringify({ version_flags: "ok", countries: countryTags.size, updatedCountries: manifest.tags.length, images: copies.length }));
