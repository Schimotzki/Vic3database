// History API + 旧 Hash 兼容统一路由器
// 负责干净路径解析、URL 构造、跨语言/跨版本参数保留、站内链接零刷新拦截与旧 #/ 链接自动升级。

function localeToRouteSegment(locale) {
  return locale === "en" ? "en" : "zh";
}

function routeSegmentToLocale(segment) {
  const normalized = String(segment || "").trim().toLowerCase();
  if (normalized === "zh" || normalized === "zh-hans") return "zh-Hans";
  if (normalized === "en") return "en";
  return "";
}

function isHistoryRoutingEnabled() {
  if (typeof window === "undefined" || typeof location === "undefined") return false;
  if (location.protocol !== "http:" && location.protocol !== "https:") return false;
  if (window.__VICDATA_HISTORY_ROUTING__ === false) return false;
  if (/\/index\.html$/i.test(location.pathname || "")) return false;
  if (window.__VICDATA_HISTORY_ROUTING__ === true) return true;
  return /^\/(?:zh|en)(?:\/|$)/i.test(location.pathname || "");
}

function currentSiteSlugSet() {
  const manifest = getSiteManifest();
  const slugs = [];
  if (manifest.slug) slugs.push(manifest.slug);
  for (const alias of manifest.slugAliases || []) {
    if (alias) slugs.push(alias);
  }
  return new Set(slugs);
}

function parsePathnameSegments(pathname = typeof location !== "undefined" ? location.pathname : "/") {
  const rawSegments = String(pathname || "/")
    .split("/")
    .filter(Boolean)
    .map((seg) => {
      try { return decodeURIComponent(seg); } catch { return seg; }
    });
  let index = 0;
  let pathLocale = "";
  if (index < rawSegments.length) {
    const maybeLocale = routeSegmentToLocale(rawSegments[index]);
    if (maybeLocale) {
      pathLocale = maybeLocale;
      index += 1;
    }
  }
  const slugs = currentSiteSlugSet();
  let matchedSlug = "";
  if (index < rawSegments.length && slugs.has(rawSegments[index])) {
    matchedSlug = rawSegments[index];
    index += 1;
  }
  const routeParts = rawSegments.slice(index);
  if (routeParts.length === 1 && routeParts[0] === "index.html") {
    routeParts.length = 0;
  }
  return {
    pathLocale,
    matchedSlug,
    parts: routeParts,
  };
}

