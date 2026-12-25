import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  LOCALE_LIST,
  getLocaleConfig,
  localeToSegment,
  parseAcceptLanguageHeader,
  segmentToLocale,
} from "../scripts/lib/locales-config.mjs";

const MIME_TYPES = Object.freeze({
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
});

const SITE_DEFINITIONS = Object.freeze({
  vic3: {
    id: "vic3",
    theme: "vanilla",
    slug: "",
    baseHref: "/",
    htmlRelPath: "index.html",
    metaRelPath: "seo-meta/meta-vic3.json",
    supportsSearch: true,
    supportsNews: true,
  },
  vc: {
    id: "vc",
    theme: "vc",
    slug: "vc",
    baseHref: "/vc/",
    htmlRelPath: "vc/index.html",
    metaRelPath: "seo-meta/meta-vc.json",
    supportsSearch: true,
    supportsNews: true,
  },
  ra: {
    id: "ra",
    theme: "ra",
    slug: "ra",
    baseHref: "/ra/",
    htmlRelPath: "ra/index.html",
    metaRelPath: "seo-meta/meta-ra.json",
    supportsSearch: true,
    supportsNews: false,
  },
  erwr: {
    id: "erwr",
    theme: "erwr",
    slug: "explorable-real-world-resources",
    baseHref: "/explorable-real-world-resources/",
    htmlRelPath: "explorable-real-world-resources/index.html",
    metaRelPath: "seo-meta/meta-erwr.json",
    supportsSearch: true,
    supportsNews: false,
  },
  trrr: {
    id: "trrr",
    theme: "trrr",
    slug: "tr-rr-compat",
    baseHref: "/tr-rr-compat/",
    htmlRelPath: "tr-rr-compat/index.html",
    metaRelPath: "seo-meta/meta-trrr.json",
    supportsSearch: true,
    supportsNews: false,
  },
});

const SUBSITE_SLUG_MAP = Object.freeze({
  vc: "vc",
  ra: "ra",
  "explorable-real-world-resources": "erwr",
  "tr-rr-compat": "trrr",
});

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeDecode(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function parseAcceptLanguage(header) {
  const matched = parseAcceptLanguageHeader(header, "en");
  return localeToSegment(matched);
}

function resolveRequestLocalePreference(req, queryParams) {
  const queryLang = (queryParams.get("lang") || "").trim();
  const matchedQuery = segmentToLocale(queryLang);
  if (matchedQuery) return localeToSegment(matchedQuery);
  return parseAcceptLanguage(req.headers["accept-language"]);
}

function resolveOrigin(req, configuredOrigin) {
  if (configuredOrigin) return String(configuredOrigin).replace(/\/+$/, "");
  const protoHeader = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const proto = protoHeader === "https" || protoHeader === "http" ? protoHeader : "http";
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "www.vic3database.org").split(",")[0].trim();
  return `${proto}://${host}`;
}

export function loadMetaStore(siteDir) {
  const resolvedSiteDir = path.resolve(siteDir);
  const sites = {};
  const templates = {};
  const entryCounts = {};
  for (const def of Object.values(SITE_DEFINITIONS)) {
    const htmlPath = path.join(resolvedSiteDir, def.htmlRelPath);
    const metaPath = path.join(resolvedSiteDir, def.metaRelPath);
    templates[def.id] = fs.existsSync(htmlPath) ? fs.readFileSync(htmlPath, "utf8") : "";
    if (fs.existsSync(metaPath)) {
      const parsed = JSON.parse(fs.readFileSync(metaPath, "utf8"));
      sites[def.id] = parsed;
      entryCounts[def.id] = Object.keys(parsed.routes || {}).length;
    } else {
      sites[def.id] = { siteId: def.id, slug: def.slug, defaultImage: "", siteName: [def.id, def.id], routes: {} };
      entryCounts[def.id] = 0;
    }
  }
  return {
    siteDir: resolvedSiteDir,
    sites,
    templates,
    entryCounts,
    loadedAt: new Date().toISOString(),
  };
}

