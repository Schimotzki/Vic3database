import { isChineseLocale } from "@/core/locales-config";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { InteractiveMapCanvas } from "@/components/InteractiveMapCanvas";
import { LucideIcon } from "@/components/LucideIcon";
import { CultureDetailView } from "@/components/culture/CultureDetailView";
import { useApp } from "@/core/app-context";
import { loadMapData, loadVectorMapTopology } from "@/core/data-loader";
import {
  buildCultureFilterCatalog,
  getCultureColorHex,
  getCultureHomelandStateKeys,
  getCultureObsessionKeys,
  getCultureReligionKey,
  getCultureTabooKeys,
  getCultureTraditionRefs,
  getReligionDisplayName,
  getReligionIconUrl,
  isIndigenousCulture,
  matchesCultureFilters,
  sortCultures,
  type CultureConsumptionFilter,
  type CultureFilterState,
  type CultureSortDir,
  type CultureSortKey,
  type CultureVcFilter,
} from "@/core/domain/culture-engine";
import { entityIconUrl, entityText, formatNumber, tLocale } from "@/core/i18n";
import type { MapLayerMode } from "@/core/map/map-layers";
import { normalizeModChange, siteDisplayTitle } from "@/core/site-manifest";
import { setSitePreference, useSitePreferences } from "@/core/site-preferences";
import { trackMapLayer } from "@/core/telemetry";
import type {
  BuildingRecord,
  CountryRecord,
  CultureRecord,
  GoodRecord,
  MapDataPayload,
  ReligionRecord,
  StateRegionRecord,
  StrategicRegionRecord,
  VectorMapTopology,
} from "@/core/types";
import "@/styles/region-map.css";
import "@/styles/country.css";
import "@/styles/culture-religion.css";

const PAGE_BATCH_SIZE = 80;
const OMIT_INDIGENOUS_STORAGE_KEY = "vicdata-omit-indigenous-cultures";
const CULTURE_MAP_ALLOWED_LAYERS: MapLayerMode[] = ["culture", "cultureFilter", "incorporation"];
const VALID_SORT_KEYS: readonly CultureSortKey[] = ["population", "name", "homelands", "countries"];

function parseCsvSet(raw: string | null): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
  );
}

