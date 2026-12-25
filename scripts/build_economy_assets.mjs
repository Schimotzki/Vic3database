import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const args = parseArgs(process.argv.slice(2));
const databaseDir = path.resolve(args.database || path.join(root, "database", "vic3_1.13.9"));
const siteRoot = path.resolve(args.site || path.join(root, "site"));
const python = args.python || process.env.PYTHON || "python";
const index = readJson(path.join(databaseDir, "index.json"));
const sourceRoots = [
  { kind: "mod", root: index.source_paths?.mod_data },
  { kind: "game", root: index.source_paths?.game_data },
].filter((item) => item.root).map((item) => ({ ...item, root: path.resolve(item.root) }));
if (!sourceRoots.length || !sourceRoots.some((item) => fs.statSync(item.root, { throwIfNoEntry: false })?.isDirectory())) {
  throw new Error("Economy database does not declare an accessible game or mod source directory");
}

const collections = [
  ["buildings", "buildings"],
  ["goods", "goods"],
  ["prestige_goods", "prestige-goods"],
  ["production_method_groups", "production-methods"],
  ["production_methods", "production-methods"],
  ["combat_unit_types", "combat-units"],
  ["ship_types", "ship-types"],
  ["ship_groups", "ship-groups"],
  ["ship_modification_slots", "ship-modifications"],
  ["ship_modifications", "ship-modifications"],
  ["mobilization_options", "mobilization-options"],
  ["diplomatic_actions", "diplomatic-actions"],
  ["treaty_articles", "treaty-articles"],
  ["parties", "political-parties"],
];
const entries = [];
const seenTargets = new Set();
for (const [fileKey, category] of collections) {
  if (!index.files?.[fileKey]) continue;
  const rows = readJson(path.join(databaseDir, index.files[fileKey]));
  for (const row of rows) {
    if (!row?.icon?.source) continue;
    const target = row.icon.site_path ? normalizeRelative(row.icon.site_path) : `assets/${category}/${row.key}.webp`;
    if (seenTargets.has(target)) continue;
    seenTargets.add(target);
    const resolved = resolveIconSource(row.icon.source);
    const stemKey = path.basename(target, path.extname(target));
    entries.push({
      key: stemKey,
      source: resolved.source,
      destination: path.join(siteRoot, ...target.split("/")),
      category,
      public: {
        category,
        key: stemKey,
        source_kind: resolved.source_kind,
        source: normalizeRelative(row.icon.source),
        target,
      },
    });
  }
}

const productionMethods = readJson(path.join(databaseDir, index.files?.production_methods || ""));
for (const key of workforcePopKeys(productionMethods)) {
  const relative = `gfx/interface/icons/pops_icons/${key}.dds`;
  const resolved = resolveIconSource(relative);
  entries.push({
    key,
    source: resolved.source,
    destination: path.join(siteRoot, "assets", "pops", `${key}.webp`),
    category: "pops",
    public: {
      category: "pops",
      key,
      source_kind: resolved.source_kind,
      source: relative,
      target: `assets/pops/${key}.webp`,
    },
  });
}

if (index.files?.combat_unit_types) {
  const combatUnits = readJson(path.join(databaseDir, index.files.combat_unit_types));
  for (const unit of combatUnits) {
    for (const imgItem of unit?.combat_unit_images || []) {
      const target = imgItem?.site_path ? normalizeRelative(imgItem.site_path) : "";
      const sourceRel = imgItem?.texture ? normalizeRelative(imgItem.texture) : "";
      if (!target || !sourceRel || seenTargets.has(target)) continue;
      seenTargets.add(target);
      const resolved = resolveIconSource(sourceRel);
      const stemKey = path.basename(target, path.extname(target));
      entries.push({
        key: stemKey,
        source: resolved.source,
        destination: path.join(siteRoot, ...target.split("/")),
        category: "combat-unit-variants",
        public: {
          category: "combat-unit-variants",
          key: stemKey,
          source_kind: resolved.source_kind,
          source: sourceRel,
          target,
        },
      });
    }
  }
}

const MILITARY_STAT_ICONS = [
  "gfx/interface/icons/military_icons/offense.dds",
  "gfx/interface/icons/military_icons/defense.dds",
  "gfx/interface/icons/military_icons/manpower.dds",
  "gfx/interface/icons/military_icons/morale.dds",
  "gfx/interface/icons/military_icons/overseas_supply.dds",
  "gfx/interface/icons/military_icons/navy_icons/hull_healthpoints_navy.dds",
  "gfx/interface/icons/military_icons/navy_icons/armor_navy.dds",
  "gfx/interface/icons/military_icons/navy_icons/hull_damage_navy.dds",
  "gfx/interface/icons/military_icons/navy_icons/crew_damage_navy.dds",
  "gfx/interface/icons/military_icons/navy_icons/speed_navy.dds",
  "gfx/interface/icons/military_icons/navy_icons/total_crew_navy.dds",
  "gfx/interface/icons/military_icons/navy_icons/accuracy.dds",
  "gfx/interface/icons/military_icons/navy_icons/critical_chance_navy.dds",
  "gfx/interface/icons/military_icons/navy_icons/critical_damage_navy.dds",
  "gfx/interface/icons/military_icons/navy_icons/readiness_gain.dds",
  "gfx/interface/icons/military_icons/navy_icons/screening.dds",
  "gfx/interface/icons/military_icons/navy_icons/vulnerability.dds",
  "gfx/interface/icons/military_icons/navy_icons/detection_navy.dds",
  "gfx/interface/icons/military_icons/navy_icons/visibility.dds",
  "gfx/interface/icons/military_icons/navy_icons/blockade_strength_navy.dds",
  "gfx/interface/icons/military_icons/navy_icons/supplies_navy.dds",
  "gfx/interface/icons/military_icons/navy_icons/carry_capacity_navy.dds",
  "gfx/interface/icons/military_icons/navy_icons/marine_capacity.dds",
  "gfx/interface/icons/military_icons/navy_icons/flagship.dds",
  "gfx/interface/icons/commander_order_icons/project_power.dds",
  "gfx/interface/icons/state_status_icons/ship_construction.dds",
];
for (const sourceRel of MILITARY_STAT_ICONS) {
  const stemKey = path.basename(sourceRel, path.extname(sourceRel));
  const target = `assets/military-stats/${stemKey}.webp`;
  if (seenTargets.has(target)) continue;
  seenTargets.add(target);
  const resolved = resolveIconSource(sourceRel);
  entries.push({
    key: stemKey,
    source: resolved.source,
    destination: path.join(siteRoot, ...target.split("/")),
    category: "military-stats",
    public: {
      category: "military-stats",
      key: stemKey,
      source_kind: resolved.source_kind,
      source: sourceRel,
      target,
    },
  });
}

