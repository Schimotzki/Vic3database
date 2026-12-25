import { isChineseLocale } from "@/core/locales-config";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard } from "@/components/PdxScriptCard";
import { EconomyImg } from "@/components/economy/EconomyImg";
import { SaveSolverPresetBar } from "@/components/save/SaveToolBars";
import { useApp } from "@/core/app-context";
import { copyTextToClipboard } from "@/core/clipboard";
import { trackToolAction } from "@/core/telemetry";
import { downloadMultiSheetXlsxWorkbook } from "@/core/export/xlsx-exporter";
import { matchesSearchWithPinyin, usePinyinReady } from "@/core/pinyin";
import {
  buildCompanyScriptSections,
  buildingIconUrls,
  companyHasCultureOrCountryRestriction,
  companyIconUrls,
  dlcIconUrl,
  formatEconomyModifierValue,
  getCompanyDlcKey,
  prestigeGoodIconUrls,
  resolveEconomyModifierTone,
} from "@/core/domain/economy-boards-engine";
import {
  COMPANY_DLC_OPTIONS,
  COMPANY_KIND_OPTIONS,
  COMPANY_PREREQ_LABELS,
  COMPANY_SOLVER_MAX_COMPANIES,
  COMPANY_SOLVER_PAGE_SIZE,
  COMPANY_SOLVER_PRESET_MAX,
  DEFAULT_MAX_SOLVER_RESULTS,
  buildCompanyToolBuildingGroups,
  buildSolverSolutionsMarkdown,
  buildSolverSolutionsXlsxSheets,
  companyMatchesCountryPerspective,
  companyMatchesLocationFilter,
  companyMatchesModChangeFilter,
  createCompanySolverModel,
  createDefaultSolverFilterState,
  decodeSolverQueryToState,
  encodeComposerStateToQuery,
  encodeSolverStateToQuery,
  evaluateCompanyIncorporationForCountry,
  extractCompanyRestrictionRefs,
  getCompanySpecialPrerequisiteBadges,
  normalizeCompanyChoiceGroups,
  refKey,
  resolveCompanyToolKindKey,
  solutionToComposerExtensions,
  solveCompanyCombinationsAsync,
  sortCompanySolutions,
  type CompanyRuleContext,
  type CompanySolverFilterState,
  type CompanySolverSolution,
  type CompanySolverSortBy,
  type CompanyUsageEntry,
  type SolverCompanyInput,
  type SolverCompanyMeta,
} from "@/core/domain/company-tools-engine";
import { entityText, formatNumber, localizedCompare, tLocale, pickBilingualText } from "@/core/i18n";
import { isRouteSupportedBySite } from "@/core/site-manifest";
import { isSeaStrategicRegion } from "@/core/domain/region-resource-engine";
import { collectSeaStateKeys } from "@/core/map/map-layers";
import { normalizeModChange, siteDisplayTitle } from "@/core/site-manifest";
import type { CompanyRecord } from "@/core/types";
import "@/styles/company-tools.css";

type SolverStatus = "idle" | "dirty" | "running" | "complete" | "cancelled" | "error";

