import { isChineseLocale } from "@/core/locales-config";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { InteractiveMapCanvas } from "@/components/InteractiveMapCanvas";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard } from "@/components/PdxScriptCard";
import { useApp } from "@/core/app-context";
import { loadMapData, loadVectorMapTopology } from "@/core/data-loader";
import {
  formatIgTraitModifierValue,
  getCountryDisplayName,
  interestGroupTraitIconUrl,
  sortIgTraitKeysByApproval,
  type CountryEngineContext,
} from "@/core/domain/country-engine";
import { getModifierEffectTone } from "@/core/domain/state-trait-engine";
import {
  getCultureReligionKey,
  getReligionColorHex,
  getReligionDevoutFlavorDisplayName,
  getReligionDisplayName,
  getReligionHeritageName,
  getReligionIconUrl,
  getReligionParentGroupName,
  groupReligionsByHierarchy,
  resolveReligionFlavorScriptTrace,
  sortReligionDevoutFlavors,
} from "@/core/domain/culture-engine";
import { entityIconUrl, entityText, formatNumber, tLocale } from "@/core/i18n";
import type { MapLayerMode } from "@/core/map/map-layers";
import { isRouteSupportedBySite, siteDisplayTitle } from "@/core/site-manifest";
import { trackMapLayer } from "@/core/telemetry";
import type {
  BuildingRecord,
  CountryRecord,
  CultureRecord,
  GeographicRegionRecord,
  GoodRecord,
  InterestGroupRecord,
  InterestGroupTraitRecord,
  LawRecord,
  MapDataPayload,
  ReligionRecord,
  StateRegionRecord,
  StrategicRegionRecord,
  VectorMapTopology,
} from "@/core/types";
import "@/styles/region-map.css";
import "@/styles/country.css";
import "@/styles/culture-religion.css";

const RELIGION_MAP_LAYERS: MapLayerMode[] = ["religion"];
const DETAIL_COLLAPSE_LIMIT = 24;
const FLAVOR_COUNTRIES_PREVIEW = 10;

function parseReligionRoute(routePath: string): { religionKey: string } {
  const parts = routePath
    .replace(/^\/+|\/+$/g, "")
    .split("/")
    .map((p) => decodeURIComponent(p));
  if (parts[0] !== "religion" || !parts[1]) {
    return { religionKey: "" };
  }
  return { religionKey: parts[1] };
}

