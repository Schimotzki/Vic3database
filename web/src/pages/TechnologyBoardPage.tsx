import { isChineseLocale } from "@/core/locales-config";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { TechnologyDetailPanel } from "@/components/TechnologyDetailPanel";
import {
  TechnologyTreeCanvas,
  type SortedTreeEdge,
  type TreeViewportTransform,
} from "@/components/TechnologyTreeCanvas";
import { useApp } from "@/core/app-context";
import {
  getCountryDisplayName,
  isCountryFlagTrue,
  sortCountries,
} from "@/core/domain/country-engine";
import {
  TECHNOLOGY_CATEGORIES,
  TECHNOLOGY_CATEGORY_META,
  UNRESEARCHABLE_FALLBACK_TAGS,
  buildTechnologyGraphLayout,
  buildTechnologyScriptSections,
  buildTechnologyStartingCountriesMap,
  buildTechnologyStateTraitImpactsMap,
  collectTechLineageGraph,
  computeTechPathInnovationSummary,
  extractTechUnlockKey,
  filterTechnologies,
  formatTechnologyModifierName,
  formatTechnologyModifierValue,
  getCountryOwnedTechSet,
  getTechnologyCategoryLabel,
  getTechnologyEraLabel,
  groupTechnologyStateTraitImpacts,
  isTechnologyCategory,
  isTechnologyUnresearchable,
  parseTechnologyRoute,
  resolveTechnologyEras,
  resolveTechnologyIconUrl,
  resolveTechnologyReferenceLabel,
  sortTechnologiesByTreeOrder,
  type TechStateTraitImpactEntry,
  type TechnologyCategory,
  type TechnologyTreeOrientation,
  type TechnologyViewMode,
} from "@/core/domain/technology-engine";
import { entityText, formatNumber, tLocale, pickBilingualText } from "@/core/i18n";
import {
  isRouteSupportedBySite,
  normalizeModChange,
  siteDisplayTitle,
} from "@/core/site-manifest";
import type { CountryRecord, TechnologyRecord } from "@/core/types";
import "@/styles/technology.css";

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 1.85;
const TREE_ORIENTATION_STORAGE_KEY = "vicdata-tech-tree-orientation";

const FEATURED_COUNTRY_TAGS = [
  "GBR",
  "FRA",
  "PRU",
  "RUS",
  "AUS",
  "USA",
  "CHI",
  "JAP",
  "TUR",
  "SPA",
  "SAR",
  "BRZ",
];

function readStoredOrientation(): TechnologyTreeOrientation {
  try {
    const v = window.localStorage.getItem(TREE_ORIENTATION_STORAGE_KEY);
    if (v === "vertical" || v === "horizontal") return v;
  } catch {
    // ignore storage errors
  }
  return "horizontal";
}

