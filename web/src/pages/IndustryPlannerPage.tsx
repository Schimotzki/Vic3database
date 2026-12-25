import { isChineseLocale } from "@/core/locales-config";
import { tLocale, pickBilingualText } from "@/core/i18n";
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { WideDialog } from "@/components/WideDialog";
import { EconomyImg } from "@/components/economy/EconomyImg";
import { EMPLOYEE_BONUS_PRESETS, SignedPercentInput } from "@/components/economy/SignedPercentInput";
import { SavePlannerPresetBar } from "@/components/save/SaveToolBars";
import { useApp } from "@/core/app-context";
import { trackToolAction } from "@/core/telemetry";
import { copyTextToClipboard } from "@/core/clipboard";
import { useSaveAdvisor } from "@/core/save-parser/save-store";
import { downloadMultiSheetXlsxWorkbook } from "@/core/export/xlsx-exporter";
import { collectSeaStateKeys } from "@/core/map/map-layers";
import { matchesSearchWithPinyin, usePinyinReady } from "@/core/pinyin";
import {
  buildingIconUrls,
  companyIconUrls,
  goodIconUrls,
  popIconUrl,
  productionMethodIconUrls,
} from "@/core/domain/economy-boards-engine";
import {
  MAX_PLANNER_SAVED_SLOTS,
  buildPlannerEntryDuplicateBadges,
  buildPlannerMarkdownSummary,
  buildPlannerXlsxSheets,
  buildPresetEntries,
  collectPlannerEntryMatchSets,
  computePlannerBundle,
  countRankedCountries,
  createEmptyPlannerState,
  createPlannerEntry,
  formatPlannerCompactMoney,
  formatPlannerPercent,
  formatPlannerSigned,
  loadIndustryPlannerEngine,
  loadSavedPlannerSlots,
  OFFICIAL_COUNTRY_RANK_LABELS,
  persistSavedPlannerSlots,
  PLANNER_DECREE_META,
  PLANNER_GROUP_DISPLAY_ORDER,
  PLANNER_PRESETS,
  PLANNER_PRINCIPLE_META,
  shouldApplyPlannerStateTraits,
  type IndustryPlannerCalcApi,
  type PlannerAddGridMode,
  type PlannerAutomationPreset,
  type PlannerCompareSnapshot,
  type PlannerEfficiencySortBy,
  type PlannerEntriesSortBy,
  type PlannerEntry,
  type PlannerGoodsFilter,
  type PlannerLeontiefResult,
  type PlannerSavedSlot,
  type PlannerState,
} from "@/core/domain/industry-planner-engine";

const PlannerMapPickerModal = lazy(() =>
  import("@/components/economy/PlannerMapPickerModal").then((m) => ({
    default: m.PlannerMapPickerModal,
  })),
);
import { entityText, formatNumber, localizedCompare } from "@/core/i18n";
import { isRouteSupportedBySite, siteDisplayTitle } from "@/core/site-manifest";
import type { BuildingRecord, StateRegionRecord } from "@/core/types";
import "@/styles/industry-planner.css";

function cloneEntries(entries: PlannerEntry[]): PlannerEntry[] {
  return entries.map((item) => ({
    ...item,
    localEmployeeBonus: Number.isFinite(Number(item.localEmployeeBonus)) ? Number(item.localEmployeeBonus) : 0,
    methodKeys: item.methodKeys.slice(),
  }));
}

function clonePlannerState(state: PlannerState): PlannerState {
  return {
    ...state,
    globalEmployeeBonus: Number.isFinite(Number(state.globalEmployeeBonus)) ? Number(state.globalEmployeeBonus) : 0,
    entries: cloneEntries(state.entries),
    selectedStateKeys: state.selectedStateKeys.slice(),
    priceOffsets: { ...state.priceOffsets },
    producerOverrides: { ...state.producerOverrides },
    importedCompanyKeys: state.importedCompanyKeys.slice(),
    importedCompanyExtensions: Object.fromEntries(
      Object.entries(state.importedCompanyExtensions).map(([k, v]) => [k, v.slice()]),
    ),
    activeDecrees: state.activeDecrees.slice(),
    activePrinciples: state.activePrinciples.slice(),
    companyThroughputConfigs: state.companyThroughputConfigs.map((c) => ({
      ...c,
      selectedExtensions: c.selectedExtensions.slice(),
    })),
    companyProsperityKeys: state.companyProsperityKeys.slice(),
    activeTechnologyKeys: Array.isArray(state.activeTechnologyKeys) ? state.activeTechnologyKeys.slice() : [],
  };
}

