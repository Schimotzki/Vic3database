import { isChineseLocale } from "@/core/locales-config";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { InteractiveMapCanvas } from "@/components/InteractiveMapCanvas";
import { LucideIcon } from "@/components/LucideIcon";
import {
  COUNTRY_DETAIL_TAB_KEYS,
  CountryDetailView,
  type CountryDetailTabKey,
} from "@/components/country/CountryDetailView";
import { useApp } from "@/core/app-context";
import {
  loadCountryFlags,
  loadMapData,
  loadVectorMapTopology,
} from "@/core/data-loader";
import {
  COUNTRY_FLAG_FILTERS,
  COUNTRY_TIER_ORDER,
  COUNTRY_TYPE_ORDER,
  STRATEGIC_REGION_CONTINENT_GROUPS,
  getCountryCapitalKey,
  getCountryColorHex,
  getCountryCultureTraits,
  getCountryDefaultFlagUrl,
  getCountryDisplayName,
  getCountryLocationStrategicRegions,
  getCountryMapTerritory,
  getCountryPrimaryCultureKeys,
  getCountryStartingPopulation,
  getCountryStartingStateCount,
  getStrategicRegionContinentKey,
  isCivilWarCountry,
  isCountryFlagTrue,
  isEasterEggCountry,
  matchesCountryFilters,
  sortCountries,
  type CountryEngineContext,
  type CountryFilterState,
  type CountryFlagFilterKey,
  type CountrySortDir,
  type CountrySortKey,
} from "@/core/domain/country-engine";
import { collectCountryCandidateCultures } from "@/core/domain/incorporation-engine";
import { entityText, formatNumber, localizedCompare, tLocale, pickBilingualText } from "@/core/i18n";
import type { MapLayerMode } from "@/core/map/map-layers";
import { normalizeModChange, siteDisplayTitle } from "@/core/site-manifest";
import { setSitePreference, useSitePreferences } from "@/core/site-preferences";
import type {
  BuildingRecord,
  CountryFlagEntry,
  CountryRecord,
  CultureRecord,
  CultureTraitRef,
  GeographicRegionRecord,
  IdeologyRecord,
  InterestGroupRecord,
  LawAmendmentRecord,
  LawGroupRecord,
  LawRecord,
  MapDataPayload,
  ReligionRecord,
  StateRegionRecord,
  StrategicRegionRecord,
  VectorMapTopology,
} from "@/core/types";
import "@/styles/region-map.css";
import "@/styles/country.css";

const PAGE_BATCH_SIZE = 80;
const COUNTRY_MAP_ALLOWED_LAYERS: MapLayerMode[] = ["owner", "incorporation"];
const OMIT_DECENTRALIZED_STORAGE_KEY = "vicdata-omit-decentralized-tags";
const VALID_SORT_KEYS: readonly CountrySortKey[] = ["rank", "states", "population", "tier", "name", "tag"];

function parseCsvSet(raw: string | null): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
  );
}

function parseFlagCsvSet(raw: string | null): Set<CountryFlagFilterKey> {
  const valid = new Set<string>(COUNTRY_FLAG_FILTERS);
  const out = new Set<CountryFlagFilterKey>();
  for (const item of parseCsvSet(raw)) {
    if (valid.has(item)) out.add(item as CountryFlagFilterKey);
  }
  return out;
}

