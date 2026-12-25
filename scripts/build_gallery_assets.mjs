#!/usr/bin/env node
/**
 * build_gallery_assets.mjs
 *
 * Scans Victoria 3 base game + DLCs + Victorian Century mod art assets:
 *  - Loading screens (gfx/loadingscreens & dlc/ * /gfx/loadingscreens)
 *  - Interface & concept illustrations (gfx/interface/illustrations & VC music covers)
 *  - Static event pictures (gfx/event_pictures/*.dds excluding *_mask*)
 *  - Animated event & menu videos (*.bk2 metadata + already-encoded MP4/poster linkage)
 *
 * Exports 2-tier WebP images (640px thumb + native-res high-quality WebP) into
 * site/assets/gallery/ (gitignored) and writes site/assets/gallery/gallery-manifest.json.
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const DEFAULT_GAME_DIR = "D:\\SteamLibrary\\steamapps\\common\\Victoria 3\\game";
const DEFAULT_VC_DIR = "D:\\SteamLibrary\\steamapps\\workshop\\content\\529340\\3219394272";

const args = process.argv.slice(2);
const FORCE = args.includes("--force");
const MANIFEST_ONLY = args.includes("--manifest-only");
const GAME_DIR = getArgValue("--game") || process.env.VIC3_GAME_DIR || DEFAULT_GAME_DIR;
const VC_DIR = getArgValue("--vc") || process.env.VIC3_VC_DIR || DEFAULT_VC_DIR;

const GALLERY_DIR = path.join(REPO_ROOT, "site", "assets", "gallery");
const MANIFEST_PATH = path.join(GALLERY_DIR, "gallery-manifest.json");

function getArgValue(flag) {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : "";
}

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

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function detectDlcId(relPosix) {
  const m = /^dlc\/(dlc\d{3})_/i.exec(relPosix);
  return m ? m[1].toLowerCase() : "base";
}

function humanizeStem(stem) {
  let clean = stem
    .replace(/^(votp|ap1|rp1|ep1|ep2|ip2|ip3|ip4|ip5|mp1|je_illu|top_illu|je|joi)_/i, "")
    .replace(/_bgm$/i, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) clean = stem.replace(/_/g, " ");
  return clean.replace(/\b([a-z])/g, (_, c) => c.toUpperCase());
}

function classifyAspect(width, height) {
  if (!width || !height) return { aspectRatio: 1.778, aspectBucket: "landscape" };
  const ratio = Number((width / height).toFixed(3));
  let bucket = "square";
  if (ratio >= 2.4) bucket = "banner";
  else if (ratio >= 1.15) bucket = "landscape";
  else if (ratio <= 0.88) bucket = "portrait";
  return { aspectRatio: ratio, aspectBucket: bucket };
}

function parseMediaAliases(gameDir) {
  // Maps normalized video/texture basename & relpath -> Set<aliasKey>
  const videoPathToAliases = new Map();
  const texturePathToAliases = new Map();
  const aliasToVideoPath = new Map();

  const candidateDirs = [path.join(gameDir, "gfx", "media_aliases")];
  const dlcRoot = path.join(gameDir, "dlc");
  if (fs.existsSync(dlcRoot)) {
    for (const d of fs.readdirSync(dlcRoot, { withFileTypes: true })) {
      if (d.isDirectory()) {
        candidateDirs.push(path.join(dlcRoot, d.name, "gfx", "media_aliases"));
      }
    }
  }

  for (const dir of candidateDirs) {
    for (const file of walkFiles(dir)) {
      if (!file.toLowerCase().endsWith(".txt")) continue;
      const raw = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
      const noComments = raw.replace(/#[^\r\n]*/g, "");
      const blockRe = /([A-Za-z0-9_.-]+)\s*=\s*\{([^{}]*)\}/g;
      let m;
      while ((m = blockRe.exec(noComments)) !== null) {
        const key = m[1].trim();
        const body = m[2];
        const vm = /\bvideo\s*=\s*"([^"]+)"/i.exec(body);
        if (vm) {
          const norm = vm[1].replace(/\\/g, "/").replace(/^\/+/, "").toLowerCase();
          aliasToVideoPath.set(key, norm);
          if (!videoPathToAliases.has(norm)) videoPathToAliases.set(norm, new Set());
          videoPathToAliases.get(norm).add(key);
          const base = path.posix.basename(norm);
          if (!videoPathToAliases.has(base)) videoPathToAliases.set(base, new Set());
          videoPathToAliases.get(base).add(key);
        }
        const tm = /\btexture\s*=\s*"([^"]+)"/i.exec(body);
        if (tm) {
          const norm = tm[1].replace(/\\/g, "/").replace(/^\/+/, "").toLowerCase();
          if (!texturePathToAliases.has(norm)) texturePathToAliases.set(norm, new Set());
          texturePathToAliases.get(norm).add(key);
        }
      }
    }
  }
  return { videoPathToAliases, texturePathToAliases, aliasToVideoPath };
}

function loadChunkJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const raw = fs.readFileSync(filePath, "utf8");
  const idx = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (idx < 0 || end <= idx) return null;
  return JSON.parse(raw.slice(idx, end + 1));
}

function buildEventAndJournalIndex() {
  const siteDir = resolveMainSiteDir();
  const candidates = [
    path.join(REPO_ROOT, "site", "versions", "1.15.3", "data-events.js"),
    path.join(siteDir, "versions", "1.15.3", "data-events.js"),
  ];
  const eventsPath = candidates.find((p) => fs.existsSync(p));
  const videoKeyToEvents = new Map();
  const textureToEvents = new Map();
  if (eventsPath) {
    const data = loadChunkJson(eventsPath);
    const events = data?.events || data?.contentEvents || [];
    for (const ev of events) {
      const evKey = ev.key || ev.id;
      if (!evKey) continue;
      const vid = ev.event_image?.video;
      if (vid) {
        const k = String(vid).trim();
        if (!videoKeyToEvents.has(k)) videoKeyToEvents.set(k, new Set());
        videoKeyToEvents.get(k).add(evKey);
      }
      const tex = ev.event_image?.texture;
      if (tex) {
        const norm = String(tex).replace(/\\/g, "/").toLowerCase();
        if (!textureToEvents.has(norm)) textureToEvents.set(norm, new Set());
        textureToEvents.get(norm).add(evKey);
      }
    }
  }

  // Try matching journal illustrations to journal IDs via filename stems
  const contentCandidates = [
    path.join(REPO_ROOT, "site", "versions", "1.15.3", "data-content.js"),
    path.join(siteDir, "versions", "1.15.3", "data-content.js"),
  ];
  const contentPath = contentCandidates.find((p) => fs.existsSync(p));
  const journalIds = [];
  if (contentPath) {
    const data = loadChunkJson(contentPath);
    const entries = data?.journalEntries || [];
    for (const j of entries) {
      if (j.id) journalIds.push(String(j.id));
    }
  }
  return { videoKeyToEvents, textureToEvents, journalIds };
}

function isExcludedArtFile(relPosix) {
  const lower = relPosix.toLowerCase();
  const base = path.posix.basename(lower);
  if (/_mask(?:_|\.)/i.test(base)) return true;
  if (base === "icon_various.dds") return true;
  if (base.includes("placeholder")) return true;
  return false;
}

