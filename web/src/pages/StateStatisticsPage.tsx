import { isChineseLocale } from "@/core/locales-config";
import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { EconomyImg } from "@/components/economy/EconomyImg";
import { SaveStateStatsPresetBar } from "@/components/save/SaveToolBars";
import { useApp } from "@/core/app-context";
import { copyTextToClipboard } from "@/core/clipboard";
import { buildingIconUrls } from "@/core/domain/economy-boards-engine";
import {
  buildStateStatisticsSummaryText,
  buildStateStatisticsXlsxSheets,
  decodeStateStatisticsQuery,
  encodeStateStatisticsQuery,
  summarizeStateRegions,
} from "@/core/domain/state-statistics-engine";
import { downloadMultiSheetXlsxWorkbook } from "@/core/export/xlsx-exporter";
import { entityText, formatNumber, localizedCompare, tLocale } from "@/core/i18n";
import { isSeaStrategicRegion } from "@/core/domain/region-resource-engine";
import { collectSeaStateKeys } from "@/core/map/map-layers";
import { matchesSearchWithPinyin, usePinyinReady } from "@/core/pinyin";
import { isRouteSupportedBySite, siteDisplayTitle } from "@/core/site-manifest";
import type { StateRegionRecord } from "@/core/types";
import "@/styles/industry-planner.css";

const PlannerMapPickerModal = lazy(() =>
  import("@/components/economy/PlannerMapPickerModal").then((m) => ({
    default: m.PlannerMapPickerModal,
  })),
);
const StateStatisticsTableView = lazy(() =>
  import("@/components/economy/StateStatisticsTableView").then((m) => ({
    default: m.StateStatisticsTableView,
  })),
);

