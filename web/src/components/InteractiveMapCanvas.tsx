import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { StateTraitsHoverList } from "@/components/StateTraitTooltipBody";
import { useApp } from "@/core/app-context";
import {
  getPrimaryTraitSubtypeKey,
  getTraitSubtypeLabel,
  STATE_TRAIT_SUBTYPES,
} from "@/core/domain/state-trait-engine";
import { getStateTraitRecords } from "@/core/domain/region-resource-engine";
import { entityText, formatNumber, tLocale, pickBilingualText } from "@/core/i18n";
import {
  DEFAULT_SEA_HEX,
  MapRasterEngine,
  compileVectorMap,
  decodeMapPayload,
  type MapPickResult,
  type MapTransform,
  type ScreenRect,
} from "@/core/map/map-engine";
import {
  LAND_TERRAIN_DEFS,
  TERRAIN_DEF_BY_KEY,
  buildMapLayer,
  collectSeaStateKeys,
  getResourceDisplayName,
  stateTraitIconUrl,
  type MapLayerMode,
} from "@/core/map/map-layers";
import { getMilitaryDisplayName } from "@/core/domain/military-engine";
import { isRouteSupportedBySite } from "@/core/site-manifest";
import type {
  CountryRecord,
  CultureRecord,
  MapDataPayload,
  ReligionRecord,
  StateRegionRecord,
  StateTraitRecord,
  StrategicRegionRecord,
  TechnologyRecord,
  VanillaRegionBaselineEntry,
  VectorMapTopology,
} from "@/core/types";

const traitIconImageCache = new Map<string, HTMLImageElement>();
const traitIconLoadCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadTraitIconImage(url: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  const cached = traitIconImageCache.get(url);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }
  const existing = traitIconLoadCache.get(url);
  if (existing) return existing;
  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (img.naturalWidth > 0) {
        traitIconImageCache.set(url, img);
        resolve(img);
      } else {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
  traitIconLoadCache.set(url, promise);
  return promise;
}

export interface InteractiveMapCanvasProps {
  mapData: MapDataPayload | null;
  vectorTopology: VectorMapTopology | null;
  mapLoading: boolean;
  stateRegions: StateRegionRecord[];
  strategicRegions: StrategicRegionRecord[];
  countries: CountryRecord[];
  culturesByKey: Map<string, CultureRecord>;
  buildingsByKey: Map<string, { key: string; loc?: Record<string, string | undefined> }>;
  technologiesByKey?: ReadonlyMap<string, TechnologyRecord>;
  vanillaBaseline: Record<string, VanillaRegionBaselineEntry> | null;
  hasVanillaBaseline: boolean;
  availableResourceKeys: string[];
  availableTraits: StateTraitRecord[];
  availableTraitSubtypes?: Array<{ key: string; count: number; showOnMapBar?: boolean }>;
  /** Filtered visible state keys; null means all land states visible */
  visibleStateKeys: ReadonlySet<string> | null;
  selectedStateKeys: ReadonlySet<string>;
  onToggleSelectState: (stateKey: string, additive: boolean) => void;
  onBoxSelectStates: (stateKeys: string[], additive: boolean) => void;
  onOpenStateDetail: (stateKey: string) => void;
  /** Optional external layer mode control */
  layerMode: MapLayerMode;
  onLayerModeChange: (mode: MapLayerMode) => void;
  layerResourceKey: string;
  onLayerResourceKeyChange: (key: string) => void;
  layerTraitKey: string;
  onLayerTraitKeyChange: (key: string) => void;
  selectedTraitKeys?: string[];
  selectedTraitCategories?: string[];
  selectedTraitSubtypes?: string[];
  selectedTraitDimensions?: string[];
  onToggleTraitSubtype?: (subKey: string) => void;
  onToggleTraitDimension?: (dimKey: string) => void;
  onClearTraitLayerFilters?: () => void;
  onOpenTraitFilterDrawer?: () => void;
  onSelectTraitFromTooltip?: (traitKey: string) => void;
  incorporationCountry?: CountryRecord | null;
  incorporationCultureKeys?: string[];
  incorporationTargetTag?: string;
  onIncorporationTargetTagChange?: (tag: string) => void;
  onOpenIncorporationPanel?: () => void;
  ownerFilter?: string;
  onOwnerFilterChange?: (tag: string) => void;
  focusStateKey?: string;
  /** Optional batch state keys to auto-fit map viewport around (e.g. selected culture homelands) */
  focusStateKeys?: readonly string[] | null;
  selectedCulture?: CultureRecord | null;
  matchingCultureKeys?: ReadonlySet<string> | null;
  religionsByKey?: ReadonlyMap<string, ReligionRecord>;
  selectedReligionKey?: string;
  activeFilterSummary?: string;
  onClearAllFilters?: () => void;
  onHideMap?: () => void;
  /** Optional layer whitelist (defaults to all layers for Region Workbench) */
  allowedLayerModes?: MapLayerMode[];
  /** Optional 1836 dynamic country display names for map labels & tooltips */
  countryDisplayNameByTag?: ReadonlyMap<string, string>;
  /** Render decentralized powers as white background in owner layer */
  whiteDecentralized?: boolean;
  /** Color lower subjects with overlord map color on owner layer */
  subjectOverlordColors?: boolean;
  /** Single selected starting owner tag for pixel-level highlight */
  selectedOwnerTag?: string;
  /** Highlight territory for non-starting formable / releasable countries (e.g., HRE) */
  highlightTerritory?: {
    keys: ReadonlySet<string>;
    color: string;
    label: string;
    kind: "formation" | "release";
  } | null;
  hideBoxSelect?: boolean;
  hideOwnerDropdown?: boolean;
  /** Optional context-specific bottom-left interaction hint overrides */
  hintDesktop?: string;
  hintMobile?: string;
}

const MIN_SCALE = 0.06;
const MAX_SCALE = 24;