function collectSources() {
  const staticJobs = [];
  const bk2Entries = [];

  if (!fs.existsSync(GAME_DIR)) {
    throw new Error(`Victoria 3 game directory not found: ${GAME_DIR}`);
  }

  const allGameFiles = walkFiles(GAME_DIR);
  for (const full of allGameFiles) {
    const relPosix = path.relative(GAME_DIR, full).replace(/\\/g, "/");
    const lower = relPosix.toLowerCase();
    const ext = path.posix.extname(lower);
    const stem = path.posix.basename(relPosix, path.posix.extname(relPosix));
    const dlcId = detectDlcId(relPosix);

    if (ext === ".bk2") {
      if (isExcludedArtFile(relPosix)) continue;
      const isMenu = lower.includes("/illustrations/frontend/") || lower.includes("/frontend/menu_video");
      const safeKey = dlcId === "base"
        ? stem
        : `${dlcId}_${stem}`;
      bk2Entries.push({
        id: `bk2:${safeKey}`,
        safeKey,
        category: "video",
        subCategory: isMenu ? "menu" : "event",
        mediaType: "video",
        siteScope: "all",
        dlcId,
        fileName: path.posix.basename(relPosix),
        stem,
        sourcePath: full,
        sourceRelPath: relPosix,
        titleEn: isMenu
          ? (dlcId === "base" ? `Main Menu Background (${humanizeStem(stem)})` : `Main Menu Background`)
          : humanizeStem(stem),
      });
      continue;
    }

    if (ext !== ".dds" && ext !== ".png") continue;
    if (isExcludedArtFile(relPosix)) continue;

    // 1. Loading screens
    if (lower.includes("/gfx/loadingscreens/") || lower.startsWith("gfx/loadingscreens/")) {
      const slug = stem.toLowerCase();
      staticJobs.push({
        id: `ls:${slug}`,
        category: "loadingscreen",
        subCategory: dlcId === "base" ? "base" : "dlc",
        mediaType: "image",
        siteScope: "all",
        dlcId,
        fileName: path.posix.basename(relPosix),
        sourcePath: full,
        sourceRelPath: relPosix,
        thumbRel: `thumb/loadingscreens/${slug}.webp`,
        fullRel: `full/loadingscreens/${slug}.webp`,
        titleEn: humanizeStem(stem),
      });
      continue;
    }

    // 2. Static event pictures
    if (lower.includes("/gfx/event_pictures/") || lower.startsWith("gfx/event_pictures/")) {
      const slug = (dlcId === "base" ? stem : `${dlcId}_${stem}`).toLowerCase();
      staticJobs.push({
        id: `ep:${slug}`,
        category: "illustration",
        subCategory: "event_picture",
        mediaType: "image",
        siteScope: "all",
        dlcId,
        fileName: path.posix.basename(relPosix),
        sourcePath: full,
        sourceRelPath: relPosix,
        thumbRel: `thumb/event_pictures/${slug}.webp`,
        fullRel: `full/event_pictures/${slug}.webp`,
        titleEn: humanizeStem(stem),
      });
      continue;
    }

    // 3. Interface & concept illustrations
    if (lower.includes("/gfx/interface/illustrations/") || lower.startsWith("gfx/interface/illustrations/")) {
      const idx = lower.indexOf("gfx/interface/illustrations/");
      const subRel = relPosix.slice(idx + "gfx/interface/illustrations/".length);
      const parts = subRel.split("/");
      const subDir = parts.length > 1 ? parts[0].toLowerCase() : "general";
      const slug = subRel.replace(/\.[^.]+$/, "").replace(/[\\/]+/g, "__").toLowerCase();
      staticJobs.push({
        id: `ill:${slug}`,
        category: "illustration",
        subCategory: subDir,
        mediaType: "image",
        siteScope: "all",
        dlcId,
        fileName: path.posix.basename(relPosix),
        sourcePath: full,
        sourceRelPath: relPosix,
        thumbRel: `thumb/illustrations/${slug}.webp`,
        fullRel: `full/illustrations/${slug}.webp`,
        titleEn: humanizeStem(stem),
      });
    }
  }

  // 4. VC mod exclusive music covers (isolated directory for easy future replacement)
  if (fs.existsSync(VC_DIR)) {
    const vcIllDir = path.join(VC_DIR, "gfx", "interface", "illustrations");
    for (const full of walkFiles(vcIllDir)) {
      const ext = path.extname(full).toLowerCase();
      if (ext !== ".dds" && ext !== ".png") continue;
      const relPosix = path.relative(VC_DIR, full).replace(/\\/g, "/");
      if (isExcludedArtFile(relPosix)) continue;
      const stem = path.basename(full, ext);
      const slug = stem.toLowerCase();
      staticJobs.push({
        id: `vc-ill:${slug}`,
        category: "illustration",
        subCategory: "vc_music",
        mediaType: "image",
        siteScope: "vc",
        dlcId: "vc",
        fileName: path.basename(full),
        sourcePath: full,
        sourceRelPath: `vc/${relPosix}`,
        thumbRel: `thumb/vc_music/${slug}.webp`,
        fullRel: `full/vc_music/${slug}.webp`,
        titleEn: `VC Music Cover · ${humanizeStem(stem)}`,
      });
    }
  }

  return { staticJobs, bk2Entries };
}