export function StateStatisticsPage() {
  const { route, manifest, locale, dataset, i18n, ensureChunks, navigate, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const siteId = manifest.id;
  const hasVanillaBaseline = Boolean(manifest.data.hasVanillaBaseline);

  const [viewMode, setViewMode] = useState<"summary" | "table">(() =>
    route.query.get("view") === "table" ? "table" : "summary",
  );
  const [loading, setLoading] = useState(true);
  const [selectedStateKeys, setSelectedStateKeys] = useState<string[]>([]);
  const [selectedCountryTag, setSelectedCountryTag] = useState("");
  const [includeSplitResources, setIncludeSplitResources] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const [stateSearch, setStateSearch] = useState("");
  const [strategicFilter, setStrategicFilter] = useState("all");
  const [visibleStateLimit, setVisibleStateLimit] = useState(160);
  const [expandedResourceId, setExpandedResourceId] = useState<string | null>(null);
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [feedback, setFeedback] = useState<"idle" | "share" | "copy" | "xlsx">("idle");

  const pinyinReady = usePinyinReady();
  const lastConsumedRouteKeyRef = useRef("");
  const syncUrlTimerRef = useRef<number | null>(null);
  const summaryRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const siteName = siteDisplayTitle(manifest, locale);
    const title = tLocale(locale, "v2.ui.be124e15", "State Resource & Population Statistics");
    document.title = `${title} - ${siteName}`;
  }, [manifest, locale, isEn, i18n]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    ensureChunks(["region", "country", "building"]).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks]);

  const stateRegions = dataset?.stateRegions ?? [];
  const strategicRegions = dataset?.strategicRegions ?? [];
  const countries = dataset?.countries ?? [];
  const buildings = dataset?.buildings ?? [];

  const landStrategicRegions = useMemo(
    () =>
      strategicRegions
        .filter((sr) => Boolean(sr.key) && !isSeaStrategicRegion(sr))
        .sort((a, b) =>
          localizedCompare(entityText(i18n, a, "name", a.key), entityText(i18n, b, "name", b.key), locale),
        ),
    [strategicRegions, i18n, locale],
  );
  const seaStateKeys = useMemo(
    () => collectSeaStateKeys(stateRegions, strategicRegions),
    [stateRegions, strategicRegions],
  );
  const landStates = useMemo(
    () => stateRegions.filter((sr) => Boolean(sr.key) && !seaStateKeys.has(sr.key)),
    [stateRegions, seaStateKeys],
  );
  const landStateKeySet = useMemo(() => new Set(landStates.map((s) => s.key)), [landStates]);
  const stateByKey = useMemo(() => new Map(landStates.map((s) => [s.key, s])), [landStates]);
  const countryByTag = useMemo(() => new Map(countries.map((c) => [c.tag, c])), [countries]);
  const buildingByKey = useMemo(() => new Map(buildings.map((b) => [b.key, b])), [buildings]);

  // Hydrate from URL query once chunks are loaded
  const routeQueryStr = route.query.toString();
  useEffect(() => {
    if (loading || landStates.length === 0) return;
    const routeKey = `${manifest.id}:${dataset?.version || ""}:${routeQueryStr}`;
    if (lastConsumedRouteKeyRef.current === routeKey) return;
    lastConsumedRouteKeyRef.current = routeKey;

    const decoded = decodeStateStatisticsQuery(route.query, landStateKeySet);
    if (decoded) {
      if (decoded.selectedStateKeys.length > 0) {
        setSelectedStateKeys(decoded.selectedStateKeys);
      } else if (decoded.selectedCountryTag && countryByTag.has(decoded.selectedCountryTag)) {
        const c = countryByTag.get(decoded.selectedCountryTag)!;
        setSelectedStateKeys(
          (c.startingStates || []).filter((k) => landStateKeySet.has(k)),
        );
      }
      setSelectedCountryTag(
        decoded.selectedCountryTag && countryByTag.has(decoded.selectedCountryTag)
          ? decoded.selectedCountryTag
          : "",
      );
      setIncludeSplitResources(decoded.includeSplitResources);
    }
  }, [loading, landStates.length, manifest.id, dataset?.version, route.query, routeQueryStr, landStateKeySet, countryByTag]);

  // Sync URL query (debounced 120ms to avoid History API throttling during rapid clicks/box-select)
  useEffect(() => {
    if (viewMode !== "summary") return;
    if (loading || landStates.length === 0) return;
    if (syncUrlTimerRef.current) window.clearTimeout(syncUrlTimerRef.current);
    syncUrlTimerRef.current = window.setTimeout(() => {
      const params = encodeStateStatisticsQuery({
        selectedStateKeys,
        selectedCountryTag,
        includeSplitResources,
      });
      const nextUrl = buildHref("/region/statistics", { query: params });
      if (window.location.pathname + window.location.search !== nextUrl) {
        try {
          window.history.replaceState(null, "", nextUrl);
        } catch {
          // Ignore History API throttling in restricted environments
        }
      }
    }, 120);
    return () => {
      if (syncUrlTimerRef.current) window.clearTimeout(syncUrlTimerRef.current);
    };
  }, [viewMode, loading, landStates.length, selectedStateKeys, selectedCountryTag, includeSplitResources, buildHref]);

  const selectedStates = useMemo(
    () =>
      selectedStateKeys
        .map((k) => stateByKey.get(k))
        .filter((s): s is StateRegionRecord => Boolean(s)),
    [selectedStateKeys, stateByKey],
  );

  const globalSummary = useMemo(() => summarizeStateRegions(landStates), [landStates]);
  const summary = useMemo(
    () => summarizeStateRegions(selectedStates, selectedCountryTag, { includeSplitResources }),
    [selectedStates, selectedCountryTag, includeSplitResources],
  );

  const globalResByKey = useMemo(
    () => new Map(globalSummary.resources.map((r) => [`${r.kind}:${r.key}`, r.amount])),
    [globalSummary.resources],
  );

  const countryCandidates = useMemo(() => {
    const q = countrySearch.trim();
    if (!q) return [];
    return countries
      .filter((c) => {
        if (!c.tag || !(c.startingStates?.length || 0)) return false;
        return matchesSearchWithPinyin(q, entityText(i18n, c, "name", c.tag), c.tag);
      })
      .slice(0, 8);
  }, [countrySearch, countries, i18n, pinyinReady]);

  const filteredLandStates = useMemo(() => {
    const q = stateSearch.trim();
    return landStates
      .filter((sr) => {
        if (strategicFilter !== "all") {
          const inSr = (sr.strategic_regions || []).some((ref) => ref?.key === strategicFilter);
          if (!inSr) return false;
        }
        if (!q) return true;
        return matchesSearchWithPinyin(q, entityText(i18n, sr, "name", sr.key), sr.key);
      })
      .sort((a, b) =>
        localizedCompare(
          entityText(i18n, a, "name", a.key),
          entityText(i18n, b, "name", b.key),
          locale,
        ),
      );
  }, [landStates, strategicFilter, stateSearch, i18n, locale, pinyinReady]);

  const selectedSet = useMemo(() => new Set(selectedStateKeys), [selectedStateKeys]);
  const selectedCountry = selectedCountryTag ? countryByTag.get(selectedCountryTag) || null : null;

  const toggleState = useCallback((stateKey: string) => {
    setSelectedStateKeys((prev) =>
      prev.includes(stateKey) ? prev.filter((k) => k !== stateKey) : [...prev, stateKey],
    );
  }, []);

  const handleInitFromCountry = useCallback(
    (tag: string) => {
      const c = countryByTag.get(tag);
      if (!c) return;
      const owned = (c.startingStates || []).filter((k) => landStateKeySet.has(k));
      setSelectedStateKeys(owned);
      setSelectedCountryTag(tag);
      setCountrySearch("");
    },
    [countryByTag, landStateKeySet],
  );

  const handleSendToPlanner = useCallback(() => {
    if (selectedStateKeys.length === 0) return;
    const params = new URLSearchParams();
    params.set("st", selectedStateKeys.join(","));
    navigate("/building/planner", { query: params });
  }, [selectedStateKeys, navigate]);

  const handleExportXlsx = useCallback(() => {
    const sheets = buildStateStatisticsXlsxSheets({
      summary,
      globalSummary,
      i18n,
      locale,
      buildingByKey,
      stateByKey,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadMultiSheetXlsxWorkbook(sheets, `vic3-state-statistics-${stamp}.xlsx`);
    setFeedback("xlsx");
    window.setTimeout(() => setFeedback("idle"), 1800);
  }, [summary, globalSummary, i18n, locale, buildingByKey, stateByKey]);

  const handleCopySummary = useCallback(async () => {
    const text = buildStateStatisticsSummaryText({
      summary,
      globalSummary,
      i18n,
      locale,
      buildingByKey,
    });
    const ok = await copyTextToClipboard(text);
    if (!ok) return;
    setFeedback("copy");
    window.setTimeout(() => setFeedback("idle"), 1800);
  }, [summary, globalSummary, i18n, locale, buildingByKey]);

  const handleShareLink = useCallback(async () => {
    const params = encodeStateStatisticsQuery({
      selectedStateKeys,
      selectedCountryTag,
      includeSplitResources,
    });
    const full = new URL(buildHref("/region/statistics", { query: params }), window.location.origin).href;
    const ok = await copyTextToClipboard(full);
    if (!ok) return;
    setFeedback("share");
    window.setTimeout(() => setFeedback("idle"), 1800);
  }, [selectedStateKeys, selectedCountryTag, includeSplitResources, buildHref]);

  const handleSwitchViewMode = useCallback(
    (next: "summary" | "table") => {
      setViewMode(next);
      const params = new URLSearchParams(window.location.search);
      if (next === "table") params.set("view", "table");
      else params.delete("view");
      const nextUrl = buildHref("/region/statistics", { query: params });
      try {
        window.history.replaceState(null, "", nextUrl);
      } catch {}
    },
    [buildHref],
  );

  if (viewMode === "table") {
    return (
      <Suspense
        fallback={
          <div className="v2-card">
            <p className="v2-muted" style={{ margin: 0 }}>
              {tLocale(locale, "v2.ui.afd01bbc", "Loading All-States Comparison Table…")}
            </p>
          </div>
        }
      >
        <StateStatisticsTableView onSwitchToSummary={() => handleSwitchViewMode("summary")} />
      </Suspense>
    );
  }

  if (loading) {
    return (
      <div className="v2-card">
        <p className="v2-muted" style={{ margin: 0 }}>
          {tLocale(locale, "v2.ui.699698c2", "Loading State Statistics datasets…")}
        </p>
      </div>
    );
  }

  const popPct =
    globalSummary.population > 0 ? (summary.population / globalSummary.population) * 100 : 0;
  const arablePct =
    globalSummary.arableLand > 0 ? (summary.arableLand / globalSummary.arableLand) * 100 : 0;
  const resPct =
    globalSummary.totalResourceSlots > 0
      ? (summary.totalResourceSlots / globalSummary.totalResourceSlots) * 100
      : 0;

  return (
    <div className="v2-planner-workbench">
      {/* Header */}
      <header className="v2-planner-header">
        <div className="v2-planner-header-top">
          <div>
            <div className="v2-planner-title-row">
              <h1>{tLocale(locale, "v2.ui.be124e15", "State Resource & Population Statistics")}</h1>
              <span className="v2-tag is-accent tnum">
                {tLocale(locale, "v2.ui.32bceee5", "{v0} states", { v0: summary.stateCount })}
              </span>
              <div className="v2-tabs" role="tablist" aria-label={tLocale(locale, "v2.ui.b37278fa", "Statistics view mode")}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={true}
                  className="v2-tab-btn is-active"
                >
                  {tLocale(locale, "v2.ui.4626c2f9", "Summary & Planner")}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={false}
                  className="v2-tab-btn"
                  onClick={() => handleSwitchViewMode("table")}
                >
                  {hasVanillaBaseline
                    ? tLocale(locale, "v2.ui.9df7592c", "All-States & Delta")
                    : tLocale(locale, "v2.ui.91d313e1", "All-States Table")}
                </button>
              </div>
            </div>
            <p className="v2-planner-subtitle">
              {tLocale(locale, "v2.ui.471c02ff", "Aggregate starting population, arable land, capped & discoverable resources with global share, and send states straight to Industry Planner.")}
            </p>
          </div>

          <div className="v2-planner-header-actions">
            <button
              type="button"
              className="v2-btn v2-planner-jump-btn"
              onClick={() => summaryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
            >
              <LucideIcon name="arrow-down-right" size={15} />
              <span>{tLocale(locale, "v2.ui.de0be245", "Summary")}</span>
            </button>
            {isRouteSupportedBySite(manifest, "/building/planner") ? (
              <button
                type="button"
                className="v2-btn is-primary"
                disabled={selectedStateKeys.length === 0}
                onClick={handleSendToPlanner}
              >
                <LucideIcon name="factory" size={15} />
                <span>{tLocale(locale, "v2.ui.0d4d5d99", "Send to Industry Planner")}</span>
              </button>
            ) : null}
            <button
              type="button"
              className="v2-btn"
              disabled={selectedStateKeys.length === 0}
              onClick={handleExportXlsx}
            >
              <LucideIcon name="download" size={15} />
              <span>{feedback === "xlsx" ? (tLocale(locale, "v2.ui.769455dd", "Exported")) : tLocale(locale, "v2.ui.7f3f1045", "Export Excel")}</span>
            </button>
            <button
              type="button"
              className="v2-btn"
              disabled={selectedStateKeys.length === 0}
              onClick={handleCopySummary}
            >
              <LucideIcon name="file-text" size={15} />
              <span>{feedback === "copy" ? (tLocale(locale, "ui.copied", "Copied")) : tLocale(locale, "board.economy.planner.copySummaryBtn", "Copy Summary")}</span>
            </button>
            <button type="button" className="v2-btn" onClick={handleShareLink}>
              <LucideIcon name="share-2" size={15} />
              <span>{feedback === "share" ? t("v2.copied") : t("v2.copyShareLink")}</span>
            </button>
          </div>
        </div>
      </header>

      <SaveStateStatsPresetBar
        countryByTag={countryByTag}
        landStateKeySet={landStateKeySet}
        currentCountryTag={selectedCountryTag}
        currentStateKeys={selectedStateKeys}
        onApplyStateStats={({ countryTag, stateKeys }) => {
          setSelectedCountryTag(countryTag);
          setSelectedStateKeys(stateKeys);
        }}
      />

      {/* Top KPI Cards */}
      <div className="v2-planner-kpi-grid is-four-col">
        <article className="v2-planner-kpi-card is-primary">
          <span className="v2-planner-kpi-label">{tLocale(locale, "v2.ui.d1058c51", "Selected States")}</span>
          <strong className="v2-planner-kpi-value">{formatNumber(summary.stateCount, locale, 0)}</strong>
          <span className="v2-planner-kpi-sub">
            {tLocale(locale, "v2.ui.c5139d84", "of {v0} land states", { v0: globalSummary.stateCount })}
          </span>
        </article>

        <article className="v2-planner-kpi-card">
          <span className="v2-planner-kpi-label">{tLocale(locale, "v2.ui.e5b0a466", "Starting Population")}</span>
          <strong className="v2-planner-kpi-value">{formatNumber(summary.population, locale, 0)}</strong>
          <span className="v2-planner-kpi-sub">
            {tLocale(locale, "v2.ui.7ed24520", "Global share {v0}%", { v0: popPct.toFixed(1) })}
          </span>
        </article>

        <article className="v2-planner-kpi-card">
          <span className="v2-planner-kpi-label">{tLocale(locale, "v2.ui.af03b606", "Arable Land")}</span>
          <strong className="v2-planner-kpi-value">{formatNumber(summary.arableLand, locale, 0)}</strong>
          <span className="v2-planner-kpi-sub">
            {tLocale(locale, "v2.ui.7ed24520", "Global share {v0}%", { v0: arablePct.toFixed(1) })}
          </span>
        </article>

        <article className="v2-planner-kpi-card">
          <span className="v2-planner-kpi-label">{tLocale(locale, "v2.ui.d28ff9f5", "Total Resource Slots")}</span>
          <strong className="v2-planner-kpi-value">{formatNumber(summary.totalResourceSlots, locale, 0)}</strong>
          <span className="v2-planner-kpi-sub">
            {tLocale(locale, "v2.ui.7ed24520", "Global share {v0}%", { v0: resPct.toFixed(1) })}
          </span>
        </article>
      </div>

      {/* Main Two-Column Workbench */}
      <div className="v2-planner-columns">
        {/* LEFT: Country Batch Init, Map Picker & State Selector */}
        <div className="v2-planner-left-col">
          <section className="v2-planner-panel">
            <div className="v2-planner-panel-head">
              <h2>{tLocale(locale, "v2.ui.0d04c86e", "Quick Load by Country or Map")}</h2>
              <div className="v2-planner-pill-row">
                {manifest.modules.showMap ? (
                  <button
                    type="button"
                    className="v2-planner-pill-btn is-active"
                    onClick={() => setMapPickerOpen(true)}
                  >
                    <LucideIcon name="map" size={13} />
                    <span>{tLocale(locale, "v2.ui.bb5dcf10", "Pick on Map")}</span>
                  </button>
                ) : null}
                {selectedStateKeys.length > 0 ? (
                  <button
                    type="button"
                    className="v2-planner-pill-btn"
                    onClick={() => {
                      setSelectedStateKeys([]);
                      setSelectedCountryTag("");
                    }}
                  >
                    {tLocale(locale, "v2.ui.ce80343a", "Clear All")}
                  </button>
                ) : null}
              </div>
            </div>

            {selectedCountry ? (
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                <EntityPill
                  label={entityText(i18n, selectedCountry, "name", selectedCountry.tag)}
                  tagPrefix={selectedCountry.tag}
                  colorGroup={1}
                  href={buildHref(`/country/${encodeURIComponent(selectedCountry.tag)}`)}
                  onClick={() => navigate(`/country/${encodeURIComponent(selectedCountry.tag)}`)}
                />
                <button
                  type="button"
                  className="v2-planner-pill-btn"
                  onClick={() => setSelectedCountryTag("")}
                >
                  {tLocale(locale, "v2.ui.191827f6", "Clear Country Attribution")}
                </button>
                {summary.splitStateCount > 0 ? (
                  <label className="v2-planner-check-inline">
                    <input
                      type="checkbox"
                      checked={includeSplitResources}
                      onChange={(e) => setIncludeSplitResources(e.target.checked)}
                    />
                    <span>
                      {tLocale(locale, "v2.ui.3e04edb7", "Include split-state resources ({v0} split states)", { v0: summary.splitStateCount })}
                    </span>
                  </label>
                ) : null}
              </div>
            ) : (
              <>
                <input
                  type="search"
                  className="v2-input"
                  value={countrySearch}
                  placeholder={tLocale(locale, "v2.ui.2617a3bd", "Load starting states by country or TAG (PRU, CHI, GBR)…")}
                  onChange={(e) => setCountrySearch(e.target.value)}
                />
                {countryCandidates.length > 0 ? (
                  <div className="v2-planner-cand-list">
                    {countryCandidates.map((c) => (
                      <button
                        key={c.tag}
                        type="button"
                        className="v2-planner-cand-btn"
                        onClick={() => handleInitFromCountry(c.tag)}
                      >
                        <span className="v2-tag">{c.tag}</span>
                        <span>{entityText(i18n, c, "name", c.tag)}</span>
                        <small className="tnum">({c.startingStates?.length || 0})</small>
                      </button>
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </section>

          <section className="v2-planner-panel">
            <div className="v2-planner-panel-head">
              <h2>
                {tLocale(locale, "v2.ui.3dbed7fb", "State Region Picker")}{" "}
                <span className="v2-tag tnum">{filteredLandStates.length}</span>
              </h2>
              <div className="v2-planner-pill-row">
                <select
                  className="v2-planner-select"
                  style={{ height: 30, fontSize: "var(--text-xs)" }}
                  value={strategicFilter}
                  onChange={(e) => setStrategicFilter(e.target.value)}
                >
                  <option value="all">{tLocale(locale, "v2.ui.8fb6c900", "All Strategic Regions")}</option>
                  {landStrategicRegions.map((sr) => (
                    <option key={sr.key} value={sr.key}>
                      {entityText(i18n, sr, "name", sr.key)}
                    </option>
                  ))}
                </select>
                {strategicFilter !== "all" ? (
                  <>
                    <button
                      type="button"
                      className="v2-planner-pill-btn"
                      onClick={() => {
                        const batch = filteredLandStates.map((s) => s.key);
                        setSelectedStateKeys((prev) => [...new Set([...prev, ...batch])]);
                      }}
                    >
                      {tLocale(locale, "v2.ui.661e7c38", "+ Select All ({v0})", { v0: filteredLandStates.length })}
                    </button>
                    {filteredLandStates.some((s) => selectedSet.has(s.key)) ? (
                      <button
                        type="button"
                        className="v2-planner-pill-btn"
                        onClick={() => {
                          const removeSet = new Set(filteredLandStates.map((s) => s.key));
                          setSelectedStateKeys((prev) => prev.filter((k) => !removeSet.has(k)));
                        }}
                      >
                        {tLocale(locale, "v2.ui.acc66f50", "− Remove Region")}
                      </button>
                    ) : null}
                  </>
                ) : null}
              </div>
            </div>

            <input
              type="search"
              className="v2-input"
              value={stateSearch}
              placeholder={tLocale(locale, "v2.ui.6af25c09", "Filter states by name or key…")}
              onChange={(e) => setStateSearch(e.target.value)}
            />

            <div
              className="v2-planner-catalog-grid is-grid"
              style={{ maxHeight: 420 }}
            >
              {filteredLandStates.slice(0, visibleStateLimit).map((sr) => {
                const active = selectedSet.has(sr.key);
                const name = entityText(i18n, sr, "name", sr.key);
                return (
                  <button
                    key={sr.key}
                    type="button"
                    className={`v2-planner-building-chip ${active ? "is-active" : ""}`}
                    aria-pressed={active}
                    title={name}
                    onClick={() => toggleState(sr.key)}
                  >
                    <span>{name}</span>
                  </button>
                );
              })}
            </div>
            {filteredLandStates.length > visibleStateLimit ? (
              <div className="v2-stats-truncation-bar">
                <span className="v2-muted tnum">
                  {tLocale(locale, "v2.ui.aa1a35ea", "Showing {v0} of {v1} states — search, filter by region, or expand", { v0: visibleStateLimit, v1: filteredLandStates.length })}
                </span>
                <div className="v2-planner-pill-row">
                  <button
                    type="button"
                    className="v2-planner-pill-btn"
                    onClick={() => setVisibleStateLimit((n) => n + 200)}
                  >
                    {tLocale(locale, "v2.ui.8bdd0114", "Show +200")}
                  </button>
                  <button
                    type="button"
                    className="v2-planner-pill-btn"
                    onClick={() => setVisibleStateLimit(filteredLandStates.length)}
                  >
                    {tLocale(locale, "v2.ui.cb907ab7", "Show All ({v0})", { v0: filteredLandStates.length })}
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        </div>

        {/* RIGHT STICKY: Aggregated Resource Table & Arable Breakdown */}
        <div className="v2-planner-right-col" ref={summaryRef}>
          <section className="v2-planner-panel">
            <div className="v2-planner-panel-head">
              <h2>{tLocale(locale, "v2.ui.06379733", "Aggregated Resources")}</h2>
              <span className="v2-tag tnum">{summary.resources.length}</span>
            </div>

            {summary.resources.length === 0 ? (
              <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                {tLocale(locale, "v2.ui.c60725ea", "Select states on the left or via the interactive map to compute totals.")}
              </p>
            ) : (
              <div className="v2-planner-table-wrap" style={{ maxHeight: 420 }}>
                <table className="v2-planner-table">
                  <thead>
                    <tr>
                      <th>{tLocale(locale, "v2.ui.30ada672", "Resource")}</th>
                      <th>{tLocale(locale, "v2.ui.49e796c3", "Total")}</th>
                      <th>{tLocale(locale, "v2.ui.a93fd95c", "Global %")}</th>
                      <th>{tLocale(locale, "v2.ui.8aa84a4f", "States")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.resources.map((r) => {
                      const rowId = `${r.kind}:${r.key}`;
                      const isExpanded = expandedResourceId === rowId;
                      const b = buildingByKey.get(r.key);
                      const globalAmt = globalResByKey.get(rowId) || 0;
                      const share = globalAmt > 0 ? (r.amount / globalAmt) * 100 : 0;
                      const bRoute = `/building/${encodeURIComponent(r.key)}`;
                      const sortedRegions = isExpanded
                        ? [...r.byRegion].sort((a, bItem) => bItem.amount - a.amount)
                        : [];
                      return (
                        <Fragment key={rowId}>
                          <tr
                            className={`v2-stats-res-row ${isExpanded ? "is-expanded" : ""}`}
                            onClick={() => setExpandedResourceId((prev) => (prev === rowId ? null : rowId))}
                          >
                            <td>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                <a
                                  className="v2-planner-good-link"
                                  href={buildHref(bRoute)}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                                    e.preventDefault();
                                    navigate(bRoute);
                                  }}
                                >
                                  {b ? <EconomyImg icon={buildingIconUrls(b, siteId)} /> : null}
                                  <span>{entityText(i18n, b || { key: r.key }, "name", r.key)}</span>
                                </a>
                                {r.kind === "discoverable" ? (
                                  <span className="v2-tag">
                                    {tLocale(locale, "v2.ui.df88ca49", "Discoverable")}
                                  </span>
                                ) : null}
                              </span>
                            </td>
                            <td>
                              <span>{formatNumber(r.amount, locale, 0)}</span>
                              {r.kind === "discoverable" ? (
                                <small className="v2-muted tnum" style={{ display: "block", fontSize: 12 }}>
                                  {tLocale(locale, "v2.ui.ab97cc73", "{v0} + {v1} undisc.", { v0: formatNumber(r.discoveredAmount, locale, 0), v1: formatNumber(r.undiscoveredAmount, locale, 0) })}
                                </small>
                              ) : null}
                            </td>
                            <td>{share.toFixed(1)}%</td>
                            <td>
                              <button
                                type="button"
                                className="v2-stats-drill-btn tnum"
                                aria-expanded={isExpanded}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setExpandedResourceId((prev) => (prev === rowId ? null : rowId));
                                }}
                              >
                                {r.regionCount} {isExpanded ? "▲" : "▼"}
                              </button>
                            </td>
                          </tr>
                          {isExpanded && sortedRegions.length > 0 ? (
                            <tr className="v2-stats-drill-row">
                              <td colSpan={4}>
                                <div className="v2-stats-drill-list">
                                  {sortedRegions.map((item) => {
                                    const sr = stateByKey.get(item.key);
                                    const sRoute = `/state-region/${encodeURIComponent(item.key)}`;
                                    return (
                                      <a
                                        key={item.key}
                                        className="v2-stats-drill-chip"
                                        href={buildHref(sRoute)}
                                        onClick={(e) => {
                                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                                          e.preventDefault();
                                          navigate(sRoute);
                                        }}
                                      >
                                        <span>{entityText(i18n, sr || { key: item.key }, "name", item.key)}</span>
                                        <strong className="tnum">
                                          {formatNumber(item.amount, locale, 0)}
                                          {r.kind === "discoverable" && item.undiscovered
                                            ? ` (${item.discovered || 0}+${item.undiscovered})`
                                            : ""}
                                        </strong>
                                      </a>
                                    );
                                  })}
                                </div>
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {summary.arableResources.length > 0 ? (
            <section className="v2-planner-panel">
              <div className="v2-planner-panel-head">
                <h3>{tLocale(locale, "v2.ui.306adca9", "Arable Agriculture Coverage")}</h3>
                <span className="v2-tag tnum">{summary.arableResources.length}</span>
              </div>
              <div className="v2-planner-pill-row">
                {summary.arableResources.map((ar) => {
                  const b = buildingByKey.get(ar.key);
                  return (
                    <span key={ar.key} className="v2-planner-metric-chip">
                      {entityText(i18n, b || { key: ar.key }, "name", ar.key)}{" "}
                      {formatNumber(ar.arableLand, locale, 0)}
                    </span>
                  );
                })}
              </div>
            </section>
          ) : null}

          {summary.regionRows.length > 0 ? (
            <section className="v2-planner-panel">
              <div className="v2-planner-panel-head">
                <h3>{tLocale(locale, "v2.ui.6f721e94", "Selected States Breakdown")}</h3>
                <span className="v2-tag tnum">{summary.regionRows.length}</span>
              </div>
              <div className="v2-planner-table-wrap" style={{ maxHeight: 280 }}>
                <table className="v2-planner-table">
                  <thead>
                    <tr>
                      <th>{tLocale(locale, "entity.stateRegion", "State Region")}</th>
                      <th>{tLocale(locale, "v2.ui.0cf8703b", "Population")}</th>
                      <th>{tLocale(locale, "v2.ui.41897e14", "Arable")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.regionRows.map((row) => {
                      const sr = stateByKey.get(row.key);
                      const sRoute = `/state-region/${encodeURIComponent(row.key)}`;
                      return (
                        <tr key={row.key}>
                          <td>
                            <a
                              className="v2-planner-good-link"
                              href={buildHref(sRoute)}
                              onClick={(e) => {
                                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                                e.preventDefault();
                                navigate(sRoute);
                              }}
                            >
                              <span>{entityText(i18n, sr || { key: row.key }, "name", row.key)}</span>
                            </a>
                            {row.isSplit ? (
                              <span className="v2-tag" style={{ marginLeft: 5 }}>
                                {tLocale(locale, "v2.ui.04ce64cb", "Split State")}
                              </span>
                            ) : null}
                          </td>
                          <td>{formatNumber(row.population, locale, 0)}</td>
                          <td>{formatNumber(row.arableLand, locale, 0)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </div>
      </div>

      {mapPickerOpen ? (
        <Suspense fallback={null}>
          <PlannerMapPickerModal
            open={mapPickerOpen}
            selectedStateKeys={selectedStateKeys}
            onChangeSelectedStateKeys={setSelectedStateKeys}
            onClose={() => setMapPickerOpen(false)}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