function buildCanonicalPath(langSeg, slug, routePath) {
  const parts = [langSeg];
  if (slug) parts.push(slug);
  if (routePath) {
    for (const seg of routePath.split("/").filter(Boolean)) {
      parts.push(encodeURIComponent(seg));
    }
  }
  return `/${parts.join("/")}${routePath ? "" : "/"}`;
}

function lookupMetaEntry(store, siteDef, routeSegments, langIndex) {
  const siteMeta = store.sites[siteDef.id];
  const routes = siteMeta?.routes || {};
  const siteTitle = siteMeta?.siteName?.[langIndex] || siteDef.id;
  const decoded = routeSegments.map(safeDecode);
  const rawRouteKey = decoded.join("/");

  if (!decoded.length || rawRouteKey === "home" || rawRouteKey === "index.html") {
    return { status: 200, routeKey: "", entry: routes[""] || null };
  }
  if (rawRouteKey === "settings") {
    const title = langIndex === 1 ? `Settings — ${siteTitle}` : `设置 — ${siteTitle}`;
    return {
      status: 200,
      routeKey: "settings",
      entry: { t: [title, title], d: routes[""]?.d || [title, title] },
    };
  }
  if (rawRouteKey === "about") {
    const title = langIndex === 1 ? `About — ${siteTitle}` : `关于 — ${siteTitle}`;
    return {
      status: 200,
      routeKey: "about",
      entry: { t: [title, title], d: routes[""]?.d || [title, title] },
    };
  }
  if (Object.hasOwn(routes, rawRouteKey)) {
    return { status: 200, routeKey: rawRouteKey, entry: routes[rawRouteKey] };
  }
  if (decoded[0] === "country" && decoded.length === 2) {
    const normalizedKey = `country/${decoded[1].toUpperCase()}`;
    if (Object.hasOwn(routes, normalizedKey)) {
      return { status: 200, routeKey: normalizedKey, entry: routes[normalizedKey] };
    }
  }
  if (decoded[0] === "search" && siteDef.supportsSearch) {
    const titleZh = `全站搜索 — ${siteMeta?.siteName?.[0] || siteDef.id}`;
    const titleEn = `Global Search — ${siteMeta?.siteName?.[1] || siteDef.id}`;
    return {
      status: 200,
      routeKey: rawRouteKey,
      entry: {
        t: [titleZh, titleEn],
        d: routes[""]?.d || [titleZh, titleEn],
      },
    };
  }
  if (decoded[0] === "news" && decoded.length === 2 && siteDef.supportsNews) {
    const titleZh = `${decoded[1]} · 公告与开发日志 — ${siteMeta?.siteName?.[0] || siteDef.id}`;
    const titleEn = `${decoded[1]} · Dev Diaries & News — ${siteMeta?.siteName?.[1] || siteDef.id}`;
    return {
      status: 200,
      routeKey: rawRouteKey,
      entry: {
        t: [titleZh, titleEn],
        d: routes.news?.d || routes[""]?.d || [titleZh, titleEn],
      },
    };
  }

  // Vic3database 2.x clean routes not yet emitted by legacy 1.x seo-meta snapshots
  const isFullBoardSite = siteDef.id === "vic3" || siteDef.id === "vc";
  const v2StaticRoutes = {
    diff: {
      allSites: true,
      zh: "版本与模组对比",
      en: "Version & Mod Diff",
      descZh: "按实体类别逐项对比不同游戏版本与模组间的数值、机制和脚本变化。",
      descEn: "Compare entity-level values, mechanics, and script diffs across game versions and mods.",
    },
    loc: {
      allSites: true,
      zh: "多语词条查表",
      en: "12-Locale Localization Lookup",
      descZh: "检索 Victoria 3 原版与模组 12 语种官方本地化词条与技术键名。",
      descEn: "Search official Victoria 3 and mod localization entries across 12 languages.",
    },
    gallery: {
      allSites: false,
      zh: "美术画廊与事件动画",
      en: "Art Gallery & Event Cinematics",
      descZh: "浏览 Victoria 3 载入画面、事件插画、概念艺术与高清事件动画。",
      descEn: "Browse Victoria 3 loading screens, event illustrations, concept art, and event cinematics.",
    },
    modifiers: {
      allSites: false,
      zh: "修正词条反向总览",
      en: "Modifier Reverse Index",
      descZh: "按修正词条反查所有来源（法律、科技、公司、建筑、特质与决议）。",
      descEn: "Reverse-lookup every modifier across laws, technologies, companies, buildings, and traits.",
    },
    "technology/simulator": {
      allSites: false,
      zh: "科技研究模拟器",
      en: "Technology Research Simulator",
      descZh: "模拟 Victoria 3 创新点、科技扩散队列与目标科技研究耗时规划。",
      descEn: "Simulate Victoria 3 innovation, technology spread queues, and target research timelines.",
    },
    "pop/needs": {
      allSites: false,
      zh: "人群消费需求表",
      en: "Pop Needs & Wealth Ranges",
      descZh: "查看各生活水平财富区间的人群消费需求权重、商品替代关系与上限。",
      descEn: "Inspect pop need weights, goods substitution ratios, and caps across wealth levels.",
    },
    "pop/qualifications": {
      allSites: false,
      zh: "人群资质与晋升公式",
      en: "Pop Qualifications & Promotion",
      descZh: "查询与模拟不同职业的人群资质阈值、晋升计算公式与相关修正。",
      descEn: "Inspect and simulate pop qualification thresholds, promotion formulas, and modifiers.",
    },
    "military/army/composer": {
      allSites: false,
      zh: "陆军配编器",
      en: "Army Composer",
      descZh: "规划 Victoria 3 陆军编队兵种配比、动员选项与综合战力成本。",
      descEn: "Compose Victoria 3 army formations, mobilization options, and combat stats.",
    },
    "military/army/tactics": {
      allSites: false,
      zh: "命令与战况",
      en: "Battle Tactics & Combat Width",
      descZh: "查看陆军将领命令、战斗状况概率与地形战场宽度计算规则。",
      descEn: "Review commander orders, battle conditions, and terrain combat width mechanics.",
    },
    "military/navy/composer": {
      allSites: false,
      zh: "舰队配船器",
      en: "Navy Composer",
      descZh: "规划 Victoria 3 海军舰队编成、舰船改装与火力投送属性。",
      descEn: "Compose Victoria 3 naval fleets, ship modifications, and combat metrics.",
    },
    "building/production-methods": {
      allSites: false,
      zh: "生产方式总览",
      en: "Production Methods",
      descZh: "浏览全部建筑生产方式的原料消耗、产出与雇佣结构对比。",
      descEn: "Browse building production methods, input/output goods, and employment profiles.",
    },
    "building/subsistence-map": {
      allSites: false,
      zh: "自给建筑分布地图",
      en: "Subsistence Buildings Map",
      descZh: "按地区查看全球各类自给农场与牧场的分布与产出特征。",
      descEn: "Explore the global distribution of subsistence farms and pastures by state region.",
    },
  };

  const matchedV2Key = Object.hasOwn(v2StaticRoutes, rawRouteKey)
    ? rawRouteKey
    : Object.hasOwn(v2StaticRoutes, decoded.slice(0, 2).join("/"))
      ? decoded.slice(0, 2).join("/")
      : Object.hasOwn(v2StaticRoutes, decoded[0])
        ? decoded[0]
        : "";
  if (matchedV2Key) {
    const spec = v2StaticRoutes[matchedV2Key];
    if (spec.allSites || isFullBoardSite) {
      const siteNameZh = siteMeta?.siteName?.[0] || siteDef.id;
      const siteNameEn = siteMeta?.siteName?.[1] || siteDef.id;
      return {
        status: 200,
        routeKey: rawRouteKey,
        entry: {
          t: [`${spec.zh} — ${siteNameZh}`, `${spec.en} — ${siteNameEn}`],
          d: [spec.descZh, spec.descEn],
        },
      };
    }
  }

  return { status: 404, routeKey: rawRouteKey, entry: null };
}