function runPythonStaticExport(staticJobs) {
  const payload = {
    galleryDir: GALLERY_DIR,
    force: FORCE,
    manifestOnly: MANIFEST_ONLY,
    thumbMaxWidth: 640,
    thumbQuality: 85,
    fullQuality: 90,
    jobs: staticJobs.map((j) => ({
      id: j.id,
      sourcePath: j.sourcePath,
      thumbPath: path.join(GALLERY_DIR, j.thumbRel),
      fullPath: path.join(GALLERY_DIR, j.fullRel),
    })),
  };

  const pyCode = `
import json, os, sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

cfg = json.loads(sys.stdin.read())
force = bool(cfg["force"])
manifest_only = bool(cfg["manifestOnly"])
thumb_w = int(cfg["thumbMaxWidth"])
thumb_q = int(cfg["thumbQuality"])
full_q = int(cfg["fullQuality"])

def process_one(job):
    src = job["sourcePath"]
    thumb_p = job["thumbPath"]
    full_p = job["fullPath"]
    os.makedirs(os.path.dirname(thumb_p), exist_ok=True)
    os.makedirs(os.path.dirname(full_p), exist_ok=True)
    need_full = (not manifest_only) and (force or not os.path.exists(full_p))
    need_thumb = (not manifest_only) and (force or not os.path.exists(thumb_p))

    if need_full or need_thumb:
        with Image.open(src) as im:
            w, h = im.size
            has_alpha = im.mode in ("RGBA", "LA") or ("transparency" in im.info)
            conv = im.convert("RGBA" if has_alpha else "RGB")
            if need_full:
                conv.save(full_p, "WEBP", quality=full_q, method=5)
            if need_thumb:
                if w > thumb_w:
                    nh = max(1, round(h * thumb_w / w))
                    t_im = conv.resize((thumb_w, nh), Image.Resampling.LANCZOS)
                else:
                    t_im = conv
                t_im.save(thumb_p, "WEBP", quality=thumb_q, method=5)
    else:
        probe = full_p if os.path.exists(full_p) else src
        with Image.open(probe) as im:
            w, h = im.size

    src_bytes = os.path.getsize(src) if os.path.exists(src) else 0
    full_bytes = os.path.getsize(full_p) if os.path.exists(full_p) else 0
    thumb_bytes = os.path.getsize(thumb_p) if os.path.exists(thumb_p) else 0
    return {
        "id": job["id"],
        "width": w,
        "height": h,
        "srcBytes": src_bytes,
        "fullBytes": full_bytes,
        "thumbBytes": thumb_bytes,
    }

results = []
with ThreadPoolExecutor(max_workers=6) as ex:
    for res in ex.map(process_one, cfg["jobs"]):
        results.append(res)

print(json.dumps(results))
`;

  const proc = spawnSync("python", ["-c", pyCode], {
    input: JSON.stringify(payload),
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });

  if (proc.status !== 0) {
    throw new Error(`Python static WebP export failed (code=${proc.status}):\n${proc.stderr}`);
  }
  return JSON.parse(proc.stdout);
}

