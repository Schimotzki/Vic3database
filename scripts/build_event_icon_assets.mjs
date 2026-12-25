import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const args = parseArgs(process.argv.slice(2));
const version = args.version || "1.15.3";
const databaseDir = path.resolve(args.database || path.join(root, "database", `vic3_${version}`));
const siteRoot = path.resolve(args.site || path.join(root, "site"));
const index = readJson(path.join(databaseDir, "index.json"));
const sourceRoots = [index.source_paths?.mod_data, index.source_paths?.game_data]
  .filter(Boolean)
  .map((item) => path.resolve(item))
  .filter((item) => fs.statSync(item, { throwIfNoEntry: false })?.isDirectory());
if (!sourceRoots.length) throw new Error("Victoria 3 game or mod data is unavailable");

const collections = [
  ["events", "events.json"],
  ["journals", "journal_entries.json"],
];
const entries = new Map();
for (const [kind, file] of collections) {
  for (const row of readJson(path.join(databaseDir, file))) {
    const source = normalize(row.icon);
    if (!source) continue;
    const sourceFile = sourceRoots.map((root) => path.join(root, ...source.split("/"))).find((file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile());
    if (!sourceFile) throw new Error(`Missing ${kind} icon: ${source}`);
    const targetRelative = source.replace(/^gfx\/interface\/icons\//, "").replace(/\.dds$/i, ".webp");
    entries.set(source, { source: sourceFile, target: path.join(siteRoot, "assets", "event-icons", ...targetRelative.split("/")), convert: /\.dds$/i.test(source) });
  }
}

const rows = [...entries.values()].sort((left, right) => left.target.localeCompare(right.target));
const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "vic3-event-icons-"));
const manifest = path.join(temporaryDirectory, "manifest.json");
try {
  fs.writeFileSync(manifest, JSON.stringify(rows), "utf8");
  convert(manifest, args.python || process.env.PYTHON || "python");
  for (const row of rows) if (!fs.statSync(row.target, { throwIfNoEntry: false })?.isFile()) throw new Error(`Missing converted icon: ${row.target}`);
  console.log(JSON.stringify({ event_icon_assets: "ok", icons: rows.length, bytes: rows.reduce((total, row) => total + fs.statSync(row.target).size, 0) }, null, 2));
} finally {
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
}

function convert(manifestFile, pythonCommand) {
  const program = [
    "import json, sys",
    "from pathlib import Path",
    "from PIL import Image",
    "for row in json.loads(Path(sys.argv[1]).read_text(encoding='utf-8')):",
    "    source = Path(row['source'])",
    "    target = Path(row['target'])",
    "    target.parent.mkdir(parents=True, exist_ok=True)",
    "    if not row.get('convert'):",
    "        target.write_bytes(source.read_bytes())",
    "    else:",
    "        with Image.open(source) as image:",
    "            image.convert('RGBA').save(target, 'WEBP', quality=85, method=2)",
  ].join("\n");
  const result = spawnSync(pythonCommand, ["-c", program, manifestFile], { encoding: "utf8", shell: false });
  if (result.error || result.status !== 0) throw new Error(`WebP conversion failed: ${result.error?.message || result.stderr || result.stdout}`.trim());
}

function normalize(value) { return String(value || "").replaceAll("\\", "/").replace(/^\/+/, ""); }
function readJson(file) { return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")); }

function parseArgs(values) {
  const parsed = { version: "", database: "", site: "", python: "" };
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (value === "--version" || value === "--database" || value === "--site" || value === "--python") {
      const key = value.slice(2);
      parsed[key] = values[index + 1] || "";
      if (!parsed[key]) throw new Error(`Missing value for ${value}`);
      index += 1;
    } else if (value === "--help" || value === "-h") {
      console.log("Usage: node scripts/build_event_icon_assets.mjs [--version <version>] [--database <dir>] [--site <dir>] [--python <command>]");
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${value}`);
    }
  }
  return parsed;
}
