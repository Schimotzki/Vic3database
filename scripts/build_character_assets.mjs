import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const args = parseArgs(process.argv.slice(2));
const gamePath = path.resolve(args["game-path"] || "D:\\SteamLibrary\\steamapps\\common\\Victoria 3");
const gameDir = path.join(gamePath, "game");
const modDir = args["mod-path"] ? path.resolve(args["mod-path"]) : "";
const siteRoot = path.resolve(args.site || path.join(root, "site"));
const python = args.python || process.env.PYTHON || "python";

const sourceRoots = [
  modDir ? { kind: "mod", root: modDir } : null,
  { kind: "game", root: gameDir },
].filter((item) => item && fs.statSync(item.root, { throwIfNoEntry: false })?.isDirectory());

if (!sourceRoots.length) {
  throw new Error(`找不到可用的游戏或模组资源目录：${gameDir}`);
}

const entries = [];
const seenTargets = new Set();

// 1. 角色身份原生图标（gfx/interface/icons/character_role_icons/*.dds）
collectDirectoryIcons(
  "gfx/interface/icons/character_role_icons",
  path.join(siteRoot, "assets", "character-roles"),
  "character-roles",
  false,
);

// 1b. 无固定 DNA 默认肖像占位图标（原版 event_portrait.dds）
const defaultPortraitRel = "gfx/interface/icons/event_icons/event_portrait.dds";
const defaultPortraitResolved = resolveSourceFile(defaultPortraitRel);
if (!defaultPortraitResolved) {
  throw new Error(`找不到默认肖像占位图标：${defaultPortraitRel}`);
}
const defaultPortraitDest = path.join(siteRoot, "assets", "character-roles", "default-portrait.webp");
if (!seenTargets.has(defaultPortraitDest)) {
  seenTargets.add(defaultPortraitDest);
  entries.push({
    category: "character-roles",
    key: "default-portrait",
    source: defaultPortraitResolved.source,
    source_kind: defaultPortraitResolved.source_kind,
    source_rel: defaultPortraitRel,
    destination: defaultPortraitDest,
    target: "assets/character-roles/default-portrait.webp",
  });
}

// 2. 人物特质原生图标（gfx/interface/icons/character_trait_icons/**/*.dds，含 special_character_traits 子目录）
collectDirectoryIcons(
  "gfx/interface/icons/character_trait_icons",
  path.join(siteRoot, "assets", "character-traits"),
  "character-traits",
  true,
);

// 3. 如指定了 database 目录，补全 character_traits.json 中指向非常规路径的图标
if (args.database) {
  const traitFile = path.join(path.resolve(args.database), "character_traits.json");
  if (fs.existsSync(traitFile)) {
    const traits = JSON.parse(fs.readFileSync(traitFile, "utf8").replace(/^\uFEFF/, ""));
    for (const trait of traits) {
      const texture = normalizeRelative(trait.texture);
      if (!texture) continue;
      const targetRel = traitIconRelativePath(texture, trait.key);
      const destination = path.join(siteRoot, "assets", "character-traits", targetRel);
      if (seenTargets.has(destination)) continue;
      const resolved = resolveSourceFile(texture);
      if (!resolved) continue;
      seenTargets.add(destination);
      entries.push({
        category: "character-traits",
        key: trait.key,
        source: resolved.source,
        source_kind: resolved.source_kind,
        source_rel: texture,
        destination,
        target: `assets/character-traits/${targetRel.replaceAll("\\", "/")}`,
      });
    }
  }
}

const pending = args.missing
  ? entries.filter((entry) => !fs.statSync(entry.destination, { throwIfNoEntry: false })?.isFile())
  : entries;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vic3-character-assets-"));
