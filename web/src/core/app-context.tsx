import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  getCustomLocPack,
  subscribeCustomLocChanges,
  type CustomLocPackMeta,
} from "./custom-loc-store";
import {
  ensureDataChunks,
  ensureLocaleChunks,
  getOrInitDataset,
  loadAnnouncements,
  loadSearchIndex,
  loadUiLocaleMessages,
  loadVersionConfig,
} from "./data-loader";
import { registerActiveUiMessages, translate, translatePlural, type I18nRuntime } from "./i18n";
import {
  buildCleanUrl,
  buildLibrarySwitchUrl,
  parseLocationUrl,
  persistLocalePreference,
  type ParsedRoute,
} from "./router";
import type { LightboxState } from "@/components/ImageLightbox";
import { getSiteManifest, syncDocumentFavicons, syncDocumentSeoMeta } from "./site-manifest";
import { applySitePreferencesToDom, readSitePreferences } from "./site-preferences";
import { mapSiteIdToTelemetry, trackPageView, trackSwitch } from "./telemetry";
import type {
  AnnouncementItem,
  LoadedDataset,
  Locale,
  SearchIndex,
  SiteId,
  SiteManifest,
  VersionConfig,
} from "./types";

interface AppContextValue {
  route: ParsedRoute;
  manifest: SiteManifest;
  locale: Locale;
  version: string;
  versionConfig: VersionConfig | null;
  dataset: LoadedDataset | null;
  searchIndex: SearchIndex | null;
  announcements: AnnouncementItem[];
  i18n: I18nRuntime;
  isSearchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  lightbox: LightboxState | null;
  setLightbox: React.Dispatch<React.SetStateAction<LightboxState | null>>;
  openLightbox: (state: LightboxState) => void;
  activeCustomLocPack: CustomLocPackMeta | null;
  customLocRevision: number;
  navigate: (
    routePath: string,
    options?: { query?: URLSearchParams | Record<string, string>; replace?: boolean; siteId?: SiteId },
  ) => void;
  buildHref: (
    routePath: string,
    options?: { query?: URLSearchParams | Record<string, string>; siteId?: SiteId },
  ) => string;
  switchLocale: (nextLocale: Locale) => void;
  switchSite: (nextSiteId: SiteId) => void;
  switchVersion: (nextVersion: string) => void;
  ensureChunks: (chunkNames: string[]) => Promise<LoadedDataset>;
  t: (key: string, fallback?: string, args?: Record<string, string | number>) => string;
  tp: (
    keyBase: string,
    count: number,
    fallbackOther?: string,
    args?: Record<string, string | number>,
  ) => string;
}

const AppContext = createContext<AppContextValue | null>(null);

