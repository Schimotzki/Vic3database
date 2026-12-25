import { isChineseLocale } from "@/core/locales-config";
import { useEffect, useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import { copyTextToClipboard } from "@/core/clipboard";
import { loadVanillaRegionsBaseline } from "@/core/data-loader";
import {
  buildCountryDisplayNameLookup,
  buildStateStatisticsMarkdownSummary,
  buildStateStatisticsRows,
  buildStateStatisticsXlsxSheet,
  collectDatasetResourceKeys,
  filterStateStatisticsRows,
  formatSignedDelta,
  getStateStatResourceGroupLabel,
  parseStateStatisticsQuery,
  resolveStateStatResourceIconUrl,
  serializeStateStatisticsQuery,
  sortStateStatisticsRows,
  summarizeStateStatisticsSelection,
  type StateStatDiffMode,
  type StateStatSortDir,
  type StateStatSplitMode,
} from "@/core/domain/state-statistics-engine";
import { downloadXlsxWorkbook } from "@/core/export/xlsx-exporter";
import { entityText, formatNumber, localizedCompare, tLocale } from "@/core/i18n";
import { getResourceDisplayName } from "@/core/map/map-layers";
import { isRouteSupportedBySite, siteDisplayTitle } from "@/core/site-manifest";
import type { BuildingRecord, VanillaRegionBaselineEntry } from "@/core/types";
import "@/styles/state-statistics.css";

const DEFAULT_VISIBLE_RESOURCES = [
  "building_coal_mine",
  "building_iron_mine",
  "building_sulfur_mine",
  "building_lead_mine",
  "building_oil_rig",
  "building_rubber_plantation",
  "building_logging_camp",
];

const PAGE_SIZE_OPTIONS = [50, 100, 200, 0] as const;

export interface StateStatisticsTableViewProps {
  onSwitchToSummary?: () => void;
}

export function StateStatisticsTableView({ onSwitchToSummary }: StateStatisticsTableViewProps = {}) {
  const {
    route,
    manifest,
    locale,
    dataset,
    i18n,
    ensureChunks,
    navigate,
    buildHref,
    t,
  } = useApp();
  const isEn = !isChineseLocale(locale);
  const canCountry = isRouteSupportedBySite(manifest, "/country");
  const hasVanillaBaseline = Boolean(manifest.data.hasVanillaBaseline);

  const [loading, setLoading] = useState(true);
  const [vanillaBaseline, setVanillaBaseline] = useState<Record<
    string,
    VanillaRegionBaselineEntry
  > | null>(null);

  const initialQuery = useMemo(() => parseStateStatisticsQuery(route.query), [route.query]);

  const [searchQuery, setSearchQuery] = useState("");
  const [strategicRegionKey, setStrategicRegionKey] = useState(initialQuery.strategicRegionKey);
  const [geographicRegionKey, setGeographicRegionKey] = useState(initialQuery.geographicRegionKey);
  const [ownerFilter, setOwnerFilter] = useState(initialQuery.countryTag);
  const [countryPerspectiveTag, setCountryPerspectiveTag] = useState(initialQuery.countryTag);
  const [includeSplitResources, setIncludeSplitResources] = useState(initialQuery.includeSplit);
  const [resourceFilters, setResourceFilters] = useState<string[]>([]);
  const [resourceLogic, setResourceLogic] = useState<"AND" | "OR">("AND");
  const [onlyMapi, setOnlyMapi] = useState(false);
  const [splitMode, setSplitMode] = useState<StateStatSplitMode>("all");
  const [diffMode, setDiffMode] = useState<StateStatDiffMode>("all");
  const [showDelta, setShowDelta] = useState<boolean>(hasVanillaBaseline);
  const [sortBy, setSortBy] = useState<string>("population");
  const [sortDir, setSortDir] = useState<StateStatSortDir>("desc");
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set(initialQuery.stateKeys));
  const [visibleResourceCols, setVisibleResourceCols] = useState<string[]>(DEFAULT_VISIBLE_RESOURCES);
  const [colPickerOpen, setColPickerOpen] = useState(false);
  const [resourceChipsExpanded, setResourceChipsExpanded] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [expandedAggResources, setExpandedAggResources] = useState<Set<string>>(() => new Set());
  const [pageSize, setPageSize] = useState<number>(100);
  const [page, setPage] = useState<number>(1);
  const [copyFeedback, setCopyFeedback] = useState<"" | "link" | "summary">("");
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setShowDelta(hasVanillaBaseline);
  }, [hasVanillaBaseline]);

  // Load region + building + country chunks (load country even on ERWR/TR-RR when chunk exists so owner names resolve cleanly)
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const chunks = ["region", "building"];
    if (canCountry || dataset?.index?.chunks?.country) chunks.push("country");
    Promise.all([
      ensureChunks(chunks),
      hasVanillaBaseline ? loadVanillaRegionsBaseline(manifest.id) : Promise.resolve(null),
    ])
      .then(([, baseline]) => {
        if (cancelled) return;
        setVanillaBaseline(baseline);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks, canCountry, dataset?.index?.chunks?.country, hasVanillaBaseline, manifest.id]);

  // Document title per AGENTS.md 3.4 sub-board rule
  useEffect(() => {
    const title = t(
      "board.stateStatistics.title",
      "State Resource & Population Statistics",
    );
    document.title = `${title} - ${siteDisplayTitle(manifest, locale)}`;
  }, [manifest, locale, isEn, t]);

  const stateRegions = dataset?.stateRegions || [];
  const strategicRegions = dataset?.strategicRegions || [];
  const geographicRegions = dataset?.geographicRegions || [];
  const countries = dataset?.countries || [];
  const buildings = dataset?.buildings || [];

  const buildingsByKey = useMemo<ReadonlyMap<string, BuildingRecord>>(
    () => new Map(buildings.map((b) => [b.key, b])),
    [buildings],
  );

  const countryNameByTag = useMemo(() => {
    const map = buildCountryDisplayNameLookup(countries, i18n);
    // Fallback to owner loc entries embedded in stateRegions for subsites without country chunk
    for (const st of stateRegions) {
      for (const owner of st.starting_owners || []) {
        const tag = String(owner?.tag || "").toUpperCase();
        if (!tag || map.has(tag)) continue;
        const locName = entityText(i18n, owner, "name", "");
        if (locName && locName.toUpperCase() !== tag) {
          map.set(tag, locName);
        }
      }
    }
    return map;
  }, [countries, stateRegions, i18n]);

  const availableResourceKeys = useMemo(
    () => collectDatasetResourceKeys(stateRegions, strategicRegions),
    [stateRegions, strategicRegions],
  );

  // Drop stale mod-exclusive resource filters when switching between sites (e.g. TR-RR -> vanilla)
  useEffect(() => {
    if (availableResourceKeys.length === 0) return;
    const availSet = new Set(availableResourceKeys);
    setResourceFilters((prev) => {
      const next = prev.filter((k) => availSet.has(k));
      return next.length === prev.length ? prev : next;
    });
  }, [availableResourceKeys]);

  // Ensure mod-exclusive resources (e.g. TR-RR) can be toggled cleanly while keeping default list valid
  const effectiveVisibleResourceCols = useMemo(() => {
    const availSet = new Set(availableResourceKeys);
    const valid = visibleResourceCols.filter((k) => availSet.has(k));
    if (valid.length > 0) return valid;
    return availableResourceKeys.slice(0, 7);
  }, [visibleResourceCols, availableResourceKeys]);

  // Initialize country states when URL carries ?country=TAG without ?states=
  useEffect(() => {
    if (!initialQuery.countryTag || initialQuery.stateKeys.length > 0 || countries.length === 0) return;
    const matched = countries.find((c) => c.tag.toUpperCase() === initialQuery.countryTag);
    if (!matched?.startingStates?.length) return;
    setSelectedKeys(new Set(matched.startingStates));
  }, [initialQuery.countryTag, initialQuery.stateKeys.length, countries]);

  const allLandRows = useMemo(
    () =>
      buildStateStatisticsRows({
        stateRegions,
        strategicRegions,
        geographicRegions,
        vanillaBaseline: hasVanillaBaseline ? vanillaBaseline : null,
        i18n,
        countryPerspectiveTag,
      }),
    [stateRegions, strategicRegions, geographicRegions, hasVanillaBaseline, vanillaBaseline, i18n, countryPerspectiveTag],
  );

  const filteredRows = useMemo(
    () =>
      filterStateStatisticsRows(
        allLandRows,
        {
          query: searchQuery,
          strategicRegionKey,
          geographicRegionKey,
          ownerTag: ownerFilter,
          resourceKeys: resourceFilters,
          resourceLogic,
          onlyMapi,
          splitMode,
          diffMode: hasVanillaBaseline && showDelta ? diffMode : "all",
        },
        countryNameByTag,
      ),
    [
      allLandRows,
      searchQuery,
      strategicRegionKey,
      geographicRegionKey,
      ownerFilter,
      resourceFilters,
      resourceLogic,
      onlyMapi,
      splitMode,
      hasVanillaBaseline,
      showDelta,
      diffMode,
      countryNameByTag,
    ],
  );

  const sortedRows = useMemo(
    () => sortStateStatisticsRows(filteredRows, sortBy, sortDir, locale),
    [filteredRows, sortBy, sortDir, locale],
  );

  // Reset pagination when filter/sort changes
  useEffect(() => {
    setPage(1);
  }, [
    searchQuery,
    strategicRegionKey,
    geographicRegionKey,
    ownerFilter,
    resourceFilters,
    resourceLogic,
    onlyMapi,
    splitMode,
    diffMode,
    sortBy,
    sortDir,
    pageSize,
  ]);

  const pageCount = pageSize > 0 ? Math.max(1, Math.ceil(sortedRows.length / pageSize)) : 1;
  const safePage = Math.min(page, pageCount);
  const displayedRows = useMemo(() => {
    if (pageSize <= 0) return sortedRows;
    const start = (safePage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, pageSize, safePage]);

  // Summary targets: explicitly checked states if any, otherwise the current filtered set
  const summarySourceRows = useMemo(() => {
    if (selectedKeys.size > 0) {
      return allLandRows.filter((r) => selectedKeys.has(r.key));
    }
    return filteredRows;
  }, [allLandRows, selectedKeys, filteredRows]);

  const summary = useMemo(
    () =>
      summarizeStateStatisticsSelection({
        selectedRows: summarySourceRows,
        allLandRows,
        countryPerspectiveTag,
        includeSplitResources,
      }),
    [summarySourceRows, allLandRows, countryPerspectiveTag, includeSplitResources],
  );

  const strategicOptions = useMemo(() => {
    const used = new Set(allLandRows.map((r) => r.strategicRegionKey).filter(Boolean));
    return strategicRegions
      .filter((sr) => used.has(sr.key))
      .map((sr) => ({ key: sr.key, label: entityText(i18n, sr, "name", sr.key) }))
      .sort((a, b) => localizedCompare(a.label, b.label, locale));
  }, [strategicRegions, allLandRows, i18n, locale]);

  const geographicOptions = useMemo(() => {
    return geographicRegions
      .map((gr) => ({ key: gr.key, label: entityText(i18n, gr, "name", gr.key) }))
      .sort((a, b) => localizedCompare(a.label, b.label, locale));
  }, [geographicRegions, i18n, locale]);

  const ownerOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of allLandRows) {
      for (const tag of r.ownerTags) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .map(([tag, stateCount]) => ({
        tag,
        name: countryNameByTag.get(tag) || tag,
        stateCount,
      }))
      .sort((a, b) => b.stateCount - a.stateCount || localizedCompare(a.name, b.name, locale));
  }, [allLandRows, countryNameByTag, locale]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(col);
      setSortDir(col === "name" ? "asc" : "desc");
    }
  };

  const toggleSelectRow = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    const allFilteredSelected =
      filteredRows.length > 0 && filteredRows.every((r) => selectedKeys.has(r.key));
    if (allFilteredSelected) {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        for (const r of filteredRows) next.delete(r.key);
        return next;
      });
    } else {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        for (const r of filteredRows) next.add(r.key);
        return next;
      });
    }
  };

  const loadCountryIntoSelection = (tag: string, mode: "replace" | "append") => {
    const upper = tag.toUpperCase();
    const matchedKeys = allLandRows
      .filter((r) => r.ownerTags.includes(upper))
      .map((r) => r.key);
    if (mode === "replace") {
      setSelectedKeys(new Set(matchedKeys));
      setCountryPerspectiveTag(upper);
      setOwnerFilter(upper);
    } else {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        for (const k of matchedKeys) next.add(k);
        return next;
      });
    }
  };

  const clearSelectionAndFilters = () => {
    setSearchQuery("");
    setStrategicRegionKey("");
    setGeographicRegionKey("");
    setOwnerFilter("");
    setCountryPerspectiveTag("");
    setIncludeSplitResources(false);
    setResourceFilters([]);
    setOnlyMapi(false);
    setSplitMode("all");
    setDiffMode("all");
    setSelectedKeys(new Set());
  };

  const handleExportXlsx = (scope: "filtered" | "selected") => {
    const targetRows = scope === "selected" && selectedKeys.size > 0
      ? sortedRows.filter((r) => selectedKeys.has(r.key))
      : sortedRows;
    const sheet = buildStateStatisticsXlsxSheet({
      rows: targetRows,
      resourceColumns: effectiveVisibleResourceCols,
      showDelta: hasVanillaBaseline && showDelta,
      i18n,
      buildingsByKey,
      countryNameByTag,
    });
    const suffix =
      scope === "selected" && selectedKeys.size > 0
        ? `-selected-${targetRows.length}`
        : ownerFilter
          ? `-${ownerFilter}`
          : "";
    downloadXlsxWorkbook(sheet, `vic3-state-statistics-${manifest.id}${suffix}.xlsx`);
  };

  const handleCopyShareLink = () => {
    const countryStates = countryPerspectiveTag
      ? allLandRows.filter((r) => r.ownerTags.includes(countryPerspectiveTag)).map((r) => r.key)
      : undefined;
    const query = serializeStateStatisticsQuery({
      countryTag: countryPerspectiveTag,
      stateKeys: [...selectedKeys],
      countryDefaultStates: countryStates,
      includeSplit: includeSplitResources,
    });
    const rel = buildHref("/region/statistics", { query });
    const fullUrl = `${window.location.origin}${rel}`;
    void copyTextToClipboard(fullUrl).then((ok) => {
      if (!ok) return;
      setCopyFeedback("link");
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopyFeedback("");
        copyTimerRef.current = null;
      }, 2000);
    });
  };

  const handleCopySummary = () => {
    const heading = countryPerspectiveTag
      ? `${countryNameByTag.get(countryPerspectiveTag) || countryPerspectiveTag} (${countryPerspectiveTag})`
      : t("board.stateStatistics.title", "State Resource & Population Statistics");
    const md = buildStateStatisticsMarkdownSummary({
      summary,
      i18n,
      buildingsByKey,
      title: heading,
    });
    void copyTextToClipboard(md).then((ok) => {
      if (!ok) return;
      setCopyFeedback("summary");
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopyFeedback("");
        copyTimerRef.current = null;
      }, 2000);
    });
  };

  const toggleResourceFilter = (rKey: string) => {
    setResourceFilters((prev) =>
      prev.includes(rKey) ? prev.filter((k) => k !== rKey) : [...prev, rKey],
    );
  };

  const toggleVisibleResourceCol = (rKey: string) => {
    setVisibleResourceCols((prev) =>
      prev.includes(rKey) ? prev.filter((k) => k !== rKey) : [...prev, rKey],
    );
  };

  const toggleAggResourceExpand = (rKey: string) => {
    setExpandedAggResources((prev) => {
      const next = new Set(prev);
      if (next.has(rKey)) next.delete(rKey);
      else next.add(rKey);
      return next;
    });
  };

  const renderSortIcon = (col: string) => {
    if (sortBy !== col) return null;
    return <LucideIcon name={sortDir === "desc" ? "arrow-down" : "arrow-up"} size={13} />;
  };

  const getAriaSort = (col: string): "ascending" | "descending" | "none" => {
    if (sortBy !== col) return "none";
    return sortDir === "asc" ? "ascending" : "descending";
  };

  const visibleChips = resourceChipsExpanded
    ? availableResourceKeys
    : availableResourceKeys.slice(0, 10);

  const vanillaChangedCount = useMemo(
    () => allLandRows.filter((r) => Boolean(r.baselineDiff?.hasAnyDiff)).length,
    [allLandRows],
  );

  const hasActiveFilters = Boolean(
    searchQuery ||
      strategicRegionKey ||
      geographicRegionKey ||
      ownerFilter ||
      resourceFilters.length > 0 ||
      onlyMapi ||
      splitMode !== "all" ||
      (hasVanillaBaseline && diffMode !== "all"),
  );

  return (
    <section className="v2-stat-shell" aria-label={tLocale(locale, "v2.ui.be124e15", "State Resource & Population Statistics")}>
      {/* Header Toolbar (36px controls + 26px hero metadata) */}
      <header className="v2-stat-header">
        <div className="v2-stat-header-left">
          {onSwitchToSummary ? (
            <div className="v2-tabs" role="tablist" aria-label={tLocale(locale, "v2.ui.b37278fa", "Statistics view mode")}>
              <button
                type="button"
                role="tab"
                aria-selected={false}
                className="v2-tab-btn"
                onClick={onSwitchToSummary}
              >
                {tLocale(locale, "v2.ui.4626c2f9", "Summary & Planner")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={true}
                className="v2-tab-btn is-active"
              >
                {hasVanillaBaseline
                  ? tLocale(locale, "v2.ui.9df7592c", "All-States & Delta")
                  : tLocale(locale, "v2.ui.91d313e1", "All-States Table")}
              </button>
            </div>
          ) : null}
          <button
            type="button"
            className="v2-btn"
            onClick={() => navigate("/region")}
            title={tLocale(locale, "v2.ui.6a444533", "Back to State Regions & Map")}
          >
            <LucideIcon name="arrow-left" size={15} />
            <span>{tLocale(locale, "v2.ui.06d81bac", "Regions & Map")}</span>
          </button>
          <h1 className="v2-stat-title">
            {t(
              "board.stateStatistics.title",
              "State Resource & Population Statistics",
            )}
          </h1>
          <div className="v2-stat-hero-meta">
            <span className="v2-tag tnum">
              {tLocale(locale, "v2.ui.6bafae74", "{v0} / {v1} states", { v0: formatNumber(filteredRows.length, locale, 0), v1: formatNumber(allLandRows.length, locale, 0) })}
            </span>
            {selectedKeys.size > 0 ? (
              <span className="v2-tag is-accent tnum">
                {tLocale(locale, "v2.ui.726ad200", "{v0} selected", { v0: formatNumber(selectedKeys.size, locale, 0) })}
              </span>
            ) : null}
          </div>
        </div>

        <div className="v2-stat-header-actions">
          {hasVanillaBaseline ? (
            <>
              <button
                type="button"
                className={`v2-btn ${showDelta ? "is-primary" : ""}`}
                aria-pressed={showDelta}
                onClick={() => setShowDelta((v) => !v)}
              >
                <LucideIcon name="git-compare" size={15} />
                <span>{tLocale(locale, "v2.ui.0debe968", "Vanilla Delta")}</span>
              </button>
              <button
                type="button"
                className={`v2-btn ${showDelta && diffMode === "changed" ? "is-primary" : ""}`}
                aria-pressed={showDelta && diffMode === "changed"}
                onClick={() => {
                  if (showDelta && diffMode === "changed") {
                    setDiffMode("all");
                  } else {
                    setShowDelta(true);
                    setDiffMode("changed");
                  }
                }}
                title={
                  tLocale(locale, "v2.ui.140fff7f", "Show only states with resource or arable land changes compared to vanilla")
                }
              >
                <LucideIcon name="filter" size={14} />
                <span className="tnum">
                  {tLocale(locale, "v2.ui.9fa5da75", "Changed Only ({v0})", { v0: vanillaChangedCount })}
                </span>
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="v2-btn"
            onClick={() => {
              const q: Record<string, string> = {};
              if (selectedKeys.size > 0 && selectedKeys.size <= 120) {
                q.states = [...selectedKeys].join(",");
                q.layer = "owner";
              } else if (ownerFilter) {
                q.owner = ownerFilter;
                q.layer = "owner";
              } else if (resourceFilters.length > 0) {
                q.layer = "resource";
                q.res = resourceFilters.join(",");
              }
              navigate("/region", Object.keys(q).length ? { query: q } : undefined);
            }}
            title={
              selectedKeys.size > 0
                ? tLocale(locale, "v2.ui.cc242755", "Highlight {v0} selected states on interactive map", { v0: selectedKeys.size })
                : tLocale(locale, "v2.ui.04a92e4f", "View current filter on interactive map")
            }
          >
            <LucideIcon name="map" size={15} />
            <span>
              {selectedKeys.size > 0
                ? tLocale(locale, "v2.ui.ee47f18b", "Highlight on Map ({v0})", { v0: selectedKeys.size })
                : tLocale(locale, "v2.ui.41babb01", "View on Map")}
            </span>
          </button>
          <button
            type="button"
            className="v2-btn"
            onClick={handleCopyShareLink}
            title={tLocale(locale, "v2.ui.2716bec0", "Copy shareable URL")}
          >
            <LucideIcon name="link" size={15} />
            <span>
              {copyFeedback === "link"
                ? tLocale(locale, "ui.copied", "Copied")
                : tLocale(locale, "board.economy.outputCalc.share", "Copy Share Link")}
            </span>
          </button>
          <button
            type="button"
            className="v2-btn is-primary"
            onClick={() => handleExportXlsx(selectedKeys.size > 0 ? "selected" : "filtered")}
            disabled={sortedRows.length === 0}
          >
            <LucideIcon name="download" size={15} />
            <span>
              {selectedKeys.size > 0
                ? tLocale(locale, "v2.ui.aa5511cf", "Export Selected ({v0}) Excel", { v0: selectedKeys.size })
                : tLocale(locale, "v2.ui.7f3f1045", "Export Excel")}
            </span>
          </button>
        </div>
      </header>

      {/* Multi-Dimensional Filter Bar */}
      <section
        className={`v2-stat-controls ${mobileFiltersOpen ? "is-mobile-open" : ""}`}
        aria-label={tLocale(locale, "v2.ui.978f8be4", "Filters")}
      >
        <div className="v2-stat-filter-row">
          <div className="v2-stat-search-box">
            <LucideIcon name="search" size={15} />
            <input
              type="search"
              className="v2-stat-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                tLocale(locale, "v2.ui.84326dc4", "Search state, region, or TAG…")
              }
              aria-label={tLocale(locale, "board.stateStatistics.search", "Search states")}
            />
          </div>

          <button
            type="button"
            className={`v2-btn v2-stat-mobile-filter-toggle ${mobileFiltersOpen ? "is-primary" : ""}`}
            aria-expanded={mobileFiltersOpen}
            onClick={() => setMobileFiltersOpen((v) => !v)}
          >
            <LucideIcon name="sliders-horizontal" size={14} />
            <span>
              {mobileFiltersOpen
                ? tLocale(locale, "v2.ui.df348f28", "Hide Filters")
                : tLocale(locale, "v2.ui.dfee2b22", "Filters")}
            </span>
          </button>

          <select
            className="v2-stat-select"
            value={strategicRegionKey}
            onChange={(e) => setStrategicRegionKey(e.target.value)}
            aria-label={tLocale(locale, "entity.strategicRegion", "Strategic Region")}
          >
            <option value="">{tLocale(locale, "v2.ui.8fb6c900", "All Strategic Regions")}</option>
            {strategicOptions.map((sr) => (
              <option key={sr.key} value={sr.key}>
                {sr.label}
              </option>
            ))}
          </select>

          <select
            className="v2-stat-select"
            value={geographicRegionKey}
            onChange={(e) => setGeographicRegionKey(e.target.value)}
            aria-label={tLocale(locale, "entity.geographicRegion", "Geographic Region")}
          >
            <option value="">{tLocale(locale, "v2.ui.73d60d16", "All Geographic Regions")}</option>
            {geographicOptions.map((gr) => (
              <option key={gr.key} value={gr.key}>
                {gr.label}
              </option>
            ))}
          </select>

          <select
            className="v2-stat-select"
            value={ownerFilter}
            onChange={(e) => {
              const nextTag = e.target.value;
              setOwnerFilter(nextTag);
              if (!nextTag) setCountryPerspectiveTag("");
            }}
            aria-label={tLocale(locale, "v2.ui.a4eb210c", "Starting Owner")}
          >
            <option value="">{tLocale(locale, "v2.ui.bede5764", "All Starting Countries")}</option>
            {ownerOptions.map((o) => (
              <option key={o.tag} value={o.tag}>
                {o.name} ({o.tag}) · {o.stateCount}
              </option>
            ))}
          </select>

          {ownerFilter ? (
            <button
              type="button"
              className="v2-btn"
              onClick={() => loadCountryIntoSelection(ownerFilter, "replace")}
              title={tLocale(locale, "v2.ui.d294baf8", "Load country starting states into summary calculator")}
            >
              <LucideIcon name="flag" size={14} />
              <span>{tLocale(locale, "v2.ui.073a30ca", "Country Perspective")}</span>
            </button>
          ) : null}

          <select
            className="v2-stat-select"
            value={splitMode}
            onChange={(e) => setSplitMode(e.target.value as StateStatSplitMode)}
            aria-label={tLocale(locale, "v2.ui.54284c2b", "Split State Filter")}
          >
            <option value="all">{tLocale(locale, "v2.ui.4bab5500", "All (incl. Split)")}</option>
            <option value="split">{tLocale(locale, "v2.ui.85352fd1", "Split States Only")}</option>
            <option value="whole">{tLocale(locale, "v2.ui.ae61ec12", "Single-Owner Only")}</option>
          </select>

          {hasVanillaBaseline && showDelta ? (
            <select
              className="v2-stat-select"
              value={diffMode}
              onChange={(e) => setDiffMode(e.target.value as StateStatDiffMode)}
              aria-label={tLocale(locale, "v2.ui.8055c3e4", "Vanilla Diff Filter")}
            >
              <option value="all">{tLocale(locale, "v2.ui.2200c193", "All Delta Status")}</option>
              <option value="changed">{tLocale(locale, "v2.ui.00b4fd43", "Modified vs. Vanilla")}</option>
              <option value="increased">{tLocale(locale, "v2.ui.5395c350", "Net Increase vs. Vanilla")}</option>
              <option value="decreased">{tLocale(locale, "v2.ui.556cbdfd", "Net Decrease vs. Vanilla")}</option>
            </select>
          ) : null}

          <button
            type="button"
            className={`v2-btn ${onlyMapi ? "is-primary" : ""}`}
            aria-pressed={onlyMapi}
            onClick={() => setOnlyMapi((v) => !v)}
          >
            <span>MAPI</span>
          </button>

          {hasActiveFilters || selectedKeys.size > 0 ? (
            <button type="button" className="v2-btn" onClick={clearSelectionAndFilters}>
              <LucideIcon name="rotate-ccw" size={14} />
              <span>{tLocale(locale, "board.stateStatistics.reset", "Reset")}</span>
            </button>
          ) : null}
        </div>

        {/* Resource Multi-Filter Chips */}
        <div className="v2-stat-chip-bar">
          <button
            type="button"
            className="v2-stat-chip is-active"
            onClick={() => setResourceLogic((prev) => (prev === "AND" ? "OR" : "AND"))}
            title={tLocale(locale, "v2.ui.b44c30bc", "Toggle AND/OR resource intersection logic")}
          >
            <span>{resourceLogic === "AND" ? (tLocale(locale, "v2.ui.5cea1c65", "Match ALL (AND)")) : tLocale(locale, "v2.ui.0b36453e", "Match ANY (OR)")}</span>
          </button>

          {visibleChips.map((rKey) => {
            const active = resourceFilters.includes(rKey);
            const icon = resolveStateStatResourceIconUrl(rKey, buildingsByKey, manifest.id);
            const label = getResourceDisplayName(rKey, i18n, buildingsByKey);
            return (
              <button
                key={rKey}
                type="button"
                className={`v2-stat-chip ${active ? "is-active" : ""}`}
                aria-pressed={active}
                onClick={() => toggleResourceFilter(rKey)}
              >
                {icon ? <img src={icon} alt="" loading="lazy" /> : null}
                <span>{label}</span>
              </button>
            );
          })}

          {availableResourceKeys.length > 10 ? (
            <button
              type="button"
              className="v2-stat-chip"
              onClick={() => setResourceChipsExpanded((v) => !v)}
            >
              <span>
                {resourceChipsExpanded
                  ? tLocale(locale, "board.stateStatistics.collapseSelected", "Collapse")
                  : tLocale(locale, "v2.ui.67cf95f8", "+{v0} more", { v0: availableResourceKeys.length - 10, v1: availableResourceKeys.length })}
              </span>
            </button>
          ) : null}
        </div>
      </section>

      {loading && allLandRows.length === 0 ? (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.e416b2b5", "Loading state regions and resource statistics…")}
          </p>
        </div>
      ) : (
        <div className="v2-stat-workbench">
          {/* Left: Full Sortable Comparison Table */}
          <div className="v2-stat-table-card">
            <div className="v2-stat-table-toolbar">
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                <button
                  type="button"
                  className="v2-btn"
                  style={{ height: 30, fontSize: "var(--text-xs)" }}
                  onClick={toggleSelectAllFiltered}
                  disabled={filteredRows.length === 0}
                >
                  <LucideIcon name="check-square" size={14} />
                  <span>
                    {filteredRows.length > 0 && filteredRows.every((r) => selectedKeys.has(r.key))
                      ? tLocale(locale, "v2.ui.55a61664", "Unselect Filtered")
                      : tLocale(locale, "v2.ui.f606561b", "Select Filtered ({v0})", { v0: filteredRows.length })}
                  </span>
                </button>
                {selectedKeys.size > 0 ? (
                  <button
                    type="button"
                    className="v2-btn"
                    style={{ height: 30, fontSize: "var(--text-xs)" }}
                    onClick={() => {
                      setSelectedKeys(new Set());
                      setCountryPerspectiveTag("");
                    }}
                  >
                    <span>{tLocale(locale, "v2.ui.58649f02", "Clear Selection")}</span>
                  </button>
                ) : null}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {hasVanillaBaseline && showDelta ? (
                  <span className="v2-muted" style={{ fontSize: 12 }}>
                    {tLocale(locale, "v2.ui.22189db4", "Scroll table horizontally for all resources")}
                  </span>
                ) : null}
                <button
                  type="button"
                  className={`v2-btn ${colPickerOpen ? "is-primary" : ""}`}
                  style={{ height: 30, fontSize: "var(--text-xs)" }}
                  aria-expanded={colPickerOpen}
                  onClick={() => setColPickerOpen((v) => !v)}
                >
                  <LucideIcon name="sliders-horizontal" size={14} />
                  <span>
                    {tLocale(locale, "v2.ui.c0beb4f2", "Resource Columns ({v0})", { v0: effectiveVisibleResourceCols.length })}
                  </span>
                </button>
              </div>
            </div>

            {colPickerOpen ? (
              <div className="v2-stat-col-popover">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "v2.ui.4a5d00c2", "Choose which resource columns appear in the comparison table and Excel export:")}
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="v2-stat-chip"
                      onClick={() => setVisibleResourceCols([...availableResourceKeys])}
                    >
                      {tLocale(locale, "v2.ui.dcda6abd", "All")}
                    </button>
                    <button
                      type="button"
                      className="v2-stat-chip"
                      onClick={() => setVisibleResourceCols([...DEFAULT_VISIBLE_RESOURCES])}
                    >
                      {tLocale(locale, "v2.ui.c672ece0", "Default")}
                    </button>
                  </div>
                </div>
                <div className="v2-stat-filter-row">
                  {availableResourceKeys.map((rKey) => {
                    const active = effectiveVisibleResourceCols.includes(rKey);
                    const icon = resolveStateStatResourceIconUrl(rKey, buildingsByKey, manifest.id);
                    const label = getResourceDisplayName(rKey, i18n, buildingsByKey);
                    return (
                      <button
                        key={rKey}
                        type="button"
                        className={`v2-stat-chip ${active ? "is-active" : ""}`}
                        aria-pressed={active}
                        onClick={() => toggleVisibleResourceCol(rKey)}
                      >
                        {icon ? <img src={icon} alt="" loading="lazy" /> : null}
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="v2-stat-table-scroll">
              <table className="v2-stat-table">
                <thead>
                  <tr>
                    <th style={{ width: 34 }}>
                      <input
                        type="checkbox"
                        aria-label={tLocale(locale, "v2.ui.291ec6a8", "Select all filtered states")}
                        checked={
                          filteredRows.length > 0 &&
                          filteredRows.every((r) => selectedKeys.has(r.key))
                        }
                        onChange={toggleSelectAllFiltered}
                      />
                    </th>
                    <th aria-sort={getAriaSort("name")}>
                      <button
                        type="button"
                        className={`v2-stat-sort-btn ${sortBy === "name" ? "is-active" : ""}`}
                        onClick={() => toggleSort("name")}
                      >
                        <span>{tLocale(locale, "entity.stateRegion", "State Region")}</span>
                        {renderSortIcon("name")}
                      </button>
                    </th>
                    <th>{tLocale(locale, "v2.ui.d2b0c728", "Owners")}</th>
                    <th className="is-num" aria-sort={getAriaSort("population")}>
                      <button
                        type="button"
                        className={`v2-stat-sort-btn ${sortBy === "population" ? "is-active" : ""}`}
                        onClick={() => toggleSort("population")}
                      >
                        <span>{tLocale(locale, "v2.ui.0ad42a7e", "1836 Pop")}</span>
                        {renderSortIcon("population")}
                      </button>
                    </th>
                    <th className="is-num" aria-sort={getAriaSort("arableLand")}>
                      <button
                        type="button"
                        className={`v2-stat-sort-btn ${sortBy === "arableLand" ? "is-active" : ""}`}
                        onClick={() => toggleSort("arableLand")}
                      >
                        <span>{tLocale(locale, "v2.ui.7556be19", "Arable")}</span>
                        {renderSortIcon("arableLand")}
                      </button>
                    </th>
                    <th className="is-num" aria-sort={getAriaSort("totalResourceSlots")}>
                      <button
                        type="button"
                        className={`v2-stat-sort-btn ${sortBy === "totalResourceSlots" ? "is-active" : ""}`}
                        onClick={() => toggleSort("totalResourceSlots")}
                      >
                        <span>{tLocale(locale, "v2.ui.224a3c4d", "Total Res.")}</span>
                        {renderSortIcon("totalResourceSlots")}
                      </button>
                    </th>
                    {hasVanillaBaseline && showDelta ? (
                      <th className="is-num" aria-sort={getAriaSort("totalResourceDelta")}>
                        <button
                          type="button"
                          className={`v2-stat-sort-btn ${sortBy === "totalResourceDelta" ? "is-active" : ""}`}
                          onClick={() => toggleSort("totalResourceDelta")}
                        >
                          <span>{tLocale(locale, "v2.ui.35e43ca6", "Net Δ")}</span>
                          {renderSortIcon("totalResourceDelta")}
                        </button>
                      </th>
                    ) : null}
                    {effectiveVisibleResourceCols.map((rKey) => {
                      const sortId = `resource:${rKey}`;
                      const icon = resolveStateStatResourceIconUrl(rKey, buildingsByKey, manifest.id);
                      const label = getResourceDisplayName(rKey, i18n, buildingsByKey);
                      return (
                        <th key={rKey} className="is-num" aria-sort={getAriaSort(sortId)}>
                          <button
                            type="button"
                            className={`v2-stat-sort-btn ${sortBy === sortId ? "is-active" : ""}`}
                            onClick={() => toggleSort(sortId)}
                            title={label}
                          >
                            {icon ? <img src={icon} alt="" /> : null}
                            <span>{label}</span>
                            {renderSortIcon(sortId)}
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {displayedRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6 + (hasVanillaBaseline && showDelta ? 1 : 0) + effectiveVisibleResourceCols.length}
                        style={{ textAlign: "center", padding: "28px 16px" }}
                        className="v2-muted"
                      >
                        {tLocale(locale, "v2.ui.51f8c33d", "No matching state regions.")}
                      </td>
                    </tr>
                  ) : (
                    displayedRows.map((row) => {
                      const checked = selectedKeys.has(row.key);
                      const arableDelta = row.baselineDiff?.hasArableBaseline ? row.baselineDiff.arable.delta : 0;
                      const netDelta = row.baselineDiff?.totalResourceDelta ?? 0;
                      return (
                        <tr key={row.key} className={checked ? "is-selected" : ""}>
                          <td>
                            <input
                              type="checkbox"
                              checked={checked}
                              aria-label={`${tLocale(locale, "v2.ui.8da49c73", "Select")} ${row.name}`}
                              onChange={() => toggleSelectRow(row.key)}
                            />
                          </td>
                          <td>
                            <div className="v2-stat-state-cell">
                              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                <a
                                  className="v2-stat-state-link"
                                  href={buildHref(`/state-region/${encodeURIComponent(row.key)}`)}
                                  onClick={(e) => {
                                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                                    e.preventDefault();
                                    navigate(`/state-region/${encodeURIComponent(row.key)}`);
                                  }}
                                >
                                  {row.name}
                                </a>
                                {row.hasMapi ? (
                                  <span className="v2-tag is-accent" style={{ height: 20, padding: "0 5px", fontSize: 12 }}>
                                    MAPI
                                  </span>
                                ) : null}
                                {row.isSplit ? (
                                  <span className="v2-tag" style={{ height: 20, padding: "0 5px", fontSize: 12 }}>
                                    {tLocale(locale, "v2.ui.7d71fb5d", "Split")}
                                  </span>
                                ) : null}
                              </div>
                              <span className="v2-stat-state-sub">{row.strategicRegionName}</span>
                            </div>
                          </td>
                          <td>
                            <div className="v2-pill-flow">
                              {row.ownerTags.slice(0, 3).map((tag) => {
                                const cName = countryNameByTag.get(tag) || tag;
                                return (
                                  <EntityPill
                                    key={tag}
                                    colorGroup={1}
                                    tagPrefix={cName !== tag ? tag : undefined}
                                    label={cName}
                                    interactive={canCountry}
                                    href={canCountry ? buildHref(`/country/${encodeURIComponent(tag)}`) : undefined}
                                    onClick={
                                      canCountry
                                        ? () => navigate(`/country/${encodeURIComponent(tag)}`)
                                        : undefined
                                    }
                                  />
                                );
                              })}
                              {row.ownerTags.length > 3 ? (
                                <span className="v2-tag">+{row.ownerTags.length - 3}</span>
                              ) : null}
                            </div>
                          </td>
                          <td className="is-num">{formatNumber(row.population, locale, 0)}</td>
                          <td className="is-num">
                            {formatNumber(row.arableLand, locale, 0)}
                            {hasVanillaBaseline && showDelta && arableDelta !== 0 ? (
                              <span className={`v2-stat-delta ${arableDelta > 0 ? "is-pos" : "is-neg"}`}>
                                {formatSignedDelta(arableDelta, locale)}
                              </span>
                            ) : null}
                          </td>
                          <td className="is-num">{formatNumber(row.totalResourceSlots, locale, 0)}</td>
                          {hasVanillaBaseline && showDelta ? (
                            <td className="is-num">
                              {netDelta !== 0 ? (
                                <span className={`v2-stat-delta ${netDelta > 0 ? "is-pos" : "is-neg"}`} style={{ marginLeft: 0 }}>
                                  {formatSignedDelta(netDelta, locale)}
                                </span>
                              ) : (
                                <span className="v2-muted">—</span>
                              )}
                            </td>
                          ) : null}
                          {effectiveVisibleResourceCols.map((rKey) => {
                            const amount = row.resources[rKey]?.totalPotential ?? 0;
                            const delta = row.baselineDiff?.resourcesByKey[rKey]?.delta ?? 0;
                            return (
                              <td key={rKey} className="is-num">
                                {amount > 0 ? (
                                  formatNumber(amount, locale, 0)
                                ) : (
                                  <span className="v2-muted">—</span>
                                )}
                                {hasVanillaBaseline && showDelta && delta !== 0 ? (
                                  <span className={`v2-stat-delta ${delta > 0 ? "is-pos" : "is-neg"}`}>
                                    {formatSignedDelta(delta, locale)}
                                  </span>
                                ) : null}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="v2-stat-pager">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span>{tLocale(locale, "v2.ui.d5a991e1", "Rows per page:")}</span>
                <select
                  className="v2-stat-select"
                  style={{ height: 28, minWidth: 84, fontSize: "var(--text-xs)" }}
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                >
                  {PAGE_SIZE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt === 0 ? (tLocale(locale, "ui.all", "All")) : opt}
                    </option>
                  ))}
                </select>
              </div>
              {pageSize > 0 ? (
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    className="v2-btn"
                    style={{ height: 28, fontSize: "var(--text-xs)" }}
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    {tLocale(locale, "v2.ui.d7284e4f", "Prev")}
                  </button>
                  <span className="tnum">
                    {safePage} / {pageCount}
                  </span>
                  <button
                    type="button"
                    className="v2-btn"
                    style={{ height: 28, fontSize: "var(--text-xs)" }}
                    disabled={safePage >= pageCount}
                    onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                  >
                    {tLocale(locale, "news.next", "Next")}
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          {/* Right: Sticky Multi-State Aggregate & Breakdown Summary */}
          <aside className="v2-stat-summary-panel" aria-label={tLocale(locale, "v2.ui.442cfd0a", "Aggregate Summary")}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                <LucideIcon name="bar-chart-3" size={16} />
                <strong style={{ fontSize: "var(--text-base)" }}>
                  {selectedKeys.size > 0
                    ? tLocale(locale, "v2.ui.86afc49d", "Selected Summary ({v0})", { v0: summary.stateCount })
                    : tLocale(locale, "v2.ui.affd4ef6", "Filtered Summary ({v0})", { v0: summary.stateCount })}
                </strong>
              </div>
              <button
                type="button"
                className="v2-btn"
                style={{ height: 28, fontSize: "var(--text-xs)", padding: "0 8px" }}
                onClick={handleCopySummary}
                disabled={summary.stateCount === 0}
              >
                <LucideIcon name="copy" size={13} />
                <span>
                  {copyFeedback === "summary"
                    ? tLocale(locale, "ui.copied", "Copied")
                    : tLocale(locale, "v2.ui.9bd5d124", "Copy")}
                </span>
              </button>
            </div>

            {countryPerspectiveTag ? (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  padding: "8px 10px",
                  borderRadius: "var(--control-radius)",
                  border: "1px solid var(--vic-border-accent)",
                  background: "var(--vic-bg-pill)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <EntityPill
                    colorGroup={1}
                    tagPrefix={countryPerspectiveTag}
                    label={countryNameByTag.get(countryPerspectiveTag) || countryPerspectiveTag}
                    interactive={canCountry}
                    href={canCountry ? buildHref(`/country/${encodeURIComponent(countryPerspectiveTag)}`) : undefined}
                    onClick={
                      canCountry
                        ? () => navigate(`/country/${encodeURIComponent(countryPerspectiveTag)}`)
                        : undefined
                    }
                  />
                  <button
                    type="button"
                    className="v2-stat-chip"
                    onClick={() => setCountryPerspectiveTag("")}
                  >
                    {tLocale(locale, "v2.ui.2398a94f", "Exit Perspective")}
                  </button>
                </div>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "var(--text-xs)", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={includeSplitResources}
                    onChange={(e) => setIncludeSplitResources(e.target.checked)}
                  />
                  <span>
                    {t(
                      "board.stateStatistics.includeSplitResources",
                      "Include full resources of split states",
                    )}
                  </span>
                </label>
                {summary.splitResourceExcluded ? (
                  <p className="v2-muted" style={{ margin: 0, fontSize: 12 }}>
                    {t(
                      "board.stateStatistics.splitResourceNote",
                      "Split states count population only; resources and arable land cannot be split by country.",
                    )}
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Primary KPIs */}
            <div className="v2-stat-kpi-grid">
              <div className="v2-stat-kpi">
                <span className="v2-stat-kpi-label">
                  {t("board.stateStatistics.population", "1836 Population")}
                </span>
                <strong className="v2-stat-kpi-value">
                  {formatNumber(summary.population, locale, 0)}
                </strong>
                <span className="v2-stat-kpi-sub">
                  {summary.populationSharePct.toFixed(1)}%{" "}
                  {t("board.stateStatistics.ofGlobal", "of global")}
                </span>
              </div>
              <div className="v2-stat-kpi">
                <span className="v2-stat-kpi-label">
                  {t("board.stateStatistics.arableLand", "Arable Land")}
                </span>
                <strong className="v2-stat-kpi-value">
                  {formatNumber(summary.arableLand, locale, 0)}
                  {hasVanillaBaseline && showDelta && summary.hasArableBaseline && summary.arableDelta !== 0 ? (
                    <span className={`v2-stat-delta ${summary.arableDelta > 0 ? "is-pos" : "is-neg"}`}>
                      {formatSignedDelta(summary.arableDelta, locale)}
                    </span>
                  ) : null}
                </strong>
                <span className="v2-stat-kpi-sub">
                  {summary.arableSharePct.toFixed(1)}%{" "}
                  {t("board.stateStatistics.ofGlobal", "of global")}
                </span>
              </div>
            </div>

            {/* Grouped Resource Totals */}
            {summary.groupedResources.length > 0 ? (
              <div>
                {summary.groupedResources.map((grp) => (
                  <div key={grp.group} className="v2-stat-group-block">
                    <div className="v2-stat-group-title">
                      {getStateStatResourceGroupLabel(grp.group, locale)}
                    </div>
                    {grp.items.map((item) => {
                      const icon = resolveStateStatResourceIconUrl(item.key, buildingsByKey, manifest.id);
                      const label = getResourceDisplayName(item.key, i18n, buildingsByKey);
                      const expanded = expandedAggResources.has(item.key);
                      return (
                        <div key={item.key}>
                          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                            <button
                              type="button"
                              className="v2-stat-res-row"
                              style={{ flex: 1 }}
                              aria-expanded={expanded}
                              onClick={() => toggleAggResourceExpand(item.key)}
                            >
                              <span className="v2-stat-res-main">
                                {icon ? <img src={icon} alt="" loading="lazy" /> : null}
                                <span>{label}</span>
                              </span>
                              <span className="tnum" style={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                                {formatNumber(item.amount, locale, 0)}
                                {hasVanillaBaseline && showDelta && item.hasDelta && item.delta !== 0 ? (
                                  <span className={`v2-stat-delta ${item.delta > 0 ? "is-pos" : "is-neg"}`}>
                                    {formatSignedDelta(item.delta, locale)}
                                  </span>
                                ) : null}
                              </span>
                            </button>
                            <button
                              type="button"
                              className="v2-stat-chip"
                              style={{ height: 26, padding: "0 6px", flexShrink: 0 }}
                              title={tLocale(locale, "v2.ui.0b7d3bb9", "Shade map by {v0}", { v0: label })}
                              aria-label={tLocale(locale, "v2.ui.a87069b7", "Shade map by {v0}", { v0: label })}
                              onClick={() => {
                                const q: Record<string, string> = { layer: "resource", res: item.key };
                                if (selectedKeys.size > 0 && selectedKeys.size <= 120) {
                                  q.states = [...selectedKeys].join(",");
                                }
                                navigate("/region", { query: q });
                              }}
                            >
                              <LucideIcon name="map-pin" size={13} />
                            </button>
                          </div>
                          {expanded ? (
                            <div className="v2-stat-res-breakdown">
                              {item.discovered > 0 || item.undiscovered > 0 ? (
                                <div className="v2-muted tnum">
                                  {tLocale(locale, "v2.ui.03bb4240", "Discovered {v0} · Undiscovered {v1}", { v0: formatNumber(item.discovered, locale, 0), v1: formatNumber(item.undiscovered, locale, 0) })}
                                </div>
                              ) : null}
                              {item.byRegion.slice(0, 10).map((r) => {
                                const pct = item.amount > 0 ? (r.amount / item.amount) * 100 : 0;
                                return (
                                  <div key={r.key} className="v2-stat-mini-row">
                                    <a
                                      href={buildHref(`/state-region/${encodeURIComponent(r.key)}`)}
                                      onClick={(e) => {
                                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                                        e.preventDefault();
                                        navigate(`/state-region/${encodeURIComponent(r.key)}`);
                                      }}
                                    >
                                      {r.name}
                                    </a>
                                    <span className="tnum v2-muted">
                                      {formatNumber(r.amount, locale, 0)} ({pct.toFixed(1)}%)
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            ) : (
              <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                {tLocale(locale, "v2.ui.156293a2", "No resource slots in current selection.")}
              </p>
            )}

            {/* Split State Population Breakdown */}
            {summary.splitRegions.length > 0 ? (
              <details className="v2-stat-group-block">
                <summary style={{ cursor: "pointer", fontSize: "var(--text-xs)", fontWeight: 700, color: "var(--vic-num-accent)" }}>
                  {tLocale(locale, "v2.ui.2c3c0345", "Split States Population ({v0})", { v0: summary.splitRegions.length })}
                </summary>
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
                  {summary.splitRegions.slice(0, 15).map((sr) => (
                    <div key={sr.key} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      <strong style={{ fontSize: "var(--text-xs)" }}>{sr.name}</strong>
                      {sr.owners.map((o) => (
                        <div key={o.tag}>
                          <div className="v2-stat-mini-row" style={{ fontSize: 12 }}>
                            <span>{countryNameByTag.get(o.tag) || o.tag}</span>
                            <span className="tnum v2-muted">
                              {formatNumber(o.population, locale, 0)} ({o.sharePct.toFixed(1)}%)
                            </span>
                          </div>
                          <div className="v2-stat-split-bar">
                            <span style={{ width: `${Math.min(100, o.sharePct).toFixed(1)}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </details>
            ) : null}

            {/* Owner Population Breakdown */}
            {summary.ownerBreakdown.length > 1 ? (
              <details className="v2-stat-group-block">
                <summary style={{ cursor: "pointer", fontSize: "var(--text-xs)", fontWeight: 700, color: "var(--vic-num-accent)" }}>
                  {tLocale(locale, "v2.ui.64a5b5b9", "Starting Owners ({v0})", { v0: summary.ownerBreakdown.length })}
                </summary>
                <div style={{ display: "flex", flexDirection: "column", gap: 5, marginTop: 8, fontSize: "var(--text-xs)" }}>
                  {summary.ownerBreakdown.slice(0, 15).map((o) => (
                    <div key={o.tag} className="v2-stat-mini-row">
                      {canCountry ? (
                        <a
                          href={buildHref(`/country/${encodeURIComponent(o.tag)}`)}
                          onClick={(e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                            e.preventDefault();
                            navigate(`/country/${encodeURIComponent(o.tag)}`);
                          }}
                        >
                          {countryNameByTag.get(o.tag) || o.tag} ({o.tag})
                        </a>
                      ) : (
                        <span>{countryNameByTag.get(o.tag) || o.tag}</span>
                      )}
                      <span className="tnum v2-muted">
                        {formatNumber(o.population, locale, 0)} ({o.sharePct.toFixed(1)}%)
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            ) : null}
          </aside>
        </div>
      )}
    </section>
  );
}
