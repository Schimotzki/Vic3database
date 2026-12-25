#!/usr/bin/env node
/**
 * build_bk2_to_mp4.mjs
 *
 * Two-stage lossless-decode -> H.264 MP4 + smart non-black WebP poster pipeline
 * for Victoria 3 Bink 2 (.bk2) animated event & menu videos:
 *   Stage 1: RAD Video Tools (radvideo64.exe binkconv) decodes .bk2 -> temporary AVI
 *   Stage 2: FFmpeg (libx264, yuv420p, crf 22, +faststart, -an) encodes browser-ready .mp4,
 *            extracts a bright non-black poster frame (.webp + 640px thumb .webp),
 *            and deletes the temporary AVI immediately.
 *
 * Supports --skip-existing (default on), --force, --concurrency N (default 2),
 * --limit N, and automatically updates site/assets/gallery/gallery-manifest.json.
 */

import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const DEFAULT_GAME_DIR = "D:\\SteamLibrary\\steamapps\\common\\Victoria 3\\game";
const GALLERY_DIR = path.join(REPO_ROOT, "site", "assets", "gallery");
const VIDEO_DIR = path.join(GALLERY_DIR, "video");
const POSTER_DIR = path.join(GALLERY_DIR, "poster");
const THUMB_DIR = path.join(GALLERY_DIR, "thumb", "video");
const TMP_DIR = path.join(GALLERY_DIR, ".tmp_bk2");
const MANIFEST_PATH = path.join(GALLERY_DIR, "gallery-manifest.json");

const args = process.argv.slice(2);
const FORCE = args.includes("--force");
const CONCURRENCY = Math.max(1, Math.min(4, Number(getArgValue("--concurrency") || 2)));
const LIMIT = Number(getArgValue("--limit") || 0);
const GAME_DIR = getArgValue("--game") || process.env.VIC3_GAME_DIR || DEFAULT_GAME_DIR;

function getArgValue(flag) {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : "";
}

function findRadVideoExe() {
  const candidates = [
    process.env.RADVIDEO_EXE,
    "D:\\RADVideo\\radvideo64.exe",
    "C:\\Program Files (x86)\\RADVideo\\radvideo64.exe",
    "C:\\Program Files\\RADVideo\\radvideo64.exe",
    "C:\\RADVideo\\radvideo64.exe",
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return "";
}

function findFfmpegExe() {
  if (process.env.FFMPEG_EXE && fs.existsSync(process.env.FFMPEG_EXE)) {
    return process.env.FFMPEG_EXE;
  }
  const probePath = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" });
  if (probePath.status === 0) return "ffmpeg";

  // Check Python imageio_ffmpeg bundled binary
  const pyProbe = spawnSync(
    "python",
    ["-c", "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())"],
    { encoding: "utf8" },
  );
  if (pyProbe.status === 0) {
    const exe = pyProbe.stdout.trim();
    if (exe && fs.existsSync(exe)) return exe;
  }
  return "";
}

function runProcess(exe, cmdArgs, timeoutMs = 180000) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, cmdArgs, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // ignore
      }
      reject(new Error(`Timeout after ${timeoutMs}ms: ${exe} ${cmdArgs.join(" ")}`));
    }, timeoutMs);

    child.stdout?.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr?.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

function parseFfmpegMeta(stderr) {
  let durationSec = 0;
  let width = 0;
  let height = 0;
  const dm = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  if (dm) {
    durationSec = Number((Number(dm[1]) * 3600 + Number(dm[2]) * 60 + Number(dm[3])).toFixed(2));
  }
  const sm = /Stream #0:0.*Video:.*?,\s*(\d{3,4})x(\d{3,4})/.exec(stderr);
  if (sm) {
    width = Number(sm[1]);
    height = Number(sm[2]);
  }
  return { durationSec, width, height };
}