export function IndustryPlannerPage() {
  const { route, manifest, locale, dataset, i18n, ensureChunks, navigate, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const siteId = manifest.id;

  const [engine, setEngine] = useState<IndustryPlannerCalcApi | null>(null);
  const [loading, setLoading] = useState(true);
  const [plannerState, setPlannerState] = useState<PlannerState | null>(null);
  const telemetryCtxRef = useRef({ siteId, locale });
  telemetryCtxRef.current = { siteId, locale };
  const openedSiteRef = useRef<string | null>(null);
  const calcHydratedRef = useRef(false);

  useEffect(() => {
    if (openedSiteRef.current === siteId) return;
    openedSiteRef.current = siteId;
    calcHydratedRef.current = false;
    trackToolAction({
      siteId,
      locale: telemetryCtxRef.current.locale,
      tool: "industry_planner",
      action: "open",
    });
  }, [siteId]);

  useEffect(() => {
    if (!plannerState) return;
    if (!calcHydratedRef.current) {
      calcHydratedRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      const ctx = telemetryCtxRef.current;
      trackToolAction({ siteId: ctx.siteId, locale: ctx.locale, tool: "industry_planner", action: "calc" });
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [plannerState]);

  // Local UI state
  const { snapshot: activeSaveSnapshot, selectedCountryId: activeSaveCountryId } = useSaveAdvisor();
  const hasActiveSave = Boolean(activeSaveSnapshot && activeSaveCountryId !== null);
  const [presetsDrawerOpen, setPresetsDrawerOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [buildingSearch, setBuildingSearch] = useState("");
  const [buildingGroupFilter, setBuildingGroupFilter] = useState("all");
  const [showSpecialBuildings, setShowSpecialBuildings] = useState(false);
  const [addCatalogCollapsed, setAddCatalogCollapsed] = useState(false);
  const [addGridMode, setAddGridMode] = useState<PlannerAddGridMode>("square");
  const [entriesSortBy, setEntriesSortBy] = useState<PlannerEntriesSortBy>("order");
  const [goodsFilter, setGoodsFilter] = useState<PlannerGoodsFilter>("all");
  const [goodsTableModalOpen, setGoodsTableModalOpen] = useState(false);
  const [efficiencySortBy, setEfficiencySortBy] = useState<PlannerEfficiencySortBy>("gdp");
  const [openPmKey, setOpenPmKey] = useState<{ entryId: string; groupKey: string } | null>(null);
  const [stateSearch, setStateSearch] = useState("");
  const [companyOwnSearch, setCompanyOwnSearch] = useState("");
  const [companyProsperitySearch, setCompanyProsperitySearch] = useState("");
  const [solvePreview, setSolvePreview] = useState<PlannerLeontiefResult | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<PlannerEntry[] | null>(null);
  const [compareSnapshot, setCompareSnapshot] = useState<PlannerCompareSnapshot | null>(null);
  const [savedSlots, setSavedSlots] = useState<PlannerSavedSlot[]>(() => loadSavedPlannerSlots(siteId));
  const [slotNameInput, setSlotNameInput] = useState("");
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<"idle" | "share" | "summary" | "xlsx">("idle");
  const pinyinReady = usePinyinReady();

  useEffect(() => {
    setSavedSlots(loadSavedPlannerSlots(siteId));
  }, [siteId]);

  const seqRef = useRef(1);
  const lastConsumedRouteKeyRef = useRef("");
  const rightColRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const siteName = siteDisplayTitle(manifest, locale);
    const title = t("nav.industryPlanner", "Industry Planner");
    document.title = `${title} - ${siteName}`;
  }, [manifest, locale, isEn, t]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      ensureChunks(["building", "goods", "region", "company", "country", "technology", "needs"]),
      loadIndustryPlannerEngine(),
    ])
      .then(([, api]) => {
        if (!cancelled) setEngine(api);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks]);

  const buildings = dataset?.buildings ?? [];
  const buildingGroups = dataset?.buildingGroups ?? [];
  const pmGroups = dataset?.productionMethodGroups ?? [];
  const pms = dataset?.productionMethods ?? [];
  const goods = dataset?.goods ?? [];
  const stateRegions = dataset?.stateRegions ?? [];
  const strategicRegions = dataset?.strategicRegions ?? [];
  const companies = dataset?.companies ?? [];
  const countries = dataset?.countries ?? [];
  const technologies = dataset?.technologies ?? [];

  const seaStateKeys = useMemo(
    () => collectSeaStateKeys(stateRegions, strategicRegions),
    [stateRegions, strategicRegions],
  );
  const landStateRegions = useMemo(
    () => stateRegions.filter((sr) => Boolean(sr.key) && !seaStateKeys.has(sr.key)),
    [stateRegions, seaStateKeys],
  );
  const companyCoverableBuildingKeys = useMemo(() => {
    const set = new Set<string>();
    for (const c of companies) {
      for (const item of c.building_types || []) {
        const key = typeof item === "string" ? item : item?.key || "";
        if (key) set.add(key);
      }
      for (const item of c.extension_building_types || []) {
        const key = typeof item === "string" ? item : item?.key || "";
        if (key) set.add(key);
      }
    }
    return set;
  }, [companies]);

  const buildingByKey = useMemo(() => new Map(buildings.map((b) => [b.key, b])), [buildings]);
  const buildingGroupByKey = useMemo(
    () => new Map(buildingGroups.map((g) => [String(g.key || ""), g])),
    [buildingGroups],
  );
  const pmGroupByKey = useMemo(() => new Map(pmGroups.map((g) => [g.key, g])), [pmGroups]);
  const pmByKey = useMemo(() => new Map(pms.map((m) => [m.key, m])), [pms]);
  const goodByKey = useMemo(() => new Map(goods.map((g) => [g.key, g])), [goods]);
  const stateByKey = useMemo(() => new Map(stateRegions.map((s) => [s.key, s])), [stateRegions]);
  const companyByKey = useMemo(() => new Map(companies.map((c) => [c.key, c])), [companies]);
  const countryByTag = useMemo(() => new Map(countries.map((c) => [c.tag, c])), [countries]);
  const technologyByKey = useMemo(() => new Map(technologies.map((tech) => [tech.key, tech])), [technologies]);

  // Initialize from URL query or default preset once all chunks are ready; also responds to popstate / site switch / external navigation
  const routeQueryStr = route.query.toString();
  useEffect(() => {
    if (loading || !engine || buildings.length === 0) return;
    const routeKey = `${manifest.id}:${dataset?.version || ""}:${routeQueryStr}`;
    if (lastConsumedRouteKeyRef.current === routeKey && plannerState) {
      return;
    }
    lastConsumedRouteKeyRef.current = routeKey;

    const decoded = engine.decodePlannerQuery(route.query, {
      buildingByKey,
      productionMethodGroupByKey: pmGroupByKey,
      productionMethodByKey: pmByKey,
      stateRegionByKey: stateByKey,
      goodByKey,
      technologyByKey,
    });

    if (decoded) {
      const pmParam = route.query.get("pm");
      const pwRaw = Number(route.query.get("pw"));
      const pnpParam = route.query.get("pnp");
      const enriched: PlannerState = {
        ...decoded,
        priceMode: pmParam === "sd" ? "supply_demand" : "fixed",
        popWealthLevel: Number.isFinite(pwRaw) && pwRaw >= 1 && pwRaw <= 99 ? Math.round(pwRaw) : 15,
        includePopNeedsInPrice: pnpParam === "1" || pnpParam === "true",
      };
      seqRef.current = enriched.entries.length + 1;
      setPlannerState(enriched);
      setSolvePreview(null);
      setUndoSnapshot(null);
      return;
    }

    const base = createEmptyPlannerState();
    const pmParam = route.query.get("pm");
    const pwRaw = Number(route.query.get("pw"));
    const pnpParam = route.query.get("pnp");
    if (pmParam === "sd") base.priceMode = "supply_demand";
    if (Number.isFinite(pwRaw) && pwRaw >= 1 && pwRaw <= 99) base.popWealthLevel = Math.round(pwRaw);
    if (pnpParam === "1" || pnpParam === "true") base.includePopNeedsInPrice = true;
    const { entries, nextSeq } = buildPresetEntries({
      calc: engine,
      presetId: "ironConstruction",
      buildings,
      buildingByKey,
      pmGroupByKey,
      pmByKey,
      startSeq: 1,
    });
    seqRef.current = nextSeq;
    setPlannerState({ ...base, entries });
  }, [
    loading,
    engine,
    buildings,
    buildingByKey,
    pmGroupByKey,
    pmByKey,
    stateByKey,
    goodByKey,
    technologyByKey,
    manifest.id,
    dataset?.version,
    route.query,
    routeQueryStr,
    plannerState,
  ]);

  // Sync URL query on state changes (replaceState, zero history spam)
  const syncUrlTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (loading || !engine || !plannerState || buildings.length === 0) return;
    if (syncUrlTimerRef.current) window.clearTimeout(syncUrlTimerRef.current);
    syncUrlTimerRef.current = window.setTimeout(() => {
      const params = engine.encodePlannerStateToQuery(plannerState, {
        buildingByKey,
        productionMethodGroupByKey: pmGroupByKey,
        productionMethodByKey: pmByKey,
      });
      if (plannerState.priceMode === "supply_demand") params.set("pm", "sd");
      if (plannerState.popWealthLevel && plannerState.popWealthLevel !== 15) {
        params.set("pw", String(plannerState.popWealthLevel));
      }
      if (plannerState.includePopNeedsInPrice) params.set("pnp", "1");
      const nextUrl = buildHref("/building/planner", { query: params });
      if (window.location.pathname + window.location.search !== nextUrl) {
        window.history.replaceState(null, "", nextUrl);
      }
    }, 120);
    return () => {
      if (syncUrlTimerRef.current) window.clearTimeout(syncUrlTimerRef.current);
    };
  }, [loading, engine, plannerState, buildings.length, buildingByKey, pmGroupByKey, pmByKey, buildHref]);

  const computed = useMemo(() => {
    if (!engine || !plannerState) return null;
    return computePlannerBundle({
      calc: engine,
      state: plannerState,
      buildingByKey,
      buildingGroupByKey,
      pmGroupByKey,
      pmByKey,
      goodByKey,
      stateByKey,
      companyByKey,
      technologyByKey,
      countries,
      needsSnapshot: dataset?.needsData?.current,
    });
  }, [
    engine,
    plannerState,
    buildingByKey,
    buildingGroupByKey,
    pmGroupByKey,
    pmByKey,
    goodByKey,
    stateByKey,
    companyByKey,
    technologyByKey,
    countries,
    dataset?.needsData?.current,
  ]);

  // Stable memoized baseline recomputer: only invalidates when global simulation params change,
  // NEVER on search typing, sorting, PM popover toggling, or single-row level edits.
  const computeSaveBaselineTotals = useCallback(
    (baseEntries: PlannerEntry[]) => {
      if (!engine || !plannerState) return null;
      return computePlannerBundle({
        calc: engine,
        state: { ...plannerState, entries: baseEntries },
        buildingByKey,
        buildingGroupByKey,
        pmGroupByKey,
        pmByKey,
        goodByKey,
        stateByKey,
        companyByKey,
        technologyByKey,
        countries,
      }).summary.totals;
    },
    [
      engine,
      plannerState?.globalThroughput,
      plannerState?.globalOutputBonus,
      plannerState?.globalEmployeeBonus,
      plannerState?.economyOfScaleCap,
      plannerState?.selectedStateKeys,
      plannerState?.priceOffsets,
      plannerState?.avgWeeklyWage,
      plannerState?.activeDecrees,
      plannerState?.decreeTier,
      plannerState?.countryRank,
      plannerState?.prestigeRank,
      plannerState?.activePrinciples,
      plannerState?.companyThroughputConfigs,
      plannerState?.companyProsperityKeys,
      plannerState?.activeTechnologyKeys,
      plannerState?.applyStateTraitsMode,
      plannerState?.includeAutoSubsistence,
      buildingByKey,
      buildingGroupByKey,
      pmGroupByKey,
      pmByKey,
      goodByKey,
      stateByKey,
      companyByKey,
      technologyByKey,
      countries,
    ],
  );

  const catalogGroups = useMemo(() => {
    if (!engine) return [];
    const map = new Map<string, { key: string; name: string; order: number }>();
    for (const b of buildings) {
      if (engine.isExcludedPlannerBuilding(b)) continue;
      if (!showSpecialBuildings && engine.isSpecialPlannerBuilding(b)) continue;
      const gk = b.board_group?.key || "other";
      if (!map.has(gk)) {
        const order =
          PLANNER_GROUP_DISPLAY_ORDER[gk] ?? 100 + Number(b.board_group?.order ?? 999);
        const name = b.board_group
          ? entityText(i18n, b.board_group, "name", gk)
          : tLocale(locale, "board.economy.group.other", "Other");
        map.set(gk, { key: gk, name, order });
      }
    }
    return [...map.values()].sort((a, b) => a.order - b.order || a.key.localeCompare(b.key));
  }, [engine, buildings, showSpecialBuildings, i18n, isEn]);

  const filteredCatalogBuildings = useMemo(() => {
    if (!engine) return [];
    const q = buildingSearch.trim().toLowerCase();
    return buildings
      .filter((b) => {
        if (engine.isExcludedPlannerBuilding(b)) return false;
        if (!showSpecialBuildings && engine.isSpecialPlannerBuilding(b)) return false;
        if (buildingGroupFilter !== "all" && (b.board_group?.key || "other") !== buildingGroupFilter) {
          return false;
        }
        if (!q) return true;
        const name = entityText(i18n, b, "name", b.key);
        return matchesSearchWithPinyin(q, name, b.key);
      })
      .sort((a, b) => {
        const ga = PLANNER_GROUP_DISPLAY_ORDER[a.board_group?.key || ""] ?? 100 + Number(a.board_group?.order ?? 999);
        const gb = PLANNER_GROUP_DISPLAY_ORDER[b.board_group?.key || ""] ?? 100 + Number(b.board_group?.order ?? 999);
        if (ga !== gb) return ga - gb;
        return localizedCompare(
          entityText(i18n, a, "name", a.key),
          entityText(i18n, b, "name", b.key),
          locale,
        );
      });
  }, [engine, buildings, showSpecialBuildings, buildingGroupFilter, buildingSearch, i18n, locale, pinyinReady]);

  const entryLevelByBuildingKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of plannerState?.entries || []) {
      map.set(entry.buildingKey, (map.get(entry.buildingKey) || 0) + Number(entry.level || 0));
    }
    return map;
  }, [plannerState?.entries]);

  const producerCatalog = useMemo(() => {
    if (!engine || !plannerState || !computed) {
      return new Map<string, ReturnType<IndustryPlannerCalcApi["buildGoodProducerCatalog"]> extends Map<string, infer V> ? V : never>();
    }
    return engine.buildGoodProducerCatalog({
      buildings,
      productionMethodGroupByKey: pmGroupByKey,
      productionMethodByKey: pmByKey,
      goodByKey,
      techEraMax: plannerState.techEraPreset ? Number(plannerState.techEraPreset) : null,
      technologyByKey,
      automationMode: plannerState.automationPreset,
      activePrinciples: plannerState.activePrinciples,
      stateRegionsSelected: computed.selectedRegions,
    });
  }, [engine, plannerState, computed, buildings, pmGroupByKey, pmByKey, goodByKey, technologyByKey]);

  const startingStateCountByTag = useMemo(() => {
    const counts = new Map<string, number>();
    for (const sr of landStateRegions) {
      for (const owner of sr.starting_owners || []) {
        if (owner?.tag) counts.set(owner.tag, (counts.get(owner.tag) || 0) + 1);
      }
    }
    return counts;
  }, [landStateRegions]);

  const rankedCountryCount = useMemo(
    () => countRankedCountries(countries, engine?.DEFAULT_RANKED_COUNTRY_COUNT || 291),
    [countries, engine],
  );

  const autoCompanyTpInfo = useMemo(() => {
    if (!engine || !plannerState) {
      return { totalPct: 30, basePct: 10, rankPct: 20, principlePct: 0, rankedCountryCount };
    }
    return engine.computeCountryCompanyThroughputPct({
      prestigeRank: plannerState.prestigeRank,
      activePrinciples: plannerState.activePrinciples,
      rankedCountryCount,
    });
  }, [engine, plannerState, rankedCountryCount]);

  // Handlers
  const updateState = useCallback((updater: (prev: PlannerState) => PlannerState) => {
    setPlannerState((prev) => (prev ? updater(prev) : prev));
  }, []);

  const handleApplyPreset = useCallback(
    (presetId: string) => {
      if (!engine) return;
      updateState((prev) => {
        const { entries, nextSeq } = buildPresetEntries({
          calc: engine,
          presetId,
          buildings,
          buildingByKey,
          pmGroupByKey,
          pmByKey,
          activePrinciples: prev.activePrinciples,
          startSeq: seqRef.current,
        });
        seqRef.current = nextSeq;
        return {
          ...prev,
          entries,
          importedCompanyKeys: [],
          importedCompanyExtensions: {},
          importedCountryTag: "",
        };
      });
      setSolvePreview(null);
      setUndoSnapshot(null);
      setOpenPmKey(null);
    },
    [engine, buildings, buildingByKey, pmGroupByKey, pmByKey, updateState],
  );

  const handleAddBuilding = useCallback(
    (buildingKey: string, deltaLevel = 1) => {
      if (!engine) return;
      const building = buildingByKey.get(buildingKey);
      if (!building) return;
      updateState((prev) => {
        const existingIdx = prev.entries.findIndex((e) => e.buildingKey === buildingKey && !e.locked);
        if (existingIdx >= 0) {
          const nextEntries = cloneEntries(prev.entries);
          nextEntries[existingIdx].level = Math.round((nextEntries[existingIdx].level + deltaLevel) * 100) / 100;
          return { ...prev, entries: nextEntries };
        }
        const entry = createPlannerEntry({
          calc: engine,
          building,
          level: deltaLevel,
          seq: seqRef.current++,
          techEraPreset: prev.techEraPreset,
          automationPreset: prev.automationPreset,
          activePrinciples: prev.activePrinciples,
          pmGroupByKey,
          pmByKey,
          technologyByKey,
        });
        return { ...prev, entries: [...prev.entries, entry] };
      });
      setSolvePreview(null);
    },
    [engine, buildingByKey, pmGroupByKey, pmByKey, technologyByKey, updateState],
  );

  const handleFillResourceCap = useCallback(
    (buildingKey: string, targetLimit: number) => {
      if (!engine || targetLimit <= 0) return;
      const building = buildingByKey.get(buildingKey);
      if (!building) return;
      updateState((prev) => {
        const currentTotal = prev.entries
          .filter((e) => e.buildingKey === buildingKey)
          .reduce((sum, e) => sum + e.level, 0);
        const remaining = Math.max(0, targetLimit - currentTotal);
        if (remaining <= 0) return prev;
        const idx = prev.entries.findIndex((e) => e.buildingKey === buildingKey && !e.locked);
        if (idx >= 0) {
          const nextEntries = cloneEntries(prev.entries);
          nextEntries[idx].level = Math.round((nextEntries[idx].level + remaining) * 100) / 100;
          return { ...prev, entries: nextEntries };
        }
        const entry = createPlannerEntry({
          calc: engine,
          building,
          level: remaining,
          seq: seqRef.current++,
          techEraPreset: prev.techEraPreset,
          automationPreset: prev.automationPreset,
          activePrinciples: prev.activePrinciples,
          pmGroupByKey,
          pmByKey,
          technologyByKey,
        });
        return { ...prev, entries: [...prev.entries, entry] };
      });
      setSolvePreview(null);
    },
    [engine, buildingByKey, pmGroupByKey, pmByKey, technologyByKey, updateState],
  );

  const handleTechEraChange = useCallback(
    (nextEra: string) => {
      if (!engine) return;
      const eraMax = nextEra ? Number(nextEra) : null;
      updateState((prev) => {
        const nextEntries = prev.entries.map((entry) => {
          const building = buildingByKey.get(entry.buildingKey);
          if (!building) return entry;
          return {
            ...entry,
            methodKeys: engine.applyTechEraPresetToEntry({
              building,
              currentMethodKeys: entry.methodKeys,
              techEraMax: eraMax,
              automationMode: prev.automationPreset,
              productionMethodGroupByKey: pmGroupByKey,
              productionMethodByKey: pmByKey,
              technologyByKey,
              activePrinciples: prev.activePrinciples,
            }),
          };
        });
        return { ...prev, techEraPreset: nextEra, entries: nextEntries };
      });
      setSolvePreview(null);
    },
    [engine, buildingByKey, pmGroupByKey, pmByKey, technologyByKey, updateState],
  );

  const handleAutomationPresetChange = useCallback(
    (nextMode: PlannerAutomationPreset) => {
      if (!engine) return;
      updateState((prev) => {
        const eraMax = prev.techEraPreset ? Number(prev.techEraPreset) : null;
        const nextEntries = prev.entries.map((entry) => {
          const building = buildingByKey.get(entry.buildingKey);
          if (!building) return entry;
          return {
            ...entry,
            methodKeys: engine.applyTechEraPresetToEntry({
              building,
              currentMethodKeys: entry.methodKeys,
              techEraMax: eraMax,
              automationMode: nextMode,
              productionMethodGroupByKey: pmGroupByKey,
              productionMethodByKey: pmByKey,
              technologyByKey,
              activePrinciples: prev.activePrinciples,
            }),
          };
        });
        return { ...prev, automationPreset: nextMode, entries: nextEntries };
      });
      setSolvePreview(null);
    },
    [engine, buildingByKey, pmGroupByKey, pmByKey, technologyByKey, updateState],
  );

  const handleSolveLeontief = useCallback(() => {
    if (!engine || !plannerState || !computed) return;
    const result = engine.solveLeontiefUpstream({
      entries: plannerState.entries,
      buildingByKey,
      productionMethodGroupByKey: pmGroupByKey,
      productionMethodByKey: pmByKey,
      goodByKey,
      buildingGroupByKey,
      technologyByKey,
      techEraMax: plannerState.techEraPreset ? Number(plannerState.techEraPreset) : null,
      automationMode: plannerState.automationPreset,
      priceOffsets: plannerState.priceOffsets,
      globalThroughput: plannerState.globalThroughput,
      globalOutputBonus: plannerState.globalOutputBonus,
      globalEmployeeBonus: plannerState.globalEmployeeBonus,
      economyOfScaleCap: plannerState.economyOfScaleCap,
      avgWeeklyWage: plannerState.avgWeeklyWage,
      producerOverrides: plannerState.producerOverrides,
      throughputModifiers: computed.throughputModifiers,
      stateRegionsSelected: computed.selectedRegions,
      includeAutoSubsistence: plannerState.includeAutoSubsistence,
    });
    setSolvePreview(result);
    trackToolAction({
      siteId: telemetryCtxRef.current.siteId,
      locale: telemetryCtxRef.current.locale,
      tool: "industry_planner",
      action: "calc",
    });
  }, [
    engine,
    plannerState,
    computed,
    buildingByKey,
    pmGroupByKey,
    pmByKey,
    goodByKey,
    buildingGroupByKey,
    technologyByKey,
  ]);

  const handleApplySolve = useCallback(
    (useRounded: boolean) => {
      if (!engine || !plannerState || !solvePreview?.additions?.length) return;
      setUndoSnapshot(cloneEntries(plannerState.entries));
      const nextEntries = engine.applyAdditionsToEntries(
        plannerState.entries,
        solvePreview.additions,
        useRounded,
      );
      seqRef.current = Math.max(seqRef.current, nextEntries.length + 1);
      updateState((prev) => ({ ...prev, entries: nextEntries }));
      setSolvePreview(null);
    },
    [engine, plannerState, solvePreview, updateState],
  );

  const handleTopUpGood = useCallback(
    (goodKey: string, deficitAmount: number) => {
      if (!engine || !plannerState || !computed) return;
      const result = engine.computeSingleGoodTopUp({
        goodKey,
        deficitAmount,
        entries: plannerState.entries,
        buildingByKey,
        productionMethodGroupByKey: pmGroupByKey,
        productionMethodByKey: pmByKey,
        goodByKey,
        buildingGroupByKey,
        technologyByKey,
        techEraMax: plannerState.techEraPreset ? Number(plannerState.techEraPreset) : null,
        automationMode: plannerState.automationPreset,
        globalThroughput: plannerState.globalThroughput,
        globalOutputBonus: plannerState.globalOutputBonus,
        economyOfScaleCap: plannerState.economyOfScaleCap,
        producerOverrides: plannerState.producerOverrides,
        throughputModifiers: computed.throughputModifiers,
        stateRegionsSelected: computed.selectedRegions,
        includeAutoSubsistence: plannerState.includeAutoSubsistence,
      });
      if (!result?.entries) return;
      setUndoSnapshot(cloneEntries(plannerState.entries));
      updateState((prev) => ({ ...prev, entries: result.entries }));
      setSolvePreview(null);
    },
    [
      engine,
      plannerState,
      computed,
      buildingByKey,
      pmGroupByKey,
      pmByKey,
      goodByKey,
      buildingGroupByKey,
      technologyByKey,
      updateState,
    ],
  );

  const handleTopUpInfra = useCallback(() => {
    if (!engine || !plannerState || !computed?.railwayPlan) return;
    const plan = computed.railwayPlan;
    if (plan.levelsNeeded <= 0) return;
    setUndoSnapshot(cloneEntries(plannerState.entries));
    updateState((prev) => {
      const nextEntries = cloneEntries(prev.entries);
      const existing = nextEntries.find(
        (item) => item.buildingKey === plan.buildingKey && !item.locked,
      );
      if (existing) {
        existing.level = Math.round((existing.level + plan.levelsNeeded) * 100) / 100;
        return { ...prev, entries: nextEntries };
      }
      const building = buildingByKey.get(plan.buildingKey);
      if (!building) return prev;
      nextEntries.push(
        createPlannerEntry({
          calc: engine,
          building,
          level: plan.levelsNeeded,
          customMethods: plan.methodKeys,
          seq: seqRef.current++,
          activePrinciples: prev.activePrinciples,
          pmGroupByKey,
          pmByKey,
        }),
      );
      return { ...prev, entries: nextEntries };
    });
    setSolvePreview(null);
  }, [engine, plannerState, computed?.railwayPlan, buildingByKey, pmGroupByKey, pmByKey, updateState]);

  const handleBindCountryStates = useCallback(
    (countryTag: string) => {
      const owned = landStateRegions
        .filter((sr) => (sr.starting_owners || []).some((o) => o.tag === countryTag))
        .map((sr) => sr.key);
      if (!owned.length) return;
      updateState((prev) => {
        const merged = [...new Set([...prev.selectedStateKeys, ...owned])];
        return { ...prev, selectedStateKeys: merged };
      });
      setStateSearch("");
    },
    [landStateRegions, updateState],
  );

  const copyTextWithFeedback = useCallback(async (text: string, mode: "share" | "summary") => {
    const ok = await copyTextToClipboard(text);
    if (!ok) return;
    trackToolAction({
      siteId,
      locale,
      tool: "industry_planner",
      action: mode === "share" ? "share" : "export_md",
    });
    setShareFeedback(mode);
    window.setTimeout(() => setShareFeedback("idle"), 1800);
  }, [siteId, locale]);

  const handleCopyShareUrl = useCallback(() => {
    if (!engine || !plannerState) return;
    const params = engine.encodePlannerStateToQuery(plannerState, {
      buildingByKey,
      productionMethodGroupByKey: pmGroupByKey,
      productionMethodByKey: pmByKey,
    });
    if (plannerState.priceMode === "supply_demand") params.set("pm", "sd");
    if (plannerState.popWealthLevel && plannerState.popWealthLevel !== 15) {
      params.set("pw", String(plannerState.popWealthLevel));
    }
    if (plannerState.includePopNeedsInPrice) params.set("pnp", "1");
    const rel = buildHref("/building/planner", { query: params });
    const full = new URL(rel, window.location.origin).href;
    void copyTextWithFeedback(full, "share");
  }, [engine, plannerState, buildingByKey, pmGroupByKey, pmByKey, buildHref, copyTextWithFeedback]);

  const handleCopyMarkdownSummary = useCallback(() => {
    if (!computed || !plannerState) return;
    const md = buildPlannerMarkdownSummary({
      computed,
      state: plannerState,
      i18n,
      locale,
      pmByKey,
      goodByKey,
      stateByKey,
    });
    void copyTextWithFeedback(md, "summary");
  }, [computed, plannerState, i18n, locale, pmByKey, goodByKey, stateByKey, copyTextWithFeedback]);

  const handleExportXlsx = useCallback(() => {
    if (!computed || !plannerState) return;
    const sheets = buildPlannerXlsxSheets({
      computed,
      state: plannerState,
      i18n,
      locale,
      pmByKey,
      goodByKey,
      stateByKey,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadMultiSheetXlsxWorkbook(sheets, `vic3-industry-plan-${stamp}.xlsx`);
    trackToolAction({ siteId, locale, tool: "industry_planner", action: "export_xlsx" });
    setShareFeedback("xlsx");
    window.setTimeout(() => setShareFeedback("idle"), 1800);
  }, [computed, plannerState, i18n, locale, pmByKey, goodByKey, stateByKey, siteId]);

  const handleSaveSlot = useCallback(() => {
    if (!computed || !plannerState || plannerState.entries.length === 0) return;
    const trimmed = slotNameInput.trim();
    const label =
      trimmed ||
      (tLocale(locale, "v2.ui.89384688", "Plan #{v0} ({v1} rows)", { v0: savedSlots.length + 1, v1: plannerState.entries.length }));
    const nextSlot: PlannerSavedSlot = {
      id: `slot_${Date.now()}`,
      name: label,
      savedAt: Date.now(),
      state: clonePlannerState(plannerState),
      totals: { ...computed.summary.totals },
    };
    const nextSlots = [nextSlot, ...savedSlots].slice(0, MAX_PLANNER_SAVED_SLOTS);
    setSavedSlots(nextSlots);
    persistSavedPlannerSlots(siteId, nextSlots);
    setSlotNameInput("");
  }, [computed, plannerState, slotNameInput, isEn, savedSlots, siteId]);

  const handleDeleteSlot = useCallback(
    (slotId: string) => {
      const nextSlots = savedSlots.filter((s) => s.id !== slotId);
      setSavedSlots(nextSlots);
      persistSavedPlannerSlots(siteId, nextSlots);
    },
    [savedSlots, siteId],
  );

  const handleEntityLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>, routePath: string) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      navigate(routePath);
    },
    [navigate],
  );

  // Company recommendations & searches
  const entryMatchSets = useMemo(() => {
    if (!plannerState) {
      return {
        entryBuildingKeys: new Set<string>(),
        entryGroupKeys: new Set<string>(),
        entryOutputGoodKeys: new Set<string>(),
      };
    }
    return collectPlannerEntryMatchSets(plannerState.entries, buildingByKey, pmByKey);
  }, [plannerState, buildingByKey, pmByKey]);

  const companyOwnCandidates = useMemo(() => {
    if (!plannerState) return [];
    const activeSet = new Set(plannerState.companyThroughputConfigs.map((c) => c.companyKey));
    const q = companyOwnSearch.trim().toLowerCase();
    if (!q) {
      const rec = companies.filter((c) => {
        if (!c.key || activeSet.has(c.key)) return false;
        const refs = [...(c.building_types || []), ...(c.extension_building_types || [])];
        return refs.some((r) => {
          const bk = typeof r === "string" ? r : r?.key;
          return bk && entryMatchSets.entryBuildingKeys.has(bk);
        });
      });
      return (rec.length ? rec : companies.filter((c) => c.key && !activeSet.has(c.key))).slice(0, 6);
    }
    return companies
      .filter((c) => {
        if (!c.key || activeSet.has(c.key)) return false;
        const name = entityText(i18n, c, "name", c.key);
        return matchesSearchWithPinyin(q, name, c.key);
      })
      .slice(0, 8);
  }, [plannerState, companies, companyOwnSearch, entryMatchSets.entryBuildingKeys, i18n, pinyinReady]);

  const companyProsperityCandidates = useMemo(() => {
    if (!engine || !plannerState) return [];
    const activeSet = new Set(plannerState.companyProsperityKeys);
    const q = companyProsperitySearch.trim().toLowerCase();
    const withMods = companies.filter(
      (c) => c.key && !activeSet.has(c.key) && engine.extractCompanyProsperityThroughputModifiers(c).length > 0,
    );
    if (!q) {
      const planBuildings = [...entryMatchSets.entryBuildingKeys]
        .map((bk) => buildingByKey.get(bk))
        .filter((b): b is BuildingRecord => Boolean(b));
      const rec = withMods.filter((c) =>
        engine.extractCompanyProsperityThroughputModifiers(c).some(
          (m) =>
            ((m.kind === "building" || m.kind === "building_employee") &&
              entryMatchSets.entryBuildingKeys.has(m.target)) ||
            ((m.kind === "group" || m.kind === "group_employee") &&
              planBuildings.some((b) => engine.buildingBelongsToGroup(b, m.target, buildingGroupByKey))) ||
            (m.kind === "good_output" && entryMatchSets.entryOutputGoodKeys.has(m.target)),
        ),
      );
      return (rec.length ? rec : withMods).slice(0, 6);
    }
    return withMods
      .filter((c) => {
        const name = entityText(i18n, c, "name", c.key);
        return matchesSearchWithPinyin(q, name, c.key);
      })
      .slice(0, 8);
  }, [engine, plannerState, companies, companyProsperitySearch, entryMatchSets, buildingByKey, buildingGroupByKey, i18n, pinyinReady]);

  const matchingEmployeeTechs = useMemo(() => {
    if (!engine || !plannerState || technologies.length === 0) return [];
    const activeTechSet = new Set(plannerState.activeTechnologyKeys || []);
    const planBuildings: BuildingRecord[] = [];
    const seenBuildings = new Set<string>();
    for (const entry of plannerState.entries) {
      if (!entry.buildingKey || seenBuildings.has(entry.buildingKey)) continue;
      const b = buildingByKey.get(entry.buildingKey);
      if (b) {
        seenBuildings.add(entry.buildingKey);
        planBuildings.push(b);
      }
    }
    const list: Array<{
      tech: (typeof technologies)[number];
      matchedMods: ReturnType<IndustryPlannerCalcApi["extractTechnologyEmployeeModifiers"]>;
      minRatio: number;
      matchedBuildingCount: number;
    }> = [];
    for (const tech of technologies) {
      const mods = engine.extractTechnologyEmployeeModifiers(tech);
      if (mods.length === 0) continue;
      const matchedMods = mods.filter((mod) =>
        planBuildings.some(
          (b) =>
            (mod.kind === "building_employee" && mod.target === b.key) ||
            (mod.kind === "group_employee" && engine.buildingBelongsToGroup(b, mod.target, buildingGroupByKey)),
        ),
      );
      const isSelected = activeTechSet.has(tech.key);
      if (matchedMods.length === 0 && !isSelected) continue;
      const effectiveMods = matchedMods.length > 0 ? matchedMods : mods;
      const minRatio = effectiveMods.reduce((acc, m) => Math.min(acc, m.valueRatio), 0);
      const matchedBuildingCount = planBuildings.filter((b) =>
        mods.some(
          (mod) =>
            (mod.kind === "building_employee" && mod.target === b.key) ||
            (mod.kind === "group_employee" && engine.buildingBelongsToGroup(b, mod.target, buildingGroupByKey)),
        ),
      ).length;
      list.push({ tech, matchedMods: effectiveMods, minRatio, matchedBuildingCount });
    }
    return list.sort(
      (a, b) =>
        a.minRatio - b.minRatio ||
        localizedCompare(entityText(i18n, a.tech, "name", a.tech.key), entityText(i18n, b.tech, "name", b.tech.key), locale),
    );
  }, [engine, plannerState, technologies, buildingByKey, buildingGroupByKey, i18n, locale]);

  const stateCandidates = useMemo(() => {
    const q = stateSearch.trim().toLowerCase();
    if (!q || !plannerState) return { countries: [], states: [] as StateRegionRecord[] };
    const selectedSet = new Set(plannerState.selectedStateKeys);
    const matchedCountries = countries
      .filter((c) => {
        if (!c.tag || !(startingStateCountByTag.get(c.tag) || 0)) return false;
        const name = entityText(i18n, c, "name", c.tag);
        return matchesSearchWithPinyin(q, name, c.tag);
      })
      .slice(0, 4);
    const matchedStates = landStateRegions
      .filter((sr) => {
        if (selectedSet.has(sr.key)) return false;
        const name = entityText(i18n, sr, "name", sr.key);
        return matchesSearchWithPinyin(q, name, sr.key);
      })
      .slice(0, 8);
    return { countries: matchedCountries, states: matchedStates };
  }, [stateSearch, plannerState, countries, landStateRegions, startingStateCountByTag, i18n, pinyinReady]);

  if (loading || !engine || !plannerState || !computed) {
    return (
      <div className="v2-card">
        <p className="v2-muted" style={{ margin: 0 }}>
          {tLocale(locale, "v2.ui.36ce79d7", "Loading Industry Planner engine & datasets…")}
        </p>
      </div>
    );
  }

  const tot = computed.summary.totals;
  const dupBadges = buildPlannerEntryDuplicateBadges(plannerState.entries);
  const userRows = computed.summary.rows.filter((r) => !r.entry.isAutoSubsistence);
  const autoSubRows = computed.summary.rows.filter((r) => r.entry.isAutoSubsistence);
  const sortedUserRows =
    entriesSortBy === "order"
      ? userRows
      : userRows.slice().sort((a, b) => {
          if (entriesSortBy === "gdp") return (b.metrics.annualGdp || 0) - (a.metrics.annualGdp || 0);
          if (entriesSortBy === "level") return (b.entry.level || 0) - (a.entry.level || 0);
          if (entriesSortBy === "employment") {
            return (b.metrics.totalEmployment || 0) - (a.metrics.totalEmployment || 0);
          }
          return 0;
        });
  const displayRows = [...sortedUserRows, ...autoSubRows];

  const goodsRows = computed.summary.goodsBalance;
  const deficitCount = goodsRows.filter((g) => g.net < -1e-6).length;
  const surplusCount = goodsRows.filter((g) => g.net > 1e-6).length;
  const filteredGoodsRows = goodsRows.filter((g) => {
    if (goodsFilter === "deficit") return g.net < -1e-6;
    if (goodsFilter === "surplus") return g.net > 1e-6;
    return true;
  });

  const routeOptions = [...producerCatalog.entries()]
    .filter(([, list]) => list.length > 1)
    .filter(([gk]) => goodsRows.some((r) => r.goodKey === gk) || Boolean(plannerState.producerOverrides[gk]));

  const rankMetricValue = (m: (typeof computed.summary.rows)[number]["metrics"]) => {
    if (efficiencySortBy === "gdpPer100Cp") return m.gdpPer100Construction ?? -1;
    if (efficiencySortBy === "productivity") return m.productivity ?? -1e9;
    if (efficiencySortBy === "employment") return m.totalEmployment ?? 0;
    return m.annualGdp ?? 0;
  };
  const rankedRows = computed.summary.rows
    .slice()
    .sort((a, b) => rankMetricValue(b.metrics) - rankMetricValue(a.metrics));
  const maxRankVal = rankedRows.length
    ? Math.max(1, ...rankedRows.map((r) => Math.max(0, rankMetricValue(r.metrics))))
    : 1;

  const effEosCap = engine.effectiveEconomyOfScaleCap(
    plannerState.economyOfScaleCap,
    plannerState.activePrinciples,
  );
  const isAdvancedPriceActive =
    plannerState.avgWeeklyWage > 0 ||
    Object.values(plannerState.priceOffsets).some((v) => Number(v) !== 0);

  const importedNames = plannerState.importedCompanyKeys.map((ck) =>
    entityText(i18n, companyByKey.get(ck) || { key: ck }, "name", ck),
  );
  const importedCountry = plannerState.importedCountryTag
    ? countryByTag.get(plannerState.importedCountryTag)
    : null;
  const importedOwnAllActive =
    plannerState.importedCompanyKeys.length > 0 &&
    plannerState.importedCompanyKeys.every((ck) =>
      plannerState.companyThroughputConfigs.some((c) => c.companyKey === ck),
    );
  const importedProsperityEligible = plannerState.importedCompanyKeys.filter(
    (ck) => engine.extractCompanyProsperityThroughputModifiers(companyByKey.get(ck)).length > 0,
  );
  const importedProsperityAllActive =
    importedProsperityEligible.length > 0 &&
    importedProsperityEligible.every((ck) => plannerState.companyProsperityKeys.includes(ck));

  const singleStateDecreeConflict =
    plannerState.selectedStateKeys.length === 1 && plannerState.activeDecrees.length > 1;
  const traitsApplied = shouldApplyPlannerStateTraits(
    plannerState.applyStateTraitsMode,
    computed.selectedRegions,
  );

  return (
    <div className="v2-planner-workbench">
      {/* Header Toolbar */}
      <header className="v2-planner-header">
        <div className="v2-planner-header-top">
          <div>
            <div className="v2-planner-title-row">
              <h1>{t("nav.industryPlanner", "Industry Planner")}</h1>
              <span className="v2-tag is-accent">
                {tLocale(locale, "v2.ui.fa04b8a7", "Leontief I/O")}
              </span>
            </div>
            <p className="v2-planner-subtitle">
              {t(
                "board.economy.planner.subtitle",
                "Configure buildings, levels & PMs to balance upstream chains via Leontief I/O and verify state limits.",
              )}
            </p>
          </div>
          <div className="v2-planner-header-actions">
            <button
              type="button"
              className="v2-btn v2-planner-jump-btn"
              onClick={() => rightColRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
            >
              <LucideIcon name="arrow-down-right" size={15} />
              <span>{tLocale(locale, "v2.ui.e48ae702", "Summary")}</span>
            </button>
            <button
              type="button"
              className={`v2-btn ${guideOpen ? "is-primary" : ""}`}
              onClick={() => setGuideOpen((v) => !v)}
            >
              <LucideIcon name="help-circle" size={15} />
              <span>{tLocale(locale, "v2.ui.4c1357d5", "Guide")}</span>
            </button>
            <button
              type="button"
              className={`v2-btn ${compareSnapshot ? "is-primary" : ""}`}
              disabled={plannerState.entries.length === 0}
              onClick={() =>
                setCompareSnapshot({
                  label: tLocale(locale, "v2.ui.7e8c918f", "Snapshot ({v0} rows)", { v0: plannerState.entries.length }),
                  state: clonePlannerState(plannerState),
                  totals: { ...tot },
                })
              }
            >
              <LucideIcon name="git-compare" size={15} />
              <span>
                {compareSnapshot
                  ? tLocale(locale, "board.economy.planner.updateSnapshot", "Update Snapshot")
                  : tLocale(locale, "board.economy.planner.saveSnapshot", "Save Snapshot")}
              </span>
            </button>
            <button
              type="button"
              className="v2-btn"
              disabled={plannerState.entries.length === 0}
              onClick={handleCopyMarkdownSummary}
            >
              <LucideIcon name="file-text" size={15} />
              <span>
                {shareFeedback === "summary"
                  ? tLocale(locale, "v2.ui.738c6558", "Summary Copied")
                  : tLocale(locale, "v2.ui.0ad7844e", "Copy Markdown")}
              </span>
            </button>
            <button
              type="button"
              className="v2-btn"
              disabled={plannerState.entries.length === 0}
              onClick={handleExportXlsx}
            >
              <LucideIcon name="download" size={15} />
              <span>
                {shareFeedback === "xlsx"
                  ? tLocale(locale, "v2.ui.42dd68e0", "Exported .xlsx")
                  : tLocale(locale, "v2.ui.7f3f1045", "Export Excel")}
              </span>
            </button>
            <button type="button" className="v2-btn" onClick={handleCopyShareUrl}>
              <LucideIcon name="share-2" size={15} />
              <span>
                {shareFeedback === "share"
                  ? t("v2.copied")
                  : t("v2.copyShareLink")}
              </span>
            </button>
            <button
              type="button"
              className="v2-btn"
              disabled={plannerState.entries.length === 0}
              onClick={() => {
                setUndoSnapshot(cloneEntries(plannerState.entries));
                updateState((prev) => ({ ...prev, entries: [] }));
                setSolvePreview(null);
              }}
            >
              <LucideIcon name="trash-2" size={15} />
              <span>{tLocale(locale, "v2.ui.b15a81de", "Clear Roster")}</span>
            </button>
          </div>
        </div>

        <div className="v2-planner-header-subbar">
          <button
            type="button"
            className={`v2-btn is-sm v2-planner-drawer-toggle ${presetsDrawerOpen ? "is-primary" : ""} ${hasActiveSave ? "has-active-save" : ""}`}
            aria-expanded={presetsDrawerOpen}
            aria-controls="v2-planner-presets-drawer"
            onClick={() => setPresetsDrawerOpen((v) => !v)}
          >
            <LucideIcon name="layers" size={14} />
            <span>{pickBilingualText(locale, "预设与存档", "Presets & Plans")}</span>
            <span className="v2-planner-drawer-count tnum">
              {PLANNER_PRESETS.length} / {savedSlots.length}/{MAX_PLANNER_SAVED_SLOTS}
            </span>
            {hasActiveSave ? (
              <span className="v2-planner-drawer-save-badge">
                <i className="v2-planner-drawer-save-dot" aria-hidden="true" />
                <span>{pickBilingualText(locale, "存档", "Save")}</span>
              </span>
            ) : null}
            <LucideIcon name={presetsDrawerOpen ? "chevron-up" : "chevron-down"} size={14} />
          </button>
          <div className="v2-planner-batch-controls">
            <button
              type="button"
              className={`v2-btn is-sm ${computed.priceMode === "supply_demand" ? "is-primary" : ""}`}
              aria-pressed={computed.priceMode === "supply_demand"}
              onClick={() =>
                updateState((prev) => ({
                  ...prev,
                  priceMode: prev.priceMode === "supply_demand" ? "fixed" : "supply_demand",
                }))
              }
            >
              <LucideIcon name="trending-up" size={13} />
              <span>
                {computed.priceMode === "supply_demand"
                  ? t("v2.planner.priceModeSdShort", "Dynamic Price (±75%)")
                  : t("v2.planner.priceModeFixedShort", "Fixed Base Price")}
              </span>
            </button>
            <select
              className="v2-planner-select"
              value={plannerState.techEraPreset}
              onChange={(e) => handleTechEraChange(e.target.value)}
              aria-label={tLocale(locale, "v2.ui.cb0e9651", "Batch set primary PM by era")}
            >
              <option value="">{tLocale(locale, "v2.ui.9b8f3538", "Primary PM: Era")}</option>
              {[1, 2, 3, 4, 5].map((era) => (
                <option key={era} value={String(era)}>
                  {tLocale(locale, "v2.ui.d7de53d7", "Era {v0} (Primary PM)", { v0: era })}
                </option>
              ))}
            </select>
            <select
              className="v2-planner-select"
              value={plannerState.automationPreset}
              onChange={(e) => handleAutomationPresetChange(e.target.value as PlannerAutomationPreset)}
              aria-label={tLocale(locale, "v2.ui.2b361916", "Batch set automation PM")}
            >
              <option value="keep">{tLocale(locale, "board.economy.planner.autoKeep", "Automation: Keep")}</option>
              <option value="off">{tLocale(locale, "v2.ui.91b57d22", "Automation: Off")}</option>
              <option value="era">{tLocale(locale, "board.economy.planner.autoEra", "Automation: By Era")}</option>
            </select>
          </div>
        </div>

        {/* Collapsible low-frequency management drawer: presets, local slots, and in-game save advisor */}
        <div
          id="v2-planner-presets-drawer"
          className="v2-planner-presets-drawer"
          hidden={!presetsDrawerOpen}
        >
          <div className="v2-planner-drawer-row">
            <span className="v2-planner-drawer-label">
              {pickBilingualText(locale, "预设方案", "Presets")}
            </span>
            <div className="v2-planner-preset-strip">
              {PLANNER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="v2-btn is-sm"
                  onClick={() => handleApplyPreset(preset.id)}
                >
                  {pickBilingualText(locale, preset.labelZh, preset.labelEn)}
                </button>
              ))}
            </div>
          </div>

          {/* Local Saved Named Plan Slots (up to 5 persisted in localStorage) */}
          <div className="v2-planner-slots-bar">
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                {tLocale(locale, "v2.ui.06934315", "Saved Plans ({v0}/{v1}):", { v0: savedSlots.length, v1: MAX_PLANNER_SAVED_SLOTS })}
              </span>
              <input
                type="text"
                className="v2-input"
                style={{ width: 170, height: 30, fontSize: "var(--text-xs)" }}
                value={slotNameInput}
                maxLength={32}
                disabled={plannerState.entries.length === 0}
                placeholder={tLocale(locale, "v2.ui.98059f5b", "Name current plan…")}
                onChange={(e) => setSlotNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSaveSlot();
                }}
              />
              <button
                type="button"
                className="v2-planner-pill-btn"
                disabled={plannerState.entries.length === 0}
                onClick={handleSaveSlot}
              >
                <LucideIcon name="bookmark-plus" size={13} />
                <span>{tLocale(locale, "v2.ui.5a480d8f", "Save Slot")}</span>
              </button>
            </div>
            {savedSlots.length > 0 ? (
              <div className="v2-planner-pill-row">
                {savedSlots.map((slot) => (
                  <span key={slot.id} className="v2-planner-slot-chip">
                    <button
                      type="button"
                      className="v2-planner-slot-load"
                      title={tLocale(locale, "v2.ui.4242f1ee", "Load saved plan")}
                      onClick={() => {
                        setPlannerState(clonePlannerState(slot.state));
                        setSolvePreview(null);
                      }}
                    >
                      <strong>{slot.name}</strong>
                      <small className="tnum">£{formatPlannerCompactMoney(slot.totals.annualGdp, locale)}</small>
                    </button>
                    <button
                      type="button"
                      className="v2-planner-slot-action"
                      title={tLocale(locale, "v2.ui.89b7359a", "Compare against this slot")}
                      aria-label={tLocale(locale, "v2.ui.747bb4a7", "Compare slot")}
                      onClick={() =>
                        setCompareSnapshot({
                          label: slot.name,
                          state: clonePlannerState(slot.state),
                          totals: { ...slot.totals },
                        })
                      }
                    >
                      <LucideIcon name="git-compare" size={12} />
                    </button>
                    <button
                      type="button"
                      className="v2-planner-slot-action"
                      title={tLocale(locale, "v2.ui.c818fd5d", "Delete slot")}
                      aria-label={tLocale(locale, "v2.ui.c818fd5d", "Delete slot")}
                      onClick={() => handleDeleteSlot(slot.id)}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          <div className="v2-planner-drawer-save-wrap">
            <SavePlannerPresetBar
              countryByTag={countryByTag}
              stateByKey={stateByKey}
              buildingByKey={buildingByKey}
              pmGroupByKey={pmGroupByKey}
              pmByKey={pmByKey}
              goodByKey={goodByKey}
              companyByKey={companyByKey}
              techByKey={technologyByKey}
              currentPlannerState={plannerState}
              currentTotals={tot}
              computeBaselineTotals={engine && plannerState ? computeSaveBaselineTotals : undefined}
              onApplyPlannerState={(next) => {
                setPlannerState(next);
                setSolvePreview(null);
              }}
            />
          </div>
        </div>
      </header>

      {/* Optional Guide */}
      {guideOpen ? (
        <section className="v2-planner-guide">
          <div className="v2-planner-guide-head">
            <strong>{tLocale(locale, "v2.ui.4bee3598", "How to Use Industry Planner")}</strong>
            <button type="button" className="v2-icon-btn" onClick={() => setGuideOpen(false)} aria-label={tLocale(locale, "ui.close", "Close")}>
              <LucideIcon name="x" size={14} />
            </button>
          </div>
          <ol>
            <li>
              {tLocale(locale, "v2.ui.55b4a22d", "Add target buildings from the catalog or load a preset, adjust levels and Production Methods, and lock anchor rows.")}
            </li>
            <li>
              {tLocale(locale, "v2.ui.cfd59d5e", "Click 'Auto-Balance Upstream' on the right to solve the Leontief I/O linear system and apply rounded or exact levels.")}
            </li>
            <li>
              {tLocale(locale, "v2.ui.5f3fefdb", "Optionally bind one or more State Regions to check arable land, resource caps, workforce, state traits, and subsistence farms.")}
            </li>
          </ol>
        </section>
      ) : null}

      {/* Imported from Company Composer Banner */}
      {plannerState.importedCompanyKeys.length > 0 ? (
        <section className="v2-planner-import-banner">
          <div className="v2-planner-import-copy">
            <span>
              {tLocale(locale, "v2.ui.734ddad8", "Imported buildings from Company Composer ({v0})", { v0: importedNames.join(", "), v1: importedNames.join("、") })}
            </span>
            <div className="v2-planner-import-actions">
              <button
                type="button"
                className={`v2-planner-pill-btn ${importedOwnAllActive ? "is-active" : ""}`}
                onClick={() => {
                  updateState((prev) => {
                    if (importedOwnAllActive) {
                      const importedSet = new Set(prev.importedCompanyKeys);
                      return {
                        ...prev,
                        companyThroughputConfigs: prev.companyThroughputConfigs.filter(
                          (c) => !importedSet.has(c.companyKey),
                        ),
                      };
                    }
                    const existingKeys = new Set(prev.companyThroughputConfigs.map((c) => c.companyKey));
                    const additions = prev.importedCompanyKeys
                      .filter((ck) => !existingKeys.has(ck) && companyByKey.has(ck))
                      .map((ck) => ({
                        companyKey: ck,
                        useAutoBonus: true,
                        bonusPct: null,
                        ownershipPct: 100,
                        selectedExtensions: prev.importedCompanyExtensions[ck] || [],
                      }));
                    return {
                      ...prev,
                      companyThroughputConfigs: [...prev.companyThroughputConfigs, ...additions],
                    };
                  });
                }}
              >
                {importedOwnAllActive
                  ? tLocale(locale, "board.economy.planner.revertImportedOwn", "Revert Imported Company Throughput")
                  : tLocale(locale, "v2.ui.c8a65175", "Apply Imported Company Throughput")}
              </button>
              {importedProsperityEligible.length > 0 ? (
                <button
                  type="button"
                  className={`v2-planner-pill-btn ${importedProsperityAllActive ? "is-active" : ""}`}
                  onClick={() => {
                    updateState((prev) => {
                      if (importedProsperityAllActive) {
                        const removeSet = new Set(importedProsperityEligible);
                        return {
                          ...prev,
                          companyProsperityKeys: prev.companyProsperityKeys.filter((k) => !removeSet.has(k)),
                        };
                      }
                      return {
                        ...prev,
                        companyProsperityKeys: [
                          ...new Set([...prev.companyProsperityKeys, ...importedProsperityEligible]),
                        ],
                      };
                    });
                  }}
                >
                  {importedProsperityAllActive
                    ? tLocale(locale, "v2.ui.d97aab89", "Revert Imported Prosperity")
                    : tLocale(locale, "v2.ui.50b87c88", "Apply Imported Prosperity")}
                </button>
              ) : null}
              {importedCountry ? (
                <button
                  type="button"
                  className="v2-planner-pill-btn"
                  onClick={() => handleBindCountryStates(importedCountry.tag)}
                >
                  {tLocale(locale, "v2.ui.aa532a09", "Bind {v0} Starting States", { v0: entityText(i18n, importedCountry, "name", importedCountry.tag) })}
                </button>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            className="v2-icon-btn"
            aria-label={tLocale(locale, "v2.ui.900510da", "Dismiss")}
            onClick={() =>
              updateState((prev) => ({
                ...prev,
                importedCompanyKeys: [],
                importedCompanyExtensions: {},
                importedCountryTag: "",
              }))
            }
          >
            <LucideIcon name="x" size={14} />
          </button>
        </section>
      ) : null}

      {/* Top KPI Cards */}
      <div>
        <div className="v2-planner-kpi-grid">
          <article className="v2-planner-kpi-card is-primary">
            <span className="v2-planner-kpi-label">
              {isAdvancedPriceActive
                ? tLocale(locale, "v2.ui.b82e55a4", "Annual GDP (Sim Price)")
                : tLocale(locale, "v2.ui.56b37532", "Annual Base GDP")}
            </span>
            <strong className="v2-planner-kpi-value">
              £{formatPlannerCompactMoney(tot.annualGdp, locale)}
            </strong>
            <span className="v2-planner-kpi-sub">
              {tot.pureConsumptionWeeklyExpense > 0 ? (
                <>
                  {tLocale(locale, "v2.ui.3f23c8c1", "Out £{v0} · In £{v1} ", { v0: formatPlannerCompactMoney(tot.weeklyOutputValue, locale), v1: formatPlannerCompactMoney(tot.productiveWeeklyInputValue, locale) })}
                  <span style={{ whiteSpace: "nowrap" }}>
                    {tLocale(locale, "v2.ui.57fbdf60", "(Gov £{v0})", { v0: formatPlannerCompactMoney(tot.pureConsumptionWeeklyExpense, locale) })}
                  </span>
                </>
              ) : tLocale(locale, "v2.ui.321e50cb", "Out £{v0} · In £{v1}", { v0: formatPlannerCompactMoney(tot.weeklyOutputValue, locale), v1: formatPlannerCompactMoney(tot.weeklyInputValue, locale) })}
            </span>
          </article>

          <article className="v2-planner-kpi-card">
            <span className="v2-planner-kpi-label">
              {tLocale(locale, "v2.ui.fa95682f", "GDP / 100 Construction")}
            </span>
            <strong className="v2-planner-kpi-value">
              {tot.gdpPer100Construction !== null
                ? `£${formatPlannerCompactMoney(tot.gdpPer100Construction, locale)}`
                : "—"}
            </strong>
            <span className="v2-planner-kpi-sub">
              {tLocale(locale, "v2.ui.e5a5055c", "GDP / Worker")}{" "}
              {tot.gdpPerCapita !== null ? `£${formatNumber(tot.gdpPerCapita, locale, 1)}` : "—"}
            </span>
          </article>

          <article className="v2-planner-kpi-card">
            <span className="v2-planner-kpi-label">
              {tLocale(locale, "v2.ui.2af9aa77", "Avg. Productivity")}
            </span>
            <strong className="v2-planner-kpi-value">
              {tot.averageProductivity !== null
                ? `£${formatNumber(tot.averageProductivity, locale, 1)}`
                : "—"}
            </strong>
            <span className="v2-planner-kpi-sub">
              {tot.estimatedWeeklyProfit !== null
                ? tLocale(locale, "v2.ui.24fe2ec8", "Est. Weekly Profit £{v0}", { v0: formatPlannerCompactMoney(tot.estimatedWeeklyProfit, locale) })
                : tLocale(locale, "v2.ui.d723502a", "Weekly Net £{v0}", { v0: formatPlannerCompactMoney(tot.weeklyNetValue, locale) })}
            </span>
          </article>

          <article className="v2-planner-kpi-card">
            <span className="v2-planner-kpi-label">
              {tLocale(locale, "board.economy.outputCalc.metricEmployment", "Total Employment")}
            </span>
            <strong className="v2-planner-kpi-value">
              {formatNumber(tot.totalEmployment, locale, 0)}
            </strong>
            <span className="v2-planner-kpi-sub">
              {tLocale(locale, "v2.ui.d1908704", "High-Qual Share")}{" "}
              {formatPlannerPercent(tot.highQualificationShare, locale, 1)}
            </span>
          </article>

          <article className="v2-planner-kpi-card">
            <span className="v2-planner-kpi-label">
              {tLocale(locale, "v2.ui.07744769", "Construction Demand")}
            </span>
            <strong className="v2-planner-kpi-value">
              {formatNumber(tot.totalConstructionPoints, locale, 0)}
            </strong>
            <span className="v2-planner-kpi-sub">
              {tot.estimatedConstructionWeeks !== null
                ? tLocale(locale, "v2.ui.ddef95de", "~{v0} wks to build", { v0: formatNumber(tot.estimatedConstructionWeeks, locale, 1) })
                : tLocale(locale, "v2.ui.b7fccc17", "CP Output {v0}/wk", { v0: formatNumber(tot.totalConstructionOutput, locale, 1) })}
            </span>
          </article>
        </div>

        {/* Compare snapshot delta bar */}
        {compareSnapshot ? (
          <div className="v2-planner-compare-bar">
            <div className="v2-planner-compare-head">
              <strong>
                {tLocale(locale, "v2.ui.5d239345", "Comparison vs {v0}", { v0: compareSnapshot.label })}
              </strong>
              <div className="v2-planner-pill-row">
                <button
                  type="button"
                  className="v2-planner-pill-btn"
                  onClick={() => {
                    setPlannerState(clonePlannerState(compareSnapshot.state));
                    setSolvePreview(null);
                  }}
                >
                  {tLocale(locale, "board.economy.planner.restoreSnapshot", "Restore Snapshot")}
                </button>
                <button
                  type="button"
                  className="v2-icon-btn"
                  aria-label={tLocale(locale, "v2.ui.a74486ef", "Close Comparison")}
                  onClick={() => setCompareSnapshot(null)}
                >
                  <LucideIcon name="x" size={14} />
                </button>
              </div>
            </div>
            <div className="v2-planner-compare-metrics">
              {[
                {
                  label: tLocale(locale, "board.economy.planner.compareDeltaGdp", "Δ Annual GDP"),
                  cur: tot.annualGdp,
                  prev: compareSnapshot.totals.annualGdp,
                  money: true,
                  int: false,
                },
                {
                  label: tLocale(locale, "board.economy.planner.compareDeltaCpGdp", "Δ GDP / 100 CP"),
                  cur: tot.gdpPer100Construction,
                  prev: compareSnapshot.totals.gdpPer100Construction,
                  money: true,
                  int: false,
                },
                {
                  label: tLocale(locale, "board.economy.planner.compareDeltaProd", "Δ Productivity"),
                  cur: tot.averageProductivity,
                  prev: compareSnapshot.totals.averageProductivity,
                  money: true,
                  int: false,
                },
                {
                  label: tLocale(locale, "v2.ui.41916a78", "Δ Employment"),
                  cur: tot.totalEmployment,
                  prev: compareSnapshot.totals.totalEmployment,
                  money: false,
                  int: true,
                },
                {
                  label: tLocale(locale, "board.economy.planner.compareDeltaCp", "Δ Construction"),
                  cur: tot.totalConstructionPoints,
                  prev: compareSnapshot.totals.totalConstructionPoints,
                  money: false,
                  int: true,
                },
              ].map((item) => {
                const valid = item.cur !== null && item.prev !== null;
                const diff = valid ? Number(item.cur) - Number(item.prev) : 0;
                const cls =
                  !valid || Math.abs(diff) < 1e-4 ? "" : diff > 0 ? "is-positive" : "is-negative";
                const text = !valid
                  ? "—"
                  : Math.abs(diff) < 1e-4
                    ? "0"
                    : `${diff > 0 ? "+" : "-"}${item.money ? "£" : ""}${
                        item.int
                          ? formatNumber(Math.abs(diff), locale, 0)
                          : formatPlannerCompactMoney(Math.abs(diff), locale)
                      }`;
                return (
                  <div key={item.label} className="v2-planner-compare-cell">
                    <span>{item.label}</span>
                    <strong className={cls}>{text}</strong>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      {/* Global Throughput, Output, EoS & Buffs Panel */}
      <section className="v2-planner-panel">
        <div className="v2-planner-control-row">
          <label className="v2-planner-slider-box">
            <span>{tLocale(locale, "board.economy.planner.globalThroughput", "Global Throughput Bonus")}</span>
            <div className="v2-planner-slider-inputs">
              <input
                type="range"
                min={-50}
                max={200}
                step={5}
                value={plannerState.globalThroughput}
                onChange={(e) =>
                  updateState((prev) => ({ ...prev, globalThroughput: Number(e.target.value) || 0 }))
                }
              />
              <input
                type="number"
                className="v2-planner-num-input"
                min={-90}
                max={500}
                step={5}
                value={plannerState.globalThroughput}
                onChange={(e) =>
                  updateState((prev) => ({ ...prev, globalThroughput: Number(e.target.value) || 0 }))
                }
              />
              <span>%</span>
            </div>
          </label>

          <label className="v2-planner-slider-box">
            <span>{tLocale(locale, "v2.ui.3b5decf9", "Global Output Bonus (Output Only)")}</span>
            <div className="v2-planner-slider-inputs">
              <input
                type="range"
                min={-50}
                max={200}
                step={5}
                value={plannerState.globalOutputBonus}
                onChange={(e) =>
                  updateState((prev) => ({ ...prev, globalOutputBonus: Number(e.target.value) || 0 }))
                }
              />
              <input
                type="number"
                className="v2-planner-num-input"
                min={-90}
                max={500}
                step={5}
                value={plannerState.globalOutputBonus}
                onChange={(e) =>
                  updateState((prev) => ({ ...prev, globalOutputBonus: Number(e.target.value) || 0 }))
                }
              />
              <span>%</span>
            </div>
          </label>

          <div className="v2-planner-slider-box">
            <span
              title={
                effEosCap > plannerState.economyOfScaleCap
                  ? tLocale(locale, "v2.ui.641dfec0", " (with Transport → {v0}%)", { v0: effEosCap }).trim()
                  : undefined
              }
            >
              {tLocale(locale, "board.economy.outputCalc.eosCap", "Economy of Scale Cap")}
              {effEosCap > plannerState.economyOfScaleCap ? (
                <em className="v2-planner-eos-effective tnum">→{effEosCap}%</em>
              ) : null}
            </span>
            <div className="v2-planner-eos-controls" role="group" aria-label={tLocale(locale, "board.economy.outputCalc.eosCap", "Economy of Scale Cap")}>
              {[0, 20, 30, 50].map((cap) => (
                <button
                  key={cap}
                  type="button"
                  className={`v2-planner-eos-step ${plannerState.economyOfScaleCap === cap ? "is-active" : ""}`}
                  aria-pressed={plannerState.economyOfScaleCap === cap}
                  onClick={() => updateState((prev) => ({ ...prev, economyOfScaleCap: cap }))}
                >
                  {cap === 0 ? (tLocale(locale, "board.economy.planner.eosOff", "Off")) : `${cap}%`}
                </button>
              ))}
              <label className="v2-planner-eos-custom">
                <input
                  type="number"
                  className="v2-planner-eos-input tnum"
                  min={0}
                  max={500}
                  step={5}
                  value={plannerState.economyOfScaleCap}
                  aria-label={tLocale(locale, "v2.ui.b2076e8e", "Custom EoS Cap")}
                  onChange={(e) =>
                    updateState((prev) => ({
                      ...prev,
                      economyOfScaleCap: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                />
                <span className="v2-planner-eos-unit">%</span>
              </label>
            </div>
          </div>
        </div>

        {/* Global Employment Modifier & Matching Employee-Reduction Technologies */}
        <div className="v2-planner-emp-bar">
          <div className="v2-planner-emp-global-row">
            <label className="v2-planner-emp-field">
              <span>
                {tLocale(
                  locale,
                  "board.economy.planner.globalEmployeeBonus",
                  "Global Employment (%) · Negative reduces jobs",
                )}
              </span>
              <div className="v2-planner-emp-input-wrap">
                <SignedPercentInput
                  className="v2-planner-num-input"
                  value={plannerState.globalEmployeeBonus ?? 0}
                  ariaLabel={tLocale(
                    locale,
                    "board.economy.planner.globalEmployeeBonus",
                    "Global Employment (%) · Negative reduces jobs",
                  )}
                  onCommit={(next) =>
                    updateState((prev) => ({
                      ...prev,
                      globalEmployeeBonus: next,
                    }))
                  }
                />
                <span>%</span>
              </div>
            </label>
            <div className="v2-planner-emp-presets">
              <span className="v2-planner-emp-presets-label">
                {tLocale(locale, "board.economy.planner.empQuickPresets", "Presets")}
              </span>
              <div className="v2-planner-pill-row">
                {EMPLOYEE_BONUS_PRESETS.map((pct) => {
                  const active = (plannerState.globalEmployeeBonus ?? 0) === pct;
                  return (
                    <button
                      key={pct}
                      type="button"
                      aria-pressed={active}
                      className={`v2-planner-pill-btn tnum ${active ? "is-active" : ""}`}
                      onClick={() => updateState((prev) => ({ ...prev, globalEmployeeBonus: pct }))}
                    >
                      {pct === 0 ? "0%" : `${pct}%`}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {matchingEmployeeTechs.length > 0 ? (
            <div className="v2-planner-emp-tech-row">
              <span className="v2-planner-emp-presets-label">
                {tLocale(locale, "board.economy.planner.empTechSources", "Matching Employment Technologies")}
              </span>
              <div className="v2-planner-pill-row">
                {matchingEmployeeTechs.map(({ tech, matchedMods }) => {
                  const active = (plannerState.activeTechnologyKeys ?? []).includes(tech.key);
                  const formatModPct = (valPct: number) => {
                    const digits = Math.abs(valPct - Math.round(valPct)) > 1e-6 ? 1 : 0;
                    return `${formatPlannerSigned(valPct, locale, digits)}%`;
                  };
                  const modDetail = matchedMods
                    .map((m) => {
                      const targetLabel =
                        m.kind === "building_employee"
                          ? entityText(i18n, buildingByKey.get(m.target) || { key: m.target }, "name", m.target)
                          : entityText(i18n, buildingGroupByKey.get(m.target) || { key: m.target }, "name", m.target);
                      return `${targetLabel} ${formatModPct(m.valuePct)}`;
                    })
                    .join(" · ");
                  const uniquePcts = [...new Set(matchedMods.map((m) => formatModPct(m.valuePct)))];
                  const primaryPct = matchedMods[0]?.valuePct ?? 0;
                  return (
                    <button
                      key={tech.key}
                      type="button"
                      aria-pressed={active}
                      title={modDetail}
                      className={`v2-planner-pill-btn ${active ? "is-active" : ""}`}
                      onClick={() =>
                        updateState((prev) => {
                          const cur = prev.activeTechnologyKeys ?? [];
                          const next = cur.includes(tech.key)
                            ? cur.filter((k) => k !== tech.key)
                            : [...cur, tech.key];
                          return { ...prev, activeTechnologyKeys: next };
                        })
                      }
                    >
                      <span>{entityText(i18n, tech, "name", tech.key)}</span>
                      <span
                        className="tnum"
                        style={{ color: primaryPct < 0 ? "var(--pl-pos)" : undefined }}
                      >
                        {uniquePcts.join("/")}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        {/* Decrees, Power Bloc Principles & Company Throughput Fold */}
        <details
          className="v2-planner-fold"
          open={
            plannerState.activeDecrees.length > 0 ||
            plannerState.activePrinciples.length > 0 ||
            plannerState.companyThroughputConfigs.length > 0 ||
            plannerState.companyProsperityKeys.length > 0
              ? true
              : undefined
          }
        >
          <summary>
            <strong>
              {tLocale(locale, "v2.ui.478c537f", "Decrees, Power Bloc Principles & Company Throughput")}
            </strong>
            <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
              {tLocale(locale, "v2.ui.331eecec", "Decrees {v0} · Principles {v1} · Companies {v2} · Auto Company +{v3}%", { v0: plannerState.activeDecrees.length, v1: plannerState.activePrinciples.length, v2: plannerState.companyThroughputConfigs.length, v3: formatNumber(autoCompanyTpInfo.totalPct, locale, 1) })}
            </span>
          </summary>

          <div className="v2-planner-fold-body">
            {/* State Decrees */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="v2-planner-panel-head">
                <strong style={{ fontSize: "var(--text-sm)" }}>
                  {tLocale(locale, "v2.ui.9046d3f3", "State Decrees (Category Throughput)")}
                </strong>
                <div className="v2-planner-pill-row">
                  {([20, 25] as const).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      className={`v2-planner-pill-btn ${plannerState.decreeTier === tier ? "is-active" : ""}`}
                      onClick={() => updateState((prev) => ({ ...prev, decreeTier: tier }))}
                    >
                      +{tier}% {tier === 20 ? (tLocale(locale, "v2.ui.f5534d64", "Base")) : tLocale(locale, "board.economy.planner.decreeTierUp", "Upgraded")}
                    </button>
                  ))}
                </div>
              </div>
              <div className="v2-planner-decree-grid">
                {PLANNER_DECREE_META.map((dec) => {
                  const active = plannerState.activeDecrees.includes(dec.id);
                  return (
                    <button
                      key={dec.id}
                      type="button"
                      className={`v2-planner-toggle-card ${active ? "is-active" : ""}`}
                      aria-pressed={active}
                      onClick={() =>
                        updateState((prev) => ({
                          ...prev,
                          activeDecrees: active
                            ? prev.activeDecrees.filter((id) => id !== dec.id)
                            : [...prev.activeDecrees, dec.id],
                        }))
                      }
                    >
                      <strong>
                        {pickBilingualText(locale, dec.zh, dec.en)}
                        {active ? ` +${plannerState.decreeTier}%` : ""}
                      </strong>
                      <small>{pickBilingualText(locale, dec.scopeZh, dec.scopeEn)}</small>
                    </button>
                  );
                })}
              </div>
              {singleStateDecreeConflict ? (
                <p className="v2-planner-solve-warn">
                  {tLocale(locale, "v2.ui.ecccf151", "Note: Multiple industry decrees are mutually exclusive in a single state.")}
                </p>
              ) : null}
            </div>

            {/* Power Bloc Principles */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <strong style={{ fontSize: "var(--text-sm)" }}>
                {tLocale(locale, "v2.ui.54ae2eb4", "Power Bloc Principles ({v0} / {v1})", { v0: plannerState.activePrinciples.length, v1: engine.MAX_POWER_BLOC_PRINCIPLES })}
              </strong>
              <div className="v2-planner-principles-grid">
                {Object.keys(engine.POWER_BLOC_PRINCIPLES).map((pid) => {
                  const meta = PLANNER_PRINCIPLE_META[pid] || {
                    zh: pid,
                    en: pid,
                    descZh: "",
                    descEn: "",
                  };
                  const active = plannerState.activePrinciples.includes(pid);
                  const reachedCap =
                    !active && plannerState.activePrinciples.length >= engine.MAX_POWER_BLOC_PRINCIPLES;
                  return (
                    <button
                      key={pid}
                      type="button"
                      className={`v2-planner-toggle-card ${active ? "is-active" : ""}`}
                      aria-pressed={active}
                      disabled={reachedCap}
                      onClick={() =>
                        updateState((prev) => ({
                          ...prev,
                          activePrinciples: active
                            ? prev.activePrinciples.filter((x) => x !== pid)
                            : [...prev.activePrinciples, pid],
                        }))
                      }
                    >
                      <strong>{pickBilingualText(locale, meta.zh, meta.en)}</strong>
                      <small>{pickBilingualText(locale, meta.descZh, meta.descEn)}</small>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Country Rank & Prestige Rank */}
            <div className="v2-planner-rank-bar">
              <div className="v2-planner-rank-controls">
                <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                  {tLocale(locale, "v2.ui.6861ef07", "Rank Preset")}
                </span>
                {Object.entries(engine.COUNTRY_RANK_PRESETS).map(([rankId, preset]) => {
                  const lbl = OFFICIAL_COUNTRY_RANK_LABELS[rankId] || { zh: rankId, en: rankId };
                  const active = plannerState.countryRank === rankId;
                  return (
                    <button
                      key={rankId}
                      type="button"
                      className={`v2-planner-pill-btn ${active ? "is-active" : ""}`}
                      onClick={() =>
                        updateState((prev) => ({
                          ...prev,
                          countryRank: rankId,
                          prestigeRank: preset.defaultPrestigeRank,
                        }))
                      }
                    >
                      {pickBilingualText(locale, lbl.zh, lbl.en)}
                    </button>
                  );
                })}
                <label className="v2-planner-inline-num" style={{ marginLeft: "auto" }}>
                  <span>{tLocale(locale, "board.economy.outputCalc.prestigeRank", "Prestige Rank")}</span>
                  <input
                    type="number"
                    className="v2-planner-num-input is-sm"
                    min={1}
                    max={rankedCountryCount}
                    step={1}
                    value={plannerState.prestigeRank}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        prestigeRank: Math.max(
                          1,
                          Math.min(rankedCountryCount, Math.round(Number(e.target.value) || 1)),
                        ),
                      }))
                    }
                  />
                </label>
              </div>
              <div className="v2-planner-rank-formula">
                {tLocale(locale, "v2.ui.e4e57016", "Auto Company Throughput +{v0}% (Base +{v1}% + Rank +{v2}% / {v3} countries + Principle +{v4}%)", { v0: formatNumber(autoCompanyTpInfo.totalPct, locale, 1), v1: autoCompanyTpInfo.basePct, v2: formatNumber(autoCompanyTpInfo.rankPct, locale, 1), v3: rankedCountryCount, v4: autoCompanyTpInfo.principlePct })}
              </div>
            </div>

            {/* Company Own Throughput & Prosperity Throughput */}
            <div className="v2-planner-buffs-two-col">
              <div className="v2-planner-buff-box">
                <strong style={{ fontSize: "var(--text-sm)" }}>
                  {tLocale(locale, "v2.ui.d28d3a74", "Company Ownership Throughput")}
                </strong>
                <input
                  type="search"
                  className="v2-input"
                  value={companyOwnSearch}
                  placeholder={tLocale(locale, "v2.ui.50dc1423", "Search company to add…")}
                  onChange={(e) => setCompanyOwnSearch(e.target.value)}
                />
                {companyOwnCandidates.length > 0 ? (
                  <div className="v2-planner-cand-list">
                    {companyOwnCandidates.map((comp) => (
                      <button
                        key={comp.key}
                        type="button"
                        className="v2-planner-cand-btn"
                        onClick={() => {
                          updateState((prev) => ({
                            ...prev,
                            companyThroughputConfigs: [
                              ...prev.companyThroughputConfigs,
                              {
                                companyKey: comp.key,
                                useAutoBonus: true,
                                bonusPct: null,
                                ownershipPct: 100,
                                selectedExtensions: [],
                              },
                            ],
                          }));
                          setCompanyOwnSearch("");
                        }}
                      >
                        <EconomyImg icon={companyIconUrls(comp, siteId)} />
                        <span>{entityText(i18n, comp, "name", comp.key)}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
                {plannerState.companyThroughputConfigs.map((cfg) => {
                  const comp = companyByKey.get(cfg.companyKey);
                  if (!comp) return null;
                  const extOpts = (comp.extension_building_types || [])
                    .map((item) => (typeof item === "string" ? item : item?.key || ""))
                    .filter(Boolean);
                  const displayPct = cfg.useAutoBonus
                    ? Math.round(autoCompanyTpInfo.totalPct * 10) / 10
                    : Number(cfg.bonusPct ?? autoCompanyTpInfo.totalPct);
                  return (
                    <div key={cfg.companyKey} className="v2-planner-buff-card">
                      <div className="v2-planner-buff-card-head">
                        <span className="v2-planner-buff-card-title">
                          <EconomyImg icon={companyIconUrls(comp, siteId)} />
                          <strong>{entityText(i18n, comp, "name", comp.key)}</strong>
                        </span>
                        <button
                          type="button"
                          className="v2-icon-btn"
                          aria-label={tLocale(locale, "ui.remove", "Remove")}
                          onClick={() =>
                            updateState((prev) => ({
                              ...prev,
                              companyThroughputConfigs: prev.companyThroughputConfigs.filter(
                                (item) => item.companyKey !== cfg.companyKey,
                              ),
                            }))
                          }
                        >
                          <LucideIcon name="x" size={14} />
                        </button>
                      </div>
                      <div className="v2-planner-buff-pct-row">
                        <button
                          type="button"
                          className={`v2-planner-pill-btn ${cfg.useAutoBonus ? "is-active" : ""}`}
                          onClick={() =>
                            updateState((prev) => ({
                              ...prev,
                              companyThroughputConfigs: prev.companyThroughputConfigs.map((item) =>
                                item.companyKey === cfg.companyKey
                                  ? { ...item, useAutoBonus: true, bonusPct: null }
                                  : item,
                              ),
                            }))
                          }
                        >
                          {tLocale(locale, "v2.ui.977d4601", "Auto +{v0}%", { v0: formatNumber(autoCompanyTpInfo.totalPct, locale, 1) })}
                        </button>
                        <label className="v2-planner-inline-num">
                          <input
                            type="number"
                            className="v2-planner-num-input is-sm"
                            min={-90}
                            max={500}
                            step={1}
                            value={displayPct}
                            onChange={(e) => {
                              const val = Number(e.target.value) || 0;
                              updateState((prev) => ({
                                ...prev,
                                companyThroughputConfigs: prev.companyThroughputConfigs.map((item) =>
                                  item.companyKey === cfg.companyKey
                                    ? { ...item, useAutoBonus: false, bonusPct: val }
                                    : item,
                                ),
                              }));
                            }}
                          />
                          <span>%</span>
                        </label>
                        <label className="v2-planner-inline-num">
                          <span>{tLocale(locale, "v2.ui.987a1a48", "Owned")}</span>
                          <input
                            type="number"
                            className="v2-planner-num-input is-sm"
                            min={0}
                            max={100}
                            step={10}
                            value={cfg.ownershipPct}
                            onChange={(e) => {
                              const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                              updateState((prev) => ({
                                ...prev,
                                companyThroughputConfigs: prev.companyThroughputConfigs.map((item) =>
                                  item.companyKey === cfg.companyKey
                                    ? { ...item, ownershipPct: val }
                                    : item,
                                ),
                              }));
                            }}
                          />
                          <span>%</span>
                        </label>
                      </div>
                      {extOpts.length > 0 ? (
                        <div className="v2-planner-pill-row">
                          <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                            {tLocale(locale, "v2.ui.1f8869bb", "Extensions:")}
                          </span>
                          {extOpts.map((extKey) => {
                            const checked = cfg.selectedExtensions.includes(extKey);
                            return (
                              <label key={extKey} className="v2-planner-check-inline">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    updateState((prev) => ({
                                      ...prev,
                                      companyThroughputConfigs: prev.companyThroughputConfigs.map((item) =>
                                        item.companyKey === cfg.companyKey
                                          ? {
                                              ...item,
                                              selectedExtensions: checked
                                                ? item.selectedExtensions.filter((k) => k !== extKey)
                                                : [...item.selectedExtensions, extKey],
                                            }
                                          : item,
                                      ),
                                    }))
                                  }
                                />
                                <span>
                                  {entityText(
                                    i18n,
                                    buildingByKey.get(extKey) || { key: extKey },
                                    "name",
                                    extKey,
                                  )}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              <div className="v2-planner-buff-box">
                <strong style={{ fontSize: "var(--text-sm)" }}>
                  {tLocale(locale, "v2.ui.fe432301", "Company Prosperity Modifiers")}
                </strong>
                <input
                  type="search"
                  className="v2-input"
                  value={companyProsperitySearch}
                  placeholder={tLocale(locale, "v2.ui.8df144e5", "Search prosperity company…")}
                  onChange={(e) => setCompanyProsperitySearch(e.target.value)}
                />
                {companyProsperityCandidates.length > 0 ? (
                  <div className="v2-planner-cand-list">
                    {companyProsperityCandidates.map((comp) => (
                      <button
                        key={comp.key}
                        type="button"
                        className="v2-planner-cand-btn"
                        onClick={() => {
                          updateState((prev) => ({
                            ...prev,
                            companyProsperityKeys: [...new Set([...prev.companyProsperityKeys, comp.key])],
                          }));
                          setCompanyProsperitySearch("");
                        }}
                      >
                        <EconomyImg icon={companyIconUrls(comp, siteId)} />
                        <span>{entityText(i18n, comp, "name", comp.key)}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
                {plannerState.companyProsperityKeys.map((ck) => {
                  const comp = companyByKey.get(ck);
                  if (!comp) return null;
                  const mods = engine.extractCompanyProsperityThroughputModifiers(comp);
                  return (
                    <div key={ck} className="v2-planner-buff-card">
                      <div className="v2-planner-buff-card-head">
                        <span className="v2-planner-buff-card-title">
                          <EconomyImg icon={companyIconUrls(comp, siteId)} />
                          <strong>{entityText(i18n, comp, "name", comp.key)}</strong>
                        </span>
                        <button
                          type="button"
                          className="v2-icon-btn"
                          aria-label={tLocale(locale, "ui.remove", "Remove")}
                          onClick={() =>
                            updateState((prev) => ({
                              ...prev,
                              companyProsperityKeys: prev.companyProsperityKeys.filter((k) => k !== ck),
                            }))
                          }
                        >
                          <LucideIcon name="x" size={14} />
                        </button>
                      </div>
                      <div className="v2-planner-pill-row">
                        {mods.map((m, idx) => {
                          const targetLabel =
                            m.kind === "good_output"
                              ? entityText(i18n, goodByKey.get(m.target) || { key: m.target }, "name", m.target)
                              : m.kind === "building" || m.kind === "building_employee"
                                ? entityText(
                                    i18n,
                                    buildingByKey.get(m.target) || { key: m.target },
                                    "name",
                                    m.target,
                                  )
                                : entityText(
                                    i18n,
                                    buildingGroupByKey.get(m.target) || { key: m.target },
                                    "name",
                                    m.target,
                                  );
                          const isEmpMod = m.kind === "building_employee" || m.kind === "group_employee";
                          const empModLabel = isEmpMod
                            ? ` · ${tLocale(locale, "board.economy.planner.empModTag", "Emp")}`
                            : "";
                          const pctDigits = Math.abs(m.valuePct - Math.round(m.valuePct)) > 1e-6 ? 1 : 0;
                          return (
                            <span
                              key={`${m.kind}:${m.target}:${idx}`}
                              className={`v2-planner-metric-chip${isEmpMod && m.valuePct < 0 ? " is-emp" : ""}`}
                            >
                              {targetLabel}
                              {empModLabel} {formatPlannerSigned(m.valuePct, locale, pctDigits)}%
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </details>
      </section>

      {/* Main Two-Column Workbench */}
      <div className="v2-planner-columns">
        {/* LEFT COLUMN: Catalog, Building Roster, State Constraints */}
        <div className="v2-planner-left-col">
          {/* Building Catalog */}
          <section className="v2-planner-panel">
            <div className="v2-planner-add-toolbar">
              <input
                type="search"
                className="v2-input"
                value={buildingSearch}
                placeholder={tLocale(locale, "v2.ui.68967b9e", "Search building name or key to add…")}
                onChange={(e) => setBuildingSearch(e.target.value)}
              />
              <label className="v2-planner-check-inline">
                <input
                  type="checkbox"
                  checked={showSpecialBuildings}
                  onChange={(e) => setShowSpecialBuildings(e.target.checked)}
                />
                <span>{tLocale(locale, "v2.ui.601c1035", "Subsistence / Special")}</span>
              </label>
              <button
                type="button"
                className="v2-planner-pill-btn"
                aria-expanded={!addCatalogCollapsed}
                onClick={() => setAddCatalogCollapsed((v) => !v)}
              >
                {addCatalogCollapsed
                  ? tLocale(locale, "v2.ui.fa255eb8", "Expand Catalog")
                  : tLocale(locale, "v2.ui.3a19e727", "Collapse Catalog")}
              </button>
            </div>

            {!addCatalogCollapsed || buildingSearch.trim() ? (
              <>
                <div className="v2-planner-add-subbar">
                  <div className="v2-planner-pill-row">
                    <button
                      type="button"
                      className={`v2-planner-pill-btn ${buildingGroupFilter === "all" ? "is-active" : ""}`}
                      onClick={() => setBuildingGroupFilter("all")}
                    >
                      {tLocale(locale, "ui.all", "All")}
                    </button>
                    {catalogGroups.map((g) => (
                      <button
                        key={g.key}
                        type="button"
                        className={`v2-planner-pill-btn ${buildingGroupFilter === g.key ? "is-active" : ""}`}
                        onClick={() => setBuildingGroupFilter(g.key)}
                      >
                        {g.name}
                      </button>
                    ))}
                  </div>
                  <div className="v2-planner-pill-row">
                    <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
                      {tLocale(locale, "v2.ui.59e65f9f", "{v0} items", { v0: filteredCatalogBuildings.length })}
                    </span>
                    <button
                      type="button"
                      className={`v2-planner-pill-btn ${addGridMode === "grid" ? "is-active" : ""}`}
                      onClick={() => setAddGridMode("grid")}
                    >
                      {tLocale(locale, "v2.ui.bae772b6", "Wide Grid")}
                    </button>
                    <button
                      type="button"
                      className={`v2-planner-pill-btn ${addGridMode === "square" ? "is-active" : ""}`}
                      onClick={() => setAddGridMode("square")}
                    >
                      {tLocale(locale, "v2.ui.71e08bfb", "1:1 Icons")}
                    </button>
                  </div>
                </div>

                <div className={`v2-planner-catalog-grid is-${addGridMode}`}>
                  {filteredCatalogBuildings.map((b: BuildingRecord) => {
                    const name = entityText(i18n, b, "name", b.key);
                    const activeLvl = entryLevelByBuildingKey.get(b.key) || 0;
                    return (
                      <button
                        key={b.key}
                        type="button"
                        className={`v2-planner-building-chip ${activeLvl > 0 ? "is-active" : ""}`}
                        title={name}
                        onClick={() => handleAddBuilding(b.key, 1)}
                      >
                        <EconomyImg icon={buildingIconUrls(b, siteId)} />
                        <span>{name}</span>
                        {activeLvl > 0 ? (
                          <em className="v2-planner-chip-lvl">
                            {formatNumber(activeLvl, locale, 1)}
                          </em>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : null}
          </section>

          {/* Building Roster */}
          <section className="v2-planner-panel">
            <div className="v2-planner-panel-head">
              <h2>
                {tLocale(locale, "v2.ui.2bb2b2e6", "Building Roster ({v0})", { v0: plannerState.entries.length })}
              </h2>
              {plannerState.entries.length > 0 ? (
                <div className="v2-planner-pill-row">
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "v2.ui.20e9b8f1", "Scale All:")}
                  </span>
                  {[0.5, 2, 5].map((factor) => (
                    <button
                      key={factor}
                      type="button"
                      className="v2-planner-pill-btn"
                      onClick={() => {
                        setUndoSnapshot(cloneEntries(plannerState.entries));
                        updateState((prev) => ({
                          ...prev,
                          entries: prev.entries.map((entry) => ({
                            ...entry,
                            level: Math.max(0.01, Math.round(entry.level * factor * 100) / 100),
                          })),
                        }));
                        setSolvePreview(null);
                      }}
                    >
                      ×{factor}
                    </button>
                  ))}
                  {undoSnapshot ? (
                    <button
                      type="button"
                      className="v2-planner-pill-btn"
                      onClick={() => {
                        updateState((prev) => ({ ...prev, entries: cloneEntries(undoSnapshot) }));
                        setUndoSnapshot(null);
                        setSolvePreview(null);
                      }}
                    >
                      {tLocale(locale, "board.economy.planner.undoQuick", "Undo")}
                    </button>
                  ) : null}
                  {isRouteSupportedBySite(manifest, "/company/solver") ? (() => {
                    const coverableInPlan = [
                      ...new Set(
                        plannerState.entries
                          .map((e) => e.buildingKey)
                          .filter((bk) => companyCoverableBuildingKeys.has(bk)),
                      ),
                    ];
                    if (coverableInPlan.length === 0) return null;
                    return (
                      <button
                        type="button"
                        className="v2-planner-pill-btn is-active"
                        onClick={() => {
                          const params = new URLSearchParams();
                          params.set("b", coverableInPlan.join(","));
                          if (plannerState.selectedStateKeys.length > 0) {
                            params.set("st", plannerState.selectedStateKeys.join(","));
                          }
                          navigate("/company/solver", { query: params });
                        }}
                      >
                        <LucideIcon name="workflow" size={13} />
                        <span>
                          {tLocale(locale, "v2.ui.3700eb2c", "Find Companies ({v0})", { v0: coverableInPlan.length })}
                        </span>
                      </button>
                    );
                  })() : null}
                </div>
              ) : null}
            </div>

            {plannerState.entries.length > 0 ? (
              <div className="v2-planner-entries-toolbar">
                <div className="v2-planner-pill-row">
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "board.economy.planner.entriesSortLabel", "Sort:")}
                  </span>
                  {(
                    [
                      ["order", tLocale(locale, "v2.ui.8b1ef150", "Order")],
                      ["gdp", tLocale(locale, "board.economy.planner.rankByGdp", "Annual GDP")],
                      ["level", tLocale(locale, "board.economy.planner.sortLevel", "Level")],
                      ["employment", tLocale(locale, "v2.ui.1bbb3f0d", "Employment")],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`v2-planner-pill-btn ${entriesSortBy === key ? "is-active" : ""}`}
                      onClick={() => setEntriesSortBy(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="v2-planner-pill-row">
                  <button
                    type="button"
                    className={`v2-planner-pill-btn ${plannerState.entries.every((e) => e.locked) ? "is-active" : ""}`}
                    onClick={() =>
                      updateState((prev) => ({
                        ...prev,
                        entries: prev.entries.map((e) => ({ ...e, locked: true })),
                      }))
                    }
                  >
                    {tLocale(locale, "board.economy.planner.lockAllBtn", "Lock All")}
                  </button>
                  <button
                    type="button"
                    className={`v2-planner-pill-btn ${plannerState.entries.every((e) => !e.locked) ? "is-active" : ""}`}
                    onClick={() =>
                      updateState((prev) => ({
                        ...prev,
                        entries: prev.entries.map((e) => ({ ...e, locked: false })),
                      }))
                    }
                  >
                    {tLocale(locale, "board.economy.planner.unlockAllBtn", "Unlock All")}
                  </button>
                </div>
              </div>
            ) : null}

            <div className="v2-planner-entries-list">
              {displayRows.length === 0 ? (
                <p className="v2-muted" style={{ margin: "6px 0", fontSize: "var(--text-sm)" }}>
                  {tLocale(locale, "v2.ui.924ac22f", "No buildings in roster. Pick buildings above or load a preset.")}
                </p>
              ) : (
                displayRows.map((row) => {
                  const { entry, building, metrics } = row;
                  const bName = entityText(i18n, building, "name", building.key);
                  const bRoute = `/building/${encodeURIComponent(building.key)}`;
                  const seqBadge = dupBadges.get(entry.id);
                  const tpPct = Math.round((metrics.totalThroughputBonus || 0) * 100);
                  const groups = building.production_method_group_keys || [];
                  const selectedPmSet = new Set(entry.methodKeys || []);
                  const isAutoSub = Boolean(entry.isAutoSubsistence);

                  return (
                    <article
                      key={entry.id}
                      className={`v2-planner-entry-card ${entry.locked ? "is-locked" : ""} ${isAutoSub ? "is-auto-subsistence" : ""}`}
                    >
                      <div className="v2-planner-entry-top">
                        <a
                          className="v2-planner-entry-title"
                          href={buildHref(bRoute)}
                          onClick={(e) => handleEntityLinkClick(e, bRoute)}
                        >
                          <EconomyImg icon={buildingIconUrls(building, siteId)} />
                          <span>{bName}</span>
                          {seqBadge ? <span className="v2-tag">{seqBadge}</span> : null}
                          {isAutoSub ? (
                            <span className="v2-tag is-accent">
                              {tLocale(locale, "board.economy.planner.autoSubsistenceTag", "Auto Subsistence")}
                            </span>
                          ) : null}
                        </a>

                        {isAutoSub ? (
                          <strong className="tnum">Lv.{formatNumber(entry.level, locale, 1)}</strong>
                        ) : (
                          <div className="v2-planner-entry-controls">
                            <div className="v2-planner-level-stepper">
                              {([-5, -1] as const).map((delta) => (
                                <button
                                  key={delta}
                                  type="button"
                                  onClick={() =>
                                    updateState((prev) => ({
                                      ...prev,
                                      entries: prev.entries.map((item) =>
                                        item.id === entry.id
                                          ? {
                                              ...item,
                                              level: Math.max(
                                                0.01,
                                                Math.round((item.level + delta) * 100) / 100,
                                              ),
                                            }
                                          : item,
                                      ),
                                    }))
                                  }
                                >
                                  {delta}
                                </button>
                              ))}
                              <input
                                type="number"
                                min={0.01}
                                step={1}
                                value={entry.level}
                                aria-label={`${bName} ${tLocale(locale, "board.economy.planner.sortLevel", "Level")}`}
                                onChange={(e) => {
                                  const val = Math.max(0.01, Number(e.target.value) || 0.01);
                                  updateState((prev) => ({
                                    ...prev,
                                    entries: prev.entries.map((item) =>
                                      item.id === entry.id ? { ...item, level: val } : item,
                                    ),
                                  }));
                                }}
                              />
                              {([1, 5] as const).map((delta) => (
                                <button
                                  key={delta}
                                  type="button"
                                  onClick={() =>
                                    updateState((prev) => ({
                                      ...prev,
                                      entries: prev.entries.map((item) =>
                                        item.id === entry.id
                                          ? {
                                              ...item,
                                              level: Math.round((item.level + delta) * 100) / 100,
                                            }
                                          : item,
                                      ),
                                    }))
                                  }
                                >
                                  +{delta}
                                </button>
                              ))}
                            </div>

                            <button
                              type="button"
                              className="v2-icon-btn"
                              title={t("v2.planner.sendToOutputCalc", "Analyze in Output Calculator")}
                              aria-label={t("v2.planner.sendToOutputCalc", "Analyze in Output Calculator")}
                              onClick={() => {
                                const stateKey = plannerState.selectedStateKeys[0] || "";
                                const coveringComp = plannerState.companyThroughputConfigs.find((cfg) => {
                                  const cDef = companyByKey.get(cfg.companyKey);
                                  if (!cDef) return false;
                                  const covered = [
                                    ...(cDef.building_types || []),
                                    ...(cDef.extension_building_types || []),
                                  ].map((x) => (typeof x === "string" ? x : x?.key || ""));
                                  return covered.includes(entry.buildingKey) || cfg.selectedExtensions.includes(entry.buildingKey);
                                });
                                const matchingTechsForEntry = (plannerState.activeTechnologyKeys || []).filter((tk) => {
                                  const tech = technologyByKey.get(tk);
                                  if (!tech) return false;
                                  return engine.extractTechnologyEmployeeModifiers(tech).some(
                                    (mod) =>
                                      (mod.kind === "building_employee" && mod.target === entry.buildingKey) ||
                                      (mod.kind === "group_employee" &&
                                        engine.buildingBelongsToGroup(building, mod.target, buildingGroupByKey)),
                                  );
                                });
                                const params = engine.encodeOutputCalcStateToQuery(
                                  {
                                    scenarios: [
                                      {
                                        id: "out_1",
                                        buildingKey: entry.buildingKey,
                                        level: Math.max(1, Math.round(entry.level)),
                                        methodKeys: entry.methodKeys || [],
                                        localThroughput: entry.localThroughput || 0,
                                        localOutputBonus: entry.localOutputBonus || 0,
                                        localEmployeeBonus: entry.localEmployeeBonus || 0,
                                        economyOfScaleCap: plannerState.economyOfScaleCap ?? 20,
                                        activeDecrees: plannerState.activeDecrees || [],
                                        selectedStateKey: stateKey,
                                        companyKey: coveringComp?.companyKey || "",
                                        companyUseAutoBonus: coveringComp ? coveringComp.useAutoBonus : true,
                                        companyBonusPct: coveringComp ? coveringComp.bonusPct : null,
                                        companyOwnershipPct: coveringComp ? coveringComp.ownershipPct : 100,
                                        companyProsperityKeys: plannerState.companyProsperityKeys || [],
                                        activeTechnologyKeys: matchingTechsForEntry,
                                      },
                                    ],
                                    priceOffsets: computed.effectivePriceOffsets || {},
                                    globalThroughput: plannerState.globalThroughput || 0,
                                    globalOutputBonus: plannerState.globalOutputBonus || 0,
                                    globalEmployeeBonus: plannerState.globalEmployeeBonus || 0,
                                    avgWeeklyWage: plannerState.avgWeeklyWage || 0,
                                    decreeTier: plannerState.decreeTier || 20,
                                    countryRank: plannerState.countryRank || "great_power",
                                    prestigeRank: plannerState.prestigeRank || 1,
                                    activePrinciples: plannerState.activePrinciples || [],
                                    baselineIndex: 0,
                                    activeIndex: 0,
                                  },
                                  {
                                    buildingByKey,
                                    productionMethodGroupByKey: pmGroupByKey,
                                    productionMethodByKey: pmByKey,
                                  },
                                );
                                navigate("/building/output", { query: params });
                              }}
                            >
                              <LucideIcon name="calculator" size={14} />
                            </button>
                            <button
                              type="button"
                              className="v2-icon-btn"
                              title={tLocale(locale, "v2.ui.84f8e61e", "Duplicate row")}
                              aria-label={tLocale(locale, "v2.ui.6c090716", "Duplicate row")}
                              onClick={() =>
                                updateState((prev) => ({
                                  ...prev,
                                  entries: [
                                    ...prev.entries,
                                    {
                                      ...entry,
                                      id: `planner_${entry.buildingKey}_${seqRef.current++}`,
                                      methodKeys: entry.methodKeys.slice(),
                                    },
                                  ],
                                }))
                              }
                            >
                              <LucideIcon name="copy-plus" size={14} />
                            </button>
                            <button
                              type="button"
                              className={`v2-icon-btn ${entry.locked ? "is-active" : ""}`}
                              aria-pressed={entry.locked}
                              title={
                                tLocale(locale, "v2.ui.4ece9f9a", "Lock level during Leontief balancing")
                              }
                              aria-label={tLocale(locale, "v2.ui.37911124", "Lock level")}
                              onClick={() =>
                                updateState((prev) => ({
                                  ...prev,
                                  entries: prev.entries.map((item) =>
                                    item.id === entry.id ? { ...item, locked: !item.locked } : item,
                                  ),
                                }))
                              }
                            >
                              <LucideIcon name={entry.locked ? "lock" : "unlock"} size={14} />
                            </button>
                            <button
                              type="button"
                              className="v2-icon-btn"
                              aria-label={tLocale(locale, "ui.remove", "Remove")}
                              onClick={() =>
                                updateState((prev) => ({
                                  ...prev,
                                  entries: prev.entries.filter((item) => item.id !== entry.id),
                                }))
                              }
                            >
                              <LucideIcon name="x" size={14} />
                            </button>
                          </div>
                        )}
                      </div>

                      {!isAutoSub ? (
                        <div className="v2-planner-entry-mid">
                          <div className="v2-planner-pm-strip">
                            {groups.map((gk) => {
                              const g = pmGroupByKey.get(gk);
                              const opts = g?.production_method_keys || [];
                              const activeMk = opts.find((mk) => selectedPmSet.has(mk)) || opts[0];
                              const activePm = activeMk ? pmByKey.get(activeMk) : null;
                              const isOpen =
                                openPmKey?.entryId === entry.id && openPmKey?.groupKey === gk;
                              return (
                                <button
                                  key={gk}
                                  type="button"
                                  className={`v2-planner-pm-btn ${isOpen ? "is-open" : ""}`}
                                  aria-expanded={isOpen}
                                  onClick={() =>
                                    setOpenPmKey(isOpen ? null : { entryId: entry.id, groupKey: gk })
                                  }
                                >
                                  {activePm ? (
                                    <EconomyImg icon={productionMethodIconUrls(activePm, siteId)} />
                                  ) : null}
                                  <span>
                                    {entityText(i18n, activePm || { key: activeMk || gk }, "name", activeMk || gk)}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          <div className="v2-planner-entry-mods">
                            <label className="v2-planner-inline-num">
                              <span>{tLocale(locale, "v2.ui.d219c790", "TP%")}</span>
                              <input
                                type="number"
                                className="v2-planner-num-input is-sm"
                                min={-90}
                                max={500}
                                step={5}
                                value={entry.localThroughput}
                                onChange={(e) => {
                                  const val = Number(e.target.value) || 0;
                                  updateState((prev) => ({
                                    ...prev,
                                    entries: prev.entries.map((item) =>
                                      item.id === entry.id ? { ...item, localThroughput: val } : item,
                                    ),
                                  }));
                                }}
                              />
                            </label>
                            <label className="v2-planner-inline-num">
                              <span>{tLocale(locale, "v2.ui.7bc7a708", "Out%")}</span>
                              <input
                                type="number"
                                className="v2-planner-num-input is-sm"
                                min={-90}
                                max={500}
                                step={5}
                                value={entry.localOutputBonus}
                                onChange={(e) => {
                                  const val = Number(e.target.value) || 0;
                                  updateState((prev) => ({
                                    ...prev,
                                    entries: prev.entries.map((item) =>
                                      item.id === entry.id ? { ...item, localOutputBonus: val } : item,
                                    ),
                                  }));
                                }}
                              />
                            </label>
                            <label
                              className="v2-planner-inline-num"
                              title={tLocale(
                                locale,
                                "board.economy.planner.localEmployeeTip",
                                "Per-building employment modifier (%) — negative reduces workforce (floor -95%)",
                              )}
                            >
                              <span>{tLocale(locale, "board.economy.planner.localEmployeeLabel", "Emp%")}</span>
                              <SignedPercentInput
                                className="v2-planner-num-input is-sm"
                                value={entry.localEmployeeBonus ?? 0}
                                ariaLabel={`${bName} ${tLocale(locale, "board.economy.planner.localEmployeeLabel", "Emp%")}`}
                                title={tLocale(
                                  locale,
                                  "board.economy.planner.localEmployeeTip",
                                  "Per-building employment modifier (%) — negative reduces workforce (floor -95%)",
                                )}
                                onCommit={(val) =>
                                  updateState((prev) => ({
                                    ...prev,
                                    entries: prev.entries.map((item) =>
                                      item.id === entry.id ? { ...item, localEmployeeBonus: val } : item,
                                    ),
                                  }))
                                }
                              />
                            </label>
                          </div>

                          {/* PM Selection Drawer */}
                          {openPmKey?.entryId === entry.id && groups.includes(openPmKey.groupKey) ? (
                            <div className="v2-planner-pm-drawer">
                              <div className="v2-planner-panel-head">
                                <strong style={{ fontSize: "var(--text-xs)" }}>
                                  {entityText(
                                    i18n,
                                    pmGroupByKey.get(openPmKey.groupKey) || { key: openPmKey.groupKey },
                                    "name",
                                    openPmKey.groupKey,
                                  )}
                                </strong>
                                <button
                                  type="button"
                                  className="v2-icon-btn"
                                  aria-label={tLocale(locale, "ui.close", "Close")}
                                  onClick={() => setOpenPmKey(null)}
                                >
                                  <LucideIcon name="x" size={14} />
                                </button>
                              </div>
                              <div className="v2-planner-pm-options">
                                {(pmGroupByKey.get(openPmKey.groupKey)?.production_method_keys || []).map(
                                  (mk) => {
                                    const pm = pmByKey.get(mk);
                                    if (!pm) return null;
                                    const active = selectedPmSet.has(mk);
                                    const ioEffects = (pm.effects || []).filter(
                                      (eff) =>
                                        !eff.condition &&
                                        eff.scaling === "workforce_scaled" &&
                                        /^goods_(input|output)_[a-z0-9_]+_add$/.test(eff.key),
                                    );
                                    return (
                                      <button
                                        key={mk}
                                        type="button"
                                        className={`v2-planner-pm-option ${active ? "is-active" : ""}`}
                                        onClick={() => {
                                          updateState((prev) => ({
                                            ...prev,
                                            entries: prev.entries.map((item) => {
                                              if (item.id !== entry.id) return item;
                                              const nextMethods = groups
                                                .map((gk) => {
                                                  if (gk === openPmKey.groupKey) return mk;
                                                  const gOpts =
                                                    pmGroupByKey.get(gk)?.production_method_keys || [];
                                                  return (
                                                    gOpts.find((x) => item.methodKeys.includes(x)) ||
                                                    gOpts[0] ||
                                                    ""
                                                  );
                                                })
                                                .filter(Boolean);
                                              return { ...item, methodKeys: nextMethods };
                                            }),
                                          }));
                                          setOpenPmKey(null);
                                          setSolvePreview(null);
                                        }}
                                      >
                                        <EconomyImg icon={productionMethodIconUrls(pm, siteId)} />
                                        <span className="v2-planner-pm-option-copy">
                                          <strong>{entityText(i18n, pm, "name", mk)}</strong>
                                          {ioEffects.length > 0 ? (
                                            <span className="v2-planner-pm-goods">
                                              {ioEffects.map((eff) => {
                                                const isIn = eff.key.startsWith("goods_input_");
                                                const gk = eff.key
                                                  .replace(/^goods_(input|output)_/, "")
                                                  .replace(/_add$/, "");
                                                return (
                                                  <span key={eff.key} className={isIn ? "is-in" : "is-out"}>
                                                    {isIn ? "-" : "+"}
                                                    {formatNumber(Number(eff.value) || 0, locale, 1)}{" "}
                                                    {entityText(
                                                      i18n,
                                                      goodByKey.get(gk) || { key: gk },
                                                      "name",
                                                      gk,
                                                    )}
                                                  </span>
                                                );
                                              })}
                                            </span>
                                          ) : null}
                                        </span>
                                      </button>
                                    );
                                  },
                                )}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      ) : null}

                      {/* Entry Metrics */}
                      <div className="v2-planner-entry-metrics">
                        {metrics.pureConsumptionWeeklyExpense > 0 ? (
                          <span className="v2-planner-metric-chip is-warn">
                            {tLocale(locale, "v2.ui.588f5100", "Gov Cost")} £
                            {formatPlannerCompactMoney(metrics.pureConsumptionWeeklyExpense, locale)}
                          </span>
                        ) : (
                          <span className="v2-planner-metric-chip">
                            GDP £{formatPlannerCompactMoney(metrics.annualGdp, locale)}
                          </span>
                        )}
                        <span className="v2-planner-metric-chip">
                          {tLocale(locale, "v2.ui.c9c61c7b", "Prod.")}{" "}
                          {metrics.productivity !== null
                            ? `£${formatNumber(metrics.productivity, locale, 1)}`
                            : "—"}
                        </span>
                        <span className="v2-planner-metric-chip">
                          {formatPlannerCompactMoney(metrics.totalEmployment, locale)}
                          {tLocale(locale, "v2.ui.5855568e", " emp")}
                        </span>
                        {metrics.totalEmployeeBonus !== 0 ? (() => {
                          const empSources: string[] = [];
                          if (metrics.stateTraitEmployeeBonus) {
                            empSources.push(
                              `${tLocale(locale, "board.economy.planner.empSourceTrait", "State Trait")} ${formatPlannerSigned(metrics.stateTraitEmployeeBonus * 100, locale, 1)}%`,
                            );
                          }
                          if (metrics.companyProsperityEmployeeBonus) {
                            empSources.push(
                              `${tLocale(locale, "board.economy.planner.empSourceProsperity", "Prosperity")} ${formatPlannerSigned(metrics.companyProsperityEmployeeBonus * 100, locale, 1)}%`,
                            );
                          }
                          if (metrics.technologyEmployeeBonus) {
                            empSources.push(
                              `${tLocale(locale, "board.economy.planner.empSourceTech", "Technology")} ${formatPlannerSigned(metrics.technologyEmployeeBonus * 100, locale, 1)}%`,
                            );
                          }
                          if (metrics.globalEmployeeBonus) {
                            empSources.push(
                              `${tLocale(locale, "board.economy.planner.empSourceGlobal", "Global")} ${formatPlannerSigned(metrics.globalEmployeeBonus * 100, locale, 1)}%`,
                            );
                          }
                          if (metrics.localEmployeeBonus) {
                            empSources.push(
                              `${tLocale(locale, "board.economy.planner.empSourceLocal", "Building")} ${formatPlannerSigned(metrics.localEmployeeBonus * 100, locale, 1)}%`,
                            );
                          }
                          const empPctText = `${formatPlannerSigned(metrics.totalEmployeeBonus * 100, locale, 1)}%`;
                          const empMultText = formatNumber(metrics.employmentMultiplier, locale, 2);
                          const empBreakdown = empSources.join(" + ");
                          return (
                            <span
                              className={`v2-planner-metric-chip ${metrics.totalEmployeeBonus < 0 ? "is-emp" : "is-emp-inc"}`}
                              title={
                                empBreakdown
                                  ? `${tLocale(locale, "board.economy.planner.empBreakdownPrefix", "Employment Modifiers")}: ${empBreakdown}`
                                  : undefined
                              }
                            >
                              {tLocale(locale, "board.economy.planner.empMultChip", "Emp {pct} (×{mult})", {
                                pct: empPctText,
                                mult: empMultText,
                              })}
                              {empBreakdown ? <em className="v2-planner-emp-src-inline"> · {empBreakdown}</em> : null}
                            </span>
                          );
                        })() : null}
                        <span className="v2-planner-metric-chip">
                          {tLocale(locale, "v2.ui.6d90ea73", "CP")} {formatNumber(metrics.constructionPoints, locale, 0)}
                        </span>
                        <span className="v2-planner-metric-chip is-muted">
                          {tLocale(locale, "v2.ui.68f7c125", "TP")} {tpPct > 0 ? `+${tpPct}%` : `${tpPct}%`}
                          {metrics.supportsScale && metrics.scaleBonus > 0
                            ? ` · ${tLocale(locale, "v2.ui.ba96c7e2", "EoS")} +${formatNumber(metrics.scaleBonus * 100, locale, 0)}%`
                            : ""}
                        </span>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>

          {/* State Region Binding & Constraints */}
          <details className="v2-planner-fold" open={plannerState.selectedStateKeys.length > 0 ? true : undefined}>
            <summary>
              <strong>
                {tLocale(locale, "v2.ui.e2dbf9ca", "State Region Constraints & Resources")}
                {computed.selectedRegions.length > 0
                  ? ` (${computed.selectedRegions.length})`
                  : ""}
              </strong>
              <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                {computed.stateCheck
                  ? computed.stateCheck.hasViolation
                    ? tLocale(locale, "v2.ui.bdc5f329", "Constraint violation detected")
                    : tLocale(locale, "v2.ui.c07c654d", "All state checks within capacity")
                  : tLocale(locale, "v2.ui.2dde8d1d", "Optional: bind 1 or more states")}
              </span>
            </summary>

            <div className="v2-planner-fold-body">
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <input
                  type="search"
                  className="v2-input"
                  style={{ flex: "1 1 200px", minWidth: 0 }}
                  value={stateSearch}
                  placeholder={
                    tLocale(locale, "v2.ui.8f1b008d", "Search state region or country (e.g. Silesia, PRU)…")
                  }
                  onChange={(e) => setStateSearch(e.target.value)}
                />
                {manifest.modules.showMap ? (
                  <button
                    type="button"
                    className="v2-planner-pill-btn is-active"
                    onClick={() => setMapPickerOpen(true)}
                  >
                    <LucideIcon name="map" size={13} />
                    <span>{tLocale(locale, "v2.ui.4daecfe6", "Pick on Map")}</span>
                  </button>
                ) : null}
                {plannerState.selectedStateKeys.length > 0 ? (
                  <button
                    type="button"
                    className="v2-planner-pill-btn"
                    onClick={() =>
                      updateState((prev) => ({ ...prev, selectedStateKeys: [], includeAutoSubsistence: false }))
                    }
                  >
                    {tLocale(locale, "board.economy.planner.clearStates", "Clear States")}
                  </button>
                ) : null}
              </div>

              {stateCandidates.countries.length > 0 || stateCandidates.states.length > 0 ? (
                <div className="v2-planner-cand-list">
                  {stateCandidates.countries.map((c) => (
                    <button
                      key={c.tag}
                      type="button"
                      className="v2-planner-cand-btn"
                      onClick={() => handleBindCountryStates(c.tag)}
                    >
                      <span className="v2-tag">{c.tag}</span>
                      <span>
                        {tLocale(locale, "v2.ui.6494e30a", "Add {v0} ({v1} states)", { v0: entityText(i18n, c, "name", c.tag), v1: startingStateCountByTag.get(c.tag) || 0 })}
                      </span>
                    </button>
                  ))}
                  {stateCandidates.states.map((sr) => (
                    <button
                      key={sr.key}
                      type="button"
                      className="v2-planner-cand-btn"
                      onClick={() => {
                        updateState((prev) => ({
                          ...prev,
                          selectedStateKeys: [...new Set([...prev.selectedStateKeys, sr.key])],
                        }));
                        setStateSearch("");
                      }}
                    >
                      <span>{entityText(i18n, sr, "name", sr.key)}</span>
                      <small>
                        {tLocale(locale, "v2.ui.d4fcd397", "Pop")} {formatPlannerCompactMoney(sr.starting_population || 0, locale)} ·{" "}
                        {tLocale(locale, "v2.ui.7556be19", "Arable")} {sr.arable_land || 0}
                      </small>
                    </button>
                  ))}
                </div>
              ) : null}

              {computed.selectedRegions.length > 0 ? (
                <div className="v2-planner-state-chips">
                  {computed.selectedRegions.map((sr) => (
                    <span key={sr.key} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <EntityPill
                        label={entityText(i18n, sr, "name", sr.key)}
                        colorGroup={2}
                        iconSrc="/assets/concept-icons/state.png"
                        href={buildHref(`/state-region/${encodeURIComponent(sr.key)}`)}
                        onClick={() => navigate(`/state-region/${encodeURIComponent(sr.key)}`)}
                      />
                      <button
                        type="button"
                        className="v2-icon-btn"
                        aria-label={tLocale(locale, "v2.ui.2d41a2cf", "Remove state")}
                        onClick={() =>
                          updateState((prev) => ({
                            ...prev,
                            selectedStateKeys: prev.selectedStateKeys.filter((k) => k !== sr.key),
                          }))
                        }
                      >
                        <LucideIcon name="x" size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}

              {computed.stateCheck ? (
                <div className="v2-planner-bar-list">
                  {/* Population */}
                  <div className="v2-planner-bar-row">
                    <div className="v2-planner-bar-meta">
                      <span>
                        {tLocale(locale, "v2.ui.83804334", "Employment / Population (25% cap ~{v0})", { v0: formatPlannerCompactMoney(computed.stateCheck.estimatedWorkforceCap, locale) })}
                      </span>
                      <strong>
                        {formatPlannerCompactMoney(computed.stateCheck.totalEmployment, locale)} /{" "}
                        {formatPlannerCompactMoney(computed.stateCheck.population, locale)}
                      </strong>
                    </div>
                    <div className="v2-planner-bar-track">
                      <span
                        className={`v2-planner-bar-fill is-${computed.stateCheck.populationStatus}`}
                        style={{
                          width: `${Math.min(
                            100,
                            computed.stateCheck.population > 0
                              ? (computed.stateCheck.totalEmployment / computed.stateCheck.population) * 100
                              : 100,
                          ).toFixed(1)}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Arable land */}
                  <div className="v2-planner-bar-row">
                    <div className="v2-planner-bar-meta">
                      <span>{tLocale(locale, "v2.ui.61809873", "Arable Land Used")}</span>
                      <strong>
                        {formatNumber(computed.stateCheck.arableUsed, locale, 1)} /{" "}
                        {formatNumber(computed.stateCheck.arableLand, locale, 0)}
                      </strong>
                    </div>
                    <div className="v2-planner-bar-track">
                      <span
                        className={`v2-planner-bar-fill is-${computed.stateCheck.arableStatus}`}
                        style={{
                          width: `${Math.min(
                            100,
                            computed.stateCheck.arableLand > 0
                              ? (computed.stateCheck.arableUsed / computed.stateCheck.arableLand) * 100
                              : computed.stateCheck.arableUsed > 0
                                ? 100
                                : 0,
                          ).toFixed(1)}%`,
                        }}
                      />
                    </div>
                  </div>

                  {computed.stateCheck.arableUnsupported.length > 0 ? (
                    <p className="v2-planner-solve-warn">
                      {tLocale(locale, "v2.ui.11ca7e4a", "Unsupported agriculture in selected states: ")}
                      {computed.stateCheck.arableUnsupported
                        .map((k) => entityText(i18n, buildingByKey.get(k) || { key: k }, "name", k))
                        .join(tLocale(locale, "ui.listSeparator", ", "))}
                    </p>
                  ) : null}

                  {/* Unavailable resource warnings */}
                  {computed.stateCheck.resourceChecks
                    .filter((rc) => rc.status === "unavailable")
                    .map((rc) => {
                      const b = buildingByKey.get(rc.buildingKey);
                      return (
                        <div key={rc.buildingKey} className="v2-planner-bar-row">
                          <div className="v2-planner-bar-meta">
                            <span className="v2-planner-bar-name">
                              {b ? <EconomyImg icon={buildingIconUrls(b, siteId)} /> : null}
                              <span>{entityText(i18n, b || { key: rc.buildingKey }, "name", rc.buildingKey)}</span>
                            </span>
                            <strong style={{ color: "var(--vic-negative)" }}>
                              {formatNumber(rc.used, locale, 1)} / 0 · {tLocale(locale, "board.economy.planner.statusUnavailable", "Unavailable")}
                            </strong>
                          </div>
                          <div className="v2-planner-bar-track">
                            <span className="v2-planner-bar-fill is-unavailable" style={{ width: "100%" }} />
                          </div>
                        </div>
                      );
                    })}

                  {/* Available state resources */}
                  {computed.stateCheck.availableResources.map((res) => {
                    const b = buildingByKey.get(res.buildingKey);
                    const pct = res.limit > 0 ? (res.used / res.limit) * 100 : 0;
                    return (
                      <div key={res.buildingKey} className="v2-planner-state-res-row">
                        <div className="v2-planner-state-res-main">
                          <div className="v2-planner-bar-meta">
                            <span className="v2-planner-bar-name">
                              {b ? <EconomyImg icon={buildingIconUrls(b, siteId)} /> : null}
                              <span>
                                {entityText(i18n, b || { key: res.buildingKey }, "name", res.buildingKey)}
                              </span>
                              {res.isDiscoverable ? (
                                <span className="v2-tag">{tLocale(locale, "board.economy.planner.discoverableTag", "Discoverable")}</span>
                              ) : null}
                            </span>
                            <strong>
                              {formatNumber(res.used, locale, 1)} / {res.limit}
                            </strong>
                          </div>
                          <div className="v2-planner-bar-track">
                            <span
                              className={`v2-planner-bar-fill is-${res.status}`}
                              style={{ width: `${Math.min(100, Math.max(res.used > 0 ? 2 : 0, pct)).toFixed(1)}%` }}
                            />
                          </div>
                        </div>
                        <div className="v2-planner-state-res-actions">
                          <button
                            type="button"
                            className="v2-planner-pill-btn"
                            onClick={() => handleAddBuilding(res.buildingKey, 1)}
                          >
                            +1
                          </button>
                          {res.remaining > 0 ? (
                            <button
                              type="button"
                              className="v2-planner-pill-btn"
                              onClick={() => handleFillResourceCap(res.buildingKey, res.limit)}
                            >
                              {tLocale(locale, "v2.ui.c5c2536b", "Fill")}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}

                  {/* Arable quick-add */}
                  {computed.stateCheck.availableArableBuildings.length > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
                      <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                        {tLocale(locale, "v2.ui.d1733c49", "Buildable Agriculture ({v0} free arable)", { v0: formatNumber(Math.max(0, computed.stateCheck.arableLand - computed.stateCheck.arableUsed), locale, 1) })}
                      </span>
                      <div className="v2-planner-arable-grid">
                        {computed.stateCheck.availableArableBuildings
                          .map((bk) => buildingByKey.get(bk))
                          .filter(
                            (b): b is BuildingRecord =>
                              Boolean(b) &&
                              !engine.SUBSISTENCE_BUILDING_GROUPS.has(b?.building_group?.key || ""),
                          )
                          .map((b) => (
                            <button
                              key={b.key}
                              type="button"
                              className="v2-planner-cand-btn"
                              onClick={() => handleAddBuilding(b.key, 1)}
                            >
                              <EconomyImg icon={buildingIconUrls(b, siteId)} />
                              <span>{entityText(i18n, b, "name", b.key)}</span>
                              <small>+1</small>
                            </button>
                          ))}
                      </div>
                    </div>
                  ) : null}

                  {/* State traits toggle */}
                  {computed.stateCheck.traits.length > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
                      <div className="v2-planner-pill-row">
                        <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                          {tLocale(locale, "v2.ui.045bb5b6", "State Traits:")}
                        </span>
                        {computed.stateCheck.traits.map((tr) => {
                          const modSummary = (tr.modifiers || [])
                            .map((m) => entityText(i18n, m, "summary", ""))
                            .filter(Boolean)
                            .join(tLocale(locale, "board.culture.incorporation.summarySeparator", "; "));
                          return (
                            <span key={tr.key} title={modSummary || undefined}>
                              <EntityPill
                                label={entityText(i18n, tr, "name", tr.key)}
                                colorGroup={2}
                                interactive={false}
                              />
                            </span>
                          );
                        })}
                      </div>
                      <label className="v2-planner-check-inline">
                        <input
                          type="checkbox"
                          checked={traitsApplied}
                          onChange={(e) =>
                            updateState((prev) => ({
                              ...prev,
                              applyStateTraitsMode: e.target.checked ? "on" : "off",
                            }))
                          }
                        />
                        <span>
                          {tLocale(locale, "v2.ui.1ddc66da", "Apply State Trait modifiers to throughput/output/infrastructure (auto-enabled for single state)")}
                        </span>
                      </label>
                    </div>
                  ) : null}

                  {/* Auto subsistence breakdown & toggle */}
                  {computed.autoSubsistence && computed.autoSubsistence.arableLand > 0 ? (
                    <div
                      style={{
                        marginTop: 6,
                        padding: "10px 12px",
                        borderRadius: 7,
                        border: "1px dashed var(--pl-border)",
                        background: "var(--pl-bg)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      <div className="v2-planner-panel-head">
                        <strong style={{ fontSize: "var(--text-xs)" }}>
                          {tLocale(locale, "v2.ui.72952846", "Free Arable Subsistence Estimate")}
                        </strong>
                        <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
                          {tLocale(locale, "v2.ui.b3b36559", "Free {v0} / {v1}", { v0: formatNumber(computed.autoSubsistence.arableFree, locale, 1), v1: formatNumber(computed.autoSubsistence.arableLand, locale, 0) })}
                        </span>
                      </div>
                      {computed.autoSubsistence.summary?.goodsBalance?.some((g) => g.output > 1e-4) ? (
                        <div className="v2-planner-pill-row">
                          {computed.autoSubsistence.summary.goodsBalance
                            .filter((g) => g.output > 1e-4)
                            .map((g) => (
                              <span key={g.goodKey} className="v2-planner-metric-chip is-muted">
                                {entityText(i18n, goodByKey.get(g.goodKey) || { key: g.goodKey }, "name", g.goodKey)}{" "}
                                +{formatNumber(g.output, locale, 1)}
                              </span>
                            ))}
                        </div>
                      ) : null}
                      <label className="v2-planner-check-inline">
                        <input
                          type="checkbox"
                          checked={plannerState.includeAutoSubsistence}
                          onChange={(e) =>
                            updateState((prev) => ({
                              ...prev,
                              includeAutoSubsistence: e.target.checked,
                            }))
                          }
                        />
                        <span>
                          {tLocale(locale, "v2.ui.98c395a1", "Include auto subsistence output from {v0} free arable land", { v0: formatNumber(computed.autoSubsistence.arableFree, locale, 1) })}
                        </span>
                      </label>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </details>
        </div>

        {/* RIGHT COLUMN (Sticky): Goods Balance & Leontief, Efficiency Ranking, Pops, Byproducts, Advanced Sim */}
        <div className="v2-planner-right-col" ref={rightColRef}>
          {/* Goods Balance & Leontief Upstream Balancing */}
          <section className="v2-planner-panel">
            <div className="v2-planner-panel-head">
              <div>
                <h2>{tLocale(locale, "board.economy.planner.goodsBalanceTitle", "Net Goods Balance")}</h2>
                <span className="v2-planner-panel-sub">
                  {deficitCount > 0
                    ? tLocale(locale, "v2.ui.b0cf2c2e", "{v0} goods in deficit", { v0: deficitCount })
                    : tLocale(locale, "v2.ui.16bc2c48", "All goods balanced with zero deficit")}
                </span>
              </div>
              <div className="v2-planner-pill-row">
                {undoSnapshot ? (
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={() => {
                      updateState((prev) => ({ ...prev, entries: cloneEntries(undoSnapshot) }));
                      setUndoSnapshot(null);
                      setSolvePreview(null);
                    }}
                  >
                    {tLocale(locale, "v2.ui.f3b32909", "Undo")}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="v2-btn is-primary is-sm"
                  disabled={plannerState.entries.length === 0}
                  onClick={handleSolveLeontief}
                >
                  <LucideIcon name="scale" size={14} />
                  <span>
                    {tLocale(locale, "v2.ui.70e7217d", "Auto-Balance Upstream")}
                    {deficitCount > 0 ? ` (${deficitCount})` : ""}
                  </span>
                </button>
                {goodsRows.length > 0 ? (
                  <button
                    type="button"
                    className="v2-wide-expand-btn"
                    title={t("v2.dialog.expandTable", "View full table in wide dialog")}
                    onClick={() => setGoodsTableModalOpen(true)}
                  >
                    <LucideIcon name="maximize-2" size={13} />
                    <span>{t("v2.dialog.expandView", "Wide View")}</span>
                  </button>
                ) : null}
              </div>
            </div>

            {/* Leontief Preview */}
            {solvePreview ? (
              <div
                className={`v2-planner-solve-preview ${solvePreview.alreadyBalanced ? "is-balanced" : ""}`}
              >
                <div className="v2-planner-panel-head">
                  <strong style={{ fontSize: "var(--text-sm)" }}>
                    {solvePreview.alreadyBalanced
                      ? tLocale(locale, "v2.ui.5f92b5d2", "Supply chain is already self-balanced")
                      : tLocale(locale, "v2.ui.f1e30359", "Leontief I/O Solution ({v0} iterations)", { v0: solvePreview.iterations })}
                  </strong>
                  <button
                    type="button"
                    className="v2-icon-btn"
                    aria-label={tLocale(locale, "v2.ui.900510da", "Dismiss")}
                    onClick={() => setSolvePreview(null)}
                  >
                    <LucideIcon name="x" size={14} />
                  </button>
                </div>

                {solvePreview.additions.length > 0 ? (
                  <div className="v2-planner-solve-list">
                    {solvePreview.additions.map((add) => (
                      <div key={`${add.buildingKey}:${add.varKey || ""}`} className="v2-planner-solve-item">
                        <EconomyImg icon={buildingIconUrls(add.building, siteId)} />
                        <div style={{ minWidth: 0 }}>
                          <div>
                            <strong>{entityText(i18n, add.building, "name", add.buildingKey)}</strong>
                            {add.availableInStates === false ? (
                              <span className="v2-tag" style={{ marginLeft: 6 }}>
                                {tLocale(locale, "v2.ui.59de5d6f", "Not buildable in bound state")}
                              </span>
                            ) : null}
                          </div>
                          <div className="v2-muted tnum">
                            {tLocale(locale, "v2.ui.9b986b10", "For {v0} · Now {v1} → +{v2} (exact +{v3})", { v0: add.reasonGoods.map((gk) => entityText(i18n, goodByKey.get(gk) || { key: gk }, "name", gk)).join(", "), v1: formatNumber(add.currentLevel, locale, 1), v2: add.roundedDelta, v3: formatNumber(add.exactDelta, locale, 2), v4: add.reasonGoods.map((gk) => entityText(i18n, goodByKey.get(gk) || { key: gk }, "name", gk)).join("、") })}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}

                {solvePreview.warnings.length > 0 ? (
                  <p className="v2-planner-solve-warn">{solvePreview.warnings.join(" ")}</p>
                ) : null}
                {solvePreview.unresolvedDeficits.length > 0 ? (
                  <p className="v2-planner-solve-warn">
                    {tLocale(locale, "v2.ui.609337db", "Unresolved: ")}
                    {solvePreview.unresolvedDeficits
                      .map(
                        (d) =>
                          `${entityText(i18n, goodByKey.get(d.goodKey) || { key: d.goodKey }, "name", d.goodKey)} (${formatNumber(d.deficit, locale, 1)})`,
                      )
                      .join(tLocale(locale, "ui.listSeparator", ", "))}
                  </p>
                ) : null}

                {solvePreview.additions.length > 0 ? (
                  <div className="v2-planner-pill-row">
                    <button
                      type="button"
                      className="v2-btn is-primary is-sm"
                      onClick={() => handleApplySolve(true)}
                    >
                      {tLocale(locale, "v2.ui.4838c285", "Apply Rounded (Recommended)")}
                    </button>
                    <button
                      type="button"
                      className="v2-btn is-sm"
                      onClick={() => handleApplySolve(false)}
                    >
                      {tLocale(locale, "v2.ui.dcfe143f", "Apply Exact")}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Goods Filter Tabs */}
            <div className="v2-planner-pill-row">
              {(
                [
                  ["all", tLocale(locale, "v2.ui.59a7c3d1", "All ({v0})", { v0: goodsRows.length })],
                  ["deficit", tLocale(locale, "v2.ui.3b862a44", "Deficit ({v0})", { v0: deficitCount })],
                  ["surplus", tLocale(locale, "v2.ui.920785b6", "Surplus ({v0})", { v0: surplusCount })],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`v2-planner-pill-btn ${goodsFilter === key ? "is-active" : ""}`}
                  onClick={() => setGoodsFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Producer route overrides */}
            {routeOptions.length > 0 ? (
              <details className="v2-planner-fold">
                <summary>
                  <span>
                    {tLocale(locale, "v2.ui.3706033c", "Multi-Producer Route Overrides ({v0})", { v0: routeOptions.length })}
                  </span>
                </summary>
                <div className="v2-planner-fold-body" style={{ gap: 8 }}>
                  {routeOptions.map(([gk, list]) => {
                    const currentVal = plannerState.producerOverrides[gk] || list[0].routeId;
                    return (
                      <label
                        key={gk}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          fontSize: "var(--text-xs)",
                        }}
                      >
                        <span className="v2-planner-bar-name">
                          <EconomyImg icon={goodIconUrls(goodByKey.get(gk) || { key: gk }, siteId)} />
                          <span>{entityText(i18n, goodByKey.get(gk) || { key: gk }, "name", gk)}</span>
                        </span>
                        <select
                          className="v2-planner-select"
                          style={{ height: 30, fontSize: "var(--text-xs)" }}
                          value={currentVal}
                          onChange={(e) =>
                            updateState((prev) => ({
                              ...prev,
                              producerOverrides: {
                                ...prev.producerOverrides,
                                [gk]: e.target.value,
                              },
                            }))
                          }
                        >
                          {list.map((opt) => {
                            const pmObj = opt.switchedMethodKey ? pmByKey.get(opt.switchedMethodKey) : null;
                            const pmSuffix = pmObj
                              ? ` · ${entityText(i18n, pmObj, "name", opt.switchedMethodKey)}`
                              : "";
                            return (
                              <option key={opt.routeId} value={opt.routeId}>
                                {entityText(i18n, opt.building, "name", opt.buildingKey)}
                                {pmSuffix} (+{formatNumber(opt.netPerLevel, locale, 1)})
                              </option>
                            );
                          })}
                        </select>
                      </label>
                    );
                  })}
                </div>
              </details>
            ) : null}

            {/* Goods Table */}
            {filteredGoodsRows.length > 0 ? (() => {
              const showActionCol = filteredGoodsRows.some(
                (r) =>
                  r.net < -1e-6 &&
                  !engine.NON_BALANCED_GOODS.has(r.goodKey) &&
                  (producerCatalog.get(r.goodKey) || []).length > 0,
              );
              return (
              <div className="v2-planner-table-wrap">
                <table className="v2-planner-table">
                  <thead>
                    <tr>
                      <th>{tLocale(locale, "board.economy.outputCalc.goodCol", "Good")}</th>
                      <th>{tLocale(locale, "board.economy.planner.colInput", "Input")}</th>
                      <th>{tLocale(locale, "board.economy.planner.colOutput", "Output")}</th>
                      <th>{tLocale(locale, "board.economy.planner.colNet", "Net")}</th>
                      <th>{tLocale(locale, "v2.ui.5d1571fd", "Weekly £")}</th>
                      {showActionCol ? <th>{tLocale(locale, "v2.ui.c3ce74b0", "Action")}</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredGoodsRows.map((r) => {
                      const gRoute = `/goods/${encodeURIComponent(r.goodKey)}`;
                      const netClass =
                        r.net < -1e-6 ? "is-deficit" : r.net > 1e-6 ? "is-surplus" : "";
                      const isNonBalanced = engine.NON_BALANCED_GOODS.has(r.goodKey);
                      const effPriceOff = Number(computed.effectivePriceOffsets[r.goodKey] || 0);
                      const canTopUp =
                        r.net < -1e-6 &&
                        !isNonBalanced &&
                        (producerCatalog.get(r.goodKey) || []).length > 0;
                      return (
                        <tr key={r.goodKey}>
                          <td>
                            <a
                              className="v2-planner-good-link"
                              href={buildHref(gRoute)}
                              onClick={(e) => handleEntityLinkClick(e, gRoute)}
                            >
                              <EconomyImg icon={goodIconUrls(r.good || { key: r.goodKey }, siteId)} />
                              <span>{entityText(i18n, r.good || { key: r.goodKey }, "name", r.goodKey)}</span>
                            </a>
                            {r.isLocal ? (
                              <span className="v2-tag" style={{ marginLeft: 5 }}>
                                {tLocale(locale, "board.economy.planner.localGoodTag", "Local")}
                              </span>
                            ) : null}
                            {effPriceOff !== 0 ? (
                              <span
                                className={`v2-tag tnum ${effPriceOff > 0 ? "v2-delta-neg" : "v2-delta-pos"}`}
                                style={{ marginLeft: 5, fontSize: "12px" }}
                                title={`£${formatNumber(r.effectivePrice, locale, 1)}`}
                              >
                                {effPriceOff > 0 ? `+${effPriceOff}%` : `${effPriceOff}%`}
                              </span>
                            ) : null}
                          </td>
                          <td>{formatNumber(r.input, locale, 1)}</td>
                          <td>{formatNumber(r.output, locale, 1)}</td>
                          <td className={`v2-planner-net-cell ${netClass}`}>
                            {formatPlannerSigned(r.net, locale, 1)}
                          </td>
                          <td>£{formatPlannerSigned(r.netValue, locale, 0)}</td>
                          {showActionCol ? (
                            <td>
                              {canTopUp ? (
                                <button
                                  type="button"
                                  className="v2-planner-pill-btn"
                                  style={{ height: 24, padding: "0 7px" }}
                                  onClick={() => handleTopUpGood(r.goodKey, -r.net)}
                                >
                                  {tLocale(locale, "v2.ui.b6cf4693", "Top Up")}
                                </button>
                              ) : null}
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              );
            })() : (
              <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                {tLocale(locale, "v2.ui.9e92ff24", "No goods under current filter.")}
              </p>
            )}
            <WideDialog
              open={goodsTableModalOpen}
              onClose={() => setGoodsTableModalOpen(false)}
              title={tLocale(locale, "board.economy.planner.goodsBalanceTitle", "Net Goods Balance")}
              subtitle={
                deficitCount > 0
                  ? tLocale(locale, "v2.ui.b0cf2c2e", "{v0} goods in deficit", { v0: deficitCount })
                  : tLocale(locale, "v2.ui.16bc2c48", "All goods balanced with zero deficit")
              }
              icon="table-2"
              maxWidth={1180}
              headerActions={
                <div className="v2-planner-pill-row">
                  {(
                    [
                      ["all", tLocale(locale, "v2.ui.59a7c3d1", "All ({v0})", { v0: goodsRows.length })],
                      ["deficit", tLocale(locale, "v2.ui.3b862a44", "Deficit ({v0})", { v0: deficitCount })],
                      ["surplus", tLocale(locale, "v2.ui.920785b6", "Surplus ({v0})", { v0: surplusCount })],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`v2-planner-pill-btn ${goodsFilter === key ? "is-active" : ""}`}
                      onClick={() => setGoodsFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              }
            >
              {filteredGoodsRows.length > 0 ? (
                <div className="v2-planner-table-wrap">
                  <table className="v2-planner-table">
                    <thead>
                      <tr>
                        <th>{tLocale(locale, "board.economy.outputCalc.goodCol", "Good")}</th>
                        <th>{tLocale(locale, "board.economy.planner.colInput", "Input")}</th>
                        <th>{tLocale(locale, "board.economy.planner.colOutput", "Output")}</th>
                        <th>{tLocale(locale, "board.economy.planner.colNet", "Net")}</th>
                        <th>{tLocale(locale, "v2.ui.5d1571fd", "Weekly £")}</th>
                        <th>{tLocale(locale, "v2.ui.c3ce74b0", "Action")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredGoodsRows.map((r) => {
                        const gRoute = `/goods/${encodeURIComponent(r.goodKey)}`;
                        const netClass =
                          r.net < -1e-6 ? "is-deficit" : r.net > 1e-6 ? "is-surplus" : "";
                        const isNonBalanced = engine.NON_BALANCED_GOODS.has(r.goodKey);
                        const canTopUp =
                          r.net < -1e-6 &&
                          !isNonBalanced &&
                          (producerCatalog.get(r.goodKey) || []).length > 0;
                        return (
                          <tr key={r.goodKey}>
                            <td>
                              <a
                                className="v2-planner-good-link"
                                href={buildHref(gRoute)}
                                onClick={(e) => {
                                  setGoodsTableModalOpen(false);
                                  handleEntityLinkClick(e, gRoute);
                                }}
                              >
                                <EconomyImg icon={goodIconUrls(r.good || { key: r.goodKey }, siteId)} />
                                <span>{entityText(i18n, r.good || { key: r.goodKey }, "name", r.goodKey)}</span>
                              </a>
                              {r.isLocal ? (
                                <span className="v2-tag" style={{ marginLeft: 5 }}>
                                  {tLocale(locale, "board.economy.planner.localGoodTag", "Local")}
                                </span>
                              ) : null}
                            </td>
                            <td>{formatNumber(r.input, locale, 1)}</td>
                            <td>{formatNumber(r.output, locale, 1)}</td>
                            <td className={`v2-planner-net-cell ${netClass}`}>
                              {formatPlannerSigned(r.net, locale, 1)}
                            </td>
                            <td>£{formatPlannerSigned(r.netValue, locale, 0)}</td>
                            <td>
                              {canTopUp ? (
                                <button
                                  type="button"
                                  className="v2-planner-pill-btn"
                                  style={{ height: 24, padding: "0 7px" }}
                                  onClick={() => handleTopUpGood(r.goodKey, -r.net)}
                                >
                                  {tLocale(locale, "v2.ui.b6cf4693", "Top Up")}
                                </button>
                              ) : (
                                "—"
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                  {tLocale(locale, "v2.ui.9e92ff24", "No goods under current filter.")}
                </p>
              )}
            </WideDialog>
          </section>

          {/* Efficiency & GDP Contribution Ranking */}
          <section className="v2-planner-panel">
            <div className="v2-planner-panel-head">
              <h3>{tLocale(locale, "v2.ui.3ad26522", "Efficiency & GDP Contribution")}</h3>
            </div>
            <div className="v2-planner-pill-row">
              {(
                [
                  ["gdp", tLocale(locale, "board.economy.planner.rankByGdp", "Annual GDP")],
                  ["gdpPer100Cp", tLocale(locale, "board.economy.planner.rankByCp", "GDP / 100 CP")],
                  ["productivity", tLocale(locale, "board.economy.planner.rankByProd", "Productivity")],
                  ["employment", tLocale(locale, "v2.ui.dbf6e7da", "Employment")],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`v2-planner-pill-btn ${efficiencySortBy === key ? "is-active" : ""}`}
                  onClick={() => setEfficiencySortBy(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="v2-planner-bar-list">
              {rankedRows.map((row) => {
                const val = Math.max(0, rankMetricValue(row.metrics));
                const barPct = maxRankVal > 0 ? (val / maxRankVal) * 100 : 0;
                const displayVal =
                  efficiencySortBy === "gdpPer100Cp"
                    ? row.metrics.gdpPer100Construction !== null
                      ? `£${formatPlannerCompactMoney(row.metrics.gdpPer100Construction, locale)}`
                      : "—"
                    : efficiencySortBy === "productivity"
                      ? row.metrics.productivity !== null
                        ? `£${formatNumber(row.metrics.productivity, locale, 1)}`
                        : "—"
                      : efficiencySortBy === "employment"
                        ? formatNumber(row.metrics.totalEmployment, locale, 0)
                        : `£${formatPlannerCompactMoney(row.metrics.annualGdp, locale)}${
                            tot.annualGdp > 0
                              ? ` (${formatPlannerPercent(row.metrics.annualGdp / tot.annualGdp, locale, 1)})`
                              : ""
                          }`;
                return (
                  <div key={row.entry.id} className="v2-planner-bar-row">
                    <div className="v2-planner-bar-meta">
                      <span className="v2-planner-bar-name">
                        <EconomyImg icon={buildingIconUrls(row.building, siteId)} />
                        <span>{entityText(i18n, row.building, "name", row.building.key)}</span>
                        <span className="v2-muted">Lv.{formatNumber(row.entry.level, locale, 1)}</span>
                      </span>
                      <strong>{displayVal}</strong>
                    </div>
                    <div className="v2-planner-bar-track">
                      <span
                        className="v2-planner-bar-fill"
                        style={{ width: `${Math.min(100, Math.max(val > 0 ? 2 : 0, barPct)).toFixed(1)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Pop Employment Structure */}
          <section className="v2-planner-panel">
            <div className="v2-planner-panel-head">
              <div>
                <h3>{tLocale(locale, "v2.ui.219b663e", "Workforce Profession Breakdown")}</h3>
                <span className="v2-planner-panel-sub">
                  {tLocale(locale, "v2.ui.c85d8448", "Total {v0} · High-Qual {v1} ({v2})", { v0: formatNumber(tot.totalEmployment, locale, 0), v1: formatNumber(tot.highQualificationCount, locale, 0), v2: formatPlannerPercent(tot.highQualificationShare, locale, 1) })}
                </span>
              </div>
              {isRouteSupportedBySite(manifest, "/pops/calculator") &&
              computed.summary.employmentByPop.length > 0 ? (
                <button
                  type="button"
                  className="v2-planner-pill-btn"
                  onClick={() => {
                    const topHigh =
                      computed.summary.employmentByPop.find((p) => p.isHighQualification) ||
                      computed.summary.employmentByPop[0];
                    const params = new URLSearchParams();
                    if (topHigh?.popKey) params.set("focus", topHigh.popKey);
                    if (topHigh?.count) {
                      params.set("goal", String(Math.max(100, Math.min(1000000, Math.round(topHigh.count)))));
                    }
                    const firstState = plannerState.selectedStateKeys[0]
                      ? stateByKey.get(plannerState.selectedStateKeys[0])
                      : null;
                    if (firstState?.starting_population && firstState.starting_population > 0) {
                      const wfEst = Math.max(
                        5000,
                        Math.min(2000000, Math.round((firstState.starting_population * 0.2) / 500) * 500),
                      );
                      params.set("wf", String(wfEst));
                    }
                    if (plannerState.importedCountryTag) {
                      params.set("ctry", plannerState.importedCountryTag);
                    }
                    navigate("/pops/calculator", { query: params });
                  }}
                >
                  <LucideIcon name="graduation-cap" size={13} />
                  <span>{t("v2.planner.checkQualifications", "Check Qualifications")}</span>
                </button>
              ) : null}
            </div>
            {(() => {
              const affectedRows = computed.summary.rows.filter((r) => r.metrics.totalEmployeeBonus !== 0);
              if (affectedRows.length === 0) return null;
              const srcSummary: string[] = [];
              if (affectedRows.some((r) => r.metrics.stateTraitEmployeeBonus !== 0)) {
                srcSummary.push(tLocale(locale, "board.economy.planner.empSourceTrait", "State Trait"));
              }
              if (affectedRows.some((r) => r.metrics.companyProsperityEmployeeBonus !== 0)) {
                srcSummary.push(tLocale(locale, "board.economy.planner.empSourceProsperity", "Prosperity"));
              }
              if (affectedRows.some((r) => r.metrics.technologyEmployeeBonus !== 0)) {
                const appliedTechKeys = new Set(
                  matchingEmployeeTechs.filter((item) => item.matchedBuildingCount > 0).map((item) => item.tech.key),
                );
                const techNames = (plannerState.activeTechnologyKeys || [])
                  .filter((tk) => appliedTechKeys.has(tk))
                  .map((tk) => entityText(i18n, technologyByKey.get(tk) || { key: tk }, "name", tk))
                  .join(tLocale(locale, "ui.listSeparator", ", "));
                srcSummary.push(
                  techNames
                    ? `${tLocale(locale, "board.economy.planner.empSourceTech", "Technology")} (${techNames})`
                    : tLocale(locale, "board.economy.planner.empSourceTech", "Technology"),
                );
              }
              if (plannerState.globalEmployeeBonus !== 0) {
                srcSummary.push(
                  `${tLocale(locale, "board.economy.planner.empSourceGlobal", "Global")} ${formatPlannerSigned(plannerState.globalEmployeeBonus, locale, 1)}%`,
                );
              }
              if (affectedRows.some((r) => r.metrics.localEmployeeBonus !== 0)) {
                const localPcts = affectedRows
                  .map((r) => Math.round(r.metrics.localEmployeeBonus * 1000) / 10)
                  .filter((pct) => pct !== 0);
                const uniqueLocal = [...new Set(localPcts)].sort((a, b) => a - b);
                const fmtPct = (v: number) => {
                  const d = Math.abs(v - Math.round(v)) > 1e-6 ? 1 : 0;
                  return `${formatPlannerSigned(v, locale, d)}%`;
                };
                const localLabel = tLocale(locale, "board.economy.planner.empSourceLocal", "Building");
                if (uniqueLocal.length === 1) {
                  srcSummary.push(`${localLabel} ${fmtPct(uniqueLocal[0])}`);
                } else if (uniqueLocal.length > 1) {
                  srcSummary.push(`${localLabel} (${fmtPct(uniqueLocal[0])} ~ ${fmtPct(uniqueLocal[uniqueLocal.length - 1])})`);
                } else {
                  srcSummary.push(localLabel);
                }
              }
              const hasNeg = affectedRows.some((r) => r.metrics.totalEmployeeBonus < 0);
              const hasPos = affectedRows.some((r) => r.metrics.totalEmployeeBonus > 0);
              const summaryToneClass = hasPos && !hasNeg ? " is-increase" : hasPos && hasNeg ? " is-mixed" : "";
              return (
                <div className={`v2-planner-emp-summary tnum${summaryToneClass}`}>
                  {tLocale(
                    locale,
                    "board.economy.planner.empActiveSummary",
                    "Active employment modifiers: {sources} (current workforce: {current})",
                    {
                      sources: srcSummary.join(" + "),
                      current: formatNumber(tot.totalEmployment, locale, 0),
                    },
                  )}
                </div>
              );
            })()}
            <div className="v2-planner-bar-list">
              {computed.summary.employmentByPop.map((popRow) => {
                const pct = tot.totalEmployment > 0 ? (popRow.count / tot.totalEmployment) * 100 : 0;
                const popFallback = entityText(
                  i18n,
                  { key: popRow.popKey, loc: { name: `pop:${popRow.popKey}.name` } },
                  "name",
                  popRow.popKey,
                );
                const popLabel = t(`enum.popType.${popRow.popKey}`, popFallback);
                return (
                  <div key={popRow.popKey} className="v2-planner-bar-row">
                    <div className="v2-planner-bar-meta">
                      <span className="v2-planner-bar-name">
                        <EconomyImg icon={popIconUrl(popRow.popKey)} />
                        <span>{popLabel}</span>
                        {popRow.isHighQualification ? (
                          <span className="v2-tag is-accent">{tLocale(locale, "v2.ui.1f4441b4", "High-Qual")}</span>
                        ) : null}
                      </span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <span>
                          {formatNumber(popRow.count, locale, 0)} ({formatNumber(pct, locale, 1)}%)
                        </span>
                        {popRow.isHighQualification && isRouteSupportedBySite(manifest, "/pops/calculator") ? (
                          <button
                            type="button"
                            className="v2-icon-btn"
                            style={{ width: 22, height: 22 }}
                            title={t("v2.planner.checkPopQualRow", "Test {pop} qualification speed", { pop: popLabel })}
                            aria-label={t("v2.planner.checkPopQualRow", "Test {pop} qualification speed", { pop: popLabel })}
                            onClick={() => {
                              const params = new URLSearchParams();
                              params.set("focus", popRow.popKey);
                              params.set("goal", String(Math.max(100, Math.min(1000000, Math.round(popRow.count)))));
                              if (plannerState.importedCountryTag) {
                                params.set("ctry", plannerState.importedCountryTag);
                              }
                              navigate("/pops/calculator", { query: params });
                            }}
                          >
                            <LucideIcon name="graduation-cap" size={12} />
                          </button>
                        ) : null}
                      </span>
                    </div>
                    <div className="v2-planner-bar-track">
                      <span
                        className="v2-planner-bar-fill"
                        style={{ width: `${Math.min(100, Math.max(2, pct)).toFixed(1)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Pop Needs Domestic Demand Closure (2.0) */}
          {computed.popNeedsSummary ? (
            <section className="v2-planner-panel">
              <div className="v2-planner-panel-head" style={{ flexWrap: "wrap", gap: 8 }}>
                <div>
                  <h3>{t("v2.planner.popNeedsTitle", "Pop Needs & Domestic Demand Loop")}</h3>
                  <span className="v2-planner-panel-sub tnum">
                    {t(
                      "v2.planner.popNeedsSub",
                      "Est. Total Pop {pop} (4× workforce) · Weekly Demand £{demand} · Self-Sufficiency {selfPct}",
                      {
                        pop: formatNumber(computed.popNeedsSummary.estimatedTotalPop, locale, 0),
                        demand: formatPlannerCompactMoney(computed.popNeedsSummary.totalWeeklyDemandValue, locale),
                        selfPct: formatPlannerPercent(computed.popNeedsSummary.overallSelfSufficiencyRate, locale, 1),
                      },
                    )}
                    {computed.popNeedsSummary.overallDigestionRate !== null
                      ? ` · ${t("v2.planner.domesticDigestion", "Domestic Digestion")} ${formatPlannerPercent(computed.popNeedsSummary.overallDigestionRate, locale, 1)}`
                      : ""}
                  </span>
                </div>
                <div style={{ display: "inline-flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <label className="v2-planner-inline-num" style={{ gap: 6 }}>
                    <span>{t("v2.planner.avgWealthLabel", "Avg. Wealth (SoL)")}</span>
                    <input
                      type="range"
                      min={5}
                      max={40}
                      step={1}
                      value={plannerState.popWealthLevel ?? 15}
                      aria-label={t("v2.planner.avgWealthLabel", "Avg. Wealth (SoL)")}
                      onChange={(e) =>
                        updateState((prev) => ({
                          ...prev,
                          popWealthLevel: Math.max(1, Math.min(99, Number(e.target.value) || 15)),
                        }))
                      }
                    />
                    <strong className="tnum">{plannerState.popWealthLevel ?? 15}</strong>
                  </label>
                </div>
              </div>

              {computed.popNeedsSummary.rows.length > 0 ? (
                <div className="v2-planner-bar-list">
                  {computed.popNeedsSummary.rows.slice(0, 10).map((nr) => {
                    const gName = entityText(i18n, nr.good || { key: nr.goodKey }, "name", nr.goodKey);
                    const suffPct = Math.min(100, Math.round(nr.selfSufficiencyRate * 100));
                    return (
                      <div key={nr.goodKey} className="v2-planner-bar-row">
                        <div className="v2-planner-bar-meta">
                          <span className="v2-planner-bar-name">
                            <EconomyImg icon={goodIconUrls(nr.good || { key: nr.goodKey }, siteId)} />
                            <span>{gName}</span>
                            {nr.digestionRate !== null ? (
                              <span className="v2-tag tnum">
                                {t("v2.planner.digestedBadge", "Digested {pct}%", {
                                  pct: formatNumber(nr.digestionRate * 100, locale, 0),
                                })}
                              </span>
                            ) : null}
                          </span>
                          <span className="tnum">
                            {t("v2.planner.popNeedRowMeta", "Need {need} · Plan Supply {sup} ({pct}%)", {
                              need: formatNumber(nr.demandUnits, locale, 1),
                              sup: formatNumber(nr.planNetSupply, locale, 1),
                              pct: suffPct,
                            })}
                          </span>
                        </div>
                        <div className="v2-planner-bar-track">
                          <span
                            className="v2-planner-bar-fill"
                            style={{ width: `${Math.max(2, suffPct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="v2-muted" style={{ margin: "6px 0 0", fontSize: "var(--text-xs)" }}>
                  {t("v2.planner.popNeedsEmpty", "Add buildings with workforce to estimate domestic consumer demand.")}
                </p>
              )}
            </section>
          ) : null}

          {/* Byproducts & Infrastructure */}
          <section className="v2-planner-panel">
            <div className="v2-planner-panel-head">
              <h3>{tLocale(locale, "board.economy.planner.byproductsTitle", "Byproducts & State/Country Modifiers")}</h3>
              {computed.railwayPlan && computed.railwayPlan.levelsNeeded > 0 ? (
                <button type="button" className="v2-planner-pill-btn is-active" onClick={handleTopUpInfra}>
                  +{computed.railwayPlan.levelsNeeded} {tLocale(locale, "board.economy.planner.fixInfraRail", "Railways for Infra")}
                </button>
              ) : null}
            </div>
            <dl className="v2-planner-byproducts-grid">
              <div>
                <dt>{tLocale(locale, "board.economy.planner.bpConstruction", "Construction Output")}</dt>
                <dd>{formatNumber(tot.totalConstructionOutput, locale, 1)}</dd>
              </div>
              <div>
                <dt>{tLocale(locale, "v2.ui.f7f28063", "State Construction Eff.")}</dt>
                <dd>{formatPlannerPercent(tot.totalStateConstructionMult, locale, 1)}</dd>
              </div>
              <div
                className={
                  tot.netInfrastructure < -1e-4
                    ? "is-infra-deficit"
                    : tot.netInfrastructure > 1e-4
                      ? "is-infra-ok"
                      : ""
                }
              >
                <dt>{tLocale(locale, "v2.ui.97acb3e4", "Net Infrastructure")}</dt>
                <dd>
                  {formatNumber(tot.totalInfrastructureSupply, locale, 1)} /{" "}
                  {formatNumber(tot.totalInfrastructureUsage, locale, 1)} (
                  {formatPlannerSigned(tot.netInfrastructure, locale, 1)})
                </dd>
              </div>
              <div>
                <dt>{tLocale(locale, "board.economy.planner.bpPollution", "Pollution")}</dt>
                <dd>{formatPlannerSigned(tot.totalPollution, locale, 1)}</dd>
              </div>
              <div>
                <dt>{tLocale(locale, "board.economy.planner.bpBureaucracy", "Bureaucracy")}</dt>
                <dd>{formatPlannerSigned(tot.totalBureaucracy, locale, 1)}</dd>
              </div>
              <div>
                <dt>{tLocale(locale, "board.economy.planner.bpInnovation", "Weekly Innovation")}</dt>
                <dd>{formatPlannerSigned(tot.totalInnovation, locale, 1)}</dd>
              </div>
              <div>
                <dt>{tLocale(locale, "board.economy.planner.bpMinting", "Minting")}</dt>
                <dd>{formatPlannerSigned(tot.totalMinting, locale, 1)}</dd>
              </div>
              <div>
                <dt>{tLocale(locale, "board.economy.planner.bpPrestige", "Prestige")}</dt>
                <dd>{formatPlannerSigned(tot.totalPrestige, locale, 1)}</dd>
              </div>
            </dl>
          </section>

          {/* Advanced Simulation: Price Offsets & Weekly Wage */}
          <details className="v2-planner-fold" open={isAdvancedPriceActive ? true : undefined}>
            <summary>
              <strong>
                {tLocale(locale, "v2.ui.923afee9", "Advanced Simulation: Prices & Wages")}
              </strong>
              <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                {computed.priceMode === "supply_demand"
                  ? t("v2.planner.priceModeSdBadge", "Supply/Demand Equilibrium (±75% cap)")
                  : tLocale(locale, "v2.ui.524096d6", "Base 0% (-75% ~ +75%)")}
              </span>
            </summary>
            <div className="v2-planner-fold-body">
              <div className="v2-planner-panel-head" style={{ flexWrap: "wrap", gap: 8 }}>
                <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }} role="group" aria-label={t("v2.planner.priceModeAria", "Market pricing mode")}>
                  <button
                    type="button"
                    className={`v2-planner-pill-btn ${computed.priceMode === "fixed" ? "is-active" : ""}`}
                    aria-pressed={computed.priceMode === "fixed"}
                    onClick={() => updateState((prev) => ({ ...prev, priceMode: "fixed" }))}
                  >
                    {t("v2.planner.priceModeFixed", "Fixed / Manual Base Price")}
                  </button>
                  <button
                    type="button"
                    className={`v2-planner-pill-btn ${computed.priceMode === "supply_demand" ? "is-active" : ""}`}
                    aria-pressed={computed.priceMode === "supply_demand"}
                    onClick={() => updateState((prev) => ({ ...prev, priceMode: "supply_demand" }))}
                  >
                    {t("v2.planner.priceModeSupplyDemand", "Supply/Demand Dynamic (±75%)")}
                  </button>
                  {computed.priceMode === "supply_demand" ? (
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "var(--text-xs)", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={Boolean(plannerState.includePopNeedsInPrice)}
                        onChange={(e) =>
                          updateState((prev) => ({
                            ...prev,
                            includePopNeedsInPrice: e.target.checked,
                          }))
                        }
                      />
                      <span>{t("v2.planner.includePopNeedsInPrice", "Include Pop Needs in Supply/Demand Pricing")}</span>
                    </label>
                  ) : null}
                </div>
                <label className="v2-planner-inline-num">
                  <span>{tLocale(locale, "v2.ui.81decfd0", "Avg. Weekly Wage (£/pop/wk)")}</span>
                  <input
                    type="number"
                    className="v2-planner-num-input"
                    min={0}
                    max={50}
                    step={0.01}
                    value={plannerState.avgWeeklyWage || ""}
                    placeholder="0.08"
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        avgWeeklyWage: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                  />
                </label>
                <button
                  type="button"
                  className="v2-planner-pill-btn"
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      priceMode: "fixed",
                      includePopNeedsInPrice: false,
                      priceOffsets: {},
                      avgWeeklyWage: 0,
                    }))
                  }
                >
                  {tLocale(locale, "v2.ui.3fb6794e", "Reset Base Prices")}
                </button>
              </div>

              {goodsRows.length > 0 ? (
                <div className="v2-planner-price-grid">
                  {goodsRows.map((row) => {
                    const isSimulated = computed.priceMode === "supply_demand";
                    const offset = Number(computed.effectivePriceOffsets[row.goodKey] || 0);
                    return (
                      <div key={row.goodKey} className="v2-planner-price-row">
                        <span className="v2-planner-price-label">
                          <EconomyImg icon={goodIconUrls(row.good || { key: row.goodKey }, siteId)} />
                          <span>
                            {entityText(i18n, row.good || { key: row.goodKey }, "name", row.goodKey)}
                          </span>
                          <small className="v2-muted tnum">
                            £{formatNumber(row.effectivePrice, locale, 1)}
                          </small>
                        </span>
                        <span className="v2-planner-price-ctrl">
                          <input
                            type="range"
                            min={-75}
                            max={75}
                            step={5}
                            disabled={row.fixedPrice || isSimulated}
                            value={offset}
                            onChange={(e) => {
                              const next = Number(e.target.value) || 0;
                              updateState((prev) => {
                                const nextOffsets = { ...prev.priceOffsets };
                                if (next === 0) delete nextOffsets[row.goodKey];
                                else nextOffsets[row.goodKey] = next;
                                return { ...prev, priceOffsets: nextOffsets };
                              });
                            }}
                          />
                          <span
                            className={`tnum ${offset > 0 ? "v2-delta-neg" : offset < 0 ? "v2-delta-pos" : ""}`}
                          >
                            {offset > 0 ? `+${offset}%` : `${offset}%`}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </details>
        </div>
      </div>
      {mapPickerOpen ? (
        <Suspense fallback={null}>
          <PlannerMapPickerModal
            open={mapPickerOpen}
            selectedStateKeys={plannerState.selectedStateKeys}
            onChangeSelectedStateKeys={(nextKeys) =>
              updateState((prev) => ({ ...prev, selectedStateKeys: nextKeys }))
            }
            onClose={() => setMapPickerOpen(false)}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