const uniqueDestinations = new Set();
for (const entry of entries) {
  if (uniqueDestinations.has(entry.destination)) throw new Error(`Duplicate economy asset destination: ${entry.destination}`);
  uniqueDestinations.add(entry.destination);
}

const requestedCategory = args.category;
const categoryEntries = requestedCategory ? entries.filter((entry) => entry.category === requestedCategory) : entries;
if (requestedCategory && !categoryEntries.length) throw new Error(`Unknown or empty asset category: ${requestedCategory}`);
const pendingEntries = args.missing ? categoryEntries.filter((entry) => !fs.statSync(entry.destination, { throwIfNoEntry: false })?.isFile()) : categoryEntries;
const selectedEntries = args.limit ? pendingEntries.slice(0, args.limit) : pendingEntries;
const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "vic3-economy-assets-"));
const manifestFile = path.join(temporaryDirectory, "manifest.json");
try {
  fs.writeFileSync(manifestFile, JSON.stringify(selectedEntries), "utf8");
  convertIcons(manifestFile, python);
  assertOutputs(selectedEntries);
  writePublicManifest(entries);
  const counts = selectedEntries.reduce((out, entry) => {
    out[entry.category] = (out[entry.category] || 0) + 1;
    return out;
  }, {});
  const bytes = selectedEntries.reduce((total, entry) => total + fs.statSync(entry.destination).size, 0);
  console.log(JSON.stringify({ economy_assets: "ok", counts, bytes }, null, 2));
} finally {
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
}

function resolveIconSource(relative) {
  const parts = normalizeRelative(relative).split("/");
  for (const item of sourceRoots) {
    const source = path.join(item.root, ...parts);
    if (fs.statSync(source, { throwIfNoEntry: false })?.isFile()) return { source, source_kind: item.kind };
  }
  throw new Error(`Missing economy icon source: ${relative}`);
}

function normalizeRelative(value) {
  return String(value || "").replaceAll("\\", "/").replace(/^\/+/, "");
}

function writePublicManifest(rows) {
  const assets = rows.map((row) => row.public).sort((left, right) => left.category.localeCompare(right.category) || left.key.localeCompare(right.key));
  const file = path.join(siteRoot, "assets", "economy-assets.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ schema_version: 1, assets }, null, 2)}\n`, "utf8");
}

function parseArgs(values) {
  const parsed = { database: "", site: "", python: "", category: "", missing: false, limit: 0 };
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (value === "--missing") {
      parsed.missing = true;
      continue;
    }
    if (["--database", "--site", "--python", "--category"].includes(value)) {
      const key = value.slice(2).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      parsed[key] = values[index + 1] || "";
      if (!parsed[key]) throw new Error(`Missing value for ${value}`);
      index += 1;
    } else if (value === "--limit") {
      parsed.limit = Number(values[index + 1] || "");
      if (!Number.isInteger(parsed.limit) || parsed.limit < 1) throw new Error("--limit must be a positive integer");
      index += 1;
    } else if (value === "--help" || value === "-h") {
      console.log("Usage: node scripts/build_economy_assets.mjs [--database <dir>] [--site <dir>] [--python <command>] [--category <name>] [--missing] [--limit <count>]");
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${value}`);
    }
  }
  return parsed;
}

function convertIcons(manifestFile, pythonCommand) {
  const script = [
    "import json, sys",
    "from pathlib import Path",
    "from PIL import Image",
    "entries = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))",
    "for entry in entries:",
    "    source = Path(entry['source'])",
    "    destination = Path(entry['destination'])",
    "    destination.parent.mkdir(parents=True, exist_ok=True)",
    "    with Image.open(source) as image:",
    "        image.convert('RGBA').save(destination, 'WEBP', quality=85, method=2)",
  ].join("\n");
  const result = spawnSync(pythonCommand, ["-c", script, manifestFile], { encoding: "utf8", shell: false });
  if (result.error || result.status !== 0) {
    throw new Error(`Unable to convert economy icons using ${pythonCommand}: ${result.error?.message || result.stderr || result.stdout}`.trim());
  }
}

function assertOutputs(rows) {
  for (const row of rows) {
    if (!fs.statSync(row.destination, { throwIfNoEntry: false })?.isFile()) throw new Error(`Missing converted economy icon: ${row.destination}`);
  }
}

function workforcePopKeys(methods) {
  return [...new Set((methods || []).flatMap((method) => method.effects || []).map((effect) => (
    String(effect?.key || "").match(/^building_employment_(.+)_add$/)?.[1] || ""
  )).filter(Boolean))].sort();
}

function readJson(file) {
  if (!file) throw new Error("Missing economy database file path");
  return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
}