const manifestFile = path.join(tmpDir, "manifest.json");
try {
  if (pending.length) {
    fs.writeFileSync(manifestFile, JSON.stringify(pending), "utf8");
    convertIcons(manifestFile, python);
  }
  assertOutputs(entries);
  const manifestOut = path.join(siteRoot, "assets", "character-assets.json");
  fs.mkdirSync(path.dirname(manifestOut), { recursive: true });
  fs.writeFileSync(
    manifestOut,
    `${JSON.stringify({
      schema_version: 1,
      assets: entries
        .map((e) => ({ category: e.category, key: e.key, source_kind: e.source_kind, source: e.source_rel, target: e.target }))
        .sort((a, b) => a.category.localeCompare(b.category) || a.target.localeCompare(b.target)),
    }, null, 2)}\n`,
    "utf8",
  );
  const counts = entries.reduce((acc, item) => {
    acc[item.category] = (acc[item.category] || 0) + 1;
    return acc;
  }, {});
  const bytes = entries.reduce((sum, item) => sum + fs.statSync(item.destination).size, 0);
  console.log(JSON.stringify({ character_assets: "ok", converted: pending.length, total: entries.length, counts, bytes }, null, 2));
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

function collectDirectoryIcons(relDir, destRoot, category, recursive) {
  const byRel = new Map();
  // 先扫描游戏本体，再用 mod 覆盖同名相对路径
  for (const rootItem of [...sourceRoots].reverse()) {
    const base = path.join(rootItem.root, ...relDir.split("/"));
    if (!fs.statSync(base, { throwIfNoEntry: false })?.isDirectory()) continue;
    for (const file of listDdsFiles(base, recursive)) {
      const relFromDir = path.relative(base, file).replaceAll("\\", "/");
      if (relFromDir.startsWith("unused/")) continue;
      byRel.set(relFromDir, {
        source: file,
        source_kind: rootItem.kind,
        source_rel: `${relDir}/${relFromDir}`,
      });
    }
  }
  for (const [relFromDir, info] of [...byRel.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const outRel = relFromDir.replace(/\.dds$/i, ".webp");
    const destination = path.join(destRoot, ...outRel.split("/"));
    if (seenTargets.has(destination)) continue;
    seenTargets.add(destination);
    entries.push({
      category,
      key: outRel.replace(/\.webp$/i, ""),
      source: info.source,
      source_kind: info.source_kind,
      source_rel: info.source_rel,
      destination,
      target: `assets/${category}/${outRel}`,
    });
  }
}

function traitIconRelativePath(texturePath, fallbackKey) {
  const prefix = "gfx/interface/icons/character_trait_icons/";
  if (texturePath.startsWith(prefix)) {
    return texturePath.slice(prefix.length).replace(/\.dds$/i, ".webp");
  }
  const base = path.basename(texturePath || fallbackKey).replace(/\.dds$/i, "");
  return `${base}.webp`;
}

function resolveSourceFile(rel) {
  const parts = rel.split("/");
  for (const item of sourceRoots) {
    const candidate = path.join(item.root, ...parts);
    if (fs.statSync(candidate, { throwIfNoEntry: false })?.isFile()) {
      return { source: candidate, source_kind: item.kind };
    }
  }
  return null;
}

function listDdsFiles(dir, recursive) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (recursive) out.push(...listDdsFiles(full, true));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".dds")) {
      out.push(full);
    }
  }
  return out;
}

function convertIcons(manifestPath, pythonCmd) {
  const pyScript = [
    "import json, sys",
    "from pathlib import Path",
    "from PIL import Image",
    "entries = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))",
    "for entry in entries:",
    "    source = Path(entry['source'])",
    "    dest = Path(entry['destination'])",
    "    dest.parent.mkdir(parents=True, exist_ok=True)",
    "    with Image.open(source) as img:",
    "        img.convert('RGBA').save(dest, 'WEBP', quality=88, method=2)",
  ].join("\n");
  const res = spawnSync(pythonCmd, ["-c", pyScript, manifestPath], { encoding: "utf8", shell: false });
  if (res.error || res.status !== 0) {
    throw new Error(`DDS 转 WebP 失败 (${pythonCmd}): ${res.error?.message || res.stderr || res.stdout}`.trim());
  }
}

function assertOutputs(rows) {
  for (const row of rows) {
    if (!fs.statSync(row.destination, { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`缺少生成的人物图标：${row.destination}`);
    }
  }
}

function normalizeRelative(value) {
  return String(value || "").replaceAll("\\", "/").replace(/^\/+/, "");
}

function parseArgs(argv) {
  const parsed = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--missing") {
      parsed.missing = true;
      continue;
    }
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        parsed[key] = next;
        i += 1;
      } else {
        parsed[key] = true;
      }
    }
  }
  return parsed;
}