export function ReligionBoardPage() {
  const {
    route,
    manifest,
    locale,
    version,
    dataset,
    i18n,
    navigate,
    ensureChunks,
    buildHref,
    t,
  } = useApp();

  const isEn = !isChineseLocale(locale);
  const parsed = useMemo(() => parseReligionRoute(route.routePath), [route.routePath]);
  const isDetailPage = Boolean(parsed.religionKey);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [boardViewMode, setBoardViewMode] = useState<"hierarchy" | "population">("hierarchy");
  const [showGlobalMap, setShowGlobalMap] = useState(true);
  const [showDetailMap, setShowDetailMap] = useState(true);
  const [boardHighlightRelKey, setBoardHighlightRelKey] = useState("");
  const mapLocaleRef = useRef(locale);
  mapLocaleRef.current = locale;
  const prevReligionMapSiteRef = useRef(manifest.id);
  const prevReligionMapStateRef = useRef<string | null>(null);

  useEffect(() => {
    if (isDetailPage) return;
    const sig = `${showGlobalMap ? "1" : "0"}|${boardHighlightRelKey}`;
    if (prevReligionMapSiteRef.current !== manifest.id) {
      prevReligionMapSiteRef.current = manifest.id;
      prevReligionMapStateRef.current = sig;
      return;
    }
    if (prevReligionMapStateRef.current === null) {
      prevReligionMapStateRef.current = sig;
      return;
    }
    if (prevReligionMapStateRef.current === sig) return;
    if (!showGlobalMap) {
      prevReligionMapStateRef.current = sig;
      return;
    }
    const activeSiteId = manifest.id;
    const timer = window.setTimeout(() => {
      prevReligionMapStateRef.current = sig;
      trackMapLayer({
        siteId: activeSiteId,
        locale: mapLocaleRef.current,
        mode: "religion",
        key: boardHighlightRelKey || undefined,
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [isDetailPage, showGlobalMap, boardHighlightRelKey, manifest.id]);
  const hoverEnterTimerRef = useRef<number | null>(null);
  const hoverLeaveTimerRef = useRef<number | null>(null);

  const clearHoverTimers = useCallback(() => {
    if (hoverEnterTimerRef.current !== null) {
      window.clearTimeout(hoverEnterTimerRef.current);
      hoverEnterTimerRef.current = null;
    }
    if (hoverLeaveTimerRef.current !== null) {
      window.clearTimeout(hoverLeaveTimerRef.current);
      hoverLeaveTimerRef.current = null;
    }
  }, []);

  const handleCardHoverEnter = useCallback(
    (relKey: string) => {
      if (hoverLeaveTimerRef.current !== null) {
        window.clearTimeout(hoverLeaveTimerRef.current);
        hoverLeaveTimerRef.current = null;
      }
      if (hoverEnterTimerRef.current !== null) {
        window.clearTimeout(hoverEnterTimerRef.current);
      }
      hoverEnterTimerRef.current = window.setTimeout(() => {
        hoverEnterTimerRef.current = null;
        setBoardHighlightRelKey(relKey);
      }, 120);
    },
    [],
  );

  const handleCardHoverLeave = useCallback(() => {
    if (hoverEnterTimerRef.current !== null) {
      window.clearTimeout(hoverEnterTimerRef.current);
      hoverEnterTimerRef.current = null;
    }
    if (hoverLeaveTimerRef.current !== null) {
      window.clearTimeout(hoverLeaveTimerRef.current);
    }
    hoverLeaveTimerRef.current = window.setTimeout(() => {
      hoverLeaveTimerRef.current = null;
      setBoardHighlightRelKey("");
    }, 160);
  }, []);

  useEffect(() => clearHoverTimers, [clearHoverTimers]);
  const [expandCultures, setExpandCultures] = useState(false);
  const [expandCountries, setExpandCountries] = useState(false);
  const [expandedFlavorCountries, setExpandedFlavorCountries] = useState<Set<string>>(() => new Set());

  const [mapData, setMapData] = useState<MapDataPayload | null>(null);
  const [vectorTopology, setVectorTopology] = useState<VectorMapTopology | null>(null);
  const [mapLoading, setMapLoading] = useState(false);

  useEffect(() => {
    setExpandCultures(false);
    setExpandCountries(false);
    setExpandedFlavorCountries(new Set());
  }, [parsed.religionKey]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    ensureChunks(["religion", "country", "goods", "ideology", "culture", "region", "law"]).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks, route.siteId, version, locale]);

  // Load pure-vector map data for 1836 State Religion distribution
  useEffect(() => {
    if (!manifest.modules.showMap) return;
    if (!isDetailPage && !showGlobalMap) return;
    if (isDetailPage && !showDetailMap) return;
    let cancelled = false;
    setMapLoading(true);
    Promise.all([
      loadMapData(route.siteId, version),
      loadVectorMapTopology(route.siteId, version),
    ])
      .then(([payload, topo]) => {
        if (cancelled) return;
        setMapData(payload);
        setVectorTopology(topo);
      })
      .finally(() => {
        if (!cancelled) setMapLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [manifest.modules.showMap, isDetailPage, showGlobalMap, showDetailMap, route.siteId, version]);

  const religions = dataset?.religions || [];
  const countries = dataset?.countries || [];
  const cultures = dataset?.cultures || [];
  const goods = dataset?.goods || [];
  const stateRegions = dataset?.stateRegions || [];
  const strategicRegions = dataset?.strategicRegions || [];
  const geographicRegions = dataset?.geographicRegions || [];
  const laws = dataset?.laws || [];
  const buildings = dataset?.buildings || [];
  const interestGroups = dataset?.interestGroups || [];
  const interestGroupTraits = dataset?.interestGroupTraits || [];

  const byReligion = useMemo(
    () => new Map<string, ReligionRecord>(religions.map((r) => [r.key, r])),
    [religions],
  );
  const byCountry = useMemo(
    () => new Map<string, CountryRecord>(countries.map((c) => [c.tag, c])),
    [countries],
  );
  const byCulture = useMemo(
    () => new Map<string, CultureRecord>(cultures.map((c) => [c.key, c])),
    [cultures],
  );
  const byGood = useMemo(
    () => new Map<string, GoodRecord>(goods.map((g) => [g.key, g])),
    [goods],
  );
  const byBuilding = useMemo(
    () => new Map<string, BuildingRecord>(buildings.map((b) => [b.key, b])),
    [buildings],
  );
  const byStateRegion = useMemo(
    () => new Map<string, StateRegionRecord>(stateRegions.map((s) => [s.key, s])),
    [stateRegions],
  );
  const byStrategicRegion = useMemo(
    () => new Map<string, StrategicRegionRecord>(strategicRegions.map((s) => [s.key, s])),
    [strategicRegions],
  );
  const byGeographicRegion = useMemo(
    () => new Map<string, GeographicRegionRecord>(geographicRegions.map((g) => [g.key, g])),
    [geographicRegions],
  );
  const byLaw = useMemo(
    () => new Map<string, LawRecord>(laws.map((l) => [l.key, l])),
    [laws],
  );
  const countryDisplayNameByTag = useMemo(() => {
    const ctx: CountryEngineContext = {
      i18n,
      siteId: route.siteId,
      byTag: byCountry,
      byStateRegion,
      byStrategicRegion,
      byGeographicRegion,
      byCulture,
      byLaw,
    };
    const map = new Map<string, string>();
    for (const c of countries) {
      map.set(c.tag, getCountryDisplayName(c, ctx).displayName);
    }
    return map;
  }, [
    countries,
    i18n,
    route.siteId,
    byCountry,
    byStateRegion,
    byStrategicRegion,
    byGeographicRegion,
    byCulture,
    byLaw,
  ]);
  const byIgTrait = useMemo(
    () => new Map<string, InterestGroupTraitRecord>(interestGroupTraits.map((tr) => [tr.key, tr])),
    [interestGroupTraits],
  );
  const igDevout = useMemo<InterestGroupRecord | null>(
    () => interestGroups.find((ig) => ig.key === "ig_devout") || null,
    [interestGroups],
  );

  const culturesByReligionKey = useMemo(() => {
    const map = new Map<string, CultureRecord[]>();
    for (const c of cultures) {
      const rKey = getCultureReligionKey(c);
      if (!rKey) continue;
      const list = map.get(rKey) || [];
      list.push(c);
      map.set(rKey, list);
    }
    return map;
  }, [cultures]);

  const selectedReligion = isDetailPage ? byReligion.get(parsed.religionKey) || null : null;

  const detailReligionStateKeys = useMemo(() => {
    if (!selectedReligion) return [];
    const targetTags = new Set(selectedReligion.country_tags || []);
    const keys: string[] = [];
    for (const st of stateRegions) {
      if ((st.starting_owners || []).some((o) => o.tag && targetTags.has(o.tag))) {
        keys.push(st.key);
      }
    }
    return keys;
  }, [selectedReligion, stateRegions]);

  // Sync document.title (AGENT_WORKFLOW §3.4)
  useEffect(() => {
    const siteTitle = siteDisplayTitle(manifest, locale);
    const boardLabel = t("nav.religion", "Religions");
    if (isDetailPage && selectedReligion) {
      const name = getReligionDisplayName(selectedReligion, i18n);
      document.title = `${name} - ${boardLabel} - ${siteTitle}`;
    } else {
      document.title = `${boardLabel} - ${siteTitle}`;
    }
  }, [manifest, locale, isEn, isDetailPage, selectedReligion, i18n, t]);

  const filteredReligions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return religions;
    return religions.filter((r) => {
      const blob = [
        r.key,
        getReligionDisplayName(r, i18n),
        getReligionHeritageName(r.heritage_key, r, i18n),
        getReligionParentGroupName(r.heritage_group_key, r, i18n),
      ]
        .join(" ")
        .toLowerCase();
      return blob.includes(q);
    });
  }, [religions, searchQuery, i18n]);

  const hierarchySections = useMemo(
    () => groupReligionsByHierarchy(filteredReligions, i18n),
    [filteredReligions, i18n],
  );

  const populationRankedReligions = useMemo(
    () =>
      [...filteredReligions].sort(
        (a, b) => Number(b.starting_population || 0) - Number(a.starting_population || 0),
      ),
    [filteredReligions],
  );

  const totalReligionPop = useMemo(
    () => religions.reduce((sum, r) => sum + Number(r.starting_population || 0), 0),
    [religions],
  );

  const canNavigateCulture = isRouteSupportedBySite(manifest, "/culture");
  const canNavigateCountry = isRouteSupportedBySite(manifest, "/country");

  const renderReligionCard = (religion: ReligionRecord, showPopShare = false, rankIndex?: number) => {
    const colorHex = getReligionColorHex(religion);
    const name = getReligionDisplayName(religion, i18n);
    const icon = getReligionIconUrl(religion, route.siteId);
    const flavorCount = (religion.devout_flavors || []).length;
    const tabooCount = (religion.taboos || []).length;
    const pop = Number(religion.starting_population || 0);
    const popPct = totalReligionPop > 0 ? ((pop / totalReligionPop) * 100).toFixed(1) : "0.0";

    return (
      <button
        key={religion.key}
        type="button"
        className={`v2-religion-card ${boardHighlightRelKey === religion.key ? "is-highlighted" : ""}`}
        data-religion-key={religion.key}
        style={{ ["--religion-color" as string]: colorHex }}
        onMouseEnter={() => handleCardHoverEnter(religion.key)}
        onMouseLeave={handleCardHoverLeave}
        onClick={() => {
          clearHoverTimers();
          setBoardHighlightRelKey("");
          navigate(`/religion/${encodeURIComponent(religion.key)}`);
        }}
      >
        {icon ? (
          <img
            className="v2-religion-icon"
            src={icon}
            alt=""
            loading="lazy"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        ) : null}
        <span className="v2-religion-card-body">
          <span className="v2-religion-card-head">
            <span className="v2-religion-card-title-row">
              {typeof rankIndex === "number" ? (
                <span className="v2-religion-rank-badge v2-num">#{rankIndex + 1}</span>
              ) : null}
              <span className="v2-religion-card-name">{name}</span>
            </span>
            <span className="v2-religion-card-key">{religion.key}</span>
          </span>
          <span className="v2-religion-card-meta">
            <span>
              {tLocale(locale, "v2.ui.d4fcd397", "Pop")}
              {tLocale(locale, "ui.colon", ": ")}
              <strong>
                {formatNumber(pop, locale, 0)}
                {showPopShare ? ` (${popPct}%)` : ""}
              </strong>
            </span>
            <span>
              {tLocale(locale, "nav.country", "Countries")}
              {tLocale(locale, "ui.colon", ": ")}
              <strong>{religion.country_count ?? (religion.country_tags?.length || 0)}</strong>
            </span>
            <span>
              {tLocale(locale, "v2.ui.bd2bfa5f", "Flavors")}
              {tLocale(locale, "ui.colon", ": ")}
              <strong>{flavorCount}</strong>
            </span>
            {tabooCount > 0 ? (
              <span>
                {tLocale(locale, "board.culture.taboos", "Taboos")}
                {tLocale(locale, "ui.colon", ": ")}
                <strong>{tabooCount}</strong>
              </span>
            ) : null}
          </span>
        </span>
      </button>
    );
  };

  // Detail View (/religion/:key)
  if (isDetailPage) {
    if (loading && !selectedReligion) {
      return (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.76d318aa", "Loading religion data…")}
          </p>
        </div>
      );
    }

    if (!selectedReligion) {
      return (
        <div className="v2-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <h2 style={{ margin: 0 }}>{tLocale(locale, "v2.ui.8a014aa3", "Religion Not Found")}</h2>
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.ebbe82a9", "No religion record matches \"{v0}\" in this dataset.", { v0: parsed.religionKey })}
          </p>
          <div>
            <button type="button" className="v2-btn-secondary" onClick={() => navigate("/religion")}>
              <LucideIcon name="arrow-left" size={14} />
              <span>{tLocale(locale, "v2.ui.b3e320fc", "Back to Religions")}</span>
            </button>
          </div>
        </div>
      );
    }

    const relColor = getReligionColorHex(selectedReligion);
    const relName = getReligionDisplayName(selectedReligion, i18n);
    const relIcon = getReligionIconUrl(selectedReligion, route.siteId);
    const heritageLabel = getReligionHeritageName(selectedReligion.heritage_key, selectedReligion, i18n);
    const parentGroupLabel = getReligionParentGroupName(
      selectedReligion.heritage_group_key,
      selectedReligion,
      i18n,
    );
    const tabooKeys = selectedReligion.taboos || [];
    const countryTags = selectedReligion.country_tags || [];
    const devoutFlavors = sortReligionDevoutFlavors(
      selectedReligion.devout_flavors || [],
      igDevout,
      i18n,
    );
    const defaultCultures = culturesByReligionKey.get(selectedReligion.key) || [];

    return (
      <div className="v2-religion-detail">
        <section
          className="v2-religion-detail-hero"
          style={{ ["--religion-color" as string]: relColor }}
        >
          <div className="v2-religion-detail-identity">
            <button
              type="button"
              className="v2-btn-secondary"
              onClick={() => navigate("/religion")}
              aria-label={t("ui.back", "Back to Religions")}
            >
              <LucideIcon name="arrow-left" size={15} />
              <span>{t("ui.back", "Back")}</span>
            </button>
            {relIcon ? (
              <img
                className="v2-religion-detail-icon"
                src={relIcon}
                alt=""
                aria-hidden="true"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
            ) : null}
            <div className="v2-culture-detail-title-copy">
              <div className="v2-culture-detail-title-line">
                <h1>{relName}</h1>
                <span className="v2-tag v2-mono">{selectedReligion.key}</span>
              </div>
              <div className="v2-culture-row-stats">
                <span>
                  {t("religion.parentGroup", "Parent Religion Group")}:{" "}
                  <strong>{parentGroupLabel}</strong>
                </span>
                <span>
                  {t("religion.heritage", "Religious Heritage")}:{" "}
                  <strong>{heritageLabel}</strong>
                </span>
              </div>
            </div>
          </div>

          <span className="v2-color-chip-inline v2-num">
            <span className="v2-color-swatch" style={{ backgroundColor: relColor }} aria-hidden="true" />
            <span className="v2-mono">{relColor.toUpperCase()}</span>
          </span>
        </section>

        <div className="v2-religion-detail-grid">
          {/* Starting Population & Global Share */}
          <section className="v2-religion-detail-section">
            <h2>{t("religion.startingPopulation", "Starting Population")}</h2>
            <div className="v2-religion-kpi-row">
              <span className="v2-culture-kpi-value" style={{ fontSize: "20px" }}>
                {formatNumber(Number(selectedReligion.starting_population || 0), locale, 0)}
              </span>
              {totalReligionPop > 0 && Number(selectedReligion.starting_population || 0) > 0 ? (
                <span className="v2-tag v2-num">
                  {((Number(selectedReligion.starting_population || 0) / totalReligionPop) * 100).toFixed(1)}%
                </span>
              ) : null}
            </div>
          </section>

          {/* 1836 Adoption Coverage (replaces duplicated Heritage card) */}
          <section className="v2-religion-detail-section">
            <h2>{tLocale(locale, "v2.ui.e8c31abb", "1836 Adoption")}</h2>
            <div className="v2-religion-kpi-meta">
              <span>
                {tLocale(locale, "v2.ui.09e83026", "Countries")}:{" "}
                <strong className="v2-num">
                  {formatNumber(selectedReligion.country_count ?? countryTags.length, locale, 0)}
                </strong>
              </span>
              <span>
                {tLocale(locale, "v2.ui.197ccd3a", "States")}:{" "}
                <strong className="v2-num">{formatNumber(detailReligionStateKeys.length, locale, 0)}</strong>
              </span>
              <span>
                {tLocale(locale, "v2.ui.6a21baaf", "Default Cultures")}:{" "}
                <strong className="v2-num">{formatNumber(defaultCultures.length, locale, 0)}</strong>
              </span>
            </div>
          </section>

          {/* Taboos */}
          <section className="v2-religion-detail-section is-taboo-card">
            <h2>{t("religion.taboos", "Taboos")}</h2>
            {tabooKeys.length > 0 ? (
              <div className="v2-pill-flow">
                {tabooKeys.map((gk) => {
                  const g = byGood.get(gk);
                  const label = g
                    ? entityText(i18n, g, "name", gk)
                    : i18n.dataMessages[`goods:${gk}.name`] || gk;
                  const gPath = `/goods/${encodeURIComponent(gk)}`;
                  return (
                    <EntityPill
                      key={gk}
                      colorGroup={3}
                      iconSrc={entityIconUrl(g?.icon, "goods", gk)}
                      label={label}
                      href={buildHref(gPath)}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                        e.preventDefault();
                        navigate(gPath);
                      }}
                    />
                  );
                })}
              </div>
            ) : (
              <span className="v2-muted" style={{ fontSize: "var(--text-sm)" }}>
                {t("religion.none", "None")}
              </span>
            )}
          </section>

          {/* 1836 State Religion Distribution Map */}
          {manifest.modules.showMap && detailReligionStateKeys.length > 0 ? (
            <section className="v2-religion-detail-section is-full v2-detail-map-card">
              <div className="v2-detail-map-head">
                <h2>
                  <span>{tLocale(locale, "v2.ui.2b3cd91d", "1836 State Religion Distribution")}</span>
                  <span className="v2-tag v2-num">
                    {tLocale(locale, "v2.ui.9263b959", "{v0} states", { v0: detailReligionStateKeys.length })}
                  </span>
                </h2>
                <button
                  type="button"
                  className="v2-btn-secondary"
                  onClick={() => setShowDetailMap((v) => !v)}
                >
                  <LucideIcon name={showDetailMap ? "chevron-up" : "chevron-down"} size={14} />
                  <span>{showDetailMap ? (tLocale(locale, "v2.ui.2f31f22f", "Hide Map")) : (tLocale(locale, "v2.ui.20dc7464", "Show Map"))}</span>
                </button>
              </div>
              {showDetailMap ? (
                <div className="v2-religion-map-frame">
                  <InteractiveMapCanvas
                    mapData={mapData}
                    vectorTopology={vectorTopology}
                    mapLoading={mapLoading}
                    stateRegions={stateRegions}
                    strategicRegions={strategicRegions}
                    countries={countries}
                    culturesByKey={byCulture}
                    buildingsByKey={byBuilding}
                    religionsByKey={byReligion}
                    selectedReligionKey={selectedReligion.key}
                    countryDisplayNameByTag={countryDisplayNameByTag}
                    vanillaBaseline={null}
                    hasVanillaBaseline={false}
                    availableResourceKeys={[]}
                    availableTraits={[]}
                    allowedLayerModes={RELIGION_MAP_LAYERS}
                    hideBoxSelect
                    hideOwnerDropdown
                    hintDesktop={
                      tLocale(locale, "v2.ui.ec166ac9", "Click: open state details · Scroll: zoom · Middle-click/Alt: lock tooltip")
                    }
                    hintMobile={
                      tLocale(locale, "v2.ui.28348958", "Tap: state details · Pinch: zoom")
                    }
                    visibleStateKeys={null}
                    selectedStateKeys={new Set()}
                    onToggleSelectState={(sk) => navigate(`/state-region/${encodeURIComponent(sk)}`)}
                    onBoxSelectStates={() => undefined}
                    onOpenStateDetail={(sk) => navigate(`/state-region/${encodeURIComponent(sk)}`)}
                    layerMode="religion"
                    onLayerModeChange={() => undefined}
                    layerResourceKey=""
                    onLayerResourceKeyChange={() => undefined}
                    layerTraitKey=""
                    onLayerTraitKeyChange={() => undefined}
                    focusStateKeys={detailReligionStateKeys}
                  />
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Default Cultures & Countries (side-by-side compact pair when both are short to avoid sparse full-width bars) */}
          <div
            className={`v2-religion-entities-wrap ${
              defaultCultures.length <= 6 && countryTags.length <= 6 ? "is-compact-pair" : ""
            }`}
          >
            <section className="v2-religion-detail-section">
              <div className="v2-detail-map-head">
                <h2>
                  <span>{tLocale(locale, "v2.ui.36af8316", "Default Cultures")}</span>
                  <span className="v2-tag v2-num">{defaultCultures.length}</span>
                </h2>
                {defaultCultures.length > DETAIL_COLLAPSE_LIMIT ? (
                  <button
                    type="button"
                    className="v2-expand-toggle-btn"
                    onClick={() => setExpandCultures((v) => !v)}
                  >
                    <LucideIcon name={expandCultures ? "chevron-up" : "chevron-down"} size={13} />
                    <span>
                      {expandCultures
                        ? tLocale(locale, "v2.ui.57860bb0", "Collapse")
                        : tLocale(locale, "v2.ui.a1673596", "Show all {v0} cultures", { v0: defaultCultures.length })}
                    </span>
                  </button>
                ) : null}
              </div>
              {defaultCultures.length > 0 ? (
                defaultCultures.length <= DETAIL_COLLAPSE_LIMIT || expandCultures ? (
                  <div className="v2-pill-flow">
                    {defaultCultures.map((c) => (
                      <EntityPill
                        key={c.key}
                        colorGroup={10}
                        iconSrc="/assets/concept-icons/state_homelands.png"
                        label={entityText(i18n, c, "name", c.key)}
                        interactive={canNavigateCulture}
                        onClick={
                          canNavigateCulture
                            ? () => navigate(`/culture/${encodeURIComponent(c.key)}`)
                            : undefined
                        }
                      />
                    ))}
                  </div>
                ) : null
              ) : (
                <span className="v2-muted" style={{ fontSize: "var(--text-sm)" }}>
                  {t("religion.none", "None")}
                </span>
              )}
            </section>

            {/* Countries (all-or-nothing collapse when > 24) */}
            <section className="v2-religion-detail-section">
              <div className="v2-detail-map-head">
                <h2>
                  <span>{t("religion.countries", "Countries Using This Religion")}</span>
                  <span className="v2-tag v2-num">
                    {formatNumber(selectedReligion.country_count ?? countryTags.length, locale, 0)}
                  </span>
                </h2>
                {countryTags.length > DETAIL_COLLAPSE_LIMIT ? (
                  <button
                    type="button"
                    className="v2-expand-toggle-btn"
                    onClick={() => setExpandCountries((v) => !v)}
                  >
                    <LucideIcon name={expandCountries ? "chevron-up" : "chevron-down"} size={13} />
                    <span>
                      {expandCountries
                        ? tLocale(locale, "v2.ui.57860bb0", "Collapse")
                        : tLocale(locale, "v2.ui.632445de", "Show all {v0} countries", { v0: countryTags.length })}
                    </span>
                  </button>
                ) : null}
              </div>
              {countryTags.length > 0 ? (
                countryTags.length <= DETAIL_COLLAPSE_LIMIT || expandCountries ? (
                  <div className="v2-pill-flow">
                    {countryTags.map((tg) => {
                      const rec = byCountry.get(tg);
                      const label = entityText(i18n, rec || { tag: tg }, "name", tg);
                      return (
                        <EntityPill
                          key={tg}
                          colorGroup={1}
                          tagPrefix={tg}
                          label={label}
                          interactive={canNavigateCountry}
                          onClick={
                            canNavigateCountry
                              ? () => navigate(`/country/${encodeURIComponent(tg)}`)
                              : undefined
                          }
                        />
                      );
                    })}
                  </div>
                ) : null
              ) : (
                <span className="v2-muted" style={{ fontSize: "var(--text-sm)" }}>
                  {t("religion.none", "None")}
                </span>
              )}
            </section>
          </div>

          {/* Devout Flavors & Traits (strictly aligned columns + native trait icons + PDX script interpreter) */}
          <section className="v2-religion-detail-section is-full">
            <h2>
              <span>{t("religion.devoutFlavors", "Devout Flavors & Traits")}</span>
              <span className="v2-tag v2-num">{devoutFlavors.length}</span>
            </h2>
            {devoutFlavors.length > 0 ? (
              <div className="v2-religion-flavor-list">
                {devoutFlavors.map((flavor) => {
                  const flavorName = getReligionDevoutFlavorDisplayName(flavor, igDevout, i18n);
                  const traits = sortIgTraitKeysByApproval(flavor.traits || [], byIgTrait);
                  const flavorCountries = flavor.country_tags || [];
                  const isCountryExpanded = expandedFlavorCountries.has(flavor.key);
                  const shownFlavorCountries =
                    flavorCountries.length > FLAVOR_COUNTRIES_PREVIEW && !isCountryExpanded
                      ? flavorCountries.slice(0, FLAVOR_COUNTRIES_PREVIEW)
                      : flavorCountries;
                  const scriptTrace = resolveReligionFlavorScriptTrace(
                    selectedReligion.key,
                    flavor,
                    igDevout,
                    byCountry,
                    locale,
                    byIgTrait,
                  );
                  const scriptSections = scriptTrace.sections;

                  return (
                    <article key={flavor.key} className="v2-religion-flavor-card">
                      {/* Top row: strictly aligned 2-column Flavor Name | Traits with native icons */}
                      <div className="v2-religion-flavor-top">
                        <div className="v2-religion-flavor-name-col">
                          <EntityPill
                            colorGroup={5}
                            iconSrc="/assets/interest-groups/devout.webp"
                            label={flavorName}
                            interactive={isRouteSupportedBySite(manifest, "/interest-group")}
                            onClick={
                              isRouteSupportedBySite(manifest, "/interest-group")
                                ? () =>
                                    navigate(
                                      flavor.key && flavor.key !== "ig_devout"
                                        ? `/interest-group/ig_devout/flavor/${encodeURIComponent(flavor.key)}`
                                        : "/interest-group/ig_devout",
                                    )
                                : undefined
                            }
                          />
                        </div>
                        <div className="v2-religion-flavor-traits-col">
                          {traits.length > 0 ? (
                            traits.map((trKey) => {
                              const trait = byIgTrait.get(trKey);
                              const trLabel = entityText(i18n, trait || { key: trKey }, "name", trKey);
                              const trIcon = interestGroupTraitIconUrl(trait?.icon);
                              const trDesc = trait ? entityText(i18n, trait, "description", "") : "";
                              const trMods = trait?.modifiers || [];
                              const approvalSlot = trait?.min_approval
                                ? String(trait.min_approval)
                                : trait?.max_approval
                                  ? String(trait.max_approval)
                                  : "";
                              const approvalText =
                                approvalSlot === "loyal"
                                  ? t("interestGroup.approval.loyal", "Loyal")
                                  : approvalSlot === "happy"
                                    ? t("interestGroup.approval.happy", "Happy")
                                    : approvalSlot === "unhappy"
                                      ? t("interestGroup.approval.unhappy", "Unhappy")
                                      : approvalSlot;
                              const approvalTone =
                                approvalSlot === "unhappy"
                                  ? "is-unhappy"
                                  : approvalSlot === "loyal"
                                    ? "is-loyal"
                                    : "is-happy";
                              const tipContent =
                                trMods.length > 0 || trDesc || approvalText ? (
                                  <div className="v2-religion-trait-tip-body">
                                    {approvalText ? (
                                      <div className="v2-religion-trait-tip-approval">
                                        <span className="v2-muted">
                                          {tLocale(locale, "v2.ui.3094dbee", "Approval")}
                                        </span>
                                        <span className={`v2-ig-approval-badge ${approvalTone}`}>
                                          {approvalText}
                                        </span>
                                      </div>
                                    ) : null}
                                    {trMods.length > 0 ? (
                                      <ul className="v2-religion-trait-tip-mods">
                                        {trMods.map((mod, mIdx) => {
                                          const mName = entityText(i18n, mod, "name", mod.key);
                                          const valText = formatIgTraitModifierValue(mod, i18n);
                                          const tone = getModifierEffectTone(mod);
                                          return (
                                            <li key={`${mod.key}:${mIdx}`}>
                                              <span>{mName}</span>
                                              {valText ? (
                                                <strong
                                                  className={`v2-num ${
                                                    tone === "positive"
                                                      ? "is-pos"
                                                      : tone === "negative"
                                                        ? "is-neg"
                                                        : ""
                                                  }`}
                                                >
                                                  {valText}
                                                </strong>
                                              ) : null}
                                            </li>
                                          );
                                        })}
                                      </ul>
                                    ) : null}
                                    {trDesc ? <div className="v2-muted">{trDesc}</div> : null}
                                  </div>
                                ) : undefined;
                              return (
                                <EntityPill
                                  key={trKey}
                                  colorGroup={5}
                                  iconSrc={trIcon}
                                  label={trLabel}
                                  interactive={false}
                                  tooltipTitle={trLabel}
                                  tooltipContent={tipContent}
                                />
                              );
                            })
                          ) : (
                            <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                              {t("religion.none", "None")}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Applicable countries row */}
                      {flavorCountries.length > 0 ? (
                        <div className="v2-religion-flavor-subrow">
                          <span className="v2-religion-flavor-sublabel">
                            {tLocale(locale, "v2.ui.20dc98d1", "Applicable Countries ({v0})", { v0: flavorCountries.length })}
                          </span>
                          <div className="v2-religion-flavor-countries">
                            {shownFlavorCountries.map((tg) => {
                              const rec = byCountry.get(tg);
                              return (
                                <EntityPill
                                  key={tg}
                                  colorGroup={1}
                                  tagPrefix={tg}
                                  label={entityText(i18n, rec || { tag: tg }, "name", tg)}
                                  interactive={canNavigateCountry}
                                  onClick={
                                    canNavigateCountry
                                      ? () => navigate(`/country/${encodeURIComponent(tg)}`)
                                      : undefined
                                  }
                                />
                              );
                            })}
                            {flavorCountries.length > FLAVOR_COUNTRIES_PREVIEW ? (
                              <button
                                type="button"
                                className="v2-expand-toggle-btn"
                                onClick={() =>
                                  setExpandedFlavorCountries((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(flavor.key)) next.delete(flavor.key);
                                    else next.add(flavor.key);
                                    return next;
                                  })
                                }
                              >
                                <LucideIcon name={isCountryExpanded ? "chevron-up" : "chevron-down"} size={13} />
                                <span>
                                  {isCountryExpanded
                                    ? tLocale(locale, "board.stateStatistics.collapseSelected", "Collapse")
                                    : tLocale(locale, "v2.ui.70cbc063", "Show all {v0}", { v0: flavorCountries.length })}
                                </span>
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ) : null}

                      {/* Paradox Script Interpreter explaining both flavor naming & exact trait assignment */}
                      {scriptSections.length > 0 ? (
                        <div className="v2-religion-flavor-script">
                          {scriptTrace.sourceFiles.length > 0 ||
                          scriptTrace.triggerEventIds.length > 0 ||
                          scriptTrace.usesDefaultTraitsFallback ? (
                            <div className="v2-source-loc-list" style={{ marginBottom: 6 }}>
                              {scriptTrace.sourceFiles.length > 0 ? (
                                <div className="v2-source-loc-line">
                                  {tLocale(locale, "v2.ui.6e4f109a", "Source: ")}
                                  <code className="v2-mono">{scriptTrace.sourceFiles.join(" · ")}</code>
                                  {scriptTrace.triggerEventIds.length > 0 ? (
                                    <span className="v2-muted">
                                      {" · "}
                                      {tLocale(locale, "v2.ui.54cf3454", "Event: ")}
                                      <code className="v2-mono">{scriptTrace.triggerEventIds.join(", ")}</code>
                                    </span>
                                  ) : null}
                                </div>
                              ) : null}
                              {scriptTrace.usesDefaultTraitsFallback ? (
                                <div className="v2-source-loc-line">
                                  {tLocale(locale, "v2.ui.5f015ca7", "Traits fallback: uses default Devout traits (else branch when no country/religion-specific trait branch matches).")}
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                          <PdxScriptCard
                            scope={scriptSections[0].scope}
                            selfEntityKey={selectedReligion.key}
                            compact
                            summaryLabel={
                              tLocale(locale, "v2.ui.efe33ea0", "Trigger Script & Explanation")
                            }
                            groups={scriptTrace.groups.map((grp) => ({
                              key: grp.key,
                              title: grp.title,
                              sections: grp.sections.map((sec) => ({
                                key: sec.key,
                                title: sec.title,
                                raw: sec.raw,
                                scope: sec.scope,
                                mode: sec.mode,
                              })),
                            }))}
                            sections={scriptSections.map((sec) => ({
                              key: sec.key,
                              title: sec.title,
                              raw: sec.raw,
                              scope: sec.scope,
                              mode: sec.mode,
                            }))}
                          />
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            ) : (
              <span className="v2-muted" style={{ fontSize: "var(--text-sm)" }}>
                {t("religion.none", "None")}
              </span>
            )}
          </section>
        </div>
      </div>
    );
  }

  // Board View (/religion)
  return (
    <div className="v2-religion-board">
      <section className="v2-card v2-religion-header">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h1>{t("nav.religion", "Religions")}</h1>
            <span className="v2-tag v2-num">
              {tLocale(locale, "v2.ui.ad0ec376", "{v0} religions", { v0: religions.length })}
            </span>
          </div>
          <p>
            {t(
              "religion.description",
              "Religions, taboos, country adoption, and Devout interest group flavors.",
            )}
          </p>
        </div>

        {manifest.modules.showMap ? (
          <button
            type="button"
            className={`v2-btn-secondary ${showGlobalMap ? "is-active" : ""}`}
            aria-pressed={showGlobalMap}
            onClick={() => setShowGlobalMap((v) => !v)}
          >
            <LucideIcon name="map" size={14} />
            <span>{showGlobalMap ? (tLocale(locale, "v2.ui.d30f47a2", "Hide Map")) : (tLocale(locale, "v2.ui.b20813a2", "Show Map"))}</span>
          </button>
        ) : null}
      </section>

      <div
        className={`v2-religion-split ${
          !manifest.modules.showMap || !showGlobalMap ? "is-list-only" : ""
        }`}
      >
      {/* 1836 Global State Religion Pure-Vector Map */}
      {manifest.modules.showMap && showGlobalMap ? (
        <section className="v2-card v2-detail-map-card v2-religion-map-pane">
          <div className="v2-detail-map-head">
            <h2 style={{ margin: 0, fontSize: "var(--text-base)" }}>
              {boardHighlightRelKey && byReligion.has(boardHighlightRelKey) ? (
                `${getReligionDisplayName(byReligion.get(boardHighlightRelKey), i18n)} — ${
                  tLocale(locale, "v2.ui.a32f938d", "1836 State Religion Preview")
                }`
              ) : (
                <>
                  <span>{tLocale(locale, "v2.ui.39cd47c9", "1836 Global State Religions")}</span>
                  <span className="v2-desktop-only-hint v2-muted" style={{ fontWeight: 400, fontSize: "var(--text-xs)", marginLeft: 8 }}>
                    {tLocale(locale, "v2.ui.c33bad85", "(Hover a card below to highlight · Click a state to open its religion)")}
                  </span>
                </>
              )}
            </h2>
          </div>
          <div className="v2-religion-map-frame">
            <InteractiveMapCanvas
              mapData={mapData}
              vectorTopology={vectorTopology}
              mapLoading={mapLoading}
              stateRegions={stateRegions}
              strategicRegions={strategicRegions}
              countries={countries}
              culturesByKey={byCulture}
              buildingsByKey={byBuilding}
              religionsByKey={byReligion}
              selectedReligionKey={boardHighlightRelKey}
              countryDisplayNameByTag={countryDisplayNameByTag}
              vanillaBaseline={null}
              hasVanillaBaseline={false}
              availableResourceKeys={[]}
              availableTraits={[]}
              allowedLayerModes={RELIGION_MAP_LAYERS}
              hideBoxSelect
              hideOwnerDropdown
              visibleStateKeys={null}
              selectedStateKeys={new Set()}
              onToggleSelectState={(sk) => {
                const st = byStateRegion.get(sk);
                const firstOwner = st?.starting_owners?.[0]?.tag;
                const ownerCountry = firstOwner ? byCountry.get(firstOwner) : undefined;
                if (ownerCountry?.religion && byReligion.has(ownerCountry.religion)) {
                  navigate(`/religion/${encodeURIComponent(ownerCountry.religion)}`);
                }
              }}
              onBoxSelectStates={() => undefined}
              onOpenStateDetail={(sk) => navigate(`/state-region/${encodeURIComponent(sk)}`)}
              layerMode="religion"
              onLayerModeChange={() => undefined}
              layerResourceKey=""
              onLayerResourceKeyChange={() => undefined}
              layerTraitKey=""
              onLayerTraitKeyChange={() => undefined}
            />
          </div>
        </section>
      ) : null}

      {/* Religion List Toolbar — tightly bound right above the religion cards */}
      <section className="v2-card v2-religion-list-shell">
        <div className="v2-religion-list-toolbar">
          <div className="v2-segmented-switch" role="tablist" aria-label={tLocale(locale, "v2.ui.44f49d73", "View Mode")}>
            <button
              type="button"
              role="tab"
              aria-selected={boardViewMode === "hierarchy"}
              className={`v2-segmented-btn ${boardViewMode === "hierarchy" ? "is-active" : ""}`}
              onClick={() => setBoardViewMode("hierarchy")}
            >
              {tLocale(locale, "v2.ui.2e4600ca", "By Heritage")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={boardViewMode === "population"}
              className={`v2-segmented-btn ${boardViewMode === "population" ? "is-active" : ""}`}
              onClick={() => setBoardViewMode("population")}
            >
              {tLocale(locale, "v2.ui.b2718676", "By Population")}
            </button>
          </div>

          <div className="v2-country-toolbar-controls">
            <span className="v2-tag v2-num">
              {tLocale(locale, "v2.ui.8b976867", "{v0} / {v1}", { v0: filteredReligions.length, v1: religions.length })}
            </span>
            <input
              type="search"
              className="v2-input"
              style={{ width: 230, height: 34 }}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tLocale(locale, "v2.ui.353e57c4", "Search religion or heritage…")}
              aria-label={tLocale(locale, "v2.ui.d439b994", "Search religions")}
            />
          </div>
        </div>

        {loading && religions.length === 0 ? (
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.7717fc1b", "Loading religions…")}
          </p>
        ) : filteredReligions.length === 0 ? (
          <p className="v2-muted" style={{ margin: 0 }}>
            {t("v2.noResults", "No matching records found.")}
          </p>
        ) : boardViewMode === "population" ? (
          <div className="v2-religion-list-section">
            <h2 className="v2-religion-parent-title">
              <span>{tLocale(locale, "v2.ui.66bae7c2", "Ranked by 1836 Starting Population")}</span>
              <span className="v2-tag v2-num">
                {formatNumber(totalReligionPop, locale, 0)}
              </span>
            </h2>
            <div className="v2-religion-grid">
              {populationRankedReligions.map((religion, idx) => renderReligionCard(religion, true, idx))}
            </div>
          </div>
        ) : (
          <div className="v2-religion-hierarchy-stack">
            {hierarchySections.map((section) => (
              <section
                key={section.groupKey}
                className="v2-religion-list-section"
                data-religion-parent-group={section.groupKey}
              >
                <h2 className="v2-religion-parent-title">
                  <span>{section.groupLabel}</span>
                  <span className="v2-tag v2-num">
                    {section.heritages.reduce((acc, h) => acc + h.religions.length, 0)}
                  </span>
                </h2>

                {section.heritages.map((heritage) => (
                  <div
                    key={heritage.heritageKey}
                    className="v2-religion-heritage-block"
                    data-religion-group={heritage.heritageKey}
                  >
                    <h3 className="v2-religion-heritage-title">{heritage.heritageLabel}</h3>
                    <div className="v2-religion-grid">
                      {heritage.religions.map((religion) => renderReligionCard(religion, false))}
                    </div>
                  </div>
                ))}
              </section>
            ))}
          </div>
        )}
      </section>
      </div>
    </div>
  );
}
