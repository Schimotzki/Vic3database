import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const ROOT_DIR = __dirname;
const REPO_ROOT = path.resolve(ROOT_DIR, "..");
const LEGACY_SITE_DIRS = (() => {
  const dirs = [path.resolve(REPO_ROOT, "site")];
  // When running inside a git worktree, ignored runtime datasets/assets live in the main repo's site/
  const gitMarker = path.resolve(REPO_ROOT, ".git");
  try {
    if (fs.existsSync(gitMarker) && fs.statSync(gitMarker).isFile()) {
      const content = fs.readFileSync(gitMarker, "utf8");
      const match = /gitdir:\s*(.+)/i.exec(content);
      if (match) {
        const gitDir = path.resolve(REPO_ROOT, match[1].trim());
        const commonDirPath = path.resolve(gitDir, "commondir");
        const commonDir = fs.existsSync(commonDirPath)
          ? path.resolve(gitDir, fs.readFileSync(commonDirPath, "utf8").trim())
          : path.resolve(gitDir, "..", "..");
        const mainRepoRoot = path.resolve(commonDir, "..");
        const mainSiteDir = path.resolve(mainRepoRoot, "site");
        if (fs.existsSync(mainSiteDir) && !dirs.includes(mainSiteDir)) {
          dirs.push(mainSiteDir);
        }
      }
    }
  } catch {
    // Ignore gitdir lookup failures and fall back to local site/
  }
  return dirs;
})();
const LEGACY_APP_DIR = path.resolve(LEGACY_SITE_DIRS[0], "app");

