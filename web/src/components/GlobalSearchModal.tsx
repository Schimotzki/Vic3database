import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/core/app-context";
import { DEVELOPER_ROUTE, isDeveloperEasterEggQuery } from "@/core/developer-easter-egg";
import { formatNumber } from "@/core/i18n";
import { isChineseLocale } from "@/core/locales-config";
import { ensurePinyinLoaded, usePinyinReady } from "@/core/pinyin";
import {
  buildSearchAuxiliaryMaps,
  executeGlobalSearch,
  resolveEntryRoute,
  resolveSearchEntryPresentation,
} from "@/core/search-engine";
import { isRouteSupportedBySite } from "@/core/site-manifest";
import { normalizeTelemetrySearchQuery, trackSearch } from "@/core/telemetry";
import type { SearchIndexEntry } from "@/core/types";
import { EntityPill } from "./EntityPill";
import { LucideIcon } from "./LucideIcon";

const MODAL_RESULT_LIMIT = 35;

export function GlobalSearchModal() {
  const { isSearchOpen, setSearchOpen, searchIndex, dataset, i18n, locale, manifest, navigate, t } =
    useApp();
  const [rawInput, setRawInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [isComposing, setIsComposing] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const isZh = isChineseLocale(locale);
  const pinyinReady = usePinyinReady();

  useEffect(() => {
    if (isSearchOpen && isZh) {
      void ensurePinyinLoaded();
    }
  }, [isSearchOpen, isZh]);

  const aux = useMemo(
    () => buildSearchAuxiliaryMaps(dataset, searchIndex, i18n, locale),
    [dataset, searchIndex, i18n, locale],
  );

  useEffect(() => {
    if (isSearchOpen) {
      setActiveIdx(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setRawInput("");
      setDebouncedQuery("");
    }
  }, [isSearchOpen]);

  useEffect(() => {
    if (isComposing) return;
    const timer = window.setTimeout(() => {
      setDebouncedQuery(rawInput.trim().toLowerCase());
      setActiveIdx(0);
    }, 90);
    return () => window.clearTimeout(timer);
  }, [rawInput, isComposing]);

  const { allMatches } = useMemo(
    () =>
      executeGlobalSearch({
        searchIndex,
        query: debouncedQuery,
        locale,
        manifest,
        pinyinReady,
        aux,
      }),
    [searchIndex, debouncedQuery, locale, manifest, pinyinReady, aux],
  );

  const results = useMemo(() => allMatches.slice(0, MODAL_RESULT_LIMIT), [allMatches]);
  const showDevEasterEgg = useMemo(
    () => isDeveloperEasterEggQuery(debouncedQuery),
    [debouncedQuery],
  );
  const totalSelectableRows = results.length + (showDevEasterEgg ? 1 : 0);
  const totalMatchCount = allMatches.length + (showDevEasterEgg ? 1 : 0);

  const reportModalSearchNow = (overrideQuery?: string) => {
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
        query: normQ,
        locale,
        manifest,
        pinyinReady,
        aux,
      });
      exactCount = fresh.allMatches.length + (easterEgg ? 1 : 0);
    } else if (!searchIndex && !showDevEasterEgg) {
      return;
    }
    trackSearch({
      siteId: manifest.id,
      locale,
      query: q,
      src: "modal",
      count: exactCount,
      zero: exactCount === 0,
    });
  };

  useEffect(() => {
    if (!isSearchOpen || isComposing) return;
    const q = debouncedQuery.trim();
    if (q.length < 2 || (!searchIndex && !showDevEasterEgg)) return;
    const timer = window.setTimeout(() => {
      trackSearch({
        siteId: manifest.id,
        locale,
        query: q,
        src: "modal",
        count: totalMatchCount,
        zero: totalMatchCount === 0,
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [isSearchOpen, isComposing, debouncedQuery, searchIndex, showDevEasterEgg, totalMatchCount, manifest.id, locale]);

  if (!isSearchOpen) return null;

  const openDeveloperProfile = () => {
    reportModalSearchNow();
    setSearchOpen(false);
    navigate(DEVELOPER_ROUTE);
  };

  const selectEntry = (entry: SearchIndexEntry) => {
    reportModalSearchNow();
    setSearchOpen(false);
    const resolved = resolveEntryRoute(entry, aux.traitOwnerByKey);
    navigate(resolved.routePath, { query: resolved.query });
  };

  const openFullSearchPage = () => {
    const q = rawInput.trim();
    reportModalSearchNow(q);
    setSearchOpen(false);
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    navigate("/search", { query });
  };

  const openLocLookupPage = () => {
    const q = rawInput.trim();
    reportModalSearchNow(q);
    setSearchOpen(false);
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    navigate("/loc", { query });
  };

  const quickJumps = [
    { path: "/country", label: t("nav.country", "Countries") },
    { path: "/region", label: t("nav.region", "State Regions") },
    { path: "/region/statistics", label: t("nav.stateStatisticsCalculator", "State Statistics") },
    { path: "/achievement", label: t("nav.achievement", "Achievements") },
    { path: "/pops", label: t("v2.nav.popsProfessions", "Pops & Qualifications") },
    { path: "/culture", label: t("nav.culture", "Cultures") },
    { path: "/religion", label: t("nav.religion", "Religions") },
    { path: "/character", label: t("nav.character", "Characters") },
    { path: "/law", label: t("nav.law", "Laws") },
    { path: "/law/amendments", label: t("board.law.tab.amendments", "Law Amendments") },
    { path: "/ideology", label: t("nav.ideology", "Ideologies") },
    { path: "/interest-group", label: t("nav.interestGroup", "Interest Groups") },
    { path: "/party", label: t("nav.party", "Parties") },
    { path: "/technology", label: t("nav.technology", "Technologies") },
    { path: "/technology/simulator", label: t("v2.nav.techSimulator", "Tech Simulator") },
    { path: "/military/army", label: t("nav.military", "Military") },
    { path: "/building/output", label: t("v2.nav.outputCalc", "Output Calculator") },
    { path: "/building/planner", label: t("v2.nav.industryPlanner", "Industry Planner") },
    { path: "/company/solver", label: t("board.company.solverEntry", "Company Solver") },
    { path: "/company/composer", label: t("board.company.composer.entry", "Company Composer") },
    { path: "/building", label: t("nav.building", "Buildings") },
    { path: "/goods", label: t("nav.goods", "Goods") },
    { path: "/company", label: t("nav.company", "Companies") },
    { path: "/journal", label: t("nav.journal", "Journals") },
    { path: "/diff", label: t("v2.nav.patchDiff", "Version & Mod Diff") },
    { path: "/loc", label: t("v2.nav.locLookup", "Localization Lookup") },
    { path: "/modifiers", label: t("v2.nav.modifiersLookup", "Modifier Lookup") },
  ].filter((item) => isRouteSupportedBySite(manifest, item.path));

  return (
    <div
      className="v2-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("ui.search", "Global Search")}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setSearchOpen(false);
      }}
    >
      <div className="v2-modal">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "12px 14px",
            borderBottom: "1px solid var(--vic-border-subtle)",
          }}
        >
          <LucideIcon name="search" size={18} />
          <input
            ref={inputRef}
            className="v2-input v2-search-modal-input"
            style={{ border: 0, background: "transparent", padding: 0, height: 32 }}
            type="search"
            value={rawInput}
            placeholder={
              manifest.id === "realism-ai"
                ? t("v2.ui.323215f1", "Search historical characters, traits, or keys…")
                : !isRouteSupportedBySite(manifest, "/country") && !isRouteSupportedBySite(manifest, "/law")
                  ? t("v2.searchPlaceholder.regionOnly")
                  : t("v2.searchPlaceholder")
            }
            onChange={(e) => setRawInput(e.target.value)}
            onCompositionStart={() => setIsComposing(true)}
            onCompositionEnd={(e) => {
              setIsComposing(false);
              setDebouncedQuery(e.currentTarget.value.trim().toLowerCase());
            }}
            onKeyDown={(e) => {
              if (isComposing) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIdx((i) => Math.min(Math.max(0, totalSelectableRows - 1), i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter" && e.shiftKey) {
                e.preventDefault();
                openFullSearchPage();
              } else if (e.key === "Enter") {
                if (showDevEasterEgg && activeIdx === 0) {
                  e.preventDefault();
                  openDeveloperProfile();
                } else {
                  const targetIdx = showDevEasterEgg ? activeIdx - 1 : activeIdx;
                  if (results[targetIdx]) {
                    e.preventDefault();
                    selectEntry(results[targetIdx].entry);
                  }
                }
              }
            }}
          />
          <button
            type="button"
            className="v2-icon-btn"
            onClick={() => setSearchOpen(false)}
            aria-label={t("ui.close", "Close")}
          >
            <LucideIcon name="x" size={16} />
          </button>
        </div>

        <div style={{ overflowY: "auto", padding: "10px 12px", maxHeight: 460 }}>
          {!debouncedQuery ? (
            <div style={{ padding: "12px 6px", display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                {t("v2.search.quickJumps", "Quick Jumps")}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {quickJumps.map((item) => (
                  <button
                    key={item.path}
                    type="button"
                    className="v2-btn is-sm"
                    onClick={() => {
                      setSearchOpen(false);
                      navigate(item.path);
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          ) : !searchIndex && !showDevEasterEgg ? (
            <p className="v2-muted" style={{ margin: "12px 6px", fontSize: "var(--text-sm)" }}>
              {t("v2.search.loading", "Loading search index…")}
            </p>
          ) : results.length === 0 && !showDevEasterEgg ? (
            <div style={{ margin: "12px 6px", display: "flex", flexDirection: "column", gap: 10 }}>
              <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                {t("v2.noResults")}
              </p>
              <div>
                <button
                  type="button"
                  className="v2-btn is-sm"
                  onClick={openLocLookupPage}
                >
                  <LucideIcon name="languages" size={14} />
                  <span>{t("v2.searchModal.searchInLoc", "Search in Localization Lookup (/loc)")}</span>
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {showDevEasterEgg ? (
                <button
                  type="button"
                  className={`v2-nav-item v2-search-result-row v2-search-easter-egg-row ${activeIdx === 0 ? "is-active" : ""}`}
                  style={{
                    border: "1px solid var(--vic-border-accent)",
                    background: "color-mix(in srgb, var(--vic-accent) 12%, var(--vic-bg-card))",
                    boxShadow: "inset 3px 0 0 var(--vic-accent)",
                  }}
                  onMouseEnter={() => setActiveIdx(0)}
                  onClick={openDeveloperProfile}
                >
                  <span className="v2-search-result-main">
                    <span className="v2-search-result-primary">
                      <LucideIcon name="sparkles" size={14} />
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
                </button>
              ) : null}
              {results.map((item, idx) => {
                const rowIdx = showDevEasterEgg ? idx + 1 : idx;
                const { meta, label, secondary, iconSrc, tagPrefix } = resolveSearchEntryPresentation(
                  item,
                  aux,
                  locale,
                );
                const kindLabel = meta.labelKey ? t(meta.labelKey, meta.fallback) : meta.fallback;
                return (
                  <button
                    key={`${item.entry.kind}:${item.entry.id}`}
                    type="button"
                    className={`v2-nav-item v2-search-result-row ${rowIdx === activeIdx ? "is-active" : ""}`}
                    onMouseEnter={() => setActiveIdx(rowIdx)}
                    onClick={() => selectEntry(item.entry)}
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
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {debouncedQuery && allMatches.length > 0 ? (
          <div className="v2-search-modal-footer">
            <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
              {allMatches.length > results.length
                ? t("v2.searchModal.showingTop", "Showing top {shown} of {total} results", {
                    shown: formatNumber(results.length, locale, 0),
                    total: formatNumber(allMatches.length, locale, 0),
                  })
                : t("v2.searchModal.totalResults", "{total} results", {
                    total: formatNumber(allMatches.length, locale, 0),
                  })}
            </span>
            <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className="v2-btn is-sm"
                onClick={openLocLookupPage}
              >
                <LucideIcon name="languages" size={13} />
                <span>{t("v2.searchModal.lookupLocShort", "Lookup in /loc")}</span>
              </button>
              <button
                type="button"
                className="v2-btn v2-search-modal-all-btn"
                onClick={openFullSearchPage}
              >
                <span>{t("v2.searchModal.viewAll", "Open full search page")}</span>
                <LucideIcon name="arrow-right" size={14} />
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