export function InteractiveMapCanvas({
  mapData,
  vectorTopology,
  mapLoading,
  stateRegions,
  strategicRegions,
  countries,
  culturesByKey,
  buildingsByKey,
  technologiesByKey,
  vanillaBaseline,
  hasVanillaBaseline,
  availableResourceKeys,
  availableTraits,
  availableTraitSubtypes,
  visibleStateKeys,
  selectedStateKeys,
  onToggleSelectState,
  onBoxSelectStates,
  onOpenStateDetail,
  layerMode,
  onLayerModeChange,
  layerResourceKey,
  onLayerResourceKeyChange,
  layerTraitKey,
  onLayerTraitKeyChange,
  selectedTraitKeys,
  selectedTraitCategories,
  selectedTraitSubtypes,
  selectedTraitDimensions,
  onToggleTraitSubtype,
  onToggleTraitDimension,
  onClearTraitLayerFilters,
  onOpenTraitFilterDrawer,
  onSelectTraitFromTooltip,
  incorporationCountry,
  incorporationCultureKeys,
  incorporationTargetTag = "",
  onIncorporationTargetTagChange,
  onOpenIncorporationPanel,
  ownerFilter = "",
  onOwnerFilterChange,
  focusStateKey,
  focusStateKeys,
  selectedCulture,
  matchingCultureKeys,
  religionsByKey,
  selectedReligionKey,
  activeFilterSummary,
  onClearAllFilters,
  onHideMap,
  allowedLayerModes,
  countryDisplayNameByTag: countryDisplayNameOverride,
  whiteDecentralized = false,
  subjectOverlordColors = false,
  selectedOwnerTag = "",
  highlightTerritory = null,
  hideBoxSelect = false,
  hideOwnerDropdown = false,
  hintDesktop,
  hintMobile,
}: InteractiveMapCanvasProps) {
  const { manifest, locale, dataset, i18n, ensureChunks, navigate, t } = useApp();
  const canNavMilitary = isRouteSupportedBySite(manifest, "/military");

  // Lazy-load military terrain battle conditions only when the user views the Terrain layer
  useEffect(() => {
    if (layerMode !== "terrain" || !canNavMilitary) return;
    if (dataset?.militaryExtended?.battle_conditions?.length) return;
    ensureChunks(["military"]).catch(() => {});
  }, [layerMode, canNavMilitary, dataset?.militaryExtended, ensureChunks]);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MapRasterEngine | null>(null);
  const transformRef = useRef<MapTransform>({ scale: 0.3, offsetX: 0, offsetY: 0 });
  const viewSizeRef = useRef<{ width: number; height: number }>({ width: 960, height: 500 });
  const dragRef = useRef<{
    active: boolean;
    mode: "pan" | "box";
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
    additive: boolean;
  } | null>(null);
  const pinchRef = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    lastDist: number;
  }>({ pointers: new Map(), lastDist: 0 });

  const [engineReady, setEngineReady] = useState(false);
  const [gridDims, setGridDims] = useState<{ w: number; h: number; vector: boolean } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [boxSelectTool, setBoxSelectTool] = useState(false);
  const [showOwnerLabels, setShowOwnerLabels] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [selectionBox, setSelectionBox] = useState<ScreenRect | null>(null);
  const [hovered, setHovered] = useState<{
    pick: MapPickResult;
    x: number;
    y: number;
  } | null>(null);
  const [lockedTooltip, setLockedTooltip] = useState<{
    pick: MapPickResult;
    x: number;
    y: number;
  } | null>(null);
  const [exportFeedback, setExportFeedback] = useState(false);
  const [traitIconsTick, setTraitIconsTick] = useState(0);
  const [tooltipPos, setTooltipPos] = useState<{ left: number; top: number }>({ left: 12, top: 12 });

  const seaStateKeys = useMemo(
    () => collectSeaStateKeys(stateRegions, strategicRegions),
    [stateRegions, strategicRegions],
  );

  const stateByKey = useMemo(
    () => new Map(stateRegions.map((s) => [s.key, s])),
    [stateRegions],
  );

  // Decode RLE into compact Uint16Array/Uint8Array + compile vector Path2D topology
  useEffect(() => {
    if (!mapData) {
      setEngineReady(false);
      return;
    }
    const compiledVector = vectorTopology ? compileVectorMap(vectorTopology) : null;
    // When vector topology is active, keep auxiliary picking/terrain grid lightweight on mobile
    const decoded = decodeMapPayload(mapData, "auto", seaStateKeys);
    const engine = new MapRasterEngine(decoded, compiledVector);
    engineRef.current?.dispose();
    engineRef.current = engine;
    setGridDims({
      w: engine.worldWidth,
      h: engine.worldHeight,
      vector: engine.isVectorActive,
    });
    setEngineReady(true);

    // Fit viewport immediately
    const stage = stageRef.current;
    if (stage) {
      const rect = stage.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        viewSizeRef.current = { width: rect.width, height: rect.height };
        transformRef.current = engine.computeFitTransform(rect.width, rect.height);
      }
    }

    return () => {
      engine.dispose();
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
    };
  }, [mapData, vectorTopology, seaStateKeys]);

  // Build active business layer
  const layerOutput = useMemo(
    () =>
      buildMapLayer({
        mode: layerMode,
        siteId: manifest.id,
        stateRegions,
        strategicRegions,
        countries,
        countryDisplayNameByTag: countryDisplayNameOverride,
        whiteDecentralized,
        subjectOverlordColors,
        highlightTerritory,
        culturesByKey,
        buildingsByKey,
        technologiesByKey,
        vanillaBaseline,
        i18n,
        resourceKey: layerResourceKey,
        traitKey: layerTraitKey,
        traitKeys: selectedTraitKeys,
        traitCategoryKeys: selectedTraitCategories,
        traitSubtypeKeys: selectedTraitSubtypes,
        traitModifierDimensions: selectedTraitDimensions,
        incorporationCountry,
        incorporationCultureKeys,
        selectedCulture,
        matchingCultureKeys,
        religionsByKey,
        selectedReligionKey,
      }),
    [
      layerMode,
      manifest.id,
      stateRegions,
      strategicRegions,
      countries,
      countryDisplayNameOverride,
      whiteDecentralized,
      subjectOverlordColors,
      highlightTerritory,
      culturesByKey,
      buildingsByKey,
      technologiesByKey,
      vanillaBaseline,
      i18n,
      layerResourceKey,
      layerTraitKey,
      selectedTraitKeys,
      selectedTraitCategories,
      selectedTraitSubtypes,
      selectedTraitDimensions,
      incorporationCountry,
      incorporationCultureKeys,
      selectedCulture,
      matchingCultureKeys,
      religionsByKey,
      selectedReligionKey,
    ],
  );

  // Lazy-load native state trait PNG icons only when the State Traits layer is active
  useEffect(() => {
    if (layerMode !== "trait" || !layerOutput.traitIconClusters?.length) return;
    const urls = new Set<string>();
    for (const cluster of layerOutput.traitIconClusters) {
      for (const icon of cluster.icons) {
        if (icon.url) urls.add(icon.url);
      }
    }
    const missing = [...urls].filter((u) => !traitIconImageCache.has(u));
    if (missing.length === 0) return;

    let cancelled = false;
    Promise.all(missing.map((u) => loadTraitIconImage(u))).then((loaded) => {
      if (cancelled) return;
      if (loaded.some(Boolean)) {
        setTraitIconsTick((t) => t + 1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [layerMode, layerOutput.traitIconClusters]);

  // Group traits by fine-grained subtype for the layer dropdown (<optgroup>)
  const groupedTraitsForSelect = useMemo(() => {
    const map = new Map<string, StateTraitRecord[]>();
    for (const tr of availableTraits) {
      const sub = getPrimaryTraitSubtypeKey(tr, i18n);
      let list = map.get(sub);
      if (!list) {
        list = [];
        map.set(sub, list);
      }
      list.push(tr);
    }
    return STATE_TRAIT_SUBTYPES.filter((def) => (map.get(def.key)?.length || 0) > 0).map((def) => ({
      catKey: def.key,
      label: getTraitSubtypeLabel(def.key, i18n),
      traits: map.get(def.key) || [],
    }));
  }, [availableTraits, i18n]);

  const paintAndPresent = useCallback(
    (boxOverride?: ScreenRect | null) => {
      const engine = engineRef.current;
      const canvas = canvasRef.current;
      if (!engine || !canvas) return;
      const { width: viewW, height: viewH } = viewSizeRef.current;
      if (viewW <= 0 || viewH <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const targetW = Math.max(1, Math.round(viewW * dpr));
      const targetH = Math.max(1, Math.round(viewH * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const effectiveLabels =
        layerMode === "owner" && ownerFilter
          ? layerOutput.labels.filter((l) => !l.ownerTag || l.ownerTag === ownerFilter)
          : layerOutput.labels;

      engine.renderViewport(ctx, viewW, viewH, transformRef.current, {
        labels: effectiveLabels,
        showLabels:
          (layerMode === "owner" && showOwnerLabels) ||
          layerMode === "resource" ||
          layerMode === "mapi" ||
          layerMode === "delta" ||
          layerMode === "incorporation",
        traitIconClusters: layerMode === "trait" ? layerOutput.traitIconClusters : undefined,
        traitIconImages: layerMode === "trait" ? traitIconImageCache : undefined,
        visibleStateKeys,
        specificTraitFilterActive: layerOutput.specificTraitFilterActive,
        selectionBox: boxOverride !== undefined ? boxOverride : selectionBox,
        selectedStateKeys,
        seaColor: DEFAULT_SEA_HEX,
      });
    },
    [
      layerOutput.labels,
      layerOutput.traitIconClusters,
      layerOutput.specificTraitFilterActive,
      layerMode,
      ownerFilter,
      showOwnerLabels,
      visibleStateKeys,
      selectionBox,
      selectedStateKeys,
      traitIconsTick,
    ],
  );

  // Repaint offscreen raster whenever layer / filter / selection / hover changes
  useEffect(() => {
    const engine = engineRef.current;
    if (!engineReady || !engine) return;
    engine.paintRaster({
      mode: layerOutput.rasterMode,
      stateColors: layerOutput.stateColors,
      terrainColors: layerOutput.terrainColors,
      ownerColors: layerOutput.ownerColors,
      splitStateKeys: layerOutput.splitStateKeys,
      selectedOwnerTag: selectedOwnerTag || undefined,
      emphasizeSelectedBorder: layerOutput.emphasizeSelectedBorder,
      seaStateKeys,
      visibleStateKeys,
      selectedStateKeys,
      hoveredStateKey: hovered?.pick.stateKey || null,
      seaColor: DEFAULT_SEA_HEX,
    });
    paintAndPresent();
  }, [
    engineReady,
    layerOutput,
    selectedOwnerTag,
    seaStateKeys,
    visibleStateKeys,
    selectedStateKeys,
    hovered?.pick.stateKey,
    paintAndPresent,
  ]);

  // Observe container resize (including fullscreen toggle)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const syncSize = () => {
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const prev = viewSizeRef.current;
      viewSizeRef.current = { width: rect.width, height: rect.height };
      if (engineRef.current) {
        if (prev.width === 0 || prev.height === 0) {
          transformRef.current = engineRef.current.computeFitTransform(rect.width, rect.height);
        } else if (prev.width !== rect.width || prev.height !== rect.height) {
          // Preserve current zoom level and viewport center when side summary panel opens/closes
          const cur = transformRef.current;
          transformRef.current = {
            scale: cur.scale,
            offsetX: cur.offsetX + (rect.width - prev.width) / 2,
            offsetY: cur.offsetY + (rect.height - prev.height) / 2,
          };
        }
      }
      paintAndPresent();
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [isFullscreen, engineReady, paintAndPresent]);

  // Focus on requested state key (e.g. from /state-region/:key "Locate on Map")
  useEffect(() => {
    if (!engineReady || !focusStateKey || !engineRef.current) return;
    const pole = engineRef.current.getPoleInWorld(focusStateKey);
    if (!pole) return;
    const { width: viewW, height: viewH } = viewSizeRef.current;
    const fitScale = engineRef.current.computeFitTransform(viewW, viewH).scale;
    const targetScale = Math.min(MAX_SCALE, fitScale * 3.2);
    transformRef.current = {
      scale: targetScale,
      offsetX: viewW / 2 - pole.x * targetScale,
      offsetY: viewH / 2 - pole.y * targetScale,
    };
    paintAndPresent();
  }, [engineReady, focusStateKey, paintAndPresent]);

  // Focus viewport on a set of state keys (e.g. selected culture's homeland states)
  useEffect(() => {
    if (!engineReady || !focusStateKeys || focusStateKeys.length === 0 || !engineRef.current) return;
    const { width: viewW, height: viewH } = viewSizeRef.current;
    if (viewW <= 0 || viewH <= 0) return;
    const focused = engineRef.current.computeFocusTransform(focusStateKeys, viewW, viewH, MAX_SCALE);
    if (!focused) return;
    transformRef.current = focused;
    paintAndPresent();
  }, [engineReady, focusStateKeys, paintAndPresent]);

  // Keyboard shortcuts: Esc unlocks tooltip first (then exits fullscreen); Alt toggles lock on hovered state
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (lockedTooltip) {
          setLockedTooltip(null);
        } else if (isFullscreen) {
          setIsFullscreen(false);
        }
      } else if (
        e.key === "Alt" &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)
      ) {
        if (lockedTooltip) {
          e.preventDefault();
          setLockedTooltip(null);
        } else if (hovered) {
          e.preventDefault();
          setLockedTooltip(hovered);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isFullscreen, lockedTooltip, hovered]);

  const getMinScale = useCallback((): number => {
    const engine = engineRef.current;
    if (!engine) return MIN_SCALE;
    const { width: viewW, height: viewH } = viewSizeRef.current;
    if (viewW <= 0 || viewH <= 0) return MIN_SCALE;
    const fitScale = engine.computeFitTransform(viewW, viewH).scale;
    return Math.max(MIN_SCALE, fitScale);
  }, []);

  const clampTransform = useCallback((next: MapTransform): MapTransform => {
    const engine = engineRef.current;
    if (!engine) return next;
    const { width: viewW, height: viewH } = viewSizeRef.current;
    const minScale = getMinScale();
    const scale = Math.max(minScale, Math.min(MAX_SCALE, next.scale));
    const scaledW = engine.worldWidth * scale;
    const scaledH = engine.worldHeight * scale;

    // Normalize horizontal wraparound (keep single-world centered when at fit scale)
    let offsetX = next.offsetX;
    if (scaledW <= viewW + 2) {
      offsetX = (viewW - scaledW) / 2;
    } else if (scaledW > 0) {
      while (offsetX > viewW) offsetX -= scaledW;
      while (offsetX < -scaledW) offsetX += scaledW;
    }

    // Keep vertical bounds within reasonable margin
    let offsetY = next.offsetY;
    const minY = Math.min(viewH - scaledH, viewH * 0.25 - scaledH);
    const maxY = Math.max(0, viewH * 0.75);
    if (scaledH <= viewH) {
      offsetY = (viewH - scaledH) / 2;
    } else {
      offsetY = Math.max(minY, Math.min(maxY, offsetY));
    }

    return { scale, offsetX, offsetY };
  }, [getMinScale]);

  const zoomBy = useCallback(
    (factor: number, anchorX?: number, anchorY?: number) => {
      const { width: viewW, height: viewH } = viewSizeRef.current;
      const cx = anchorX ?? viewW / 2;
      const cy = anchorY ?? viewH / 2;
      const cur = transformRef.current;
      const minScale = getMinScale();
      const nextScale = Math.max(minScale, Math.min(MAX_SCALE, cur.scale * factor));
      const ratio = nextScale / cur.scale;
      const nextOffsetX = cx - (cx - cur.offsetX) * ratio;
      const nextOffsetY = cy - (cy - cur.offsetY) * ratio;
      transformRef.current = clampTransform({
        scale: nextScale,
        offsetX: nextOffsetX,
        offsetY: nextOffsetY,
      });
      paintAndPresent();
    },
    [clampTransform, getMinScale, paintAndPresent],
  );

  const resetView = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const { width: viewW, height: viewH } = viewSizeRef.current;
    transformRef.current = engine.computeFitTransform(viewW, viewH);
    paintAndPresent();
  }, [paintAndPresent]);

  const focusFilteredStates = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const targetKeys =
      visibleStateKeys && visibleStateKeys.size > 0
        ? visibleStateKeys
        : selectedStateKeys.size > 0
          ? selectedStateKeys
          : null;
    if (!targetKeys || targetKeys.size === 0) return;
    const { width: viewW, height: viewH } = viewSizeRef.current;
    const focused = engine.computeFocusTransform(targetKeys, viewW, viewH, MAX_SCALE);
    if (!focused) return;
    transformRef.current = clampTransform(focused);
    paintAndPresent();
  }, [visibleStateKeys, selectedStateKeys, clampTransform, paintAndPresent]);

  // Wheel zoom centered at cursor; when zooming out at minimum fit scale, let wheel scroll the page naturally
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      // Allow scrolling inside a locked map tooltip without zooming the map
      if (tooltipRef.current && tooltipRef.current.contains(event.target as Node)) {
        return;
      }
      const cur = transformRef.current;
      const minScale = getMinScale();
      if (!isFullscreen && event.deltaY > 0 && cur.scale <= minScale * 1.01) {
        return;
      }
      event.preventDefault();
      setLockedTooltip(null);
      const rect = stage.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const factor = event.deltaY < 0 ? 1.18 : 1 / 1.18;
      zoomBy(factor, x, y);
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [zoomBy, getMinScale, isFullscreen]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    // Ignore clicks inside a locked tooltip so users can scroll or click traits inside it
    if (tooltipRef.current && tooltipRef.current.contains(event.target as Node)) {
      return;
    }
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    // Middle-click toggles locked tooltip for current hovered/picked state
    if (event.button === 1) {
      event.preventDefault();
      if (lockedTooltip) {
        setLockedTooltip(null);
        return;
      }
      const engine = engineRef.current;
      const pick = hovered?.pick ?? (engine ? engine.pickAtScreen(x, y, transformRef.current) : null);
      if (pick && pick.stateKey && !seaStateKeys.has(pick.stateKey)) {
        setLockedTooltip({ pick, x, y });
      }
      return;
    }

    if (event.button !== 0) return;
    if (lockedTooltip) setLockedTooltip(null);

    pinchRef.current.pointers.set(event.pointerId, { x, y });
    if (pinchRef.current.pointers.size === 2) {
      const pts = [...pinchRef.current.pointers.values()];
      pinchRef.current.lastDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      dragRef.current = null;
      return;
    }

    stage.setPointerCapture(event.pointerId);
    const isBox = boxSelectTool || event.shiftKey;
    dragRef.current = {
      active: true,
      mode: isBox ? "box" : "pan",
      pointerId: event.pointerId,
      startX: x,
      startY: y,
      lastX: x,
      lastY: y,
      moved: false,
      additive: event.ctrlKey || event.metaKey || event.shiftKey,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    const engine = engineRef.current;
    if (!stage || !engine) return;
    const rect = stage.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    if (pinchRef.current.pointers.has(event.pointerId)) {
      pinchRef.current.pointers.set(event.pointerId, { x, y });
    }
    if (pinchRef.current.pointers.size === 2) {
      const pts = [...pinchRef.current.pointers.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (pinchRef.current.lastDist > 0 && dist > 0) {
        const cx = (pts[0].x + pts[1].x) / 2;
        const cy = (pts[0].y + pts[1].y) / 2;
        zoomBy(dist / pinchRef.current.lastDist, cx, cy);
      }
      pinchRef.current.lastDist = dist;
      return;
    }

    const drag = dragRef.current;
    if (drag && drag.active && drag.pointerId === event.pointerId) {
      const dx = x - drag.lastX;
      const dy = y - drag.lastY;
      if (Math.hypot(x - drag.startX, y - drag.startY) > 4) {
        drag.moved = true;
      }
      drag.lastX = x;
      drag.lastY = y;

      if (drag.mode === "pan") {
        const cur = transformRef.current;
        transformRef.current = clampTransform({
          scale: cur.scale,
          offsetX: cur.offsetX + dx,
          offsetY: cur.offsetY + dy,
        });
        paintAndPresent();
      } else {
        const box: ScreenRect = {
          x: Math.min(drag.startX, x),
          y: Math.min(drag.startY, y),
          width: Math.abs(x - drag.startX),
          height: Math.abs(y - drag.startY),
        };
        setSelectionBox(box);
        paintAndPresent(box);
      }
      return;
    }

    // Hover O(1) pixel picking
    const pick = engine.pickAtScreen(x, y, transformRef.current);
    if (pick && pick.stateKey && !seaStateKeys.has(pick.stateKey)) {
      setHovered({ pick, x, y });
    } else {
      setHovered(null);
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    const engine = engineRef.current;
    pinchRef.current.pointers.delete(event.pointerId);
    if (pinchRef.current.pointers.size < 2) {
      pinchRef.current.lastDist = 0;
    }

    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (stage?.hasPointerCapture(event.pointerId)) {
      stage.releasePointerCapture(event.pointerId);
    }

    const rect = stage?.getBoundingClientRect();
    const x = rect ? event.clientX - rect.left : drag.lastX;
    const y = rect ? event.clientY - rect.top : drag.lastY;

    if (drag.mode === "box" && drag.moved && engine) {
      const box: ScreenRect = {
        x: Math.min(drag.startX, x),
        y: Math.min(drag.startY, y),
        width: Math.abs(x - drag.startX),
        height: Math.abs(y - drag.startY),
      };
      const picked = engine.pickStatesInScreenRect(box, transformRef.current, seaStateKeys);
      if (picked.length > 0) {
        onBoxSelectStates(picked, drag.additive);
      }
      setSelectionBox(null);
      paintAndPresent(null);
    } else if (!drag.moved && engine) {
      const pick = engine.pickAtScreen(x, y, transformRef.current);
      if (pick && pick.stateKey && !seaStateKeys.has(pick.stateKey)) {
        onToggleSelectState(pick.stateKey, true);
      }
    }

    dragRef.current = null;
    setIsDragging(false);
  };

  const handleDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    const engine = engineRef.current;
    if (!stage || !engine) return;
    const rect = stage.getBoundingClientRect();
    const pick = engine.pickAtScreen(
      event.clientX - rect.left,
      event.clientY - rect.top,
      transformRef.current,
    );
    if (pick && pick.stateKey && !seaStateKeys.has(pick.stateKey)) {
      onOpenStateDetail(pick.stateKey);
    } else {
      resetView();
    }
  };

  const handleExportPng = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const dataUrl = engine.exportPngDataUrl({
      title: `${manifest.title[locale]} · ${layerOutput.title}`,
      subtitle: `v${manifest.victoria3Version} · ${gridDims ? `${gridDims.w}×${gridDims.h}` : ""}`,
      labels:
        (layerMode === "owner" && showOwnerLabels) ||
        layerMode === "resource" ||
        layerMode === "mapi" ||
        layerMode === "delta"
          ? layerOutput.labels
          : undefined,
      traitIconClusters: layerMode === "trait" ? layerOutput.traitIconClusters : undefined,
      traitIconImages: layerMode === "trait" ? traitIconImageCache : undefined,
      visibleStateKeys,
      specificTraitFilterActive: layerOutput.specificTraitFilterActive,
      legend: layerOutput.legend,
    });
    if (!dataUrl) return;
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `vic3-map-${manifest.id}-${layerMode}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setExportFeedback(true);
    window.setTimeout(() => setExportFeedback(false), 1800);
  };

  const allModeTabs: Array<{ mode: MapLayerMode; icon: string; zh: string; en: string }> = [
    { mode: "owner", icon: "globe", zh: "开局归属", en: "Starting Owners" },
    { mode: "resource", icon: "sparkles", zh: "资源热力图", en: "Resources" },
    { mode: "trait", icon: "layers", zh: "地区特质", en: "State Traits" },
    { mode: "mapi", icon: "compass", zh: "MAPI", en: "MAPI" },
    { mode: "terrain", icon: "mountain", zh: "陆地地形", en: "Terrain" },
    { mode: "strategic", icon: "map", zh: "战略区域", en: "Strategic Regions" },
    { mode: "incorporation", icon: "milestone", zh: "整合时间", en: "Incorporation" },
    ...(allowedLayerModes?.includes("culture")
      ? [{ mode: "culture" as const, icon: "globe", zh: "文化亲缘", en: "Cultural Affinity" }]
      : []),
    ...(allowedLayerModes?.includes("cultureFilter")
      ? [{ mode: "cultureFilter" as const, icon: "layers", zh: "筛选本土", en: "Filtered Homelands" }]
      : []),
    ...(allowedLayerModes?.includes("religion")
      ? [{ mode: "religion" as const, icon: "globe", zh: "国教分布", en: "State Religions" }]
      : []),
    ...(hasVanillaBaseline
      ? [{ mode: "delta" as const, icon: "diff", zh: "原版对比 Delta", en: "Vanilla Delta" }]
      : []),
  ];
  const modeTabs =
    allowedLayerModes && allowedLayerModes.length > 0
      ? allModeTabs.filter((tab) => allowedLayerModes.includes(tab.mode))
      : allModeTabs;

  const countryNameByTag = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of countries) {
      if (c.tag) {
        map.set(c.tag, countryDisplayNameOverride?.get(c.tag) || entityText(i18n, c, "name", c.tag));
      }
    }
    return map;
  }, [countries, i18n, countryDisplayNameOverride]);

  const sortedCountriesForInc = useMemo(() => {
    return [...countries]
      .filter((c) => Boolean(c.tag))
      .sort((a, b) => {
        const na = entityText(i18n, a, "name", a.tag);
        const nb = entityText(i18n, b, "name", b.tag);
        return na.localeCompare(nb, tLocale(locale, "v2.ui.30cd3cfc", "en"));
      });
  }, [countries, i18n, locale]);

  const startingOwnerOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const st of stateRegions) {
      if (seaStateKeys.has(st.key)) continue;
      for (const o of st.starting_owners || []) {
        if (!o.tag) continue;
        counts.set(o.tag, (counts.get(o.tag) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .map(([tag, count]) => ({
        tag,
        count,
        name: countryNameByTag.get(tag) || tag,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, tLocale(locale, "v2.ui.30cd3cfc", "en")));
  }, [stateRegions, seaStateKeys, countryNameByTag, locale]);

  const canFocusView = Boolean(
    (visibleStateKeys && visibleStateKeys.size > 0) || selectedStateKeys.size > 0,
  );

  const activeTooltip = lockedTooltip ?? hovered;
  const isTooltipLocked = Boolean(lockedTooltip);
  const hoveredState = activeTooltip ? stateByKey.get(activeTooltip.pick.stateKey) : undefined;
  const hoveredMeta = activeTooltip ? layerOutput.metaByState.get(activeTooltip.pick.stateKey) : undefined;
  const hoveredTerrainDef = activeTooltip?.pick.terrainKey
    ? TERRAIN_DEF_BY_KEY.get(activeTooltip.pick.terrainKey)
    : undefined;

  const hoveredTerrainBattleConditions = useMemo(() => {
    if (layerMode !== "terrain" || !hoveredTerrainDef) return [];
    const ext = dataset?.militaryExtended;
    if (!ext?.battle_conditions?.length || !ext?.terrain_combat?.length) return [];
    const tKey = hoveredTerrainDef.tacticsTerrainKey || hoveredTerrainDef.key;
    const combatRec =
      ext.terrain_combat.find((tc) => tc.key === tKey) ||
      ext.terrain_combat.find((tc) => tc.key === `${tKey}s` || `${tc.key}s` === tKey);
    const labelSet = new Set(combatRec?.labels || []);
    const ranked: Array<{ key: string; name: string; add: number }> = [];
    for (const bc of ext.battle_conditions) {
      let add = 0;
      for (const tb of bc.terrain_bonuses || []) {
        if (tb.terrain === tKey || (combatRec && tb.terrain === combatRec.key)) add += tb.add;
      }
      for (const lb of bc.label_bonuses || []) {
        if (labelSet.has(lb.label)) add += lb.add;
      }
      if (add > 0) {
        ranked.push({ key: bc.key, name: getMilitaryDisplayName(bc, i18n), add });
      }
    }
    return ranked.sort((a, b) => b.add - a.add).slice(0, 4);
  }, [layerMode, hoveredTerrainDef, dataset?.militaryExtended, i18n]);
  const hoveredStateTraits = useMemo(
    () => (hoveredState ? getStateTraitRecords(hoveredState) : []),
    [hoveredState],
  );
  const useTwoColumnTraitTooltip =
    layerMode === "trait" &&
    (hoveredMeta?.structuredTraits?.length || 0) >= 3 &&
    viewSizeRef.current.width >= 640;

  // Measure real tooltip DOM bounds and avoid stage edges & cursor cleanly across all 4 quadrants
  useLayoutEffect(() => {
    if (!activeTooltip || !tooltipRef.current) return;
    const { width: viewW, height: viewH } = viewSizeRef.current;
    const tipRect = tooltipRef.current.getBoundingClientRect();
    const tipW = Math.min(viewW - 16, Math.max(200, Math.ceil(tipRect.width)));
    const tipH = Math.min(viewH - 16, Math.max(80, Math.ceil(tipRect.height)));
    const margin = 8;
    const gapX = 16;
    const gapY = 14;

    // Horizontal placement: prefer right of cursor, flip left if overflowing right edge
    let left: number;
    if (activeTooltip.x + gapX + tipW <= viewW - margin) {
      left = activeTooltip.x + gapX;
    } else if (activeTooltip.x - gapX - tipW >= margin) {
      left = activeTooltip.x - gapX - tipW;
    } else {
      left = Math.max(margin, Math.min(viewW - tipW - margin, activeTooltip.x - tipW * 0.5));
    }

    // Vertical placement: prefer below cursor, flip above if overflowing bottom edge
    let top: number;
    if (activeTooltip.y + gapY + tipH <= viewH - margin) {
      top = activeTooltip.y + gapY;
    } else if (activeTooltip.y - gapY - tipH >= margin) {
      top = activeTooltip.y - gapY - tipH;
    } else {
      // Tall tooltip near vertical middle: clamp strictly inside stage so nothing is clipped
      top = Math.max(margin, Math.min(viewH - tipH - margin, activeTooltip.y - tipH * 0.5));
    }

    setTooltipPos({ left: Math.round(left), top: Math.round(top) });
  }, [activeTooltip, layerMode, hoveredState?.key, useTwoColumnTraitTooltip]);

  const mapBarSubtypes = useMemo(
    () => (availableTraitSubtypes || []).filter((s) => s.showOnMapBar && s.count > 0),
    [availableTraitSubtypes],
  );
  const hiddenActiveSubtypeCount = useMemo(() => {
    const barKeys = new Set(mapBarSubtypes.map((s) => s.key));
    return (selectedTraitSubtypes || []).filter((k) => !barKeys.has(k)).length;
  }, [mapBarSubtypes, selectedTraitSubtypes]);

  return (
    <section
      className={`v2-map-card ${isFullscreen ? "is-fullscreen" : ""}`}
      aria-label={tLocale(locale, "v2.ui.5042c420", "Interactive World Map")}
    >
      <div className="v2-map-controls">
        <div className="v2-map-mode-tabs" role="tablist" aria-label={tLocale(locale, "v2.ui.e25c7685", "Map Layers")}>
          {modeTabs.map((tab) => (
            <button
              key={tab.mode}
              type="button"
              role="tab"
              aria-selected={layerMode === tab.mode}
              className={`v2-map-mode-btn ${layerMode === tab.mode ? "is-active" : ""}`}
              onClick={() => onLayerModeChange(tab.mode)}
            >
              <LucideIcon name={tab.icon} size={14} />
              <span>{pickBilingualText(locale, tab.zh, tab.en)}</span>
            </button>
          ))}
        </div>

        <div className="v2-map-actions">
          {layerMode === "owner" ? (
            <>
              {onOwnerFilterChange && !hideOwnerDropdown ? (
                <select
                  className="v2-region-select"
                  style={{ height: 30, fontSize: "var(--text-xs)", maxWidth: 155 }}
                  aria-label={tLocale(locale, "v2.ui.96ebe1d2", "Filter by Starting Country")}
                  value={ownerFilter}
                  onChange={(e) => onOwnerFilterChange(e.target.value)}
                >
                  <option value="">
                    {tLocale(locale, "v2.ui.40953d03", "All Starting Countries")}
                  </option>
                  {startingOwnerOptions.map((o) => (
                    <option key={o.tag} value={o.tag}>
                      {o.tag} · {o.name} ({o.count})
                    </option>
                  ))}
                </select>
              ) : null}
              <button
                type="button"
                className={`v2-map-tool-btn ${showOwnerLabels ? "is-active" : ""}`}
                aria-pressed={showOwnerLabels}
                title={tLocale(locale, "v2.ui.a1fb436f", "Toggle country name labels on map")}
                onClick={() => setShowOwnerLabels((v) => !v)}
              >
                <LucideIcon name="type" size={14} />
                <span>{tLocale(locale, "v2.ui.aec97651", "Names")}</span>
              </button>
            </>
          ) : null}

          {layerMode === "resource" ? (
            <select
              className="v2-region-select"
              style={{ height: 30, fontSize: "var(--text-xs)" }}
              aria-label={tLocale(locale, "v2.ui.9e9a253e", "Resource Layer Subject")}
              value={layerResourceKey}
              onChange={(e) => onLayerResourceKeyChange(e.target.value)}
            >
              <option value="arable_land">
                {getResourceDisplayName("arable_land", i18n, buildingsByKey)}
              </option>
              {availableResourceKeys.map((rKey) => (
                <option key={rKey} value={rKey}>
                  {getResourceDisplayName(rKey, i18n, buildingsByKey)}
                </option>
              ))}
            </select>
          ) : null}

          {layerMode === "delta" ? (
            <select
              className="v2-region-select"
              style={{ height: 30, fontSize: "var(--text-xs)" }}
              aria-label={tLocale(locale, "v2.ui.0108a77d", "Delta Comparison Resource")}
              value={layerResourceKey}
              onChange={(e) => onLayerResourceKeyChange(e.target.value)}
            >
              {availableResourceKeys.map((rKey) => (
                <option key={rKey} value={rKey}>
                  {getResourceDisplayName(rKey, i18n, buildingsByKey)}
                </option>
              ))}
            </select>
          ) : null}

          {layerMode === "trait" ? (
            <select
              className="v2-region-select"
              style={{ height: 30, fontSize: "var(--text-xs)", maxWidth: 230 }}
              aria-label={tLocale(locale, "v2.ui.039f3540", "State Trait Subject")}
              value={layerTraitKey}
              onChange={(e) => onLayerTraitKeyChange(e.target.value)}
            >
              <option value="__any_trait">
                {tLocale(locale, "v2.ui.57bd436a", "All State Traits (Icons)")}
              </option>
              {groupedTraitsForSelect.map((grp) => (
                <optgroup key={grp.catKey} label={`${grp.label} (${grp.traits.length})`}>
                  {grp.traits.map((tr) => (
                    <option key={tr.key} value={tr.key}>
                      {entityText(i18n, tr, "name", tr.key)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          ) : null}

          {layerMode === "incorporation" && onIncorporationTargetTagChange ? (
            <>
              <select
                className="v2-region-select"
                style={{ height: 30, fontSize: "var(--text-xs)", maxWidth: 220 }}
                aria-label={tLocale(locale, "v2.ui.95e7c748", "Incorporation Target Country")}
                value={incorporationTargetTag}
                onChange={(e) => onIncorporationTargetTagChange(e.target.value)}
              >
                <option value="">
                  {tLocale(locale, "v2.ui.4b2d9ee0", "Select Target Country…")}
                </option>
                {sortedCountriesForInc.map((c) => (
                  <option key={c.tag} value={c.tag}>
                    {c.tag} · {countryNameByTag.get(c.tag) || entityText(i18n, c, "name", c.tag)}
                  </option>
                ))}
              </select>
              {onOpenIncorporationPanel ? (
                <button
                  type="button"
                  className="v2-map-tool-btn"
                  title={tLocale(locale, "v2.ui.e44a0ad1", "Open full culture & incorporation filter panel")}
                  onClick={onOpenIncorporationPanel}
                >
                  <LucideIcon name="sliders-horizontal" size={14} />
                  <span>{tLocale(locale, "v2.ui.e35fbcad", "Cultures")}</span>
                </button>
              ) : null}
            </>
          ) : null}

          {!hideBoxSelect ? (
            <button
              type="button"
              className={`v2-map-tool-btn ${boxSelectTool ? "is-active" : ""}`}
              aria-pressed={boxSelectTool}
              title={tLocale(locale, "v2.ui.eb39d693", "Toggle box selection (or hold Shift + Drag)")}
              onClick={() => setBoxSelectTool((v) => !v)}
            >
              <LucideIcon name="box-select" size={14} />
              <span>{tLocale(locale, "v2.ui.1ce4aa32", "Box Select")}</span>
            </button>
          ) : null}

          <button
            type="button"
            className="v2-map-tool-btn"
            aria-label={tLocale(locale, "v2.ui.ea2ecfde", "Zoom In")}
            title={tLocale(locale, "v2.ui.ea2ecfde", "Zoom In")}
            onClick={() => zoomBy(1.3)}
          >
            <LucideIcon name="zoom-in" size={14} />
          </button>

          <button
            type="button"
            className="v2-map-tool-btn"
            aria-label={tLocale(locale, "v2.ui.06ae6389", "Zoom Out")}
            title={tLocale(locale, "v2.ui.06ae6389", "Zoom Out")}
            onClick={() => zoomBy(1 / 1.3)}
          >
            <LucideIcon name="zoom-out" size={14} />
          </button>

          {canFocusView ? (
            <button
              type="button"
              className="v2-map-tool-btn"
              aria-label={tLocale(locale, "v2.ui.9219fda4", "Focus on Filtered or Selected States")}
              title={tLocale(locale, "v2.ui.10ceb2a6", "Zoom and center on filtered or selected states")}
              onClick={focusFilteredStates}
            >
              <LucideIcon name="crosshair" size={14} />
              <span>{tLocale(locale, "v2.ui.920ea95f", "Focus")}</span>
            </button>
          ) : null}

          <button
            type="button"
            className="v2-map-tool-btn"
            aria-label={tLocale(locale, "v2.ui.e3d3cd8d", "Reset View")}
            title={tLocale(locale, "v2.ui.e3d3cd8d", "Reset View")}
            onClick={resetView}
          >
            <LucideIcon name="rotate-ccw" size={14} />
          </button>

          <button
            type="button"
            className="v2-map-tool-btn"
            aria-label={tLocale(locale, "v2.ui.87a416c3", "Export High-Res PNG")}
            title={tLocale(locale, "v2.ui.87a416c3", "Export High-Res PNG")}
            disabled={!engineReady}
            onClick={handleExportPng}
          >
            <LucideIcon name="download" size={14} />
            <span>{exportFeedback ? (tLocale(locale, "v2.ui.4b392cbc", "Saved")) : "PNG"}</span>
          </button>

          <button
            type="button"
            className={`v2-map-tool-btn ${isFullscreen ? "is-active" : ""}`}
            aria-label={isFullscreen ? (tLocale(locale, "v2.ui.427a0f40", "Exit Fullscreen")) : tLocale(locale, "v2.ui.81dba236", "Fullscreen")}
            title={isFullscreen ? (tLocale(locale, "v2.ui.427a0f40", "Exit Fullscreen")) : tLocale(locale, "v2.ui.81dba236", "Fullscreen")}
            onClick={() => setIsFullscreen((v) => !v)}
          >
            <LucideIcon name={isFullscreen ? "minimize-2" : "maximize-2"} size={14} />
          </button>

          {onHideMap && !isFullscreen ? (
            <button
              type="button"
              className="v2-map-tool-btn"
              aria-label={tLocale(locale, "v2.ui.cb8a115e", "Hide Map")}
              title={tLocale(locale, "v2.ui.cb8a115e", "Hide Map")}
              onClick={onHideMap}
            >
              <LucideIcon name="chevron-up" size={14} />
              <span>{tLocale(locale, "v2.ui.f514f3dd", "Hide")}</span>
            </button>
          ) : null}
        </div>
      </div>

      {layerMode === "trait" && mapBarSubtypes.length > 0 ? (
        <div
          className="v2-map-trait-bar"
          role="group"
          aria-label={tLocale(locale, "v2.ui.31dacd9f", "Trait Map Subtype Filter")}
        >
          <button
            type="button"
            className={`v2-map-trait-chip ${!layerOutput.specificTraitFilterActive ? "is-active" : ""}`}
            aria-pressed={!layerOutput.specificTraitFilterActive}
            onClick={() => {
              onLayerTraitKeyChange("__any_trait");
              onClearTraitLayerFilters?.();
            }}
          >
            <span>{t("filter.stateTrait.all", "All")}</span>
          </button>
          {mapBarSubtypes.map((sub) => {
            const active = Boolean(selectedTraitSubtypes?.includes(sub.key));
            const label = getTraitSubtypeLabel(sub.key, i18n);
            return (
              <button
                key={sub.key}
                type="button"
                className={`v2-map-trait-chip ${active ? "is-active" : ""}`}
                aria-pressed={active}
                title={
                  tLocale(locale, "v2.ui.9f0a9fe8", "Filter & highlight {v0} ({v1} traits)", { v0: label, v1: sub.count })
                }
                onClick={() => onToggleTraitSubtype?.(sub.key)}
              >
                <span>{label}</span>
                <span className="v2-map-trait-chip-count tnum">{sub.count}</span>
              </button>
            );
          })}
          {onToggleTraitDimension ? (
            <button
              type="button"
              className={`v2-map-trait-chip ${
                selectedTraitDimensions?.includes("dim_penalty") ? "is-active" : ""
              }`}
              aria-pressed={Boolean(selectedTraitDimensions?.includes("dim_penalty"))}
              title={tLocale(locale, "v2.ui.a9204dd2", "Highlight states with any negative trait penalty")}
              onClick={() => onToggleTraitDimension("dim_penalty")}
            >
              <span>{tLocale(locale, "v2.ui.0c88a9df", "Any Penalty")}</span>
            </button>
          ) : null}
          {onOpenTraitFilterDrawer && !isFullscreen ? (
            <button
              type="button"
              className={`v2-map-trait-chip ${hiddenActiveSubtypeCount > 0 ? "is-active" : ""}`}
              onClick={onOpenTraitFilterDrawer}
              title={
                tLocale(locale, "v2.ui.a7095a22", "Open full effect filter drawer (copper, lead, sulfur, gold, military, tech modifiers, specific traits)")
              }
            >
              <LucideIcon name="sliders-horizontal" size={12} />
              <span>
                {tLocale(locale, "v2.ui.5e5ca346", "More Filters…")}
                {hiddenActiveSubtypeCount > 0 ? ` (${hiddenActiveSubtypeCount})` : ""}
              </span>
            </button>
          ) : null}
        </div>
      ) : null}

      <div
        ref={stageRef}
        className={`v2-map-stage ${isDragging ? "is-dragging" : ""} ${boxSelectTool ? "is-box-mode" : ""}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onAuxClick={(e) => {
          if (e.button === 1) e.preventDefault();
        }}
        onPointerLeave={() => {
          if (!dragRef.current?.active) setHovered(null);
        }}
        onDoubleClick={(e) => {
          if (tooltipRef.current && tooltipRef.current.contains(e.target as Node)) return;
          handleDoubleClick(e);
        }}
      >
        <canvas ref={canvasRef} className="v2-map-canvas" />

        {mapLoading || !engineReady ? (
          <div className="v2-map-status-overlay">
            {mapLoading
              ? tLocale(locale, "v2.ui.229d2a16", "Decoding interactive map raster…")
              : tLocale(locale, "v2.ui.594d7802", "Map data unavailable for this database.")}
          </div>
        ) : null}

        {activeTooltip && hoveredState ? (
          <div
            ref={tooltipRef}
            className={`v2-map-tooltip ${layerMode === "trait" ? "is-trait-rich" : ""} ${
              useTwoColumnTraitTooltip ? "is-trait-grid-2" : ""
            } ${isTooltipLocked ? "is-locked" : ""}`.trim()}
            style={{ left: tooltipPos.left, top: tooltipPos.top }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="v2-map-tooltip-head-bar">
              <div className="v2-map-tooltip-title">
                {entityText(i18n, hoveredState, "name", hoveredState.key)}
              </div>
              {isTooltipLocked ? (
                <button
                  type="button"
                  className="v2-map-tooltip-lock-btn"
                  onClick={() => setLockedTooltip(null)}
                  title={tLocale(locale, "v2.ui.b90f5438", "Unlock tooltip (Esc)")}
                >
                  <LucideIcon name="x" size={12} />
                  <span>{tLocale(locale, "tooltip.locked", "Locked")}</span>
                </button>
              ) : null}
            </div>
            {layerMode === "trait" && hoveredMeta?.structuredTraits ? (
              <>
                <div className="v2-map-tooltip-sub">
                  {(hoveredState.strategic_regions || [])
                    .slice(0, 1)
                    .map((sr) => entityText(i18n, sr, "name", sr.key))
                    .join(" · ") || hoveredState.key}
                  {" · "}
                  <span className="tnum">
                    {tLocale(locale, "v2.ui.8db167f8", "{v0} trait(s)", { v0: hoveredMeta.structuredTraits.length })}
                  </span>
                  {!isTooltipLocked ? (
                    <span className="v2-map-tooltip-hint">
                      {" · "}
                      {tLocale(locale, "v2.ui.06296bb2", "Middle-click / Alt to lock")}
                    </span>
                  ) : null}
                </div>
                <div className="v2-map-tooltip-rows">
                  <StateTraitsHoverList
                    traits={hoveredMeta.structuredTraits}
                    matchedTraitKeys={hoveredMeta.matchedTraitKeys}
                    specificFilterActive={layerOutput.specificTraitFilterActive}
                    i18n={i18n}
                    siteId={manifest.id}
                    technologiesByKey={technologiesByKey}
                    twoColumn={useTwoColumnTraitTooltip}
                    onSelectTrait={
                      isTooltipLocked && onSelectTraitFromTooltip
                        ? (tKey) => {
                            onSelectTraitFromTooltip(tKey);
                            setLockedTooltip(null);
                          }
                        : undefined
                    }
                  />
                </div>
              </>
            ) : (
              <>
                <div className="v2-map-tooltip-sub">
                  {hoveredMeta?.summary || hoveredState.key}
                </div>
                <div className="v2-map-tooltip-rows">
                  {layerMode === "terrain" && hoveredTerrainDef ? (
                    <>
                      <div className="v2-map-tooltip-row">
                        <span className="v2-muted">{tLocale(locale, "v2.ui.395404bf", "Pixel Terrain")}</span>
                        <span className="tnum">
                          {t(
                            hoveredTerrainDef.labelKey,
                            pickBilingualText(locale, hoveredTerrainDef.fallbackZh, hoveredTerrainDef.fallbackEn),
                          )}
                          {hoveredTerrainDef.combatWidthMult != null
                            ? ` (CW ×${hoveredTerrainDef.combatWidthMult})`
                            : ""}
                        </span>
                      </div>
                      {hoveredTerrainBattleConditions.length > 0 ? (
                        <div className="v2-map-tooltip-row" style={{ alignItems: "flex-start" }}>
                          <span className="v2-muted">{t("v2.map.terrainBattlePool", "Battle Conditions")}</span>
                          <span className="tnum" style={{ textAlign: "right", maxWidth: 190 }}>
                            {hoveredTerrainBattleConditions
                              .map((bc) => `${bc.name} (+${bc.add})`)
                              .join(" · ")}
                          </span>
                        </div>
                      ) : null}
                      {canNavMilitary ? (
                        <div className="v2-map-tooltip-row" style={{ marginTop: 2 }}>
                          <span className="v2-muted">{t("v2.map.terrainTacticsHint", "Tactics Simulator")}</span>
                          <button
                            type="button"
                            className="v2-btn is-sm"
                            style={{ height: 22, padding: "0 7px", fontSize: "12px" }}
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate("/military/army/tactics", {
                                query: { terrain: hoveredTerrainDef.tacticsTerrainKey || hoveredTerrainDef.key },
                              });
                            }}
                          >
                            <LucideIcon name="swords" size={11} />
                            <span>{t("v2.map.openTerrainTactics", "Condition Odds")}</span>
                          </button>
                        </div>
                      ) : null}
                    </>
                  ) : null}
                  {layerMode === "owner" &&
                  activeTooltip.pick.ownerTag &&
                  (hoveredState.starting_owners || []).length > 1 ? (
                    <div className="v2-map-tooltip-row">
                      <span className="v2-muted">{tLocale(locale, "v2.ui.904be506", "Hovered Owner")}</span>
                      <span className="tnum v2-delta-pos">
                        {`${countryNameByTag.get(activeTooltip.pick.ownerTag) || activeTooltip.pick.ownerTag} (${activeTooltip.pick.ownerTag})`}
                      </span>
                    </div>
                  ) : null}
                  {hoveredMeta?.details.slice(0, 4).map((row, idx) => (
                    <div key={`${row.label}-${idx}`} className="v2-map-tooltip-row">
                      <span className="v2-muted">{row.label}</span>
                      <span
                        className={`tnum ${
                          row.tone === "positive"
                            ? "v2-delta-pos"
                            : row.tone === "negative"
                              ? "v2-delta-neg"
                              : ""
                        }`}
                      >
                        {row.value}
                      </span>
                    </div>
                  ))}
                  <div className="v2-map-tooltip-row">
                    <span className="v2-muted">{tLocale(locale, "v2.ui.fc594e0c", "Population / Arable")}</span>
                    <span className="tnum">
                      {formatNumber(Number(hoveredState.starting_population || 0), locale, 0)} /{" "}
                      {formatNumber(Number(hoveredState.arable_land || 0), locale, 0)}
                    </span>
                  </div>
                  {hoveredStateTraits.length > 0 ? (
                    <div className="v2-map-tooltip-trait-strip">
                      {hoveredStateTraits.slice(0, 4).map((tr) => (
                        <span key={tr.key} className="v2-map-tooltip-trait-mini">
                          <img
                            src={stateTraitIconUrl(tr, manifest.id)}
                            alt=""
                            onError={(e) => {
                              e.currentTarget.style.display = "none";
                            }}
                          />
                          <span>{entityText(i18n, tr, "name", tr.key)}</span>
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              </>
            )}
          </div>
        ) : null}

        {activeFilterSummary ? (
          <div className="v2-map-filter-hud" role="status">
            <span className="tnum">{activeFilterSummary}</span>
            {canFocusView ? (
              <button
                type="button"
                className="v2-map-filter-hud-clear"
                title={tLocale(locale, "v2.ui.38f79064", "Focus map on matched states")}
                aria-label={tLocale(locale, "v2.ui.38f79064", "Focus map on matched states")}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  focusFilteredStates();
                }}
              >
                <LucideIcon name="crosshair" size={12} />
              </button>
            ) : null}
            {onClearAllFilters ? (
              <button
                type="button"
                className="v2-map-filter-hud-clear"
                title={tLocale(locale, "v2.ui.e1a30d7f", "Clear active filters")}
                aria-label={tLocale(locale, "v2.ui.e1a30d7f", "Clear active filters")}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onClearAllFilters();
                }}
              >
                <LucideIcon name="x" size={12} />
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="v2-map-hud-badge">
          <span className="v2-map-hint-desktop">
            {hintDesktop
              ? hintDesktop
              : hideBoxSelect
                ? layerMode === "culture" || layerMode === "cultureFilter"
                  ? tLocale(locale, "v2.ui.0e125727", "Click: select homeland culture · Double-click: open details · Middle-click/Alt: lock tooltip")
                  : layerMode === "religion"
                    ? tLocale(locale, "v2.ui.ae217277", "Click: open state religion · Double-click: state details · Middle-click/Alt: lock tooltip")
                    : tLocale(locale, "v2.ui.8ff3d6ca", "Click: highlight country · Double-click: open details · Middle-click/Alt: lock tooltip")
                : tLocale(locale, "v2.ui.983ec472", "Click: multi-select · Double-click: details · Middle-click/Alt: lock tooltip · Shift+Drag: box select")}
          </span>
          <span className="v2-map-hint-mobile">
            {hintMobile
              ? hintMobile
              : hideBoxSelect
                ? layerMode === "culture" || layerMode === "cultureFilter"
                  ? tLocale(locale, "v2.ui.427631e2", "Tap: select culture · Double-tap: details · Pinch: zoom")
                  : layerMode === "religion"
                    ? tLocale(locale, "v2.ui.77402d52", "Tap: open religion · Pinch: zoom")
                    : tLocale(locale, "v2.ui.d236ce99", "Tap: highlight · Double-tap: details · Pinch: zoom")
                : tLocale(locale, "v2.ui.5dc4c200", "Tap: select · Double-tap: details · Pinch: zoom")}
          </span>
          {layerMode === "trait" && layerOutput.traitMatchStats ? (
            <span className="tnum" style={{ color: "var(--vic-positive)", fontWeight: 700 }}>
              ·{" "}
              {layerOutput.specificTraitFilterActive
                ? tLocale(locale, "v2.ui.549df946", "Matched {v0} traits across {v1} states", { v0: layerOutput.traitMatchStats.matchedTraitCount, v1: layerOutput.traitMatchStats.matchedStateCount })
                : tLocale(locale, "v2.ui.9ac18b9c", "{v0} traits across {v1} states", { v0: layerOutput.traitMatchStats.matchedTraitCount, v1: layerOutput.traitMatchStats.matchedStateCount })}
            </span>
          ) : null}
        </div>
      </div>

      <div className="v2-map-legend" aria-label={tLocale(locale, "v2.ui.b83ba24e", "Map Legend")}>
        <span className="v2-map-legend-title">{layerOutput.title}</span>
        {layerMode === "terrain" && canNavMilitary
          ? LAND_TERRAIN_DEFS.map((def) => (
              <button
                key={def.key}
                type="button"
                className="v2-map-legend-item"
                style={{
                  background: "transparent",
                  border: "1px solid transparent",
                  cursor: "pointer",
                  padding: "1px 5px",
                  borderRadius: 5,
                  color: "inherit",
                  font: "inherit",
                }}
                title={t("v2.map.openTerrainTacticsFor", "Open {terrain} battle condition odds", {
                  terrain: t(def.labelKey, pickBilingualText(locale, def.fallbackZh, def.fallbackEn)),
                })}
                onClick={() =>
                  navigate("/military/army/tactics", {
                    query: { terrain: def.tacticsTerrainKey || def.key },
                  })
                }
              >
                <span
                  className="v2-map-legend-swatch"
                  style={{ backgroundColor: def.color }}
                  aria-hidden="true"
                />
                <span className="tnum">
                  {t(def.labelKey, pickBilingualText(locale, def.fallbackZh, def.fallbackEn))}
                  {def.combatWidthMult != null ? ` ×${def.combatWidthMult}` : ""}
                </span>
              </button>
            ))
          : layerOutput.legend.map((item, idx) => (
              <span key={`${item.label}-${idx}`} className="v2-map-legend-item">
                <span
                  className="v2-map-legend-swatch"
                  style={{ backgroundColor: item.color }}
                  aria-hidden="true"
                />
                <span className="tnum">{item.label}</span>
              </span>
            ))}
      </div>
    </section>
  );
}