export function CompanySolverPage() {
  const { route, manifest, locale, dataset, i18n, ensureChunks, navigate, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const siteId = manifest.id;

  const [loading, setLoading] = useState(true);
  const [filterState, setFilterState] = useState<CompanySolverFilterState>(createDefaultSolverFilterState);
  const telemetryLocaleRef = useRef(locale);
  telemetryLocaleRef.current = locale;
  const openedSiteRef = useRef<string | null>(null);

  useEffect(() => {
    if (openedSiteRef.current === siteId) return;
    openedSiteRef.current = siteId;
    trackToolAction({
      siteId,
      locale: telemetryLocaleRef.current,
      tool: "company_solver",
      action: "open",
    });
  }, [siteId]);
  const [pickerOpen, setPickerOpen] = useState(true);
  const [buildingSearch, setBuildingSearch] = useState("");
  const [showBuildingLabels, setShowBuildingLabels] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const [locationSearch, setLocationSearch] = useState("");
  const [locationFocused, setLocationFocused] = useState(false);
  const [constraintSearch, setConstraintSearch] = useState("");
  const [customSlotInput, setCustomSlotInput] = useState("");
  const [expandAllConditions, setExpandAllConditions] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<"idle" | "md" | "xlsx">("idle");
  const [comparedSolutions, setComparedSolutions] = useState<CompanySolverSolution[]>([]);
  const [pendingAutoSolve, setPendingAutoSolve] = useState(false);
  const pinyinReady = usePinyinReady();

  // Solver execution state
  const [status, setStatus] = useState<SolverStatus>("idle");
  const [progress, setProgress] = useState({ visited: 0, solutions: 0 });
  const [total, setTotal] = useState(0);
  const [truncated, setTruncated] = useState(false);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [solutions, setSolutions] = useState<CompanySolverSolution[]>([]);
  const [companyUsage, setCompanyUsage] = useState<CompanyUsageEntry[]>([]);
  const [selectedSolution, setSelectedSolution] = useState<CompanySolverSolution | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const fallbackSolutionsRef = useRef<CompanySolverSolution[]>([]);
  const fallbackMetaRef = useRef<Map<string, SolverCompanyMeta>>(new Map());
  const lastConsumedRouteKeyRef = useRef("");
  const lastSiteSigRef = useRef("");
  const syncRouteTimerRef = useRef<number | null>(null);
  const detailColRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const siteName = siteDisplayTitle(manifest, locale);
    const title = t("board.company.solverTitle", "Company Solver");
    document.title = `${title} - ${siteName}`;
  }, [manifest, locale, isEn, t]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    ensureChunks(["company", "building", "goods", "country", "culture", "region", "technology", "law"]).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks]);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  const companies = dataset?.companies ?? [];
  const buildings = dataset?.buildings ?? [];
  const goods = dataset?.goods ?? [];
  const prestigeGoods = dataset?.prestigeGoods ?? [];
  const countries = dataset?.countries ?? [];
  const cultures = dataset?.cultures ?? [];
  const stateRegions = dataset?.stateRegions ?? [];
  const strategicRegions = dataset?.strategicRegions ?? [];
  const geographicRegions = dataset?.geographicRegions ?? [];
  const technologies = dataset?.technologies ?? [];
  const laws = dataset?.laws ?? [];

  const companyByKey = useMemo(() => new Map(companies.map((c) => [c.key, c])), [companies]);
  const buildingByKey = useMemo(() => new Map(buildings.map((b) => [b.key, b])), [buildings]);
  const goodByKey = useMemo(() => new Map(goods.map((g) => [g.key, g])), [goods]);
  const prestigeByKey = useMemo(() => new Map(prestigeGoods.map((p) => [p.key, p])), [prestigeGoods]);
  const countryByTag = useMemo(() => new Map(countries.map((c) => [c.tag, c])), [countries]);
  const cultureByKey = useMemo(() => new Map(cultures.map((c) => [c.key, c])), [cultures]);
  const stateByKey = useMemo(() => new Map(stateRegions.map((s) => [s.key, s])), [stateRegions]);
  const techByKey = useMemo(() => new Map(technologies.map((tech) => [tech.key, tech])), [technologies]);
  const lawByKey = useMemo(() => new Map(laws.map((l) => [l.key, l])), [laws]);
  const strategicByKey = useMemo(
    () => new Map(strategicRegions.map((sr) => [sr.key, sr])),
    [strategicRegions],
  );
  const geographicByKey = useMemo(
    () => new Map(geographicRegions.map((gr) => [gr.key, gr])),
    [geographicRegions],
  );

  const ruleCtx = useMemo<CompanyRuleContext>(
    () => ({
      countryByTag,
      cultureByKey,
      stateByKey,
      stateRegions,
      strategicByKey,
      geographicByKey,
    }),
    [countryByTag, cultureByKey, stateByKey, stateRegions, strategicByKey, geographicByKey],
  );

  const buildingGroups = useMemo(
    () => buildCompanyToolBuildingGroups(companies, buildingByKey),
    [companies, buildingByKey],
  );

  const validBuildingKeySet = useMemo(
    () =>
      new Set([
        ...buildingGroups.flatMap((g) => g.items.map((item) => item.buildingKey)),
        ...buildings.map((b) => b.key),
      ]),
    [buildingGroups, buildings],
  );

  // Hydrate from URL query once chunks are ready; also responds to site switch or browser back/forward
  const routeQueryStr = route.query.toString();
  useEffect(() => {
    if (loading || companies.length === 0) return;
    const siteSig = `${manifest.id}:${dataset?.version || ""}`;
    const routeKey = `${siteSig}:${routeQueryStr}`;
    if (lastConsumedRouteKeyRef.current === routeKey) return;
    const siteChanged = lastSiteSigRef.current !== "" && lastSiteSigRef.current !== siteSig;
    lastSiteSigRef.current = siteSig;
    lastConsumedRouteKeyRef.current = routeKey;

    const decoded = decodeSolverQueryToState(route.query, {
      validBuildingKeys: validBuildingKeySet,
      companyByKey,
      countryByTag,
    });
    if (decoded) {
      setFilterState(decoded);
      setCustomSlotInput(
        !decoded.autoCompanyCount && decoded.companyCount > COMPANY_SOLVER_PRESET_MAX
          ? String(decoded.companyCount)
          : "",
      );
      if (decoded.selectedBuildings.length > 0) {
        setPendingAutoSolve(true);
      } else {
        setStatus("idle");
      }
    } else if (siteChanged) {
      setFilterState(createDefaultSolverFilterState());
      setCustomSlotInput("");
      setStatus("idle");
    }
  }, [loading, companies.length, manifest.id, dataset?.version, route.query, routeQueryStr, validBuildingKeySet, companyByKey, countryByTag]);

  // Keep URL query synchronized (120ms debounced + History API guard)
  const syncRoute = useCallback(
    (next: CompanySolverFilterState) => {
      if (syncRouteTimerRef.current) window.clearTimeout(syncRouteTimerRef.current);
      syncRouteTimerRef.current = window.setTimeout(() => {
        const params = encodeSolverStateToQuery(next);
        const nextUrl = buildHref("/company/solver", { query: params });
        if (window.location.pathname + window.location.search !== nextUrl) {
          try {
            window.history.replaceState(null, "", nextUrl);
          } catch {
            // Ignore History API throttling in restricted environments
          }
        }
      }, 120);
    },
    [buildHref],
  );

  useEffect(() => {
    return () => {
      if (syncRouteTimerRef.current) window.clearTimeout(syncRouteTimerRef.current);
    };
  }, []);

  const cancelWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }, []);

  const stopSolving = useCallback(() => {
    cancelWorker();
    requestIdRef.current += 1;
    setStatus("cancelled");
    setErrorMessage("");
  }, [cancelWorker]);

  const invalidateResults = useCallback(
    (nextSelectedBuildingsCount: number) => {
      cancelWorker();
      requestIdRef.current += 1;
      setStatus(nextSelectedBuildingsCount > 0 ? "dirty" : "idle");
      setTotal(0);
      setTruncated(false);
      setPage(1);
      setPageCount(0);
      setSolutions([]);
      setCompanyUsage([]);
      setSelectedSolution(null);
      setComparedSolutions([]);
      setErrorMessage("");
      setProgress({ visited: 0, solutions: 0 });
    },
    [cancelWorker],
  );

  const updateFilter = useCallback(
    (updater: (prev: CompanySolverFilterState) => CompanySolverFilterState, shouldInvalidate = true) => {
      setFilterState((prev) => {
        const next = updater(prev);
        syncRoute(next);
        if (shouldInvalidate) {
          invalidateResults(next.selectedBuildings.length);
        }
        return next;
      });
    },
    [syncRoute, invalidateResults],
  );

  const selectedBuildingSet = useMemo(
    () => new Set(filterState.selectedBuildings),
    [filterState.selectedBuildings],
  );

  const availablePrestigeGoods = useMemo(() => {
    const baseGoods = new Set(
      goods
        .filter((g) => (g.producing_buildings || []).some((b) => selectedBuildingSet.has(b.key)))
        .map((g) => g.key),
    );
    return prestigeGoods.filter((pg) => pg.base_good_key && baseGoods.has(pg.base_good_key));
  }, [goods, prestigeGoods, selectedBuildingSet]);

  const availablePrestigeKeySet = useMemo(
    () => new Set(availablePrestigeGoods.map((pg) => pg.key)),
    [availablePrestigeGoods],
  );

  const groupedPrestigeGoods = useMemo(() => {
    const referenced = new Set(
      companies.flatMap((c) => (c.possible_prestige_goods || []).map(refKey)).filter(Boolean),
    );
    const categoryOrder = ["staple", "industrial", "luxury", "military", "pop", "local", "other"];
    const byCat = new Map<string, typeof prestigeGoods>();
    for (const pg of prestigeGoods) {
      if (!referenced.has(pg.key)) continue;
      const base = pg.base_good_key ? goodByKey.get(pg.base_good_key) : null;
      const cat = base?.category || "other";
      if (!byCat.has(cat)) byCat.set(cat, []);
      byCat.get(cat)!.push(pg);
    }
    return [...byCat.entries()]
      .sort(([a], [b]) => {
        const ia = categoryOrder.indexOf(a);
        const ib = categoryOrder.indexOf(b);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
      })
      .map(([category, items]) => ({
        category,
        items: items.slice().sort((a, b) =>
          localizedCompare(
            entityText(i18n, a, "name", a.key),
            entityText(i18n, b, "name", b.key),
            locale,
          ),
        ),
      }));
  }, [companies, prestigeGoods, goodByKey, i18n, locale]);

  const selectedCountry = filterState.selectedCountryTag
    ? countryByTag.get(filterState.selectedCountryTag) || null
    : null;

  const hasModChanges = useMemo(
    () => companies.some((c) => Boolean(normalizeModChange(c, siteId))),
    [companies, siteId],
  );

  const presentDlcKeys = useMemo(
    () => new Set(companies.map((c) => getCompanyDlcKey(c))),
    [companies],
  );

  const buildRequestContext = useCallback(
    (fs: CompanySolverFilterState) => {
      const country = fs.selectedCountryTag ? countryByTag.get(fs.selectedCountryTag) || null : null;
      const excludedSet = new Set(fs.excludedCompanies);
      const kindSet = new Set(fs.selectedKinds);
      const dlcSet = new Set(fs.selectedDlcs);
      const modChangeSet = new Set(fs.selectedModChanges);

      const allowedLocationStates = new Set<string>(fs.selectedStateRegions || []);
      for (const srKey of fs.selectedStrategicRegions || []) {
        const sr = strategicByKey.get(srKey);
        for (const st of sr?.states || []) {
          if (st?.key) allowedLocationStates.add(st.key);
        }
      }

      const eligibleCompanies = companies.filter((company) => {
        if (fs.unrestrictedOnly && companyHasCultureOrCountryRestriction(company)) return false;
        if (country && !companyMatchesCountryPerspective(company, country, ruleCtx)) return false;
        if (
          allowedLocationStates.size > 0 &&
          !companyMatchesLocationFilter(company, allowedLocationStates, ruleCtx, Boolean(fs.strictLocationOnly))
        ) {
          return false;
        }
        if (fs.excludeConstructionCompany && company.key === "company_construction_power_bloc") {
          return false;
        }
        const kindKey = resolveCompanyToolKindKey(company);
        if (fs.excludeGenericCompanies && kindKey === "generic") return false;
        if (fs.excludeEasterEggCompanies && kindKey === "easter_egg") return false;
        if (excludedSet.has(company.key)) return false;
        if (kindSet.size > 0 && !kindSet.has(kindKey)) return false;
        if (dlcSet.size > 0 && !dlcSet.has(getCompanyDlcKey(company))) return false;
        if (modChangeSet.size > 0 && !companyMatchesModChangeFilter(company, modChangeSet, siteId)) {
          return false;
        }
        return true;
      });

      const metaMap = new Map<string, SolverCompanyMeta>();
      const payload: SolverCompanyInput[] = eligibleCompanies.map((company) => {
        const prestigeKeys = [
          ...new Set((company.possible_prestige_goods || []).map(refKey).filter(Boolean)),
        ];
        const specialPrestigeKeys = prestigeKeys.filter(
          (k) => !k.startsWith("prestige_good_generic_"),
        );
        const inc = evaluateCompanyIncorporationForCountry(company, country, ruleCtx);
        const meta: SolverCompanyMeta = {
          _hasRestriction: companyHasCultureOrCountryRestriction(company),
          _prestigeKeys: prestigeKeys,
          _specialPrestigeKeys: specialPrestigeKeys,
          _requiresStateIncorporation: inc.requiresIncorporation,
          _incorporationYears: inc.years,
        };
        metaMap.set(company.key, meta);
        return {
          key: company.key,
          name: entityText(i18n, company, "name", company.key),
          building_types: company.building_types,
          extension_building_types: company.extension_building_types,
          choice_groups: (company as unknown as SolverCompanyInput).choice_groups,
          possible_prestige_goods: company.possible_prestige_goods,
          ...meta,
        };
      });

      const selectedPrestigeSet = new Set(fs.selectedPrestigeGoods);
      const groupsByBase = new Map<string, string[]>();
      for (const pg of availablePrestigeGoods) {
        if (!selectedPrestigeSet.has(pg.key)) continue;
        const base = pg.base_good_key || pg.key;
        if (!groupsByBase.has(base)) groupsByBase.set(base, []);
        groupsByBase.get(base)!.push(pg.key);
      }

      return {
        payload,
        metaMap,
        requiredPrestigeGroups: [...groupsByBase.values()],
      };
    },
    [companies, countryByTag, strategicByKey, ruleCtx, siteId, i18n, availablePrestigeGoods],
  );

  const runFallbackAsync = useCallback(
    async (
      reqId: number,
      fs: CompanySolverFilterState,
      companyCountToTry: number,
      ctxData: ReturnType<typeof buildRequestContext>,
    ) => {
      try {
        const model = createCompanySolverModel(ctxData.payload, fs.selectedBuildings, {
          requiredCompanyKeys: fs.requiredCompanies,
          excludedCompanyKeys: fs.excludedCompanies,
          requiredPrestigeGroups: ctxData.requiredPrestigeGroups,
        });
        const result = await solveCompanyCombinationsAsync(model, {
          maxResults: DEFAULT_MAX_SOLVER_RESULTS,
          companyCount: companyCountToTry,
          requiredCompanyKeys: fs.requiredCompanies,
          requiredPrestigeGroups: ctxData.requiredPrestigeGroups,
          isCancelled: () => requestIdRef.current !== reqId,
          onProgress: (prog) => {
            if (requestIdRef.current !== reqId) return;
            setProgress({ visited: prog.visited, solutions: prog.solutions });
          },
        });
        if (requestIdRef.current !== reqId) return;

        if (
          !result.total &&
          fs.autoCompanyCount &&
          companyCountToTry < Math.min(COMPANY_SOLVER_MAX_COMPANIES, ctxData.payload.length)
        ) {
          const nextCount = companyCountToTry + 1;
          setFilterState((prev) => ({ ...prev, companyCount: nextCount }));
          void runFallbackAsync(reqId, fs, nextCount, ctxData);
          return;
        }

        const sorted = sortCompanySolutions(result.solutions, fs.sortBy, ctxData.metaMap);
        fallbackSolutionsRef.current = sorted;
        fallbackMetaRef.current = ctxData.metaMap;
        setStatus("complete");
        setTotal(result.total);
        setTruncated(result.truncated);
        setPage(1);
        setPageCount(Math.max(1, Math.ceil(result.total / COMPANY_SOLVER_PAGE_SIZE)));
        setCompanyUsage(result.companyUsage);
        const firstPage = sorted.slice(0, COMPANY_SOLVER_PAGE_SIZE);
        setSolutions(firstPage);
        if (firstPage.length > 0) {
          setPickerOpen(false);
          setSelectedSolution({ ...firstPage[0], ordinal: 1 });
        } else {
          setSelectedSolution(null);
        }
      } catch (err) {
        if (requestIdRef.current !== reqId) return;
        setStatus("error");
        setErrorMessage(err instanceof Error ? err.message : String(err));
      }
    },
    [],
  );

  const runSolver = useCallback(() => {
    if (companies.length === 0 || filterState.selectedBuildings.length === 0) return;
    trackToolAction({ siteId, locale, tool: "company_solver", action: "calc", throttleMs: 0 });
    cancelWorker();
    requestIdRef.current += 1;
    const reqId = requestIdRef.current;

    const minCount = Math.max(1, filterState.requiredCompanies.length || 1);
    const startCount = filterState.autoCompanyCount
      ? minCount
      : Math.max(1, Number(filterState.companyCount) || 1);

    const fsSnapshot: CompanySolverFilterState = { ...filterState, companyCount: startCount };
    setFilterState(fsSnapshot);
    syncRoute(fsSnapshot);
    setStatus("running");
    setTotal(0);
    setTruncated(false);
    setPage(1);
    setPageCount(0);
    setSolutions([]);
    setCompanyUsage([]);
    setSelectedSolution(null);
    setComparedSolutions([]);
    setErrorMessage("");
    setProgress({ visited: 0, solutions: 0 });

    const ctxData = buildRequestContext(fsSnapshot);
    fallbackMetaRef.current = ctxData.metaMap;

    const postRunToWorker = (worker: Worker, countToTry: number) => {
      worker.postMessage({
        type: "run",
        requestId: reqId,
        targetKeys: fsSnapshot.selectedBuildings,
        companies: ctxData.payload,
        companyCount: countToTry,
        maxResults: DEFAULT_MAX_SOLVER_RESULTS,
        sortBy: fsSnapshot.sortBy,
        requiredCompanyKeys: fsSnapshot.requiredCompanies,
        excludedCompanyKeys: fsSnapshot.excludedCompanies,
        requiredPrestigeGroups: ctxData.requiredPrestigeGroups,
      });
    };

    try {
      const worker = new Worker(
        new URL("../core/domain/company-solver.worker.ts", import.meta.url),
        { type: "module" },
      );
      workerRef.current = worker;
      let currentTryCount = startCount;

      worker.addEventListener("message", (event) => {
        if (worker !== workerRef.current) return;
        const msg = event.data || {};
        if (msg.requestId !== requestIdRef.current) return;

        if (msg.type === "progress") {
          setProgress({ visited: msg.visited || 0, solutions: msg.solutions || 0 });
        } else if (msg.type === "complete") {
          if (
            !msg.total &&
            fsSnapshot.autoCompanyCount &&
            currentTryCount < Math.min(COMPANY_SOLVER_MAX_COMPANIES, ctxData.payload.length)
          ) {
            currentTryCount += 1;
            setFilterState((prev) => ({ ...prev, companyCount: currentTryCount }));
            postRunToWorker(worker, currentTryCount);
            return;
          }
          setStatus("complete");
          setTotal(msg.total || 0);
          setTruncated(Boolean(msg.truncated));
          setPageCount(msg.pageCount || 1);
          setCompanyUsage(msg.companyUsage || []);
          if ((msg.total || 0) > 0) setPickerOpen(false);
        } else if (msg.type === "page") {
          const list: CompanySolverSolution[] = msg.solutions || [];
          setPage(msg.page || 1);
          setSolutions(list);
          if (msg.page === 1 && list.length > 0) {
            setSelectedSolution({ ...list[0], ordinal: 1 });
          }
        } else if (msg.type === "error") {
          worker.terminate();
          workerRef.current = null;
          void runFallbackAsync(reqId, fsSnapshot, currentTryCount, ctxData);
        }
      });

      worker.addEventListener("error", () => {
        if (worker !== workerRef.current) return;
        worker.terminate();
        workerRef.current = null;
        void runFallbackAsync(reqId, fsSnapshot, currentTryCount, ctxData);
      });

      postRunToWorker(worker, currentTryCount);
    } catch {
      void runFallbackAsync(reqId, fsSnapshot, startCount, ctxData);
    }
  }, [companies.length, filterState, cancelWorker, syncRoute, buildRequestContext, runFallbackAsync, siteId, locale]);

  // Auto-solve once after hydrating a share URL or handoff from Company Composer
  useEffect(() => {
    if (!pendingAutoSolve || companies.length === 0 || filterState.selectedBuildings.length === 0) return;
    setPendingAutoSolve(false);
    runSolver();
  }, [pendingAutoSolve, companies.length, filterState.selectedBuildings.length, runSolver]);

  const handleSortChange = useCallback(
    (nextSort: CompanySolverSortBy) => {
      setFilterState((prev) => {
        const next = { ...prev, sortBy: nextSort };
        syncRoute(next);
        return next;
      });
      if (status !== "complete" || total === 0) return;
      setPage(1);
      setSelectedSolution(null);
      if (workerRef.current) {
        workerRef.current.postMessage({
          type: "sort",
          requestId: requestIdRef.current,
          sortBy: nextSort,
        });
        return;
      }
      const sorted = sortCompanySolutions(
        fallbackSolutionsRef.current,
        nextSort,
        fallbackMetaRef.current,
      );
      fallbackSolutionsRef.current = sorted;
      const firstPage = sorted.slice(0, COMPANY_SOLVER_PAGE_SIZE);
      setSolutions(firstPage);
      if (firstPage.length > 0) setSelectedSolution({ ...firstPage[0], ordinal: 1 });
    },
    [syncRoute, status, total],
  );

  const handlePageChange = useCallback(
    (nextPage: number) => {
      if (status !== "complete" || total === 0) return;
      const clamped = Math.max(1, Math.min(pageCount || 1, nextPage));
      if (workerRef.current) {
        workerRef.current.postMessage({
          type: "page",
          requestId: requestIdRef.current,
          page: clamped,
        });
        return;
      }
      setPage(clamped);
      const start = (clamped - 1) * COMPANY_SOLVER_PAGE_SIZE;
      setSolutions(fallbackSolutionsRef.current.slice(start, start + COMPANY_SOLVER_PAGE_SIZE));
    },
    [status, total, pageCount],
  );

  const handleOpenInComposer = useCallback(
    (solution: CompanySolverSolution) => {
      const params = encodeComposerStateToQuery({
        selectedCompanyKeys: solution.companyKeys,
        selectedExtensions: solutionToComposerExtensions(solution),
        selectedCountryTag: filterState.selectedCountryTag,
      });
      navigate("/company/composer", { query: params });
    },
    [filterState.selectedCountryTag, navigate],
  );

  const handleOpenInPlanner = useCallback(
    (solution: CompanySolverSolution) => {
      const extMap = solutionToComposerExtensions(solution);
      const buildingSet = new Set<string>();
      const extTokens: string[] = [];
      for (const ck of solution.companyKeys) {
        const comp = companyByKey.get(ck);
        if (comp) {
          for (const item of comp.building_types || []) {
            const bk = refKey(item);
            if (bk) buildingSet.add(bk);
          }
        }
        const exts = (extMap[ck] || []).filter(Boolean);
        for (const ek of exts) buildingSet.add(ek);
        if (exts.length > 0) extTokens.push(`${ck}:${exts.join("+")}`);
      }
      if (buildingSet.size === 0) return;
      const params = new URLSearchParams();
      params.set("importBuildings", [...buildingSet].join(","));
      if (solution.companyKeys.length > 0) {
        params.set("fromCompany", solution.companyKeys.join(","));
      }
      if (extTokens.length > 0) params.set("fromExt", extTokens.join(","));
      if (filterState.selectedCountryTag) {
        params.set("fromCountry", filterState.selectedCountryTag);
      }
      navigate("/building/planner", { query: params });
    },
    [companyByKey, filterState.selectedCountryTag, navigate],
  );

  const handleCopyShareUrl = useCallback(async () => {
    const rel = buildHref("/company/solver", { query: encodeSolverStateToQuery(filterState) });
    const full = new URL(rel, window.location.origin).href;
    const ok = await copyTextToClipboard(full);
    if (!ok) return;
    trackToolAction({ siteId, locale, tool: "company_solver", action: "share" });
    setShareCopied(true);
    window.setTimeout(() => setShareCopied(false), 1800);
  }, [buildHref, filterState, siteId, locale]);

  const handleToggleCompareSolution = useCallback((sol: CompanySolverSolution, ordinal: number) => {
    const sig = sol.companyKeys.join("|");
    setComparedSolutions((prev) => {
      if (prev.some((item) => item.companyKeys.join("|") === sig)) {
        return prev.filter((item) => item.companyKeys.join("|") !== sig);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), { ...sol, ordinal }];
      }
      return [...prev, { ...sol, ordinal }];
    });
  }, []);

  const handleExportSolverXlsx = useCallback(() => {
    if (status !== "complete" || solutions.length === 0) return;
    const exportList =
      fallbackSolutionsRef.current.length > 0 ? fallbackSolutionsRef.current.slice(0, 200) : solutions;
    const sheets = buildSolverSolutionsXlsxSheets({
      solutions: exportList,
      targetBuildingKeys: filterState.selectedBuildings,
      companyByKey,
      buildingByKey,
      prestigeByKey,
      metaByKey: fallbackMetaRef.current,
      i18n,
      locale,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadMultiSheetXlsxWorkbook(sheets, `vic3-company-solver-${stamp}.xlsx`);
    trackToolAction({ siteId, locale, tool: "company_solver", action: "export_xlsx" });
    setExportFeedback("xlsx");
    window.setTimeout(() => setExportFeedback("idle"), 1800);
  }, [status, solutions, filterState.selectedBuildings, companyByKey, buildingByKey, prestigeByKey, i18n, locale, siteId]);

  const handleCopySolverMarkdown = useCallback(async () => {
    if (status !== "complete" || solutions.length === 0) return;
    const exportList =
      fallbackSolutionsRef.current.length > 0 ? fallbackSolutionsRef.current.slice(0, 30) : solutions;
    const md = buildSolverSolutionsMarkdown({
      solutions: exportList,
      targetBuildingKeys: filterState.selectedBuildings,
      companyByKey,
      buildingByKey,
      prestigeByKey,
      metaByKey: fallbackMetaRef.current,
      i18n,
      locale,
      total,
    });
    const ok = await copyTextToClipboard(md);
    if (!ok) return;
    trackToolAction({ siteId, locale, tool: "company_solver", action: "export_md" });
    setExportFeedback("md");
    window.setTimeout(() => setExportFeedback("idle"), 1800);
  }, [status, solutions, filterState.selectedBuildings, companyByKey, buildingByKey, prestigeByKey, i18n, locale, total, siteId]);

  const handleSolutionListKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (solutions.length === 0) return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const currentSig = selectedSolution?.companyKeys.join("|") || "";
      const curIdx = solutions.findIndex((s) => s.companyKeys.join("|") === currentSig);
      const nextIdx =
        e.key === "ArrowDown"
          ? curIdx < 0
            ? 0
            : Math.min(solutions.length - 1, curIdx + 1)
          : curIdx <= 0
            ? 0
            : curIdx - 1;
      const nextSol = solutions[nextIdx];
      if (!nextSol) return;
      const ordinal = (page - 1) * COMPANY_SOLVER_PAGE_SIZE + nextIdx + 1;
      setSelectedSolution({ ...nextSol, ordinal });
      const listEl = e.currentTarget;
      const nextSig = nextSol.companyKeys.join("|");
      window.requestAnimationFrame(() => {
        const cards = listEl.querySelectorAll<HTMLElement>("[data-sol-sig]");
        for (const card of cards) {
          if (card.dataset.solSig === nextSig) {
            card.scrollIntoView({ block: "nearest" });
            break;
          }
        }
      });
    },
    [solutions, selectedSolution, page],
  );

  const handleToggleConstraint = useCallback(
    (mode: "require" | "exclude", companyKey: string) => {
      updateFilter((prev) => {
        const req = new Set(prev.requiredCompanies);
        const exc = new Set(prev.excludedCompanies);
        if (mode === "require") {
          if (req.has(companyKey)) req.delete(companyKey);
          else {
            req.add(companyKey);
            exc.delete(companyKey);
          }
        } else {
          if (exc.has(companyKey)) exc.delete(companyKey);
          else {
            exc.add(companyKey);
            req.delete(companyKey);
          }
        }
        return {
          ...prev,
          requiredCompanies: [...req],
          excludedCompanies: [...exc],
          companyCount: prev.autoCompanyCount ? Math.max(1, req.size || 1) : prev.companyCount,
        };
      });
    },
    [updateFilter],
  );

  const countryCandidates = useMemo(() => {
    const q = countrySearch.trim();
    if (!q) return [];
    return countries
      .filter((c) => {
        if (!c.tag) return false;
        const name = entityText(i18n, c, "name", c.tag);
        return matchesSearchWithPinyin(q, name, c.tag);
      })
      .sort((a, b) => {
        const as = a.existsAtStart === "是" || a.existsAtStart === true ? 0 : 1;
        const bs = b.existsAtStart === "是" || b.existsAtStart === true ? 0 : 1;
        if (as !== bs) return as - bs;
        return localizedCompare(
          entityText(i18n, a, "name", a.tag),
          entityText(i18n, b, "name", b.tag),
          locale,
        );
      })
      .slice(0, 8);
  }, [countrySearch, countries, i18n, locale, pinyinReady]);

  const seaStateKeys = useMemo(
    () => collectSeaStateKeys(stateRegions, strategicRegions),
    [stateRegions, strategicRegions],
  );

  const locationCandidates = useMemo(() => {
    const q = locationSearch.trim();
    const selSr = new Set(filterState.selectedStrategicRegions || []);
    const selSt = new Set(filterState.selectedStateRegions || []);
    if (!q) {
      if (!locationFocused) return { strategic: [], states: [] as typeof stateRegions };
      const topSr = strategicRegions
        .filter((sr) => sr.key && !isSeaStrategicRegion(sr) && !selSr.has(sr.key) && (sr.states?.length || 0) > 0)
        .sort((a, b) => (Number(b.starting_population) || 0) - (Number(a.starting_population) || 0))
        .slice(0, 6);
      return { strategic: topSr, states: [] as typeof stateRegions };
    }
    const matchedSr = strategicRegions
      .filter((sr) => {
        if (!sr.key || isSeaStrategicRegion(sr) || selSr.has(sr.key)) return false;
        const name = entityText(i18n, sr, "name", sr.key);
        return matchesSearchWithPinyin(q, name, sr.key);
      })
      .slice(0, 4);
    const matchedSt = stateRegions
      .filter((st) => {
        if (!st.key || seaStateKeys.has(st.key) || selSt.has(st.key)) return false;
        const name = entityText(i18n, st, "name", st.key);
        return matchesSearchWithPinyin(q, name, st.key);
      })
      .slice(0, 6);
    return { strategic: matchedSr, states: matchedSt };
  }, [
    locationSearch,
    locationFocused,
    strategicRegions,
    stateRegions,
    seaStateKeys,
    filterState.selectedStrategicRegions,
    filterState.selectedStateRegions,
    i18n,
    pinyinReady,
  ]);

  const constraintCandidates = useMemo(() => {
    const q = constraintSearch.trim();
    if (!q) return [];
    return companies
      .filter((c) => {
        const name = entityText(i18n, c, "name", c.key);
        return matchesSearchWithPinyin(q, name, c.key);
      })
      .slice(0, 10);
  }, [constraintSearch, companies, i18n, pinyinReady]);

  if (loading) {
    return (
      <div className="v2-card">
        <p className="v2-muted" style={{ margin: 0 }}>
          {tLocale(locale, "v2.ui.8ac9c967", "Loading Company Solver datasets…")}
        </p>
      </div>
    );
  }

  const totalBuildingCount = buildingGroups.reduce((sum, g) => sum + g.items.length, 0);

  const statusText =
    status === "complete"
      ? tLocale(locale, "v2.ui.2bf1f79b", "{v0} combinations found", { v0: formatNumber(total, locale, 0) })
      : status === "running"
        ? tLocale(locale, "v2.ui.f2f6c78e", "Solving… ({v0} states checked, {v1} found)", { v0: formatNumber(progress.visited, locale, 0), v1: formatNumber(progress.solutions, locale, 0) })
        : status === "cancelled"
          ? tLocale(locale, "v2.ui.e7c7c498", "Solve stopped — narrow filters or click Solve to retry")
          : status === "error"
            ? errorMessage || (tLocale(locale, "board.company.solverError", "Solver failed"))
            : status === "dirty"
              ? tLocale(locale, "v2.ui.1c0ea2fc", "Filters changed — click Solve to recalculate")
              : tLocale(locale, "v2.ui.7f2a3808", "Select target buildings and click Solve");

  const selectedSolutionCompanies: CompanyRecord[] = selectedSolution
    ? selectedSolution.companyKeys
        .map((k) => companyByKey.get(k))
        .filter((c): c is CompanyRecord => Boolean(c))
    : [];

  return (
    <div className="v2-ct-workbench">
      {/* Header */}
      <header className="v2-ct-header">
        <div>
          <div className="v2-ct-title-row">
            <h1>{t("board.company.solverTitle", "Company Solver")}</h1>
            <span className="v2-tag is-accent">Web Worker</span>
          </div>
          <p className="v2-ct-subtitle">
            {tLocale(locale, "v2.ui.4421b132", "Select target industries to find optimal company combinations by slot count, country perspective, prestige goods, and incorporation time.")}
          </p>
        </div>
        <div className="v2-ct-header-actions">
          <button
            type="button"
            className="v2-btn v2-ct-jump-btn"
            onClick={() => detailColRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
          >
            <LucideIcon name="arrow-down-right" size={15} />
            <span>{tLocale(locale, "v2.ui.dc609f23", "Solution Detail")}</span>
          </button>
          <button
            type="button"
            className="v2-btn"
            onClick={() => navigate("/company/composer")}
          >
            <LucideIcon name="combine" size={15} />
            <span>{tLocale(locale, "v2.ui.891aea84", "Company Composer")}</span>
          </button>
          <button
            type="button"
            className="v2-btn"
            disabled={status !== "complete" || solutions.length === 0}
            onClick={handleExportSolverXlsx}
          >
            <LucideIcon name="download" size={15} />
            <span>
              {exportFeedback === "xlsx"
                ? tLocale(locale, "v2.ui.42dd68e0", "Exported .xlsx")
                : tLocale(locale, "v2.ui.7f3f1045", "Export Excel")}
            </span>
          </button>
          <button
            type="button"
            className="v2-btn"
            disabled={status !== "complete" || solutions.length === 0}
            onClick={handleCopySolverMarkdown}
          >
            <LucideIcon name="file-text" size={15} />
            <span>
              {exportFeedback === "md"
                ? tLocale(locale, "v2.ui.315eeff3", "Copied Summary")
                : tLocale(locale, "board.economy.planner.copySummaryBtn", "Copy Summary")}
            </span>
          </button>
          <button type="button" className="v2-btn" onClick={handleCopyShareUrl}>
            <LucideIcon name="share-2" size={15} />
            <span>{shareCopied ? t("v2.copied") : t("v2.copyShareLink")}</span>
          </button>
          <button
            type="button"
            className="v2-btn"
            onClick={() => {
              const reset = createDefaultSolverFilterState();
              setFilterState(reset);
              setCustomSlotInput("");
              setPickerOpen(true);
              syncRoute(reset);
              invalidateResults(0);
            }}
          >
            <LucideIcon name="rotate-ccw" size={15} />
            <span>{tLocale(locale, "board.stateStatistics.reset", "Reset")}</span>
          </button>
        </div>
      </header>

      <SaveSolverPresetBar
        countryByTag={countryByTag}
        stateByKey={stateByKey}
        companyByKey={companyByKey}
        techByKey={techByKey}
        lawByKey={lawByKey}
        currentFilterState={filterState}
        selectedSolutionCompanies={selectedSolutionCompanies}
        onApplyFilterState={(next) => {
          setFilterState(next);
          setCustomSlotInput(
            !next.autoCompanyCount && next.companyCount > COMPANY_SOLVER_PRESET_MAX
              ? String(next.companyCount)
              : "",
          );
          syncRoute(next);
          invalidateResults(0);
        }}
      />

      {/* Main 3-Column Workbench */}
      <div className="v2-cs-grid">
        {/* LEFT SIDEBAR: Constraints & Filters */}
        <aside className="v2-ct-sidebar">
          {/* Company Slots */}
          <section className="v2-ct-panel">
            <div className="v2-ct-panel-head">
              <h3>{tLocale(locale, "v2.ui.4b63470d", "Company Slots")}</h3>
              <span className="v2-tag tnum">
                {filterState.autoCompanyCount
                  ? tLocale(locale, "v2.ui.d1947dab", "Auto Min")
                  : tLocale(locale, "v2.ui.a9e60ec2", "Exact {v0}", { v0: filterState.companyCount })}
              </span>
            </div>
            <div className="v2-ct-slot-track" role="group" aria-label={tLocale(locale, "v2.ui.800baff8", "Company slots")}>
              <button
                type="button"
                className={`v2-ct-pill-btn ${filterState.autoCompanyCount ? "is-active" : ""}`}
                aria-pressed={filterState.autoCompanyCount}
                onClick={() => {
                  setCustomSlotInput("");
                  updateFilter((prev) => ({
                    ...prev,
                    autoCompanyCount: true,
                    companyCount: Math.max(1, prev.requiredCompanies.length || 1),
                  }));
                }}
              >
                {tLocale(locale, "board.company.solverSlotAuto", "Auto")}
              </button>
              {Array.from({ length: COMPANY_SOLVER_PRESET_MAX }, (_, idx) => idx + 1).map((n) => {
                const active = !filterState.autoCompanyCount && filterState.companyCount === n;
                return (
                  <button
                    key={n}
                    type="button"
                    className={`v2-ct-pill-btn tnum ${active ? "is-active" : ""}`}
                    aria-pressed={active}
                    onClick={() => {
                      setCustomSlotInput("");
                      updateFilter((prev) => ({
                        ...prev,
                        autoCompanyCount: false,
                        companyCount: n,
                      }));
                    }}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
            <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: "var(--text-xs)" }}>
              <span className="v2-muted">{tLocale(locale, "board.company.solverSlotCustomLabel", "Custom (Mod)")}</span>
              <input
                type="number"
                className="v2-input"
                style={{ width: 84, height: 30, textAlign: "right" }}
                min={1}
                max={COMPANY_SOLVER_MAX_COMPANIES}
                value={customSlotInput}
                placeholder="8+"
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomSlotInput(val);
                  const parsed = Number.parseInt(val, 10);
                  if (Number.isFinite(parsed) && parsed >= 1) {
                    const clamped = Math.min(COMPANY_SOLVER_MAX_COMPANIES, parsed);
                    updateFilter((prev) => ({
                      ...prev,
                      autoCompanyCount: false,
                      companyCount: clamped,
                    }));
                  } else if (!val.trim()) {
                    updateFilter((prev) => ({
                      ...prev,
                      autoCompanyCount: true,
                      companyCount: Math.max(1, prev.requiredCompanies.length || 1),
                    }));
                  }
                }}
              />
            </label>
          </section>

          {/* Country Perspective */}
          <section className="v2-ct-panel">
            <div className="v2-ct-panel-head">
              <h3>{tLocale(locale, "v2.ui.ed1fe065", "Country Perspective")}</h3>
            </div>
            {selectedCountry ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <EntityPill
                    label={entityText(i18n, selectedCountry, "name", selectedCountry.tag)}
                    tagPrefix={selectedCountry.tag}
                    colorGroup={1}
                    href={buildHref(`/country/${encodeURIComponent(selectedCountry.tag)}`)}
                    onClick={() => navigate(`/country/${encodeURIComponent(selectedCountry.tag)}`)}
                  />
                  <button
                    type="button"
                    className="v2-icon-btn"
                    aria-label={tLocale(locale, "v2.ui.4287a50e", "Clear country")}
                    onClick={() => updateFilter((prev) => ({ ...prev, selectedCountryTag: "" }))}
                  >
                    <LucideIcon name="x" size={14} />
                  </button>
                </div>
                <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                  {tLocale(locale, "v2.ui.932a868f", "Only keeps unrestricted companies and those attainable by this country.")}
                </span>
              </div>
            ) : (
              <>
                <input
                  type="search"
                  className="v2-input"
                  value={countrySearch}
                  placeholder={tLocale(locale, "v2.ui.70bd1ed4", "Country / TAG (e.g. PRU)")}
                  onChange={(e) => setCountrySearch(e.target.value)}
                />
                {countryCandidates.length > 0 ? (
                  <div className="v2-ct-cand-list">
                    {countryCandidates.map((c) => (
                      <button
                        key={c.tag}
                        type="button"
                        className="v2-ct-cand-btn"
                        onClick={() => {
                          setCountrySearch("");
                          updateFilter((prev) => ({
                            ...prev,
                            selectedCountryTag: c.tag,
                            unrestrictedOnly: false,
                          }));
                        }}
                      >
                        <span className="v2-ct-tag-mono">{c.tag}</span>
                        <span>{entityText(i18n, c, "name", c.tag)}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </section>

          {/* Location / Region Scope Filter */}
          <details
            className="v2-ct-fold"
            open={
              (filterState.selectedStrategicRegions?.length || 0) > 0 ||
              (filterState.selectedStateRegions?.length || 0) > 0
                ? true
                : undefined
            }
          >
            <summary>
              <span>{tLocale(locale, "v2.ui.95d19cbb", "Region / State Scope")}</span>
              {(filterState.selectedStrategicRegions?.length || 0) +
                (filterState.selectedStateRegions?.length || 0) >
              0 ? (
                <span className="v2-tag is-accent tnum">
                  {(filterState.selectedStrategicRegions?.length || 0) +
                    (filterState.selectedStateRegions?.length || 0)}
                </span>
              ) : null}
            </summary>
            <div className="v2-ct-fold-body">
              <input
                type="search"
                className="v2-input"
                value={locationSearch}
                placeholder={tLocale(locale, "v2.ui.24cb9bdb", "Search strategic region or state…")}
                onFocus={() => setLocationFocused(true)}
                onBlur={() => window.setTimeout(() => setLocationFocused(false), 180)}
                onChange={(e) => setLocationSearch(e.target.value)}
              />
              {locationCandidates.strategic.length > 0 || locationCandidates.states.length > 0 ? (
                <div className="v2-ct-cand-list">
                  {locationCandidates.strategic.map((sr) => (
                    <button
                      key={sr.key}
                      type="button"
                      className="v2-ct-cand-btn"
                      onClick={() => {
                        setLocationSearch("");
                        updateFilter((prev) => ({
                          ...prev,
                          selectedStrategicRegions: [
                            ...new Set([...(prev.selectedStrategicRegions || []), sr.key]),
                          ],
                        }));
                      }}
                    >
                      <span className="v2-ct-tag-mono">{tLocale(locale, "v2.ui.6ad3933e", "SR")}</span>
                      <span>{entityText(i18n, sr, "name", sr.key)}</span>
                    </button>
                  ))}
                  {locationCandidates.states.map((st) => (
                    <button
                      key={st.key}
                      type="button"
                      className="v2-ct-cand-btn"
                      onClick={() => {
                        setLocationSearch("");
                        updateFilter((prev) => ({
                          ...prev,
                          selectedStateRegions: [
                            ...new Set([...(prev.selectedStateRegions || []), st.key]),
                          ],
                        }));
                      }}
                    >
                      <span className="v2-ct-tag-mono">{tLocale(locale, "v2.ui.9fc4118f", "State")}</span>
                      <span>{entityText(i18n, st, "name", st.key)}</span>
                    </button>
                  ))}
                </div>
              ) : null}

              {(filterState.selectedStrategicRegions?.length || 0) +
                (filterState.selectedStateRegions?.length || 0) >
              0 ? (
                <>
                  <div className="v2-ct-pill-flow">
                    {(filterState.selectedStrategicRegions || []).map((srKey) => (
                      <button
                        key={`sr:${srKey}`}
                        type="button"
                        className="v2-ct-pill-btn is-active"
                        onClick={() =>
                          updateFilter((prev) => ({
                            ...prev,
                            selectedStrategicRegions: (prev.selectedStrategicRegions || []).filter(
                              (k) => k !== srKey,
                            ),
                          }))
                        }
                      >
                        <span>{entityText(i18n, strategicByKey.get(srKey) || { key: srKey }, "name", srKey)}</span>
                        <span aria-hidden="true">×</span>
                      </button>
                    ))}
                    {(filterState.selectedStateRegions || []).map((stKey) => (
                      <button
                        key={`st:${stKey}`}
                        type="button"
                        className="v2-ct-pill-btn is-active"
                        onClick={() =>
                          updateFilter((prev) => ({
                            ...prev,
                            selectedStateRegions: (prev.selectedStateRegions || []).filter(
                              (k) => k !== stKey,
                            ),
                          }))
                        }
                      >
                        <span>{entityText(i18n, stateByKey.get(stKey) || { key: stKey }, "name", stKey)}</span>
                        <span aria-hidden="true">×</span>
                      </button>
                    ))}
                  </div>
                  <label className="v2-ct-check-row" style={{ marginTop: 4 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(filterState.strictLocationOnly)}
                      onChange={(e) =>
                        updateFilter((prev) => ({
                          ...prev,
                          strictLocationOnly: e.target.checked,
                        }))
                      }
                    />
                    <span>
                      {tLocale(locale, "v2.ui.3ca29f39", "Region-bound companies only (exclude generic)")}
                    </span>
                  </label>
                </>
              ) : (
                <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                  {tLocale(locale, "v2.ui.24bbe994", "Keeps generic companies plus regional companies matching chosen areas.")}
                </span>
              )}
            </div>
          </details>

          {/* Quick Rules */}
          <section className="v2-ct-panel">
            <div className="v2-ct-panel-head">
              <h3>{tLocale(locale, "v2.ui.45fea531", "Quick Rules")}</h3>
            </div>
            <div className="v2-ct-switch-stack">
              {[
                {
                  active: filterState.unrestrictedOnly,
                  label: tLocale(locale, "v2.ui.087e960d", "No Culture/Country Restriction"),
                  toggle: () =>
                    updateFilter((prev) => ({
                      ...prev,
                      unrestrictedOnly: !prev.unrestrictedOnly,
                      selectedCountryTag: !prev.unrestrictedOnly ? "" : prev.selectedCountryTag,
                    })),
                },
                {
                  active: filterState.excludeConstructionCompany,
                  label: tLocale(locale, "v2.ui.0ca4cc4d", "Exclude Construction Bloc Co."),
                  toggle: () =>
                    updateFilter((prev) => ({
                      ...prev,
                      excludeConstructionCompany: !prev.excludeConstructionCompany,
                    })),
                },
                {
                  active: filterState.excludeGenericCompanies,
                  label: tLocale(locale, "v2.ui.2c0910e6", "Exclude Generic Companies"),
                  toggle: () =>
                    updateFilter((prev) => ({
                      ...prev,
                      excludeGenericCompanies: !prev.excludeGenericCompanies,
                      selectedKinds: !prev.excludeGenericCompanies
                        ? prev.selectedKinds.filter((k) => k !== "generic")
                        : prev.selectedKinds,
                    })),
                },
                {
                  active: filterState.excludeEasterEggCompanies,
                  label: tLocale(locale, "v2.ui.c7306669", "Exclude Easter Egg Companies"),
                  toggle: () =>
                    updateFilter((prev) => ({
                      ...prev,
                      excludeEasterEggCompanies: !prev.excludeEasterEggCompanies,
                      selectedKinds: !prev.excludeEasterEggCompanies
                        ? prev.selectedKinds.filter((k) => k !== "easter_egg")
                        : prev.selectedKinds,
                    })),
                },
              ].map((rule) => (
                <button
                  key={rule.label}
                  type="button"
                  className={`v2-ct-switch-btn ${rule.active ? "is-active" : ""}`}
                  aria-pressed={rule.active}
                  onClick={rule.toggle}
                >
                  <span className="v2-ct-switch-dot" aria-hidden="true" />
                  <span>{rule.label}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Prestige Goods Filter */}
          <details className="v2-ct-fold" open={filterState.selectedPrestigeGoods.length > 0 ? true : undefined}>
            <summary>
              <span>{tLocale(locale, "nav.prestigeGoods", "Prestige Goods")}</span>
              {filterState.selectedPrestigeGoods.length > 0 ? (
                <span className="v2-tag is-accent">{filterState.selectedPrestigeGoods.length}</span>
              ) : null}
            </summary>
            <div className="v2-ct-fold-body">
              {groupedPrestigeGoods.map((group) => (
                <div key={group.category} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {t(`enum.goodCategory.${group.category}`, group.category)}
                  </span>
                  <div className="v2-ct-prestige-grid">
                    {group.items.map((pg) => {
                      const enabled = availablePrestigeKeySet.has(pg.key);
                      const checked = filterState.selectedPrestigeGoods.includes(pg.key);
                      const label = entityText(i18n, pg, "name", pg.key);
                      return (
                        <button
                          key={pg.key}
                          type="button"
                          disabled={!enabled}
                          className={`v2-ct-prestige-opt ${checked ? "is-selected" : ""} ${enabled ? "" : "is-disabled"}`}
                          title={label}
                          aria-label={label}
                          aria-pressed={checked}
                          onClick={() =>
                            updateFilter((prev) => ({
                              ...prev,
                              selectedPrestigeGoods: checked
                                ? prev.selectedPrestigeGoods.filter((k) => k !== pg.key)
                                : [...prev.selectedPrestigeGoods, pg.key],
                            }))
                          }
                        >
                          <EconomyImg icon={prestigeGoodIconUrls(pg, siteId)} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </details>

          {/* Kind, DLC & Mod Changes */}
          <details
            className="v2-ct-fold"
            open={
              filterState.selectedKinds.length > 0 ||
              filterState.selectedDlcs.length > 0 ||
              filterState.selectedModChanges.length > 0
                ? true
                : undefined
            }
          >
            <summary>
              <span>{tLocale(locale, "v2.ui.d32d17a5", "Kind & DLC")}</span>
              {filterState.selectedKinds.length +
                filterState.selectedDlcs.length +
                filterState.selectedModChanges.length >
              0 ? (
                <span className="v2-tag is-accent">
                  {filterState.selectedKinds.length +
                    filterState.selectedDlcs.length +
                    filterState.selectedModChanges.length}
                </span>
              ) : null}
            </summary>
            <div className="v2-ct-fold-body">
              {hasModChanges ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <strong style={{ fontSize: "var(--text-xs)" }}>{tLocale(locale, "v2.ui.a72dbad7", "Mod Tags")}</strong>
                  <div className="v2-ct-pill-flow">
                    {[
                      { key: "added", zh: "VC新增", en: "VC Added" },
                      { key: "adjusted", zh: "VC调整", en: "VC Adjusted" },
                    ].map((opt) => {
                      const active = filterState.selectedModChanges.includes(opt.key);
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          className={`v2-ct-pill-btn ${active ? "is-active" : ""}`}
                          onClick={() =>
                            updateFilter((prev) => ({
                              ...prev,
                              selectedModChanges: active
                                ? prev.selectedModChanges.filter((k) => k !== opt.key)
                                : [...prev.selectedModChanges, opt.key],
                            }))
                          }
                        >
                          {pickBilingualText(locale, opt.zh, opt.en)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <strong style={{ fontSize: "var(--text-xs)" }}>{tLocale(locale, "v2.ui.b3c224f8", "Company Kind")}</strong>
                <div className="v2-ct-pill-flow">
                  {COMPANY_KIND_OPTIONS.map((opt) => {
                    const active = filterState.selectedKinds.includes(opt.key);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        className={`v2-ct-pill-btn ${active ? "is-active" : ""}`}
                        onClick={() =>
                          updateFilter((prev) => ({
                            ...prev,
                            selectedKinds: active
                              ? prev.selectedKinds.filter((k) => k !== opt.key)
                              : [...prev.selectedKinds, opt.key],
                            excludeGenericCompanies:
                              !active && opt.key === "generic" ? false : prev.excludeGenericCompanies,
                            excludeEasterEggCompanies:
                              !active && opt.key === "easter_egg" ? false : prev.excludeEasterEggCompanies,
                          }))
                        }
                      >
                        {pickBilingualText(locale, opt.zh, opt.en)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <strong style={{ fontSize: "var(--text-xs)" }}>{tLocale(locale, "filter.active.dlc", "DLC")}</strong>
                <div className="v2-ct-dlc-row">
                  {COMPANY_DLC_OPTIONS.filter(
                    (opt) => presentDlcKeys.has(opt.key) || filterState.selectedDlcs.includes(opt.key),
                  ).map((opt) => {
                    const active = filterState.selectedDlcs.includes(opt.key);
                    const label = pickBilingualText(locale, opt.zh, opt.en);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        className={`v2-ct-dlc-btn ${active ? "is-active" : ""}`}
                        title={label}
                        aria-label={label}
                        aria-pressed={active}
                        onClick={() =>
                          updateFilter((prev) => ({
                            ...prev,
                            selectedDlcs: active
                              ? prev.selectedDlcs.filter((k) => k !== opt.key)
                              : [...prev.selectedDlcs, opt.key],
                          }))
                        }
                      >
                        <EconomyImg icon={dlcIconUrl(opt.icon)} />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </details>

          {/* Pin / Exclude Companies */}
          <details
            className="v2-ct-fold"
            open={filterState.requiredCompanies.length > 0 || filterState.excludedCompanies.length > 0 ? true : undefined}
          >
            <summary>
              <span>{tLocale(locale, "v2.ui.ce63819b", "Require / Exclude Companies")}</span>
              {filterState.requiredCompanies.length + filterState.excludedCompanies.length > 0 ? (
                <span className="v2-tag is-accent">
                  {filterState.requiredCompanies.length + filterState.excludedCompanies.length}
                </span>
              ) : null}
            </summary>
            <div className="v2-ct-fold-body">
              <input
                type="search"
                className="v2-input"
                value={constraintSearch}
                placeholder={tLocale(locale, "v2.ui.a0558241", "Search company to pin/exclude…")}
                onChange={(e) => setConstraintSearch(e.target.value)}
              />
              {constraintCandidates.length > 0 ? (
                <div className="v2-ct-cand-list">
                  {constraintCandidates.map((comp) => {
                    const isReq = filterState.requiredCompanies.includes(comp.key);
                    const isExc = filterState.excludedCompanies.includes(comp.key);
                    return (
                      <div key={comp.key} className="v2-ct-cand-row">
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                          <EconomyImg
                            icon={companyIconUrls(comp, siteId)}
                            style={{ height: 18, width: "auto" }}
                          />
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {entityText(i18n, comp, "name", comp.key)}
                          </span>
                        </span>
                        <span style={{ display: "inline-flex", gap: 4, flexShrink: 0 }}>
                          <button
                            type="button"
                            className={`v2-ct-pill-btn ${isReq ? "is-active" : ""}`}
                            style={{ minHeight: 24, padding: "0 6px" }}
                            onClick={() => handleToggleConstraint("require", comp.key)}
                          >
                            +
                          </button>
                          <button
                            type="button"
                            className={`v2-ct-pill-btn is-danger ${isExc ? "is-active" : ""}`}
                            style={{ minHeight: 24, padding: "0 6px" }}
                            onClick={() => handleToggleConstraint("exclude", comp.key)}
                          >
                            −
                          </button>
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              <div>
                <strong style={{ fontSize: "var(--text-xs)" }}>{tLocale(locale, "v2.ui.ba166f87", "Required")}</strong>
                <div className="v2-ct-pill-flow" style={{ marginTop: 4 }}>
                  {filterState.requiredCompanies.length === 0 ? (
                    <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                      {tLocale(locale, "religion.none", "None")}
                    </span>
                  ) : (
                    filterState.requiredCompanies.map((ck) => {
                      const comp = companyByKey.get(ck);
                      return (
                        <button
                          key={ck}
                          type="button"
                          className="v2-ct-pill-btn is-active"
                          onClick={() => handleToggleConstraint("require", ck)}
                        >
                          <span>{entityText(i18n, comp || { key: ck }, "name", ck)}</span>
                          <span aria-hidden="true">×</span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div>
                <strong style={{ fontSize: "var(--text-xs)" }}>{tLocale(locale, "v2.ui.55e8fada", "Excluded")}</strong>
                <div className="v2-ct-pill-flow" style={{ marginTop: 4 }}>
                  {filterState.excludedCompanies.length === 0 ? (
                    <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                      {tLocale(locale, "religion.none", "None")}
                    </span>
                  ) : (
                    filterState.excludedCompanies.map((ck) => {
                      const comp = companyByKey.get(ck);
                      return (
                        <button
                          key={ck}
                          type="button"
                          className="v2-ct-pill-btn is-danger is-active"
                          onClick={() => handleToggleConstraint("exclude", ck)}
                        >
                          <span>{entityText(i18n, comp || { key: ck }, "name", ck)}</span>
                          <span aria-hidden="true">×</span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </details>
        </aside>

        {/* CENTER COLUMN: Selected Targets, Building Picker, Results */}
        <section className="v2-ct-main">
          {/* Selected Targets + Execute Bar */}
          <div className="v2-ct-panel">
            <div className="v2-ct-panel-head">
              <div className="v2-ct-pill-flow" style={{ flex: 1 }}>
                <strong style={{ fontSize: "var(--text-xs)", color: "var(--vic-text-muted)" }}>
                  {tLocale(locale, "v2.ui.519d1668", "Selected Targets")}
                </strong>
                {filterState.selectedBuildings.length === 0 ? (
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "v2.ui.b9f02694", "Pick buildings below to cover")}
                  </span>
                ) : (
                  filterState.selectedBuildings.map((bk) => {
                    const b = buildingByKey.get(bk);
                    return (
                      <button
                        key={bk}
                        type="button"
                        className="v2-ct-pill-btn is-active"
                        onClick={() =>
                          updateFilter((prev) => ({
                            ...prev,
                            selectedBuildings: prev.selectedBuildings.filter((k) => k !== bk),
                          }))
                        }
                      >
                        {b ? (
                          <EconomyImg
                            icon={buildingIconUrls(b, siteId)}
                            style={{ height: 16, width: "auto" }}
                          />
                        ) : null}
                        <span>{entityText(i18n, b || { key: bk }, "name", bk)}</span>
                        <span aria-hidden="true">×</span>
                      </button>
                    );
                  })
                )}
              </div>
              <div style={{ display: "inline-flex", gap: 8, flexShrink: 0 }}>
                {filterState.selectedBuildings.length > 0 ? (
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={() => {
                      setPickerOpen(true);
                      updateFilter((prev) => ({
                        ...prev,
                        selectedBuildings: [],
                        selectedPrestigeGoods: [],
                      }));
                    }}
                  >
                    {tLocale(locale, "v2.ui.0c39168b", "Clear")}
                  </button>
                ) : null}
                {status === "running" ? (
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={stopSolving}
                  >
                    <LucideIcon name="square" size={13} />
                    <span>{tLocale(locale, "v2.ui.252b27d9", "Stop")}</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="v2-btn is-primary is-sm"
                  disabled={filterState.selectedBuildings.length === 0 || status === "running"}
                  onClick={runSolver}
                >
                  <LucideIcon name="play" size={14} />
                  <span>
                    {tLocale(locale, "v2.ui.1d346991", "Solve")}
                    {filterState.selectedBuildings.length > 0
                      ? ` (${filterState.selectedBuildings.length})`
                      : ""}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Target Building Picker */}
          <div className="v2-ct-panel">
            <div className="v2-ct-panel-head">
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <h2>{tLocale(locale, "v2.ui.f7b0b36d", "Select Target Buildings")}</h2>
                <span className="v2-tag tnum">
                  {filterState.selectedBuildings.length} / {totalBuildingCount}
                </span>
              </div>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`v2-ct-pill-btn ${showBuildingLabels ? "is-active" : ""}`}
                  aria-pressed={showBuildingLabels}
                  onClick={() => setShowBuildingLabels((v) => !v)}
                >
                  {showBuildingLabels
                    ? tLocale(locale, "v2.ui.b77e9931", "Compact Icons")
                    : tLocale(locale, "v2.ui.58576c0e", "Show Labels")}
                </button>
                <button
                  type="button"
                  className="v2-ct-pill-btn"
                  aria-expanded={pickerOpen}
                  onClick={() => setPickerOpen((v) => !v)}
                >
                  <span>{pickerOpen ? (tLocale(locale, "board.company.solverCollapsePicker", "Collapse")) : tLocale(locale, "board.company.solverExpandPicker", "Expand")}</span>
                  <LucideIcon name={pickerOpen ? "chevron-up" : "chevron-down"} size={14} />
                </button>
              </div>
            </div>

            {pickerOpen ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <input
                  type="search"
                  className="v2-input"
                  value={buildingSearch}
                  placeholder={tLocale(locale, "v2.ui.3dca9310", "Filter target buildings by name or key…")}
                  onChange={(e) => setBuildingSearch(e.target.value)}
                />
                {buildingGroups.map((group) => {
                  const q = buildingSearch.trim();
                  const visibleItems = q
                    ? group.items.filter(({ buildingKey }) => {
                        const b = buildingByKey.get(buildingKey);
                        const label = entityText(i18n, b || { key: buildingKey }, "name", buildingKey);
                        return matchesSearchWithPinyin(q, label, buildingKey);
                      })
                    : group.items;
                  if (visibleItems.length === 0) return null;
                  const selInGroup = group.items.filter((it) =>
                    selectedBuildingSet.has(it.buildingKey),
                  ).length;
                  return (
                    <div key={group.key} className="v2-cs-building-group">
                      <div className="v2-cs-building-group-head">
                        <strong>{t(group.labelKey, pickBilingualText(locale, group.labelZh, group.labelEn))}</strong>
                        <span className="tnum">
                          {selInGroup > 0 ? `${selInGroup} / ` : ""}
                          {visibleItems.length}
                        </span>
                      </div>
                      <div className={`v2-cs-building-grid ${showBuildingLabels ? "is-labeled" : ""}`}>
                        {visibleItems.map(({ buildingKey }) => {
                          const b = buildingByKey.get(buildingKey);
                          const label = entityText(i18n, b || { key: buildingKey }, "name", buildingKey);
                          const selected = selectedBuildingSet.has(buildingKey);
                          return (
                            <button
                              key={buildingKey}
                              type="button"
                              className={`v2-cs-building-btn ${showBuildingLabels ? "is-labeled" : ""} ${selected ? "is-selected" : ""}`}
                              title={label}
                              aria-label={label}
                              aria-pressed={selected}
                              onClick={() =>
                                updateFilter((prev) => {
                                  const nextSet = new Set(prev.selectedBuildings);
                                  if (nextSet.has(buildingKey)) nextSet.delete(buildingKey);
                                  else nextSet.add(buildingKey);
                                  return {
                                    ...prev,
                                    selectedBuildings: [...nextSet],
                                    autoCompanyCount: prev.autoCompanyCount,
                                    companyCount: prev.autoCompanyCount
                                      ? Math.max(1, prev.requiredCompanies.length || 1)
                                      : Math.max(prev.companyCount, prev.requiredCompanies.length || 1),
                                  };
                                })
                              }
                            >
                              <EconomyImg
                                icon={buildingIconUrls(b || { key: buildingKey }, siteId)}
                              />
                              {showBuildingLabels ? <span>{label}</span> : null}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>

          {/* Results Toolbar & Cards */}
          <div className="v2-ct-panel">
            <div className="v2-ct-panel-head">
              <strong style={{ fontSize: "var(--text-sm)" }} className="tnum">
                {statusText}
              </strong>
              <div style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                {status === "complete" && total > 0 ? (
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "var(--text-xs)" }}>
                    <span className="v2-muted">{tLocale(locale, "ui.sort", "Sort")}</span>
                    <select
                      className="v2-planner-select"
                      style={{ height: 30, fontSize: "var(--text-xs)" }}
                      value={filterState.sortBy}
                      onChange={(e) => handleSortChange(e.target.value as CompanySolverSortBy)}
                    >
                      <option value="default">{tLocale(locale, "v2.ui.7ffddc73", "Default (Extra Buildings)")}</option>
                      <option value="prestige">{tLocale(locale, "v2.ui.a07ab613", "Prestige Goods First")}</option>
                      <option value="unrestricted">{tLocale(locale, "v2.ui.7e9deb5e", "Unrestricted First")}</option>
                      <option value="no_extension">{tLocale(locale, "v2.ui.cd25719f", "No Extensions First")}</option>
                      <option value="incorporation">{tLocale(locale, "v2.ui.ba4cceff", "Fastest Incorporation")}</option>
                    </select>
                  </label>
                ) : null}

                {status === "complete" && total > 0 ? (
                  <div className="v2-ct-pagination">
                    <button
                      type="button"
                      className="v2-ct-pill-btn"
                      disabled={page <= 1}
                      onClick={() => handlePageChange(page - 1)}
                    >
                      ‹
                    </button>
                    <span>
                      {page} / {pageCount}
                    </span>
                    <button
                      type="button"
                      className="v2-ct-pill-btn"
                      disabled={page >= pageCount}
                      onClick={() => handlePageChange(page + 1)}
                    >
                      ›
                    </button>
                  </div>
                ) : null}
              </div>
            </div>

            {status === "complete" && truncated ? (
              <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-xs)" }}>
                {tLocale(locale, "v2.ui.0ab1e844", "Reached the {v0} result limit; add required companies or narrow filters.", { v0: formatNumber(DEFAULT_MAX_SOLVER_RESULTS, locale, 0) })}
              </p>
            ) : null}

            {/* Company Usage Summary */}
            {status === "complete" && companyUsage.length > 0 ? (
              <details className="v2-ct-fold">
                <summary>
                  <span>{tLocale(locale, "v2.ui.f786f9c7", "Company Usage Rate")}</span>
                  <span className="v2-tag tnum">{companyUsage.length}</span>
                </summary>
                <div className="v2-ct-fold-body" style={{ maxHeight: 260, overflowY: "auto" }}>
                  {companyUsage.map(({ companyKey, count }) => {
                    const comp = companyByKey.get(companyKey);
                    if (!comp) return null;
                    const pct = total > 0 ? Math.round((count / total) * 1000) / 10 : 0;
                    const isReq = filterState.requiredCompanies.includes(companyKey);
                    const isExc = filterState.excludedCompanies.includes(companyKey);
                    return (
                      <div key={companyKey} className="v2-cs-usage-row">
                        <div className="v2-cs-usage-bar" style={{ width: `${Math.min(100, pct)}%` }} />
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                          <EconomyImg
                            icon={companyIconUrls(comp, siteId)}
                            style={{ height: 18, width: "auto" }}
                          />
                          <span>{entityText(i18n, comp, "name", companyKey)}</span>
                        </span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }} className="tnum">
                          <span>
                            {count}/{total} · {pct}%
                          </span>
                          <button
                            type="button"
                            className={`v2-ct-pill-btn ${isReq ? "is-active" : ""}`}
                            style={{ minHeight: 22, padding: "0 6px" }}
                            onClick={() => handleToggleConstraint("require", companyKey)}
                          >
                            +
                          </button>
                          <button
                            type="button"
                            className={`v2-ct-pill-btn is-danger ${isExc ? "is-active" : ""}`}
                            style={{ minHeight: 22, padding: "0 6px" }}
                            onClick={() => handleToggleConstraint("exclude", companyKey)}
                          >
                            −
                          </button>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </details>
            ) : null}

            {/* Multi-Solution Side-by-Side Comparison Matrix */}
            {comparedSolutions.length > 0 ? (
              <div className="v2-cs-compare-panel">
                <div className="v2-cs-compare-head">
                  <strong style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "v2.ui.1d05a2d4", "Side-by-Side Comparison ({v0}/3)", { v0: comparedSolutions.length })}
                  </strong>
                  <button
                    type="button"
                    className="v2-ct-pill-btn"
                    style={{ minHeight: 24, padding: "0 8px" }}
                    onClick={() => setComparedSolutions([])}
                  >
                    {tLocale(locale, "v2.ui.434265ef", "Clear")}
                  </button>
                </div>
                <div className="v2-cs-compare-table-wrap">
                  <table className="v2-cs-compare-table">
                    <thead>
                      <tr>
                        <th>{tLocale(locale, "v2.ui.732240ad", "Metric")}</th>
                        {comparedSolutions.map((sol) => (
                          <th key={sol.companyKeys.join("|")}>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                              <span className="v2-tag is-accent tnum">#{sol.ordinal || "?"}</span>
                              <button
                                type="button"
                                className="v2-ct-pill-btn"
                                style={{ minHeight: 22, padding: "0 6px" }}
                                onClick={() => handleOpenInComposer(sol)}
                              >
                                {tLocale(locale, "board.company.solverImportComposerShort", "Composer")}
                              </button>
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>{tLocale(locale, "v2.ui.c2df9c9c", "Companies")}</td>
                        {comparedSolutions.map((sol) => (
                          <td key={sol.companyKeys.join("|")}>
                            {sol.companyKeys
                              .map((ck) => entityText(i18n, companyByKey.get(ck) || { key: ck }, "name", ck))
                              .join(" + ")}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td>{tLocale(locale, "v2.ui.7df4c0e7", "Slots / Extra")}</td>
                        {comparedSolutions.map((sol) => (
                          <td key={sol.companyKeys.join("|")} className="tnum">
                            {sol.companyKeys.length} / +{(sol.extraCoverageKeys || []).length}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td>{tLocale(locale, "nav.prestigeGoods", "Prestige Goods")}</td>
                        {comparedSolutions.map((sol) => {
                          const pKeys = [
                            ...new Set(
                              sol.companyKeys.flatMap((ck) => fallbackMetaRef.current.get(ck)?._prestigeKeys || []),
                            ),
                          ];
                          return (
                            <td key={sol.companyKeys.join("|")}>
                              {pKeys.length
                                ? pKeys
                                    .map((pk) => entityText(i18n, prestigeByKey.get(pk) || { key: pk }, "name", pk))
                                    .join(tLocale(locale, "ui.listSeparator", ", "))
                                : "—"}
                            </td>
                          );
                        })}
                      </tr>
                      <tr>
                        <td>{tLocale(locale, "v2.ui.4df38741", "Prosperity Count")}</td>
                        {comparedSolutions.map((sol) => {
                          const cnt = sol.companyKeys.reduce(
                            (sum, ck) => sum + (companyByKey.get(ck)?.prosperity_modifiers?.length || 0),
                            0,
                          );
                          return (
                            <td key={sol.companyKeys.join("|")} className="tnum">
                              {cnt}
                            </td>
                          );
                        })}
                      </tr>
                      <tr>
                        <td>{tLocale(locale, "v2.ui.3299898b", "Max Incorporation")}</td>
                        {comparedSolutions.map((sol) => {
                          const comps = sol.companyKeys
                            .map((ck) => companyByKey.get(ck))
                            .filter((c): c is CompanyRecord => Boolean(c));
                          const reqIncs = comps
                            .map((c) => evaluateCompanyIncorporationForCountry(c, selectedCountry, ruleCtx))
                            .filter((info) => info.requiresIncorporation);
                          const maxY = reqIncs.length
                            ? Math.max(...reqIncs.map((info) => Number(info.years) || 0))
                            : 0;
                          return (
                            <td key={sol.companyKeys.join("|")} className="tnum">
                              {!reqIncs.length
                                ? tLocale(locale, "v2.ui.3fe69ec9", "None")
                                : !selectedCountry
                                  ? tLocale(locale, "v2.ui.40b9bbbf", "Required")
                                  : maxY === 0
                                    ? tLocale(locale, "v2.ui.2a0e4e74", "0y (Owned)")
                                    : tLocale(locale, "v2.ui.ac8d50c2", "≤{v0}y", { v0: maxY })}
                            </td>
                          );
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {/* Solution Cards */}
            {status === "complete" && solutions.length === 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, margin: "6px 0" }}>
                <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                  {filterState.strictLocationOnly
                    ? tLocale(locale, "v2.ui.d647585d", "No region-bound company combinations can cover all selected buildings. Uncheck 'Region-bound companies only' to include generic companies.")
                    : tLocale(locale, "v2.ui.2d8ca226", "No company combinations can cover all selected buildings under current constraints.")}
                </p>
                {filterState.strictLocationOnly ? (
                  <div>
                    <button
                      type="button"
                      className="v2-ct-pill-btn is-active"
                      onClick={() => {
                        const next = { ...filterState, strictLocationOnly: false };
                        setFilterState(next);
                        syncRoute(next);
                        setPendingAutoSolve(true);
                      }}
                    >
                      {tLocale(locale, "v2.ui.bf7674af", "Include Generic Companies & Re-solve")}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : (
              <div
                className="v2-cs-solution-list"
                tabIndex={solutions.length > 0 ? 0 : undefined}
                aria-label={tLocale(locale, "v2.ui.97ee5f77", "Solver solutions (use Up/Down arrows to browse)")}
                onKeyDown={handleSolutionListKeyDown}
              >
                {solutions.map((sol, idx) => {
                  const ordinal = (page - 1) * COMPANY_SOLVER_PAGE_SIZE + idx + 1;
                  const solSig = sol.companyKeys.join("|");
                  const isCompared = comparedSolutions.some((item) => item.companyKeys.join("|") === solSig);
                  const solCompanies = sol.companyKeys
                    .map((k) => companyByKey.get(k))
                    .filter((c): c is CompanyRecord => Boolean(c));
                  const isActive =
                    selectedSolution?.companyKeys.join("|") === solSig;
                  const fixedSet = new Set(
                    solCompanies.flatMap((c) => (c.building_types || []).map(refKey).filter(Boolean)),
                  );
                  const extraKeys = [...fixedSet].filter((k) => !selectedBuildingSet.has(k));
                  const prestigeList = [
                    ...new Map(
                      solCompanies
                        .flatMap((c) => c.possible_prestige_goods || [])
                        .map((item) => [refKey(item), item] as const),
                    ).values(),
                  ].filter((item) => Boolean(refKey(item)));

                  const incInfos = solCompanies.map((c) =>
                    evaluateCompanyIncorporationForCountry(c, selectedCountry, ruleCtx),
                  );
                  const reqIncs = incInfos.filter((info) => info.requiresIncorporation);
                  const maxIncYears = reqIncs.length
                    ? Math.max(...reqIncs.map((info) => Number(info.years) || 0))
                    : 0;

                  return (
                    <article
                      key={solSig}
                      data-sol-sig={solSig}
                      className={`v2-cs-card ${isActive ? "is-active" : ""}`}
                      onClick={() => setSelectedSolution({ ...sol, ordinal })}
                    >
                      <div className="v2-cs-card-head">
                        <div style={{ display: "inline-flex", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                          <span className="v2-tag is-accent tnum">#{ordinal}</span>
                          <strong style={{ fontSize: "var(--text-sm)" }}>
                            {tLocale(locale, "v2.ui.95ad8cc9", "Plan {v0}", { v0: ordinal })}
                          </strong>
                          <span className="v2-tag tnum">
                            {tLocale(locale, "v2.ui.21f89f9c", "{v0} cos.", { v0: solCompanies.length })}
                          </span>
                          {extraKeys.length > 0 ? (
                            <span className="v2-tag tnum">
                              +{extraKeys.length} {tLocale(locale, "board.company.solverExtraBuildingsShort", "extra")}
                            </span>
                          ) : null}
                          {filterState.sortBy === "incorporation" ? (
                            <span
                              className={`v2-ct-inc-pill ${
                                !reqIncs.length || (selectedCountry && maxIncYears === 0)
                                  ? "is-fast"
                                  : maxIncYears <= 5
                                    ? "is-fast"
                                    : maxIncYears <= 15
                                      ? "is-mid"
                                      : "is-slow"
                              }`}
                            >
                              {!reqIncs.length
                                ? tLocale(locale, "v2.ui.45f1bb1f", "No Incorp.")
                                : !selectedCountry
                                  ? tLocale(locale, "v2.ui.e433bb63", "Needs Incorp.")
                                  : maxIncYears === 0
                                    ? tLocale(locale, "v2.ui.baad75dc", "Incorporated")
                                    : tLocale(locale, "v2.ui.9e75a2ce", "≤{v0}y", { v0: maxIncYears })}
                            </span>
                          ) : null}
                        </div>

                        <div style={{ display: "inline-flex", gap: 6 }}>
                          <button
                            type="button"
                            className={`v2-ct-pill-btn ${isCompared ? "is-active" : ""}`}
                            aria-pressed={isCompared}
                            title={tLocale(locale, "v2.ui.83ea396c", "Compare up to 3 solutions")}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleCompareSolution(sol, ordinal);
                            }}
                          >
                            <LucideIcon name="git-compare" size={13} />
                            <span>{isCompared ? (tLocale(locale, "v2.ui.c9ad00a5", "Compared")) : tLocale(locale, "v2.ui.de259870", "Compare")}</span>
                          </button>
                          <button
                            type="button"
                            className="v2-ct-pill-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenInComposer(sol);
                            }}
                          >
                            <LucideIcon name="combine" size={13} />
                            <span>{tLocale(locale, "board.company.solverImportComposerShort", "Composer")}</span>
                          </button>
                          {isRouteSupportedBySite(manifest, "/building/planner") ? (
                            <button
                              type="button"
                              className="v2-ct-pill-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenInPlanner(sol);
                              }}
                            >
                              <LucideIcon name="factory" size={13} />
                              <span>{t("v2.company.sendToPlannerShort", "Planner")}</span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="v2-icon-btn"
                            aria-label={tLocale(locale, "v2.ui.2677cdb3", "Inspect solution")}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedSolution({ ...sol, ordinal });
                              detailColRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                            }}
                          >
                            <LucideIcon name="arrow-right" size={14} />
                          </button>
                        </div>
                      </div>

                      <div className="v2-cs-card-companies">
                        {solCompanies.map((comp) => {
                          const label = entityText(i18n, comp, "name", comp.key);
                          const cRoute = `/company/${encodeURIComponent(comp.key)}`;
                          return (
                            <span key={comp.key} className="v2-cs-company-chip">
                              <a
                                className="v2-cs-company-chip-link"
                                href={buildHref(cRoute)}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                                  e.preventDefault();
                                  navigate(cRoute);
                                }}
                              >
                                <EconomyImg icon={companyIconUrls(comp, siteId)} />
                                <span>{label}</span>
                              </a>
                              <button
                                type="button"
                                className="v2-cs-company-chip-exc"
                                title={tLocale(locale, "v2.ui.9c3cfd40", "Exclude {v0}", { v0: label })}
                                aria-label={tLocale(locale, "v2.ui.9c3cfd40", "Exclude {v0}", { v0: label })}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleConstraint("exclude", comp.key);
                                }}
                              >
                                ×
                              </button>
                            </span>
                          );
                        })}
                      </div>

                      {prestigeList.length > 0 ? (
                        <div className="v2-ct-pill-flow">
                          {prestigeList.map((pgItem) => {
                            const pk = refKey(pgItem);
                            const pgRec = prestigeByKey.get(pk);
                            const label = entityText(i18n, pgRec || { key: pk }, "name", pk);
                            const icon = prestigeGoodIconUrls(pgRec || { key: pk }, siteId);
                            return (
                              <EntityPill
                                key={pk}
                                label={label}
                                colorGroup={3}
                                iconSrc={icon.src}
                                iconFallbackSrc={icon.fallback}
                                interactive={false}
                              />
                            );
                          })}
                        </div>
                      ) : null}

                      <div className="v2-cs-card-buildings">
                        <span className="v2-cs-bicon-strip">
                          {filterState.selectedBuildings.map((bk) => {
                            const b = buildingByKey.get(bk);
                            return (
                              <EconomyImg
                                key={bk}
                                icon={buildingIconUrls(b || { key: bk }, siteId)}
                                title={entityText(i18n, b || { key: bk }, "name", bk)}
                              />
                            );
                          })}
                        </span>
                        {extraKeys.length > 0 ? (
                          <span className="v2-cs-bicon-strip is-extra">
                            {extraKeys.map((bk) => {
                              const b = buildingByKey.get(bk);
                              return (
                                <EconomyImg
                                  key={bk}
                                  icon={buildingIconUrls(b || { key: bk }, siteId)}
                                  title={entityText(i18n, b || { key: bk }, "name", bk)}
                                />
                              );
                            })}
                          </span>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT STICKY COLUMN: Selected Solution Detail */}
        <aside className="v2-ct-sticky-col" ref={detailColRef}>
          <div className="v2-ct-panel">
            {!selectedSolution ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <h2>{tLocale(locale, "v2.ui.a1a956d8", "Solution Detail")}</h2>
                <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                  {tLocale(locale, "v2.ui.264113ca", "Select any solution card to inspect company buildings, prestige goods, prosperity modifiers, and script conditions.")}
                </p>
                <ol className="v2-muted" style={{ margin: 0, paddingLeft: 18, fontSize: "var(--text-xs)", display: "flex", flexDirection: "column", gap: 5 }}>
                  <li>{tLocale(locale, "v2.ui.d2445e27", "Pick target buildings to cover in the center panel.")}</li>
                  <li>{tLocale(locale, "v2.ui.09e9488a", "Adjust company slots, country perspective, prestige goods, or pin/exclude rules on the left.")}</li>
                  <li>{tLocale(locale, "v2.ui.b824df0c", "Click Solve, then inspect script triggers or send any plan to Composer.")}</li>
                </ol>
              </div>
            ) : (
              <>
                <div className="v2-ct-panel-head">
                  <div>
                    <h2>
                      {tLocale(locale, "v2.ui.95ad8cc9", "Plan {v0}", { v0: selectedSolution.ordinal || 1 })}
                    </h2>
                    <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                      {tLocale(locale, "v2.ui.b265584f", "{v0} companies · {v1} targets", { v0: selectedSolutionCompanies.length, v1: filterState.selectedBuildings.length })}
                    </span>
                  </div>
                  <div style={{ display: "inline-flex", flexWrap: "wrap", gap: 6 }}>
                    {selectedSolutionCompanies.length > 1 ? (
                      <button
                        type="button"
                        className="v2-ct-pill-btn"
                        onClick={() => setExpandAllConditions((v) => !v)}
                      >
                        {expandAllConditions
                          ? tLocale(locale, "v2.ui.c69e3c2e", "Collapse Extra")
                          : tLocale(locale, "v2.ui.01c1b268", "Expand All Conditions")}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="v2-btn is-primary is-sm"
                      onClick={() => handleOpenInComposer(selectedSolution)}
                    >
                      <LucideIcon name="combine" size={14} />
                      <span>{tLocale(locale, "v2.ui.c8adc312", "Open in Composer")}</span>
                    </button>
                    {isRouteSupportedBySite(manifest, "/building/planner") ? (
                      <button
                        type="button"
                        className="v2-btn is-sm"
                        onClick={() => handleOpenInPlanner(selectedSolution)}
                      >
                        <LucideIcon name="factory" size={14} />
                        <span>{t("v2.company.sendToPlanner", "Send to Industry Planner")}</span>
                      </button>
                    ) : null}
                  </div>
                </div>

                {selectedSolutionCompanies.map((comp, idx) => {
                  const cLabel = entityText(i18n, comp, "name", comp.key);
                  const cRoute = `/company/${encodeURIComponent(comp.key)}`;
                  const fixedKeys = (comp.building_types || []).map(refKey).filter(Boolean);
                  const selectedExtKeys = selectedSolution.selectedExtensionKeys[idx] || [];
                  const allExtKeys = [
                    ...new Set(normalizeCompanyChoiceGroups(comp).flatMap((g) => g.options)),
                  ];
                  const altExtKeys = allExtKeys.filter((k) => !selectedExtKeys.includes(k));
                  const refs = extractCompanyRestrictionRefs(comp, ruleCtx);
                  const prereqs = getCompanySpecialPrerequisiteBadges(comp);
                  const modChange = normalizeModChange(comp, siteId);
                  const scriptSections = buildCompanyScriptSections(comp, locale);

                  return (
                    <article
                      key={comp.key}
                      style={{
                        border: "1px solid var(--ct-border)",
                        borderRadius: "var(--card-radius)",
                        padding: 12,
                        background: "var(--ct-bg-soft)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 10,
                        minWidth: 0,
                        overflow: "hidden",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                        <EconomyImg
                          icon={companyIconUrls(comp, siteId)}
                          style={{ height: 34, width: "auto", flexShrink: 0 }}
                        />
                        <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                          <a
                            href={buildHref(cRoute)}
                            style={{
                              color: "var(--vic-text-primary)",
                              fontWeight: 700,
                              textDecoration: "none",
                            }}
                            onClick={(e) => {
                              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                              e.preventDefault();
                              navigate(cRoute);
                            }}
                          >
                            {cLabel}
                          </a>
                          <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 2, minWidth: 0 }}>
                            <span
                              className="v2-muted"
                              style={{
                                fontSize: "var(--text-xs)",
                                fontFamily: "var(--font-mono)",
                                overflowWrap: "anywhere",
                                wordBreak: "break-word",
                                maxWidth: "100%",
                              }}
                            >
                              {comp.key}
                            </span>
                            {modChange ? (
                              <span className="v2-tag is-accent">
                                {modChange.source} {modChange.kind === "added" ? (tLocale(locale, "board.company.diffAdded", "Added")) : tLocale(locale, "v2.ui.064b1dc6", "Adjusted")}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <dl className="v2-ct-field-grid">
                        <dt>{tLocale(locale, "v2.ui.c7008d9b", "Fixed")}</dt>
                        <dd>
                          <div className="v2-ct-pill-flow">
                            {fixedKeys.map((bk) => {
                              const b = buildingByKey.get(bk);
                              const icon = buildingIconUrls(b || { key: bk }, siteId);
                              const bRoute = `/building/${encodeURIComponent(bk)}`;
                              return (
                                <EntityPill
                                  key={bk}
                                  label={entityText(i18n, b || { key: bk }, "name", bk)}
                                  colorGroup={3}
                                  iconSrc={icon.src}
                                  iconFallbackSrc={icon.fallback}
                                  href={buildHref(bRoute)}
                                  onClick={() => navigate(bRoute)}
                                />
                              );
                            })}
                          </div>
                        </dd>

                        {selectedExtKeys.length > 0 ? (
                          <>
                            <dt>{tLocale(locale, "v2.ui.28bc5174", "Selected Ext.")}</dt>
                            <dd>
                              <div className="v2-ct-pill-flow">
                                {selectedExtKeys.map((bk) => {
                                  const b = buildingByKey.get(bk);
                                  const icon = buildingIconUrls(b || { key: bk }, siteId);
                                  const bRoute = `/building/${encodeURIComponent(bk)}`;
                                  return (
                                    <EntityPill
                                      key={bk}
                                      label={entityText(i18n, b || { key: bk }, "name", bk)}
                                      colorGroup={3}
                                      iconSrc={icon.src}
                                      iconFallbackSrc={icon.fallback}
                                      href={buildHref(bRoute)}
                                      onClick={() => navigate(bRoute)}
                                    />
                                  );
                                })}
                              </div>
                            </dd>
                          </>
                        ) : null}

                        {altExtKeys.length > 0 ? (
                          <>
                            <dt>{tLocale(locale, "v2.ui.3893514d", "Alt. Ext.")}</dt>
                            <dd>
                              <div className="v2-ct-pill-flow">
                                {altExtKeys.map((bk) => {
                                  const b = buildingByKey.get(bk);
                                  const icon = buildingIconUrls(b || { key: bk }, siteId);
                                  const bRoute = `/building/${encodeURIComponent(bk)}`;
                                  return (
                                    <EntityPill
                                      key={bk}
                                      label={entityText(i18n, b || { key: bk }, "name", bk)}
                                      colorGroup={3}
                                      iconSrc={icon.src}
                                      iconFallbackSrc={icon.fallback}
                                      href={buildHref(bRoute)}
                                      onClick={() => navigate(bRoute)}
                                    />
                                  );
                                })}
                              </div>
                            </dd>
                          </>
                        ) : null}

                        <dt>{tLocale(locale, "v2.ui.443533e4", "Prestige")}</dt>
                        <dd>
                          <div className="v2-ct-pill-flow">
                            {(comp.possible_prestige_goods || []).length === 0 ? (
                              <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                                {tLocale(locale, "religion.none", "None")}
                              </span>
                            ) : (
                              (comp.possible_prestige_goods || []).map((pgRef) => {
                                const pk = refKey(pgRef);
                                const pg = prestigeByKey.get(pk);
                                const icon = prestigeGoodIconUrls(pg || { key: pk }, siteId);
                                const pgRoute = pg
                                  ? `/goods/prestige/${encodeURIComponent(pk)}`
                                  : "";
                                return (
                                  <EntityPill
                                    key={pk}
                                    label={entityText(i18n, pg || { key: pk }, "name", pk)}
                                    colorGroup={3}
                                    iconSrc={icon.src}
                                    iconFallbackSrc={icon.fallback}
                                    href={pgRoute ? buildHref(pgRoute) : undefined}
                                    onClick={pgRoute ? () => navigate(pgRoute) : undefined}
                                    interactive={Boolean(pgRoute)}
                                  />
                                );
                              })
                            )}
                          </div>
                        </dd>

                        <dt>{tLocale(locale, "v2.ui.35aa7600", "Prosperity")}</dt>
                        <dd>
                          <div className="v2-ct-pill-flow">
                            {(comp.prosperity_modifiers || []).length === 0 ? (
                              <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                                {tLocale(locale, "religion.none", "None")}
                              </span>
                            ) : (
                              (comp.prosperity_modifiers || []).map((mod, mIdx) => {
                                const tone = resolveEconomyModifierTone(mod);
                                const label = entityText(i18n, mod, "name", mod.key);
                                const val = formatEconomyModifierValue(mod, i18n);
                                return (
                                  <span
                                    key={`${mod.key}:${mIdx}`}
                                    className="v2-tag tnum"
                                    style={{
                                      color:
                                        tone === "positive"
                                          ? "var(--vic-positive)"
                                          : tone === "negative"
                                            ? "var(--vic-negative)"
                                            : undefined,
                                    }}
                                  >
                                    {label} {val}
                                  </span>
                                );
                              })
                            )}
                          </div>
                        </dd>

                        {refs.countries.length > 0 || refs.cultures.length > 0 || prereqs.length > 0 ? (
                          <>
                            <dt>{tLocale(locale, "v2.ui.2e459446", "Restrictions")}</dt>
                            <dd>
                              <div className="v2-ct-pill-flow">
                                {refs.countries.map((item) => {
                                  const tag = item.tag || item.key;
                                  const cRec = countryByTag.get(tag);
                                  const routeP = cRec ? `/country/${encodeURIComponent(tag)}` : "";
                                  return (
                                    <EntityPill
                                      key={`ctry:${tag}`}
                                      label={entityText(i18n, cRec || item, "name", tag)}
                                      tagPrefix={tag}
                                      colorGroup={1}
                                      href={routeP ? buildHref(routeP) : undefined}
                                      onClick={routeP ? () => navigate(routeP) : undefined}
                                      interactive={Boolean(routeP)}
                                    />
                                  );
                                })}
                                {refs.cultures.map((item) => {
                                  const isReal = !item.isTrait && cultureByKey.has(item.key);
                                  const routeP = isReal ? `/culture/${encodeURIComponent(item.key)}` : "";
                                  return (
                                    <EntityPill
                                      key={`cul:${item.key}`}
                                      label={entityText(i18n, cultureByKey.get(item.key) || item, "name", item.key)}
                                      colorGroup={10}
                                      iconSrc={
                                        isReal
                                          ? "/assets/concept-icons/state_homelands.png"
                                          : "/assets/concept-icons/culture_icon.png"
                                      }
                                      href={routeP ? buildHref(routeP) : undefined}
                                      onClick={routeP ? () => navigate(routeP) : undefined}
                                      interactive={Boolean(routeP)}
                                    />
                                  );
                                })}
                                {prereqs.map((pk) => {
                                  const lbl = COMPANY_PREREQ_LABELS[pk];
                                  return (
                                    <EntityPill
                                      key={`pre:${pk}`}
                                      label={lbl ? (pickBilingualText(locale, lbl.zh, lbl.en)) : pk}
                                      colorGroup={4}
                                      interactive={false}
                                    />
                                  );
                                })}
                              </div>
                            </dd>
                          </>
                        ) : null}
                      </dl>

                      {scriptSections.length > 0 ? (
                        <PdxScriptCard
                          sections={scriptSections}
                          scope="country"
                          selfEntityKey={comp.key}
                          defaultOpen={idx === 0 || expandAllConditions}
                          compact
                          summaryLabel={tLocale(locale, "board.company.interpretedConditions", "Conditions & Triggers")}
                        />
                      ) : null}
                    </article>
                  );
                })}
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