function extractSmartPosterAndThumb(ffmpegExe, mp4Path, posterPath, thumbPath, durationSec) {
  // Probe timestamps to avoid black fade-in frames at t=0s
  const pyCode = `
import json, os, subprocess, sys
from PIL import Image, ImageStat

cfg = json.loads(sys.stdin.read())
ff = cfg["ffmpeg"]
mp4 = cfg["mp4"]
poster = cfg["poster"]
thumb = cfg["thumb"]
dur = float(cfg["durationSec"] or 0)
tmp_p = poster + ".probe.webp"

candidates = [min(1.5, dur * 0.2) if dur > 0 else 1.5,
              min(3.5, dur * 0.45) if dur > 0 else 3.5,
              min(5.0, dur * 0.65) if dur > 0 else 5.0,
              0.2]

best_luma = -1.0
best_ts = 1.5
for ts in candidates:
    r = subprocess.run([ff, "-y", "-ss", f"{ts:.2f}", "-i", mp4, "-vframes", "1", "-c:v", "libwebp", "-quality", "88", tmp_p], capture_output=True)
    if r.returncode != 0 or not os.path.exists(tmp_p):
        continue
    with Image.open(tmp_p) as im:
        luma = ImageStat.Stat(im.convert("L")).mean[0]
        if luma > best_luma:
            best_luma = luma
            best_ts = ts
            im.save(poster, "WEBP", quality=88, method=5)
        if luma >= 22.0:
            break

if os.path.exists(tmp_p):
    os.remove(tmp_p)

w, h = 0, 0
if os.path.exists(poster):
    with Image.open(poster) as im:
        w, h = im.size
        if w > 640:
            nh = max(1, round(h * 640 / w))
            t_im = im.resize((640, nh), Image.Resampling.LANCZOS)
        else:
            t_im = im
        t_im.save(thumb, "WEBP", quality=84, method=5)

print(json.dumps({"width": w, "height": h, "luma": round(best_luma, 1), "ts": round(best_ts, 2)}))
`;
  const proc = spawnSync("python", ["-c", pyCode], {
    input: JSON.stringify({
      ffmpeg: ffmpegExe,
      mp4: mp4Path,
      poster: posterPath,
      thumb: thumbPath,
      durationSec,
    }),
    encoding: "utf8",
  });
  if (proc.status !== 0) {
    throw new Error(`Poster extraction failed: ${proc.stderr}`);
  }
  return JSON.parse(proc.stdout);
}

async function probeMp4Meta(ffmpegExe, mp4Path) {
  const res = await runProcess(ffmpegExe, ["-i", mp4Path], 30000);
  return parseFfmpegMeta(res.stderr);
}

