import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SITE_DIR = path.join(ROOT, "site");

function parseArgs(argv) {
  const args = {
    version: "",
    baseline: "",
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--baseline" && argv[i + 1]) {
      args.baseline = argv[++i];
    } else if (a === "--dry-run") {
      args.dryRun = true;
    } else if (!a.startsWith("-") && !args.version) {
      args.version = a;
    }
  }
  return args;
}

function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function walkFiles(baseDir, currentDir = baseDir, out = []) {
  if (!fs.existsSync(currentDir)) return out;
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(baseDir, full, out);
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).replace(/\\/g, "/");
      out.push(rel);
    }
  }
  return out;
}

function isIgnoredReleaseFile(relPath) {
  const base = path.posix.basename(relPath);
  if (base === ".DS_Store" || base === "Thumbs.db") return true;
  if (/^debug-.*\.png$/i.test(base)) return true;
  if (/\.log$/i.test(base)) return true;
  return false;
}

function autoDetectBaselineSite(explicitBaseline) {
  if (explicitBaseline) {
    const resolved = path.resolve(explicitBaseline);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
      throw new Error(`指定的基线目录不存在: ${resolved}`);
    }
    return resolved;
  }
  const parentDir = path.dirname(ROOT);
  const candidates = fs
    .readdirSync(parentDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^backups-update-.*-1\.\d+\.\d{3}$/.test(d.name))
    .map((d) => {
      const siteSub = path.join(parentDir, d.name, "site");
      const mtimeMs = fs.existsSync(siteSub) ? fs.statSync(siteSub).mtimeMs : 0;
      return { siteSub, mtimeMs };
    })
    .filter((item) => item.mtimeMs > 0)
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
  if (candidates.length) return candidates[0].siteSub;
  return "";
}

function syncSharedFrontend(dryRun) {
  const mainAppDir = path.join(SITE_DIR, "app");
  const mainAppFiles = fs.readdirSync(mainAppDir).filter((f) => f.endsWith(".js"));
  const appTargets = [
    { dir: path.join(SITE_DIR, "vc", "app"), ignore: new Set() },
    { dir: path.join(SITE_DIR, "ra", "app"), ignore: new Set() },
    { dir: path.join(SITE_DIR, "explorable-real-world-resources", "app"), ignore: new Set(["trigger-renderer.js"]) },
    { dir: path.join(SITE_DIR, "tr-rr-compat", "app"), ignore: new Set(["trigger-renderer.js"]), onlyExisting: true },
    { dir: path.join(ROOT, "Victorian Century Database", "app"), ignore: new Set() },
  ];
  let syncedCount = 0;
  for (const file of mainAppFiles) {
    const src = path.join(mainAppDir, file);
    const srcHash = sha256File(src);
    for (const target of appTargets) {
      if (target.ignore.has(file)) continue;
      const dst = path.join(target.dir, file);
      if (target.onlyExisting && !fs.existsSync(dst)) continue;
      if (!fs.existsSync(dst) || sha256File(dst) !== srcHash) {
        if (!dryRun) {
          fs.mkdirSync(path.dirname(dst), { recursive: true });
          fs.copyFileSync(src, dst);
        }
        syncedCount += 1;
      }
    }
  }

  // ERWR 的 locales/ui.*.js 含有手工维护的 erwr.* 专属词条，不能用主站词库覆盖（tr-rr-compat 由其构建脚本合并生成）。
  const localeFiles = ["ui.zh-Hans.js", "ui.en.js"];
  const localeDirs = [
    path.join(SITE_DIR, "vc", "locales"),
    path.join(SITE_DIR, "ra", "locales"),
    path.join(ROOT, "Victorian Century Database", "locales"),
  ];
  for (const file of localeFiles) {
    const src = path.join(SITE_DIR, "locales", file);
    const srcHash = sha256File(src);
    for (const dir of localeDirs) {
      const dst = path.join(dir, file);
      if (!fs.existsSync(dst) || sha256File(dst) !== srcHash) {
        if (!dryRun) {
          fs.mkdirSync(path.dirname(dst), { recursive: true });
          fs.copyFileSync(src, dst);
        }
        syncedCount += 1;
      }
    }
  }
  return syncedCount;
}

function runNodeScript(relScript) {
  execFileSync(process.execPath, [path.join(ROOT, relScript)], { cwd: ROOT, stdio: "inherit" });
}

