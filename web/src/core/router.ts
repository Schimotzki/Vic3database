import { isDeveloperRoutePath } from "./developer-easter-egg";
import {
  DEFAULT_LOCALE,
  localeToSegment as configLocaleToSegment,
  matchNavigatorLanguages,
  segmentToLocale as configSegmentToLocale,
} from "./locales-config";
import { getSiteManifest, isRouteSupportedBySite, resolveSiteBySlug } from "./site-manifest";
import type { Locale, SiteId } from "./types";

export interface ParsedRoute {
  siteId: SiteId;
  locale: Locale;
  localeExplicit: boolean;
  /** Internal canonical route path starting with "/", without query or site/locale prefixes. E.g. "/", "/law", "/law/amendments", "/building/output" */
  routePath: string;
  /** Raw query parameters (excluding legacy ?lang= / ?v= routing wrappers when extracted) */
  query: URLSearchParams;
  /** Optional version pinned via ?v= */
  versionParam: string;
  /** True when the URL came from a legacy #/... hash link */
  fromLegacyHash: boolean;
}

const LOCALE_STORAGE_KEY = "vicdata-language";

export function localeToSegment(locale: Locale): string {
  return configLocaleToSegment(locale);
}

export function segmentToLocale(segment: string): Locale | null {
  return configSegmentToLocale(segment);
}

export function selectInitialLocale(
  navigatorLangs?: readonly (string | null | undefined)[],
): Locale {
  if (!navigatorLangs && typeof window !== "undefined") {
    try {
      const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
      const parsedStored = segmentToLocale(stored || "");
      if (parsedStored) return parsedStored;
    } catch {
      // Ignore storage access errors in restricted environments
    }
  }
  const langs =
    navigatorLangs ??
    (typeof navigator !== "undefined"
      ? navigator.languages && navigator.languages.length > 0
        ? navigator.languages
        : navigator.language
          ? [navigator.language]
          : []
      : []);
  if (langs.length > 0) {
    return matchNavigatorLanguages(langs, "en");
  }
  return DEFAULT_LOCALE;
}

export function detectFallbackLocale(): Locale {
  return selectInitialLocale();
}

export function persistLocalePreference(locale: Locale): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage access errors
  }
}

export function normalizeInternalRoutePath(rawPath: string): string {
  const cleaned = String(rawPath || "").split("?")[0].trim();
  if (!cleaned || cleaned === "/" || cleaned === "/home" || cleaned === "home" || cleaned === "/index.html") {
    return "/";
  }
  const withLeadingSlash = cleaned.startsWith("/") ? cleaned : `/${cleaned}`;
  return withLeadingSlash.length > 1 ? withLeadingSlash.replace(/\/+$/, "") : "/";
}

export function parseLocationUrl(
  hrefOrPathname: string,
  searchStr?: string,
  hashStr?: string,
  fallbackLocale: Locale = detectFallbackLocale(),
): ParsedRoute {
  let pathname = hrefOrPathname;
  let search = searchStr ?? "";
  let hash = hashStr ?? "";

  if (/^https?:\/\//i.test(hrefOrPathname)) {
    const parsed = new URL(hrefOrPathname);
    pathname = parsed.pathname;
    search = parsed.search;
    hash = parsed.hash;
  }

  const searchParams = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const rawLangParam = searchParams.get("lang") || "";
  const queryLocale = segmentToLocale(rawLangParam);
  const versionParam = (searchParams.get("v") || "").trim();

  // Strip wrapper params from route query
  const routeQuery = new URLSearchParams(searchParams);
  routeQuery.delete("lang");
  routeQuery.delete("v");

  const segments = pathname
    .split("/")
    .filter(Boolean)
    .filter((seg, idx, arr) => !(idx === arr.length - 1 && /^index\.html$/i.test(seg)));

  let cursor = 0;
  let pathLocale: Locale | null = null;
  if (segments[cursor]) {
    const detected = segmentToLocale(segments[cursor]);
    if (detected) {
      pathLocale = detected;
      cursor += 1;
    }
  }

  let siteId: SiteId = "vic3";
  if (segments[cursor]) {
    const matchedSite = resolveSiteBySlug(segments[cursor]);
    if (matchedSite && matchedSite.id !== "vic3") {
      siteId = matchedSite.id;
      cursor += 1;
    }
  }

  const restPath = segments.slice(cursor).join("/");
  let routePath = normalizeInternalRoutePath(restPath ? `/${restPath}` : "/");
  let fromLegacyHash = false;

  // Legacy hash route: /?lang=en#/law/law_peasant_levies or /#/building/output?b=...
  const cleanedHash = hash.replace(/^#/, "");
  if (cleanedHash.startsWith("/")) {
    fromLegacyHash = true;
    const [hashPathPart, hashQueryPart = ""] = cleanedHash.split("?");
    routePath = normalizeInternalRoutePath(hashPathPart);
    if (hashQueryPart) {
      const hashParams = new URLSearchParams(hashQueryPart);
      for (const [k, v] of hashParams.entries()) {
        if (k === "lang") continue;
        routeQuery.set(k, v);
      }
    }
  }

  const locale = pathLocale ?? queryLocale ?? fallbackLocale;
  const localeExplicit = Boolean(pathLocale || queryLocale);

  return {
    siteId,
    locale,
    localeExplicit,
    routePath,
    query: routeQuery,
    versionParam,
    fromLegacyHash,
  };
}

export function buildCleanUrl(options: {
  siteId: SiteId;
  locale: Locale;
  routePath: string;
  query?: URLSearchParams | Record<string, string>;
  versionParam?: string;
}): string {
  const manifest = getSiteManifest(options.siteId);
  const locSeg = localeToSegment(options.locale);
  const cleanRoute = normalizeInternalRoutePath(options.routePath);

  const parts = [locSeg];
  if (manifest.slug) {
    parts.push(manifest.slug);
  }
  if (cleanRoute !== "/") {
    parts.push(cleanRoute.slice(1));
  }

  const params = new URLSearchParams();
  if (options.versionParam) {
    params.set("v", options.versionParam);
  }
  if (options.query instanceof URLSearchParams) {
    for (const [k, v] of options.query.entries()) {
      if (k === "lang" || k === "v") continue;
      params.append(k, v);
    }
  } else if (options.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (k === "lang" || k === "v" || !v) continue;
      params.set(k, v);
    }
  }

  const qs = params.toString();
  const base = `/${parts.join("/")}`;
  return qs ? `${base}?${qs}` : base;
}

/**
 * 2.x Milestone 2 workflow rule baked into the core router:
 * Switching between databases (e.g. vanilla <-> VC) preserves the current route & query parameters
 * whenever the target site supports the route.
 */
export function buildLibrarySwitchUrl(
  targetSiteId: SiteId,
  current: Pick<ParsedRoute, "locale" | "routePath" | "query">,
): string {
  const targetManifest = getSiteManifest(targetSiteId);
  const keepRoute =
    !isDeveloperRoutePath(current.routePath) &&
    isRouteSupportedBySite(targetManifest, current.routePath);
  return buildCleanUrl({
    siteId: targetSiteId,
    locale: current.locale,
    routePath: keepRoute ? current.routePath : "/",
    query: keepRoute ? current.query : undefined,
  });
}

export function routePrimarySection(routePath: string): string {
  const clean = normalizeInternalRoutePath(routePath);
  if (clean === "/") return "home";
  const first = clean.slice(1).split("/")[0];
  return first || "home";
}
