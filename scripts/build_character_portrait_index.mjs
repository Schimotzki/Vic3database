import fs from "node:fs";
import path from "node:path";

/**
 * 扫描静态 WebP 肖像目录，以 dna_key 为主键生成解耦肖像索引。
 * 同时兼容 portrait-studio 打包格式（thumbs/ + portraits/）与传统格式（thumb/ + full/）。
 * 第一阶段无肖像目录或无文件时返回空索引对象，不报错。
 */
export function collectCharacterPortraitIndex(portraitsDir, siteAssetPrefix = "assets/character-portraits") {
  const portraits = {};
  if (!portraitsDir || !fs.statSync(portraitsDir, { throwIfNoEntry: false })?.isDirectory()) {
    return { characterPortraits: portraits, count: 0 };
  }

  const thumbDirName = firstExistingDir(portraitsDir, ["thumbs", "thumb"]) || "thumbs";
  const fullDirName = firstExistingDir(portraitsDir, ["portraits", "full"]) || "portraits";
  const thumbDir = path.join(portraitsDir, thumbDirName);
  const fullDir = path.join(portraitsDir, fullDirName);

  const keys = new Set();
  for (const dir of [thumbDir, fullDir]) {
    if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.toLowerCase().endsWith(".webp")) {
        keys.add(entry.name.replace(/\.webp$/i, ""));
      }
    }
  }
  for (const dnaKey of [...keys].sort()) {
    const hasThumb = fs.statSync(path.join(thumbDir, `${dnaKey}.webp`), { throwIfNoEntry: false })?.isFile();
    const hasFull = fs.statSync(path.join(fullDir, `${dnaKey}.webp`), { throwIfNoEntry: false })?.isFile();
    if (!hasThumb && !hasFull) continue;
    portraits[dnaKey] = {
      dna_key: dnaKey,
      thumb: hasThumb ? `${siteAssetPrefix}/${thumbDirName}/${dnaKey}.webp` : `${siteAssetPrefix}/${fullDirName}/${dnaKey}.webp`,
      portrait: hasFull ? `${siteAssetPrefix}/${fullDirName}/${dnaKey}.webp` : `${siteAssetPrefix}/${thumbDirName}/${dnaKey}.webp`,
    };
  }
  return { characterPortraits: portraits, count: Object.keys(portraits).length };
}

function firstExistingDir(baseDir, candidates) {
  for (const name of candidates) {
    if (fs.statSync(path.join(baseDir, name), { throwIfNoEntry: false })?.isDirectory()) {
      return name;
    }
  }
  return "";
}

if (import.meta.url === `file://${process.argv[1]?.replaceAll("\\", "/")}` || process.argv[1]?.endsWith("build_character_portrait_index.mjs")) {
  const args = parseArgs(process.argv.slice(2));
  const root = process.cwd();
  const portraitsDir = path.resolve(args["portraits-dir"] || path.join(root, "site", "assets", "character-portraits"));
  const outDir = path.resolve(args.out || path.join(root, "site", "versions", "1.15.3"));
  const { characterPortraits, count } = collectCharacterPortraitIndex(portraitsDir);
  if (count === 0) {
    console.log(JSON.stringify({ character_portraits: "empty", count: 0, portraits_dir: portraitsDir }));
  } else {
    fs.mkdirSync(outDir, { recursive: true });
    const outFile = path.join(outDir, "data-character-portraits.js");
    fs.writeFileSync(outFile, `window.VIC3_DATA_CHUNK = ${JSON.stringify({ characterPortraits })};\n`, "utf8");
    const indexPath = path.join(outDir, "data-index.js");
    if (fs.existsSync(indexPath)) {
      const idxSrc = fs.readFileSync(indexPath, "utf8").replace(/^\uFEFF/, "");
      const idx = JSON.parse(idxSrc.replace(/^window\.VIC3_DATA_INDEX\s*=\s*/, "").replace(/;\s*$/, ""));
      if (idx.chunks?.character) {
        if (!idx.chunks.character.files.includes("data-character-portraits.js")) {
          idx.chunks.character.files.push("data-character-portraits.js");
        }
        if (!idx.chunks.character.keys.includes("characterPortraits")) {
          idx.chunks.character.keys.push("characterPortraits");
        }
        idx.chunks.character.counts.characterPortraits = count;
        fs.writeFileSync(indexPath, `window.VIC3_DATA_INDEX = ${JSON.stringify(idx)};\n`, "utf8");
      }
    }
    console.log(JSON.stringify({ character_portraits: "ok", count, out: outFile }));
  }
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith("--")) continue;
    const k = argv[i].slice(2);
    const next = argv[i + 1];
    out[k] = next && !next.startsWith("--") ? (i += 1, next) : true;
  }
  return out;
}