const MIME_TYPES: Record<string, string> = {
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

const OUT_DIR = path.resolve(REPO_ROOT, "dist-v2");
const PUBLIC_DIR = path.resolve(ROOT_DIR, "public");

const STATIC_ROOT_PREFIXES = [
  "/assets/",
  "/app/",
  "/styles/",
  "/data/",
  "/i18n/",
  "/versions/",
  "/locales/",
  "/seo-meta/",
  "/sitemaps/",
];

const STATIC_ASSET_EXTENSIONS = new Set([
  ".js",
  ".mjs",
  ".json",
  ".css",
  ".svg",
  ".png",
  ".webp",
  ".mp4",
  ".webm",
  ".jpg",
  ".jpeg",
  ".gif",
  ".ico",
  ".woff2",
  ".woff",
  ".ttf",
  ".webmanifest",
  ".map",
  ".txt",
  ".xml",
]);

const STATIC_ROOT_FILES = new Set([
  "/versions.js",
  "/announcement-data.js",
  "/news-data.js",
  "/site-manifest.js",
  "/site.webmanifest",
]);

const SUBSITE_DATA_PREFIXES = [
  "/vc/",
  "/explorable-real-world-resources/",
  "/ra/",
  "/tr-rr-compat/",
];

function findInLegacySites(relPath: string): string | null {
  for (const baseDir of LEGACY_SITE_DIRS) {
    const full = path.resolve(baseDir, relPath);
    if (
      (full === baseDir || full.startsWith(baseDir + path.sep)) &&
      fs.existsSync(full) &&
      fs.statSync(full).isFile()
    ) {
      return full;
    }
  }
  return null;
}

function findInDir(baseDir: string, relPath: string): string | null {
  const full = path.resolve(baseDir, relPath);
  if (
    (full === baseDir || full.startsWith(baseDir + path.sep)) &&
    fs.existsSync(full) &&
    fs.statSync(full).isFile()
  ) {
    return full;
  }
  return null;
}

function isLegacyStaticRequest(pathname: string): boolean {
  if (pathname.startsWith("/legacy-app/") || pathname.startsWith("/legacy-styles/")) {
    return true;
  }
  if (STATIC_ROOT_FILES.has(pathname)) {
    return true;
  }
  if (STATIC_ROOT_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return true;
  }
  if (SUBSITE_DATA_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    const ext = path.extname(pathname).toLowerCase();
    if (ext && STATIC_ASSET_EXTENSIONS.has(ext)) {
      return true;
    }
  }
  return false;
}

function resolveLegacyAssetPath(rawUrl: string): { pathname: string; isStatic: boolean; filePath: string | null } {
  let pathname = "/";
  try {
    pathname = decodeURIComponent(rawUrl.split("?")[0] || "/");
  } catch {
    pathname = rawUrl.split("?")[0] || "/";
  }

  if (pathname.startsWith("/legacy-app/")) {
    const rel = pathname.slice("/legacy-app/".length);
    return { pathname, isStatic: true, filePath: findInLegacySites(path.join("app", rel)) };
  }

  if (pathname.startsWith("/legacy-styles/")) {
    const rel = pathname.slice("/legacy-styles/".length);
    return { pathname, isStatic: true, filePath: findInLegacySites(path.join("styles", rel)) };
  }

  if (STATIC_ROOT_FILES.has(pathname)) {
    return { pathname, isStatic: true, filePath: findInLegacySites(pathname.slice(1)) };
  }

  if (STATIC_ROOT_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return { pathname, isStatic: true, filePath: findInLegacySites(pathname.slice(1)) };
  }

  // Subsite static data chunks & assets (e.g. /explorable-real-world-resources/data-regions.js)
  if (SUBSITE_DATA_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    const ext = path.extname(pathname).toLowerCase();
    if (ext && STATIC_ASSET_EXTENSIONS.has(ext)) {
      return { pathname, isStatic: true, filePath: findInLegacySites(pathname.slice(1)) };
    }
  }

  return { pathname, isStatic: isLegacyStaticRequest(pathname), filePath: null };
}

function createLegacySiteMiddleware(mode: "dev" | "preview") {
  return function legacySiteMiddleware(
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ): void {
    if (!req.url || (req.method !== "GET" && req.method !== "HEAD")) {
      next();
      return;
    }
    const { pathname, isStatic, filePath } = resolveLegacyAssetPath(req.url);
    if (!filePath) {
      if (isStatic) {
        const rel = pathname.replace(/^\/+/, "");
        // Allow Vite's own built assets in dist-v2 (preview) or web/public (dev) to be served normally
        if (mode === "preview" && findInDir(OUT_DIR, rel)) {
          next();
          return;
        }
        if (mode === "dev" && findInDir(PUBLIC_DIR, rel)) {
          next();
          return;
        }
        res.statusCode = 404;
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        if (req.method === "HEAD") {
          res.end();
        } else {
          res.end("Not Found");
        }
        return;
      }
      next();
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const stat = fs.statSync(filePath);
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    res.setHeader("Content-Type", contentType);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "no-store");

    const rangeHeader = req.headers.range;
    if (rangeHeader && stat.size > 0) {
      const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
      if (match) {
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(stat.size - 1, Number(match[2])) : stat.size - 1;
        if (!Number.isNaN(start) && !Number.isNaN(end) && start <= end && start < stat.size) {
          res.statusCode = 206;
          res.setHeader("Content-Range", `bytes ${start}-${end}/${stat.size}`);
          res.setHeader("Content-Length", String(end - start + 1));
          if (req.method === "HEAD") {
            res.end();
            return;
          }
          fs.createReadStream(filePath, { start, end }).pipe(res);
          return;
        }
        res.statusCode = 416;
        res.setHeader("Content-Range", `bytes */${stat.size}`);
        res.end();
        return;
      }
    }

    res.statusCode = 200;
    res.setHeader("Content-Length", String(stat.size));
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  };
}

function serveLegacySiteAssets(): Plugin {
  return {
    name: "vic3-serve-legacy-site-assets",
    configureServer(server) {
      server.middlewares.use(createLegacySiteMiddleware("dev"));
    },
    configurePreviewServer(server) {
      server.middlewares.use(createLegacySiteMiddleware("preview"));
    },
  };
}

export default defineConfig({
  root: ROOT_DIR,
  base: "/",
  plugins: [react(), serveLegacySiteAssets()],
  resolve: {
    alias: {
      "@": path.resolve(ROOT_DIR, "src"),
      "@legacy-app": LEGACY_APP_DIR,
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    fs: {
      allow: [REPO_ROOT],
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 4960,
  },
  build: {
    outDir: path.resolve(REPO_ROOT, "dist-v2"),
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom"],
        },
      },
    },
  },
});
