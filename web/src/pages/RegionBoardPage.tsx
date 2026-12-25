import { isChineseLocale } from "@/core/locales-config";
import { useEffect, useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { InteractiveMapCanvas } from "@/components/InteractiveMapCanvas";
import { LucideIcon } from "@/components/LucideIcon";
import { RegionSelectionPanel } from "@/components/region/RegionSelectionPanel";
import { RegionTraitFilterDrawer } from "@/components/region/RegionTraitFilterDrawer";
import { StateRegionDetailView } from "@/components/region/StateRegionDetailView";
import { StateTraitDetailBlock } from "@/components/StateTraitTooltipBody";
import { SaveIncorporationPresetBar } from "@/components/save/SaveToolBars";
import { useApp } from "@/core/app-context";
import { loadMapData, loadVanillaRegionsBaseline, loadVectorMapTopology } from "@/core/data-loader";
import { getCountryDisplayName } from "@/core/domain/country-engine";
import {
  collectCountryCandidateCultures,
  evaluateStateIncorporation,
  formatIncorporationShortLabel,
  type IncorporationEvaluation,
} from "@/core/domain/incorporation-engine";
import {
  aggregateStates,
  compareStateResourcesWithBaseline,
  getResourceAmount,
  getStateMapiBonus,
  getStateTraitRecords,
  isSeaStrategicRegion,
  matchesRegionFilter,
  summarizeStateResources,
} from "@/core/domain/region-resource-engine";
import {
  buildTraitSearchText,
  countStatesPerTrait,
  formatTraitExcelSummary,
  getTraitSubtypeKeys,
  hasActiveTraitSelection,
  STATE_TRAIT_SUBTYPES,
  traitHasSubtype,
  traitMatchesCriteria,
} from "@/core/domain/state-trait-engine";
import { downloadXlsxWorkbook, type XlsxCellValue } from "@/core/export/xlsx-exporter";
import { entityText, formatNumber, localizedCompare, tLocale, pickBilingualText } from "@/core/i18n";
import {
  buildingIconUrlByKey,
  collectSeaStateKeys,
  getResourceDisplayName,
  stateTraitIconUrl,
  type MapLayerMode,
} from "@/core/map/map-layers";
import { siteDisplayTitle } from "@/core/site-manifest";
import { useSitePreferences } from "@/core/site-preferences";
import { trackMapLayer } from "@/core/telemetry";
import type {
  MapDataPayload,
  StateRegionRecord,
  StateTraitRecord,
  VanillaRegionBaselineEntry,
  VectorMapTopology,
} from "@/core/types";
import "@/styles/region-map.css";

type SortMode =
  | "population"
  | "name"
  | "arable"
  | "mapi"
  | "incorporation"
  | (string & {});

type SortDir = "desc" | "asc";

type BaseColumnId =
  | "strategicRegion"
  | "startingOwners"
  | "population"
  | "arable"
  | "mapi"
  | "incorporation"
  | "keyResources"
  | "traits"
  | "homelands";

type IncorporationFilterMode = "all" | "incorporated" | "le2" | "le5" | "le10" | "le15" | "y25";

const COLUMN_STORAGE_KEY = "vicdata.region.tableColumns.v1";
const MAP_VISIBLE_STORAGE_KEY = "vicdata.region.mapVisible.v1";

const DEFAULT_BASE_COLUMNS: BaseColumnId[] = [
  "strategicRegion",
  "startingOwners",
  "population",
  "arable",
  "keyResources",
  "traits",
];

function loadSavedColumns(): { baseCols: BaseColumnId[]; resourceCols: string[] } {
  if (typeof window === "undefined") {
    return { baseCols: DEFAULT_BASE_COLUMNS, resourceCols: [] };
  }
  try {
    const raw = window.localStorage.getItem(COLUMN_STORAGE_KEY);
    if (!raw) return { baseCols: DEFAULT_BASE_COLUMNS, resourceCols: [] };
    const parsed = JSON.parse(raw) as { baseCols?: unknown; resourceCols?: unknown };
    const VALID_BASE = new Set<string>([
      "strategicRegion",
      "startingOwners",
      "population",
      "arable",
      "mapi",
      "incorporation",
      "keyResources",
      "traits",
      "homelands",
    ]);
    let baseCols: BaseColumnId[] = DEFAULT_BASE_COLUMNS;
    if (Array.isArray(parsed.baseCols)) {
      const migrated: BaseColumnId[] = [];
      for (const item of parsed.baseCols) {
        if (item === "strategicOwner") {
          if (!migrated.includes("strategicRegion")) migrated.push("strategicRegion");
          if (!migrated.includes("startingOwners")) migrated.push("startingOwners");
        } else if (typeof item === "string" && VALID_BASE.has(item)) {
          const col = item as BaseColumnId;
          if (!migrated.includes(col)) migrated.push(col);
        }
      }
      baseCols = migrated;
    }
    const resourceCols = Array.isArray(parsed.resourceCols)
      ? parsed.resourceCols.filter((c): c is string => typeof c === "string")
      : [];
    return { baseCols, resourceCols };
  } catch {
    return { baseCols: DEFAULT_BASE_COLUMNS, resourceCols: [] };
  }
}

const PREFERRED_RESOURCE_ORDER = [
  "building_coal_mine",
  "building_iron_mine",
  "building_lead_mine",
  "building_sulfur_mine",
  "building_copper_mine",
  "building_oil_rig",
  "building_rubber_plantation",
  "building_gold_field",
  "building_gold_mine",
  "building_logging_camp",
  "building_fishing_wharf",
  "building_whaling_station",
];

export function RegionBoardPage() {
  const { route, manifest, locale, version, dataset, i18n, ensureChunks, navigate, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const hasVanillaBaseline = Boolean(manifest.data.hasVanillaBaseline);

  // Parse sub-route: /state-region/:key vs /region
  const detailStateKey = useMemo(() => {
    if (route.routePath.startsWith("/state-region/")) {
      return decodeURIComponent(route.routePath.slice("/state-region/".length)).trim();
    }
    return "";
  }, [route.routePath]);

  const { prefs: sitePrefs } = useSitePreferences();
  const isIncorporationRoute = route.routePath === "/culture/incorporation";
  const routeStrategicKey = useMemo(() => {
    if (route.routePath.startsWith("/strategic-region/")) {
      return decodeURIComponent(route.routePath.slice("/strategic-region/".length)).trim();
    }
    return "";
  }, [route.routePath]);
  const initialSrParam = route.query.get("sr") || routeStrategicKey || "";
  const initialOwnerParam = (route.query.get("owner") || "").trim().toUpperCase();
  const focusParam = route.query.get("focus") || "";
  const initialStatesParam = (route.query.get("states") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const initialTraitParam = (route.query.get("trait") || "").trim();
  const initialTagParam = (route.query.get("tag") || "").trim().toUpperCase();
  const parseCsvParam = (raw: string | null): string[] =>
    (raw || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  const initialCulturesParam = parseCsvParam(route.query.get("cultures"));
  const VALID_LAYER_MODES = new Set<MapLayerMode>([
    "strategic",
    "resource",
    "mapi",
    "terrain",
    "trait",
    "owner",
    "incorporation",
    "delta",
  ]);
  const initialLayerParam = (route.query.get("layer") || "").trim() as MapLayerMode;
  const initialResList = parseCsvParam(route.query.get("res"));
  const initialTraitList = parseCsvParam(route.query.get("trait"));
  const initialTsubList = parseCsvParam(route.query.get("tsub"));
  const initialTdimList = parseCsvParam(route.query.get("tdim"));
  const initialMapiParam = route.query.get("mapi") === "1";
  const initialLogicParam: "AND" | "OR" =
    route.query.get("logic")?.toUpperCase() === "OR" ? "OR" : "AND";

  const [chunksLoading, setChunksLoading] = useState(true);
  const [mapData, setMapData] = useState<MapDataPayload | null>(null);
  const [vectorTopology, setVectorTopology] = useState<VectorMapTopology | null>(null);
  const [mapLoading, setMapLoading] = useState(false);
  const [vanillaBaseline, setVanillaBaseline] = useState<Record<
    string,
    VanillaRegionBaselineEntry
  > | null>(null);

  // Filter state (multi-condition AND/OR; initialized from shareable URL query; never hijacks sort)
  const [searchQuery, setSearchQuery] = useState("");
  const [strategicFilter, setStrategicFilter] = useState(initialSrParam);

  useEffect(() => {
    if (routeStrategicKey) {
      setStrategicFilter(routeStrategicKey);
    }
  }, [routeStrategicKey]);
  const [ownerFilter, setOwnerFilter] = useState(initialOwnerParam);
  const [selectedResourceFilters, setSelectedResourceFilters] = useState<string[]>(initialResList);
  const [selectedTraitFilters, setSelectedTraitFilters] = useState<string[]>(initialTraitList);
  const [selectedTraitCategories, setSelectedTraitCategories] = useState<string[]>([]);
  const [selectedTraitSubtypes, setSelectedTraitSubtypes] = useState<string[]>(initialTsubList);
  const [selectedTraitDimensions, setSelectedTraitDimensions] = useState<string[]>(initialTdimList);
  const [onlyMapi, setOnlyMapi] = useState(initialMapiParam);
  const [filterLogic, setFilterLogic] = useState<"AND" | "OR">(initialLogicParam);
  const [sortBy, setSortBy] = useState<SortMode>("population");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [traitSearch, setTraitSearch] = useState("");
  const [traitPickerTab, setTraitPickerTab] = useState<string>("sub_mapi");
  const [visibleRowLimit, setVisibleRowLimit] = useState(60);
  const traitDrawerRef = useRef<HTMLDivElement | null>(null);

  // Customizable table columns (persisted in localStorage)
  const initialCols = useMemo(() => loadSavedColumns(), []);
  const [visibleBaseCols, setVisibleBaseCols] = useState<BaseColumnId[]>(initialCols.baseCols);
  const [visibleResourceCols, setVisibleResourceCols] = useState<string[]>(initialCols.resourceCols);
  const [colPickerOpen, setColPickerOpen] = useState(false);
  const colPickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        COLUMN_STORAGE_KEY,
        JSON.stringify({ baseCols: visibleBaseCols, resourceCols: visibleResourceCols }),
      );
    } catch {
      // Ignore storage errors
    }
  }, [visibleBaseCols, visibleResourceCols]);

  useEffect(() => {
    if (!colPickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (colPickerRef.current && !colPickerRef.current.contains(e.target as Node)) {
        setColPickerOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setColPickerOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [colPickerOpen]);

  const toggleBaseCol = (colId: BaseColumnId) => {
    setVisibleBaseCols((prev) =>
      prev.includes(colId) ? prev.filter((c) => c !== colId) : [...prev, colId],
    );
  };

  const toggleResourceCol = (rKey: string) => {
    setVisibleResourceCols((prev) =>
      prev.includes(rKey) ? prev.filter((k) => k !== rKey) : [...prev, rKey],
    );
  };

  const resetColumns = () => {
    setVisibleBaseCols(DEFAULT_BASE_COLUMNS);
    setVisibleResourceCols([]);
  };

  // Map layer state (restored from URL ?layer= when present)
  const [layerMode, setLayerMode] = useState<MapLayerMode>(() => {
    if (isIncorporationRoute) return "incorporation";
    if (
      initialLayerParam &&
      VALID_LAYER_MODES.has(initialLayerParam) &&
      (initialLayerParam !== "delta" || hasVanillaBaseline)
    ) {
      return initialLayerParam;
    }
    if (initialTraitList.length > 0 || initialTsubList.length > 0 || initialTdimList.length > 0) {
      return "trait";
    }
    return "owner";
  });
  const [layerResourceKey, setLayerResourceKey] = useState<string>(
    () => initialResList[0] || "building_coal_mine",
  );
  const [layerTraitKey, setLayerTraitKey] = useState<string>(
    () => initialTraitList[0] || "__any_trait",
  );
  /** Toggle to annotate per-resource numbers with vanilla baseline delta (e.g. `153 (+133)`) */
  const [showVanillaDelta, setShowVanillaDelta] = useState<boolean>(hasVanillaBaseline);

  // Incorporation calculator state (linked with /culture/incorporation & region board)
  const [incPanelOpen, setIncPanelOpen] = useState<boolean>(
    isIncorporationRoute || Boolean(initialTagParam) || initialCulturesParam.length > 0,
  );
  const [incTargetTag, setIncTargetTag] = useState<string>(initialTagParam);
  const [incCultureKeys, setIncCultureKeys] = useState<string[]>(initialCulturesParam);
  const [incCultureSearch, setIncCultureSearch] = useState<string>("");
  const [incFilter, setIncFilter] = useState<IncorporationFilterMode>("all");
  const [excelFeedback, setExcelFeedback] = useState<boolean>(false);
  const [selectedExcelFeedback, setSelectedExcelFeedback] = useState<boolean>(false);
  const [mapVisible, setMapVisible] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    try {
      const saved = window.localStorage.getItem(MAP_VISIBLE_STORAGE_KEY);
      return saved === null ? true : saved !== "0";
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(MAP_VISIBLE_STORAGE_KEY, mapVisible ? "1" : "0");
    } catch {
      // Ignore storage errors
    }
  }, [mapVisible]);

  // Multi-select states for aggregate bill panel (also supports ?states=KEY1,KEY2 from /region/statistics)
  const [selectedStates, setSelectedStates] = useState<Set<string>>(() => {
    if (initialStatesParam.length > 0) return new Set(initialStatesParam);
    return focusParam ? new Set([focusParam]) : new Set();
  });

  useEffect(() => {
    if (
      initialStatesParam.length > 0 ||
      (initialLayerParam === "resource" && initialResList.length > 0)
    ) {
      setMapVisible(true);
    }
  }, []);
  const [plannerToast, setPlannerToast] = useState("");

  // Sync incorporation route entrance & URL query parameters (?tag=... / ?cultures=...)
  const routeCulturesQuery = route.query.get("cultures") || "";
  const routeTagQuery = (route.query.get("tag") || "").trim().toUpperCase();
  useEffect(() => {
    if (isIncorporationRoute) {
      setIncPanelOpen(true);
      setLayerMode("incorporation");
      setVisibleBaseCols((prev) =>
        prev.includes("incorporation") ? prev : [...prev, "incorporation"],
      );
      const parsedCultures = parseCsvParam(routeCulturesQuery);
      if (parsedCultures.length > 0 && !routeTagQuery) {
        setIncTargetTag("");
        setIncCultureKeys(parsedCultures);
      } else if (routeTagQuery) {
        setIncTargetTag(routeTagQuery);
      }
    }
  }, [isIncorporationRoute, routeCulturesQuery, routeTagQuery]);

  // Reset filters & sync default layer cleanly when switching databases (skip initial mount to preserve shareable URL params)
  const prevSiteIdRef = useRef(manifest.id);
  useEffect(() => {
    if (prevSiteIdRef.current === manifest.id) return;
    prevSiteIdRef.current = manifest.id;
    setSearchQuery("");
    setStrategicFilter(initialSrParam);
    setOwnerFilter(initialOwnerParam);
    setSelectedResourceFilters([]);
    setSelectedTraitFilters(initialTraitParam ? [initialTraitParam] : []);
    setSelectedTraitCategories([]);
    setSelectedTraitSubtypes([]);
    setSelectedTraitDimensions([]);
    setLayerTraitKey("__any_trait");
    setOnlyMapi(false);
    setSelectedStates(focusParam ? new Set([focusParam]) : new Set());
    setShowVanillaDelta(hasVanillaBaseline);
    if (isIncorporationRoute) {
      setLayerMode("incorporation");
    } else if (initialTraitParam) {
      setLayerMode("trait");
    } else {
      setLayerMode("owner");
      setLayerResourceKey("building_coal_mine");
    }
  }, [hasVanillaBaseline, manifest.id]);

  // Silently sync shareable filter & layer state into URL query via replaceState (zero extra history entries)
  useEffect(() => {
    if (detailStateKey || isIncorporationRoute || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const setOrDel = (k: string, val: string) => {
      if (val) params.set(k, val);
      else params.delete(k);
    };
    const defaultLayer: MapLayerMode = "owner";
    setOrDel("layer", layerMode !== defaultLayer ? layerMode : "");
    setOrDel("sr", strategicFilter);
    setOrDel("owner", ownerFilter);
    setOrDel("res", selectedResourceFilters.join(","));
    setOrDel("trait", selectedTraitFilters.join(","));
    setOrDel("tsub", selectedTraitSubtypes.join(","));
    setOrDel("tdim", selectedTraitDimensions.join(","));
    setOrDel("mapi", onlyMapi ? "1" : "");
    setOrDel("logic", filterLogic === "OR" ? "OR" : "");

    const qs = params.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
    const curUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== curUrl) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, [
    detailStateKey,
    isIncorporationRoute,
    hasVanillaBaseline,
    layerMode,
    strategicFilter,
    ownerFilter,
    selectedResourceFilters,
    selectedTraitFilters,
    selectedTraitSubtypes,
    selectedTraitDimensions,
    onlyMapi,
    filterLogic,
  ]);

  // Clear language-specific search text when switching zh <-> en to prevent zero-result carryover
  useEffect(() => {
    setSearchQuery("");
    setTraitSearch("");
  }, [locale]);

  // Track map layer & resource/trait sub-key changes stabilized >= 800ms (ignores pan/zoom, locale & site switches)
  const mapTelemetrySubKey =
    layerMode === "resource" || layerMode === "delta"
      ? layerResourceKey
      : layerMode === "trait"
        ? selectedTraitFilters[0] || layerTraitKey
        : "";
  const mapLocaleRef = useRef(locale);
  mapLocaleRef.current = locale;
  const prevMapSiteRef = useRef(manifest.id);
  const prevMapLayerSigRef = useRef<string | null>(null);
  useEffect(() => {
    if (!mapVisible || detailStateKey) return;
    const sig = `${layerMode}|${mapTelemetrySubKey}`;
    if (prevMapSiteRef.current !== manifest.id) {
      prevMapSiteRef.current = manifest.id;
      prevMapLayerSigRef.current = sig;
      return;
    }
    if (prevMapLayerSigRef.current === null) {
      prevMapLayerSigRef.current = sig;
      return;
    }
    if (prevMapLayerSigRef.current === sig) return;
    const activeSiteId = manifest.id;
    const timer = window.setTimeout(() => {
      prevMapLayerSigRef.current = sig;
      trackMapLayer({
        siteId: activeSiteId,
        locale: mapLocaleRef.current,
        mode: layerMode,
        key: mapTelemetrySubKey || undefined,
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [mapVisible, detailStateKey, manifest.id, layerMode, mapTelemetrySubKey]);

  // When navigating from detail page via ?sr=... clear conflicting text/chip filters
  useEffect(() => {
    if (initialSrParam) {
      setSearchQuery("");
      setSelectedResourceFilters([]);
      setSelectedTraitFilters([]);
      setSelectedTraitCategories([]);
      setSelectedTraitSubtypes([]);
      setSelectedTraitDimensions([]);
      setOnlyMapi(false);
      setStrategicFilter(initialSrParam);
    }
  }, [initialSrParam]);

  // When navigating from detail page via "Locate on Map" (?focus=...) clear conflicting filters
  useEffect(() => {
    if (focusParam) {
      setSearchQuery("");
      setStrategicFilter("");
      setSelectedResourceFilters([]);
      setSelectedTraitFilters([]);
      setSelectedTraitCategories([]);
      setSelectedTraitSubtypes([]);
      setSelectedTraitDimensions([]);
      setOnlyMapi(false);
      setMapVisible(true);
      setSelectedStates(new Set([focusParam]));
    }
  }, [focusParam]);

  // When navigating from detail page via ?trait=... filter & highlight on State Traits map layer
  useEffect(() => {
    if (initialTraitParam) {
      setSearchQuery("");
      setStrategicFilter("");
      setSelectedResourceFilters([]);
      setSelectedTraitCategories([]);
      setSelectedTraitSubtypes([]);
      setSelectedTraitDimensions([]);
      setOnlyMapi(false);
      setSelectedTraitFilters([initialTraitParam]);
      setLayerTraitKey("__any_trait");
      setLayerMode("trait");
      setMapVisible(true);
    }
  }, [initialTraitParam]);

  // Load region, building, country, culture (incorporation), technology (trait tech rules), plus optional baseline
  useEffect(() => {
    let cancelled = false;
    setChunksLoading(true);
    const chunkPromise = ensureChunks(["region", "building", "country", "culture", "technology"]).catch(
      () => null,
    );
    const baselinePromise = hasVanillaBaseline
      ? loadVanillaRegionsBaseline(manifest.id)
      : Promise.resolve(null);

    Promise.all([chunkPromise, baselinePromise]).then(([, baseline]) => {
      if (cancelled) return;
      setVanillaBaseline(baseline);
      setChunksLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [ensureChunks, hasVanillaBaseline, manifest.id, version, locale]);

  // Load map-data.js & vector topology JSON concurrently on /region map view
  useEffect(() => {
    if (detailStateKey) return;
    let cancelled = false;
    setMapLoading(true);
    Promise.all([
      loadMapData(manifest.id, version),
      loadVectorMapTopology(manifest.id, version),
    ])
      .then(([payload, topo]) => {
        if (!cancelled) {
          setMapData(payload);
          setVectorTopology(topo);
        }
      })
      .finally(() => {
        if (!cancelled) setMapLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [detailStateKey, manifest.id, version]);

  const stateRegions = dataset?.stateRegions ?? [];
  const strategicRegions = dataset?.strategicRegions ?? [];
  const countries = dataset?.countries ?? [];
  const cultures = dataset?.cultures ?? [];
  const buildings = dataset?.buildings ?? [];
  const technologies = dataset?.technologies ?? [];

  const buildingsByKey = useMemo(
    () => new Map(buildings.map((b) => [b.key, b])),
    [buildings],
  );

  const technologiesByKey = useMemo(
    () => new Map(technologies.map((tech) => [tech.key, tech])),
    [technologies],
  );

  const culturesByKey = useMemo(
    () => new Map(cultures.map((c) => [c.key, c])),
    [cultures],
  );

  const countryByTag = useMemo(
    () => new Map(countries.map((c) => [c.tag, c])),
    [countries],
  );

  const sortedCountries = useMemo(
    () =>
      [...countries]
        .filter((c) => Boolean(c.tag))
        .sort((a, b) => {
          const aStart = a.existsAtStart ? 0 : 1;
          const bStart = b.existsAtStart ? 0 : 1;
          if (aStart !== bStart) return aStart - bStart;
          return localizedCompare(
            entityText(i18n, a, "name", a.tag),
            entityText(i18n, b, "name", b.tag),
            locale,
          );
        }),
    [countries, i18n, locale],
  );

  const selectedIncCountry = incTargetTag ? countryByTag.get(incTargetTag) ?? null : null;

  // Auto-populate primary cultures when country TAG changes
  const handleSelectIncCountry = (tag: string) => {
    const clean = tag.trim().toUpperCase();
    setIncTargetTag(clean);
    const country = clean ? countryByTag.get(clean) : null;
    if (country) {
      setIncCultureKeys([...(country.primaryCultures || [])]);
      setVisibleBaseCols((prev) =>
        prev.includes("incorporation") ? prev : [...prev, "incorporation"],
      );
    } else if (!clean) {
      setIncCultureKeys([]);
      setIncFilter("all");
    }
  };

  // Sync URL ?tag=... once countries finish loading
  useEffect(() => {
    if (initialTagParam && countryByTag.has(initialTagParam) && incCultureKeys.length === 0) {
      const c = countryByTag.get(initialTagParam)!;
      setIncCultureKeys([...(c.primaryCultures || [])]);
      setVisibleBaseCols((prev) =>
        prev.includes("incorporation") ? prev : [...prev, "incorporation"],
      );
    }
  }, [initialTagParam, countryByTag]);

  const incHasTarget = Boolean(selectedIncCountry || incCultureKeys.length > 0);

  const incorporationByStateKey = useMemo(() => {
    const map = new Map<string, IncorporationEvaluation>();
    if (!incHasTarget) return map;
    for (const st of stateRegions) {
      map.set(
        st.key,
        evaluateStateIncorporation({
          state: st,
          country: selectedIncCountry,
          primaryCultureKeys: incCultureKeys,
          culturesByKey,
        }),
      );
    }
    return map;
  }, [incHasTarget, stateRegions, selectedIncCountry, incCultureKeys, culturesByKey]);

  const seaStateKeys = useMemo(
    () => collectSeaStateKeys(stateRegions, strategicRegions),
    [stateRegions, strategicRegions],
  );

  const landStateRegions = useMemo(
    () => stateRegions.filter((s) => !seaStateKeys.has(s.key)),
    [stateRegions, seaStateKeys],
  );

  const landStrategicRegions = useMemo(
    () =>
      strategicRegions
        .filter((sr) => !isSeaStrategicRegion(sr))
        .sort((a, b) =>
          localizedCompare(entityText(i18n, a, "name", a.key), entityText(i18n, b, "name", b.key), locale),
        ),
    [strategicRegions, i18n, locale],
  );

  const stateByKey = useMemo(
    () => new Map(stateRegions.map((s) => [s.key, s])),
    [stateRegions],
  );

  const geographicRegions = dataset?.geographicRegions ?? [];
  const laws = dataset?.laws ?? [];

  const geographicByKey = useMemo(
    () => new Map(geographicRegions.map((g) => [g.key, g])),
    [geographicRegions],
  );

  const lawsByKey = useMemo(
    () => new Map(laws.map((l) => [l.key, l])),
    [laws],
  );

  const countryNameByTag = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of countries) {
      const tag = String(c.tag || "");
      if (!tag) continue;
      const res = getCountryDisplayName(c, {
        i18n,
        byTag: countryByTag,
        byStateRegion: stateByKey,
        byGeographicRegion: geographicByKey,
        byLaw: lawsByKey,
      });
      map.set(tag, res.displayName || entityText(i18n, c, "name", tag));
    }
    return map;
  }, [countries, i18n, countryByTag, stateByKey, geographicByKey, lawsByKey]);

  // Discover all resource keys present in current dataset dynamically
  const availableResourceKeys = useMemo(() => {
    const set = new Set<string>();
    for (const state of landStateRegions) {
      const summary = summarizeStateResources(state);
      for (const key of Object.keys(summary.resources)) {
        set.add(key);
      }
    }
    const ordered: string[] = [];
    for (const key of PREFERRED_RESOURCE_ORDER) {
      if (set.has(key)) {
        ordered.push(key);
        set.delete(key);
      }
    }
    return [...ordered, ...[...set].sort()];
  }, [landStateRegions]);

  // Discover unique state traits sorted by localized name
  const availableTraits = useMemo(() => {
    const map = new Map<string, StateTraitRecord>();
    for (const state of landStateRegions) {
      for (const tr of getStateTraitRecords(state)) {
        if (tr.key && !map.has(tr.key)) {
          map.set(tr.key, tr);
        }
      }
    }
    return [...map.values()].sort((a, b) =>
      localizedCompare(entityText(i18n, a, "name", a.key), entityText(i18n, b, "name", b.key), locale),
    );
  }, [landStateRegions, i18n, locale]);

  const traitRecordByKey = useMemo(
    () => new Map(availableTraits.map((tr) => [tr.key, tr])),
    [availableTraits],
  );

  const statesByTraitKey = useMemo(
    () => countStatesPerTrait(landStateRegions),
    [landStateRegions],
  );

  const availableTraitSubtypes = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tr of availableTraits) {
      for (const subKey of getTraitSubtypeKeys(tr, i18n)) {
        counts.set(subKey, (counts.get(subKey) || 0) + 1);
      }
    }
    return STATE_TRAIT_SUBTYPES.map((def) => ({
      ...def,
      count: counts.get(def.key) || 0,
    })).filter((item) => item.count > 0);
  }, [availableTraits, i18n]);

  const traitSearchTextByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const tr of availableTraits) {
      map.set(tr.key, buildTraitSearchText(tr, i18n, technologiesByKey));
    }
    return map;
  }, [availableTraits, i18n, technologiesByKey]);

  // Precompute search haystacks for responsive filtering (including positive resources & aliases)
  const searchHaystackByKey = useMemo(() => {
    const RESOURCE_SEARCH_ALIASES: Record<string, string> = {
      building_coal_mine: "煤 煤矿 煤炭 coal",
      building_iron_mine: "铁 铁矿 iron",
      building_lead_mine: "铅 铅矿 lead",
      building_sulfur_mine: "硫 硫磺 硫矿 sulfur",
      building_copper_mine: "铜 铜矿 copper",
      building_oil_rig: "油 石油 油井 油田 oil petroleum",
      building_rubber_plantation: "胶 橡胶 rubber",
      building_gold_mine: "金 黄金 金矿 gold",
      building_gold_field: "金 黄金 金矿 金矿场 gold",
      building_logging_camp: "木 木材 伐木 森林 wood timber logging",
      building_fishing_wharf: "鱼 渔 渔业 渔场 fish fishing",
      building_whaling_station: "鲸 捕鲸 whale whaling",
    };
    const map = new Map<string, string>();
    for (const state of landStateRegions) {
      const resSummary = summarizeStateResources(state);
      const resourceTerms: string[] = [];
      for (const [rKey, info] of Object.entries(resSummary.resources)) {
        if ((info.totalPotential || 0) > 0) {
          resourceTerms.push(
            rKey,
            getResourceDisplayName(rKey, i18n, buildingsByKey),
            RESOURCE_SEARCH_ALIASES[rKey] || "",
          );
        }
      }
      const parts = [
        state.key,
        entityText(i18n, state, "name", ""),
        ...(state.strategic_regions || []).map((sr) => `${sr.key} ${entityText(i18n, sr, "name", "")}`),
        ...(state.starting_owners || []).map(
          (o) => `${o.tag} ${entityText(i18n, o, "name", countryNameByTag.get(o.tag) || "")}`,
        ),
        ...(state.homeland_cultures || []).map((c) =>
          typeof c === "string" ? c : `${c.key} ${entityText(i18n, c, "name", "")}`,
        ),
        ...getStateTraitRecords(state).map((tr) => `${tr.key} ${entityText(i18n, tr, "name", "")}`),
        ...resourceTerms,
      ];
      map.set(state.key, parts.join(" ").toLowerCase());
    }
    return map;
  }, [landStateRegions, i18n, countryNameByTag, buildingsByKey]);

  const hasActiveFilter = Boolean(
    searchQuery.trim() ||
      strategicFilter ||
      ownerFilter ||
      selectedResourceFilters.length > 0 ||
      selectedTraitFilters.length > 0 ||
      selectedTraitCategories.length > 0 ||
      selectedTraitSubtypes.length > 0 ||
      selectedTraitDimensions.length > 0 ||
      onlyMapi ||
      (incHasTarget && incFilter !== "all"),
  );

  const filteredStates = useMemo(() => {
    const matched = landStateRegions.filter((state) => {
      if (
        !matchesRegionFilter(
          state,
          {
            query: searchQuery,
            strategicRegionKey: strategicFilter || undefined,
            ownerTag: ownerFilter || undefined,
            resourceKeys: selectedResourceFilters,
            traitKeys: selectedTraitFilters,
            traitCategoryKeys: selectedTraitCategories,
            traitSubtypeKeys: selectedTraitSubtypes,
            traitModifierDimensions: selectedTraitDimensions,
            onlyMapi,
            logic: filterLogic,
            i18n,
          },
          searchHaystackByKey.get(state.key),
        )
      ) {
        return false;
      }
      if (incHasTarget && incFilter !== "all") {
        const ev = incorporationByStateKey.get(state.key);
        if (!ev) return false;
        if (incFilter === "incorporated" && !ev.incorporatedAtStart) return false;
        if (incFilter === "le2" && !(ev.incorporatedAtStart || ev.years <= 2)) return false;
        if (incFilter === "le5" && !(ev.incorporatedAtStart || ev.years <= 5)) return false;
        if (incFilter === "le10" && !(ev.incorporatedAtStart || ev.years <= 10)) return false;
        if (incFilter === "le15" && !(ev.incorporatedAtStart || ev.years <= 15)) return false;
        if (incFilter === "y25" && (ev.incorporatedAtStart || ev.years !== 25)) return false;
      }
      return true;
    });

    // Strictly respect user's chosen sortBy & sortDir — never hijacked by resource/trait filters
    const dirSign = sortDir === "asc" ? 1 : -1;
    const sorted = [...matched].sort((a, b) => {
      if (sortBy === "name") {
        return (
          dirSign *
          localizedCompare(
            entityText(i18n, a, "name", a.key),
            entityText(i18n, b, "name", b.key),
            locale,
          )
        );
      }
      if (sortBy === "population") {
        return dirSign * (Number(a.starting_population || 0) - Number(b.starting_population || 0));
      }
      if (sortBy === "arable") {
        return dirSign * (Number(a.arable_land || 0) - Number(b.arable_land || 0));
      }
      if (sortBy === "mapi") {
        const diff = getStateMapiBonus(a) - getStateMapiBonus(b);
        if (diff !== 0) return dirSign * diff;
        return Number(b.starting_population || 0) - Number(a.starting_population || 0);
      }
      if (sortBy === "incorporation") {
        const ea = incorporationByStateKey.get(a.key)?.sortRank ?? 99;
        const eb = incorporationByStateKey.get(b.key)?.sortRank ?? 99;
        if (ea !== eb) return dirSign * (ea - eb);
        return Number(b.starting_population || 0) - Number(a.starting_population || 0);
      }
      const diff =
        getResourceAmount(a, sortBy, "totalPotential") -
        getResourceAmount(b, sortBy, "totalPotential");
      if (diff !== 0) return dirSign * diff;
      return Number(b.starting_population || 0) - Number(a.starting_population || 0);
    });

    return sorted;
  }, [
    landStateRegions,
    searchQuery,
    strategicFilter,
    ownerFilter,
    selectedResourceFilters,
    selectedTraitFilters,
    selectedTraitCategories,
    selectedTraitSubtypes,
    selectedTraitDimensions,
    onlyMapi,
    filterLogic,
    searchHaystackByKey,
    incHasTarget,
    incFilter,
    incorporationByStateKey,
    sortBy,
    sortDir,
    i18n,
    locale,
  ]);

  const visibleStateKeysForMap = useMemo<ReadonlySet<string> | null>(() => {
    if (!hasActiveFilter) return null;
    return new Set(filteredStates.map((s) => s.key));
  }, [hasActiveFilter, filteredStates]);

  const selectedStateRecords = useMemo(
    () =>
      [...selectedStates]
        .map((key) => stateByKey.get(key))
        .filter((s): s is StateRegionRecord => Boolean(s)),
    [selectedStates, stateByKey],
  );

  const selectionAggregate = useMemo(
    () => aggregateStates(selectedStateRecords),
    [selectedStateRecords],
  );

  // Per-resource vanilla delta aggregated across selected states (for selection summary panel)
  const selectionVanillaDeltaByResource = useMemo(() => {
    const map = new Map<string, number>();
    if (!hasVanillaBaseline || !vanillaBaseline || !showVanillaDelta) return map;
    for (const st of selectedStateRecords) {
      const diff = compareStateResourcesWithBaseline(st, vanillaBaseline[st.key]);
      for (const item of diff.resources) {
        if (item.delta !== 0) {
          map.set(item.key, (map.get(item.key) || 0) + item.delta);
        }
      }
    }
    return map;
  }, [hasVanillaBaseline, vanillaBaseline, showVanillaDelta, selectedStateRecords]);

  const filteredTraitsForPicker = useMemo(() => {
    const q = traitSearch.trim().toLowerCase();
    if (q) {
      return availableTraits
        .filter((tr) => (traitSearchTextByKey.get(tr.key) || "").includes(q))
        .slice(0, 80);
    }
    if (traitPickerTab === "__selected") {
      const selectedSet = new Set(selectedTraitFilters);
      return availableTraits.filter((tr) => selectedSet.has(tr.key));
    }
    const validTab = availableTraitSubtypes.some((s) => s.key === traitPickerTab)
      ? traitPickerTab
      : availableTraitSubtypes[0]?.key || "";
    if (!validTab) return availableTraits.slice(0, 40);
    return availableTraits.filter((tr) => traitHasSubtype(tr, validTab, i18n));
  }, [
    availableTraits,
    availableTraitSubtypes,
    traitSearch,
    traitSearchTextByKey,
    traitPickerTab,
    selectedTraitFilters,
    i18n,
  ]);

  const detailRecord = detailStateKey ? stateByKey.get(detailStateKey) : undefined;

  // Update browser document.title per AGENT_WORKFLOW 3.4
  useEffect(() => {
    const siteTitle = siteDisplayTitle(manifest, locale);
    if (detailStateKey) {
      const name = detailRecord ? entityText(i18n, detailRecord, "name", detailStateKey) : detailStateKey;
      document.title = `${name} - ${siteTitle}`;
    } else if (isIncorporationRoute) {
      document.title = `${tLocale(locale, "v2.ui.5b9811f1", "Incorporation Calculator")} - ${siteTitle}`;
    } else {
      document.title = `${tLocale(locale, "v2.ui.b03c9439", "State Regions & Map")} - ${siteTitle}`;
    }
  }, [detailStateKey, detailRecord, isIncorporationRoute, manifest, locale, i18n, isEn]);

  const handleLayerModeChange = (nextMode: MapLayerMode) => {
    setLayerMode(nextMode);
    if (nextMode === "resource") {
      if (!layerResourceKey || layerResourceKey === "__all_delta") {
        setLayerResourceKey(selectedResourceFilters[0] || availableResourceKeys[0] || "arable_land");
      }
    } else if (nextMode === "delta") {
      if (!layerResourceKey || layerResourceKey === "__all_delta" || layerResourceKey === "arable_land") {
        setLayerResourceKey(selectedResourceFilters[0] || availableResourceKeys[0] || "building_coal_mine");
      }
    } else if (nextMode === "incorporation") {
      if (!incHasTarget) {
        setIncPanelOpen(true);
      }
      setVisibleBaseCols((prev) =>
        prev.includes("incorporation") ? prev : [...prev, "incorporation"],
      );
    }
  };

  const toggleResourceFilter = (rKey: string) => {
    setSelectedResourceFilters((prev) => {
      const removing = prev.includes(rKey);
      const next = removing ? prev.filter((k) => k !== rKey) : [...prev, rKey];
      // Sync heatmap/delta resource subject when user activates a resource chip (never touches sortBy)
      if (!removing && (layerMode === "resource" || layerMode === "delta")) {
        setLayerResourceKey(rKey);
      }
      return next;
    });
  };

  const toggleTraitFilter = (tKey: string) => {
    setSelectedTraitFilters((prev) =>
      prev.includes(tKey) ? prev.filter((k) => k !== tKey) : [...prev, tKey],
    );
  };

  const toggleTraitSubtypeFilter = (subKey: string) => {
    setSelectedTraitSubtypes((prev) =>
      prev.includes(subKey) ? prev.filter((k) => k !== subKey) : [...prev, subKey],
    );
  };

  const toggleTraitDimensionFilter = (dimKey: string) => {
    setSelectedTraitDimensions((prev) =>
      prev.includes(dimKey) ? prev.filter((k) => k !== dimKey) : [...prev, dimKey],
    );
  };

  const clearTraitFilters = () => {
    setSelectedTraitFilters([]);
    setSelectedTraitCategories([]);
    setSelectedTraitSubtypes([]);
    setSelectedTraitDimensions([]);
    setLayerTraitKey("__any_trait");
  };

  /**
   * Clicking a trait pill in the State Regions table filters by that trait
   * and switches/highlights all matching states on the State Traits map layer.
   */
  const handleFocusTraitFromPill = (tKey: string) => {
    const alreadyActive = selectedTraitFilters.includes(tKey);
    if (alreadyActive) {
      setSelectedTraitFilters((prev) => prev.filter((k) => k !== tKey));
      if (layerTraitKey === tKey) setLayerTraitKey("__any_trait");
      return;
    }
    setSelectedTraitFilters((prev) => [...prev, tKey]);
    setLayerTraitKey("__any_trait");
    setMapVisible(true);
    setLayerMode("trait");
  };

  const handleHeaderSort = (nextKey: SortMode) => {
    if (sortBy === nextKey) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(nextKey);
      // Name and incorporation naturally sort ascending first; numeric metrics sort descending first
      setSortDir(nextKey === "name" || nextKey === "incorporation" ? "asc" : "desc");
    }
  };

  const resetAllFilters = () => {
    setSearchQuery("");
    setStrategicFilter("");
    setOwnerFilter("");
    setSelectedResourceFilters([]);
    setSelectedTraitFilters([]);
    setSelectedTraitCategories([]);
    setSelectedTraitSubtypes([]);
    setSelectedTraitDimensions([]);
    setLayerTraitKey("__any_trait");
    setOnlyMapi(false);
    setIncFilter("all");
    setFilterLogic("AND");
  };

  const toggleIncCulture = (cultureKey: string) => {
    setIncCultureKeys((prev) => {
      const next = prev.includes(cultureKey)
        ? prev.filter((k) => k !== cultureKey)
        : [...prev, cultureKey];
      if (next.length > 0) {
        setVisibleBaseCols((cols) =>
          cols.includes("incorporation") ? cols : [...cols, "incorporation"],
        );
      }
      return next;
    });
  };

  const exportStatesToExcel = (
    targetStates: readonly StateRegionRecord[],
    filenameTag: string,
    onDone: () => void,
  ) => {
    if (targetStates.length === 0) return;
    const activeResCols = visibleResourceCols.filter((k) => availableResourceKeys.includes(k));
    const headers: string[] = [
      tLocale(locale, "entity.stateRegion", "State Region"),
      tLocale(locale, "v2.ui.8c8495b7", "State Key"),
    ];
    if (visibleBaseCols.includes("strategicRegion")) {
      headers.push(tLocale(locale, "entity.strategicRegion", "Strategic Region"));
    }
    if (visibleBaseCols.includes("startingOwners")) {
      headers.push(tLocale(locale, "v2.ui.87652a4f", "Starting Owners"));
    }
    if (visibleBaseCols.includes("population")) {
      headers.push(tLocale(locale, "v2.ui.4c80c5fc", "Population"));
    }
    if (visibleBaseCols.includes("arable")) {
      headers.push(tLocale(locale, "v2.ui.d32f1ac5", "Arable Land"));
    }
    if (visibleBaseCols.includes("mapi")) {
      headers.push("MAPI (%)");
    }
    if (visibleBaseCols.includes("incorporation")) {
      headers.push(
        tLocale(locale, "v2.ui.8846ca17", "Incorporation Status"),
        tLocale(locale, "v2.ui.1c0d16ef", "Incorporation Years"),
        tLocale(locale, "v2.ui.4269426e", "Matched Culture"),
      );
    }
    for (const rKey of activeResCols) {
      const name = getResourceDisplayName(rKey, i18n, buildingsByKey);
      headers.push(name);
      if (hasVanillaBaseline && showVanillaDelta) {
        headers.push(`${name} (${tLocale(locale, "v2.ui.a3879c2a", "Delta")})`);
      }
    }
    if (visibleBaseCols.includes("keyResources")) {
      headers.push(tLocale(locale, "v2.ui.2ac96633", "Key Resources"));
    }
    if (visibleBaseCols.includes("traits")) {
      headers.push(tLocale(locale, "tooltip.section.stateTraits", "State Traits"));
    }
    if (visibleBaseCols.includes("homelands")) {
      headers.push(tLocale(locale, "tooltip.section.homelandCultures", "Homeland Cultures"));
    }

    const rows: XlsxCellValue[][] = targetStates.map((st) => {
      const summary = summarizeStateResources(st);
      const mapi = getStateMapiBonus(st);
      const traits = getStateTraitRecords(st);
      const deltaMap =
        hasVanillaBaseline && vanillaBaseline && showVanillaDelta
          ? new Map(
              compareStateResourcesWithBaseline(st, vanillaBaseline[st.key]).resources.map(
                (item) => [item.key, item],
              ),
            )
          : null;

      const row: XlsxCellValue[] = [entityText(i18n, st, "name", st.key), st.key];

      if (visibleBaseCols.includes("strategicRegion")) {
        row.push(
          (st.strategic_regions || []).map((sr) => entityText(i18n, sr, "name", sr.key)).join(", "),
        );
      }
      if (visibleBaseCols.includes("startingOwners")) {
        row.push((st.starting_owners || []).map((o) => o.tag).join(", "));
      }
      if (visibleBaseCols.includes("population")) {
        row.push(Number(st.starting_population || 0));
      }
      if (visibleBaseCols.includes("arable")) {
        row.push(summary.arableLand);
      }
      if (visibleBaseCols.includes("mapi")) {
        row.push(Math.round(mapi * 1000) / 10);
      }
      if (visibleBaseCols.includes("incorporation")) {
        const ev = incorporationByStateKey.get(st.key);
        if (ev) {
          const matchedCul = ev.matchedCultureKey ? culturesByKey.get(ev.matchedCultureKey) : null;
          row.push(
            formatIncorporationShortLabel(ev, locale),
            ev.incorporatedAtStart ? 0 : ev.years,
            matchedCul ? entityText(i18n, matchedCul, "name", matchedCul.key) : ev.matchedCultureKey || "",
          );
        } else {
          row.push("", "", "");
        }
      }
      for (const rKey of activeResCols) {
        row.push(summary.resources[rKey]?.totalPotential ?? 0);
        if (hasVanillaBaseline && showVanillaDelta) {
          row.push(deltaMap?.get(rKey)?.delta ?? 0);
        }
      }
      if (visibleBaseCols.includes("keyResources")) {
        row.push(
          Object.values(summary.resources)
            .sort((a, b) => b.totalPotential - a.totalPotential)
            .map((r) => {
              const name = getResourceDisplayName(r.key, i18n, buildingsByKey);
              const d = deltaMap?.get(r.key)?.delta ?? 0;
              const dStr = d !== 0 ? ` (${d > 0 ? `+${d}` : d})` : "";
              return `${name}:${r.totalPotential}${dStr}`;
            })
            .join("; "),
        );
      }
      if (visibleBaseCols.includes("traits")) {
        row.push(
          traits
            .map((tr) => formatTraitExcelSummary(tr, i18n, technologiesByKey))
            .join("; "),
        );
      }
      if (visibleBaseCols.includes("homelands")) {
        row.push(
          (st.homeland_cultures || [])
            .map((c) => (typeof c === "string" ? c : entityText(i18n, c, "name", c.key)))
            .join(", "),
        );
      }
      return row;
    });

    const suffix = filenameTag ? `-${filenameTag}` : "";
    downloadXlsxWorkbook(
      {
        name: tLocale(locale, "v2.ui.1f4757ce", "State Regions"),
        headers,
        rows,
      },
      `vic3-regions-${manifest.id}${suffix}.xlsx`,
    );
    onDone();
  };

  const handleExportExcel = () => {
    exportStatesToExcel(filteredStates, incTargetTag || ownerFilter || "", () => {
      setExcelFeedback(true);
      window.setTimeout(() => setExcelFeedback(false), 1800);
    });
  };

  const handleExportSelectedExcel = () => {
    exportStatesToExcel(selectedStateRecords, `selected-${selectedStateRecords.length}`, () => {
      setSelectedExcelFeedback(true);
      window.setTimeout(() => setSelectedExcelFeedback(false), 1800);
    });
  };

  const handleToggleSelectState = (stateKey: string, additive: boolean) => {
    setSelectedStates((prev) => {
      const next = new Set(additive ? prev : []);
      if (prev.has(stateKey)) {
        next.delete(stateKey);
      } else {
        next.add(stateKey);
      }
      return next;
    });
  };

  const handleBoxSelectStates = (keys: string[], additive: boolean) => {
    setSelectedStates((prev) => {
      const next = new Set(additive ? prev : []);
      for (const k of keys) next.add(k);
      return next;
    });
  };

  const selectedFilteredCount = useMemo(() => {
    if (selectedStates.size === 0 || filteredStates.length === 0) return 0;
    let count = 0;
    for (const st of filteredStates) {
      if (selectedStates.has(st.key)) count += 1;
    }
    return count;
  }, [filteredStates, selectedStates]);

  const allFilteredSelected =
    filteredStates.length > 0 && selectedFilteredCount === filteredStates.length;
  const someFilteredSelected = selectedFilteredCount > 0 && !allFilteredSelected;

  const handleToggleSelectAllFiltered = () => {
    if (filteredStates.length === 0) return;
    if (allFilteredSelected) {
      setSelectedStates((prev) => {
        const next = new Set(prev);
        for (const st of filteredStates) next.delete(st.key);
        return next;
      });
    } else {
      handleBoxSelectStates(
        filteredStates.map((s) => s.key),
        false,
      );
    }
  };

  const selectAllCheckboxRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = someFilteredSelected;
    }
  }, [someFilteredSelected]);

  const handleImportToPlanner = () => {
    const keys = selectionAggregate.stateKeys;
    if (keys.length === 0) return;
    try {
      window.sessionStorage.setItem(
        "vicdata.planner.pendingStates",
        JSON.stringify({ siteId: manifest.id, version, stateKeys: keys, savedAt: Date.now() }),
      );
    } catch {
      // Ignore storage errors
    }
    setPlannerToast(
      tLocale(locale, "v2.ui.3ac461f8", "Staged {v0} state(s) for Industry Planner interface.", { v0: keys.length }),
    );
    window.setTimeout(() => setPlannerToast(""), 3200);
  };

  // Must stay above any early return (Rules of Hooks — prevents React #300 when opening state detail)
  const activeTraitSelection = useMemo(
    () => ({
      traitKeys: selectedTraitFilters,
      traitCategoryKeys: selectedTraitCategories,
      traitSubtypeKeys: selectedTraitSubtypes,
      traitModifierDimensions: selectedTraitDimensions,
    }),
    [selectedTraitFilters, selectedTraitCategories, selectedTraitSubtypes, selectedTraitDimensions],
  );
  const hasTraitHighlightActive = hasActiveTraitSelection(activeTraitSelection);

  const openStateDetailWithReturn = (stateKey: string) => {
    try {
      const currentQuery = window.location.search.replace(/^\?/, "");
      window.sessionStorage.setItem(
        `vicdata.v2.regionReturn.${manifest.id}.${locale}`,
        JSON.stringify({
          routePath: isIncorporationRoute ? "/culture/incorporation" : "/region",
          search: currentQuery,
        }),
      );
    } catch {
      // Ignore storage errors
    }
    navigate(`/state-region/${encodeURIComponent(stateKey)}`);
  };

  const handleReturnFromDetail = () => {
    try {
      const raw = window.sessionStorage.getItem(`vicdata.v2.regionReturn.${manifest.id}.${locale}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { routePath?: string; search?: string };
        const targetPath = parsed.routePath === "/culture/incorporation" ? "/culture/incorporation" : "/region";
        const queryObj: Record<string, string> = {};
        if (parsed.search) {
          const sp = new URLSearchParams(parsed.search);
          for (const [k, v] of sp.entries()) {
            queryObj[k] = v;
          }
        }
        navigate(targetPath, Object.keys(queryObj).length > 0 ? { query: queryObj } : undefined);
        return;
      }
    } catch {
      // Ignore storage errors
    }
    navigate("/region");
  };

  // =========================================================================
  // View A: Three-Tier State Region Detail Page (/state-region/:key)
  // =========================================================================
  if (detailStateKey) {
    return (
      <StateRegionDetailView
        detailStateKey={detailStateKey}
        detailRecord={detailRecord ?? null}
        chunksLoading={chunksLoading}
        landStateRegions={landStateRegions}
        preferredResourceOrder={PREFERRED_RESOURCE_ORDER}
        manifest={manifest}
        locale={locale}
        version={version}
        i18n={i18n}
        hasVanillaBaseline={hasVanillaBaseline}
        vanillaBaseline={vanillaBaseline}
        buildingsByKey={buildingsByKey}
        technologiesByKey={technologiesByKey}
        countryNameByTag={countryNameByTag}
        statesByTraitKey={statesByTraitKey}
        t={t}
        navigate={navigate}
        onReturn={handleReturnFromDetail}
      />
    );
  }

  // =========================================================================
  // View B: Interactive Map + Multi-Condition Region Board (/region)
  // =========================================================================
  const activeTraitFilterCount =
    selectedTraitFilters.length +
    selectedTraitCategories.length +
    selectedTraitSubtypes.length +
    selectedTraitDimensions.length;

  const handleOpenTraitFilterDrawer = () => {
    setFiltersExpanded(true);
    window.setTimeout(() => {
      traitDrawerRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 40);
  };

  const activeFilterCount =
    selectedResourceFilters.length +
    activeTraitFilterCount +
    (onlyMapi ? 1 : 0) +
    (strategicFilter ? 1 : 0) +
    (ownerFilter ? 1 : 0);

  return (
    <div className="v2-region-page">
      {/* Top Filter & Sort Control Bar */}
      <section className="v2-region-toolbar" aria-label={tLocale(locale, "v2.ui.c4c74c65", "Region Filters")}>
        <div className="v2-region-toolbar-row">
          <div className="v2-region-search">
            <input
              type="search"
              className="v2-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(
                "board.region.searchPlaceholder",
                "Search state regions, strategic regions, countries, traits, or cultures…",
              )}
              aria-label={tLocale(locale, "v2.ui.ef7cd545", "Search state regions")}
            />
          </div>

          <select
            className="v2-region-select"
            aria-label={tLocale(locale, "v2.ui.47502935", "Strategic Region Filter")}
            value={strategicFilter}
            onChange={(e) => setStrategicFilter(e.target.value)}
          >
            <option value="">{tLocale(locale, "v2.ui.8fb6c900", "All Strategic Regions")}</option>
            {landStrategicRegions.map((sr) => (
              <option key={sr.key} value={sr.key}>
                {entityText(i18n, sr, "name", sr.key)}
              </option>
            ))}
          </select>

          <div className="v2-logic-toggle" role="group" aria-label={tLocale(locale, "v2.ui.b366b7d6", "Filter Match Logic")}>
            <button
              type="button"
              className={`v2-logic-btn ${filterLogic === "AND" ? "is-active" : ""}`}
              aria-pressed={filterLogic === "AND"}
              onClick={() => setFilterLogic("AND")}
            >
              {tLocale(locale, "v2.ui.2d7603fc", "AND")}
            </button>
            <button
              type="button"
              className={`v2-logic-btn ${filterLogic === "OR" ? "is-active" : ""}`}
              aria-pressed={filterLogic === "OR"}
              onClick={() => setFilterLogic("OR")}
            >
              {tLocale(locale, "v2.ui.3fe317fb", "OR")}
            </button>
          </div>

          <button
            type="button"
            className={`v2-btn is-sm ${incPanelOpen || incHasTarget ? "is-primary" : ""}`}
            aria-expanded={incPanelOpen}
            onClick={() => setIncPanelOpen((v) => !v)}
          >
            <LucideIcon name="milestone" size={14} />
            <span>
              {tLocale(locale, "v2.ui.95dd25ab", "Incorporation")}
              {incTargetTag ? ` (${incTargetTag})` : incCultureKeys.length > 0 ? ` (${incCultureKeys.length})` : ""}
            </span>
          </button>

          <button
            type="button"
            className={`v2-btn is-sm ${filtersExpanded ? "is-primary" : ""}`}
            aria-expanded={filtersExpanded}
            onClick={() => setFiltersExpanded((v) => !v)}
          >
            <LucideIcon name="sliders-horizontal" size={14} />
            <span>
              {tLocale(locale, "v2.ui.81bb7eec", "Resources & Traits")}
              {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
            </span>
          </button>

          <button
            type="button"
            className="v2-btn is-sm"
            onClick={() => {
              const query: Record<string, string> = {};
              if (ownerFilter) query.country = ownerFilter;
              else if (selectedStates.size > 0 && selectedStates.size <= 120) {
                query.states = [...selectedStates].join(",");
              }
              navigate("/region/statistics", Object.keys(query).length ? { query } : undefined);
            }}
            title={tLocale(locale, "v2.ui.eac203eb", "Open full state resource & population statistics table")}
          >
            <LucideIcon name="bar-chart-3" size={14} />
            <span>{tLocale(locale, "v2.ui.389569b3", "Statistics Table")}</span>
          </button>

          {!mapVisible ? (
            <button
              type="button"
              className="v2-btn is-sm is-primary"
              aria-pressed={false}
              onClick={() => setMapVisible(true)}
            >
              <LucideIcon name="map" size={14} />
              <span>{tLocale(locale, "v2.ui.77c4aa93", "Show Map")}</span>
            </button>
          ) : null}

          {hasActiveFilter ? (
            <button type="button" className="v2-btn is-sm" onClick={resetAllFilters}>
              <LucideIcon name="x" size={14} />
              <span>{tLocale(locale, "board.stateStatistics.reset", "Reset")}</span>
            </button>
          ) : null}
        </div>

        {/* Compact Quick Resource Row (single horizontal scroll row on mobile when drawer closed) */}
        <div className={`v2-chip-grid ${!filtersExpanded ? "is-compact-scroll" : ""}`}>
          {ownerFilter ? (
            <button
              type="button"
              className="v2-filter-chip is-active"
              onClick={() => setOwnerFilter("")}
              title={tLocale(locale, "v2.ui.e866ff8c", "Click to clear country owner filter")}
            >
              <LucideIcon name="globe" size={13} />
              <span>
                {tLocale(locale, "v2.ui.47abb8eb", "Owner")}: {countryNameByTag.get(ownerFilter) || ownerFilter} ({ownerFilter})
              </span>
              <LucideIcon name="x" size={12} />
            </button>
          ) : null}
          <button
            type="button"
            className={`v2-filter-chip ${onlyMapi ? "is-active" : ""}`}
            aria-pressed={onlyMapi}
            onClick={() => setOnlyMapi((v) => !v)}
          >
            <LucideIcon name="compass" size={13} />
            <span>MAPI</span>
          </button>
          {availableResourceKeys.slice(0, filtersExpanded ? availableResourceKeys.length : 8).map((rKey) => {
            const active = selectedResourceFilters.includes(rKey);
            const icon = buildingIconUrlByKey(rKey);
            return (
              <button
                key={rKey}
                type="button"
                className={`v2-filter-chip ${active ? "is-active" : ""}`}
                aria-pressed={active}
                onClick={() => toggleResourceFilter(rKey)}
              >
                {icon ? (
                  <img
                    src={icon}
                    alt=""
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                ) : null}
                <span>{getResourceDisplayName(rKey, i18n, buildingsByKey)}</span>
              </button>
            );
          })}
        </div>

        {incPanelOpen ? (
          <div className="v2-filter-drawer v2-inc-drawer">
            <SaveIncorporationPresetBar
              countryByTag={countryByTag}
              stateByKey={stateByKey}
              onApplyIncorporation={({ countryTag, ownedStateKeys }) => {
                if (countryTag) handleSelectIncCountry(countryTag);
                setLayerMode("incorporation");
                setVisibleBaseCols((prev) =>
                  prev.includes("incorporation") ? prev : [...prev, "incorporation"],
                );
                if (ownedStateKeys.length > 0) {
                  setSelectedStates(new Set(ownedStateKeys));
                }
              }}
            />
            <div className="v2-region-toolbar-row">
              <span className="v2-filter-group-label" style={{ whiteSpace: "nowrap" }}>
                {tLocale(locale, "v2.ui.dfff1909", "Target Country TAG")}
              </span>
              <select
                className="v2-region-select"
                style={{ minWidth: 220 }}
                aria-label={tLocale(locale, "v2.ui.695a0d3b", "Incorporation Target Country")}
                value={incTargetTag}
                onChange={(e) => handleSelectIncCountry(e.target.value)}
              >
                <option value="">{tLocale(locale, "v2.ui.79c9c26a", "— Free Culture Mode (No TAG) —")}</option>
                {sortedCountries.map((c) => (
                  <option key={c.tag} value={c.tag}>
                    {c.tag} · {entityText(i18n, c, "name", c.tag)}
                    {c.existsAtStart ? "" : tLocale(locale, "v2.ui.33114db2", " (Formable/Releasable)")}
                  </option>
                ))}
              </select>

              {incHasTarget ? (
                <>
                  <select
                    className="v2-region-select"
                    aria-label={tLocale(locale, "v2.ui.50822feb", "Filter by Incorporation Tier")}
                    value={incFilter}
                    onChange={(e) => setIncFilter(e.target.value as IncorporationFilterMode)}
                  >
                    <option value="all">{tLocale(locale, "v2.ui.2ff0e156", "All Tiers")}</option>
                    {selectedIncCountry ? (
                      <option value="incorporated">{tLocale(locale, "v2.ui.12cd6fcd", "Incorporated at Start")}</option>
                    ) : null}
                    <option value="le2">{tLocale(locale, "v2.ui.d4e696e5", "≤ 2 Years (Homeland)")}</option>
                    <option value="le5">{tLocale(locale, "v2.ui.6c62a3b0", "≤ 5 Years")}</option>
                    <option value="le10">{tLocale(locale, "v2.ui.d13241f3", "≤ 10 Years")}</option>
                    <option value="le15">{tLocale(locale, "v2.ui.cdfa5471", "≤ 15 Years")}</option>
                    <option value="y25">{tLocale(locale, "v2.ui.9dc4ee77", "25 Years Only")}</option>
                  </select>

                  <button
                    type="button"
                    className={`v2-btn is-sm ${mapVisible && layerMode === "incorporation" ? "is-primary" : ""}`}
                    onClick={() => {
                      setMapVisible(true);
                      setLayerMode("incorporation");
                    }}
                  >
                    <LucideIcon name="map" size={13} />
                    <span>{tLocale(locale, "v2.ui.5a2d2aef", "Show on Map")}</span>
                  </button>

                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={() => {
                      setIncTargetTag("");
                      setIncCultureKeys([]);
                      setIncFilter("all");
                    }}
                  >
                    <LucideIcon name="x" size={13} />
                    <span>{tLocale(locale, "v2.ui.e1051529", "Clear Target")}</span>
                  </button>
                </>
              ) : null}
            </div>

            <div className="v2-filter-group">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span className="v2-filter-group-label">
                  {tLocale(locale, "v2.ui.c2c2dfe1", "Active Primary Cultures")}
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  {selectedIncCountry &&
                  collectCountryCandidateCultures(selectedIncCountry).length >
                    (selectedIncCountry.primaryCultures || []).length ? (
                    <button
                      type="button"
                      className="v2-btn is-sm"
                      onClick={() =>
                        setIncCultureKeys(collectCountryCandidateCultures(selectedIncCountry))
                      }
                    >
                      <span>{tLocale(locale, "v2.ui.02fccfb5", "+ Include Expandable Cultures")}</span>
                    </button>
                  ) : null}
                  <input
                    type="search"
                    className="v2-input"
                    style={{ height: 28, maxWidth: 210, fontSize: "var(--text-xs)" }}
                    value={incCultureSearch}
                    onChange={(e) => setIncCultureSearch(e.target.value)}
                    placeholder={tLocale(locale, "v2.ui.fb0f6743", "Add any culture…")}
                  />
                </div>
              </div>

              <div className="v2-chip-grid">
                {[
                  ...new Set([
                    ...incCultureKeys,
                    ...collectCountryCandidateCultures(selectedIncCountry),
                    ...(incCultureSearch.trim()
                      ? cultures
                          .filter((c) => {
                            const q = incCultureSearch.trim().toLowerCase();
                            return (
                              c.key.toLowerCase().includes(q) ||
                              entityText(i18n, c, "name", "").toLowerCase().includes(q)
                            );
                          })
                          .slice(0, 12)
                          .map((c) => c.key)
                      : []),
                  ]),
                ].map((cKey) => {
                  const cul = culturesByKey.get(cKey);
                  const active = incCultureKeys.includes(cKey);
                  return (
                    <button
                      key={cKey}
                      type="button"
                      className={`v2-filter-chip ${active ? "is-active" : ""}`}
                      aria-pressed={active}
                      onClick={() => toggleIncCulture(cKey)}
                    >
                      <span>{cul ? entityText(i18n, cul, "name", cKey) : cKey}</span>
                    </button>
                  );
                })}
                {incCultureKeys.length === 0 && !selectedIncCountry && !incCultureSearch.trim() ? (
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "v2.ui.9258ec89", "Pick a country TAG above or search any culture to compute incorporation times across all 676 states.")}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        {filtersExpanded ? (
          <RegionTraitFilterDrawer
            drawerRef={traitDrawerRef}
            isEn={isEn}
            siteId={manifest.id}
            i18n={i18n}
            layerMode={layerMode}
            activeTraitFilterCount={activeTraitFilterCount}
            availableTraits={availableTraits}
            availableTraitSubtypes={availableTraitSubtypes}
            selectedTraitSubtypes={selectedTraitSubtypes}
            selectedTraitFilters={selectedTraitFilters}
            traitSearch={traitSearch}
            traitPickerTab={traitPickerTab}
            filteredTraitsForPicker={filteredTraitsForPicker}
            statesByTraitKey={statesByTraitKey}
            technologiesByKey={technologiesByKey}
            onHighlightOnTraitMap={() => {
              setMapVisible(true);
              setLayerMode("trait");
            }}
            onClearTraitFilters={clearTraitFilters}
            onToggleTraitSubtype={toggleTraitSubtypeFilter}
            onTraitSearchChange={setTraitSearch}
            onTraitPickerTabChange={setTraitPickerTab}
            onToggleTraitFilter={toggleTraitFilter}
          />
        ) : null}
      </section>

      {/* Interactive Map + Multi-State Selection Aggregate Panel */}
      {mapVisible || selectedStateRecords.length > 0 ? (
        <div
          className={`v2-map-workspace ${
            mapVisible && selectedStateRecords.length > 0 ? "has-selection" : ""
          }`}
        >
          {mapVisible ? (
            <InteractiveMapCanvas
              mapData={mapData}
              vectorTopology={vectorTopology}
              mapLoading={mapLoading || chunksLoading}
              stateRegions={stateRegions}
              strategicRegions={strategicRegions}
              countries={countries}
              countryDisplayNameByTag={countryNameByTag}
              whiteDecentralized={sitePrefs.whiteDecentralized}
              subjectOverlordColors={sitePrefs.subjectOverlordColors}
              culturesByKey={culturesByKey}
              buildingsByKey={buildingsByKey}
              technologiesByKey={technologiesByKey}
              vanillaBaseline={vanillaBaseline}
              hasVanillaBaseline={hasVanillaBaseline}
              availableResourceKeys={availableResourceKeys}
              availableTraits={availableTraits}
              availableTraitSubtypes={availableTraitSubtypes}
              visibleStateKeys={visibleStateKeysForMap}
              selectedStateKeys={selectedStates}
              onToggleSelectState={handleToggleSelectState}
              onBoxSelectStates={handleBoxSelectStates}
              onOpenStateDetail={(stateKey) => openStateDetailWithReturn(stateKey)}
              layerMode={layerMode}
              onLayerModeChange={handleLayerModeChange}
              layerResourceKey={
                (layerMode === "resource" || layerMode === "delta") &&
                (!layerResourceKey ||
                  layerResourceKey === "__all_delta" ||
                  (layerMode === "delta" && layerResourceKey === "arable_land"))
                  ? selectedResourceFilters[0] || availableResourceKeys[0] || "building_coal_mine"
                  : layerResourceKey
              }
              onLayerResourceKeyChange={setLayerResourceKey}
              layerTraitKey={layerTraitKey}
              onLayerTraitKeyChange={(nextKey) => {
                setLayerTraitKey(nextKey);
                if (nextKey === "__any_trait") {
                  setSelectedTraitFilters([]);
                } else {
                  setSelectedTraitFilters([nextKey]);
                }
              }}
              selectedTraitKeys={selectedTraitFilters}
              selectedTraitCategories={selectedTraitCategories}
              selectedTraitSubtypes={selectedTraitSubtypes}
              selectedTraitDimensions={selectedTraitDimensions}
              onToggleTraitSubtype={toggleTraitSubtypeFilter}
              onToggleTraitDimension={toggleTraitDimensionFilter}
              onClearTraitLayerFilters={clearTraitFilters}
              onOpenTraitFilterDrawer={handleOpenTraitFilterDrawer}
              onSelectTraitFromTooltip={handleFocusTraitFromPill}
              incorporationCountry={selectedIncCountry}
              incorporationCultureKeys={incCultureKeys}
              incorporationTargetTag={incTargetTag}
              onIncorporationTargetTagChange={(nextTag) => {
                setIncTargetTag(nextTag);
                if (nextTag) {
                  setVisibleBaseCols((prev) =>
                    prev.includes("incorporation") ? prev : [...prev, "incorporation"],
                  );
                }
              }}
              onOpenIncorporationPanel={() => setIncPanelOpen(true)}
              ownerFilter={ownerFilter}
              onOwnerFilterChange={setOwnerFilter}
              focusStateKey={focusParam}
              onHideMap={() => setMapVisible(false)}
              onClearAllFilters={resetAllFilters}
              activeFilterSummary={
                hasActiveFilter
                  ? tLocale(locale, "v2.ui.4acba6b1", "Filtered: {v0} / {v1}{v2}", { v0: filteredStates.length, v1: landStateRegions.length, v2: ownerFilter ? ` · ${ownerFilter}` : "", v3: ownerFilter ? ` · ${countryNameByTag.get(ownerFilter) || ownerFilter} (${ownerFilter})` : "" })
                  : undefined
              }
            />
          ) : null}

          {selectedStateRecords.length > 0 ? (
            <RegionSelectionPanel
              isEn={isEn}
              locale={locale}
              siteId={manifest.id}
              i18n={i18n}
              t={t}
              selectedStateRecords={selectedStateRecords}
              selectionAggregate={selectionAggregate}
              selectionVanillaDeltaByResource={selectionVanillaDeltaByResource}
              hasVanillaBaseline={hasVanillaBaseline}
              showVanillaDelta={showVanillaDelta}
              buildingsByKey={buildingsByKey}
              technologiesByKey={technologiesByKey}
              traitRecordByKey={traitRecordByKey}
              statesByTraitKey={statesByTraitKey}
              selectedTraitFilters={selectedTraitFilters}
              activeTraitSelection={activeTraitSelection}
              hasTraitHighlightActive={hasTraitHighlightActive}
              plannerToast={plannerToast}
              selectedExcelFeedback={selectedExcelFeedback}
              onClearSelection={() => setSelectedStates(new Set())}
              onRemoveState={(stateKey) => handleToggleSelectState(stateKey, true)}
              onOpenStateDetail={openStateDetailWithReturn}
              onFocusTraitFromPill={handleFocusTraitFromPill}
              onExportSelectedExcel={handleExportSelectedExcel}
              onImportToPlanner={handleImportToPlanner}
            />
          ) : null}
        </div>
      ) : null}

      {/* Filtered State Regions Table */}
      <section className="v2-region-list-card" aria-label={tLocale(locale, "v2.ui.d33764c6", "State Regions List")}>
        <div className="v2-region-list-head">
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <strong style={{ fontSize: "var(--text-base)" }}>
              {tLocale(locale, "v2.ui.1f4757ce", "State Regions")}
            </strong>
            <span className="v2-tag tnum">
              {formatNumber(filteredStates.length, locale, 0)} /{" "}
              {formatNumber(landStateRegions.length, locale, 0)}
            </span>
            {hasActiveFilter ? (
              <span className="v2-tag is-accent">{filterLogic}</span>
            ) : null}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div className="v2-list-sort-bar" aria-label={tLocale(locale, "v2.ui.65055130", "List Sort Controls")}>
              <span className="v2-list-sort-label">
                <LucideIcon name="arrow-up-down" size={14} />
                <span>{tLocale(locale, "ui.sort", "Sort")}</span>
              </span>
              <select
                className="v2-region-select"
                style={{ height: 30, fontSize: "var(--text-xs)" }}
                aria-label={tLocale(locale, "v2.ui.d7b36fd5", "Sort Order")}
                value={sortBy}
                onChange={(e) => {
                  const next = e.target.value as SortMode;
                  setSortBy(next);
                  setSortDir(next === "name" || next === "incorporation" ? "asc" : "desc");
                }}
              >
                <option value="population">{tLocale(locale, "v2.ui.4c80c5fc", "Population")}</option>
                <option value="arable">{tLocale(locale, "v2.ui.d32f1ac5", "Arable Land")}</option>
                <option value="mapi">{tLocale(locale, "v2.ui.8c016002", "MAPI Bonus")}</option>
                {incHasTarget ? (
                  <option value="incorporation">{tLocale(locale, "v2.ui.7a98e2e3", "Incorporation Time")}</option>
                ) : null}
                <option value="name">{tLocale(locale, "v2.ui.b45d4b82", "State Name")}</option>
                {availableResourceKeys.map((rKey) => (
                  <option key={rKey} value={rKey}>
                    {getResourceDisplayName(rKey, i18n, buildingsByKey)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="v2-btn is-sm"
                onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}
                title={
                  sortDir === "desc"
                    ? tLocale(locale, "v2.ui.7500a4d3", "Descending (click for Ascending)")
                    : tLocale(locale, "v2.ui.8fb3a0c2", "Ascending (click for Descending)")
                }
              >
                <LucideIcon
                  name={sortDir === "desc" ? "arrow-down-wide-narrow" : "arrow-up-narrow-wide"}
                  size={14}
                />
                <span>{sortDir === "desc" ? (tLocale(locale, "v2.ui.07ab85c5", "Desc")) : tLocale(locale, "v2.ui.7b9d3ddc", "Asc")}</span>
              </button>
            </div>

            {hasVanillaBaseline ? (
              <button
                type="button"
                className={`v2-btn is-sm ${showVanillaDelta ? "is-primary" : ""}`}
                aria-pressed={showVanillaDelta}
                onClick={() => setShowVanillaDelta((v) => !v)}
                title={
                  tLocale(locale, "v2.ui.fbb29f72", "Show per-resource delta vs vanilla next to each resource amount")
                }
              >
                <LucideIcon name="diff" size={14} />
                <span>{tLocale(locale, "v2.ui.2a26cf1c", "Vanilla Delta")}</span>
              </button>
            ) : null}

            {filteredStates.length > 0 ? (
              <button
                type="button"
                className={`v2-btn is-sm ${allFilteredSelected ? "is-primary" : ""}`}
                aria-pressed={allFilteredSelected}
                onClick={handleToggleSelectAllFiltered}
                title={
                  allFilteredSelected
                    ? tLocale(locale, "v2.ui.8e1acdca", "Deselect all {v0} filtered states", { v0: filteredStates.length })
                    : tLocale(locale, "v2.ui.5c2ddecf", "Select all {v0} filtered states for summary & export", { v0: filteredStates.length })
                }
              >
                <LucideIcon name={allFilteredSelected ? "x" : "check"} size={14} />
                <span>
                  {allFilteredSelected
                    ? tLocale(locale, "v2.ui.5b1b9a15", "Deselect All ({v0})", { v0: filteredStates.length })
                    : tLocale(locale, "v2.ui.a001fc68", "Select All ({v0})", { v0: filteredStates.length })}
                </span>
              </button>
            ) : null}

            <button
              type="button"
              className="v2-btn is-sm"
              disabled={filteredStates.length === 0}
              onClick={handleExportExcel}
              title={
                tLocale(locale, "v2.ui.2f38ea55", "Export current filtered rows & visible columns to Excel (.xlsx)")
              }
            >
              <LucideIcon name="download" size={14} />
              <span>{excelFeedback ? (tLocale(locale, "v2.ui.769455dd", "Exported")) : tLocale(locale, "v2.ui.7f3f1045", "Export Excel")}</span>
            </button>

            <div ref={colPickerRef} className="v2-col-picker-wrap">
              <button
                type="button"
                className={`v2-btn is-sm ${colPickerOpen ? "is-primary" : ""}`}
                aria-expanded={colPickerOpen}
                onClick={() => setColPickerOpen((v) => !v)}
              >
                <LucideIcon name="columns-2" size={14} />
                <span>
                  {tLocale(locale, "v2.ui.61965baf", "Columns")} (
                  {visibleBaseCols.length +
                    visibleResourceCols.filter((k) => availableResourceKeys.includes(k)).length}
                  )
                </span>
              </button>

              {colPickerOpen ? (
                <div className="v2-col-picker-popover" role="dialog" aria-label={tLocale(locale, "v2.ui.d23869b0", "Customize Table Columns")}>
                  <div className="v2-col-picker-section">
                    <div className="v2-col-picker-title">
                      {tLocale(locale, "v2.ui.21d3c8d7", "Basic Columns")}
                    </div>
                    <div className="v2-chip-grid">
                      {(
                        [
                          { id: "strategicRegion" as const, zh: "战略区域", en: "Strategic Region" },
                          { id: "startingOwners" as const, zh: "开局归属", en: "Starting Owners" },
                          { id: "population" as const, zh: "人口", en: "Population" },
                          { id: "arable" as const, zh: "耕地", en: "Arable Land" },
                          { id: "mapi" as const, zh: "MAPI", en: "MAPI" },
                          { id: "incorporation" as const, zh: "整合时间", en: "Incorporation" },
                          { id: "keyResources" as const, zh: "核心资源概览", en: "Key Resources" },
                          { id: "traits" as const, zh: "地区特质", en: "State Traits" },
                          { id: "homelands" as const, zh: "本土文化", en: "Homelands" },
                        ] as Array<{ id: BaseColumnId; zh: string; en: string }>
                      ).map((col) => {
                        const active = visibleBaseCols.includes(col.id);
                        return (
                          <button
                            key={col.id}
                            type="button"
                            className={`v2-filter-chip ${active ? "is-active" : ""}`}
                            aria-pressed={active}
                            onClick={() => toggleBaseCol(col.id)}
                          >
                            <span>{pickBilingualText(locale, col.zh, col.en)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="v2-col-picker-section">
                    <div className="v2-col-picker-title">
                      {tLocale(locale, "v2.ui.b629288f", "Individual Resource Columns")}
                    </div>
                    <div className="v2-chip-grid">
                      {availableResourceKeys.map((rKey) => {
                        const active = visibleResourceCols.includes(rKey);
                        const icon = buildingIconUrlByKey(rKey);
                        return (
                          <button
                            key={rKey}
                            type="button"
                            className={`v2-filter-chip ${active ? "is-active" : ""}`}
                            aria-pressed={active}
                            onClick={() => toggleResourceCol(rKey)}
                          >
                            {icon ? (
                              <img
                                src={icon}
                                alt=""
                                onError={(e) => {
                                  e.currentTarget.style.display = "none";
                                }}
                              />
                            ) : null}
                            <span>{getResourceDisplayName(rKey, i18n, buildingsByKey)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="v2-col-picker-foot">
                    <button type="button" className="v2-btn is-sm" onClick={resetColumns}>
                      <LucideIcon name="rotate-ccw" size={13} />
                      <span>{tLocale(locale, "v2.ui.28ce2566", "Reset Default")}</span>
                    </button>
                    <button
                      type="button"
                      className="v2-btn is-sm"
                      onClick={() => setColPickerOpen(false)}
                    >
                      <span>{tLocale(locale, "v2.ui.23c91b78", "Done")}</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="v2-region-table-wrap">
          <table className="v2-table v2-region-table">
            <thead>
              <tr>
                <th style={{ width: 34 }}>
                  <input
                    ref={selectAllCheckboxRef}
                    type="checkbox"
                    checked={allFilteredSelected}
                    disabled={filteredStates.length === 0}
                    onChange={handleToggleSelectAllFiltered}
                    aria-label={
                      allFilteredSelected
                        ? tLocale(locale, "v2.ui.4866e0df", "Deselect all {v0} filtered states", { v0: filteredStates.length })
                        : tLocale(locale, "v2.ui.c850e56e", "Select all {v0} filtered states", { v0: filteredStates.length })
                    }
                    title={
                      allFilteredSelected
                        ? tLocale(locale, "v2.ui.cf78a2cf", "Deselect all filtered states")
                        : tLocale(locale, "v2.ui.050f60ea", "Select all {v0} filtered states", { v0: filteredStates.length })
                    }
                  />
                </th>
                <th aria-sort={sortBy === "name" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}>
                  <button
                    type="button"
                    className={`v2-th-sort-btn ${sortBy === "name" ? "is-active" : ""}`}
                    onClick={() => handleHeaderSort("name")}
                  >
                    <span>{tLocale(locale, "entity.stateRegion", "State Region")}</span>
                    <LucideIcon
                      name={
                        sortBy === "name"
                          ? sortDir === "desc"
                            ? "arrow-down-wide-narrow"
                            : "arrow-up-narrow-wide"
                          : "chevrons-up-down"
                      }
                      size={13}
                      className={sortBy === "name" ? "" : "v2-th-sort-idle"}
                    />
                  </button>
                </th>
                {visibleBaseCols.includes("strategicRegion") ? (
                  <th>{tLocale(locale, "entity.strategicRegion", "Strategic Region")}</th>
                ) : null}
                {visibleBaseCols.includes("startingOwners") ? (
                  <th>{tLocale(locale, "v2.ui.87652a4f", "Starting Owners")}</th>
                ) : null}
                {visibleBaseCols.includes("population") ? (
                  <th
                    className="is-num"
                    aria-sort={sortBy === "population" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                  >
                    <button
                      type="button"
                      className={`v2-th-sort-btn is-num ${sortBy === "population" ? "is-active" : ""}`}
                      onClick={() => handleHeaderSort("population")}
                    >
                      <span>{tLocale(locale, "v2.ui.d4fcd397", "Pop")}</span>
                      <LucideIcon
                        name={
                          sortBy === "population"
                            ? sortDir === "desc"
                              ? "arrow-down-wide-narrow"
                              : "arrow-up-narrow-wide"
                            : "chevrons-up-down"
                        }
                        size={13}
                        className={sortBy === "population" ? "" : "v2-th-sort-idle"}
                      />
                    </button>
                  </th>
                ) : null}
                {visibleBaseCols.includes("arable") ? (
                  <th
                    className="is-num"
                    aria-sort={sortBy === "arable" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                  >
                    <button
                      type="button"
                      className={`v2-th-sort-btn is-num ${sortBy === "arable" ? "is-active" : ""}`}
                      onClick={() => handleHeaderSort("arable")}
                    >
                      <span>{tLocale(locale, "v2.ui.7556be19", "Arable")}</span>
                      <LucideIcon
                        name={
                          sortBy === "arable"
                            ? sortDir === "desc"
                              ? "arrow-down-wide-narrow"
                              : "arrow-up-narrow-wide"
                            : "chevrons-up-down"
                        }
                        size={13}
                        className={sortBy === "arable" ? "" : "v2-th-sort-idle"}
                      />
                    </button>
                  </th>
                ) : null}
                {visibleBaseCols.includes("mapi") ? (
                  <th
                    className="is-num"
                    aria-sort={sortBy === "mapi" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                  >
                    <button
                      type="button"
                      className={`v2-th-sort-btn is-num ${sortBy === "mapi" ? "is-active" : ""}`}
                      onClick={() => handleHeaderSort("mapi")}
                    >
                      <span>MAPI</span>
                      <LucideIcon
                        name={
                          sortBy === "mapi"
                            ? sortDir === "desc"
                              ? "arrow-down-wide-narrow"
                              : "arrow-up-narrow-wide"
                            : "chevrons-up-down"
                        }
                        size={13}
                        className={sortBy === "mapi" ? "" : "v2-th-sort-idle"}
                      />
                    </button>
                  </th>
                ) : null}
                {visibleBaseCols.includes("incorporation") ? (
                  <th
                    aria-sort={
                      sortBy === "incorporation" ? (sortDir === "asc" ? "ascending" : "descending") : "none"
                    }
                  >
                    <button
                      type="button"
                      className={`v2-th-sort-btn ${sortBy === "incorporation" ? "is-active" : ""}`}
                      onClick={() => {
                        if (incHasTarget) handleHeaderSort("incorporation");
                        else setIncPanelOpen(true);
                      }}
                    >
                      <span>
                        {tLocale(locale, "v2.ui.5928fd61", "Incorporation")}
                        {incTargetTag ? ` (${incTargetTag})` : ""}
                      </span>
                      <LucideIcon
                        name={
                          sortBy === "incorporation"
                            ? sortDir === "desc"
                              ? "arrow-down-wide-narrow"
                              : "arrow-up-narrow-wide"
                            : "chevrons-up-down"
                        }
                        size={13}
                        className={sortBy === "incorporation" ? "" : "v2-th-sort-idle"}
                      />
                    </button>
                  </th>
                ) : null}
                {visibleResourceCols
                  .filter((k) => availableResourceKeys.includes(k))
                  .map((rKey) => {
                    const icon = buildingIconUrlByKey(rKey);
                    const active = sortBy === rKey;
                    return (
                      <th
                        key={rKey}
                        className="is-num"
                        aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                      >
                        <button
                          type="button"
                          className={`v2-th-sort-btn is-num ${active ? "is-active" : ""}`}
                          onClick={() => handleHeaderSort(rKey)}
                        >
                          <span className="v2-th-res">
                            {icon ? (
                              <img
                                src={icon}
                                alt=""
                                onError={(e) => {
                                  e.currentTarget.style.display = "none";
                                }}
                              />
                            ) : null}
                            <span>{getResourceDisplayName(rKey, i18n, buildingsByKey)}</span>
                          </span>
                          <LucideIcon
                            name={
                              active
                                ? sortDir === "desc"
                                  ? "arrow-down-wide-narrow"
                                  : "arrow-up-narrow-wide"
                                : "chevrons-up-down"
                            }
                            size={13}
                            className={active ? "" : "v2-th-sort-idle"}
                          />
                        </button>
                      </th>
                    );
                  })}
                {visibleBaseCols.includes("keyResources") ? (
                  <th>{tLocale(locale, "v2.ui.2ac96633", "Key Resources")}</th>
                ) : null}
                {visibleBaseCols.includes("traits") ? (
                  <th>{tLocale(locale, "tooltip.section.stateTraits", "State Traits")}</th>
                ) : null}
                {visibleBaseCols.includes("homelands") ? (
                  <th>{tLocale(locale, "v2.ui.60a10607", "Homelands")}</th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {filteredStates.slice(0, visibleRowLimit).map((st) => {
                const isSelected = selectedStates.has(st.key);
                const summary = summarizeStateResources(st);
                const topRes = Object.values(summary.resources)
                  .sort((a, b) => b.totalPotential - a.totalPotential)
                  .slice(0, 5);
                const traits = getStateTraitRecords(st);
                const mapi = getStateMapiBonus(st);
                const deltaByResKey =
                  hasVanillaBaseline && vanillaBaseline && showVanillaDelta
                    ? new Map(
                        compareStateResourcesWithBaseline(st, vanillaBaseline[st.key]).resources.map(
                          (item) => [item.key, item],
                        ),
                      )
                    : null;
                const activeResCols = visibleResourceCols.filter((k) =>
                  availableResourceKeys.includes(k),
                );

                return (
                  <tr key={st.key} className={isSelected ? "is-selected" : ""}>
                    <td>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleSelectState(st.key, true)}
                        aria-label={entityText(i18n, st, "name", st.key)}
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="v2-region-name-btn"
                        onClick={() => openStateDetailWithReturn(st.key)}
                      >
                        {entityText(i18n, st, "name", st.key)}
                      </button>
                    </td>
                    {visibleBaseCols.includes("strategicRegion") ? (
                      <td>
                        <div className="v2-pill-flow">
                          {(st.strategic_regions || []).length > 0 ? (
                            (st.strategic_regions || []).map((sr) => {
                              const srName = entityText(i18n, sr, "name", sr.key);
                              const active = strategicFilter === sr.key;
                              return (
                                <button
                                  key={sr.key}
                                  type="button"
                                  className={`v2-owner-tag-btn ${active ? "is-active" : ""}`}
                                  style={{ fontFamily: "inherit" }}
                                  aria-pressed={active}
                                  title={
                                    tLocale(locale, "v2.ui.98c385dd", "{v0} — Click to {v1} this strategic region", { v0: srName, v1: active ? "clear" : "filter", v2: active ? "取消筛选" : "按该战略区域筛选" })
                                  }
                                  onClick={() =>
                                    setStrategicFilter((prev) => (prev === sr.key ? "" : sr.key))
                                  }
                                >
                                  {srName}
                                </button>
                              );
                            })
                          ) : (
                            <span className="v2-muted">—</span>
                          )}
                        </div>
                      </td>
                    ) : null}
                    {visibleBaseCols.includes("startingOwners") ? (
                      <td>
                        <div className="v2-pill-flow">
                          {(st.starting_owners || []).length > 0 ? (
                            (st.starting_owners || []).map((o) => {
                              const cName = entityText(
                                i18n,
                                o,
                                "name",
                                countryNameByTag.get(o.tag) || o.tag,
                              );
                              const active = ownerFilter === o.tag;
                              return (
                                <button
                                  key={o.tag}
                                  type="button"
                                  className={`v2-owner-tag-btn ${active ? "is-active" : ""}`}
                                  aria-pressed={active}
                                  title={
                                    tLocale(locale, "v2.ui.cf359798", "{v0} ({v1}) — Click to {v2} starting states", { v0: cName, v1: o.tag, v2: active ? "clear" : "filter", v3: active ? "取消筛选" : "筛选该国全部开局地域" })
                                  }
                                  onClick={() =>
                                    setOwnerFilter((prev) => (prev === o.tag ? "" : o.tag))
                                  }
                                >
                                  {o.tag}
                                </button>
                              );
                            })
                          ) : (
                            <span className="v2-muted">—</span>
                          )}
                        </div>
                      </td>
                    ) : null}
                    {visibleBaseCols.includes("population") ? (
                      <td className="is-num">
                        {formatNumber(Number(st.starting_population || 0), locale, 0)}
                      </td>
                    ) : null}
                    {visibleBaseCols.includes("arable") ? (
                      <td className="is-num">{formatNumber(summary.arableLand, locale, 0)}</td>
                    ) : null}
                    {visibleBaseCols.includes("mapi") ? (
                      <td
                        className={`is-num ${
                          mapi > 0 ? "v2-delta-pos" : mapi < 0 ? "v2-delta-neg" : "v2-muted"
                        }`}
                      >
                        {mapi !== 0
                          ? `${mapi > 0 ? "+" : ""}${formatNumber(mapi * 100, locale, 1)}%`
                          : "—"}
                      </td>
                    ) : null}
                    {visibleBaseCols.includes("incorporation") ? (
                      <td>
                        {(() => {
                          const ev = incorporationByStateKey.get(st.key);
                          if (!ev) {
                            return (
                              <button
                                type="button"
                                className="v2-tag"
                                style={{ cursor: "pointer" }}
                                onClick={() => setIncPanelOpen(true)}
                              >
                                {tLocale(locale, "v2.ui.e348f06f", "Select TAG / Culture")}
                              </button>
                            );
                          }
                          const matchedCul = ev.matchedCultureKey
                            ? culturesByKey.get(ev.matchedCultureKey)
                            : null;
                          const matchedName = matchedCul
                            ? entityText(i18n, matchedCul, "name", matchedCul.key)
                            : "";
                          const toneClass = ev.incorporatedAtStart
                            ? "is-positive"
                            : ev.years <= 5
                              ? "is-accent"
                              : "";
                          return (
                            <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                              <span className={`v2-tag tnum ${toneClass}`}>
                                {formatIncorporationShortLabel(ev, locale)}
                              </span>
                              {matchedName && !ev.incorporatedAtStart ? (
                                <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                                  {matchedName}
                                </span>
                              ) : null}
                            </div>
                          );
                        })()}
                      </td>
                    ) : null}
                    {activeResCols.map((rKey) => {
                      const amt = summary.resources[rKey]?.totalPotential ?? 0;
                      const diffItem = deltaByResKey?.get(rKey);
                      const d = diffItem?.delta ?? 0;
                      const showCell = amt > 0 || d !== 0;
                      return (
                        <td
                          key={rKey}
                          className={`is-num ${showCell ? "" : "v2-muted"}`}
                          style={amt > 0 ? { fontWeight: 700 } : undefined}
                          title={
                            diffItem
                              ? `${getResourceDisplayName(rKey, i18n, buildingsByKey)}: ${diffItem.current} (${tLocale(locale, "v2.ui.7cb99835", "Vanilla")} ${diffItem.baseline})`
                              : undefined
                          }
                        >
                          {showCell ? formatNumber(amt, locale, 0) : "—"}
                          {d !== 0 ? (
                            <span
                              className={`v2-inline-delta ${d > 0 ? "v2-delta-pos" : "v2-delta-neg"}`}
                            >
                              ({d > 0 ? `+${d}` : d})
                            </span>
                          ) : null}
                        </td>
                      );
                    })}
                    {visibleBaseCols.includes("keyResources") ? (
                      <td>
                        <div className="v2-mini-res-list">
                          {topRes.map((r) => {
                            const icon = buildingIconUrlByKey(r.key);
                            const diffItem = deltaByResKey?.get(r.key);
                            const d = diffItem?.delta ?? 0;
                            return (
                              <span
                                key={r.key}
                                className="v2-mini-res"
                                title={
                                  diffItem
                                    ? `${getResourceDisplayName(r.key, i18n, buildingsByKey)}: ${diffItem.current} (${tLocale(locale, "v2.ui.7cb99835", "Vanilla")} ${diffItem.baseline})`
                                    : getResourceDisplayName(r.key, i18n, buildingsByKey)
                                }
                              >
                                {icon ? (
                                  <img
                                    src={icon}
                                    alt=""
                                    onError={(e) => {
                                      e.currentTarget.style.display = "none";
                                    }}
                                  />
                                ) : null}
                                <span>{r.totalPotential}</span>
                                {d !== 0 ? (
                                  <span
                                    className={`v2-inline-delta ${
                                      d > 0 ? "v2-delta-pos" : "v2-delta-neg"
                                    }`}
                                  >
                                    ({d > 0 ? `+${d}` : d})
                                  </span>
                                ) : null}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                    ) : null}
                    {visibleBaseCols.includes("traits") ? (
                      <td>
                        <div className="v2-pill-flow">
                          {mapi !== 0 ? (
                            <span className="v2-tag is-accent tnum">
                              MAPI {mapi > 0 ? "+" : ""}
                              {formatNumber(mapi * 100, locale, 1)}%
                            </span>
                          ) : null}
                          {traits.map((tr) => {
                            const trName = entityText(i18n, tr, "name", tr.key);
                            const isTraitActive = selectedTraitFilters.includes(tr.key);
                            const isTraitMatched =
                              hasTraitHighlightActive &&
                              traitMatchesCriteria(tr, activeTraitSelection, i18n);
                            return (
                              <EntityPill
                                key={tr.key}
                                label={trName}
                                colorGroup={2}
                                iconSrc={stateTraitIconUrl(tr, manifest.id)}
                                className={
                                  isTraitMatched
                                    ? "v2-trait-pill-active"
                                    : hasTraitHighlightActive
                                      ? "v2-trait-pill-dimmed"
                                      : ""
                                }
                                onClick={() => handleFocusTraitFromPill(tr.key)}
                                tooltipTitle={trName}
                                tooltipContent={
                                  <StateTraitDetailBlock
                                    trait={tr}
                                    i18n={i18n}
                                    siteId={manifest.id}
                                    technologiesByKey={technologiesByKey}
                                    showHeader={false}
                                    showCategories
                                    ownerStates={statesByTraitKey.get(tr.key)}
                                    excludeStateKey={st.key}
                                    actionHint={
                                      isTraitActive
                                        ? tLocale(locale, "v2.ui.b09cd637", "Click pill to remove this trait filter")
                                        : tLocale(locale, "v2.ui.0427dce9", "Click pill to filter & highlight all states with this trait on map")
                                    }
                                  />
                                }
                              />
                            );
                          })}
                        </div>
                      </td>
                    ) : null}
                    {visibleBaseCols.includes("homelands") ? (
                      <td>
                        <div className="v2-pill-flow">
                          {(st.homeland_cultures || []).map((c) => {
                            const key = typeof c === "string" ? c : c.key;
                            const label = typeof c === "string" ? c : entityText(i18n, c, "name", key);
                            return (
                              <EntityPill
                                key={key}
                                label={label}
                                colorGroup={10}
                                iconSrc="/assets/concept-icons/state_homelands.png"
                                interactive={false}
                              />
                            );
                          })}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filteredStates.length === 0 && !chunksLoading ? (
          <p className="v2-muted" style={{ padding: "16px 14px", margin: 0, fontSize: "var(--text-sm)" }}>
            {t("v2.noResults")}
          </p>
        ) : null}

        {filteredStates.length > visibleRowLimit ? (
          <div style={{ padding: "10px 14px", display: "flex", gap: 8, justifyContent: "center", borderTop: "1px solid var(--vic-border-subtle)" }}>
            <button
              type="button"
              className="v2-btn is-sm"
              onClick={() => setVisibleRowLimit((n) => n + 100)}
            >
              {tLocale(locale, "v2.ui.f52ca304", "Load More ({v0} remaining)", { v0: filteredStates.length - visibleRowLimit })}
            </button>
            <button
              type="button"
              className="v2-btn is-sm"
              onClick={() => setVisibleRowLimit(filteredStates.length)}
            >
              {tLocale(locale, "v2.ui.04d86f4c", "Show All")}
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