function loadExistingVideoMeta() {
  if (!fs.existsSync(MANIFEST_PATH)) return new Map();
  try {
    const prev = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
    const map = new Map();
    for (const item of prev.items || []) {
      if (item.category === "video" && item.id) {
        map.set(item.id, item);
      }
    }
    return map;
  } catch {
    return new Map();
  }
}

function main() {
  fs.mkdirSync(GALLERY_DIR, { recursive: true });

  console.log(`[gallery] Scanning game=${GAME_DIR}`);
  const { staticJobs, bk2Entries } = collectSources();
  console.log(`[gallery] Found ${staticJobs.length} static artworks, ${bk2Entries.length} BK2 videos.`);

  const { videoPathToAliases } = parseMediaAliases(GAME_DIR);
  const { videoKeyToEvents, textureToEvents, journalIds } = buildEventAndJournalIndex();

  const staticResults = runPythonStaticExport(staticJobs);
  const staticMetaById = new Map(staticResults.map((r) => [r.id, r]));

  let totalSrcBytes = 0;
  let totalFullBytes = 0;
  let totalThumbBytes = 0;

  const items = [];

  for (const job of staticJobs) {
    const meta = staticMetaById.get(job.id) || { width: 0, height: 0, srcBytes: 0, fullBytes: 0, thumbBytes: 0 };
    totalSrcBytes += meta.srcBytes;
    totalFullBytes += meta.fullBytes;
    totalThumbBytes += meta.thumbBytes;

    const { aspectRatio, aspectBucket } = classifyAspect(meta.width, meta.height);
    const relLower = job.sourceRelPath.toLowerCase();
    const matchedEvents = textureToEvents.get(relLower);

    // Heuristic journal match for journal/*.dds
    let matchedJournals;
    if (job.subCategory === "journal") {
      const stemBase = path.posix.basename(job.fileName, path.posix.extname(job.fileName)).toLowerCase();
      const shortStem = stemBase.replace(/^je_/, "");
      const hits = journalIds.filter((jid) => {
        const jl = jid.toLowerCase();
        return jl === stemBase || jl === `je_${shortStem}` || jl.includes(shortStem);
      });
      if (hits.length > 0 && hits.length <= 12) matchedJournals = hits;
    }

    items.push({
      id: job.id,
      category: job.category,
      subCategory: job.subCategory,
      mediaType: "image",
      siteScope: job.siteScope,
      dlcId: job.dlcId,
      fileName: job.fileName,
      sourceRelPath: job.sourceRelPath,
      thumbUrl: `/assets/gallery/${job.thumbRel}`,
      fullUrl: `/assets/gallery/${job.fullRel}`,
      width: meta.width,
      height: meta.height,
      aspectRatio,
      aspectBucket,
      fileSizeBytes: meta.fullBytes,
      titleEn: job.titleEn,
      ...(matchedEvents && matchedEvents.size > 0 ? { eventIds: [...matchedEvents].sort() } : {}),
      ...(matchedJournals ? { journalIds: matchedJournals } : {}),
    });
  }

  // Merge BK2 video entries with any already-encoded MP4 & poster files on disk
  const prevVideoMeta = loadExistingVideoMeta();
  let readyVideos = 0;

  for (const bk of bk2Entries) {
    const mp4Rel = `video/${bk.safeKey}.mp4`;
    const posterRel = `poster/${bk.safeKey}.webp`;
    const thumbRel = `thumb/video/${bk.safeKey}.webp`;
    const mp4Full = path.join(GALLERY_DIR, mp4Rel);
    const posterFull = path.join(GALLERY_DIR, posterRel);
    const thumbFull = path.join(GALLERY_DIR, thumbRel);

    const hasMp4 = fs.existsSync(mp4Full);
    const hasPoster = fs.existsSync(posterFull);
    const hasThumb = fs.existsSync(thumbFull);
    if (hasMp4) readyVideos += 1;

    // Resolve aliases and linked events
    const normGameRel = bk.sourceRelPath.replace(/^dlc\/[^/]+\//i, "").toLowerCase();
    const baseLower = bk.fileName.toLowerCase();
    const aliasSet = new Set([
      ...(videoPathToAliases.get(normGameRel) || []),
      ...(videoPathToAliases.get(baseLower) || []),
    ]);
    if (bk.subCategory === "event") {
      aliasSet.add(bk.stem);
    }
    const eventIdSet = new Set();
    const matchedAliases = [];
    for (const alias of aliasSet) {
      const evs = videoKeyToEvents.get(alias);
      if (evs && evs.size > 0) {
        matchedAliases.push(alias);
        for (const eid of evs) eventIdSet.add(eid);
      }
    }

    const prev = prevVideoMeta.get(bk.id);
    const width = prev?.width || (bk.subCategory === "menu" ? 1920 : 1700);
    const height = prev?.height || (bk.subCategory === "menu" ? 1080 : 1200);
    const { aspectRatio, aspectBucket } = classifyAspect(width, height);
    const fileSizeBytes = hasMp4 ? fs.statSync(mp4Full).size : 0;

    items.push({
      id: bk.id,
      category: "video",
      subCategory: bk.subCategory,
      mediaType: "video",
      siteScope: "all",
      dlcId: bk.dlcId,
      fileName: bk.fileName,
      sourceRelPath: bk.sourceRelPath,
      videoKey: matchedAliases[0] || (bk.subCategory === "event" ? bk.stem : undefined),
      videoAliases: [...aliasSet].sort(),
      thumbUrl: hasThumb
        ? `/assets/gallery/${thumbRel}`
        : hasPoster
          ? `/assets/gallery/${posterRel}`
          : "",
      posterUrl: hasPoster ? `/assets/gallery/${posterRel}` : "",
      fullUrl: hasMp4 ? `/assets/gallery/${mp4Rel}` : "",
      ready: hasMp4,
      width,
      height,
      aspectRatio,
      aspectBucket,
      durationSec: prev?.durationSec || undefined,
      fileSizeBytes,
      titleEn: bk.titleEn,
      ...(eventIdSet.size > 0 ? { eventIds: [...eventIdSet].sort() } : {}),
    });
  }

  // Deterministic ordering: DLC chronological (base -> dlc004 -> ... -> dlc019 -> vc), then fileName
  items.sort((a, b) => {
    if (a.category !== b.category) return a.category.localeCompare(b.category);
    if (a.dlcId !== b.dlcId) {
      if (a.dlcId === "base") return -1;
      if (b.dlcId === "base") return 1;
      return a.dlcId.localeCompare(b.dlcId);
    }
    return a.fileName.localeCompare(b.fileName);
  });

  const manifest = {
    version: "1.15.3",
    generatedAt: new Date().toISOString(),
    counts: {
      total: items.length,
      loadingscreen: items.filter((i) => i.category === "loadingscreen").length,
      video: items.filter((i) => i.category === "video").length,
      videoReady: readyVideos,
      illustration: items.filter((i) => i.category === "illustration").length,
      vcExclusive: items.filter((i) => i.siteScope === "vc").length,
    },
    items,
  };

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");

  const mb = (b) => (b / (1024 * 1024)).toFixed(2);
  console.log(
    `[gallery] Static export done: ${staticJobs.length} images | source=${mb(totalSrcBytes)} MB -> full=${mb(totalFullBytes)} MB + thumb=${mb(totalThumbBytes)} MB`,
  );
  console.log(
    `[gallery] Manifest written: ${MANIFEST_PATH} (total=${manifest.counts.total}, LS=${manifest.counts.loadingscreen}, ILL=${manifest.counts.illustration}, VID=${manifest.counts.video} [ready=${readyVideos}])`,
  );
}

main();