async function convertOne(item, radExe, ffmpegExe) {
  const srcPath = path.join(GAME_DIR, item.sourceRelPath.replace(/\//g, path.sep));
  const safeKey = item.id.replace(/^bk2:/, "");
  const mp4Path = path.join(VIDEO_DIR, `${safeKey}.mp4`);
  const posterPath = path.join(POSTER_DIR, `${safeKey}.webp`);
  const thumbPath = path.join(THUMB_DIR, `${safeKey}.webp`);
  const tmpAviPath = path.join(TMP_DIR, `${safeKey}_${process.pid}.avi`);

  const alreadyDone =
    !FORCE &&
    fs.existsSync(mp4Path) &&
    fs.statSync(mp4Path).size > 10000 &&
    fs.existsSync(posterPath) &&
    fs.existsSync(thumbPath);

  if (alreadyDone) {
    const meta = await probeMp4Meta(ffmpegExe, mp4Path);
    return {
      id: item.id,
      safeKey,
      skipped: true,
      durationSec: meta.durationSec || item.durationSec || 0,
      width: meta.width || item.width || 1700,
      height: meta.height || item.height || 1200,
      fileSizeBytes: fs.statSync(mp4Path).size,
    };
  }

  try {
    // Stage 1: RADVideo64 lossless decode BK2 -> AVI
    const radRes = await runProcess(radExe, ["binkconv", srcPath, tmpAviPath, "/o", "/#"], 180000);
    if (radRes.code !== 0 || !fs.existsSync(tmpAviPath)) {
      throw new Error(`RADVideo decode failed (code=${radRes.code}) for ${item.sourceRelPath}`);
    }

    // Stage 2: FFmpeg encode H.264 MP4 (CRF 22, yuv420p, faststart, muted)
    const isMenu = item.subCategory === "menu";
    const ffArgs = [
      "-y",
      "-i",
      tmpAviPath,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      isMenu ? "24" : "22",
      "-preset",
      "medium",
      "-movflags",
      "+faststart",
      "-an",
      mp4Path,
    ];
    const ffRes = await runProcess(ffmpegExe, ffArgs, 240000);
    if (ffRes.code !== 0 || !fs.existsSync(mp4Path)) {
      throw new Error(`FFmpeg encode failed (code=${ffRes.code}): ${ffRes.stderr.slice(-400)}`);
    }

    const meta = parseFfmpegMeta(ffRes.stderr);
    const posterInfo = extractSmartPosterAndThumb(
      ffmpegExe,
      mp4Path,
      posterPath,
      thumbPath,
      meta.durationSec,
    );

    return {
      id: item.id,
      safeKey,
      skipped: false,
      durationSec: meta.durationSec,
      width: meta.width || posterInfo.width,
      height: meta.height || posterInfo.height,
      fileSizeBytes: fs.statSync(mp4Path).size,
      posterLuma: posterInfo.luma,
    };
  } finally {
    if (fs.existsSync(tmpAviPath)) {
      try {
        fs.unlinkSync(tmpAviPath);
      } catch {
        // ignore
      }
    }
  }
}

async function main() {
  const radExe = findRadVideoExe();
  const ffmpegExe = findFfmpegExe();

  if (!radExe || !ffmpegExe) {
    console.error("[bk2] Missing required transcoding tools:");
    if (!radExe) {
      console.error("  - RAD Video Tools (radvideo64.exe) not found. Install from https://www.radgametools.com/bnkdown.htm or set RADVIDEO_EXE.");
    }
    if (!ffmpegExe) {
      console.error("  - FFmpeg not found in PATH or Python imageio_ffmpeg. Install ffmpeg or pip install imageio-ffmpeg.");
    }
    process.exit(1);
  }

  if (!fs.existsSync(MANIFEST_PATH)) {
    throw new Error(`Gallery manifest not found: ${MANIFEST_PATH}. Run build_gallery_assets.mjs first.`);
  }

  fs.mkdirSync(VIDEO_DIR, { recursive: true });
  fs.mkdirSync(POSTER_DIR, { recursive: true });
  fs.mkdirSync(THUMB_DIR, { recursive: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  const videoItems = manifest.items.filter((i) => i.category === "video");
  const queue = LIMIT > 0 ? videoItems.slice(0, LIMIT) : videoItems;

  console.log(
    `[bk2] Starting transcode: ${queue.length}/${videoItems.length} videos | concurrency=${CONCURRENCY} | rad=${radExe} | ffmpeg=${ffmpegExe}`,
  );

  let cursor = 0;
  let completed = 0;
  let converted = 0;
  let skipped = 0;
  let failed = 0;
  const failures = [];
  const resultsById = new Map();

  async function worker() {
    while (cursor < queue.length) {
      const idx = cursor++;
      const item = queue[idx];
      try {
        const res = await convertOne(item, radExe, ffmpegExe);
        resultsById.set(item.id, res);
        completed += 1;
        if (res.skipped) skipped += 1;
        else converted += 1;
        if (!res.skipped || completed % 20 === 0 || completed === queue.length) {
          console.log(
            `[bk2] [${completed}/${queue.length}] ${res.skipped ? "SKIP" : "OK  "} ${res.safeKey} (${res.width}x${res.height}, ${res.durationSec}s, ${(res.fileSizeBytes / 1024 / 1024).toFixed(2)} MB)`,
          );
        }
      } catch (err) {
        completed += 1;
        failed += 1;
        failures.push({ id: item.id, error: String(err.message || err) });
        console.error(`[bk2] [${completed}/${queue.length}] FAIL ${item.id}: ${err.message || err}`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  // Clean up tmp directory if empty
  try {
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  } catch {
    // ignore
  }

  // Update gallery-manifest.json with exact video dimensions, durations, sizes and ready flags
  let totalVideoBytes = 0;
  let readyCount = 0;
  for (const item of manifest.items) {
    if (item.category !== "video") continue;
    const safeKey = item.id.replace(/^bk2:/, "");
    const res = resultsById.get(item.id);
    const mp4Path = path.join(VIDEO_DIR, `${safeKey}.mp4`);
    const posterPath = path.join(POSTER_DIR, `${safeKey}.webp`);
    const thumbPath = path.join(THUMB_DIR, `${safeKey}.webp`);

    if (res) {
      item.width = res.width || item.width;
      item.height = res.height || item.height;
      item.durationSec = res.durationSec || item.durationSec;
      item.fileSizeBytes = res.fileSizeBytes;
      if (item.width && item.height) {
        const ratio = Number((item.width / item.height).toFixed(3));
        item.aspectRatio = ratio;
        item.aspectBucket = ratio >= 2.4 ? "banner" : ratio >= 1.15 ? "landscape" : ratio <= 0.88 ? "portrait" : "square";
      }
    }
    const hasMp4 = fs.existsSync(mp4Path);
    item.ready = hasMp4;
    if (hasMp4) {
      readyCount += 1;
      item.fullUrl = `/assets/gallery/video/${safeKey}.mp4`;
      item.fileSizeBytes = fs.statSync(mp4Path).size;
      totalVideoBytes += item.fileSizeBytes;
    }
    if (fs.existsSync(posterPath)) {
      item.posterUrl = `/assets/gallery/poster/${safeKey}.webp`;
    }
    if (fs.existsSync(thumbPath)) {
      item.thumbUrl = `/assets/gallery/thumb/video/${safeKey}.webp`;
    }
  }

  manifest.generatedAt = new Date().toISOString();
  manifest.counts.videoReady = readyCount;
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");

  console.log(
    `[bk2] Done: converted=${converted}, skipped=${skipped}, failed=${failed} | ready=${readyCount}/${videoItems.length} | totalMP4=${(totalVideoBytes / 1024 / 1024).toFixed(1)} MB`,
  );
  if (failures.length > 0) {
    console.error("[bk2] Failures:", JSON.stringify(failures, null, 2));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("[bk2] Fatal:", err);
  process.exit(1);
});