function injectMetaIntoHtml(html, payload) {
  const {
    langAttr,
    siteTheme,
    baseHref,
    title,
    description,
    canonicalUrl,
    alternates,
    defaultUrl,
    ogImageUrl,
    cardType,
    siteName,
    ogLocale,
    robotsMeta,
  } = payload;

  const normalizedBase = String(baseHref || "/").endsWith("/") ? String(baseHref || "/") : `${baseHref}/`;
  let out = html.replace(/<html\b([^>]*?)\blang=["'][^"']*["']/i, `<html$1lang="${escapeHtml(langAttr)}"`);
  if (siteTheme) {
    if (/<html\b[^>]*\bdata-site=["'][^"']*["']/i.test(out)) {
      out = out.replace(/<html\b([^>]*?)\bdata-site=["'][^"']*["']/i, `<html$1data-site="${escapeHtml(siteTheme)}"`);
    } else {
      out = out.replace(/<html\b/i, `<html data-site="${escapeHtml(siteTheme)}"`);
    }
  }
  out = out.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/\brel=["'](?:icon|apple-touch-icon)["']/i.test(tag)) return tag;
    return tag.replace(
      /(\bhref=["'])[^"']*?(assets\/brand\/(?:favicon-16\.png|favicon-32\.png|apple-touch-icon\.png)(?:\?[^"']*)?)(["'])/i,
      `$1${escapeHtml(normalizedBase)}$2$3`,
    );
  });
  out = out.replace(/<title>[\s\S]*?<\/title>\s*/gi, "");
  out = out.replace(/<meta\s+name=["']description["'][^>]*>\s*/gi, "");
  out = out.replace(/<meta\s+name=["']robots["'][^>]*>\s*/gi, "");
  out = out.replace(/<meta\s+property=["']og:[^"']*["'][^>]*>\s*/gi, "");
  out = out.replace(/<meta\s+name=["']twitter:[^"']*["'][^>]*>\s*/gi, "");
  out = out.replace(/<link\s+rel=["'](?:canonical|alternate)["'][^>]*>\s*/gi, "");
  out = out.replace(/<base\b[^>]*>\s*/gi, "");

  const altLines = (alternates || []).map(
    (alt) => `    <link rel="alternate" hreflang="${escapeHtml(alt.hreflang)}" href="${escapeHtml(alt.url)}">`,
  );

  const headInjectLines = [
    `    <base href="${escapeHtml(baseHref)}">`,
    `    <script>window.__VICDATA_HISTORY_ROUTING__=true;</script>`,
    `    <title>${escapeHtml(title)}</title>`,
    `    <meta name="description" content="${escapeHtml(description)}">`,
    robotsMeta ? `    <meta name="robots" content="${escapeHtml(robotsMeta)}">` : "",
    `    <link rel="canonical" href="${escapeHtml(canonicalUrl)}">`,
    ...altLines,
    `    <link rel="alternate" hreflang="x-default" href="${escapeHtml(defaultUrl || canonicalUrl)}">`,
    `    <meta property="og:type" content="website">`,
    `    <meta property="og:site_name" content="${escapeHtml(siteName)}">`,
    `    <meta property="og:title" content="${escapeHtml(title)}">`,
    `    <meta property="og:description" content="${escapeHtml(description)}">`,
    `    <meta property="og:url" content="${escapeHtml(canonicalUrl)}">`,
    `    <meta property="og:locale" content="${escapeHtml(ogLocale)}">`,
    ogImageUrl ? `    <meta property="og:image" content="${escapeHtml(ogImageUrl)}">` : "",
    `    <meta name="twitter:card" content="${escapeHtml(cardType)}">`,
    `    <meta name="twitter:title" content="${escapeHtml(title)}">`,
    `    <meta name="twitter:description" content="${escapeHtml(description)}">`,
    ogImageUrl ? `    <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}">` : "",
  ].filter(Boolean);

  const viewportMatch = out.match(/<meta\s+name=["']viewport["'][^>]*>/i);
  if (viewportMatch) {
    const insertAt = viewportMatch.index + viewportMatch[0].length;
    out = `${out.slice(0, insertAt)}\n${headInjectLines.join("\n")}${out.slice(insertAt)}`;
  } else {
    out = out.replace(/<head>/i, `<head>\n${headInjectLines.join("\n")}`);
  }

  const noscriptBlock = `    <noscript class="seo-fallback"><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p></main></noscript>`;
  const bodyCloseIdx = out.lastIndexOf("</body>");
  if (bodyCloseIdx >= 0) {
    out = `${out.slice(0, bodyCloseIdx)}${noscriptBlock}\n${out.slice(bodyCloseIdx)}`;
  }
  return out;
}

function tryServeStaticFile(req, res, rootDir, rawPathname) {
  const decodedPath = rawPathname.split("/").map(safeDecode).join("/");
  const relPath = decodedPath.replace(/^\/+/, "");
  if (!relPath) return false;
  const resolved = path.resolve(rootDir, relPath);
  if (resolved !== rootDir && !resolved.startsWith(rootDir + path.sep)) {
    return false;
  }
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;
  const ext = path.extname(resolved).toLowerCase();
  const mime = MIME_TYPES[ext] || "application/octet-stream";
  res.writeHead(200, {
    "Content-Type": mime,
    "Content-Length": stat.size,
    "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=300",
  });
  if (req.method === "HEAD") {
    res.end();
    return true;
  }
  fs.createReadStream(resolved).pipe(res);
  return true;
}

function normalizeRealResourcesRedirect(urlObj, preferredLang) {
  const segments = urlObj.pathname.split("/").filter(Boolean);
  let langSeg = "";
  let idx = 0;
  const firstMatched = segments[0] ? segmentToLocale(segments[0]) : null;
  if (firstMatched) {
    langSeg = localeToSegment(firstMatched);
    idx = 1;
  }
  if (segments[idx] !== "real-resources") return "";
  const finalLang = langSeg || preferredLang || "zh";
  const rest = segments.slice(idx + 1);
  const nextQuery = new URLSearchParams(urlObj.search);
  nextQuery.delete("lang");
  const qs = nextQuery.toString();
  const tail = rest.length ? rest.join("/") : "";
  return `/${finalLang}/explorable-real-world-resources/${tail}${qs ? `?${qs}` : ""}`;
}

function computeStoreFingerprint(siteDir) {
  const relTargets = [
    ".",
    "index.html",
    "vc/index.html",
    "ra/index.html",
    "explorable-real-world-resources/index.html",
    "tr-rr-compat/index.html",
    "seo-meta/meta-vic3.json",
    "seo-meta/meta-vc.json",
    "seo-meta/meta-ra.json",
    "seo-meta/meta-erwr.json",
    "seo-meta/meta-trrr.json",
  ];
  return relTargets
    .map((rel) => {
      const p = rel === "." ? siteDir : path.join(siteDir, rel);
      try {
        const st = fs.statSync(p);
        return `${rel}:${st.dev}:${st.ino}:${Math.trunc(st.mtimeMs)}:${st.size}`;
      } catch {
        return `${rel}:missing`;
      }
    })
    .join("|");
}

export function createMetaServerHandler(options = {}) {
  const siteDir = path.resolve(options.siteDir || "site");
  const configuredOrigin = options.origin || "";
  const serveStatic = options.serveStatic === true;
  const watchIntervalMs = Number.isFinite(Number(options.watchIntervalMs)) ? Number(options.watchIntervalMs) : 0;
  let store = loadMetaStore(siteDir);
  let lastFingerprint = computeStoreFingerprint(siteDir);
  let autoReloadCount = 0;
  const startedAtMs = Date.now();

  const reload = () => {
    store = loadMetaStore(siteDir);
    lastFingerprint = computeStoreFingerprint(siteDir);
    return store;
  };

  let watchTimer = null;
  if (watchIntervalMs > 0) {
    watchTimer = setInterval(() => {
      const nextFingerprint = computeStoreFingerprint(siteDir);
      if (nextFingerprint !== lastFingerprint) {
        try {
          reload();
          autoReloadCount += 1;
        } catch {
          // Skip transient mid-swap state and retry on next tick
        }
      }
    }, watchIntervalMs);
    if (typeof watchTimer.unref === "function") watchTimer.unref();
  }

  const stop = () => {
    if (watchTimer) {
      clearInterval(watchTimer);
      watchTimer = null;
    }
  };

  const handler = (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Method Not Allowed");
      return;
    }

    let urlObj;
    try {
      urlObj = new URL(req.url || "/", "http://127.0.0.1");
    } catch {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Bad Request");
      return;
    }

    const pathname = urlObj.pathname || "/";
    if (pathname === "/healthz") {
      const mem = process.memoryUsage();
      const body = JSON.stringify({
        ok: true,
        loadedAt: store.loadedAt,
        autoReloadCount,
        sites: Object.keys(store.sites),
        entryCounts: store.entryCounts,
        rssMB: Number((mem.rss / (1024 * 1024)).toFixed(2)),
        heapUsedMB: Number((mem.heapUsed / (1024 * 1024)).toFixed(2)),
        uptimeSec: Math.round((Date.now() - startedAtMs) / 1000),
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      if (req.method === "HEAD") res.end();
      else res.end(body);
      return;
    }

    const preferredLang = resolveRequestLocalePreference(req, urlObj.searchParams);
    const rrRedirect = normalizeRealResourcesRedirect(urlObj, preferredLang);
    if (rrRedirect) {
      res.writeHead(301, { Location: rrRedirect, "Cache-Control": "public, max-age=3600" });
      res.end();
      return;
    }

    // 直接访问静态物理文件（包括 index.html / robots.txt / sitemap.xml / assets/* / app/* 等）
    if (serveStatic && pathname !== "/" && !/^\/(?:vc|ra|explorable-real-world-resources|tr-rr-compat)\/?$/i.test(pathname)) {
      if (tryServeStaticFile(req, res, store.siteDir, pathname)) return;
    }

    // 静态资产扩展名（排除 .html）未命中磁盘文件时直接返回 404，绝不误跳转为语言路由 HTML
    if (/\.(?:png|webp|jpg|jpeg|gif|svg|ico|css|js|mjs|json|webmanifest|woff2?|ttf|map|zip)$/i.test(pathname)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      if (req.method === "HEAD") res.end();
      else res.end("Not Found");
      return;
    }

    const segments = pathname.split("/").filter(Boolean);
    const firstSegRaw = segments[0] || "";
    const matchedFirstLocale = firstSegRaw ? segmentToLocale(firstSegRaw) : null;

    if (!matchedFirstLocale) {
      const nextQuery = new URLSearchParams(urlObj.search);
      nextQuery.delete("lang");
      const qs = nextQuery.toString();
      const targetPath = segments.length ? `/${preferredLang}/${segments.join("/")}` : `/${preferredLang}/`;
      res.writeHead(302, {
        Location: `${targetPath}${qs ? `?${qs}` : ""}`,
        Vary: "Accept-Language",
        "Cache-Control": "no-store",
      });
      res.end();
      return;
    }

    const localeCfg = getLocaleConfig(matchedFirstLocale);
    const langSeg = localeCfg.urlSegment;
    // Redirect legacy/alias prefixes (e.g. /zh-hans/, /zh-tw/, /pt_br/) to canonical URL segment
    if (firstSegRaw.toLowerCase() !== langSeg) {
      const rest = segments.slice(1).join("/");
      const nextQuery = new URLSearchParams(urlObj.search);
      nextQuery.delete("lang");
      const qs = nextQuery.toString();
      const canonicalRedirect = `/${langSeg}/${rest}${qs ? `?${qs}` : ""}`;
      res.writeHead(301, {
        Location: canonicalRedirect,
        "Cache-Control": "public, max-age=3600",
      });
      res.end();
      return;
    }

    const locale = localeCfg.code;
    // Meta store keeps compact [zh, en] summaries; Chinese locales use index 0, others fall back to English (index 1)
    const langIndex = localeCfg.isChinese ? 0 : 1;

    let siteDef = SITE_DEFINITIONS.vic3;
    let routeSegments = segments.slice(1);
    if (segments[1] && Object.hasOwn(SUBSITE_SLUG_MAP, segments[1])) {
      siteDef = SITE_DEFINITIONS[SUBSITE_SLUG_MAP[segments[1]]];
      routeSegments = segments.slice(2);
    }

    const template = store.templates[siteDef.id];
    if (!template) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`Missing HTML template for site: ${siteDef.id}`);
      return;
    }

    const origin = resolveOrigin(req, configuredOrigin);
    const lookup = lookupMetaEntry(store, siteDef, routeSegments, langIndex);
    const siteMeta = store.sites[siteDef.id];
    const siteName = siteMeta?.siteName?.[langIndex] || siteDef.id;
    const hasVersionParam = Boolean((urlObj.searchParams.get("version") || "").trim());

    let title;
    let description;
    let imageRel;
    let cardType = "summary";
    let robotsMeta = "";

    if (lookup.status === 404) {
      title = langIndex === 1 ? `Page Not Found — ${siteName}` : `页面未找到 — ${siteName}`;
      description = langIndex === 1
        ? `The requested page was not found on ${siteName}.`
        : `在 ${siteName} 中未找到对应的词条或页面。`;
      imageRel = siteMeta?.defaultImage || "";
      robotsMeta = "noindex,nofollow";
    } else {
      const entry = lookup.entry || siteMeta?.routes?.[""] || {};
      title = entry.t?.[langIndex] || entry.t?.[0] || siteName;
      description = entry.d?.[langIndex] || entry.d?.[0] || siteName;
      imageRel = entry.i || siteMeta?.defaultImage || "";
      cardType = entry.c === "l" ? "summary_large_image" : "summary";
      if (hasVersionParam) robotsMeta = "noindex,follow";
    }

    const canonicalPath = buildCanonicalPath(langSeg, siteDef.slug, lookup.routeKey);
    const alternates = LOCALE_LIST.map((loc) => ({
      hreflang: loc.hreflang,
      url: `${origin}${buildCanonicalPath(loc.urlSegment, siteDef.slug, lookup.routeKey)}`,
    }));
    const defaultUrl = alternates.find((a) => a.hreflang === "en")?.url || `${origin}${canonicalPath}`;
    const ogImageUrl = imageRel ? `${origin}${siteDef.baseHref}${imageRel.replace(/^\/+/, "")}` : "";
    const ogLocale = localeCfg.intlLocale.replace(/-/g, "_");

    const html = injectMetaIntoHtml(template, {
      langAttr: locale,
      siteTheme: siteDef.theme,
      baseHref: siteDef.baseHref,
      title,
      description,
      canonicalUrl: `${origin}${canonicalPath}`,
      alternates,
      defaultUrl,
      ogImageUrl,
      cardType,
      siteName,
      ogLocale,
      robotsMeta,
    });

    const buf = Buffer.from(html, "utf8");
    res.writeHead(lookup.status, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Length": buf.byteLength,
      "Cache-Control": "no-cache",
      Vary: "Accept-Language",
    });
    if (req.method === "HEAD") res.end();
    else res.end(buf);
  };

  return {
    handler,
    reload,
    stop,
    getStore: () => store,
  };
}

function parseCliArgs(argv) {
  const args = {
    siteDir: "site",
    host: "127.0.0.1",
    port: 4180,
    origin: "",
    serveStatic: false,
    watchIntervalMs: 5000,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--site" && argv[i + 1]) args.siteDir = argv[++i];
    else if (a === "--host" && argv[i + 1]) args.host = argv[++i];
    else if (a === "--port" && argv[i + 1]) args.port = Number(argv[++i]);
    else if (a === "--origin" && argv[i + 1]) args.origin = argv[++i];
    else if (a === "--serve-static") args.serveStatic = true;
    else if (a === "--watch-ms" && argv[i + 1]) args.watchIntervalMs = Number(argv[++i]);
  }
  return args;
}

const isDirectEntry = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isDirectEntry) {
  const cli = parseCliArgs(process.argv.slice(2));
  const { handler, reload } = createMetaServerHandler(cli);
  const server = http.createServer(handler);

  if (process.platform !== "win32") {
    process.on("SIGHUP", () => {
      const reloaded = reload();
      console.log(JSON.stringify({ event: "sighup_reload", loadedAt: reloaded.loadedAt, entryCounts: reloaded.entryCounts }));
    });
  }

  server.listen(cli.port, cli.host, () => {
    const addr = server.address();
    console.log(JSON.stringify({
      meta_server: "listening",
      host: cli.host,
      port: typeof addr === "object" && addr ? addr.port : cli.port,
      siteDir: path.resolve(cli.siteDir),
      serveStatic: cli.serveStatic,
    }));
  });
}