export function TechnologyBoardPage() {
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

  const listPaneRef = useRef<HTMLElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const countryPickerRef = useRef<HTMLDivElement | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const prevSiteIdRef = useRef(route.siteId);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const parsedRoute = useMemo(
    () => parseTechnologyRoute(route.routePath, route.query),
    [route.routePath, route.query],
  );

  const [loading, setLoading] = useState(true);
  const [rawSearch, setRawSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [isComposing, setIsComposing] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [selectedEra, setSelectedEra] = useState<string>("all");
  const [modChangeFilter, setModChangeFilter] = useState<
    "all" | "any" | "added" | "adjusted"
  >("all");
  const [expandStartingCountries, setExpandStartingCountries] = useState(false);
  const [treeDrawerOpen, setTreeDrawerOpen] = useState(true);
  const [treeOrientation, setTreeOrientation] = useState<TechnologyTreeOrientation>(
    () => parsedRoute.orientation ?? readStoredOrientation(),
  );
  const [treeFocusActive, setTreeFocusActive] = useState<boolean>(() =>
    Boolean(parsedRoute.selectedKey),
  );
  const [hoveredTechKey, setHoveredTechKey] = useState<string>("");
  const [countryOverlayTag, setCountryOverlayTag] = useState<string>(
    () => parsedRoute.countryTag,
  );
  const [countryPickerOpen, setCountryPickerOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [viewportState, setViewportState] = useState<TreeViewportTransform>({
    x: 20,
    y: 56,
    scale: 0.85,
    fitted: true,
  });
  const [fallbackCategory, setFallbackCategory] =
    useState<TechnologyCategory>("production");

  // Sync orientation & country overlay from URL query when navigating via links / history
  useEffect(() => {
    if (parsedRoute.orientation && parsedRoute.orientation !== treeOrientation) {
      setTreeOrientation(parsedRoute.orientation);
    }
  }, [parsedRoute.orientation, treeOrientation]);

  useEffect(() => {
    setCountryOverlayTag(parsedRoute.countryTag);
  }, [parsedRoute.countryTag]);

  // Close country picker on outside click
  useEffect(() => {
    if (!countryPickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (countryPickerRef.current && !countryPickerRef.current.contains(e.target as Node)) {
        setCountryPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [countryPickerOpen]);

  // Load required chunks concurrently
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const chunks = ["technology", "country", "region", "law", "ideology", "party"];
    if (dataset?.index?.chunks?.military) chunks.push("military");
    if (dataset?.index?.chunks?.building) chunks.push("building");
    if (dataset?.index?.chunks?.company) chunks.push("company");
    if (dataset?.index?.chunks?.content) chunks.push("content");
    ensureChunks(chunks)
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks, route.siteId, route.versionParam, dataset?.index]);

  const technologies = dataset?.technologies ?? [];
  const eras = useMemo(
    () => resolveTechnologyEras(dataset?.technologyEras),
    [dataset?.technologyEras],
  );
  const countries = dataset?.countries ?? [];
  const stateRegions = dataset?.stateRegions ?? [];
  const laws = dataset?.laws ?? [];
  const lawGroups = dataset?.lawGroups ?? [];
  const ideologies = dataset?.ideologies ?? [];
  const parties = dataset?.parties ?? [];
  const buildings = dataset?.buildings ?? [];
  const productionMethods = dataset?.productionMethods ?? [];
  const companies = dataset?.companies ?? [];

  const techByKey = useMemo(
    () => new Map(technologies.map((item) => [item.key, item])),
    [technologies],
  );
  const countryByTag = useMemo(
    () => new Map(countries.map((c) => [c.tag, c])),
    [countries],
  );
  const stateRegionByKey = useMemo(
    () => new Map(stateRegions.map((s) => [s.key, s])),
    [stateRegions],
  );
  const geoRegionByKey = useMemo(
    () => new Map((dataset?.geographicRegions ?? []).map((g) => [g.key, g])),
    [dataset?.geographicRegions],
  );
  const lawByKey = useMemo(
    () => new Map(laws.map((l) => [l.key, l])),
    [laws],
  );
  const lawGroupByKey = useMemo(
    () => new Map(lawGroups.map((g) => [g.key, g])),
    [lawGroups],
  );
  const ideologyByKey = useMemo(
    () => new Map(ideologies.map((id) => [id.key, id])),
    [ideologies],
  );
  const partyByKey = useMemo(
    () => new Map(parties.map((p) => [p.key, p])),
    [parties],
  );
  const buildingByKey = useMemo(
    () => new Map(buildings.map((b) => [b.key, b])),
    [buildings],
  );
  const pmByKey = useMemo(
    () => new Map(productionMethods.map((pm) => [pm.key, pm])),
    [productionMethods],
  );
  const companyByKey = useMemo(
    () => new Map(companies.map((c) => [c.key, c])),
    [companies],
  );

  // Resolve active category & view mode
  const routeSelectedTech = parsedRoute.selectedKey
    ? techByKey.get(parsedRoute.selectedKey) ?? null
    : null;

  const activeCategory: TechnologyCategory = useMemo(() => {
    if (parsedRoute.category) return parsedRoute.category;
    if (routeSelectedTech && isTechnologyCategory(routeSelectedTech.category)) {
      return routeSelectedTech.category;
    }
    return fallbackCategory;
  }, [parsedRoute.category, routeSelectedTech, fallbackCategory]);

  useEffect(() => {
    if (parsedRoute.category) {
      setFallbackCategory(parsedRoute.category);
    } else if (routeSelectedTech && isTechnologyCategory(routeSelectedTech.category)) {
      setFallbackCategory(routeSelectedTech.category);
    }
  }, [parsedRoute.category, routeSelectedTech]);

  const viewMode: TechnologyViewMode = parsedRoute.mode;
  const hasDetailRoute = Boolean(parsedRoute.selectedKey);

  // Re-activate tree focus when navigating to a specific technology; show full tree bright on category overview
  useEffect(() => {
    setTreeFocusActive(Boolean(parsedRoute.selectedKey));
  }, [parsedRoute.selectedKey]);

  // Reset per-site filters cleanly only when switching across sites (preserves initial URL ?country=TAG)
  useEffect(() => {
    if (prevSiteIdRef.current === route.siteId) return;
    prevSiteIdRef.current = route.siteId;
    setSelectedEra("all");
    setModChangeFilter("all");
    setRawSearch("");
    setSearchQuery("");
    setCountryOverlayTag(parsedRoute.countryTag);
  }, [route.siteId, parsedRoute.countryTag]);

  useEffect(() => {
    setExpandStartingCountries(false);
  }, [parsedRoute.selectedKey, activeCategory]);

  // 120ms debounced search with IME composition guard
  useEffect(() => {
    if (isComposing) return;
    if (!rawSearch.trim()) {
      setSearchQuery("");
      return;
    }
    const timer = window.setTimeout(() => {
      setSearchQuery(rawSearch.trim().toLowerCase());
    }, 120);
    return () => window.clearTimeout(timer);
  }, [rawSearch, isComposing]);

  const categoryCounts = useMemo(() => {
    const counts: Record<TechnologyCategory, number> = {
      production: 0,
      military: 0,
      society: 0,
    };
    for (const tech of technologies) {
      if (isTechnologyCategory(tech.category)) {
        counts[tech.category] += 1;
      }
    }
    return counts;
  }, [technologies]);

  const hasAnyModChanges = useMemo(
    () => technologies.some((item) => Boolean(normalizeModChange(item, manifest.id))),
    [technologies, manifest.id],
  );

  // Graph layout for active category & orientation (also compute vertical for canonical list ordering)
  const graphLayout = useMemo(
    () => buildTechnologyGraphLayout(technologies, activeCategory, eras, i18n, treeOrientation),
    [technologies, activeCategory, eras, i18n, treeOrientation],
  );

  const listOrderLayout = useMemo(
    () =>
      treeOrientation === "vertical"
        ? graphLayout
        : buildTechnologyGraphLayout(technologies, activeCategory, eras, i18n, "vertical"),
    [treeOrientation, graphLayout, technologies, activeCategory, eras, i18n],
  );

  // Filtered technologies in active category
  const filteredTechnologies = useMemo(() => {
    const matched = filterTechnologies(technologies, {
      category: activeCategory,
      era: selectedEra,
      modChange: modChangeFilter,
      searchQuery,
      siteId: manifest.id,
      i18n,
    });
    return sortTechnologiesByTreeOrder(matched, listOrderLayout);
  }, [
    technologies,
    activeCategory,
    selectedEra,
    modChangeFilter,
    searchQuery,
    manifest.id,
    i18n,
    listOrderLayout,
  ]);

  const filteredKeySet = useMemo(
    () => new Set(filteredTechnologies.map((item) => item.key)),
    [filteredTechnologies],
  );

  const eraGroupedList = useMemo(() => {
    return eras
      .map((era) => ({
        era,
        items: filteredTechnologies.filter((item) => item.era === era.key),
      }))
      .filter((group) => group.items.length > 0);
  }, [eras, filteredTechnologies]);

  const orderedFilteredKeys = useMemo(
    () => eraGroupedList.flatMap((g) => g.items.map((item) => item.key)),
    [eraGroupedList],
  );

  // Active selected technology (when no explicit route key, prefer the first researchable tech)
  const activeTech: TechnologyRecord | null = useMemo(() => {
    if (routeSelectedTech) return routeSelectedTech;
    const firstResearchableKey = orderedFilteredKeys.find((key) => {
      const item = techByKey.get(key);
      return Boolean(item && !isTechnologyUnresearchable(item));
    });
    if (firstResearchableKey && techByKey.has(firstResearchableKey)) {
      return techByKey.get(firstResearchableKey) ?? null;
    }
    const firstKey = orderedFilteredKeys[0];
    if (firstKey && techByKey.has(firstKey)) return techByKey.get(firstKey) ?? null;
    const firstInCat = technologies.find((item) => item.category === activeCategory);
    return firstInCat ?? technologies[0] ?? null;
  }, [routeSelectedTech, orderedFilteredKeys, techByKey, technologies, activeCategory]);

  const isFilterMismatch = useMemo(() => {
    if (!hasDetailRoute || !activeTech) return false;
    return activeTech.category === activeCategory && !filteredKeySet.has(activeTech.key);
  }, [hasDetailRoute, activeTech, activeCategory, filteredKeySet]);

  // Document title sync (AGENTS.md sub-section title spec)
  useEffect(() => {
    const siteName = siteDisplayTitle(manifest, locale);
    const boardLabel = t("nav.technology", "Technologies");
    if (hasDetailRoute && activeTech) {
      const techName = entityText(i18n, activeTech, "name", activeTech.key);
      document.title = `${techName} - ${boardLabel} - ${siteName}`;
    } else {
      const catLabel = getTechnologyCategoryLabel(activeCategory, locale);
      document.title = `${boardLabel} · ${catLabel} - ${siteName}`;
    }
  }, [hasDetailRoute, activeTech, activeCategory, manifest, locale, i18n, isEn, t]);

  // Scroll left list to top on filter change
  useEffect(() => {
    if (listPaneRef.current) {
      listPaneRef.current.scrollTop = 0;
    }
  }, [activeCategory, selectedEra, modChangeFilter, searchQuery]);

  // Escape key in Tree View clears focus dimming and closes country picker
  useEffect(() => {
    if (viewMode !== "tree") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (countryPickerOpen) {
          setCountryPickerOpen(false);
          return;
        }
        setHoveredTechKey("");
        setTreeFocusActive(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewMode, countryPickerOpen]);

  // Keyboard ↑ / ↓ navigation in list mode
  useEffect(() => {
    if (viewMode !== "list" || orderedFilteredKeys.length === 0) return;
    const currentKey = activeTech?.key;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      const idx = currentKey ? orderedFilteredKeys.indexOf(currentKey) : -1;
      const nextIdx =
        e.key === "ArrowDown"
          ? idx < 0
            ? 0
            : Math.min(orderedFilteredKeys.length - 1, idx + 1)
          : idx <= 0
            ? 0
            : idx - 1;
      const nextKey = orderedFilteredKeys[nextIdx];
      if (!nextKey || nextKey === currentKey) return;
      const query = countryOverlayTag ? { country: countryOverlayTag } : undefined;
      navigate(`/technology/${encodeURIComponent(nextKey)}`, query ? { query } : undefined);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewMode, orderedFilteredKeys, activeTech?.key, countryOverlayTag, navigate]);

  // Keep active row scrolled into comfortable view inside left list pane
  useEffect(() => {
    if (viewMode !== "list") return;
    const raf = window.requestAnimationFrame(() => {
      const pane = listPaneRef.current;
      if (!pane) return;
      const activeEl = pane.querySelector(".v2-tech-list-row.is-active") as HTMLElement | null;
      if (!activeEl) return;
      const paneRect = pane.getBoundingClientRect();
      const elRect = activeEl.getBoundingClientRect();
      const visible = elRect.top >= paneRect.top + 38 && elRect.bottom <= paneRect.bottom - 12;
      if (!visible) {
        const delta = elRect.top - paneRect.top - pane.clientHeight * 0.42;
        pane.scrollTop = Math.max(0, pane.scrollTop + delta);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeTech?.key, viewMode, loading, orderedFilteredKeys.length]);

  // Starting 1836 countries context & sorted picker list
  const countryNameCtx = useMemo(
    () => ({
      i18n,
      byTag: countryByTag,
      byStateRegion: stateRegionByKey,
      byGeographicRegion: geoRegionByKey,
      byLaw: lawByKey,
    }),
    [i18n, countryByTag, stateRegionByKey, geoRegionByKey, lawByKey],
  );

  const countrySortCtx = useMemo(
    () => ({ i18n, byStateRegion: stateRegionByKey }),
    [i18n, stateRegionByKey],
  );

  const startingCountriesSorted = useMemo(() => {
    const existing = countries.filter((c) => isCountryFlagTrue(c.existsAtStart));
    return sortCountries(existing, "rank", "asc", countrySortCtx);
  }, [countries, countrySortCtx]);

  const pickerCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) {
      const featured = FEATURED_COUNTRY_TAGS.map((tag) => countryByTag.get(tag)).filter(
        (c): c is CountryRecord => Boolean(c && isCountryFlagTrue(c.existsAtStart)),
      );
      const featuredSet = new Set(featured.map((c) => c.tag));
      const rest = startingCountriesSorted.filter((c) => !featuredSet.has(c.tag)).slice(0, 36);
      return [...featured, ...rest];
    }
    return startingCountriesSorted
      .filter((c) => {
        const name = getCountryDisplayName(c, countryNameCtx).displayName.toLowerCase();
        return c.tag.toLowerCase().includes(q) || name.includes(q);
      })
      .slice(0, 40);
  }, [countrySearch, countryByTag, startingCountriesSorted, countryNameCtx]);

  const selectedOverlayCountry = countryOverlayTag
    ? countryByTag.get(countryOverlayTag) ?? null
    : null;

  const countryOwnedTechSet = useMemo(() => {
    if (!selectedOverlayCountry) return null;
    return getCountryOwnedTechSet(selectedOverlayCountry, technologies);
  }, [selectedOverlayCountry, technologies]);

  const startingCountriesMap = useMemo(
    () => buildTechnologyStartingCountriesMap(technologies, countries, countrySortCtx),
    [technologies, countries, countrySortCtx],
  );

  const stateTraitImpactsMap = useMemo(
    () => buildTechnologyStateTraitImpactsMap(stateRegions, i18n),
    [stateRegions, i18n],
  );

  // Full recursive lineage for tree highlighting (hover preview takes temporary priority over selection)
  const effectiveFocusKey = useMemo(() => {
    if (hoveredTechKey && graphLayout.nodes.has(hoveredTechKey)) return hoveredTechKey;
    if (treeFocusActive && activeTech && graphLayout.nodes.has(activeTech.key)) return activeTech.key;
    return "";
  }, [hoveredTechKey, treeFocusActive, activeTech, graphLayout.nodes]);

  const focusLineage = useMemo(
    () =>
      effectiveFocusKey
        ? collectTechLineageGraph(effectiveFocusKey, techByKey)
        : null,
    [effectiveFocusKey, techByKey],
  );

  // Selected tech's own path innovation summary & direct relations (for Detail Panel)
  const activePathSummary = useMemo(
    () =>
      activeTech
        ? computeTechPathInnovationSummary(activeTech.key, techByKey, eras, countryOwnedTechSet)
        : null,
    [activeTech, techByKey, eras, countryOwnedTechSet],
  );

  const activePrerequisites = useMemo(() => {
    if (!activeTech) return [];
    return (activeTech.prerequisites || [])
      .map((k) => techByKey.get(k) || ({ key: k } as TechnologyRecord))
      .filter((item) => Boolean(item.key));
  }, [activeTech, techByKey]);

  const activeUnlocks = useMemo(() => {
    if (!activeTech) return [];
    return (activeTech.unlocks || [])
      .map((ref) => {
        const k = extractTechUnlockKey(ref);
        return (
          techByKey.get(k) ||
          (typeof ref === "object" ? (ref as TechnologyRecord) : ({ key: k } as TechnologyRecord))
        );
      })
      .filter((item) => Boolean(item.key));
  }, [activeTech, techByKey]);

  const activeStartingCountries: CountryRecord[] = useMemo(() => {
    if (!activeTech) return [];
    const dynamic = startingCountriesMap.get(activeTech.key) || [];
    if (dynamic.length > 0) return dynamic;
    const fallbackTags = UNRESEARCHABLE_FALLBACK_TAGS[activeTech.key];
    if (!fallbackTags) return [];
    return fallbackTags
      .map((tag) => countryByTag.get(tag) || ({ tag } as CountryRecord))
      .filter((c) => Boolean(c.tag));
  }, [activeTech, startingCountriesMap, countryByTag]);

  const activeStateTraitImpacts: TechStateTraitImpactEntry[] = useMemo(() => {
    if (!activeTech) return [];
    return stateTraitImpactsMap.get(activeTech.key) || [];
  }, [activeTech, stateTraitImpactsMap]);

  const activeStateTraitGroups = useMemo(
    () => groupTechnologyStateTraitImpacts(activeStateTraitImpacts),
    [activeStateTraitImpacts],
  );

  const activeScriptSections = useMemo(
    () => buildTechnologyScriptSections(activeTech, locale),
    [activeTech, locale],
  );

  // Tree viewport fit, comfortable initial view, and smooth pan-to-node helpers
  const computeComfortableViewport = useCallback(
    (forceFullFit: boolean): TreeViewportTransform | null => {
      const vp = viewportRef.current;
      if (!vp) return null;
      const width = vp.clientWidth;
      const height = vp.clientHeight;
      if (!(width > 0 && height > 0)) return null;
      const padX = 20;
      const topInset = 58;
      const padBottom = 18;
      const availW = Math.max(1, width - padX * 2);
      const availH = Math.max(1, height - topInset - padBottom);
      const fitScale = Math.min(
        1,
        Math.max(
          MIN_ZOOM,
          Math.min(
            availW / Math.max(1, graphLayout.width),
            availH / Math.max(1, graphLayout.height),
          ),
        ),
      );

      if (forceFullFit || treeOrientation === "vertical") {
        const remainingY = Math.max(0, availH - graphLayout.height * fitScale);
        return {
          x: Math.round((width - graphLayout.width * fitScale) / 2),
          y: Math.round(topInset + Math.min(28, remainingY / 2)),
          scale: fitScale,
          fitted: true,
          smooth: true,
        };
      }

      // Horizontal default: readable zoom anchored at Era I left edge, vertically framing Era I nodes cleanly
      const heightFitScale = Math.min(
        1,
        Math.max(0.76, Math.min(1, availH / Math.max(1, graphLayout.height))),
      );
      const scale =
        graphLayout.width * heightFitScale <= availW
          ? heightFitScale
          : Math.max(fitScale, Math.min(0.92, heightFitScale));
      const x =
        graphLayout.width * scale <= availW
          ? Math.round((width - graphLayout.width * scale) / 2)
          : padX;
      const scaledHeight = graphLayout.height * scale;
      if (scaledHeight <= availH) {
        const remainingY = Math.max(0, availH - scaledHeight);
        return {
          x,
          y: Math.round(topInset + Math.min(24, remainingY / 2)),
          scale,
          fitted: true,
          smooth: true,
        };
      }
      const firstEraKey = graphLayout.eraLanes[0]?.era.key;
      const firstEraNodes = firstEraKey
        ? graphLayout.orderedNodes.filter((n) => n.technology.era === firstEraKey)
        : [];
      let y = topInset + 16;
      if (firstEraNodes.length > 0) {
        const minNodeY = Math.min(...firstEraNodes.map((n) => n.y));
        const maxNodeY = Math.max(...firstEraNodes.map((n) => n.y + n.height));
        const clusterMidY = (minNodeY + maxNodeY) / 2;
        const desiredY = Math.round(topInset + availH / 2 - clusterMidY * scale);
        const maxAllowedY = topInset + 16;
        const minAllowedY = Math.round(height - padBottom - scaledHeight);
        y = Math.max(minAllowedY, Math.min(maxAllowedY, desiredY));
      }
      return {
        x,
        y,
        scale,
        fitted: true,
        smooth: true,
      };
    },
    [graphLayout.width, graphLayout.height, graphLayout.eraLanes, graphLayout.orderedNodes, treeOrientation],
  );

  const fitAllToViewport = useCallback(() => {
    const next = computeComfortableViewport(true);
    if (next) setViewportState(next);
  }, [computeComfortableViewport]);

  const panToNode = useCallback(
    (techKey: string, ensureReadableZoom = true) => {
      const vp = viewportRef.current;
      const node = graphLayout.nodes.get(techKey);
      if (!vp || !node) return;
      const width = vp.clientWidth;
      const height = vp.clientHeight;
      if (!(width > 0 && height > 0)) return;
      const topInset = 56;
      setViewportState((prev) => {
        const targetScale = ensureReadableZoom ? Math.max(prev.scale, 0.88) : prev.scale;
        const cx = node.x + node.width / 2;
        const cy = node.y + node.height / 2;
        return {
          x: Math.round(width / 2 - cx * targetScale),
          y: Math.round(topInset + (height - topInset) / 2 - cy * targetScale),
          scale: targetScale,
          fitted: false,
          smooth: true,
        };
      });
    },
    [graphLayout.nodes],
  );

  const zoomTreeAt = useCallback((nextScaleRaw: number, anchorX?: number, anchorY?: number) => {
    const vp = viewportRef.current;
    const ax = anchorX ?? (vp ? vp.clientWidth / 2 : 400);
    const ay = anchorY ?? (vp ? vp.clientHeight / 2 : 300);
    setViewportState((prev) => {
      const nextScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextScaleRaw));
      const ratio = nextScale / prev.scale;
      return {
        x: ax - (ax - prev.x) * ratio,
        y: ay - (ay - prev.y) * ratio,
        scale: nextScale,
        fitted: false,
        smooth: false,
      };
    });
  }, []);

  // Reset comfortable view when switching into tree mode, changing category, orientation, or drawer
  useEffect(() => {
    if (viewMode !== "tree") return;
    const raf = window.requestAnimationFrame(() => {
      if (hasDetailRoute && activeTech && graphLayout.nodes.has(activeTech.key)) {
        const vp = viewportRef.current;
        const node = graphLayout.nodes.get(activeTech.key);
        if (vp && node && vp.clientWidth > 0 && vp.clientHeight > 0) {
          const base = computeComfortableViewport(false);
          const scale = Math.max(base?.scale ?? 0.8, treeOrientation === "horizontal" ? 0.82 : 0.72);
          const topInset = 56;
          const cx = node.x + node.width / 2;
          const cy = node.y + node.height / 2;
          setViewportState({
            x: Math.round(vp.clientWidth / 2 - cx * scale),
            y: Math.round(topInset + (vp.clientHeight - topInset) / 2 - cy * scale),
            scale,
            fitted: false,
            smooth: false,
          });
          return;
        }
      }
      const next = computeComfortableViewport(false);
      if (next) setViewportState({ ...next, smooth: false });
    });
    return () => window.cancelAnimationFrame(raf);
    // Intentionally reset viewport on mode/category/orientation/drawer changes, not on every click-select inside the same tree
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, activeCategory, treeOrientation, treeDrawerOpen, computeComfortableViewport]);

  // Refit on viewport resize if currently in fitted state
  useEffect(() => {
    if (viewMode !== "tree") return;
    const vp = viewportRef.current;
    if (!vp || typeof ResizeObserver === "undefined") return;
    const obs = new ResizeObserver(() => {
      setViewportState((prev) => {
        if (!prev.fitted) return prev;
        const next = computeComfortableViewport(false);
        return next ? { ...next, smooth: false } : prev;
      });
    });
    obs.observe(vp);
    return () => obs.disconnect();
  }, [viewMode, computeComfortableViewport]);

  // Non-passive wheel zoom/pan listener on tree viewport
  useEffect(() => {
    if (viewMode !== "tree") return;
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.deltaY && !event.deltaX) return;
      event.preventDefault();
      if (event.shiftKey || (Math.abs(event.deltaX) > Math.abs(event.deltaY) && Math.abs(event.deltaX) > 2)) {
        const dx = event.deltaX || event.deltaY;
        setViewportState((prev) => ({
          ...prev,
          x: prev.x - dx,
          fitted: false,
          smooth: false,
        }));
        return;
      }
      const rect = vp.getBoundingClientRect();
      const ax = event.clientX - rect.left;
      const ay = event.clientY - rect.top;
      setViewportState((prev) => {
        const nextScale = Math.max(
          MIN_ZOOM,
          Math.min(MAX_ZOOM, prev.scale * Math.exp(-event.deltaY * 0.0014)),
        );
        const ratio = nextScale / prev.scale;
        return {
          x: ax - (ax - prev.x) * ratio,
          y: ay - (ay - prev.y) * ratio,
          scale: nextScale,
          fitted: false,
          smooth: false,
        };
      });
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [viewMode]);

  // URL & Query Helpers (preserving ?country=TAG and ?layout=vertical cleanly)
  const onSpaLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    targetPath: string,
    queryObj?: Record<string, string>,
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(targetPath, queryObj ? { query: queryObj } : undefined);
  };

  const buildTreeQuery = (
    orientationOverride?: TechnologyTreeOrientation,
    countryOverride?: string,
  ): Record<string, string> => {
    const ori = orientationOverride ?? treeOrientation;
    const tag = countryOverride !== undefined ? countryOverride : countryOverlayTag;
    const q: Record<string, string> = { view: "tree" };
    if (ori === "vertical") q.layout = "vertical";
    if (tag) q.country = tag;
    return q;
  };

  const buildListQuery = (countryOverride?: string): Record<string, string> | undefined => {
    const tag = countryOverride !== undefined ? countryOverride : countryOverlayTag;
    return tag ? { country: tag } : undefined;
  };

  const buildCategoryQuery = (
    modeOverride?: TechnologyViewMode,
    orientationOverride?: TechnologyTreeOrientation,
    countryOverride?: string,
  ): Record<string, string> | undefined => {
    const m = modeOverride ?? viewMode;
    const ori = orientationOverride ?? treeOrientation;
    const tag = countryOverride !== undefined ? countryOverride : countryOverlayTag;
    const q: Record<string, string> = {};
    if (m === "tree" && ori === "vertical") q.layout = "vertical";
    if (tag) q.country = tag;
    return Object.keys(q).length > 0 ? q : undefined;
  };

  const techDetailRoute = (
    techKey: string,
    modeOverride?: TechnologyViewMode,
    orientationOverride?: TechnologyTreeOrientation,
    countryOverride?: string,
  ): { path: string; query?: Record<string, string> } => {
    const m = modeOverride ?? viewMode;
    const path = `/technology/${encodeURIComponent(techKey)}`;
    return m === "tree"
      ? { path, query: buildTreeQuery(orientationOverride, countryOverride) }
      : { path, query: buildListQuery(countryOverride) };
  };

  const techCategoryRoute = (
    cat: TechnologyCategory,
    modeOverride?: TechnologyViewMode,
    orientationOverride?: TechnologyTreeOrientation,
    countryOverride?: string,
  ): { path: string; query?: Record<string, string> } => {
    const m = modeOverride ?? viewMode;
    return {
      path: `/technology/${m}/${encodeURIComponent(cat)}`,
      query: buildCategoryQuery(m, orientationOverride, countryOverride),
    };
  };

  const syncCurrentRouteUrl = (
    nextOri: TechnologyTreeOrientation,
    nextCountryTag: string,
  ) => {
    if (hasDetailRoute && activeTech) {
      const next = techDetailRoute(activeTech.key, viewMode, nextOri, nextCountryTag);
      navigate(next.path, { query: next.query, replace: true });
    } else {
      const next = techCategoryRoute(activeCategory, viewMode, nextOri, nextCountryTag);
      navigate(next.path, { query: next.query, replace: true });
    }
  };

  const switchOrientation = (nextOri: TechnologyTreeOrientation) => {
    setTreeOrientation(nextOri);
    try {
      window.localStorage.setItem(TREE_ORIENTATION_STORAGE_KEY, nextOri);
    } catch {
      // ignore storage error
    }
    if (viewMode === "tree") {
      syncCurrentRouteUrl(nextOri, countryOverlayTag);
    }
  };

  const selectCountryOverlay = (nextTag: string) => {
    const cleanTag = nextTag.trim().toUpperCase();
    setCountryOverlayTag(cleanTag);
    setCountryPickerOpen(false);
    setCountrySearch("");
    syncCurrentRouteUrl(treeOrientation, cleanTag);
  };

  const navigateAndPanToTech = (techKey: string) => {
    const targetTech = techByKey.get(techKey);
    const sameCategory = targetTech?.category === activeCategory;
    setTreeFocusActive(true);
    setHoveredTechKey("");
    const next = techDetailRoute(techKey);
    navigate(next.path, next.query ? { query: next.query } : undefined);
    if (viewMode === "tree" && sameCategory) {
      window.requestAnimationFrame(() => panToNode(techKey, true));
    }
  };

  const activeFilterCount =
    (selectedEra !== "all" ? 1 : 0) + (modChangeFilter !== "all" ? 1 : 0);

  const resetAllFilters = () => {
    setRawSearch("");
    setSearchQuery("");
    setSelectedEra("all");
    setModChangeFilter("all");
  };

  const canNavCountry = isRouteSupportedBySite(manifest, "/country");
  const canNavLaw = isRouteSupportedBySite(manifest, "/law");
  const canNavParty = isRouteSupportedBySite(manifest, "/party");
  const canNavIdeology = isRouteSupportedBySite(manifest, "/ideology");
  const canNavMilitary = isRouteSupportedBySite(manifest, "/military");
  const canNavBuilding = isRouteSupportedBySite(manifest, "/building");
  const canNavCompany = isRouteSupportedBySite(manifest, "/company");

  const shipModificationsByTech = useMemo(() => {
    const shipsByModKey = new Map<string, string[]>();
    for (const ship of dataset?.shipTypes || []) {
      const shipLabel = entityText(i18n, ship, "name", i18n.dataMessages[`item:0:${ship.key}.name`] || ship.key);
      for (const slotMods of Object.values(ship.modifications || {})) {
        if (!Array.isArray(slotMods)) continue;
        for (const mKey of slotMods) {
          const list = shipsByModKey.get(mKey) || [];
          if (!list.includes(shipLabel)) list.push(shipLabel);
          shipsByModKey.set(mKey, list);
        }
      }
    }

    const rawMap = new Map<
      string,
      Array<{ key: string; icon_path?: string; loc?: Record<string, string | undefined>; baseLabel: string }>
    >();
    for (const mod of dataset?.shipModifications || []) {
      const iconPath =
        typeof mod.icon === "string" ? mod.icon : mod.icon?.site_path || "";
      const baseLabel = resolveTechnologyReferenceLabel(
        { key: mod.key, loc: mod.loc },
        "ship-modification",
        i18n,
      );
      for (const ref of mod.unlocking_technologies || []) {
        const techKey = typeof ref === "string" ? ref : ref?.key || "";
        if (!techKey) continue;
        const list = rawMap.get(techKey) || [];
        list.push({ key: mod.key, icon_path: iconPath || undefined, loc: mod.loc, baseLabel });
        rawMap.set(techKey, list);
      }
    }

    const map = new Map<
      string,
      Array<{ key: string; icon_path?: string; display_label?: string; loc?: Record<string, string | undefined> }>
    >();
    for (const [techKey, entries] of rawMap.entries()) {
      const labelCounts = new Map<string, number>();
      for (const e of entries) {
        labelCounts.set(e.baseLabel, (labelCounts.get(e.baseLabel) || 0) + 1);
      }
      map.set(
        techKey,
        entries.map((e) => {
          const dup = (labelCounts.get(e.baseLabel) || 0) > 1;
          const shipNames = shipsByModKey.get(e.key) || [];
          let displayLabel: string | undefined;
          if (dup && shipNames.length > 0) {
            const suffix = shipNames.slice(0, 2).join("/");
            displayLabel = tLocale(locale, "v2.ui.79e387cc", "{v0} ({v1})", { v0: e.baseLabel, v1: suffix });
          }
          return {
            key: e.key,
            icon_path: e.icon_path,
            display_label: displayLabel,
            loc: e.loc,
          };
        }),
      );
    }
    return map;
  }, [dataset?.shipModifications, dataset?.shipTypes, i18n, isEn]);

  const activeShipModifications = useMemo(
    () => (activeTech ? shipModificationsByTech.get(activeTech.key) || [] : []),
    [activeTech, shipModificationsByTech],
  );

  // Tree Canvas Pointer Pan & Blank-Click Clear-Focus Handlers
  const onCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest(".v2-tech-node, .v2-tech-canvas-controls, .v2-tech-canvas-legend")) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: viewportState.x,
      originY: viewportState.y,
      moved: false,
    };
  };

  const onCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 4) {
      drag.moved = true;
    }
    e.preventDefault();
    setViewportState((prev) => ({
      ...prev,
      x: drag.originX + dx,
      y: drag.originY + dy,
      fitted: false,
      smooth: false,
    }));
  };

  const onCanvasPointerEnd = () => {
    const drag = dragRef.current;
    if (drag && !drag.moved) {
      setHoveredTechKey("");
      setTreeFocusActive(false);
    }
    dragRef.current = null;
    setIsDragging(false);
  };

  const scheduleHoverFocus = (techKey: string) => {
    if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = window.setTimeout(() => {
      setHoveredTechKey(techKey);
    }, 100);
  };

  const clearHoverFocus = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoveredTechKey("");
  };

  useEffect(() => () => {
    if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
  }, []);

  const hasActiveSearchOrFilter = Boolean(searchQuery || activeFilterCount > 0);
  const firstSearchMatchKey = hasActiveSearchOrFilter ? orderedFilteredKeys[0] || "" : "";

  const sortedEdgesForRender = useMemo<SortedTreeEdge[]>(() => {
    return graphLayout.edges
      .map((edge) => {
        let tier: SortedTreeEdge["tier"] = "normal";
        let priority = 1;
        if (focusLineage) {
          if (focusLineage.directPrereqEdgeIds.has(edge.id)) {
            tier = "direct-prereq";
            priority = 4;
          } else if (focusLineage.directUnlockEdgeIds.has(edge.id)) {
            tier = "direct-unlock";
            priority = 4;
          } else if (focusLineage.indirectPrereqEdgeIds.has(edge.id)) {
            tier = "indirect-prereq";
            priority = 3;
          } else if (focusLineage.indirectUnlockEdgeIds.has(edge.id)) {
            tier = "indirect-unlock";
            priority = 3;
          } else {
            tier = "dimmed";
            priority = 0;
          }
        } else if (hasActiveSearchOrFilter) {
          const hit =
            filteredKeySet.has(edge.from.technology.key) &&
            filteredKeySet.has(edge.to.technology.key);
          tier = hit ? "normal" : "dimmed";
          priority = hit ? 2 : 0;
        }
        return { edge, tier, priority };
      })
      .sort((a, b) => a.priority - b.priority);
  }, [graphLayout.edges, focusLineage, hasActiveSearchOrFilter, filteredKeySet]);

  const listSwitchRoute =
    activeTech && activeTech.category === activeCategory
      ? techDetailRoute(activeTech.key, "list")
      : techCategoryRoute(activeCategory, "list");
  const treeSwitchRoute =
    activeTech && activeTech.category === activeCategory
      ? techDetailRoute(activeTech.key, "tree")
      : techCategoryRoute(activeCategory, "tree");

  const detailPanelProps = {
    activeTech,
    activeCategory,
    viewMode,
    locale,
    isEn,
    siteId: route.siteId,
    manifest,
    i18n,
    t,
    eras,
    techByKey,
    lawByKey,
    lawGroupByKey,
    ideologyByKey,
    partyByKey,
    buildingByKey,
    pmByKey,
    companyByKey,
    companies,
    journalEntries: dataset?.journalEntries ?? [],
    decisions: dataset?.decisions ?? [],
    graphLayout,
    isFilterMismatch,
    orderedFilteredKeys,
    activePathSummary,
    activePrerequisites,
    activeUnlocks,
    activeStartingCountries,
    activeStateTraitImpacts,
    activeStateTraitGroups,
    activeShipModifications,
    activeScriptSections,
    selectedOverlayCountry,
    countryOwnedTechSet,
    countryNameCtx,
    expandStartingCountries,
    onToggleExpandStartingCountries: () => setExpandStartingCountries((v) => !v),
    canNavCountry,
    canNavLaw,
    canNavParty,
    canNavIdeology,
    canNavMilitary,
    canNavBuilding,
    canNavCompany,
    buildHref,
    navigate,
    onSpaLinkClick,
    buildTreeQuery: () => buildTreeQuery(),
    buildListQuery: () => buildListQuery(),
    techDetailRoute: (k: string, m?: TechnologyViewMode) => techDetailRoute(k, m),
    techCategoryRoute: (c: TechnologyCategory, m?: TechnologyViewMode) => techCategoryRoute(c, m),
    onNavigateAndPanToTech: navigateAndPanToTech,
    onPanToCurrentNode: (techKey: string) => {
      setTreeFocusActive(true);
      panToNode(techKey, true);
    },
    onResetAllFilters: resetAllFilters,
  };

  return (
    <div className={`v2-tech-shell ${hasDetailRoute ? "has-detail-route" : ""}`}>
      {/* Unified 36px Workbench Toolbar */}
      <section className="v2-card v2-tech-toolbar">
        <div className="v2-tech-toolbar-row">
          {/* 3 Official Categories */}
          <div
            className="v2-tech-cat-tabs"
            role="tablist"
            aria-label={tLocale(locale, "v2.ui.a3ce7b88", "Technology Categories")}
          >
            {TECHNOLOGY_CATEGORIES.map((cat) => {
              const meta = TECHNOLOGY_CATEGORY_META[cat];
              const isActive = activeCategory === cat;
              const target = techCategoryRoute(cat);
              return (
                <a
                  key={cat}
                  role="tab"
                  aria-selected={isActive}
                  className={`v2-btn v2-btn-sm ${isActive ? "is-active" : ""}`}
                  href={buildHref(target.path, target.query ? { query: target.query } : undefined)}
                  onClick={(e) => onSpaLinkClick(e, target.path, target.query)}
                >
                  <img
                    className="v2-tech-cat-tab-icon"
                    src={meta.icon}
                    alt=""
                    aria-hidden="true"
                  />
                  <span>{pickBilingualText(locale, meta.zh, meta.en)}</span>
                  <span className="v2-tech-cat-count tnum">{categoryCounts[cat]}</span>
                </a>
              );
            })}
          </div>

          {/* View Mode Switch (List vs 5-Era Tree) */}
          <div
            className="v2-tech-mode-switch"
            role="tablist"
            aria-label={tLocale(locale, "v2.ui.7542262e", "View Mode")}
          >
            <a
              role="tab"
              aria-selected={viewMode === "list"}
              className={`v2-btn v2-btn-sm ${viewMode === "list" ? "is-active" : ""}`}
              href={buildHref(
                listSwitchRoute.path,
                listSwitchRoute.query ? { query: listSwitchRoute.query } : undefined,
              )}
              onClick={(e) => onSpaLinkClick(e, listSwitchRoute.path, listSwitchRoute.query)}
            >
              <LucideIcon name="list" size={14} />
              <span>{t("board.technology.openList", "List")}</span>
            </a>
            <a
              role="tab"
              aria-selected={viewMode === "tree"}
              className={`v2-btn v2-btn-sm ${viewMode === "tree" ? "is-active" : ""}`}
              href={buildHref(
                treeSwitchRoute.path,
                treeSwitchRoute.query ? { query: treeSwitchRoute.query } : undefined,
              )}
              onClick={(e) => onSpaLinkClick(e, treeSwitchRoute.path, treeSwitchRoute.query)}
            >
              <LucideIcon name="git-branch" size={14} />
              <span>{t("board.technology.openTree", "Era Tree")}</span>
            </a>
          </div>

          {/* Search + Filter inline group */}
          <div className="v2-tech-search-filter-group">
            <div className="v2-tech-search-wrap">
              <LucideIcon name="search" size={15} />
              <input
                className="v2-input"
                type="search"
                value={rawSearch}
                aria-label={t("board.technology.search", "Search technologies")}
                placeholder={
                  tLocale(locale, "v2.ui.f12b4e99", "Search techs, modifiers, unlocks…")
                }
                onChange={(e) => setRawSearch(e.target.value)}
                onCompositionStart={() => setIsComposing(true)}
                onCompositionEnd={(e) => {
                  setIsComposing(false);
                  setSearchQuery(e.currentTarget.value.trim().toLowerCase());
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && viewMode === "tree" && firstSearchMatchKey) {
                    e.preventDefault();
                    navigateAndPanToTech(firstSearchMatchKey);
                  }
                }}
              />
            </div>

            {viewMode === "tree" && firstSearchMatchKey ? (
              <button
                type="button"
                className="v2-btn v2-btn-sm v2-tech-desktop-only"
                title={tLocale(locale, "v2.ui.20e27c36", "Pan to first match")}
                onClick={() => navigateAndPanToTech(firstSearchMatchKey)}
              >
                <LucideIcon name="crosshair" size={14} />
                <span>{tLocale(locale, "v2.ui.8d0f924a", "Locate")}</span>
              </button>
            ) : null}

            {/* Filter Drawer Toggle */}
            <button
              type="button"
              className={`v2-btn v2-btn-sm ${showFilters || activeFilterCount > 0 ? "is-active" : ""}`}
              aria-expanded={showFilters}
              onClick={() => setShowFilters((v) => !v)}
            >
              <LucideIcon name="sliders-horizontal" size={14} />
              <span>{tLocale(locale, "ui.filters", "Filters")}</span>
              {activeFilterCount > 0 ? (
                <span className="v2-tech-filter-badge tnum">{activeFilterCount}</span>
              ) : null}
            </button>
          </div>

          {/* Match Count */}
          <span className="v2-tech-result-summary tnum">
            {tLocale(locale, "v2.ui.2efa1c76", "{v0} / {v1} techs", { v0: filteredTechnologies.length, v1: categoryCounts[activeCategory] })}
          </span>
        </div>

        {/* Collapsible Filter Drawer */}
        {showFilters ? (
          <div className="v2-tech-filter-drawer">
            <label className="v2-tech-filter-field">
              <span>{t("board.technology.eraFilter", "Era")}</span>
              <select
                className="v2-select"
                value={selectedEra}
                onChange={(e) => setSelectedEra(e.target.value)}
              >
                <option value="all">
                  {t("board.technology.allEras", "All Eras")}
                </option>
                {eras.map((era) => (
                  <option key={era.key} value={era.key}>
                    {getTechnologyEraLabel(era.key, eras, i18n)}
                    {era.cost ? ` (${formatNumber(era.cost, locale, 0)})` : ""}
                  </option>
                ))}
              </select>
            </label>

            {hasAnyModChanges ? (
              <label className="v2-tech-filter-field">
                <span>{tLocale(locale, "v2.ui.671989d9", "Mod Changes")}</span>
                <select
                  className="v2-select"
                  value={modChangeFilter}
                  onChange={(e) =>
                    setModChangeFilter(
                      e.target.value as "all" | "any" | "added" | "adjusted",
                    )
                  }
                >
                  <option value="all">{tLocale(locale, "v2.ui.b3500cb8", "All Entries")}</option>
                  <option value="any">{tLocale(locale, "v2.ui.b516351d", "Changed in Mod")}</option>
                  <option value="added">{tLocale(locale, "v2.ui.6ea6da02", "Added in Mod")}</option>
                  <option value="adjusted">{tLocale(locale, "v2.ui.15fe9c8c", "Adjusted in Mod")}</option>
                </select>
              </label>
            ) : null}

            {(activeFilterCount > 0 || searchQuery) ? (
              <div className="v2-tech-filter-field" style={{ justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="v2-btn v2-btn-sm"
                  onClick={resetAllFilters}
                >
                  <LucideIcon name="rotate-ccw" size={14} />
                  <span>{tLocale(locale, "board.prestige.resetFilters", "Reset Filters")}</span>
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Main Content Area */}
      {loading && technologies.length === 0 ? (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.d2d50316", "Loading technology tree, localization, and cross-entity relations…")}
          </p>
        </div>
      ) : viewMode === "list" ? (
        /* ================================================================
           VIEW A: MASTER-DETAIL LIST MODE
           ================================================================ */
        <div className="v2-tech-list-layout">
          <aside
            ref={listPaneRef}
            className="v2-card v2-tech-list-pane"
            aria-label={tLocale(locale, "v2.ui.f6e15f07", "Technology List")}
          >
            {eraGroupedList.length === 0 ? (
              <p
                className="v2-muted"
                style={{ padding: 12, margin: 0, fontSize: "var(--text-sm)" }}
              >
                {t("board.technology.empty", "No matching technologies.")}
              </p>
            ) : (
              eraGroupedList.map(({ era, items }) => (
                <details key={era.key} className="v2-tech-era-details" open>
                  <summary className="v2-tech-era-summary">
                    <span>{getTechnologyEraLabel(era.key, eras, i18n)}</span>
                    <span className="v2-tech-era-summary-meta tnum">
                      {era.cost ? (
                        <>
                          <span>
                            {formatNumber(era.cost, locale, 0)}{" "}
                            {tLocale(locale, "v2.ui.49f86f1f", "Innov.")}
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      ) : null}
                      <span>{items.length}</span>
                    </span>
                  </summary>
                  <div className="v2-tech-era-body">
                    {items.map((tech) => {
                      const selected = activeTech?.key === tech.key;
                      const modChange = normalizeModChange(tech, manifest.id);
                      const unresearchable = isTechnologyUnresearchable(tech);
                      const next = techDetailRoute(tech.key, "list");
                      const techName = entityText(i18n, tech, "name", tech.key);
                      const firstMod = tech.modifiers?.[0];
                      const firstModName = firstMod ? formatTechnologyModifierName(firstMod, i18n) : "";
                      const firstModVal = firstMod ? formatTechnologyModifierValue(firstMod, i18n) : "";
                      const isBoolYes =
                        firstMod &&
                        String(firstMod.value_raw ?? firstMod.value ?? "").toLowerCase() === "yes";
                      const prereqCount = tech.prerequisites?.length ?? 0;
                      const unlockCount = tech.unlocks?.length ?? 0;
                      const refTotal = tech.references
                        ? Object.values(tech.references).reduce(
                            (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
                            0,
                          )
                        : 0;
                      const subSummary = firstMod
                        ? isBoolYes
                          ? firstModName
                          : `${firstModName} ${firstModVal}`
                        : prereqCount > 0 || unlockCount > 0
                          ? prereqCount > 0
                            ? tLocale(locale, "v2.ui.8e732c04", "{v0} prereq · {v1} unlocks", { v0: prereqCount, v1: unlockCount })
                            : tLocale(locale, "v2.ui.a5ae443c", "Root tech · {v0} unlocks", { v0: unlockCount })
                          : refTotal > 0
                            ? tLocale(locale, "v2.ui.e4dc187f", "Unlocks {v0} items", { v0: refTotal })
                            : getTechnologyEraLabel(tech.era, eras, i18n);

                      return (
                        <a
                          key={tech.key}
                          href={buildHref(next.path, next.query ? { query: next.query } : undefined)}
                          onClick={(e) => onSpaLinkClick(e, next.path, next.query)}
                          className={`v2-tech-list-row ${selected ? "is-active" : ""}`}
                          aria-current={selected ? "page" : undefined}
                        >
                          <img
                            className="v2-tech-list-icon"
                            src={resolveTechnologyIconUrl(tech.icon, tech.key, route.siteId)}
                            alt=""
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.style.visibility = "hidden";
                            }}
                          />
                          <span className="v2-tech-list-copy">
                            <span className="v2-tech-list-name">{techName}</span>
                            <span className="v2-tech-list-sub">{subSummary}</span>
                          </span>
                          <span className="v2-tech-list-badges">
                            {unresearchable ? (
                              <span className="v2-tech-mini-badge is-special">
                                {tLocale(locale, "board.country.status.special", "Special")}
                              </span>
                            ) : null}
                            {modChange ? (
                              <span className="v2-tech-mini-badge is-mod">
                                {modChange.source}
                              </span>
                            ) : null}
                          </span>
                        </a>
                      );
                    })}
                  </div>
                </details>
              ))
            )}
          </aside>

          <section className="v2-card v2-tech-detail-pane">
            <TechnologyDetailPanel {...detailPanelProps} />
          </section>
        </div>
      ) : (
        /* ================================================================
           VIEW B: REFACTORED ORTHOGONAL ERA-SWIMLANE TECHNOLOGY TREE
           ================================================================ */
        <div
          className={`v2-tech-tree-layout ${!treeDrawerOpen ? "is-drawer-collapsed" : ""}`}
        >
          <TechnologyTreeCanvas
            viewportRef={viewportRef}
            countryPickerRef={countryPickerRef}
            viewportState={viewportState}
            isDragging={isDragging}
            treeOrientation={treeOrientation}
            treeDrawerOpen={treeDrawerOpen}
            graphLayout={graphLayout}
            sortedEdgesForRender={sortedEdgesForRender}
            focusLineage={focusLineage}
            effectiveFocusKey={effectiveFocusKey}
            activeTech={activeTech}
            hasActiveSearchOrFilter={hasActiveSearchOrFilter}
            filteredKeySet={filteredKeySet}
            eraGroupedList={eraGroupedList}
            eras={eras}
            techByKey={techByKey}
            startingCountriesSorted={startingCountriesSorted}
            pickerCountries={pickerCountries}
            selectedOverlayCountry={selectedOverlayCountry}
            countryOverlayTag={countryOverlayTag}
            countryOwnedTechSet={countryOwnedTechSet}
            countryPickerOpen={countryPickerOpen}
            countrySearch={countrySearch}
            countryNameCtx={countryNameCtx}
            locale={locale}
            isEn={isEn}
            siteId={route.siteId}
            manifest={manifest}
            i18n={i18n}
            t={t}
            buildHref={buildHref}
            techDetailRoute={(k, m) => techDetailRoute(k, m)}
            onSpaLinkClick={onSpaLinkClick}
            onFitAll={fitAllToViewport}
            onCenterSelected={(techKey) => {
              setTreeFocusActive(true);
              panToNode(techKey, true);
            }}
            onZoomIn={() => zoomTreeAt(viewportState.scale * 1.18)}
            onZoomOut={() => zoomTreeAt(viewportState.scale / 1.18)}
            onSwitchOrientation={switchOrientation}
            onToggleCountryPicker={() => setCountryPickerOpen((v) => !v)}
            onSelectCountryOverlay={selectCountryOverlay}
            onCountrySearchChange={setCountrySearch}
            onClearFocusDimming={() => {
              setHoveredTechKey("");
              setTreeFocusActive(false);
            }}
            onToggleDrawer={() => setTreeDrawerOpen((v) => !v)}
            onCanvasPointerDown={onCanvasPointerDown}
            onCanvasPointerMove={onCanvasPointerMove}
            onCanvasPointerEnd={onCanvasPointerEnd}
            onScheduleHoverFocus={scheduleHoverFocus}
            onClearHoverFocus={clearHoverFocus}
            onNodeClick={(e, path, query) => {
              if (!treeDrawerOpen) setTreeDrawerOpen(true);
              setTreeFocusActive(true);
              clearHoverFocus();
              onSpaLinkClick(e, path, query);
            }}
          />

          {treeDrawerOpen ? (
            <aside className="v2-card v2-tech-detail-pane v2-tech-tree-side-pane">
              <TechnologyDetailPanel {...detailPanelProps} />
            </aside>
          ) : null}
        </div>
      )}
    </div>
  );
}
