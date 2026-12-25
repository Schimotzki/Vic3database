import { useEffect, useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import { DEVELOPER_ROUTE, isDeveloperEasterEggQuery } from "@/core/developer-easter-egg";
import { formatNumber } from "@/core/i18n";
import { isChineseLocale } from "@/core/locales-config";
import { ensurePinyinLoaded, usePinyinReady } from "@/core/pinyin";
import {
  buildSearchAuxiliaryMaps,
  executeGlobalSearch,
  KIND_META,
  resolveEntryRoute,
  resolveSearchEntryPresentation,
} from "@/core/search-engine";
import { isRouteSupportedBySite, siteDisplayTitle } from "@/core/site-manifest";
import { normalizeTelemetrySearchQuery, trackSearch } from "@/core/telemetry";
import type { SearchIndexEntry } from "@/core/types";
import "@/styles/light-pages.css";

const PAGE_SIZE = 50;

/**
 * Dedicated full-site search page (/search?q=...&kind=...) paired with Ctrl+K quick modal.
 * Shares `search-engine.ts` for consistent scoring, cross-script Chinese & pinyin search,
 * 1836 dynamic country names, and custom user-imported .yml overlays.
 */
export function SearchPage() {
  const {
    route,
    manifest,
    locale,
    dataset,
    searchIndex,
    i18n,
    navigate,
    buildHref,
    t,
  } = useApp();

  const initialQ = route.query.get("q") || "";
  const initialKind = route.query.get("kind") || "all";

  const [rawInput, setRawInput] = useState(initialQ);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQ.trim());
  const [isComposing, setIsComposing] = useState(false);
  const [kindFilter, setKindFilter] = useState(initialKind);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const isZh = isChineseLocale(locale);
  const pinyinReady = usePinyinReady();

  // Keep state synced when URL query changes externally (e.g. from modal or back/forward)
  useEffect(() => {
    const q = route.query.get("q") || "";
    const k = route.query.get("kind") || "all";
    setRawInput(q);
    setDebouncedQuery(q.trim());
    setKindFilter(k);
    setVisibleCount(PAGE_SIZE);
  }, [route.query]);

  useEffect(() => {
    if (isZh) void ensurePinyinLoaded();
  }, [isZh]);

  useEffect(() => {
    const siteTitle = siteDisplayTitle(manifest, locale);
    const pageLabel = t("ui.search", "Global Search");
    document.title = debouncedQuery
      ? `${debouncedQuery} - ${pageLabel} - ${siteTitle}`
      : `${pageLabel} - ${siteTitle}`;
  }, [manifest, locale, debouncedQuery, t]);

  useEffect(() => {
    if (isComposing) return;
    const timer = window.setTimeout(() => {
      const trimmed = rawInput.trim();
      setDebouncedQuery(trimmed);
      setVisibleCount(PAGE_SIZE);
      const curQ = route.query.get("q") || "";
      const curK = route.query.get("kind") || "all";
      if (trimmed !== curQ || kindFilter !== curK) {
        const nextQuery = new URLSearchParams();
        if (trimmed) nextQuery.set("q", trimmed);
        if (kindFilter && kindFilter !== "all") nextQuery.set("kind", kindFilter);
        navigate("/search", { query: nextQuery, replace: true });
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [rawInput, isComposing, kindFilter, route.query, navigate]);

  const aux = useMemo(
    () => buildSearchAuxiliaryMaps(dataset, searchIndex, i18n, locale),
    [dataset, searchIndex, i18n, locale],
  );

  const { allMatches, filteredMatches, kindCounts } = useMemo(
    () =>
      executeGlobalSearch({
        searchIndex,
        query: debouncedQuery,
        locale,
        manifest,
        pinyinReady,
        aux,
        kindFilter,
      }),
    [searchIndex, debouncedQuery, locale, manifest, pinyinReady, aux, kindFilter],
  );

  // Reset kindFilter back to "all" if the currently chosen kind has zero matches for a new query
  useEffect(() => {
    if (kindFilter !== "all" && allMatches.length > 0 && filteredMatches.length === 0) {
      setKindFilter("all");
    }
  }, [kindFilter, allMatches.length, filteredMatches.length]);

  const visibleItems = filteredMatches.slice(0, visibleCount);
  const remainingCount = Math.max(0, filteredMatches.length - visibleItems.length);

  const placeholder =
    manifest.id === "realism-ai"
      ? t("v2.ui.323215f1", "Search historical characters, traits, or keys…")
      : !isRouteSupportedBySite(manifest, "/country") && !isRouteSupportedBySite(manifest, "/law")
        ? t("v2.searchPlaceholder.regionOnly")
        : t("v2.searchPlaceholder");

  const showDevEasterEgg = useMemo(
    () => isDeveloperEasterEggQuery(debouncedQuery),
    [debouncedQuery],
  );
  const totalMatchCount = allMatches.length + (showDevEasterEgg ? 1 : 0);
  const devProfileHref = buildHref(DEVELOPER_ROUTE);

  const reportPageSearchNow = (overrideQuery?: string) => {
    const q = (overrideQuery ?? debouncedQuery).trim();
    const normQ = normalizeTelemetrySearchQuery(q);
    if (normQ.length < 2) return;
    const normDebounced = normalizeTelemetrySearchQuery(debouncedQuery);
    let exactCount = totalMatchCount;
    if (normQ !== normDebounced) {
      const easterEgg = isDeveloperEasterEggQuery(normQ);
      if (!searchIndex && !easterEgg) return;
      const fresh = executeGlobalSearch({
        searchIndex,
        query: q,
        locale,
        manifest,
        pinyinReady,
        aux,
        kindFilter: "all",
      });
      exactCount = fresh.allMatches.length + (easterEgg ? 1 : 0);
    } else if (!searchIndex && !showDevEasterEgg) {
      return;
    }
    trackSearch({
      siteId: manifest.id,
      locale,
      query: q,
      src: "page",
      count: exactCount,
      zero: exactCount === 0,
    });
  };

  useEffect(() => {
    if (isComposing) return;
    const q = debouncedQuery.trim();
    if (q.length < 2 || (!searchIndex && !showDevEasterEgg)) return;
    const timer = window.setTimeout(() => {
      trackSearch({
        siteId: manifest.id,
        locale,
        query: q,
        src: "page",
        count: totalMatchCount,
        zero: totalMatchCount === 0,
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [isComposing, debouncedQuery, searchIndex, showDevEasterEgg, totalMatchCount, manifest.id, locale]);

  const openEntry = (entry: SearchIndexEntry) => {
    reportPageSearchNow();
    const resolved = resolveEntryRoute(entry, aux.traitOwnerByKey);
    navigate(resolved.routePath, { query: resolved.query });
  };

  const quickJumps = [
    { path: "/country", label: t("nav.country", "Countries") },
    { path: "/law", label: t("nav.law", "Laws") },
    { path: "/building", label: t("nav.building", "Buildings") },
    { path: "/goods", label: t("nav.goods", "Goods") },
    { path: "/technology", label: t("nav.technology", "Technologies") },
    { path: "/region", label: t("nav.region", "State Regions") },
    { path: "/company", label: t("nav.company", "Companies") },
    { path: "/character", label: t("nav.character", "Characters") },
    { path: "/achievement", label: t("nav.achievement", "Achievements") },
  ].filter((item) => isRouteSupportedBySite(manifest, item.path));

  return (
    <section className="v2-light-shell" aria-label={t("ui.search", "Global Search")}>
      <header className="v2-light-header">
        <div>
          <h1 className="v2-light-title">{t("ui.search", "Global Search")}</h1>
          <p className="v2-muted" style={{ margin: "4px 0 0", fontSize: "var(--text-sm)" }}>
            {debouncedQuery
              ? t("v2.searchPage.summary", "Found {total} matching records across all categories.", {
                  total: formatNumber(allMatches.length, locale, 0),
                })
              : t(
                  "v2.searchPage.lead",
                  "Search across countries, laws, buildings, goods, technologies, journals, events, and characters with full category filtering.",
                )}
          </p>
        </div>
      </header>

      <div className="v2-card v2-search-page-bar">
        <div className="v2-search-page-input-wrap">
          <LucideIcon name="search" size={18} />
          <input
            ref={inputRef}
            className="v2-input v2-search-modal-input"
            style={{ border: 0, background: "transparent", padding: 0, height: 36 }}
            type="search"
            value={rawInput}
            placeholder={placeholder}
            autoFocus
            onChange={(e) => setRawInput(e.target.value)}
            onCompositionStart={() => setIsComposing(true)}
            onCompositionEnd={(e) => {
              setIsComposing(false);
              setDebouncedQuery(e.currentTarget.value.trim());
            }}
            onKeyDown={(e) => {
              if (!isComposing && !e.nativeEvent.isComposing && e.key === "Enter") {
                const trimmed = rawInput.trim();
                setDebouncedQuery(trimmed);
                reportPageSearchNow(trimmed);
              }
            }}
          />
          {rawInput ? (
            <button
              type="button"
              className="v2-icon-btn"
              aria-label={t("ui.clear", "Clear")}
              onClick={() => {
                setRawInput("");
                setDebouncedQuery("");
                setKindFilter("all");
                inputRef.current?.focus();
              }}
            >
              <LucideIcon name="x" size={15} />
            </button>
          ) : null}
        </div>

        {debouncedQuery && kindCounts.length > 0 ? (
          <div className="v2-search-page-kinds" role="tablist" aria-label={t("v2.allCategories", "All Categories")}>
            <button
              type="button"
              role="tab"
              aria-selected={kindFilter === "all"}
              className={`v2-search-kind-chip ${kindFilter === "all" ? "is-active" : ""}`}
              onClick={() => {
                setKindFilter("all");
                setVisibleCount(PAGE_SIZE);
              }}
            >
              <span>{t("v2.allCategories", "All Categories")}</span>
              <span className="v2-search-kind-count tnum">{formatNumber(allMatches.length, locale, 0)}</span>
            </button>
            {kindCounts.map(({ kind, count }) => {
              const meta = KIND_META[kind];
              const label = meta?.labelKey ? t(meta.labelKey, meta.fallback) : kind;
              const active = kindFilter === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`v2-search-kind-chip ${active ? "is-active" : ""}`}
                  onClick={() => {
                    setKindFilter(kind);
                    setVisibleCount(PAGE_SIZE);
                  }}
                >
                  <span>{label}</span>
                  <span className="v2-search-kind-count tnum">{formatNumber(count, locale, 0)}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {!debouncedQuery ? (
        <section className="v2-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <strong style={{ fontSize: "var(--text-sm)" }}>
            {t("v2.search.quickJumps", "Quick Jumps")}
          </strong>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {quickJumps.map((item) => (
              <button
                key={item.path}
                type="button"
                className="v2-btn"
                onClick={() => navigate(item.path)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </section>
      ) : !searchIndex && !showDevEasterEgg ? (
        <section className="v2-card">
          <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
            {t("v2.search.loading", "Loading search index…")}
          </p>
        </section>
      ) : filteredMatches.length === 0 && !showDevEasterEgg ? (
        <section className="v2-card">
          <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
            {t("v2.noResults")}
          </p>
        </section>
      ) : (
        <section className="v2-card v2-search-page-results">
          <div className="v2-search-page-list">
            {showDevEasterEgg ? (
              <a
                href={devProfileHref}
                className="v2-nav-item v2-search-result-row v2-search-page-row v2-search-easter-egg-row"
                style={{
                  border: "1px solid var(--vic-border-accent)",
                  background: "color-mix(in srgb, var(--vic-accent) 12%, var(--vic-bg-card))",
                  boxShadow: "inset 3px 0 0 var(--vic-accent)",
                }}
                onClick={(e) => {
                  reportPageSearchNow();
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigate(DEVELOPER_ROUTE);
                }}
              >
                <span className="v2-search-result-main">
                  <span className="v2-search-result-primary">
                    <LucideIcon name="sparkles" size={15} />
                    <strong style={{ marginLeft: 6 }}>
                      {locale === "zh-Hant"
                        ? "霜月雪見 · 開發者檔案"
                        : isZh
                          ? "霜月雪见 · 开发者档案"
                          : "Yukimi Schimotzki · Developer Profile"}
                    </strong>
                  </span>
                  <span className="v2-muted v2-search-result-secondary">
                    霜月ユキミ · Yukimi Schimotzki · Shimotsuki Yukimi
                  </span>
                </span>
                <span className="v2-tag is-accent v2-search-result-kind">
                  {locale === "zh-Hant" ? "彩蛋" : isZh ? "彩蛋" : "Easter Egg"}
                </span>
              </a>
            ) : null}
            {visibleItems.map((item) => {
              const { meta, label, secondary, iconSrc, tagPrefix } = resolveSearchEntryPresentation(
                item,
                aux,
                locale,
              );
              const kindLabel = meta.labelKey ? t(meta.labelKey, meta.fallback) : meta.fallback;
              const resolved = resolveEntryRoute(item.entry, aux.traitOwnerByKey);
              const href = buildHref(resolved.routePath, { query: resolved.query });
              return (
                <a
                  key={`${item.entry.kind}:${item.entry.id}`}
                  href={href}
                  className="v2-nav-item v2-search-result-row v2-search-page-row"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    openEntry(item.entry);
                  }}
                >
                  <span className="v2-search-result-main">
                    <span className="v2-search-result-primary" title={label}>
                      <EntityPill
                        label={label}
                        colorGroup={meta.color}
                        iconSrc={iconSrc}
                        tagPrefix={tagPrefix}
                        interactive={false}
                      />
                    </span>
                    <span className="v2-muted v2-search-result-secondary" title={secondary}>
                      {secondary}
                    </span>
                  </span>
                  <span className="v2-tag v2-search-result-kind">{kindLabel}</span>
                </a>
              );
            })}
          </div>

          {remainingCount > 0 ? (
            <div className="v2-search-page-more">
              <button
                type="button"
                className="v2-btn"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              >
                <LucideIcon name="chevron-down" size={15} />
                <span>
                  {t("v2.searchPage.loadMore", "Show more ({remaining} remaining)", {
                    remaining: formatNumber(remainingCount, locale, 0),
                  })}
                </span>
              </button>
            </div>
          ) : null}
        </section>
      )}
    </section>
  );
}