function readStoredOmitIndigenous(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(OMIT_INDIGENOUS_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function persistOmitIndigenous(value: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(OMIT_INDIGENOUS_STORAGE_KEY, value ? "true" : "false");
  } catch {
    // Ignore storage access errors
  }
}

function parseCultureRoute(routePath: string): { cultureKey: string } {
  const parts = routePath
    .replace(/^\/+|\/+$/g, "")
    .split("/")
    .map((p) => decodeURIComponent(p));
  if (parts[0] !== "culture" || !parts[1] || parts[1] === "incorporation") {
    return { cultureKey: "" };
  }
  return { cultureKey: parts[1] };
}

function toggleSetValue<T>(prev: Set<T>, val: T): Set<T> {
  const next = new Set(prev);
  if (next.has(val)) next.delete(val);
  else next.add(val);
  return next;
}

export function CultureBoardPage() {
  const {
    route,
    manifest,
    locale,
    version,
    dataset,
    i18n,
    navigate,
    ensureChunks,
    t,
  } = useApp();

  const isEn = !isChineseLocale(locale);
  const parsed = useMemo(() => parseCultureRoute(route.routePath), [route.routePath]);
  const isDetailPage = Boolean(parsed.cultureKey);

  const [loadingBase, setLoadingBase] = useState(true);
  const [mapData, setMapData] = useState<MapDataPayload | null>(null);
  const [vectorTopology, setVectorTopology] = useState<VectorMapTopology | null>(null);
  const [mapLoading, setMapLoading] = useState(false);

  // Filter & board state synced with URL query
  const [query, setQuery] = useState(() => route.query.get("q") || "");
  const [heritageGroups, setHeritageGroups] = useState<Set<string>>(() =>
    parseCsvSet(route.query.get("hg")),
  );
  const [heritages, setHeritages] = useState<Set<string>>(() => parseCsvSet(route.query.get("h")));
  const [languageGroups, setLanguageGroups] = useState<Set<string>>(() =>
    parseCsvSet(route.query.get("lg")),
  );
  const [languages, setLanguages] = useState<Set<string>>(() => parseCsvSet(route.query.get("l")));
  const [tradition, setTradition] = useState(() => route.query.get("tr") || "");
  const [strategicRegion, setStrategicRegion] = useState(() => route.query.get("sr") || "");
  const [religionFilter, setReligionFilter] = useState(() => route.query.get("rel") || "");
  const [goodFilter, setGoodFilter] = useState(() => route.query.get("good") || "");
  const [consumption, setConsumption] = useState<CultureConsumptionFilter>(() => {
    const raw = route.query.get("cons") || "";
    if (raw === "obsession" || raw === "starting_obsession" || raw === "taboo") return raw;
    if (route.query.get("good")) return "obsession";
    return "";
  });
  const [vcChange, setVcChange] = useState<CultureVcFilter>(() => {
    const raw = route.query.get("vc") || "";
    if (raw === "changed" || raw === "added" || raw === "adjusted") return raw;
    return "";
  });
  const { prefs: sitePrefs } = useSitePreferences();
  const [omitIndigenous, setOmitIndigenous] = useState<boolean>(() => {
    const param = route.query.get("omitIndigenous");
    if (param === "1" || param === "true") return true;
    if (param === "0" || param === "false") return false;
    return readStoredOmitIndigenous();
  });

  const prevSiteOmitRef = useRef(sitePrefs.omitIndigenous);
  useEffect(() => {
    if (prevSiteOmitRef.current !== sitePrefs.omitIndigenous) {
      prevSiteOmitRef.current = sitePrefs.omitIndigenous;
      setOmitIndigenous(sitePrefs.omitIndigenous);
    }
  }, [sitePrefs.omitIndigenous]);
  const [sortKey, setSortKey] = useState<CultureSortKey>(() => {
    const raw = route.query.get("sort") || "";
    return VALID_SORT_KEYS.includes(raw as CultureSortKey) ? (raw as CultureSortKey) : "population";
  });
  const [sortDir, setSortDir] = useState<CultureSortDir>(() => {
    const raw = route.query.get("dir") || "";
    if (raw === "asc" || raw === "desc") return raw;
    return "desc";
  });

  const [filtersOpen, setFiltersOpen] = useState(() =>
    Boolean(
      route.query.get("hg") ||
        route.query.get("h") ||
        route.query.get("lg") ||
        route.query.get("l") ||
        route.query.get("tr") ||
        route.query.get("sr") ||
        route.query.get("rel") ||
        route.query.get("good") ||
        route.query.get("cons") ||
        route.query.get("vc"),
    ),
  );
  const [showSplitMap, setShowSplitMap] = useState(true);
  const [selectedKey, setSelectedKey] = useState(() => route.query.get("selected") || "");
  const [mapLayerMode, setMapLayerMode] = useState<MapLayerMode>("culture");
  const [visibleLimit, setVisibleLimit] = useState(PAGE_BATCH_SIZE);
  const mapLocaleRef = useRef(locale);
  mapLocaleRef.current = locale;
  const prevCultureMapSiteRef = useRef(manifest.id);
  const prevCultureMapSigRef = useRef<string | null>(null);

  useEffect(() => {
    if (!showSplitMap || isDetailPage) return;
    const subKey = mapLayerMode === "cultureFilter" ? selectedKey : "";
    const sig = `${mapLayerMode}|${subKey}`;
    if (prevCultureMapSiteRef.current !== manifest.id) {
      prevCultureMapSiteRef.current = manifest.id;
      prevCultureMapSigRef.current = sig;
      return;
    }
    if (prevCultureMapSigRef.current === null) {
      prevCultureMapSigRef.current = sig;
      return;
    }
    if (prevCultureMapSigRef.current === sig) return;
    const activeSiteId = manifest.id;
    const timer = window.setTimeout(() => {
      prevCultureMapSigRef.current = sig;
      trackMapLayer({
        siteId: activeSiteId,
        locale: mapLocaleRef.current,
        mode: mapLayerMode,
        key: subKey || undefined,
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [showSplitMap, isDetailPage, manifest.id, mapLayerMode, selectedKey]);
  const querySyncInitializedRef = useRef(false);
  const skipNextUrlSyncRef = useRef(false);
  const prevIsDetailPageRef = useRef(isDetailPage);
  const pendingScrollKeyRef = useRef<string>("");
  const listPaneRef = useRef<HTMLElement | null>(null);

  // Sync URL query when arriving via external trait filter link or "Locate on Culture Map" from detail view
  useEffect(() => {
    const returningFromDetail = prevIsDetailPageRef.current && !isDetailPage;
    prevIsDetailPageRef.current = isDetailPage;
    if (isDetailPage) {
      querySyncInitializedRef.current = false;
      return;
    }

    const hg = route.query.get("hg");
    const h = route.query.get("h");
    const lg = route.query.get("lg");
    const l = route.query.get("l");
    const tr = route.query.get("tr");
    const sr = route.query.get("sr");
    const urlSelected = route.query.get("selected") || "";

    let syncedExternal = false;
    if (hg || h || lg || l || tr || sr) {
      setHeritageGroups(parseCsvSet(hg));
      setHeritages(parseCsvSet(h));
      setLanguageGroups(parseCsvSet(lg));
      setLanguages(parseCsvSet(l));
      setTradition(tr || "");
      setStrategicRegion(sr || "");
      setFiltersOpen(true);
      syncedExternal = true;
    }

    if (urlSelected && (returningFromDetail || urlSelected !== selectedKey)) {
      setSelectedKey(urlSelected);
      setMapLayerMode("culture");
      pendingScrollKeyRef.current = urlSelected;
      syncedExternal = true;
    }

    if (syncedExternal) {
      skipNextUrlSyncRef.current = true;
    }
  }, [isDetailPage, route.query]);

  // Load base datasets
  useEffect(() => {
    let cancelled = false;
    setLoadingBase(true);
    ensureChunks(["culture", "region", "country", "religion", "goods"]).finally(() => {
      if (!cancelled) setLoadingBase(false);
    });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks, route.siteId, version, locale]);

  // Load map data on both board view and detail view
  useEffect(() => {
    if (!manifest.modules.showMap || (!isDetailPage && !showSplitMap)) return;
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
  }, [isDetailPage, manifest.modules.showMap, showSplitMap, route.siteId, version]);

  const cultures = dataset?.cultures || [];
  const countries = dataset?.countries || [];
  const stateRegions = dataset?.stateRegions || [];
  const strategicRegions = dataset?.strategicRegions || [];
  const religions = dataset?.religions || [];
  const goods = dataset?.goods || [];
  const buildings = dataset?.buildings || [];
  const journalEntries = dataset?.journalEntries || [];

  const byCulture = useMemo(
    () => new Map<string, CultureRecord>(cultures.map((c) => [c.key, c])),
    [cultures],
  );
  const byCountry = useMemo(
    () => new Map<string, CountryRecord>(countries.map((c) => [c.tag, c])),
    [countries],
  );
  const byStateRegion = useMemo(
    () => new Map<string, StateRegionRecord>(stateRegions.map((s) => [s.key, s])),
    [stateRegions],
  );
  const byStrategicRegion = useMemo(
    () => new Map<string, StrategicRegionRecord>(strategicRegions.map((s) => [s.key, s])),
    [strategicRegions],
  );
  const byReligion = useMemo(
    () => new Map<string, ReligionRecord>(religions.map((r) => [r.key, r])),
    [religions],
  );
  const byGood = useMemo(
    () => new Map<string, GoodRecord>(goods.map((g) => [g.key, g])),
    [goods],
  );
  const byBuilding = useMemo(
    () => new Map<string, BuildingRecord>(buildings.map((b) => [b.key, b])),
    [buildings],
  );

  const detailCulture = isDetailPage ? byCulture.get(parsed.cultureKey) || null : null;

  // Lazy-load `content` chunk only when the opened culture actually has 1836 starting obsessions (e.g. VC)
  const needsJournalContent = Boolean(
    isDetailPage && (detailCulture?.starting_obsessions?.length || 0) > 0,
  );
  useEffect(() => {
    if (!needsJournalContent) return;
    void ensureChunks(["content"]);
  }, [needsJournalContent, ensureChunks, route.siteId, version, locale]);

  // Sync document.title (AGENT_WORKFLOW §3.4)
  useEffect(() => {
    const siteTitle = siteDisplayTitle(manifest, locale);
    const boardLabel = t("nav.culture", "Cultures");
    if (isDetailPage && detailCulture) {
      const name = entityText(i18n, detailCulture, "name", detailCulture.key);
      document.title = `${name} - ${boardLabel} - ${siteTitle}`;
    } else {
      document.title = `${boardLabel} - ${siteTitle}`;
    }
  }, [manifest, locale, isEn, isDetailPage, detailCulture, i18n, t]);

  const hasStartingObsessionsInDataset = useMemo(
    () => cultures.some((c) => (c.starting_obsessions || []).length > 0),
    [cultures],
  );
  const hasModChangesInDataset = useMemo(
    () => route.siteId !== "vic3" && cultures.some((c) => Boolean(normalizeModChange(c, route.siteId))),
    [cultures, route.siteId],
  );

  const catalogBaseCultures = useMemo(
    () => (omitIndigenous ? cultures.filter((c) => !isIndigenousCulture(c)) : cultures),
    [cultures, omitIndigenous],
  );

  const filterCatalog = useMemo(
    () => buildCultureFilterCatalog(catalogBaseCultures, i18n, byReligion, byGood),
    [catalogBaseCultures, i18n, byReligion, byGood],
  );

  const activeConsumptionGoods = useMemo(() => {
    if (consumption === "obsession") return filterCatalog.goodsByConsumption.obsession;
    if (consumption === "starting_obsession") return filterCatalog.goodsByConsumption.starting_obsession;
    if (consumption === "taboo") return filterCatalog.goodsByConsumption.taboo;
    return [];
  }, [consumption, filterCatalog]);

  // Auto-clear site-specific filters (e.g. VC starting_obsession / mod change) when switching to a dataset without them
  useEffect(() => {
    if (route.siteId === "vic3") {
      if (consumption === "starting_obsession") {
        setConsumption("");
        setGoodFilter("");
      }
      if (vcChange) {
        setVcChange("");
      }
    }
    if (loadingBase || cultures.length === 0 || (dataset && dataset.siteId !== route.siteId)) {
      return;
    }
    if (consumption === "starting_obsession" && !hasStartingObsessionsInDataset) {
      setConsumption("");
      setGoodFilter("");
    } else if (consumption && goodFilter && !activeConsumptionGoods.some((g) => g.key === goodFilter)) {
      setGoodFilter("");
    }
    if (vcChange && !hasModChangesInDataset) {
      setVcChange("");
    }
  }, [
    route.siteId,
    dataset,
    loadingBase,
    cultures.length,
    hasStartingObsessionsInDataset,
    hasModChangesInDataset,
    consumption,
    goodFilter,
    activeConsumptionGoods,
    vcChange,
  ]);

  const handleConsumptionChange = useCallback(
    (next: CultureConsumptionFilter) => {
      setConsumption(next);
      if (!next) {
        setGoodFilter("");
        return;
      }
      const nextBucket =
        next === "obsession"
          ? filterCatalog.goodsByConsumption.obsession
          : next === "starting_obsession"
            ? filterCatalog.goodsByConsumption.starting_obsession
            : filterCatalog.goodsByConsumption.taboo;
      setGoodFilter((prev) => (prev && nextBucket.some((g) => g.key === prev) ? prev : ""));
    },
    [filterCatalog],
  );

  const filterState: CultureFilterState = useMemo(
    () => ({
      query,
      heritageGroups,
      heritages,
      languageGroups,
      languages,
      tradition,
      strategicRegion,
      religion: religionFilter,
      good: goodFilter,
      consumption,
      vcChange,
      omitIndigenous,
    }),
    [
      query,
      heritageGroups,
      heritages,
      languageGroups,
      languages,
      tradition,
      strategicRegion,
      religionFilter,
      goodFilter,
      consumption,
      vcChange,
      omitIndigenous,
    ],
  );

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (query.trim()) n += 1;
    n += heritageGroups.size;
    n += heritages.size;
    n += languageGroups.size;
    n += languages.size;
    if (tradition) n += 1;
    if (strategicRegion) n += 1;
    if (religionFilter) n += 1;
    if (goodFilter) n += 1;
    if (consumption) n += 1;
    if (vcChange) n += 1;
    return n;
  }, [
    query,
    heritageGroups,
    heritages,
    languageGroups,
    languages,
    tradition,
    strategicRegion,
    religionFilter,
    goodFilter,
    consumption,
    vcChange,
  ]);

  const filteredCultures = useMemo(() => {
    const matched = cultures.filter((c) => matchesCultureFilters(c, filterState, i18n, route.siteId));
    return sortCultures(matched, sortKey, sortDir, i18n);
  }, [cultures, filterState, i18n, route.siteId, sortKey, sortDir]);

  // Reset pagination when filter/sort changes
  useEffect(() => {
    setVisibleLimit(PAGE_BATCH_SIZE);
  }, [filterState, sortKey, sortDir]);

  // Sync URL query on board view
  useEffect(() => {
    if (isDetailPage) return;
    if (!querySyncInitializedRef.current) {
      querySyncInitializedRef.current = true;
      return;
    }
    if (skipNextUrlSyncRef.current) {
      skipNextUrlSyncRef.current = false;
      return;
    }
    const next: Record<string, string> = {};
    if (query.trim()) next.q = query.trim();
    if (heritageGroups.size > 0) next.hg = [...heritageGroups].join(",");
    if (heritages.size > 0) next.h = [...heritages].join(",");
    if (languageGroups.size > 0) next.lg = [...languageGroups].join(",");
    if (languages.size > 0) next.l = [...languages].join(",");
    if (tradition) next.tr = tradition;
    if (strategicRegion) next.sr = strategicRegion;
    if (religionFilter) next.rel = religionFilter;
    if (goodFilter) next.good = goodFilter;
    if (consumption) next.cons = consumption;
    if (vcChange) next.vc = vcChange;
    if (sortKey !== "population") next.sort = sortKey;
    if (sortDir !== "desc") next.dir = sortDir;
    if (selectedKey) next.selected = selectedKey;
    navigate("/culture", { query: next, replace: true });
  }, [
    isDetailPage,
    query,
    heritageGroups,
    heritages,
    languageGroups,
    languages,
    tradition,
    strategicRegion,
    religionFilter,
    goodFilter,
    consumption,
    vcChange,
    sortKey,
    sortDir,
    selectedKey,
    navigate,
  ]);

  const selectedExcludedByFilter = useMemo(
    () => Boolean(selectedKey && !filteredCultures.some((c) => c.key === selectedKey)),
    [selectedKey, filteredCultures],
  );

  // Scroll to selected culture card when triggered from map state click (expanding pagination if needed)
  useEffect(() => {
    const targetKey = pendingScrollKeyRef.current;
    if (!targetKey) return;
    const idx = filteredCultures.findIndex((c) => c.key === targetKey);
    if (idx < 0) {
      pendingScrollKeyRef.current = "";
      return;
    }
    if (idx >= visibleLimit) {
      setVisibleLimit(idx + 20);
      return;
    }
    pendingScrollKeyRef.current = "";
    requestAnimationFrame(() => {
      const el = listPaneRef.current?.querySelector<HTMLElement>(
        `[data-culture-key="${CSS.escape(targetKey)}"]`,
      );
      el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }, [filteredCultures, visibleLimit, selectedKey]);

  const selectedCulture = useMemo(() => {
    if (selectedKey && byCulture.has(selectedKey)) return byCulture.get(selectedKey) || null;
    if (!selectedKey && activeFilterCount === 0 && filteredCultures.length > 0) {
      return filteredCultures[0] || null;
    }
    return null;
  }, [selectedKey, byCulture, activeFilterCount, filteredCultures]);

  const isPreviewFallback = Boolean(!selectedKey && selectedCulture);

  const effectiveMapLayerMode: MapLayerMode = useMemo(() => {
    if (mapLayerMode === "incorporation") return "incorporation";
    if (selectedExcludedByFilter && activeFilterCount > 0) return "cultureFilter";
    if (selectedKey && byCulture.has(selectedKey)) return mapLayerMode;
    if (activeFilterCount > 0 && !selectedKey) return "cultureFilter";
    return mapLayerMode;
  }, [mapLayerMode, selectedExcludedByFilter, activeFilterCount, selectedKey, byCulture]);

  const matchingCultureKeys = useMemo(
    () => new Set(filteredCultures.map((c) => c.key)),
    [filteredCultures],
  );

  const selectedHomelandStateKeys = useMemo(
    () => (selectedCulture ? getCultureHomelandStateKeys(selectedCulture) : []),
    [selectedCulture],
  );

  const selectedHomelandStateSet = useMemo(
    () => new Set(selectedKey ? selectedHomelandStateKeys : []),
    [selectedKey, selectedHomelandStateKeys],
  );

  const focusStateKeys = useMemo(
    () => (selectedKey && selectedHomelandStateKeys.length > 0 ? selectedHomelandStateKeys : null),
    [selectedKey, selectedHomelandStateKeys],
  );

  const clearAllFilters = useCallback(() => {
    setQuery("");
    setHeritageGroups(new Set());
    setHeritages(new Set());
    setLanguageGroups(new Set());
    setLanguages(new Set());
    setTradition("");
    setStrategicRegion("");
    setReligionFilter("");
    setGoodFilter("");
    setConsumption("");
    setVcChange("");
  }, []);

  const handleFilterByTraitFromDetail = useCallback(
    (param: "hg" | "h" | "lg" | "l" | "tr", key: string) => {
      clearAllFilters();
      setSelectedKey("");
      setMapLayerMode("cultureFilter");
      navigate("/culture", { query: { [param]: key } });
    },
    [clearAllFilters, navigate],
  );

  const handleToggleOmitIndigenous = useCallback(() => {
    setOmitIndigenous((prev) => {
      const next = !prev;
      persistOmitIndigenous(next);
      setSitePreference("omitIndigenous", next);
      return next;
    });
  }, []);

  const handleMapToggleState = useCallback(
    (stateKey: string) => {
      const st = byStateRegion.get(stateKey);
      const homelands = st?.homeland_cultures || [];
      if (homelands.length > 0) {
        const firstKey = typeof homelands[0] === "string" ? homelands[0] : homelands[0].key;
        if (firstKey && byCulture.has(firstKey)) {
          pendingScrollKeyRef.current = firstKey;
          setSelectedKey(firstKey);
          setMapLayerMode("culture");
        }
      }
    },
    [byStateRegion, byCulture],
  );

  const handleMapOpenState = useCallback(
    (stateKey: string) => {
      navigate(`/state-region/${encodeURIComponent(stateKey)}`);
    },
    [navigate],
  );

  if (isDetailPage) {
    if (loadingBase && !detailCulture) {
      return (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.de53ca33", "Loading culture data…")}
          </p>
        </div>
      );
    }
    if (!detailCulture) {
      return (
        <div className="v2-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <h2 style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.f1b08d64", "Culture Not Found")}
          </h2>
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.3808601a", "No culture record matches \"{v0}\" in this dataset.", { v0: parsed.cultureKey })}
          </p>
          <div>
            <button type="button" className="v2-btn-secondary" onClick={() => navigate("/culture")}>
              <LucideIcon name="arrow-left" size={14} />
              <span>{tLocale(locale, "v2.ui.a62e1f60", "Back to Cultures")}</span>
            </button>
          </div>
        </div>
      );
    }

    return (
      <CultureDetailView
        culture={detailCulture}
        byCulture={byCulture}
        byCountry={byCountry}
        byReligion={byReligion}
        byStateRegion={byStateRegion}
        byStrategicRegion={byStrategicRegion}
        byGood={byGood}
        byBuilding={byBuilding}
        stateRegions={stateRegions}
        strategicRegions={strategicRegions}
        countries={countries}
        journalEntries={journalEntries}
        mapData={mapData}
        vectorTopology={vectorTopology}
        mapLoading={mapLoading}
        onBack={() => navigate("/culture")}
        onFilterByTrait={handleFilterByTraitFromDetail}
      />
    );
  }

  const visibleCultures = filteredCultures.slice(0, visibleLimit);

  return (
    <div className="v2-culture-board">
      {/* Toolbar & Filters */}
      <section className="v2-card v2-country-toolbar">
        <div className="v2-country-toolbar-top">
          <div className="v2-country-board-title">
            <h1>{t("nav.culture", "Cultures")}</h1>
            <span className="v2-tag v2-num">
              {tLocale(locale, "v2.ui.025c3351", "{v0} / {v1}", { v0: formatNumber(filteredCultures.length, locale, 0), v1: formatNumber(cultures.length, locale, 0) })}
            </span>
          </div>

          <div className="v2-country-toolbar-controls">
            <input
              type="search"
              className="v2-input"
              style={{ width: 240, height: 34 }}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t(
                "board.culture.searchPlaceholder",
                "Search culture, heritage, language, tradition…",
              )}
              aria-label={t("board.culture.searchAria", "Search cultures")}
            />

            <select
              className="v2-region-select"
              style={{ height: 34 }}
              aria-label={tLocale(locale, "v2.ui.1cac8cc0", "Sort cultures")}
              value={sortKey}
              onChange={(e) => {
                const next = e.target.value as CultureSortKey;
                setSortKey(next);
                setSortDir(next === "name" ? "asc" : "desc");
              }}
            >
              <option value="population">{tLocale(locale, "v2.ui.3e01465a", "Starting Population")}</option>
              <option value="homelands">{tLocale(locale, "v2.ui.6b4493a8", "Homeland States")}</option>
              <option value="countries">{tLocale(locale, "v2.ui.20fdcd0e", "Related Countries")}</option>
              <option value="name">{tLocale(locale, "v2.ui.30b0a3e4", "Name")}</option>
            </select>

            <button
              type="button"
              className="v2-btn-secondary"
              onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
              title={sortDir === "asc" ? (tLocale(locale, "v2.ui.b7d1b763", "Ascending")) : (tLocale(locale, "v2.ui.be66eeed", "Descending"))}
              aria-label={tLocale(locale, "v2.ui.537babd0", "Toggle sort direction")}
            >
              <LucideIcon name={sortDir === "asc" ? "arrow-up-narrow-wide" : "arrow-down-wide-narrow"} size={14} />
            </button>

            <button
              type="button"
              className={`v2-btn-secondary ${filtersOpen || activeFilterCount > 0 ? "is-active" : ""}`}
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((v) => !v)}
            >
              <LucideIcon name="sliders-horizontal" size={14} />
              <span>{tLocale(locale, "ui.filters", "Filters")}</span>
              {activeFilterCount > 0 ? (
                <span className="v2-filter-count-badge">{activeFilterCount}</span>
              ) : null}
            </button>

            <button
              type="button"
              className={`v2-btn-secondary ${omitIndigenous ? "is-active" : ""}`}
              aria-pressed={omitIndigenous}
              onClick={handleToggleOmitIndigenous}
            >
              <LucideIcon name={omitIndigenous ? "eye-off" : "eye"} size={14} />
              <span>{t("settings.omitIndigenous", "Omit Indigenous Cultures")}</span>
            </button>

            <button
              type="button"
              className="v2-btn-secondary"
              onClick={() =>
                navigate("/culture/incorporation", {
                  query: selectedCulture ? { cultures: selectedCulture.key } : undefined,
                })
              }
            >
              <LucideIcon name="milestone" size={14} />
              <span>{t("board.culture.incorporation.title", "Incorporation Calculator")}</span>
            </button>

            {manifest.modules.showMap ? (
              <button
                type="button"
                className={`v2-btn-secondary ${showSplitMap ? "is-active" : ""}`}
                aria-pressed={showSplitMap}
                onClick={() => setShowSplitMap((v) => !v)}
              >
                <LucideIcon name="map" size={14} />
                <span>{showSplitMap ? (tLocale(locale, "v2.ui.2f31f22f", "Hide Map")) : (tLocale(locale, "v2.ui.20dc7464", "Show Map"))}</span>
              </button>
            ) : null}

            {activeFilterCount > 0 ? (
              <button type="button" className="v2-link-btn" onClick={clearAllFilters}>
                <LucideIcon name="rotate-ccw" size={13} />
                <span>{tLocale(locale, "v2.ui.2ee6df02", "Reset")}</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* Collapsible Trait & Region Filters */}
        {filtersOpen ? (
          <div className="v2-culture-filter-panel">
            <div className="v2-culture-filter-row">
              <div className="v2-culture-filter-field">
                <label htmlFor="cultureSrSelect">
                  {t("board.culture.filter.strategicRegion", "Homeland Strategic Region")}
                </label>
                <select
                  id="cultureSrSelect"
                  className="v2-region-select"
                  value={strategicRegion}
                  onChange={(e) => setStrategicRegion(e.target.value)}
                >
                  <option value="">{tLocale(locale, "v2.ui.8fb6c900", "All Strategic Regions")}</option>
                  {filterCatalog.strategicRegions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label} ({opt.count})
                    </option>
                  ))}
                </select>
              </div>

              <div className="v2-culture-filter-field">
                <label htmlFor="cultureReligionSelect">
                  {t("board.culture.defaultReligion", "Default Religion")}
                </label>
                <select
                  id="cultureReligionSelect"
                  className="v2-region-select"
                  value={religionFilter}
                  onChange={(e) => setReligionFilter(e.target.value)}
                >
                  <option value="">{tLocale(locale, "v2.ui.67b8f5a2", "All Religions")}</option>
                  {filterCatalog.religions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label} ({opt.count})
                    </option>
                  ))}
                </select>
              </div>

              <div className="v2-culture-filter-field">
                <label htmlFor="cultureConsumptionSelect">
                  {t("board.culture.section.consumption", "Consumption")}
                </label>
                <select
                  id="cultureConsumptionSelect"
                  className="v2-region-select"
                  value={consumption}
                  onChange={(e) => handleConsumptionChange(e.target.value as CultureConsumptionFilter)}
                >
                  <option value="">{tLocale(locale, "board.culture.any", "Any")}</option>
                  <option value="obsession">{t("board.culture.obsessions", "Obsession")}</option>
                  {hasStartingObsessionsInDataset ? (
                    <option value="starting_obsession">
                      {t("board.culture.startingObsessions", "1836 Additional Obsession")}
                    </option>
                  ) : null}
                  <option value="taboo">{t("board.culture.taboos", "Taboo")}</option>
                </select>
              </div>

              <div className="v2-culture-filter-field">
                <label htmlFor="cultureGoodSelect">
                  {consumption === "taboo"
                    ? tLocale(locale, "v2.ui.27c773e9", "Taboo Good")
                    : consumption === "starting_obsession"
                      ? tLocale(locale, "v2.ui.69527c62", "1836 Obsession Good")
                      : consumption === "obsession"
                        ? tLocale(locale, "v2.ui.8e9fc8d6", "Obsession Good")
                        : tLocale(locale, "v2.ui.fbb4a55e", "Specific Good")}
                </label>
                <select
                  id="cultureGoodSelect"
                  className="v2-region-select"
                  disabled={!consumption}
                  value={consumption ? goodFilter : ""}
                  onChange={(e) => setGoodFilter(e.target.value)}
                >
                  <option value="">
                    {!consumption
                      ? tLocale(locale, "v2.ui.d78c5c43", "Select obsession or taboo first")
                      : tLocale(locale, "v2.ui.b894092b", "All Matching Goods")}
                  </option>
                  {activeConsumptionGoods.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label} ({opt.count})
                    </option>
                  ))}
                </select>
              </div>

              {hasModChangesInDataset ? (
                <div className="v2-culture-filter-field">
                  <label htmlFor="cultureVcSelect">
                    {tLocale(locale, "v2.ui.90fe6c9b", "Mod Changes")}
                  </label>
                  <select
                    id="cultureVcSelect"
                    className="v2-region-select"
                    value={vcChange}
                    onChange={(e) => setVcChange(e.target.value as CultureVcFilter)}
                  >
                    <option value="">{tLocale(locale, "ui.all", "All")}</option>
                    <option value="changed">{tLocale(locale, "v2.ui.0c1c52bd", "Added or Adjusted")}</option>
                    <option value="added">{tLocale(locale, "board.company.diffAdded", "Added")}</option>
                    <option value="adjusted">{tLocale(locale, "v2.ui.064b1dc6", "Adjusted")}</option>
                  </select>
                </div>
              ) : null}
            </div>

            {/* Side-by-side Heritage & Language Trees (keeps filter panel compact within 1/3 viewport) */}
            <div className="v2-culture-trees-grid">
            {/* Heritage Group / Heritage 3-color Tree */}
            <div className="v2-culture-trait-tree-section">
              <div className="v2-culture-trait-tree-head">
                <span>
                  {t("board.culture.filter.heritage", "Heritage Groups & Heritages")}
                </span>
                {heritageGroups.size + heritages.size > 0 ? (
                  <button
                    type="button"
                    className="v2-link-btn"
                    onClick={() => {
                      setHeritageGroups(new Set());
                      setHeritages(new Set());
                    }}
                  >
                    {tLocale(locale, "v2.ui.200f058c", "Clear Heritage")}
                  </button>
                ) : null}
              </div>
              <div className="v2-culture-trait-tree">
                {filterCatalog.heritageTree.map((grp) => (
                  <div key={grp.key} className="v2-culture-trait-group-row">
                    <div className="v2-culture-trait-parent">
                      <button
                        type="button"
                        className={`v2-culture-trait-pill is-compact is-country-heritage-group v2-culture-trait-btn is-group-root ${
                          heritageGroups.has(grp.key) ? "is-active" : ""
                        }`}
                        aria-pressed={heritageGroups.has(grp.key)}
                        onClick={() => setHeritageGroups((prev) => toggleSetValue(prev, grp.key))}
                      >
                        {grp.label} ({grp.count})
                      </button>
                    </div>
                    {grp.children.length > 0 ? (
                      <div className="v2-culture-trait-children">
                        {grp.children.map((ch) => (
                          <button
                            key={ch.key}
                            type="button"
                            className={`v2-culture-trait-pill is-compact is-country-heritage v2-culture-trait-btn ${
                              heritages.has(ch.key) ? "is-active" : ""
                            }`}
                            aria-pressed={heritages.has(ch.key)}
                            onClick={() => setHeritages((prev) => toggleSetValue(prev, ch.key))}
                          >
                            {ch.label} ({ch.count})
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>

            {/* Language Group / Language 3-color Tree */}
            <div className="v2-culture-trait-tree-section">
              <div className="v2-culture-trait-tree-head">
                <span>
                  {t("board.culture.filter.language", "Language Groups & Languages")}
                </span>
                {languageGroups.size + languages.size > 0 ? (
                  <button
                    type="button"
                    className="v2-link-btn"
                    onClick={() => {
                      setLanguageGroups(new Set());
                      setLanguages(new Set());
                    }}
                  >
                    {tLocale(locale, "v2.ui.ed9a24d9", "Clear Language")}
                  </button>
                ) : null}
              </div>
              <div className="v2-culture-trait-tree">
                {filterCatalog.languageTree.map((grp) => (
                  <div key={grp.key} className="v2-culture-trait-group-row">
                    <div className="v2-culture-trait-parent">
                      <button
                        type="button"
                        className={`v2-culture-trait-pill is-compact is-country-language-group v2-culture-trait-btn is-group-root ${
                          languageGroups.has(grp.key) ? "is-active" : ""
                        }`}
                        aria-pressed={languageGroups.has(grp.key)}
                        onClick={() => setLanguageGroups((prev) => toggleSetValue(prev, grp.key))}
                      >
                        {grp.label} ({grp.count})
                      </button>
                    </div>
                    {grp.children.length > 0 ? (
                      <div className="v2-culture-trait-children">
                        {grp.children.map((ch) => (
                          <button
                            key={ch.key}
                            type="button"
                            className={`v2-culture-trait-pill is-compact is-country-language v2-culture-trait-btn ${
                              languages.has(ch.key) ? "is-active" : ""
                            }`}
                            aria-pressed={languages.has(ch.key)}
                            onClick={() => setLanguages((prev) => toggleSetValue(prev, ch.key))}
                          >
                            {ch.label} ({ch.count})
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
            </div>

            {/* Optional Traditions filter placed below Heritage & Language trees (not all cultures have traditions) */}
            {filterCatalog.traditions.length > 0 ? (
              <div className="v2-culture-tradition-row">
                <div className="v2-culture-trait-tree-head">
                  <span>
                    {t("board.culture.filter.tradition", "Tradition (Optional Trait)")}
                  </span>
                  {tradition ? (
                    <button
                      type="button"
                      className="v2-link-btn"
                      onClick={() => setTradition("")}
                    >
                      {tLocale(locale, "v2.ui.f62eb5af", "Clear Tradition")}
                    </button>
                  ) : null}
                </div>
                <div className="v2-pill-flow">
                  {filterCatalog.traditions.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      className={`v2-culture-trait-pill is-compact is-country-tradition v2-culture-trait-btn ${
                        tradition === opt.key ? "is-active" : ""
                      }`}
                      aria-pressed={tradition === opt.key}
                      onClick={() => setTradition((prev) => (prev === opt.key ? "" : opt.key))}
                    >
                      {opt.label} ({opt.count})
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Main Split Workspace: Left Pure-Vector Map + Right Culture List */}
      <div className={`v2-culture-split ${showSplitMap && manifest.modules.showMap ? "" : "is-list-only"}`}>
        {showSplitMap && manifest.modules.showMap ? (
          <aside className="v2-culture-map-pane" aria-label={tLocale(locale, "v2.ui.d0c00a2b", "Culture Homeland Map")}>
            <div className="v2-culture-map-bar">
              {selectedCulture && !(selectedExcludedByFilter && effectiveMapLayerMode === "cultureFilter") ? (
                <>
                  <span className="v2-culture-map-selected">
                    {isPreviewFallback ? (
                      <span className="v2-tag">{tLocale(locale, "v2.ui.bec3a1ac", "Preview")}</span>
                    ) : null}
                    <span
                      className="v2-color-swatch"
                      style={{ backgroundColor: getCultureColorHex(selectedCulture) }}
                      aria-hidden="true"
                    />
                    <strong>{entityText(i18n, selectedCulture, "name", selectedCulture.key)}</strong>
                    <span className="v2-muted v2-num">
                      {tLocale(locale, "v2.ui.11f27801", "{v0} homeland states", { v0: selectedHomelandStateKeys.length })}
                    </span>
                  </span>
                  <div className="v2-culture-map-actions">
                    <button
                      type="button"
                      className="v2-btn-secondary"
                      onClick={() => navigate(`/culture/${encodeURIComponent(selectedCulture.key)}`)}
                    >
                      <span>{tLocale(locale, "v2.ui.c72e7afc", "Open Detail")}</span>
                      <LucideIcon name="arrow-right" size={14} />
                    </button>
                    {selectedKey ? (
                      <button
                        type="button"
                        className="v2-link-btn"
                        onClick={() => setSelectedKey("")}
                      >
                        {tLocale(locale, "v2.ui.4195a5a7", "Clear")}
                      </button>
                    ) : null}
                  </div>
                </>
              ) : selectedExcludedByFilter && selectedCulture ? (
                <>
                  <span className="v2-culture-map-selected">
                    <span className="v2-muted">
                      {tLocale(locale, "v2.ui.addc1083", "Filtered homelands ({v0}) · Selected \"{v1}\" hidden by filters", { v0: filteredCultures.length, v1: entityText(i18n, selectedCulture, "name", selectedCulture.key) })}
                    </span>
                  </span>
                  <div className="v2-culture-map-actions">
                    <button
                      type="button"
                      className="v2-btn-secondary"
                      onClick={() => {
                        const target = selectedCulture.key;
                        clearAllFilters();
                        pendingScrollKeyRef.current = target;
                        setSelectedKey(target);
                        setMapLayerMode("culture");
                      }}
                    >
                      <LucideIcon name="locate-fixed" size={13} />
                      <span>{tLocale(locale, "v2.ui.0994f565", "Show in List")}</span>
                    </button>
                    <button
                      type="button"
                      className="v2-link-btn"
                      onClick={() => setSelectedKey("")}
                    >
                      {tLocale(locale, "v2.ui.4195a5a7", "Clear")}
                    </button>
                  </div>
                </>
              ) : (
                <span className="v2-muted">
                  {tLocale(locale, "v2.ui.0f3a3fb9", "Select a culture card to highlight homelands and 5-tier cultural affinity on the map.")}
                </span>
              )}
            </div>

            <InteractiveMapCanvas
              mapData={mapData}
              vectorTopology={vectorTopology}
              mapLoading={mapLoading}
              stateRegions={stateRegions}
              strategicRegions={strategicRegions}
              countries={countries}
              culturesByKey={byCulture}
              buildingsByKey={byBuilding}
              vanillaBaseline={null}
              hasVanillaBaseline={false}
              availableResourceKeys={[]}
              availableTraits={[]}
              allowedLayerModes={CULTURE_MAP_ALLOWED_LAYERS}
              hideBoxSelect
              hideOwnerDropdown
              visibleStateKeys={null}
              selectedStateKeys={selectedHomelandStateSet}
              onToggleSelectState={handleMapToggleState}
              onBoxSelectStates={() => undefined}
              onOpenStateDetail={handleMapOpenState}
              layerMode={effectiveMapLayerMode}
              onLayerModeChange={setMapLayerMode}
              layerResourceKey=""
              onLayerResourceKeyChange={() => undefined}
              layerTraitKey=""
              onLayerTraitKeyChange={() => undefined}
              selectedCulture={selectedCulture}
              matchingCultureKeys={matchingCultureKeys}
              incorporationCultureKeys={selectedCulture ? [selectedCulture.key] : []}
              focusStateKeys={focusStateKeys}
            />
          </aside>
        ) : null}

        <section ref={listPaneRef} className="v2-culture-list-pane" aria-label={tLocale(locale, "v2.ui.a6b66e8e", "Culture List")}>
          {loadingBase && cultures.length === 0 ? (
            <div className="v2-card">
              <p className="v2-muted" style={{ margin: 0 }}>
                {tLocale(locale, "v2.ui.be065f29", "Loading cultures…")}
              </p>
            </div>
          ) : filteredCultures.length === 0 ? (
            <div className="v2-card">
              <p className="v2-muted" style={{ margin: 0 }}>
                {t("board.culture.empty", "No matching cultures.")}
              </p>
            </div>
          ) : (
            <>
              <div
                className={`v2-culture-card-grid ${
                  showSplitMap && manifest.modules.showMap ? "is-split-column" : ""
                }`}
              >
                {visibleCultures.map((culture) => {
                  const name = entityText(i18n, culture, "name", culture.key);
                  const colorHex = getCultureColorHex(culture);
                  const traditions = getCultureTraditionRefs(culture);
                  const homelandCount = (culture.homeland_state_regions || []).length;
                  const countryCount = (culture.related_countries || []).length;
                  const religionKey = getCultureReligionKey(culture);
                  const religionRec = religionKey ? byReligion.get(religionKey) : null;
                  const religionIcon = getReligionIconUrl(religionRec, route.siteId);
                  const religionLabel = religionRec
                    ? getReligionDisplayName(religionRec, i18n)
                    : religionKey
                      ? getReligionDisplayName({ key: religionKey }, i18n)
                      : "";
                  const obsKeys = getCultureObsessionKeys(culture);
                  const startObsKeys = (culture.starting_obsessions || []).map((o) => o.key).filter(Boolean);
                  const tabooKeys = getCultureTabooKeys(culture);
                  const srNames = (culture.homeland_strategic_regions || [])
                    .map((sr) => entityText(i18n, byStrategicRegion.get(sr.key) || sr, "name", sr.key))
                    .filter(Boolean);
                  const isSelected = selectedKey === culture.key;
                  const mc = route.siteId !== "vic3" ? normalizeModChange(culture, route.siteId) : null;

                  return (
                    <article
                      key={culture.key}
                      data-culture-key={culture.key}
                      className={`v2-culture-row ${isSelected ? "is-selected" : ""}`}
                      style={{ ["--culture-color" as string]: colorHex }}
                      onClick={() => {
                        setSelectedKey((prev) => (prev === culture.key ? "" : culture.key));
                        setMapLayerMode("culture");
                      }}
                      onDoubleClick={() => navigate(`/culture/${encodeURIComponent(culture.key)}`)}
                    >
                      <div className="v2-culture-row-head">
                        <div className="v2-culture-row-title-block">
                          <div className="v2-culture-row-title-line">
                            <span className="v2-culture-row-name">{name}</span>
                            <span className="v2-culture-row-key">{culture.key}</span>
                            {mc ? (
                              <span className="v2-tag is-accent">
                                {mc.source} {mc.kind === "added" ? (tLocale(locale, "v2.ui.7bbf0212", "New")) : (tLocale(locale, "v2.ui.e52b72c2", "Adj"))}
                              </span>
                            ) : null}
                          </div>
                          <div className="v2-culture-row-stats">
                            <span className="v2-culture-row-stat">
                              {t("board.culture.startingPopulation", "Pop")}:{" "}
                              <strong>
                                {culture.starting_population != null
                                  ? formatNumber(Number(culture.starting_population), locale, 0)
                                  : "—"}
                              </strong>
                            </span>
                            <span className="v2-culture-row-stat">
                              {tLocale(locale, "v2.ui.f854c64e", "Homelands")}: <strong>{homelandCount}</strong>
                            </span>
                            <span className="v2-culture-row-stat">
                              {tLocale(locale, "v2.ui.1d96608b", "Countries")}: <strong>{countryCount}</strong>
                            </span>
                            {religionLabel ? (
                              <span className="v2-mini-rel-chip" title={religionLabel}>
                                {religionIcon ? (
                                  <img
                                    src={religionIcon}
                                    alt=""
                                    loading="lazy"
                                    onError={(e) => {
                                      e.currentTarget.style.display = "none";
                                    }}
                                  />
                                ) : null}
                                <span>{religionLabel}</span>
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <button
                          type="button"
                          className="v2-culture-detail-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/culture/${encodeURIComponent(culture.key)}`);
                          }}
                          aria-label={t("ui.openDetail", "Open Detail")}
                        >
                          <span>{tLocale(locale, "v2.ui.7399aee3", "Detail")}</span>
                          <LucideIcon name="arrow-right" size={13} />
                        </button>
                      </div>

                      <div className="v2-culture-row-pills">
                        {culture.heritage_group ? (
                          <span className="v2-culture-trait-pill is-compact is-country-heritage-group">
                            {entityText(i18n, culture.heritage_group, "name", culture.heritage_group.key)}
                          </span>
                        ) : null}
                        {culture.heritage ? (
                          <span className="v2-culture-trait-pill is-compact is-country-heritage">
                            {entityText(i18n, culture.heritage, "name", culture.heritage.key)}
                          </span>
                        ) : null}
                        {culture.language_group ? (
                          <span className="v2-culture-trait-pill is-compact is-country-language-group">
                            {entityText(i18n, culture.language_group, "name", culture.language_group.key)}
                          </span>
                        ) : null}
                        {culture.language ? (
                          <span className="v2-culture-trait-pill is-compact is-country-language">
                            {entityText(i18n, culture.language, "name", culture.language.key)}
                          </span>
                        ) : null}
                        {traditions.map((tr) => (
                          <span key={tr.key} className="v2-culture-trait-pill is-compact is-country-tradition">
                            {entityText(i18n, tr, "name", tr.key)}
                          </span>
                        ))}
                        {obsKeys.map((gk) => {
                          const g = byGood.get(gk);
                          const gName = g ? entityText(i18n, g, "name", gk) : i18n.dataMessages[`goods:${gk}.name`] || gk;
                          return (
                            <span
                              key={`obs:${gk}`}
                              className="v2-mini-good-chip is-obsession"
                              title={`${t("board.culture.obsessions", "Obsession")}: ${gName}`}
                            >
                              <img
                                src={entityIconUrl(g?.icon, "goods", gk)}
                                alt=""
                                loading="lazy"
                                onError={(e) => {
                                  e.currentTarget.style.display = "none";
                                }}
                              />
                              <span>{gName}</span>
                            </span>
                          );
                        })}
                        {startObsKeys.map((gk) => {
                          const g = byGood.get(gk);
                          const gName = g ? entityText(i18n, g, "name", gk) : i18n.dataMessages[`goods:${gk}.name`] || gk;
                          return (
                            <span
                              key={`sobs:${gk}`}
                              className="v2-mini-good-chip is-starting-obsession"
                              title={`${t("board.culture.startingObsessions", "1836 Obsession")}: ${gName}`}
                            >
                              <img
                                src={entityIconUrl(g?.icon, "goods", gk)}
                                alt=""
                                loading="lazy"
                                onError={(e) => {
                                  e.currentTarget.style.display = "none";
                                }}
                              />
                              <span>1836 {gName}</span>
                            </span>
                          );
                        })}
                        {tabooKeys.map((gk) => {
                          const g = byGood.get(gk);
                          const gName = g ? entityText(i18n, g, "name", gk) : i18n.dataMessages[`goods:${gk}.name`] || gk;
                          return (
                            <span
                              key={`tab:${gk}`}
                              className="v2-mini-good-chip is-taboo"
                              title={`${t("board.culture.taboos", "Taboo")}: ${gName}`}
                            >
                              <img
                                src={entityIconUrl(g?.icon, "goods", gk)}
                                alt=""
                                loading="lazy"
                                onError={(e) => {
                                  e.currentTarget.style.display = "none";
                                }}
                              />
                              <span>{tLocale(locale, "v2.ui.c58bf577", "Taboo: {v0}", { v0: gName })}</span>
                            </span>
                          );
                        })}
                      </div>

                      {srNames.length > 0 ? (
                        <div className="v2-culture-row-regions">
                          <span className="v2-culture-row-regions-label">
                            {tLocale(locale, "v2.ui.692e4a24", "Homelands: ")}
                          </span>
                          {srNames.join(tLocale(locale, "ui.listSeparator", ", "))}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>

              {filteredCultures.length > visibleLimit ? (
                <div className="v2-country-pagination">
                  <button
                    type="button"
                    className="v2-btn-secondary"
                    onClick={() => setVisibleLimit((n) => n + PAGE_BATCH_SIZE)}
                  >
                    {tLocale(locale, "v2.ui.a8ccff4b", "Load More ({v0} / {v1})", { v0: visibleLimit, v1: filteredCultures.length })}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
