#!/usr/bin/env node
/**
 * convert_assets_png_to_webp.mjs
 *
 * Converts high-footprint legacy .png icon directories into crisp .webp assets
 * while preserving original .png files for backward compatibility & fallback:
 *   - flags & victorian-century-flags: lossless WebP (zero artifacts on 240x144 flags)
 *   - laws, companies, ideologies, state-traits, interest-group-traits, dlc, prestige-goods:
 *     high-quality WebP (quality=92, alpha preserved)
 *
 * Outputs into this worktree's site/assets/ and site/vc/assets/ (reading VC-exclusive PNGs
 * from main repo site/vc/assets/ when running inside a git worktree so main repo stays clean).
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const FORCE = args.includes("--force");

const TARGET_DIRS = [
  { name: "flags", lossless: true, quality: 100 },
  { name: "victorian-century-flags", lossless: true, quality: 100 },
  { name: "laws", lossless: false, quality: 92 },
  { name: "companies", lossless: false, quality: 92 },
  { name: "ideologies", lossless: false, quality: 92 },
  { name: "state-traits", lossless: false, quality: 92 },
  { name: "interest-group-traits", lossless: false, quality: 92 },
  { name: "dlc", lossless: false, quality: 92 },
  { name: "prestige-goods", lossless: false, quality: 92 },
];

function resolveMainSiteDir() {
  const localSite = path.join(REPO_ROOT, "site");
  const gitMarker = path.join(REPO_ROOT, ".git");
  try {
    if (fs.existsSync(gitMarker) && fs.statSync(gitMarker).isFile()) {
      const content = fs.readFileSync(gitMarker, "utf8");
      const m = /gitdir:\s*(.+)/i.exec(content);
      if (m) {
        const gitDir = path.resolve(REPO_ROOT, m[1].trim());
        const commonDirPath = path.join(gitDir, "commondir");
        const commonDir = fs.existsSync(commonDirPath)
          ? path.resolve(gitDir, fs.readFileSync(commonDirPath, "utf8").trim())
          : path.resolve(gitDir, "..", "..");
        const mainSite = path.resolve(commonDir, "..", "site");
        if (fs.existsSync(mainSite)) return mainSite;
      }
    }
  } catch {
    // ignore
  }
  return localSite;
}

function walkPngs(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkPngs(full, out);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".png")) {
      out.push(full);
    }
  }
  return out;
}

function main() {
  const localSite = path.join(REPO_ROOT, "site");
  const mainSite = resolveMainSiteDir();
  const jobs = [];
  const seenDst = new Set();

  // 1. Main site assets (prefer local worktree site/assets, fill any gitignored PNGs from main repo site/assets)
  for (const spec of TARGET_DIRS) {
    const srcDirs = [path.join(localSite, "assets", spec.name)];
    if (mainSite !== localSite) {
      srcDirs.push(path.join(mainSite, "assets", spec.name));
    }
    for (const srcRoot of srcDirs) {
      for (const srcFile of walkPngs(srcRoot)) {
        const rel = path.relative(srcRoot, srcFile);
        const dstFile = path.join(localSite, "assets", spec.name, rel.replace(/\.png$/i, ".webp"));
        const key = dstFile.toLowerCase();
        if (seenDst.has(key)) continue;
        seenDst.add(key);
        jobs.push({
          scope: "main",
          dir: spec.name,
          src: srcFile,
          dst: dstFile,
          lossless: spec.lossless,
          quality: spec.quality,
        });
      }
    }
  }

  // 2. VC subsite exclusive/override assets (write .webp into worktree site/vc/assets so main repo stays clean)
  for (const spec of TARGET_DIRS) {
    const vcSrcDirs = [path.join(localSite, "vc", "assets", spec.name)];
    if (mainSite !== localSite) {
      vcSrcDirs.push(path.join(mainSite, "vc", "assets", spec.name));
    }
    for (const srcRoot of vcSrcDirs) {
      for (const srcFile of walkPngs(srcRoot)) {
        const rel = path.relative(srcRoot, srcFile);
        const dstFile = path.join(localSite, "vc", "assets", spec.name, rel.replace(/\.png$/i, ".webp"));
        const key = dstFile.toLowerCase();
        if (seenDst.has(key)) continue;
        seenDst.add(key);
        jobs.push({
          scope: "vc",
          dir: spec.name,
          src: srcFile,
          dst: dstFile,
          lossless: spec.lossless,
          quality: spec.quality,
        });
      }
    }
  }

  console.log(`[png->webp] Prepared ${jobs.length} conversion targets (main + vc). Running Pillow batch...`);

  const pyCode = `
import json, os, sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

cfg = json.loads(sys.stdin.read())
force = bool(cfg["force"])

def convert_one(job):
    src = job["src"]
    dst = job["dst"]
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    src_b = os.path.getsize(src)
    converted = False
    if force or not os.path.exists(dst):
        with Image.open(src) as im:
            has_alpha = im.mode in ("RGBA", "LA", "P") or ("transparency" in im.info)
            conv = im.convert("RGBA" if has_alpha else "RGB")
            if job["lossless"]:
                conv.save(dst, "WEBP", lossless=True, quality=100, method=5)
            else:
                conv.save(dst, "WEBP", quality=int(job["quality"]), method=5)
            converted = True
    dst_b = os.path.getsize(dst)
    return {
        "scope": job["scope"],
        "dir": job["dir"],
        "converted": converted,
        "srcBytes": src_b,
        "dstBytes": dst_b,
    }

out = []
with ThreadPoolExecutor(max_workers=8) as ex:
    for r in ex.map(convert_one, cfg["jobs"]):
        out.append(r)
print(json.dumps(out))
`;

  const proc = spawnSync("python", ["-c", pyCode], {
    input: JSON.stringify({ force: FORCE, jobs }),
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });

  if (proc.status !== 0) {
    throw new Error(`Python PNG->WebP batch failed (code=${proc.status}):\n${proc.stderr}`);
  }

  const results = JSON.parse(proc.stdout);
  const byKey = new Map();
  let totalSrc = 0;
  let totalDst = 0;
  let totalConverted = 0;

  for (const r of results) {
    const k = `${r.scope}/${r.dir}`;
    if (!byKey.has(k)) byKey.set(k, { count: 0, converted: 0, src: 0, dst: 0 });
    const b = byKey.get(k);
    b.count += 1;
    if (r.converted) {
      b.converted += 1;
      totalConverted += 1;
    }
    b.src += r.srcBytes;
    b.dst += r.dstBytes;
    totalSrc += r.srcBytes;
    totalDst += r.dstBytes;
  }

  const mb = (n) => (n / (1024 * 1024)).toFixed(2);
  const pct = (s, d) => (s > 0 ? `${(((s - d) / s) * 100).toFixed(1)}%` : "0%");
  for (const [k, b] of [...byKey.entries()].sort()) {
    console.log(
      `  ${k.padEnd(28)} count=${String(b.count).padStart(4)} (new=${String(b.converted).padStart(4)}) | PNG ${mb(b.src).padStart(6)} MB -> WebP ${mb(b.dst).padStart(6)} MB (saved ${pct(b.src, b.dst)})`,
    );
  }
  console.log(
    `[png->webp] TOTAL: ${results.length} files (converted=${totalConverted}) | PNG ${mb(totalSrc)} MB -> WebP ${mb(totalDst)} MB (saved ${pct(totalSrc, totalDst)})`,
  );
}

main();