function readInitialRoute(): ParsedRoute {
  return parseLocationUrl(window.location.pathname, window.location.search, window.location.hash);
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<ParsedRoute>(readInitialRoute);
  const [versionConfig, setVersionConfig] = useState<VersionConfig | null>(null);
  const [version, setVersion] = useState<string>(() => route.versionParam || "1.15.3");
  const [uiMessages, setUiMessages] = useState<Record<string, string>>({});
  const [dataMessages, setDataMessages] = useState<Record<string, string>>({});
  const [dataset, setDataset] = useState<LoadedDataset | null>(null);
  const [searchIndex, setSearchIndex] = useState<SearchIndex | null>(null);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [isSearchOpen, setSearchOpen] = useState(false);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [customLocRevision, setCustomLocRevision] = useState(0);
  const [activeCustomLocPack, setActiveCustomLocPack] = useState<CustomLocPackMeta | null>(null);
  const lastTrackedPvRef = useRef("");

  const manifest = useMemo(() => getSiteManifest(route.siteId), [route.siteId]);
  const effectiveVersion = manifest.data.supportsVersionSwitch ? version : manifest.victoria3Version;

  // Track stabilized page views after 300ms (ignores query-only replaceState syncs)
  useEffect(() => {
    const pvSig = `${route.siteId}|${route.locale}|${route.routePath}`;
    if (lastTrackedPvRef.current === pvSig) return;
    const timer = window.setTimeout(() => {
      lastTrackedPvRef.current = pvSig;
      trackPageView({
        siteId: route.siteId,
        locale: route.locale,
        routePath: route.routePath,
        version: effectiveVersion,
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [route.siteId, route.locale, route.routePath, effectiveVersion]);

  // Upgrade legacy #/... hash URLs into clean /zh|en/... paths on first load
  useEffect(() => {
    if (route.fromLegacyHash) {
      const upgraded = buildCleanUrl({
        siteId: route.siteId,
        locale: route.locale,
        routePath: route.routePath,
        query: route.query,
        versionParam: route.versionParam || undefined,
      });
      window.history.replaceState(null, "", upgraded);
      setRoute((prev) => ({ ...prev, fromLegacyHash: false }));
    }
  }, [route]);

  // Sync <html lang="..." data-site="...">, browser tab favicons, SEO meta/canonical tags, and persisted typography preferences
  useEffect(() => {
    document.documentElement.lang = route.locale;
    document.documentElement.setAttribute("data-site", manifest.theme);
    syncDocumentFavicons(manifest);
    const canonicalPath = buildCleanUrl({
      siteId: route.siteId,
      locale: route.locale,
      routePath: route.routePath,
      versionParam: route.versionParam || undefined,
    });
    syncDocumentSeoMeta(manifest, route.locale, canonicalPath);
    applySitePreferencesToDom(readSitePreferences());
  }, [route.siteId, route.locale, route.routePath, route.versionParam, manifest]);

  // Listen to browser back/forward
  useEffect(() => {
    const onPopState = () => {
      const next = readInitialRoute();
      setRoute(next);
      if (next.versionParam) {
        setVersion(next.versionParam);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Global Ctrl+K / Cmd+K shortcut for search
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      } else if (event.key === "Escape") {
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Load version config once
  useEffect(() => {
    let cancelled = false;
    loadVersionConfig().then((cfg) => {
      if (cancelled) return;
      setVersionConfig(cfg);
      if (!route.versionParam && cfg.default_version) {
        setVersion(cfg.default_version);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load site-scoped announcements whenever site changes
  useEffect(() => {
    let cancelled = false;
    loadAnnouncements(route.siteId).then((anns) => {
      if (!cancelled) setAnnouncements(anns);
    });
    return () => {
      cancelled = true;
    };
  }, [route.siteId]);

  // Load UI locale messages & dataset index whenever site / version / locale changes
  useEffect(() => {
    let cancelled = false;
    setDataMessages({});

    Promise.all([
      loadUiLocaleMessages(route.siteId, route.locale),
      getOrInitDataset(route.siteId, effectiveVersion),
    ]).then(([uiMsgs, ds]) => {
      if (cancelled) return;
      registerActiveUiMessages(route.locale, uiMsgs);
      setUiMessages(uiMsgs);
      setDataset({ ...ds });
    });

    return () => {
      cancelled = true;
    };
  }, [route.siteId, route.locale, effectiveVersion]);

  // Subscribe to user-imported custom localization pack changes (IndexedDB)
  useEffect(() => {
    return subscribeCustomLocChanges(() => {
      setCustomLocRevision((rev) => rev + 1);
      setSearchIndex(null);
    });
  }, []);

  // Track active custom localization metadata for current (siteId, locale) and re-overlay loaded chunks
  useEffect(() => {
    let cancelled = false;
    getCustomLocPack(route.siteId, route.locale).then((pack) => {
      if (cancelled) return;
      if (pack) {
        const { entries: _entries, ...meta } = pack;
        setActiveCustomLocPack(meta);
      } else {
        setActiveCustomLocPack(null);
      }
    });
    if (customLocRevision > 0) {
      getOrInitDataset(route.siteId, effectiveVersion).then((ds) => {
        if (cancelled || ds.loadedChunks.size === 0) return;
        ensureLocaleChunks(route.siteId, effectiveVersion, [...ds.loadedChunks], route.locale).then((msgs) => {
          if (!cancelled) setDataMessages(msgs);
        });
      });
    }
    return () => {
      cancelled = true;
    };
  }, [route.siteId, route.locale, effectiveVersion, customLocRevision]);

  // Lazily load per-locale search index when global search modal is open OR user visits /search page
  const isSearchPage = route.routePath === "/search" || route.routePath.startsWith("/search/");
  useEffect(() => {
    if (!isSearchOpen && !isSearchPage) return;
    let cancelled = false;
    loadSearchIndex(route.siteId, effectiveVersion, route.locale).then((idx) => {
      if (!cancelled && idx) {
        setSearchIndex(idx);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isSearchOpen, isSearchPage, route.siteId, effectiveVersion, route.locale, customLocRevision]);

  const buildHref = useCallback(
    (routePath: string, options?: { query?: URLSearchParams | Record<string, string>; siteId?: SiteId }) => {
      const targetSiteId = options?.siteId ?? route.siteId;
      const targetManifest = getSiteManifest(targetSiteId);
      return buildCleanUrl({
        siteId: targetSiteId,
        locale: route.locale,
        routePath,
        query: options?.query,
        versionParam:
          targetManifest.data.supportsVersionSwitch && effectiveVersion !== (versionConfig?.default_version || "1.15.3")
            ? effectiveVersion
            : undefined,
      });
    },
    [route.siteId, route.locale, effectiveVersion, versionConfig?.default_version],
  );

  const navigate = useCallback(
    (
      routePath: string,
      options?: { query?: URLSearchParams | Record<string, string>; replace?: boolean; siteId?: SiteId },
    ) => {
      const targetSiteId = options?.siteId ?? route.siteId;
      const nextUrl = buildHref(routePath, { query: options?.query, siteId: targetSiteId });
      if (targetSiteId !== route.siteId) {
        setSearchIndex(null);
      }
      if (options?.replace) {
        window.history.replaceState(null, "", nextUrl);
      } else {
        window.history.pushState(null, "", nextUrl);
        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      }
      setRoute(parseLocationUrl(window.location.pathname, window.location.search, window.location.hash, route.locale));
    },
    [buildHref, route.locale, route.siteId],
  );

  const switchLocale = useCallback(
    (nextLocale: Locale) => {
      persistLocalePreference(nextLocale);
      setSearchIndex(null);
      const liveRoute = parseLocationUrl(
        window.location.pathname,
        window.location.search,
        window.location.hash,
        route.locale,
      );
      if (liveRoute.locale !== nextLocale) {
        trackSwitch({
          siteId: liveRoute.siteId,
          locale: nextLocale,
          kind: "locale",
          from: liveRoute.locale,
          to: nextLocale,
        });
      }
      const nextUrl = buildCleanUrl({
        siteId: liveRoute.siteId,
        locale: nextLocale,
        routePath: liveRoute.routePath,
        query: liveRoute.query,
        versionParam: liveRoute.versionParam || undefined,
      });
      window.history.replaceState(null, "", nextUrl);
      setRoute(parseLocationUrl(window.location.pathname, window.location.search, window.location.hash, nextLocale));
    },
    [route.locale],
  );

  const switchSite = useCallback(
    (nextSiteId: SiteId) => {
      const liveRoute = parseLocationUrl(
        window.location.pathname,
        window.location.search,
        window.location.hash,
        route.locale,
      );
      if (liveRoute.siteId !== nextSiteId) {
        trackSwitch({
          siteId: nextSiteId,
          locale: liveRoute.locale,
          kind: "site",
          from: mapSiteIdToTelemetry(liveRoute.siteId),
          to: mapSiteIdToTelemetry(nextSiteId),
        });
      }
      const nextUrl = buildLibrarySwitchUrl(nextSiteId, liveRoute);
      window.history.pushState(null, "", nextUrl);
      setSearchIndex(null);
      setRoute(parseLocationUrl(window.location.pathname, window.location.search, window.location.hash, route.locale));
    },
    [route.locale],
  );

  const switchVersion = useCallback(
    (nextVersion: string) => {
      const prevVersion = effectiveVersion;
      setVersion(nextVersion);
      setSearchIndex(null);
      const liveRoute = parseLocationUrl(
        window.location.pathname,
        window.location.search,
        window.location.hash,
        route.locale,
      );
      if (prevVersion !== nextVersion) {
        trackSwitch({
          siteId: liveRoute.siteId,
          locale: liveRoute.locale,
          kind: "version",
          from: prevVersion,
          to: nextVersion,
        });
      }
      const isDefault = nextVersion === (versionConfig?.default_version || "1.15.3");
      const nextUrl = buildCleanUrl({
        siteId: liveRoute.siteId,
        locale: liveRoute.locale,
        routePath: liveRoute.routePath,
        query: liveRoute.query,
        versionParam: isDefault ? undefined : nextVersion,
      });
      window.history.replaceState(null, "", nextUrl);
      setRoute(parseLocationUrl(window.location.pathname, window.location.search, window.location.hash, route.locale));
    },
    [route.locale, effectiveVersion, versionConfig?.default_version],
  );

  const ensureChunks = useCallback(
    async (chunkNames: string[]) => {
      const { dataset: loaded, messages } = await ensureDataChunks(
        route.siteId,
        effectiveVersion,
        chunkNames,
        route.locale,
      );
      setDataMessages((prev) => ({ ...prev, ...messages }));
      setDataset({ ...loaded });
      return loaded;
    },
    [route.siteId, effectiveVersion, route.locale],
  );

  const i18n = useMemo<I18nRuntime>(
    () => ({
      locale: route.locale,
      uiMessages,
      dataMessages,
    }),
    [route.locale, uiMessages, dataMessages],
  );

  const t = useCallback(
    (key: string, fallback?: string, args?: Record<string, string | number>) =>
      translate(i18n, key, fallback, args),
    [i18n],
  );

  const tp = useCallback(
    (
      keyBase: string,
      count: number,
      fallbackOther?: string,
      args?: Record<string, string | number>,
    ) => translatePlural(i18n, keyBase, count, fallbackOther, args),
    [i18n],
  );

  const openLightbox = useCallback((next: LightboxState) => {
    if (!next.items || next.items.length === 0) return;
    setLightbox({
      items: next.items,
      index: Math.max(0, Math.min(next.index, next.items.length - 1)),
    });
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      route,
      manifest,
      locale: route.locale,
      version: effectiveVersion,
      versionConfig,
      dataset,
      searchIndex,
      announcements,
      i18n,
      isSearchOpen,
      setSearchOpen,
      lightbox,
      setLightbox,
      openLightbox,
      activeCustomLocPack,
      customLocRevision,
      navigate,
      buildHref,
      switchLocale,
      switchSite,
      switchVersion,
      ensureChunks,
      t,
      tp,
    }),
    [
      route,
      manifest,
      effectiveVersion,
      versionConfig,
      dataset,
      searchIndex,
      announcements,
      i18n,
      isSearchOpen,
      lightbox,
      openLightbox,
      activeCustomLocPack,
      customLocRevision,
      navigate,
      buildHref,
      switchLocale,
      switchSite,
      switchVersion,
      ensureChunks,
      t,
      tp,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used inside <AppProvider>");
  }
  return ctx;
}