function parseHashRoute(rawHash = typeof location !== "undefined" ? location.hash : "") {
  const text = String(rawHash || "");
  if (!text.startsWith("#/")) return null;
  const stripped = text.replace(/^#\/?/, "");
  const qIndex = stripped.indexOf("?");
  const rawPath = qIndex >= 0 ? stripped.slice(0, qIndex) : stripped;
  const rawQuery = qIndex >= 0 ? stripped.slice(qIndex + 1) : "";
  return {
    parts: rawPath.split("/").filter(Boolean),
    query: new URLSearchParams(rawQuery),
    rawHash: text,
  };
}

function parseCurrentRoute() {
  const hashParsed = parseHashRoute();
  if (hashParsed) {
    return {
      parts: hashParsed.parts,
      query: hashParsed.query,
      fromHash: true,
    };
  }
  const searchParams = new URLSearchParams(typeof location !== "undefined" ? location.search : "");
  searchParams.delete("lang");
  if (!isHistoryRoutingEnabled()) {
    return {
      parts: [],
      query: searchParams,
      fromHash: false,
      pathLocale: "",
    };
  }
  const parsed = parsePathnameSegments();
  return {
    parts: parsed.parts,
    query: searchParams,
    fromHash: false,
    pathLocale: parsed.pathLocale,
  };
}

function normalizeInternalRoutePath(routePath) {
  const raw = String(routePath || "").trim().replace(/^#/, "");
  if (!raw || raw === "/" || raw === "/home") return { path: "/home", queryString: "" };
  const qIndex = raw.indexOf("?");
  const pathOnly = qIndex >= 0 ? raw.slice(0, qIndex) : raw;
  const queryString = qIndex >= 0 ? raw.slice(qIndex + 1) : "";
  const cleanedPath = pathOnly.startsWith("/") ? pathOnly : `/${pathOnly}`;
  if (cleanedPath === "/" || cleanedPath === "/home") return { path: "/home", queryString };
  return { path: cleanedPath, queryString };
}

function buildAppUrl(routePath, options = {}) {
  const { path, queryString } = normalizeInternalRoutePath(routePath);
  const hashTarget = `#${path}${queryString ? `?${queryString}` : ""}`;
  if (!isHistoryRoutingEnabled()) {
    return hashTarget;
  }

  const manifest = getSiteManifest();
  const locale = options.locale
    || (typeof localeRuntime !== "undefined" && localeRuntime.current)
    || parsePathnameSegments().pathLocale
    || "zh-Hans";
  const langSeg = localeToRouteSegment(locale);
  const prefixParts = [langSeg];
  if (manifest.slug) prefixParts.push(manifest.slug);
  const routeSegments = path === "/home" ? [] : path.split("/").filter(Boolean);
  const fullPath = `/${[...prefixParts, ...routeSegments].join("/")}${routeSegments.length ? "" : "/"}`;

  const mergedParams = new URLSearchParams();
  if (options.preserveVersion !== false && typeof location !== "undefined" && location.search) {
    const currentParams = new URLSearchParams(location.search);
    const currentVer = currentParams.get("version");
    if (currentVer && manifest.data.supportsVersionSwitch) {
      mergedParams.set("version", currentVer);
    }
  }
  if (queryString) {
    const routeParams = new URLSearchParams(queryString);
    for (const [k, v] of routeParams.entries()) {
      mergedParams.set(k, v);
    }
  }
  const qs = mergedParams.toString();
  return `${fullPath}${qs ? `?${qs}` : ""}`;
}

function buildLibrarySwitchUrl(libraryId, locale, options = {}) {
  const libs = siteLibraries();
  const target = libs.find((item) => item.id === libraryId);
  if (!target) return "";
  const activeLocale = locale || (typeof localeRuntime !== "undefined" && localeRuntime.current) || "zh-Hans";
  const rawRoutePath = options && typeof options.routePath === "string" ? options.routePath.trim() : "";
  const normalizedRoute = rawRoutePath ? normalizeInternalRoutePath(rawRoutePath) : null;
  const hasSubRoute = Boolean(normalizedRoute && normalizedRoute.path && normalizedRoute.path !== "/home");
  if (isHistoryRoutingEnabled()) {
    const langSeg = localeToRouteSegment(activeLocale);
    const slugPart = target.slug ? `${target.slug}/` : "";
    if (!hasSubRoute) {
      return `/${langSeg}/${slugPart}`;
    }
    const routeSegs = normalizedRoute.path.split("/").filter(Boolean).join("/");
    const qs = normalizedRoute.queryString ? `?${normalizedRoute.queryString}` : "";
    return `/${langSeg}/${slugPart}${routeSegs}${qs}`;
  }
  const manifest = getSiteManifest();
  const relHref = manifest.isStandalone ? target.legacyHref : target.rootHref;
  const fallbackStaticHref = target.staticHref || relHref;
  const useRootStatic = typeof location !== "undefined"
    && (location.protocol === "http:" || location.protocol === "https:")
    && Boolean(target.staticHref)
    && !/^\/site\//i.test(location.pathname || "");
  const url = new URL(useRootStatic ? fallbackStaticHref : relHref, window.location.href);
  url.searchParams.set("lang", activeLocale);
  if (hasSubRoute) {
    url.hash = `#${normalizedRoute.path}${normalizedRoute.queryString ? `?${normalizedRoute.queryString}` : ""}`;
  }
  return url.href;
}

function navigateToRoute(routePath, options = {}) {
  const { replace = false } = options;
  if (!isHistoryRoutingEnabled()) {
    const { path, queryString } = normalizeInternalRoutePath(routePath);
    const prefix = window.location.search || "";
    const targetUrl = `${prefix}#${path}${queryString ? `?${queryString}` : ""}`;
    if (replace) history.replaceState(null, "", targetUrl);
    else history.pushState(null, "", targetUrl);
    if (typeof syncLastNavigatedHref === "function") syncLastNavigatedHref();
    return;
  }
  const targetUrl = buildAppUrl(routePath, options);
  const currentUrl = `${location.pathname}${location.search}`;
  if (currentUrl !== targetUrl || location.hash) {
    if (replace) history.replaceState(null, "", targetUrl);
    else history.pushState(null, "", targetUrl);
  }
  if (typeof syncLastNavigatedHref === "function") syncLastNavigatedHref();
}

function upgradeLegacyHashToHistory() {
  if (!isHistoryRoutingEnabled()) return false;
  const hashParsed = parseHashRoute();
  if (!hashParsed) return false;
  const routePath = `/${hashParsed.parts.join("/")}`;
  const qs = hashParsed.query.toString();
  navigateToRoute(`${routePath}${qs ? `?${qs}` : ""}`, { replace: true });
  return true;
}

function extractInternalRouteFromAnchor(anchor) {
  if (!anchor) return null;
  const rawHref = anchor.getAttribute("href") || "";
  if (!rawHref) return null;
  if (rawHref.startsWith("#/")) {
    return rawHref.slice(1);
  }
  if (!isHistoryRoutingEnabled()) return null;
  let url;
  try {
    url = new URL(rawHref, location.href);
  } catch {
    return null;
  }
  if (url.origin !== location.origin) return null;
  if (/\.(?:png|webp|jpg|jpeg|svg|woff2|js|css|json|xml|txt|zip|xlsx|tar|pdf)$/i.test(url.pathname)) return null;
  const segments = url.pathname.split("/").filter(Boolean).map((seg) => {
    try { return decodeURIComponent(seg); } catch { return seg; }
  });
  let idx = 0;
  let targetLocale = "";
  if (idx < segments.length) {
    const maybeLang = routeSegmentToLocale(segments[idx]);
    if (maybeLang) {
      targetLocale = maybeLang;
      idx += 1;
    }
  }
  const manifest = getSiteManifest();
  const slugs = currentSiteSlugSet();
  const allLibrarySlugs = new Set(siteLibraries().map((lib) => lib.slug).filter(Boolean));
  let targetSlug = "";
  if (idx < segments.length && (slugs.has(segments[idx]) || allLibrarySlugs.has(segments[idx]))) {
    targetSlug = segments[idx];
    idx += 1;
  }
  // 如果点击的是其他子站的链接，交给浏览器完整跳转
  const currentIsRoot = !manifest.slug;
  if (currentIsRoot && targetSlug) return null;
  if (!currentIsRoot && !slugs.has(targetSlug)) return null;

  const rest = segments.slice(idx);
  const path = rest.length ? `/${rest.map((s) => encodeURIComponent(s)).join("/")}` : "/home";
  const params = new URLSearchParams(url.search);
  params.delete("lang");
  const qs = params.toString();
  return {
    routePath: `${path}${qs ? `?${qs}` : ""}`,
    locale: targetLocale,
  };
}

function bindRouterNavigationInterceptor() {
  if (typeof document === "undefined" || window.__vicdataRouterBound) return;
  window.__vicdataRouterBound = true;
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest("a[href]");
    if (!anchor || anchor.hasAttribute("download")) return;
    const targetAttr = (anchor.getAttribute("target") || "").trim().toLowerCase();
    if (targetAttr && targetAttr !== "_self") return;
    const rawHref = anchor.getAttribute("href") || "";
    if (rawHref.startsWith("#/")) {
      const routeSeg = rawHref.slice(2).split(/[/?]/)[0];
      if (!siteRouteAvailable(routeSeg)) return;
      if (isHistoryRoutingEnabled()) {
        event.preventDefault();
        navigateToRoute(rawHref.slice(1), { replace: false });
        if (typeof handleRouteNavigation === "function") handleRouteNavigation();
      }
      return;
    }
    if (!isHistoryRoutingEnabled()) return;
    const parsed = extractInternalRouteFromAnchor(anchor);
    if (!parsed) return;
    const routeSeg = parsed.routePath.replace(/^\/+/, "").split(/[/?]/)[0];
    if (routeSeg && routeSeg !== "home" && !siteRouteAvailable(routeSeg)) return;
    event.preventDefault();
    navigateToRoute(parsed.routePath, { replace: false, locale: parsed.locale || undefined });
    if (typeof handleRouteNavigation === "function") handleRouteNavigation();
  });
}

if (typeof document !== "undefined") {
  bindRouterNavigationInterceptor();
}