function collectChangedFilesRelativeToBaseline(baselineSiteDir) {
  const changed = new Set();
  if (baselineSiteDir) {
    const files = walkFiles(SITE_DIR).filter((rel) => !isIgnoredReleaseFile(rel));
    for (const rel of files) {
      const cur = path.join(SITE_DIR, rel);
      const base = path.join(baselineSiteDir, rel);
      if (!fs.existsSync(base) || sha256File(cur) !== sha256File(base)) {
        changed.add(rel);
      }
    }
    return changed;
  }

  // Fallback when no backup baseline directory is found: inspect git diff vs latest site-1.* tag
  try {
    const tagOut = execFileSync("git", ["tag", "--sort=version:refname", "-l", "site-1.*"], { cwd: ROOT, encoding: "utf8" }).trim();
    const lastTag = tagOut.split(/\r?\n/).filter(Boolean).pop();
    if (lastTag) {
      const diffOut = execFileSync("git", ["diff", "--name-only", lastTag, "--", "site/"], { cwd: ROOT, encoding: "utf8" });
      for (const line of diffOut.split(/\r?\n/)) {
        const cleaned = line.trim().replace(/^site\//, "");
        if (cleaned && !isIgnoredReleaseFile(cleaned) && fs.existsSync(path.join(SITE_DIR, cleaned))) {
          changed.add(cleaned);
        }
      }
    }
    const untracked = execFileSync("git", ["ls-files", "--others", "--exclude-standard", "site/"], { cwd: ROOT, encoding: "utf8" });
    for (const line of untracked.split(/\r?\n/)) {
      const cleaned = line.trim().replace(/^site\//, "");
      if (cleaned && !isIgnoredReleaseFile(cleaned) && fs.existsSync(path.join(SITE_DIR, cleaned))) {
        changed.add(cleaned);
      }
    }
  } catch {
    // Ignore git fallback failure
  }
  return changed;
}

function refreshHtmlTokens(htmlPath, sitePrefix, changedSitePaths, releaseToken, forceRefs = new Set(), dryRun = false) {
  const original = fs.readFileSync(htmlPath, "utf8");
  let stylesNeedBump = false;
  for (const rel of changedSitePaths) {
    if (rel === `${sitePrefix}styles.css` || rel.startsWith(`${sitePrefix}styles/`)) {
      stylesNeedBump = true;
      break;
    }
  }

  const updated = original.replace(
    /((?:src|href)=")([^"?#\s]+\.(?:js|css|json|webmanifest|png|webp|svg|ico))(?:\?v=([^"\s]*))?(")/gi,
    (full, prefix, refPath, oldToken, suffix) => {
      if (/^(?:https?:|data:|\/\/)/i.test(refPath)) return full;
      const siteRel = `${sitePrefix}${refPath.replace(/^\.\//, "")}`;
      const isForced = forceRefs.has(refPath) || (refPath === "styles.css" && stylesNeedBump);
      const isChanged = changedSitePaths.has(siteRel);
      if (!isForced && !isChanged) return full;
      if (oldToken === releaseToken) return full;
      return `${prefix}${refPath}?v=${releaseToken}${suffix}`;
    }
  );

  if (updated !== original && !dryRun) {
    fs.writeFileSync(htmlPath, updated, "utf8");
  }
  return updated !== original;
}

function syncErwrSiteVersion(version, dryRun) {
  const erwrDir = path.join(SITE_DIR, "explorable-real-world-resources");
  const compatDir = path.join(SITE_DIR, "tr-rr-compat");
  const targets = [
    {
      file: path.join(erwrDir, "site-manifest.js"),
      transform: (text) => text
        .replace(/("?siteVersion"?\s*:\s*)"[^"]+"/, `$1"${version}"`)
        .replace(/"erwr\.siteVersionBadge":\s*"[^"]+"/g, `"erwr.siteVersionBadge": "v${version}"`)
        .replace(/"erwr\.siteVersionLine":\s*"站点 v[^"]+"/g, `"erwr.siteVersionLine": "站点 v${version} · 游戏基线 1.15.3"`)
        .replace(/"erwr\.siteVersionLine":\s*"Site v[^"]+"/g, `"erwr.siteVersionLine": "Site v${version} · Base Game 1.15.3"`),
    },
    {
      file: path.join(erwrDir, "victorian-century-config.js"),
      transform: (text) => text.replace(/("?siteVersion"?\s*:\s*)"[^"]+"/, `$1"${version}"`),
    },
    {
      file: path.join(erwrDir, "index.html"),
      transform: (text) => text
        .replace(/(<span class="erwr-version-badge"[^>]*title="站点 v)[\d.]+([^"]*"[^>]*>)v[\d.]+(<\/span>)/, `$1${version}$2v${version}$3`)
        .replace(/(<p class="erwr-version-footer"[^>]*>站点 v)[\d.]+([^<]*<\/p>)/, `$1${version}$2`),
    },
    {
      file: path.join(erwrDir, "locales", "ui.zh-Hans.js"),
      transform: (text) => text
        .replace(/"erwr\.siteVersionBadge":\s*"[^"]+"/, `"erwr.siteVersionBadge": "v${version}"`)
        .replace(/"erwr\.siteVersionLine":\s*"站点 v[^"]+"/, `"erwr.siteVersionLine": "站点 v${version} · 游戏基线 1.15.3"`),
    },
    {
      file: path.join(erwrDir, "locales", "ui.en.js"),
      transform: (text) => text
        .replace(/"erwr\.siteVersionBadge":\s*"[^"]+"/, `"erwr.siteVersionBadge": "v${version}"`)
        .replace(/"erwr\.siteVersionLine":\s*"Site v[^"]+"/, `"erwr.siteVersionLine": "Site v${version} · Base Game 1.15.3"`),
    },
    {
      file: path.join(compatDir, "site-manifest.js"),
      transform: (text) => text
        .replace(/("erwr\.siteVersionLine":\s*"站点 v)[\d.]+(\s*·\s*兼容包[^"]+")/g, `$1${version}$2`)
        .replace(/("erwr\.siteVersionLine":\s*"Site v)[\d.]+(\s*·\s*Compat[^"]+")/g, `$1${version}$2`),
    },
    {
      file: path.join(compatDir, "index.html"),
      transform: (text) => text
        .replace(/(title="站点 v)[\d.]+(\s*·\s*兼容包[^"]*")/g, `$1${version}$2`)
        .replace(/(<p class="erwr-version-footer"[^>]*>站点 v)[\d.]+(\s*·\s*兼容包[^<]*<\/p>)/, `$1${version}$2`),
    },
    {
      file: path.join(compatDir, "locales", "ui.zh-Hans.js"),
      transform: (text) => text
        .replace(/("erwr\.siteVersionLine":\s*"站点 v)[\d.]+(\s*·\s*兼容包[^"]+")/g, `$1${version}$2`),
    },
    {
      file: path.join(compatDir, "locales", "ui.en.js"),
      transform: (text) => text
        .replace(/("erwr\.siteVersionLine":\s*"Site v)[\d.]+(\s*·\s*Compat[^"]+")/g, `$1${version}$2`),
    },
  ];
  for (const target of targets) {
    if (!fs.existsSync(target.file)) continue;
    const prev = fs.readFileSync(target.file, "utf8");
    const next = target.transform(prev);
    if (next !== prev && !dryRun) {
      fs.writeFileSync(target.file, next, "utf8");
    }
  }
}

function refreshStylesCssTokens(cssTargets, changedSitePaths, releaseToken, dryRun = false) {
  const updatedCss = [];
  for (const target of cssTargets) {
    if (!fs.existsSync(target.file)) continue;
    const original = fs.readFileSync(target.file, "utf8");
    const updated = original.replace(
      /(@import\s+url\(["'])(styles\/[^"?#\s]+\.css)(?:\?v=([^"'\s)]*))?(["']\);)/gi,
      (full, prefix, refPath, oldToken, suffix) => {
        const siteRel = `${target.prefix}${refPath}`;
        if (!changedSitePaths.has(siteRel)) return full;
        if (oldToken === releaseToken) return full;
        return `${prefix}${refPath}?v=${releaseToken}${suffix}`;
      }
    );
    if (updated !== original) {
      if (!dryRun) fs.writeFileSync(target.file, updated, "utf8");
      changedSitePaths.add(`${target.prefix}styles.css`);
      updatedCss.push(path.relative(ROOT, target.file).replace(/\\/g, "/"));
    }
  }
  return updatedCss;
}

function syncStandaloneVcMirror(dryRun) {
  const vcPublishedDir = path.join(SITE_DIR, "vc");
  const vcStandaloneDir = path.join(ROOT, "Victorian Century Database");
  if (!fs.existsSync(vcStandaloneDir)) return;
  for (const rel of ["index.html", "site-manifest.js", "styles.css"]) {
    const src = path.join(vcPublishedDir, rel);
    const dst = path.join(vcStandaloneDir, rel);
    if (!fs.existsSync(src)) continue;
    if (!fs.existsSync(dst) || sha256File(src) !== sha256File(dst)) {
      if (!dryRun) fs.copyFileSync(src, dst);
    }
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.version || !/^\d+\.\d+\.\d{3}$/.test(args.version)) {
    console.error("用法: node scripts/prepare_release.mjs <版本，如 1.13.000> [--baseline <基线site目录>] [--dry-run]");
    process.exit(2);
  }

  const releaseToken = `site-${args.version}`;
  const baselineDir = autoDetectBaselineSite(args.baseline);

  syncErwrSiteVersion(args.version, args.dryRun);
  const syncedFiles = syncSharedFrontend(args.dryRun);
  if (!args.dryRun) {
    runNodeScript("scripts/build_announcements_data.mjs");
    runNodeScript("scripts/build_seo_meta.mjs");
  }

  const changedBeforeHtml = collectChangedFilesRelativeToBaseline(baselineDir);

  const cssTargets = [
    { file: path.join(SITE_DIR, "styles.css"), prefix: "" },
    { file: path.join(SITE_DIR, "vc", "styles.css"), prefix: "vc/" },
    { file: path.join(SITE_DIR, "ra", "styles.css"), prefix: "ra/" },
    { file: path.join(SITE_DIR, "explorable-real-world-resources", "styles.css"), prefix: "explorable-real-world-resources/" },
    { file: path.join(SITE_DIR, "tr-rr-compat", "styles.css"), prefix: "tr-rr-compat/" },
  ];
  const cssUpdated = refreshStylesCssTokens(cssTargets, changedBeforeHtml, releaseToken, args.dryRun);

  const htmlTargets = [
    { file: path.join(SITE_DIR, "index.html"), prefix: "", force: new Set(["styles.css", "announcement-data.js"]) },
    { file: path.join(SITE_DIR, "vc", "index.html"), prefix: "vc/", force: new Set(["styles.css"]) },
    { file: path.join(SITE_DIR, "ra", "index.html"), prefix: "ra/", force: new Set(["styles.css"]) },
    { file: path.join(SITE_DIR, "explorable-real-world-resources", "index.html"), prefix: "explorable-real-world-resources/", force: new Set(["styles.css"]) },
    { file: path.join(SITE_DIR, "tr-rr-compat", "index.html"), prefix: "tr-rr-compat/", force: new Set(["styles.css"]) },
  ];

  const htmlUpdated = [];
  for (const t of htmlTargets) {
    if (fs.existsSync(t.file) && refreshHtmlTokens(t.file, t.prefix, changedBeforeHtml, releaseToken, t.force, args.dryRun)) {
      htmlUpdated.push(path.relative(ROOT, t.file).replace(/\\/g, "/"));
    }
  }
  syncStandaloneVcMirror(args.dryRun);

  const finalChanged = [...collectChangedFilesRelativeToBaseline(baselineDir)].sort();
  const workDir = path.resolve(ROOT, "..", "deploy-work", args.version);
  const listFile = path.join(workDir, "publish-files.txt");
  if (!args.dryRun) {
    fs.mkdirSync(workDir, { recursive: true });
    fs.writeFileSync(listFile, finalChanged.length ? `${finalChanged.join("\n")}\n` : "", "utf8");
  }

  const breakdown = {
    main: finalChanged.filter((f) => !f.startsWith("vc/") && !f.startsWith("ra/") && !f.startsWith("explorable-real-world-resources/") && !f.startsWith("tr-rr-compat/")).length,
    vc: finalChanged.filter((f) => f.startsWith("vc/")).length,
    ra: finalChanged.filter((f) => f.startsWith("ra/")).length,
    erwr: finalChanged.filter((f) => f.startsWith("explorable-real-world-resources/")).length,
    trrr: finalChanged.filter((f) => f.startsWith("tr-rr-compat/")).length,
  };

  console.log(JSON.stringify({
    prepare_release: "ok",
    version: args.version,
    token: releaseToken,
    dryRun: args.dryRun,
    baselineDir: baselineDir || "(git tag fallback)",
    syncedSharedFiles: syncedFiles,
    cssUpdated,
    htmlUpdated,
    publishFileCount: finalChanged.length,
    breakdown,
    publishListFile: path.relative(ROOT, listFile).replace(/\\/g, "/"),
    nextCommands: [
      `scripts/deploy_release.sh prepare ${args.version} ../deploy-work/${args.version}/publish-files.txt`,
      `scripts/deploy_release.sh switch ${args.version} ../deploy-work/${args.version}/publish-files.txt`,
      `node scripts/verify_live.mjs ${args.version} ../deploy-work/${args.version}/publish-files.txt`,
    ],
  }, null, 2));
}

main();