function readStoredOmitDecentralized(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(OMIT_DECENTRALIZED_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function persistOmitDecentralized(value: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(OMIT_DECENTRALIZED_STORAGE_KEY, value ? "true" : "false");
  } catch {
    // Ignore storage access errors
  }
}

function parseCountryRoute(routePath: string): {
  tag: string;
  tab: CountryDetailTabKey;
  subtab: string;
} {
  const parts = routePath
    .replace(/^\/+|\/+$/g, "")
    .split("/")
    .map((p) => decodeURIComponent(p));
  if (parts[0] !== "country" || !parts[1]) {
    return { tag: "", tab: "variants", subtab: "" };
  }
  const tag = parts[1].toUpperCase();
  const rawTab = (parts[2] || "variants") as CountryDetailTabKey;
  const tab = COUNTRY_DETAIL_TAB_KEYS.includes(rawTab) ? rawTab : "variants";
  const subtab = parts[3] || "";
  return { tag, tab, subtab };
}

function toggleSetValue<T>(prev: Set<T>, val: T): Set<T> {
  const next = new Set(prev);
  if (next.has(val)) next.delete(val);
  else next.add(val);
  return next;
}

function fallbackFlagUrl(src: string): string {
  if (src.startsWith("/vc/assets/")) return src.slice(3);
  return "";
}

export function CountryBoardPage() {
  const {
    route,
    manifest,
    locale,
    version,
    versionConfig,
    dataset,
    i18n,
    navigate,
    ensureChunks,
    t,
  } = useApp();

  const isEn = !isChineseLocale(locale);
  const parsed = useMemo(() => parseCountryRoute(route.routePath), [route.routePath]);
  const isDetailPage = Boolean(parsed.tag);

  // Base chunks & lazy tab chunks
  const [loadingBase, setLoadingBase] = useState(true);
  const [tabChunkLoading, setTabChunkLoading] = useState(false);
  const [flagMap, setFlagMap] = useState<Record<string, CountryFlagEntry>>({});
  const [mapData, setMapData] = useState<MapDataPayload | null>(null);
  const [vectorTopology, setVectorTopology] = useState<VectorMapTopology | null>(null);
  const [mapLoading, setMapLoading] = useState(false);

  // Board UI state (initialized from URL query + persisted preferences)
  const [search, setSearch] = useState(() => route.query.get("q") || "");
  const [flags, setFlags] = useState<Set<CountryFlagFilterKey>>(() =>
    parseFlagCsvSet(route.query.get("flags")),
  );
  const [types, setTypes] = useState<Set<string>>(() => parseCsvSet(route.query.get("types")));
  const [tiers, setTiers] = useState<Set<string>>(() => parseCsvSet(route.query.get("tiers")));
  const [strategicRegionsFilter, setStrategicRegionsFilter] = useState<Set<string>>(() =>
    parseCsvSet(route.query.get("sr")),
  );
  const [heritageGroupsFilter, setHeritageGroupsFilter] = useState<Set<string>>(() =>
    parseCsvSet(route.query.get("hg")),
  );
  const [heritagesFilter, setHeritagesFilter] = useState<Set<string>>(() =>
    parseCsvSet(route.query.get("h")),
  );
  const [languageGroupsFilter, setLanguageGroupsFilter] = useState<Set<string>>(() =>
    parseCsvSet(route.query.get("lg")),
  );
  const [languagesFilter, setLanguagesFilter] = useState<Set<string>>(() =>
    parseCsvSet(route.query.get("l")),
  );
  const [traditionFilter, setTraditionFilter] = useState(() => route.query.get("tr") || "");
  const [modChangeKinds, setModChangeKinds] = useState<Set<string>>(() =>
    parseCsvSet(route.query.get("mc")),
  );
  const { prefs: sitePrefs } = useSitePreferences();
  const [omitDecentralized, setOmitDecentralized] = useState<boolean>(() => {
    const param = route.query.get("omit");
    if (param === "1") return true;
    if (param === "0") return false;
    return readStoredOmitDecentralized();
  });

  const prevSiteOmitDecentRef = useRef(sitePrefs.omitDecentralizedTags);
  useEffect(() => {
    if (prevSiteOmitDecentRef.current !== sitePrefs.omitDecentralizedTags) {
      prevSiteOmitDecentRef.current = sitePrefs.omitDecentralizedTags;
      setOmitDecentralized(sitePrefs.omitDecentralizedTags);
    }
  }, [sitePrefs.omitDecentralizedTags]);

  const updateOmitDecentralized = useCallback((next: boolean) => {
    setOmitDecentralized(next);
    persistOmitDecentralized(next);
    prevSiteOmitDecentRef.current = next;
    setSitePreference("omitDecentralizedTags", next);
  }, []);
  const [sortBy, setSortBy] = useState<CountrySortKey>(() => {
    const raw = (route.query.get("sort") || "") as CountrySortKey;
    return VALID_SORT_KEYS.includes(raw) ? raw : "rank";
  });
  const [sortDir, setSortDir] = useState<CountrySortDir>(() => {
    const rawDir = route.query.get("dir");
    if (rawDir === "asc" || rawDir === "desc") return rawDir;
    const rawSort = (route.query.get("sort") || "") as CountrySortKey;
    return !rawSort || rawSort === "rank" || rawSort === "name" || rawSort === "tag" ? "asc" : "desc";
  });
  const [filtersExpanded, setFiltersExpanded] = useState(() =>
    Boolean(
      route.query.get("types") ||
        route.query.get("tiers") ||
        route.query.get("sr") ||
        route.query.get("hg") ||
        route.query.get("h") ||
        route.query.get("lg") ||
        route.query.get("l") ||
        route.query.get("tr") ||
        route.query.get("mc"),
    ),
  );
  const [mapVisible, setMapVisible] = useState(() =>
    typeof window === "undefined" ? true : window.innerWidth > 1120,
  );
  const [mapLayerMode, setMapLayerMode] = useState<MapLayerMode>(() =>
    route.query.get("layer") === "incorporation" ? "incorporation" : "owner",
  );
  const [selectedTag, setSelectedTag] = useState(() => (route.query.get("sel") || "").toUpperCase());
  const [visibleLimit, setVisibleLimit] = useState(PAGE_BATCH_SIZE);

  const listSectionRef = useRef<HTMLElement | null>(null);
  const pendingScrollTagRef = useRef("");
  const lastBoardQueryRef = useRef<Record<string, string>>({});

  // Load core chunks (including `law` so 1836 dynamic name `has_law_or_variant` resolves accurately) & flags
  useEffect(() => {
    let cancelled = false;
    setLoadingBase(true);
    const baseChunks = ["country", "culture", "region", "religion", "building", "law"];
    Promise.all([
      ensureChunks(baseChunks),
      loadCountryFlags(route.siteId, version, versionConfig),
    ])
      .then(([, loadedFlags]) => {
        if (cancelled) return;
        setFlagMap(loadedFlags);
        setLoadingBase(false);
      })
      .catch(() => {
        if (!cancelled) setLoadingBase(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks, route.siteId, version, versionConfig]);

  // Lazy-load detail tab chunks with explicit loading indicator
  useEffect(() => {
    if (!isDetailPage) {
      setTabChunkLoading(false);
      return;
    }
    const needed: string[] = ["achievement"];
    if (parsed.tab === "technology") needed.push("technology");
    else if (parsed.tab === "laws") needed.push("law");
    else if (parsed.tab === "interest-groups") needed.push("ideology");
    else if (parsed.tab === "flavor") needed.push("party", "content", "event");
    else if (parsed.tab === "characters") needed.push("character");

    const available = dataset?.index?.chunks;
    const loaded = dataset?.loadedChunks;
    const missing = needed.filter(
      (chunk) => (!available || Boolean(available[chunk])) && (!loaded || !loaded.has(chunk)),
    );
    if (missing.length === 0) {
      setTabChunkLoading(false);
      return;
    }

    let cancelled = false;
    setTabChunkLoading(true);
    ensureChunks(missing)
      .then(() => {
        if (!cancelled) setTabChunkLoading(false);
      })
      .catch(() => {
        if (!cancelled) setTabChunkLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isDetailPage, parsed.tab, ensureChunks, dataset?.index?.chunks, dataset?.loadedChunks]);

  // Silently sync board filters, sort & map selection to URL query via replaceState (shareable & preserved on back)
  useEffect(() => {
    if (isDetailPage || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const nextRecord: Record<string, string> = {};
    const setOrDel = (k: string, val: string) => {
      if (val) {
        params.set(k, val);
        nextRecord[k] = val;
      } else {
        params.delete(k);
      }
    };
    setOrDel("q", search.trim());
    setOrDel("flags", [...flags].join(","));
    setOrDel("types", [...types].join(","));
    setOrDel("tiers", [...tiers].join(","));
    setOrDel("sr", [...strategicRegionsFilter].join(","));
    setOrDel("hg", [...heritageGroupsFilter].join(","));
    setOrDel("h", [...heritagesFilter].join(","));
    setOrDel("lg", [...languageGroupsFilter].join(","));
    setOrDel("l", [...languagesFilter].join(","));
    setOrDel("tr", traditionFilter);
    setOrDel("mc", [...modChangeKinds].join(","));
    setOrDel("omit", omitDecentralized ? "1" : "");
    setOrDel("sort", sortBy !== "rank" ? sortBy : "");
    const defaultDir: CountrySortDir = sortBy === "rank" || sortBy === "name" || sortBy === "tag" ? "asc" : "desc";
    setOrDel("dir", sortDir !== defaultDir ? sortDir : "");
    setOrDel("sel", selectedTag);
    setOrDel("layer", mapLayerMode !== "owner" ? mapLayerMode : "");

    lastBoardQueryRef.current = nextRecord;
    const qs = params.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
    const curUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== curUrl) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, [
    isDetailPage,
    search,
    flags,
    types,
    tiers,
    strategicRegionsFilter,
    heritageGroupsFilter,
    heritagesFilter,
    languageGroupsFilter,
    languagesFilter,
    traditionFilter,
    modChangeKinds,
    omitDecentralized,
    sortBy,
    sortDir,
    selectedTag,
    mapLayerMode,
  ]);

  // Load vector map & raster fallback when board map is visible
  useEffect(() => {
    if (isDetailPage || !mapVisible || !manifest.modules.showMap) return;
    let cancelled = false;
    setMapLoading(true);
    Promise.all([
      loadMapData(route.siteId, version),
      loadVectorMapTopology(route.siteId, version),
    ])
      .then(([md, topo]) => {
        if (cancelled) return;
        setMapData(md);
        setVectorTopology(topo);
        setMapLoading(false);
      })
      .catch(() => {
        if (!cancelled) setMapLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isDetailPage, mapVisible, manifest.modules.showMap, route.siteId, version]);

  // Update page title on board view
  useEffect(() => {
    if (isDetailPage) return;
    const siteName = siteDisplayTitle(manifest, locale);
    document.title = `${tLocale(locale, "nav.country", "Countries")} - ${siteName}`;
  }, [isDetailPage, manifest, locale, isEn, i18n]);

  // Lookup maps
  const countries = dataset?.countries || [];
  const stateRegions = dataset?.stateRegions || [];
  const strategicRegions = dataset?.strategicRegions || [];
  const geographicRegions = dataset?.geographicRegions || [];
  const cultures = dataset?.cultures || [];
  const buildings = dataset?.buildings || [];
  const religions = dataset?.religions || [];
  const laws = dataset?.laws || [];
  const lawGroups = dataset?.lawGroups || [];
  const lawAmendments = dataset?.lawAmendments || [];
  const technologies = dataset?.technologies || [];
  const interestGroups = dataset?.interestGroups || [];
  const ideologies = dataset?.ideologies || [];
  const parties = dataset?.parties || [];
  const journalEntries = dataset?.journalEntries || [];
  const journalEntryGroups = dataset?.journalEntryGroups || [];
  const decisions = dataset?.decisions || [];
  const contentByCountry = dataset?.contentByCountry || {};
  const characters = dataset?.characters || [];
  const characterRefs = dataset?.characterRefs || null;
  const characterPortraits = dataset?.characterPortraits || {};

  // Merge events & contentEvents (VC stores events inside content chunk's `contentEvents`)
  const mergedEvents = useMemo(() => {
    const map = new Map<string, (typeof dataset extends null ? never : NonNullable<typeof dataset>["events"][number])>();
    for (const ev of dataset?.events || []) {
      const k = ev.key || ev.id || "";
      if (k) map.set(k, ev);
    }
    for (const ev of dataset?.contentEvents || []) {
      const k = ev.key || ev.id || "";
      if (k && !map.has(k)) map.set(k, ev);
    }
    return [...map.values()];
  }, [dataset?.events, dataset?.contentEvents]);

  const byTag = useMemo(() => new Map<string, CountryRecord>(countries.map((c) => [c.tag, c])), [countries]);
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
  const byCulture = useMemo(
    () => new Map<string, CultureRecord>(cultures.map((c) => [c.key, c])),
    [cultures],
  );
  const byBuilding = useMemo(
    () => new Map<string, BuildingRecord>(buildings.map((b) => [b.key, b])),
    [buildings],
  );
  const byReligion = useMemo(
    () => new Map<string, ReligionRecord>(religions.map((r) => [r.key, r])),
    [religions],
  );
  const byLaw = useMemo(() => new Map<string, LawRecord>(laws.map((l) => [l.key, l])), [laws]);
  const lawGroupsByKey = useMemo(
    () => new Map<string, LawGroupRecord>(lawGroups.map((g) => [g.key, g])),
    [lawGroups],
  );
  const amendmentsByKey = useMemo(
    () => new Map<string, LawAmendmentRecord>(lawAmendments.map((a) => [a.key, a])),
    [lawAmendments],
  );
  const byInterestGroup = useMemo(
    () => new Map<string, InterestGroupRecord>(interestGroups.map((ig) => [ig.key, ig])),
    [interestGroups],
  );
  const byIdeology = useMemo(
    () => new Map<string, IdeologyRecord>(ideologies.map((id) => [id.key, id])),
    [ideologies],
  );

  const engineCtx = useMemo<CountryEngineContext>(
    () => ({
      i18n,
      siteId: route.siteId,
      byTag,
      byStateRegion,
      byStrategicRegion,
      byGeographicRegion,
      byCulture,
      byLaw,
    }),
    [i18n, route.siteId, byTag, byStateRegion, byStrategicRegion, byGeographicRegion, byCulture, byLaw],
  );

  // Precompute 1836 starting display names once per dataset/locale
  const displayNameMap = useMemo(() => {
    const map = new Map<string, { displayName: string; baseName: string }>();
    for (const c of countries) {
      const res = getCountryDisplayName(c, engineCtx);
      map.set(c.tag, { displayName: res.displayName, baseName: res.baseName });
    }
    return map;
  }, [countries, engineCtx]);

  // Flat tag -> 1836 dynamic name map passed directly to InteractiveMapCanvas
  const countryDisplayNameByTag = useMemo(() => {
    const map = new Map<string, string>();
    for (const [tag, entry] of displayNameMap.entries()) {
      map.set(tag, entry.displayName);
    }
    return map;
  }, [displayNameMap]);

  // Available filter option buckets
  const filterOptions = useMemo(() => {
    const typeSet = new Set<string>();
    const tierSet = new Set<string>();
    const srMap = new Map<string, StrategicRegionRecord>();
    const hgMap = new Map<string, CultureTraitRef>();
    const hMap = new Map<string, CultureTraitRef>();
    const lgMap = new Map<string, CultureTraitRef>();
    const lMap = new Map<string, CultureTraitRef>();
    const trMap = new Map<string, CultureTraitRef>();
    let hasModChanges = false;

    for (const c of countries) {
      if (c.countryType) typeSet.add(c.countryType);
      if (c.tier) tierSet.add(c.tier);
      for (const sr of getCountryLocationStrategicRegions(c, byStateRegion, byStrategicRegion)) {
        if (!srMap.has(sr.key)) srMap.set(sr.key, sr);
      }
      const traits = getCountryCultureTraits(c, byCulture);
      for (const x of traits.heritageGroups) if (!hgMap.has(x.key)) hgMap.set(x.key, x);
      for (const x of traits.heritages) if (!hMap.has(x.key)) hMap.set(x.key, x);
      for (const x of traits.languageGroups) if (!lgMap.has(x.key)) lgMap.set(x.key, x);
      for (const x of traits.languages) if (!lMap.has(x.key)) lMap.set(x.key, x);
      for (const x of traits.traditions) if (!trMap.has(x.key)) trMap.set(x.key, x);
      if (route.siteId !== "vic3" && normalizeModChange(c, route.siteId)) hasModChanges = true;
    }

    const sortByLoc = <T extends { key: string; loc?: Record<string, string | undefined> }>(
      arr: T[],
    ) =>
      arr.sort((a, b) =>
        localizedCompare(entityText(i18n, a, "name", a.key), entityText(i18n, b, "name", b.key), locale),
      );

    return {
      types: [...typeSet].sort(
        (a, b) =>
          (COUNTRY_TYPE_ORDER.indexOf(a) === -1 ? 99 : COUNTRY_TYPE_ORDER.indexOf(a)) -
          (COUNTRY_TYPE_ORDER.indexOf(b) === -1 ? 99 : COUNTRY_TYPE_ORDER.indexOf(b)),
      ),
      tiers: [...tierSet].sort(
        (a, b) =>
          (COUNTRY_TIER_ORDER.indexOf(a) === -1 ? 99 : COUNTRY_TIER_ORDER.indexOf(a)) -
          (COUNTRY_TIER_ORDER.indexOf(b) === -1 ? 99 : COUNTRY_TIER_ORDER.indexOf(b)),
      ),
      strategicRegions: sortByLoc([...srMap.values()]),
      heritageGroups: sortByLoc([...hgMap.values()]),
      heritages: sortByLoc([...hMap.values()]),
      languageGroups: sortByLoc([...lgMap.values()]),
      languages: sortByLoc([...lMap.values()]),
      traditions: sortByLoc([...trMap.values()]),
      hasModChanges,
    };
  }, [countries, byStateRegion, byStrategicRegion, byCulture, route.siteId, i18n, locale]);

  // Linked child trait lists filtered by selected parent groups
  const visibleHeritageOptions = useMemo(() => {
    if (heritageGroupsFilter.size === 0) return filterOptions.heritages;
    return filterOptions.heritages.filter((h) => h.group_key && heritageGroupsFilter.has(h.group_key));
  }, [filterOptions.heritages, heritageGroupsFilter]);

  const visibleLanguageOptions = useMemo(() => {
    if (languageGroupsFilter.size === 0) return filterOptions.languages;
    return filterOptions.languages.filter((l) => l.group_key && languageGroupsFilter.has(l.group_key));
  }, [filterOptions.languages, languageGroupsFilter]);

  const strategicRegionGroups = useMemo(() => {
    const byContinent = new Map<string, StrategicRegionRecord[]>(
      STRATEGIC_REGION_CONTINENT_GROUPS.map((g) => [g.key, []]),
    );
    const other: StrategicRegionRecord[] = [];
    for (const sr of filterOptions.strategicRegions) {
      const ck = getStrategicRegionContinentKey(sr.key);
      if (ck !== "other" && byContinent.has(ck)) {
        byContinent.get(ck)!.push(sr);
      } else {
        other.push(sr);
      }
    }
    const groups: Array<{ key: string; label: string; regions: StrategicRegionRecord[] }> = [];
    for (const g of STRATEGIC_REGION_CONTINENT_GROUPS) {
      const list = byContinent.get(g.key) || [];
      if (list.length === 0) continue;
      // Preserve canonical region order inside each continent
      const orderIdx = new Map(g.regions.map((rk, i) => [rk, i]));
      list.sort((a, b) => (orderIdx.get(a.key) ?? 999) - (orderIdx.get(b.key) ?? 999));
      groups.push({
        key: g.key,
        label: t(`continent.${g.key}`, pickBilingualText(locale, g.fallbackZh, g.fallbackEn)),
        regions: list,
      });
    }
    if (other.length > 0) {
      groups.push({
        key: "other",
        label: t("filter.other", "Other"),
        regions: other,
      });
    }
    return groups;
  }, [filterOptions.strategicRegions, t, isEn]);

  const filterState = useMemo<CountryFilterState>(
    () => ({
      search,
      flags,
      types,
      tiers,
      strategicRegions: strategicRegionsFilter,
      heritageGroups: heritageGroupsFilter,
      heritages: heritagesFilter,
      languageGroups: languageGroupsFilter,
      languages: languagesFilter,
      tradition: traditionFilter,
      modChangeKinds,
      omitDecentralized,
      sortBy,
      sortDir,
    }),
    [
      search,
      flags,
      types,
      tiers,
      strategicRegionsFilter,
      heritageGroupsFilter,
      heritagesFilter,
      languageGroupsFilter,
      languagesFilter,
      traditionFilter,
      modChangeKinds,
      omitDecentralized,
      sortBy,
      sortDir,
    ],
  );

  const filteredCountries = useMemo(() => {
    const matched = countries.filter((c) => matchesCountryFilters(c, filterState, engineCtx, displayNameMap));
    return sortCountries(matched, sortBy, sortDir, engineCtx, displayNameMap);
  }, [countries, filterState, engineCtx, displayNameMap, sortBy, sortDir]);

  // Reset pagination when filters change
  useEffect(() => {
    setVisibleLimit(PAGE_BATCH_SIZE);
  }, [filterState]);

  const nonOmitFilterCount =
    flags.size +
    types.size +
    tiers.size +
    strategicRegionsFilter.size +
    heritageGroupsFilter.size +
    heritagesFilter.size +
    languageGroupsFilter.size +
    languagesFilter.size +
    (traditionFilter ? 1 : 0) +
    modChangeKinds.size;

  const activeFilterCount = nonOmitFilterCount + (omitDecentralized ? 1 : 0);

  const clearAllFilters = useCallback(() => {
    setSearch("");
    setFlags(new Set());
    setTypes(new Set());
    setTiers(new Set());
    setStrategicRegionsFilter(new Set());
    setHeritageGroupsFilter(new Set());
    setHeritagesFilter(new Set());
    setLanguageGroupsFilter(new Set());
    setLanguagesFilter(new Set());
    setTraditionFilter("");
    setModChangeKinds(new Set());
    updateOmitDecentralized(false);
    setSelectedTag("");
    setMapLayerMode("owner");
  }, [updateOmitDecentralized]);

  const selectedCountry = selectedTag ? byTag.get(selectedTag) || null : null;
  const selectedIndexInFiltered = useMemo(
    () => (selectedTag ? filteredCountries.findIndex((c) => c.tag === selectedTag) : -1),
    [selectedTag, filteredCountries],
  );
  const selectedExcludedByFilter = Boolean(selectedCountry && selectedIndexInFiltered === -1);

  const selectedTerritory = useMemo(
    () => getCountryMapTerritory(selectedCountry, byGeographicRegion),
    [selectedCountry, byGeographicRegion],
  );

  const selectedStateKeysForMap = useMemo(
    () => new Set<string>(selectedTerritory.keys),
    [selectedTerritory],
  );

  // Non-starting formable/releasable country (e.g., HRE Central Europe) switches map to crisp vector focus highlight
  const highlightTerritoryForMap = useMemo(() => {
    if (
      !selectedCountry ||
      mapLayerMode !== "owner" ||
      (selectedTerritory.kind !== "formation" && selectedTerritory.kind !== "release") ||
      selectedTerritory.keys.length === 0
    ) {
      return null;
    }
    return {
      keys: selectedStateKeysForMap,
      color: getCountryColorHex(selectedCountry) || "#d8b464",
      label: displayNameMap.get(selectedCountry.tag)?.displayName || selectedCountry.tag,
      kind: selectedTerritory.kind,
    };
  }, [selectedCountry, mapLayerMode, selectedTerritory, selectedStateKeysForMap, displayNameMap]);

  const selectedOwnerTagForMap = useMemo(() => {
    if (!selectedCountry || mapLayerMode !== "owner" || selectedTerritory.kind !== "starting") return "";
    return selectedCountry.tag;
  }, [selectedCountry, mapLayerMode, selectedTerritory.kind]);

  const visibleStateKeysForMap = useMemo(() => {
    if (mapLayerMode === "incorporation") return null;
    if (highlightTerritoryForMap) return null;
    // When ONLY "Hide Decentralized Powers" is enabled, keep all states visible so decentralized powers show in clean white
    if (nonOmitFilterCount === 0 && !search.trim()) return null;
    const set = new Set<string>();
    for (const c of filteredCountries) {
      for (const stKey of getCountryMapTerritory(c, byGeographicRegion).keys) set.add(stKey);
    }
    return set.size > 0 ? set : null;
  }, [mapLayerMode, highlightTerritoryForMap, nonOmitFilterCount, search, filteredCountries, byGeographicRegion]);

  const focusStateKey = useMemo(() => {
    if (!selectedCountry || mapLayerMode === "incorporation") return "";
    return getCountryCapitalKey(selectedCountry) || selectedTerritory.keys[0] || "";
  }, [selectedCountry, mapLayerMode, selectedTerritory]);

  const selectedCountryCultures = useMemo(
    () => (selectedCountry ? collectCountryCandidateCultures(selectedCountry) : []),
    [selectedCountry],
  );

  // Auto-expand pagination and scroll to the card when a country is clicked from the map
  useEffect(() => {
    const targetTag = pendingScrollTagRef.current;
    if (!targetTag || targetTag !== selectedTag || isDetailPage) return;
    if (selectedIndexInFiltered === -1) {
      pendingScrollTagRef.current = "";
      return;
    }
    if (selectedIndexInFiltered >= visibleLimit) {
      setVisibleLimit(Math.max(visibleLimit, selectedIndexInFiltered + 12));
      return;
    }
    pendingScrollTagRef.current = "";
    window.requestAnimationFrame(() => {
      const container = listSectionRef.current;
      const el = container?.querySelector<HTMLElement>(
        `[data-country-tag="${CSS.escape(targetTag)}"]`,
      );
      el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }, [selectedTag, selectedIndexInFiltered, visibleLimit, isDetailPage]);

  const handleMapToggleState = useCallback(
    (stateKey: string) => {
      const st = byStateRegion.get(stateKey);
      const ownerTag = st?.starting_owners?.[0]?.tag || "";
      if (ownerTag && byTag.has(ownerTag)) {
        setSelectedTag((prev) => {
          const next = prev === ownerTag ? "" : ownerTag;
          if (next) pendingScrollTagRef.current = next;
          return next;
        });
      }
    },
    [byStateRegion, byTag],
  );

  const handleMapOpenState = useCallback(
    (stateKey: string) => {
      const st = byStateRegion.get(stateKey);
      const ownerTag = st?.starting_owners?.[0]?.tag || "";
      if (ownerTag && byTag.has(ownerTag)) {
        navigate(`/country/${encodeURIComponent(ownerTag)}`);
      } else {
        navigate(`/state-region/${encodeURIComponent(stateKey)}`);
      }
    },
    [byStateRegion, byTag, navigate],
  );

  const flagFilterLabel = (key: CountryFlagFilterKey): string => {
    const map: Record<CountryFlagFilterKey, { i18nKey: string; zh: string; en: string }> = {
      existsAtStart: { i18nKey: "board.country.filter.type.existsAtStart", zh: "开局存在", en: "Exists at Start" },
      isReleasable: { i18nKey: "board.country.filter.type.isReleasable", zh: "可释放", en: "Releasable" },
      isMinorFormable: { i18nKey: "board.country.filter.type.isMinorFormable", zh: "次要统一", en: "Minor Formable" },
      isMajorFormable: { i18nKey: "board.country.filter.type.isMajorFormable", zh: "重大统一", en: "Major Formable" },
      isDualHeritage: { i18nKey: "board.country.filter.type.isDualHeritage", zh: "双传承", en: "Dual Heritage" },
      isSpecial: { i18nKey: "board.country.filter.type.isFantasy", zh: "幻想中的国家", en: "Fantasy-esque Nations" },
      isCivilWar: { i18nKey: "board.country.filter.type.isCivilWar", zh: "内战国家", en: "Civil War" },
    };
    const item = map[key];
    return t(item.i18nKey, pickBilingualText(locale, item.zh, item.en));
  };

  const countryTypeLabel = (typeKey: string): string =>
    t(`enum.countryType.${typeKey}`, typeKey);

  const countryTierLabel = (tierKey: string): string =>
    t(`enum.tier.${tierKey}`, tierKey);

  // Detail route rendering
  if (isDetailPage) {
    const targetCountry = byTag.get(parsed.tag);
    if (loadingBase && !targetCountry) {
      return (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.ea1bc62a", "Loading country dataset…")}
          </p>
        </div>
      );
    }
    if (!targetCountry) {
      return (
        <div className="v2-card v2-country-not-found">
          <h2>{tLocale(locale, "v2.ui.cc4900dc", "Country Not Found: {v0}", { v0: parsed.tag })}</h2>
          <p className="v2-muted">
            {tLocale(locale, "v2.ui.63536080", "The requested country tag does not exist in the active library/version.")}
          </p>
          <button type="button" className="v2-btn-primary" onClick={() => navigate("/country")}>
            <LucideIcon name="arrow-left" size={15} />
            <span>{tLocale(locale, "v2.ui.02c6bec0", "Back to Countries")}</span>
          </button>
        </div>
      );
    }

    const hasCharModule = Boolean(dataset?.index?.chunks?.character);

    return (
      <CountryDetailView
        country={targetCountry}
        activeTab={parsed.tab}
        subtab={parsed.subtab}
        flagMap={flagMap}
        byTag={byTag}
        byCulture={byCulture}
        byStateRegion={byStateRegion}
        byStrategicRegion={byStrategicRegion}
        byGeographicRegion={byGeographicRegion}
        byBuilding={byBuilding}
        byReligion={byReligion}
        byLaw={byLaw}
        lawGroupsByKey={lawGroupsByKey}
        amendmentsByKey={amendmentsByKey}
        byInterestGroup={byInterestGroup}
        byIdeology={byIdeology}
        technologies={technologies}
        parties={parties}
        journalEntries={journalEntries}
        journalEntryGroups={journalEntryGroups}
        events={mergedEvents}
        decisions={decisions}
        contentByCountry={contentByCountry}
        characters={characters}
        characterRefs={characterRefs}
        characterPortraits={characterPortraits}
        hasCharacterModule={hasCharModule}
        tabLoading={tabChunkLoading}
        availableChunks={dataset?.index?.chunks}
        loadedChunks={dataset?.loadedChunks}
        onSelectTab={(nextTab, nextSub) => {
          const path = nextSub
            ? `/country/${encodeURIComponent(targetCountry.tag)}/${nextTab}/${encodeURIComponent(nextSub)}`
            : `/country/${encodeURIComponent(targetCountry.tag)}/${nextTab}`;
          navigate(path, { replace: true });
        }}
        onBackToBoard={() => {
          const prevQuery = lastBoardQueryRef.current;
          if (Object.keys(prevQuery).length > 0) {
            navigate("/country", { query: prevQuery });
          } else {
            navigate("/country");
          }
        }}
      />
    );
  }

  // Board view rendering
  const visibleCountries = filteredCountries.slice(0, visibleLimit);
  const remainingCount = Math.max(0, filteredCountries.length - visibleLimit);
  const showSplitMap = manifest.modules.showMap && mapVisible;

  return (
    <div className="v2-country-board">
      {/* Control Bar */}
      <section className="v2-card v2-country-toolbar">
        <div className="v2-country-toolbar-top">
          <div className="v2-country-board-title">
            <h1>{t("nav.country", "Countries")}</h1>
            <span className="v2-tag v2-num">
              {t("board.country.resultCount", "{count} countries", {
                count: formatNumber(filteredCountries.length, locale, 0),
              })}
            </span>
          </div>

          <div className="v2-country-toolbar-controls">
            <label className="v2-country-search-box">
              <LucideIcon name="search" size={15} />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tLocale(locale, "v2.ui.6eec7392", "Search name, TAG, capital, culture…")}
                aria-label={tLocale(locale, "v2.ui.f7d49640", "Search countries")}
              />
            </label>

            <label className="v2-select-wrap">
              <select
                value={sortBy}
                onChange={(e) => {
                  const next = e.target.value as CountrySortKey;
                  setSortBy(next);
                  setSortDir(next === "rank" || next === "name" || next === "tag" ? "asc" : "desc");
                }}
                aria-label={tLocale(locale, "v2.ui.1f5aac9b", "Sort countries by")}
              >
                <option value="rank">{tLocale(locale, "v2.ui.25f1f17b", "Opening Rank")}</option>
                <option value="states">{tLocale(locale, "v2.ui.f3f81ac5", "Starting States")}</option>
                <option value="population">{tLocale(locale, "v2.ui.3e01465a", "Starting Population")}</option>
                <option value="tier">{tLocale(locale, "v2.ui.c12aace5", "Country Tier")}</option>
                <option value="name">{tLocale(locale, "v2.ui.1bf59ac6", "Country Name")}</option>
                <option value="tag">{tLocale(locale, "v2.ui.8b006b34", "Country TAG")}</option>
              </select>
            </label>

            <button
              type="button"
              className="v2-icon-btn"
              onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
              aria-label={sortDir === "asc" ? (tLocale(locale, "v2.ui.91085b54", "Ascending")) : tLocale(locale, "v2.ui.954ee9c8", "Descending")}
              title={sortDir === "asc" ? (tLocale(locale, "v2.ui.91085b54", "Ascending")) : tLocale(locale, "v2.ui.954ee9c8", "Descending")}
            >
              <LucideIcon name={sortDir === "asc" ? "arrow-up-narrow-wide" : "arrow-down-wide-narrow"} size={15} />
            </button>

            <button
              type="button"
              className={`v2-btn-secondary ${filtersExpanded ? "is-active" : ""}`}
              aria-expanded={filtersExpanded}
              onClick={() => setFiltersExpanded((v) => !v)}
            >
              <LucideIcon name="sliders-horizontal" size={14} />
              <span>{tLocale(locale, "v2.ui.dcdc9252", "Filters")}</span>
              {activeFilterCount > 0 ? (
                <span className="v2-filter-count-badge v2-num">{activeFilterCount}</span>
              ) : null}
            </button>

            {manifest.modules.showMap ? (
              <button
                type="button"
                className={`v2-btn-secondary ${mapVisible ? "is-active" : ""}`}
                aria-pressed={mapVisible}
                onClick={() => setMapVisible((v) => !v)}
              >
                <LucideIcon name="map" size={14} />
                <span>{mapVisible ? (tLocale(locale, "v2.ui.2f31f22f", "Hide Map")) : tLocale(locale, "v2.ui.20dc7464", "Show Map")}</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* Row 2: Quick Status Filter Chips + Decentralized Toggle */}
        <div className="v2-country-quick-filters">
          <div className="v2-country-chip-group" role="group" aria-label={tLocale(locale, "v2.ui.2676b53e", "Status Filters")}>
            {COUNTRY_FLAG_FILTERS.map((fk) => {
              const active = flags.has(fk);
              return (
                <button
                  key={fk}
                  type="button"
                  className={`v2-filter-chip ${active ? "is-active" : ""}`}
                  aria-pressed={active}
                  onClick={() => setFlags((prev) => toggleSetValue(prev, fk))}
                >
                  {flagFilterLabel(fk)}
                </button>
              );
            })}
          </div>

          <div className="v2-country-quick-right">
            <label
              className="v2-inline-checkbox"
              title={
                tLocale(locale, "v2.ui.b36a2efd", "Filter decentralized powers from the list and render them in white on the map")
              }
            >
              <input
                type="checkbox"
                checked={omitDecentralized}
                onChange={(e) => updateOmitDecentralized(e.target.checked)}
              />
              <span>{tLocale(locale, "v2.ui.c4425db7", "Hide Decentralized Powers")}</span>
            </label>

            {activeFilterCount > 0 || search.trim() ? (
              <button type="button" className="v2-link-btn" onClick={clearAllFilters}>
                <LucideIcon name="rotate-ccw" size={13} />
                <span>{tLocale(locale, "v2.ui.db979948", "Reset")}</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* Collapsible Advanced Multi-Select Filter Drawer */}
        {filtersExpanded ? (
          <div className="v2-country-adv-filters">
            <div className="v2-country-filter-group">
              <span className="v2-country-filter-label">
                {t("board.country.filter.type", "Country Type")}
              </span>
              <div className="v2-country-chip-group">
                {filterOptions.types.map((tk) => (
                  <button
                    key={tk}
                    type="button"
                    className={`v2-filter-chip ${types.has(tk) ? "is-active" : ""}`}
                    aria-pressed={types.has(tk)}
                    onClick={() => setTypes((prev) => toggleSetValue(prev, tk))}
                  >
                    {countryTypeLabel(tk)}
                  </button>
                ))}
              </div>
            </div>

            <div className="v2-country-filter-group">
              <span className="v2-country-filter-label">
                {t("board.country.filter.tier", "Country Tier")}
              </span>
              <div className="v2-country-chip-group">
                {filterOptions.tiers.map((tk) => (
                  <button
                    key={tk}
                    type="button"
                    className={`v2-filter-chip ${tiers.has(tk) ? "is-active" : ""}`}
                    aria-pressed={tiers.has(tk)}
                    onClick={() => setTiers((prev) => toggleSetValue(prev, tk))}
                  >
                    {countryTierLabel(tk)}
                  </button>
                ))}
              </div>
            </div>

            {filterOptions.hasModChanges ? (
              <div className="v2-country-filter-group">
                <span className="v2-country-filter-label">
                  {t("board.vcChange.title", "Mod Changes")}
                </span>
                <div className="v2-country-chip-group">
                  {(["added", "adjusted"] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      className={`v2-filter-chip ${modChangeKinds.has(kind) ? "is-active" : ""}`}
                      aria-pressed={modChangeKinds.has(kind)}
                      onClick={() => setModChangeKinds((prev) => toggleSetValue(prev, kind))}
                    >
                      {kind === "added" ? (tLocale(locale, "v2.ui.092db382", "Mod Added")) : tLocale(locale, "v2.ui.22d61ac2", "Mod Adjusted")}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Multi-select Heritage Groups & Linked Heritages */}
            <div className="v2-country-filter-group">
              <span className="v2-country-filter-label">
                {t("board.country.filter.heritage", "Heritage")}
                {heritageGroupsFilter.size + heritagesFilter.size > 0 ? (
                  <span className="v2-muted v2-num"> ({heritageGroupsFilter.size + heritagesFilter.size})</span>
                ) : null}
              </span>
              <div className="v2-country-filter-tiered">
                <div className="v2-country-chip-group">
                  {filterOptions.heritageGroups.map((hg) => {
                    const active = heritageGroupsFilter.has(hg.key);
                    return (
                      <button
                        key={hg.key}
                        type="button"
                        className={`v2-filter-chip is-group-chip ${active ? "is-active" : ""}`}
                        aria-pressed={active}
                        onClick={() => {
                          const next = toggleSetValue(heritageGroupsFilter, hg.key);
                          setHeritageGroupsFilter(next);
                          if (next.size > 0) {
                            setHeritagesFilter((prev) => {
                              const cleaned = new Set<string>();
                              for (const key of prev) {
                                const ref = filterOptions.heritages.find((x) => x.key === key);
                                if (ref?.group_key && next.has(ref.group_key)) cleaned.add(key);
                              }
                              return cleaned;
                            });
                          }
                        }}
                      >
                        {entityText(i18n, hg, "name", hg.key)}
                      </button>
                    );
                  })}
                </div>
                {heritageGroupsFilter.size > 0 && visibleHeritageOptions.length > 0 ? (
                  <div className="v2-country-chip-scroll">
                    {visibleHeritageOptions.map((h) => (
                      <button
                        key={h.key}
                        type="button"
                        className={`v2-filter-chip is-sub-chip ${heritagesFilter.has(h.key) ? "is-active" : ""}`}
                        aria-pressed={heritagesFilter.has(h.key)}
                        onClick={() => setHeritagesFilter((prev) => toggleSetValue(prev, h.key))}
                      >
                        {entityText(i18n, h, "name", h.key)}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "v2.ui.b4943a85", "Select a heritage group above to refine specific heritages.")}
                  </span>
                )}
              </div>
            </div>

            {/* Multi-select Language Groups & Linked Languages */}
            <div className="v2-country-filter-group">
              <span className="v2-country-filter-label">
                {t("board.country.filter.language", "Language")}
                {languageGroupsFilter.size + languagesFilter.size > 0 ? (
                  <span className="v2-muted v2-num"> ({languageGroupsFilter.size + languagesFilter.size})</span>
                ) : null}
              </span>
              <div className="v2-country-filter-tiered">
                <div className="v2-country-chip-group">
                  {filterOptions.languageGroups.map((lg) => {
                    const active = languageGroupsFilter.has(lg.key);
                    return (
                      <button
                        key={lg.key}
                        type="button"
                        className={`v2-filter-chip is-group-chip ${active ? "is-active" : ""}`}
                        aria-pressed={active}
                        onClick={() => {
                          const next = toggleSetValue(languageGroupsFilter, lg.key);
                          setLanguageGroupsFilter(next);
                          if (next.size > 0) {
                            setLanguagesFilter((prev) => {
                              const cleaned = new Set<string>();
                              for (const key of prev) {
                                const ref = filterOptions.languages.find((x) => x.key === key);
                                if (ref?.group_key && next.has(ref.group_key)) cleaned.add(key);
                              }
                              return cleaned;
                            });
                          }
                        }}
                      >
                        {entityText(i18n, lg, "name", lg.key)}
                      </button>
                    );
                  })}
                </div>
                {languageGroupsFilter.size > 0 && visibleLanguageOptions.length > 0 ? (
                  <div className="v2-country-chip-scroll">
                    {visibleLanguageOptions.map((l) => (
                      <button
                        key={l.key}
                        type="button"
                        className={`v2-filter-chip is-sub-chip ${languagesFilter.has(l.key) ? "is-active" : ""}`}
                        aria-pressed={languagesFilter.has(l.key)}
                        onClick={() => setLanguagesFilter((prev) => toggleSetValue(prev, l.key))}
                      >
                        {entityText(i18n, l, "name", l.key)}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "v2.ui.86817111", "Select a language group above to refine specific languages.")}
                  </span>
                )}
              </div>
            </div>

            {/* Cultural Trait #3: Tradition — grouped right beside Heritage & Language (flat, no dark box) */}
            {filterOptions.traditions.length > 0 ? (
              <div className="v2-country-filter-group">
                <span className="v2-country-filter-label">
                  {t("board.country.filter.tradition", "Tradition")}
                </span>
                <div className="v2-country-chip-group">
                  {filterOptions.traditions.map((tr) => {
                    const active = traditionFilter === tr.key;
                    return (
                      <button
                        key={tr.key}
                        type="button"
                        className={`v2-filter-chip ${active ? "is-active" : ""}`}
                        aria-pressed={active}
                        onClick={() => setTraditionFilter(active ? "" : tr.key)}
                      >
                        {entityText(i18n, tr, "name", tr.key)}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Multi-select Strategic Regions grouped by Continent */}
            <div className="v2-country-filter-group">
              <span className="v2-country-filter-label">
                {t("board.country.filter.strategicRegion", "Regions")}
                {strategicRegionsFilter.size > 0 ? (
                  <span className="v2-muted v2-num"> ({strategicRegionsFilter.size})</span>
                ) : null}
              </span>
              <div className="v2-sr-continent-list">
                {strategicRegionGroups.map((group) => (
                  <div key={group.key} className="v2-sr-continent-row">
                    <span className="v2-sr-continent-title">{group.label}</span>
                    <div className="v2-country-chip-group">
                      {group.regions.map((sr) => (
                        <button
                          key={sr.key}
                          type="button"
                          className={`v2-filter-chip is-sub-chip ${strategicRegionsFilter.has(sr.key) ? "is-active" : ""}`}
                          aria-pressed={strategicRegionsFilter.has(sr.key)}
                          onClick={() => setStrategicRegionsFilter((prev) => toggleSetValue(prev, sr.key))}
                        >
                          {entityText(i18n, sr, "name", sr.key)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* Main Split Workspace: Left Sticky Vector Map + Right Country List */}
      <div className={`v2-country-workspace ${showSplitMap ? "has-map" : ""}`}>
        {/* Left: Focused Sticky Interactive Vector Map */}
        {showSplitMap ? (
          <aside className="v2-country-map-shell">
            <div className="v2-country-map-context-bar">
              {selectedCountry ? (
                <>
                  <span className="v2-country-map-selected">
                    <span
                      className="v2-color-swatch"
                      style={{ backgroundColor: getCountryColorHex(selectedCountry) || "var(--vic-accent)" }}
                    />
                    <strong>{displayNameMap.get(selectedCountry.tag)?.displayName || selectedCountry.tag}</strong>
                    <code className="v2-mono">{selectedCountry.tag}</code>
                    <span className="v2-muted v2-num">
                      {selectedTerritory.kind === "formation"
                        ? tLocale(locale, "v2.ui.1e541be4", "Formation: {v0} states", { v0: selectedTerritory.keys.length })
                        : selectedTerritory.kind === "release"
                          ? tLocale(locale, "v2.ui.e7fe8a62", "Release: {v0} states", { v0: selectedTerritory.keys.length })
                          : tLocale(locale, "v2.ui.d7166d00", "{v0} starting states", { v0: getCountryStartingStateCount(selectedCountry) })}
                    </span>
                  </span>
                  <div className="v2-country-map-actions">
                    {selectedExcludedByFilter ? (
                      <button
                        type="button"
                        className="v2-link-btn v2-country-map-filtered-hint"
                        onClick={() => {
                          const target = selectedCountry.tag;
                          clearAllFilters();
                          pendingScrollTagRef.current = target;
                          setSelectedTag(target);
                        }}
                      >
                        <LucideIcon name="locate-fixed" size={13} />
                        <span>{tLocale(locale, "v2.ui.0994f565", "Show in List")}</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="v2-btn-secondary"
                      onClick={() => navigate(`/country/${encodeURIComponent(selectedCountry.tag)}`)}
                    >
                      <span>{tLocale(locale, "v2.ui.c72e7afc", "Open Detail")}</span>
                      <LucideIcon name="arrow-right" size={14} />
                    </button>
                    <button
                      type="button"
                      className="v2-link-btn"
                      onClick={() => {
                        setSelectedTag("");
                        setMapLayerMode("owner");
                      }}
                    >
                      {tLocale(locale, "v2.ui.4195a5a7", "Clear")}
                    </button>
                  </div>
                </>
              ) : (
                <span className="v2-muted">
                  {tLocale(locale, "v2.ui.4cdac322", "Select a country card or map state to highlight territory & preview incorporation years.")}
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
              countryDisplayNameByTag={countryDisplayNameByTag}
              whiteDecentralized={omitDecentralized || sitePrefs.whiteDecentralized}
              subjectOverlordColors={sitePrefs.subjectOverlordColors}
              selectedOwnerTag={selectedOwnerTagForMap}
              highlightTerritory={highlightTerritoryForMap}
              culturesByKey={byCulture}
              buildingsByKey={byBuilding}
              vanillaBaseline={null}
              hasVanillaBaseline={false}
              availableResourceKeys={[]}
              availableTraits={[]}
              allowedLayerModes={COUNTRY_MAP_ALLOWED_LAYERS}
              hideBoxSelect
              hideOwnerDropdown
              visibleStateKeys={visibleStateKeysForMap}
              selectedStateKeys={selectedStateKeysForMap}
              onToggleSelectState={handleMapToggleState}
              onBoxSelectStates={() => undefined}
              onOpenStateDetail={handleMapOpenState}
              layerMode={mapLayerMode}
              onLayerModeChange={setMapLayerMode}
              layerResourceKey=""
              onLayerResourceKeyChange={() => undefined}
              layerTraitKey=""
              onLayerTraitKeyChange={() => undefined}
              incorporationCountry={selectedCountry}
              incorporationCultureKeys={selectedCountryCultures}
              incorporationTargetTag={selectedTag}
              onIncorporationTargetTagChange={(tg) => {
                if (tg) pendingScrollTagRef.current = tg;
                setSelectedTag(tg);
              }}
              ownerFilter={selectedTag}
              onOwnerFilterChange={(tg) => {
                if (tg) pendingScrollTagRef.current = tg;
                setSelectedTag(tg);
              }}
              focusStateKey={focusStateKey}
            />
          </aside>
        ) : null}

        {/* Right: Country List */}
        <section
          ref={listSectionRef}
          className="v2-country-list-section"
          aria-label={tLocale(locale, "v2.ui.4f91a46a", "Country List")}
        >
          {loadingBase && countries.length === 0 ? (
            <div className="v2-card">
              <p className="v2-muted" style={{ margin: 0 }}>
                {tLocale(locale, "v2.ui.1b232f50", "Loading countries…")}
              </p>
            </div>
          ) : filteredCountries.length === 0 ? (
            <div className="v2-card">
              <p className="v2-muted" style={{ margin: 0 }}>
                {t("board.country.empty", "No countries match the current filters.")}
              </p>
            </div>
          ) : (
            <>
              <div className={`v2-country-card-grid ${showSplitMap ? "is-split-column" : ""}`}>
                {visibleCountries.map((country) => {
                  const names = displayNameMap.get(country.tag);
                  const displayName = names?.displayName || entityText(i18n, country, "name", country.tag);
                  const baseName = names?.baseName || displayName;
                  const flagUrl = getCountryDefaultFlagUrl(country.tag, flagMap);
                  const colorHex = getCountryColorHex(country);
                  const capKey = getCountryCapitalKey(country);
                  const capName = capKey
                    ? entityText(i18n, byStateRegion.get(capKey) || { key: capKey }, "name", capKey)
                    : "";
                  const primaryCultures = getCountryPrimaryCultureKeys(country)
                    .map((ck) => entityText(i18n, byCulture.get(ck) || { key: ck }, "name", ck))
                    .filter(Boolean);
                  const stateCount = getCountryStartingStateCount(country);
                  const population = getCountryStartingPopulation(country, byStateRegion);
                  const traits = getCountryCultureTraits(country, byCulture);
                  const srs = getCountryLocationStrategicRegions(country, byStateRegion, byStrategicRegion);
                  const isSelected = selectedTag === country.tag;
                  const mc = route.siteId !== "vic3" ? normalizeModChange(country, route.siteId) : null;

                  return (
                    <article
                      key={country.tag}
                      data-country-tag={country.tag}
                      className={`v2-country-row ${isSelected ? "is-selected" : ""}`}
                      style={{ ["--country-accent" as string]: colorHex || "var(--vic-accent)" }}
                      onClick={() => setSelectedTag((prev) => (prev === country.tag ? "" : country.tag))}
                      onDoubleClick={() => navigate(`/country/${encodeURIComponent(country.tag)}`)}
                    >
                      <div className="v2-country-row-head">
                        <div className="v2-country-row-flag-box">
                          {flagUrl ? (
                            <img
                              className="v2-country-row-flag"
                              src={flagUrl}
                              alt=""
                              loading="lazy"
                              onError={(e) => {
                                const fb = fallbackFlagUrl(e.currentTarget.getAttribute("src") || "");
                                if (fb && e.currentTarget.dataset.fbTried !== "1") {
                                  e.currentTarget.dataset.fbTried = "1";
                                  e.currentTarget.src = fb;
                                } else {
                                  e.currentTarget.style.display = "none";
                                }
                              }}
                            />
                          ) : (
                            <span
                              className="v2-country-row-color-fallback"
                              style={{ backgroundColor: colorHex || "var(--vic-border-subtle)" }}
                            />
                          )}
                        </div>

                        <div className="v2-country-row-title-block">
                          <div className="v2-country-row-title-line">
                            <span className="v2-country-tag-code">{country.tag}</span>
                            <h3
                              className="v2-country-row-name"
                              title={baseName !== displayName ? `${displayName} (${baseName})` : displayName}
                            >
                              {displayName}
                            </h3>
                          </div>
                          <div className="v2-country-row-metrics v2-num">
                            {capName ? (
                              <span>
                                {t("board.country.capital", "Capital")}
                                {tLocale(locale, "ui.colon", ": ")}
                                {capName}
                              </span>
                            ) : null}
                            {stateCount > 0 ? (
                              <span>{tLocale(locale, "v2.ui.b6439e04", "{v0} states", { v0: stateCount })}</span>
                            ) : null}
                            {population > 0 ? (
                              <span>
                                {tLocale(locale, "v2.ui.b5681d50", "Pop ")}
                                {formatNumber(population, locale, 0)}
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <button
                          type="button"
                          className="v2-row-open-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/country/${encodeURIComponent(country.tag)}`);
                          }}
                          aria-label={tLocale(locale, "v2.ui.89adb628", "Open {v0}", { v0: displayName })}
                          title={tLocale(locale, "v2.ui.80cf8616", "Open Details")}
                        >
                          <span>{tLocale(locale, "ui.detail", "Details")}</span>
                          <LucideIcon name="arrow-right" size={14} />
                        </button>
                      </div>

                      <div className="v2-country-row-meta">
                        <span className="v2-muted">
                          {t("board.country.primaryCulture", "Primary Culture")}
                          {tLocale(locale, "ui.colon", ": ")}
                          {primaryCultures.length > 0
                            ? primaryCultures.join(tLocale(locale, "ui.listSeparator", ", "))
                            : t("ui.none", "None")}
                        </span>
                      </div>

                      <div className="v2-country-row-tags">
                        {mc ? (
                          <span className={`v2-tag ${mc.kind === "added" ? "is-positive" : "is-accent"}`}>
                            {mc.source}{" "}
                            {mc.kind === "added" ? (tLocale(locale, "board.company.diffAdded", "Added")) : tLocale(locale, "v2.ui.064b1dc6", "Adjusted")}
                          </span>
                        ) : null}
                        {isCountryFlagTrue(country.existsAtStart) ? (
                          <span className="v2-tag is-positive">
                            {t("board.country.status.startsInPlay", "Starts in Play")}
                          </span>
                        ) : null}
                        {isCountryFlagTrue(country.isMajorFormable) ? (
                          <span className="v2-tag is-accent">
                            {t("board.country.status.majorFormable", "Major Formable")}
                          </span>
                        ) : isCountryFlagTrue(country.isMinorFormable) ? (
                          <span className="v2-tag is-accent">
                            {t("board.country.status.minorFormable", "Minor Formable")}
                          </span>
                        ) : null}
                        {isCountryFlagTrue(country.isReleasable) &&
                        (!showSplitMap || !isCountryFlagTrue(country.existsAtStart)) ? (
                          <span className="v2-tag">
                            {t("board.country.status.releasable", "Releasable")}
                          </span>
                        ) : null}
                        {isCountryFlagTrue(country.isDualHeritage) ? (
                          <span className="v2-tag is-special">
                            {t("board.country.status.dualHeritage", "Dual Heritage")}
                          </span>
                        ) : null}
                        {isEasterEggCountry(country, i18n) ? (
                          <span className="v2-tag is-special">
                            {tLocale(locale, "v2.ui.d1b5fc3b", "Fantasy")}
                          </span>
                        ) : null}
                        {isCivilWarCountry(country, i18n) ? (
                          <span className="v2-tag is-special">
                            {t("board.country.filter.type.isCivilWar", "Civil War")}
                          </span>
                        ) : null}
                        {country.countryType && (!showSplitMap || country.countryType !== "recognized") ? (
                          <span className="v2-tag">{countryTypeLabel(country.countryType)}</span>
                        ) : null}
                        {country.tier ? (
                          <span className="v2-tag">{countryTierLabel(country.tier)}</span>
                        ) : null}
                        {traits.heritages.slice(0, showSplitMap ? 1 : 2).map((h) => (
                          <span key={h.key} className="v2-culture-trait-pill is-country-heritage is-compact">
                            {entityText(i18n, h, "name", h.key)}
                          </span>
                        ))}
                        {traits.languages.slice(0, 1).map((l) => (
                          <span key={l.key} className="v2-culture-trait-pill is-country-language is-compact">
                            {entityText(i18n, l, "name", l.key)}
                          </span>
                        ))}
                        {!showSplitMap ? (
                          <>
                            {srs.slice(0, 2).map((sr) => (
                              <EntityPill
                                key={sr.key}
                                colorGroup={2}
                                label={entityText(i18n, sr, "name", sr.key)}
                                interactive={false}
                              />
                            ))}
                            {srs.length > 2 ? (
                              <span className="v2-tag v2-num">+{srs.length - 2}</span>
                            ) : null}
                          </>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>

              {remainingCount > 0 ? (
                <div className="v2-country-pagination">
                  <button
                    type="button"
                    className="v2-btn-secondary"
                    onClick={() => setVisibleLimit((n) => n + PAGE_BATCH_SIZE)}
                  >
                    {tLocale(locale, "v2.ui.d5d0de55", "Load More ({v0} remaining)", { v0: remainingCount, v1: formatNumber(remainingCount, locale, 0) })}
                  </button>
                  <button
                    type="button"
                    className="v2-link-btn"
                    onClick={() => setVisibleLimit(filteredCountries.length)}
                  >
                    {tLocale(locale, "v2.ui.d611cf86", "Show All")}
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
