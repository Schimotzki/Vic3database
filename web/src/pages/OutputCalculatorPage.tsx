import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { EMPLOYEE_BONUS_PRESETS, SignedPercentInput } from "@/components/economy/SignedPercentInput";
import { SaveOutputCalcPresetBar } from "@/components/save/SaveToolBars";
import { WideDialog } from "@/components/WideDialog";
import { useApp } from "@/core/app-context";
import { trackToolAction } from "@/core/telemetry";
import { getPmGroupMethodKeys } from "@/core/domain/economy-boards-engine";
import {
  loadEconomyEngine,
  type BuildingMetricsResult,
  type EconomyCalcApi,
  type OutputCalcScenario,
  type OutputCalcState,
  type ScenarioDiffResult,
} from "@/core/domain/economy-engine";
import { entityIconUrl, entityText, formatNumber, localizedCompare, tLocale } from "@/core/i18n";
import { siteDisplayTitle } from "@/core/site-manifest";
import type { BuildingRecord, GoodRecord, Locale, ProductionMethodGroupRecord, ProductionMethodRecord } from "@/core/types";

const SLOT_LETTERS = ["A", "B", "C", "D"];

function formatMoney(value: number | null | undefined, locale: Locale, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const sign = value < 0 ? "-" : "";
  return `${sign}£${formatNumber(Math.abs(value), locale, digits)}`;
}

function formatSignedMoney(value: number | null | undefined, locale: Locale, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  return `${sign}£${formatNumber(Math.abs(value), locale, digits)}`;
}

function formatSignedPct(ratio: number | null | undefined, locale: Locale, digits = 1): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "—";
  const pct = ratio * 100;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${formatNumber(pct, locale, digits)}%`;
}

function createDefaultScenario(
  calc: EconomyCalcApi,
  building: BuildingRecord,
  pmGroupByKey: Map<string, ProductionMethodGroupRecord>,
  pmByKey: Map<string, ProductionMethodRecord>,
  seq: number,
): OutputCalcScenario {
  return {
    id: `out_${seq}`,
    buildingKey: building.key,
    level: 1,
    methodKeys: calc.defaultMethodsForBuilding(building, pmGroupByKey, pmByKey),
    localThroughput: 0,
    localOutputBonus: 0,
    localEmployeeBonus: 0,
    economyOfScaleCap: 20,
    activeDecrees: [],
    selectedStateKey: "",
    companyKey: "",
    companyUseAutoBonus: true,
    companyBonusPct: null,
    companyOwnershipPct: 100,
    companyProsperityKeys: [],
    activeTechnologyKeys: [],
  };
}

/**
 * Phase 1 Benchmark Tool: Output Calculator (/building/output).
 * Strictly enforces:
 * - Zero <a> navigation links inside parameter/PM controls
 * - Sticky right-side real-time results pane on desktop + jump button on narrow screens
 * - Smooth slider updates via React state without destroying slider focus
 * - 100% backward-compatible URL query parameter encode/decode via reused `economy-calc.js`
 */
export function OutputCalculatorPage() {
  const { route, manifest, locale, dataset, i18n, ensureChunks, navigate, buildHref, t } = useApp();
  const [engine, setEngine] = useState<EconomyCalcApi | null>(null);
  const [loading, setLoading] = useState(true);
  const [calcState, setCalcState] = useState<OutputCalcState | null>(null);
  const [buildingSearch, setBuildingSearch] = useState("");
  const [copied, setCopied] = useState(false);
  const [matrixRowGood, setMatrixRowGood] = useState("");
  const [matrixColGood, setMatrixColGood] = useState("");
  const [matrixModalOpen, setMatrixModalOpen] = useState(false);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const seqRef = useRef(1);
  const initializedForKeyRef = useRef("");
  const telemetryCtxRef = useRef({ siteId: manifest.id, locale });
  telemetryCtxRef.current = { siteId: manifest.id, locale };
  const openedSiteRef = useRef<string | null>(null);
  const calcHydratedRef = useRef(false);

  useEffect(() => {
    if (openedSiteRef.current === manifest.id) return;
    openedSiteRef.current = manifest.id;
    calcHydratedRef.current = false;
    trackToolAction({
      siteId: manifest.id,
      locale: telemetryCtxRef.current.locale,
      tool: "output_calc",
      action: "open",
    });
  }, [manifest.id]);

  useEffect(() => {
    if (!calcState) return;
    if (!calcHydratedRef.current) {
      calcHydratedRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      const ctx = telemetryCtxRef.current;
      trackToolAction({ siteId: ctx.siteId, locale: ctx.locale, tool: "output_calc", action: "calc" });
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [calcState]);

  // Sub-board document title rule
  useEffect(() => {
    const siteName = siteDisplayTitle(manifest, locale);
    const title = tLocale(locale, "nav.outputCalculator", "Output Calculator");
    document.title = `${title} - ${siteName}`;
  }, [manifest, locale, i18n]);

  // Concurrently load economy chunks + pure algorithm engine
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      ensureChunks(["building", "goods", "region", "company", "technology"]),
      loadEconomyEngine(),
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
  const pmGroups = dataset?.productionMethodGroups ?? [];
  const pms = dataset?.productionMethods ?? [];
  const goods = dataset?.goods ?? [];
  const stateRegions = dataset?.stateRegions ?? [];
  const companies = dataset?.companies ?? [];
  const technologies = dataset?.technologies ?? [];

  const buildingByKey = useMemo(() => new Map(buildings.map((b) => [b.key, b])), [buildings]);
  const buildingGroupByKey = useMemo(
    () => new Map((dataset?.buildingGroups ?? []).map((g) => [String(g.key || ""), g])),
    [dataset?.buildingGroups],
  );
  const pmGroupByKey = useMemo(() => new Map(pmGroups.map((g) => [g.key, g])), [pmGroups]);
  const pmByKey = useMemo(() => new Map(pms.map((m) => [m.key, m])), [pms]);
  const goodByKey = useMemo(() => new Map(goods.map((g) => [g.key, g])), [goods]);
  const stateByKey = useMemo(() => new Map(stateRegions.map((s) => [s.key, s])), [stateRegions]);
  const companyByKey = useMemo(() => new Map(companies.map((c) => [c.key, c])), [companies]);
  const techByKey = useMemo(
    () => new Map(technologies.map((tech) => [tech.key, tech])),
    [technologies],
  );

  const selectableBuildings = useMemo(() => {
    if (!engine) return [];
    return buildings
      .filter((b) => !engine.isExcludedPlannerBuilding(b))
      .sort((a, b) =>
        localizedCompare(entityText(i18n, a, "name", a.key), entityText(i18n, b, "name", b.key), locale),
      );
  }, [buildings, engine, i18n, locale]);

  // Initialize state from URL query (100% compatible with 1.x share links)
  useEffect(() => {
    if (!engine || buildings.length === 0) return;
    const initSig = `${manifest.id}:${dataset?.version || ""}`;
    if (initializedForKeyRef.current === initSig && calcState) return;
    initializedForKeyRef.current = initSig;

    const decoded = engine.decodeOutputCalcQuery(route.query, {
      buildingByKey,
      productionMethodGroupByKey: pmGroupByKey,
      productionMethodByKey: pmByKey,
      goodByKey,
      stateRegionByKey: stateByKey,
      companyByKey,
      technologyByKey: techByKey,
    });

    if (decoded.scenarios.length > 0) {
      seqRef.current = decoded.scenarios.length + 1;
      setCalcState(decoded);
      return;
    }

    const defaultBuilding =
      buildingByKey.get("building_tooling_workshop") ||
      buildingByKey.get("building_steel_mill") ||
      selectableBuildings[0] ||
      buildings[0];

    if (defaultBuilding) {
      seqRef.current = 2;
      setCalcState({
        ...decoded,
        scenarios: [createDefaultScenario(engine, defaultBuilding, pmGroupByKey, pmByKey, 1)],
        activeIndex: 0,
        baselineIndex: 0,
      });
    }
  }, [
    engine,
    buildings,
    buildingByKey,
    pmGroupByKey,
    pmByKey,
    goodByKey,
    stateByKey,
    companyByKey,
    techByKey,
    selectableBuildings,
    route.query,
    manifest.id,
    dataset?.version,
    calcState,
  ]);

  // Sync URL query on state changes (debounced lightly so dragging sliders stays silky smooth)
  useEffect(() => {
    if (!engine || !calcState || buildings.length === 0) return;
    const timer = window.setTimeout(() => {
      const encoded = engine.encodeOutputCalcStateToQuery(calcState, {
        buildingByKey,
        productionMethodGroupByKey: pmGroupByKey,
        productionMethodByKey: pmByKey,
      });
      if (encoded.toString() !== route.query.toString()) {
        navigate("/building/output", { query: encoded, replace: true });
      }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [engine, calcState, buildings.length, buildingByKey, pmGroupByKey, pmByKey, route.query, navigate]);

  const buildMetricsArgs = useCallback(
    (scenario: OutputCalcScenario, st: OutputCalcState) => {
      const building = buildingByKey.get(scenario.buildingKey);
      if (!building) return null;
      const selectedState = scenario.selectedStateKey ? stateByKey.get(scenario.selectedStateKey) : null;
      return {
        building,
        level: scenario.level,
        methodKeys: scenario.methodKeys,
        productionMethodGroupByKey: pmGroupByKey,
        productionMethodByKey: pmByKey,
        goodByKey,
        buildingGroupByKey,
        priceOffsets: st.priceOffsets,
        globalThroughput: st.globalThroughput,
        globalOutputBonus: st.globalOutputBonus,
        globalEmployeeBonus: st.globalEmployeeBonus ?? 0,
        localThroughput: scenario.localThroughput,
        localOutputBonus: scenario.localOutputBonus,
        localEmployeeBonus: scenario.localEmployeeBonus ?? 0,
        economyOfScaleCap: scenario.economyOfScaleCap,
        avgWeeklyWage: st.avgWeeklyWage,
        throughputModifiers: {
          activeDecrees: scenario.activeDecrees,
          decreeTier: st.decreeTier,
          activePrinciples: st.activePrinciples,
          countryRank: st.countryRank,
          prestigeRank: st.prestigeRank,
          totalRankedCountries: 291,
          companyThroughputConfigs: scenario.companyKey
            ? [
                {
                  companyKey: scenario.companyKey,
                  useAutoBonus: scenario.companyUseAutoBonus,
                  bonusPct: scenario.companyBonusPct,
                  ownershipPct: scenario.companyOwnershipPct,
                  selectedExtensions: [scenario.buildingKey],
                },
              ]
            : [],
          companyProsperityKeys: scenario.companyProsperityKeys,
          companyByKey,
          activeTechnologyKeys: scenario.activeTechnologyKeys ?? [],
          technologyByKey: techByKey,
          selectedStateRegions: selectedState ? [selectedState] : [],
          applyStateTraits: Boolean(selectedState),
        },
      };
    },
    [buildingByKey, buildingGroupByKey, pmGroupByKey, pmByKey, goodByKey, stateByKey, companyByKey, techByKey],
  );

  const computed = useMemo(() => {
    if (!engine || !calcState || calcState.scenarios.length === 0) {
      return {
        results: [] as Array<{
          index: number;
          scenario: OutputCalcScenario;
          building: BuildingRecord | null;
          args: Record<string, unknown> | null;
          metrics: BuildingMetricsResult | null;
          isBaseline: boolean;
          diff: ScenarioDiffResult | null;
        }>,
        allGoods: [] as string[],
      };
    }

    const baseIdx = Math.min(calcState.scenarios.length - 1, Math.max(0, calcState.baselineIndex));
    const raw = calcState.scenarios.map((scenario, index) => {
      const args = buildMetricsArgs(scenario, calcState);
      const metrics = args ? engine.computeBuildingMetrics(args) : null;
      return {
        index,
        scenario,
        building: buildingByKey.get(scenario.buildingKey) ?? null,
        args,
        metrics,
        isBaseline: index === baseIdx,
        diff: null as ScenarioDiffResult | null,
      };
    });

    const baseResult = raw[baseIdx] ?? raw[0];
    for (const r of raw) {
      if (!r.isBaseline && baseResult?.metrics && r.metrics) {
        r.diff = engine.computeScenarioDiff(baseResult.metrics, r.metrics);
      }
    }

    const goodSet = new Set<string>();
    for (const r of raw) {
      if (!r.metrics) continue;
      for (const gk of r.metrics.inputs.keys()) goodSet.add(gk);
      for (const gk of r.metrics.outputs.keys()) goodSet.add(gk);
    }
    const allGoods = [...goodSet].sort((a, b) =>
      localizedCompare(
        entityText(i18n, goodByKey.get(a), "name", a),
        entityText(i18n, goodByKey.get(b), "name", b),
        locale,
      ),
    );
    return { results: raw, allGoods };
  }, [engine, calcState, buildMetricsArgs, buildingByKey, goodByKey, i18n, locale]);

  // Keep matrix axes valid whenever active goods change
  useEffect(() => {
    if (computed.allGoods.length < 2) return;
    if (!matrixRowGood || !computed.allGoods.includes(matrixRowGood)) {
      setMatrixRowGood(computed.allGoods[0]);
    }
    if (!matrixColGood || !computed.allGoods.includes(matrixColGood) || matrixColGood === matrixRowGood) {
      const nextCol = computed.allGoods.find((g) => g !== (matrixRowGood || computed.allGoods[0])) || computed.allGoods[1];
      setMatrixColGood(nextCol);
    }
  }, [computed.allGoods, matrixRowGood, matrixColGood]);

  const activeIdx = calcState ? Math.min(calcState.scenarios.length - 1, Math.max(0, calcState.activeIndex)) : 0;
  const activeResult = computed.results[activeIdx] ?? computed.results[0] ?? null;
  const baseResult = computed.results.find((r) => r.isBaseline) ?? computed.results[0] ?? null;

  const matchingEmployeeTechs = useMemo(() => {
    const bld = activeResult?.building;
    if (!engine || !bld || technologies.length === 0) return [];
    const list: Array<{ tech: (typeof technologies)[number]; ratio: number }> = [];
    for (const tech of technologies) {
      const mods = engine.extractTechnologyEmployeeModifiers(tech);
      let ratio = 0;
      for (const mod of mods) {
        if (
          (mod.kind === "building_employee" && mod.target === bld.key) ||
          (mod.kind === "group_employee" && engine.buildingBelongsToGroup(bld, mod.target, buildingGroupByKey))
        ) {
          ratio += mod.valueRatio;
        }
      }
      if (ratio !== 0) {
        list.push({ tech, ratio });
      }
    }
    return list.sort(
      (a, b) =>
        a.ratio - b.ratio ||
        localizedCompare(entityText(i18n, a.tech, "name", a.tech.key), entityText(i18n, b.tech, "name", b.tech.key), locale),
    );
  }, [engine, activeResult?.building, technologies, buildingGroupByKey, i18n, locale]);

  const matchingEmployeeCompanies = useMemo(() => {
    const bld = activeResult?.building;
    if (!engine || !bld || companies.length === 0) return [];
    const list: Array<{ company: (typeof companies)[number]; ratio: number }> = [];
    for (const company of companies) {
      const mods = engine.extractCompanyProsperityThroughputModifiers(company);
      let ratio = 0;
      for (const mod of mods) {
        if (
          (mod.kind === "building_employee" && mod.target === bld.key) ||
          (mod.kind === "group_employee" && engine.buildingBelongsToGroup(bld, mod.target, buildingGroupByKey))
        ) {
          ratio += Number(mod.valueRatio ?? mod.valuePct / 100);
        }
      }
      if (ratio !== 0) {
        list.push({ company, ratio });
      }
    }
    return list.sort(
      (a, b) =>
        a.ratio - b.ratio ||
        localizedCompare(
          entityText(i18n, a.company, "name", a.company.key),
          entityText(i18n, b.company, "name", b.company.key),
          locale,
        ),
    );
  }, [engine, activeResult?.building, companies, buildingGroupByKey, i18n, locale]);

  const thresholds = useMemo(() => {
    if (!engine || !activeResult?.args) return [];
    const compareTarget =
      baseResult && activeResult.index !== baseResult.index ? activeResult.args : null;
    const baseArgs = compareTarget && baseResult?.args ? baseResult.args : activeResult.args;
    return computed.allGoods
      .map((goodKey) => engine.computeGoodPriceThresholds({ baseArgs, targetArgs: compareTarget, goodKey }))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [engine, activeResult, baseResult, computed.allGoods]);

  const dualGrid = useMemo(() => {
    if (!engine || !activeResult?.args || !matrixRowGood || !matrixColGood || matrixRowGood === matrixColGood) {
      return null;
    }
    const compareTarget =
      baseResult && activeResult.index !== baseResult.index ? activeResult.args : null;
    const baseArgs = compareTarget && baseResult?.args ? baseResult.args : activeResult.args;
    return engine.computeDualGoodPriceGrid({
      baseArgs,
      targetArgs: compareTarget,
      rowGoodKey: matrixRowGood,
      colGoodKey: matrixColGood,
      steps: [-50, -25, 0, 25, 50],
    });
  }, [engine, activeResult, baseResult, matrixRowGood, matrixColGood]);

  const updateActiveScenario = (updater: (prev: OutputCalcScenario) => OutputCalcScenario) => {
    setCalcState((prev) => {
      if (!prev) return prev;
      const idx = Math.min(prev.scenarios.length - 1, Math.max(0, prev.activeIndex));
      const nextScenarios = prev.scenarios.map((s, i) => (i === idx ? updater(s) : s));
      return { ...prev, scenarios: nextScenarios };
    });
  };

  const handleCopyShareLink = async () => {
    const text = window.location.href;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      trackToolAction({ siteId: manifest.id, locale, tool: "output_calc", action: "share" });
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  };

  const filteredBuildings = useMemo(() => {
    const q = buildingSearch.trim().toLowerCase();
    if (!q) return selectableBuildings;
    return selectableBuildings.filter((b) => {
      const name = entityText(i18n, b, "name", b.key).toLowerCase();
      return name.includes(q) || b.key.toLowerCase().includes(q);
    });
  }, [selectableBuildings, buildingSearch, i18n]);

  if (loading || !engine || !calcState || !activeResult) {
    return (
      <div className="v2-card">
        <p className="v2-muted" style={{ margin: 0 }}>
          {tLocale(locale, "v2.ui.adc7eb8a", "Loading Output Calculator & Economy Engine…")}
        </p>
      </div>
    );
  }

  const activeScenario = activeResult.scenario;
  const activeBuilding = activeResult.building;
  const activeMetrics = activeResult.metrics;

  const pmGroupList = (activeBuilding?.production_method_group_keys ?? [])
    .map((k) => pmGroupByKey.get(k))
    .filter((g): g is ProductionMethodGroupRecord => Boolean(g));

  const useProfitMode = calcState.avgWeeklyWage > 0 && activeMetrics?.estimatedWeeklyProfit !== null;
  const primaryWeeklyNet = useProfitMode
    ? activeMetrics?.estimatedWeeklyProfit ?? 0
    : activeMetrics?.weeklyNetValue ?? 0;

  return (
    <div className="v2-calc-shell">
      <SaveOutputCalcPresetBar
        activeBuildingKey={activeScenario.buildingKey}
        stateByKey={stateByKey}
        buildingByKey={buildingByKey}
        pmGroupByKey={pmGroupByKey}
        pmByKey={pmByKey}
        goodByKey={goodByKey}
        companyByKey={companyByKey}
        techByKey={techByKey}
        currentSnapshot={{
          priceOffsets: calcState.priceOffsets,
          methodKeys: activeScenario.methodKeys,
          level: activeScenario.level,
          selectedStateKey: activeScenario.selectedStateKey,
          companyKey: activeScenario.companyKey,
          companyProsperityKeys: activeScenario.companyProsperityKeys,
        }}
        onApplyOutputSave={(patch) => {
          setCalcState((prev) => {
            if (!prev) return prev;
            const nextScenarios = prev.scenarios.map((sc, idx) =>
              idx === prev.activeIndex
                ? {
                    ...sc,
                    methodKeys: patch.methodKeys.length > 0 ? patch.methodKeys : sc.methodKeys,
                    level: patch.level ?? sc.level,
                    selectedStateKey: patch.selectedStateKey,
                    companyKey: patch.companyKey,
                    companyProsperityKeys: patch.companyProsperityKeys,
                  }
                : sc,
            );
            return {
              ...prev,
              priceOffsets: patch.priceOffsets,
              scenarios: nextScenarios,
            };
          });
        }}
      />

      <header className="v2-calc-head">
        <div>
          <h1 style={{ fontSize: "var(--text-title)" }}>
            {tLocale(locale, "v2.ui.e899bcc9", "Building Output Calculator")}
          </h1>
          <p className="v2-muted" style={{ margin: "2px 0 0", fontSize: "var(--text-xs)" }}>
            {tLocale(locale, "v2.ui.8fd9fec9", "Multi-scenario profitability, PM testing, EoS/throughput breakdown, and shareable URL state.")}
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {activeScenario?.buildingKey ? (
            <>
              <a
                className="v2-btn is-sm"
                style={{ textDecoration: "none" }}
                href={buildHref(`/building/${encodeURIComponent(activeScenario.buildingKey)}`)}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigate(`/building/${encodeURIComponent(activeScenario.buildingKey)}`);
                }}
              >
                <LucideIcon name="building-2" size={14} />
                <span>{tLocale(locale, "v2.ui.1a5af2b2", "Building Details")}</span>
              </a>
              <button
                type="button"
                className="v2-btn is-sm"
                onClick={() => {
                  const activeCompanyCfg = activeScenario.companyKey
                    ? (() => {
                        const co = companyByKey.get(activeScenario.companyKey);
                        const extKeys = (co?.extension_building_types || [])
                          .map((ref) => (typeof ref === "string" ? ref : ref?.key || ""))
                          .filter(Boolean);
                        return [
                          {
                            companyKey: activeScenario.companyKey,
                            useAutoBonus: activeScenario.companyUseAutoBonus !== false,
                            bonusPct: activeScenario.companyBonusPct,
                            ownershipPct: activeScenario.companyOwnershipPct ?? 100,
                            selectedExtensions: extKeys.includes(activeScenario.buildingKey)
                              ? [activeScenario.buildingKey]
                              : [],
                          },
                        ];
                      })()
                    : [];
                  const params = engine.encodePlannerStateToQuery(
                    {
                      entries: [
                        {
                          id: `from_outcalc_${activeScenario.buildingKey}`,
                          buildingKey: activeScenario.buildingKey,
                          level: activeScenario.level || 1,
                          methodKeys: activeScenario.methodKeys || [],
                          localThroughput: activeScenario.localThroughput || 0,
                          localOutputBonus: activeScenario.localOutputBonus || 0,
                          localEmployeeBonus: activeScenario.localEmployeeBonus || 0,
                          locked: false,
                        },
                      ],
                      globalThroughput: calcState.globalThroughput || 0,
                      globalOutputBonus: calcState.globalOutputBonus || 0,
                      globalEmployeeBonus: calcState.globalEmployeeBonus || 0,
                      economyOfScaleCap: activeScenario.economyOfScaleCap ?? 20,
                      selectedStateKeys: activeScenario.selectedStateKey ? [activeScenario.selectedStateKey] : [],
                      priceOffsets: calcState.priceOffsets || {},
                      avgWeeklyWage: calcState.avgWeeklyWage || 0,
                      activeDecrees: activeScenario.activeDecrees || [],
                      decreeTier: calcState.decreeTier || 20,
                      activePrinciples: calcState.activePrinciples || [],
                      countryRank: calcState.countryRank || "great_power",
                      prestigeRank: calcState.prestigeRank || 1,
                      companyThroughputConfigs: activeCompanyCfg,
                      companyProsperityKeys: activeScenario.companyProsperityKeys || [],
                      activeTechnologyKeys: activeScenario.activeTechnologyKeys || [],
                    },
                    {
                      buildingByKey,
                      productionMethodGroupByKey: pmGroupByKey,
                      productionMethodByKey: pmByKey,
                    },
                  );
                  navigate("/building/planner", { query: params });
                }}
              >
                <LucideIcon name="factory" size={14} />
                <span>{tLocale(locale, "v2.ui.3ffe6308", "Send to Planner")}</span>
              </button>
            </>
          ) : null}

          <button
            type="button"
            className="v2-btn is-sm v2-calc-jump-btn"
            onClick={() => resultsRef.current?.scrollIntoView({ behavior: "smooth" })}
          >
            <LucideIcon name="arrow-down" size={14} />
            <span>{t("v2.jumpToResults")}</span>
          </button>

          <button type="button" className="v2-btn is-sm is-primary" onClick={handleCopyShareLink}>
            <LucideIcon name={copied ? "check" : "link"} size={14} />
            <span>{copied ? t("v2.copied") : t("v2.copyShareLink")}</span>
          </button>
        </div>
      </header>

      {/* Scenario Slot Bar (A/B/C/D) */}
      <section className="v2-card" style={{ padding: "10px 14px" }}>
        <div className="v2-slot-bar">
          {computed.results.map((res, idx) => {
            const letter = SLOT_LETTERS[idx] || String(idx + 1);
            const bName = res.building ? entityText(i18n, res.building, "name", res.building.key) : res.scenario.buildingKey;
            const isActive = idx === activeIdx;
            return (
              <button
                key={res.scenario.id}
                type="button"
                className={`v2-slot-chip ${isActive ? "is-active" : ""}`}
                onClick={() => setCalcState((prev) => (prev ? { ...prev, activeIndex: idx } : prev))}
              >
                <span>
                  {letter} · {bName} Lv.{res.scenario.level}
                </span>
                {res.isBaseline && computed.results.length > 1 ? (
                  <span className="v2-tag is-accent">{t("v2.baselineTag")}</span>
                ) : null}
              </button>
            );
          })}

          {calcState.scenarios.length < 4 ? (
            <button
              type="button"
              className="v2-btn is-sm"
              onClick={() => {
                setCalcState((prev) => {
                  if (!prev || prev.scenarios.length >= 4) return prev;
                  const clone: OutputCalcScenario = {
                    ...activeScenario,
                    id: `out_${seqRef.current++}`,
                    methodKeys: [...activeScenario.methodKeys],
                    activeDecrees: [...activeScenario.activeDecrees],
                    companyProsperityKeys: [...activeScenario.companyProsperityKeys],
                    activeTechnologyKeys: [...(activeScenario.activeTechnologyKeys ?? [])],
                  };
                  return {
                    ...prev,
                    scenarios: [...prev.scenarios, clone],
                    activeIndex: prev.scenarios.length,
                  };
                });
              }}
            >
              <LucideIcon name="plus" size={14} />
              <span>{t("v2.duplicateScenario")}</span>
            </button>
          ) : null}

          {calcState.scenarios.length > 1 && activeIdx !== calcState.baselineIndex ? (
            <button
              type="button"
              className="v2-btn is-sm"
              onClick={() =>
                setCalcState((prev) => (prev ? { ...prev, baselineIndex: activeIdx } : prev))
              }
            >
              {t("v2.setBaseline")}
            </button>
          ) : null}

          {calcState.scenarios.length > 1 ? (
            <button
              type="button"
              className="v2-btn is-sm"
              onClick={() => {
                setCalcState((prev) => {
                  if (!prev || prev.scenarios.length <= 1) return prev;
                  const next = prev.scenarios.filter((_, i) => i !== activeIdx);
                  return {
                    ...prev,
                    scenarios: next,
                    activeIndex: Math.min(activeIdx, next.length - 1),
                    baselineIndex: Math.min(prev.baselineIndex, next.length - 1),
                  };
                });
              }}
            >
              {t("v2.removeScenario")}
            </button>
          ) : null}
        </div>
      </section>

      <div className="v2-calc-workbench">
        {/* LEFT COLUMN: Inputs & Parameter Controls (STRICTLY ZERO <a> LINKS) */}
        <div className="v2-calc-inputs" data-tool-input-zone="true">
          <section className="v2-card">
            <div className="v2-card-head">
              <h2 className="v2-section-title">{t("v2.buildingPicker")}</h2>
              <span className="v2-tag tnum">
                {tLocale(locale, "v2.ui.722f6377", "Slot")} {SLOT_LETTERS[activeIdx] || activeIdx + 1}
              </span>
            </div>

            <div className="v2-field-grid">
              <label className="v2-field" style={{ gridColumn: "1 / -1" }}>
                <span>{tLocale(locale, "v2.ui.ad86d776", "Filter Building")}</span>
                <input
                  className="v2-input"
                  type="search"
                  value={buildingSearch}
                  placeholder={tLocale(locale, "v2.ui.66af39c6", "Type building name…")}
                  onChange={(e) => setBuildingSearch(e.target.value)}
                />
              </label>

              <label className="v2-field" style={{ gridColumn: "1 / -1" }}>
                <span>{t("v2.buildingPicker")}</span>
                <select
                  className="v2-input"
                  value={activeScenario.buildingKey}
                  onChange={(e) => {
                    const nextBuilding = buildingByKey.get(e.target.value);
                    if (!nextBuilding) return;
                    const defaultPms = engine.defaultMethodsForBuilding(nextBuilding, pmGroupByKey, pmByKey);
                    updateActiveScenario((s) => ({
                      ...s,
                      buildingKey: nextBuilding.key,
                      methodKeys: defaultPms,
                    }));
                  }}
                >
                  {(() => {
                    const hasActive = filteredBuildings.some((b) => b.key === activeScenario.buildingKey);
                    const activeFallback = !hasActive ? buildingByKey.get(activeScenario.buildingKey) : null;
                    const options = activeFallback ? [activeFallback, ...filteredBuildings] : filteredBuildings;
                    return options.map((b) => (
                      <option key={b.key} value={b.key}>
                        {entityText(i18n, b, "name", b.key)}
                      </option>
                    ));
                  })()}
                </select>
              </label>

              <label className="v2-field">
                <span>{t("v2.level")}</span>
                <input
                  className="v2-input tnum"
                  type="number"
                  min={1}
                  max={500}
                  value={activeScenario.level}
                  onChange={(e) => {
                    const lvl = Math.max(1, Math.min(500, Math.round(Number(e.target.value) || 1)));
                    updateActiveScenario((s) => ({ ...s, level: lvl }));
                  }}
                />
              </label>

              <label className="v2-field">
                <span>{tLocale(locale, "v2.ui.f0b3e70e", "EoS Cap (%)")}</span>
                <input
                  className="v2-input tnum"
                  type="number"
                  min={0}
                  max={100}
                  value={activeScenario.economyOfScaleCap}
                  onChange={(e) => {
                    const cap = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
                    updateActiveScenario((s) => ({ ...s, economyOfScaleCap: cap }));
                  }}
                />
              </label>
            </div>
          </section>

          {/* Production Methods Picker (Pure buttons & spans — zero links) */}
          <section className="v2-card">
            <div className="v2-card-head">
              <h2 className="v2-section-title">{t("v2.productionMethods")}</h2>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {pmGroupList.map((group) => {
                const methodKeys = getPmGroupMethodKeys(group);
                const activePmKey = activeScenario.methodKeys.find((k) => methodKeys.includes(k)) || methodKeys[0];
                return (
                  <div key={group.key} className="v2-pm-group">
                    <div className="v2-muted" style={{ fontSize: "var(--text-xs)", fontWeight: 700 }}>
                      {entityText(i18n, group, "name", group.key)}
                    </div>
                    <div className="v2-pm-options">
                      {methodKeys.map((pmKey) => {
                        const pm: ProductionMethodRecord | undefined = pmByKey.get(pmKey);
                        const selected = pmKey === activePmKey;
                        const goodsSummary = (pm?.effects ?? [])
                          .filter((ef) => ef.key.startsWith("goods_input_") || ef.key.startsWith("goods_output_"))
                          .slice(0, 4);
                        return (
                          <button
                            key={pmKey}
                            type="button"
                            aria-pressed={selected}
                            className={`v2-pm-btn ${selected ? "is-active" : ""}`}
                            onClick={() => {
                              updateActiveScenario((s) => {
                                const nextMethods = s.methodKeys.filter((k) => !methodKeys.includes(k));
                                nextMethods.push(pmKey);
                                return {
                                  ...s,
                                  methodKeys: activeBuilding
                                    ? engine.normalizeMethodKeysForBuilding(activeBuilding, nextMethods, pmGroupByKey)
                                    : nextMethods,
                                };
                              });
                            }}
                          >
                            <div className="v2-pm-title-row">
                              {pm?.icon ? (
                                <img
                                  className="v2-pm-icon"
                                  src={entityIconUrl(pm.icon, "production-methods", pmKey)}
                                  alt=""
                                  loading="lazy"
                                  onError={(e) => {
                                    e.currentTarget.style.display = "none";
                                  }}
                                />
                              ) : null}
                              <span>{pm ? entityText(i18n, pm, "name", pmKey) : pmKey}</span>
                            </div>
                            {goodsSummary.length > 0 ? (
                              <div className="v2-pm-meta tnum">
                                {goodsSummary.map((ef, i) => {
                                  const isInput = ef.key.startsWith("goods_input_");
                                  const goodKey = ef.key
                                    .replace(/^goods_(?:input|output)_/, "")
                                    .replace(/_add$/, "");
                                  const gName = entityText(i18n, goodByKey.get(goodKey), "name", goodKey);
                                  return (
                                    <span
                                      key={`${ef.key}-${i}`}
                                      style={{
                                        color: isInput ? "var(--vic-negative)" : "var(--vic-positive)",
                                      }}
                                    >
                                      {isInput ? "-" : "+"}
                                      {ef.value} {gName}
                                    </span>
                                  );
                                })}
                              </div>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Throughput & Output Bonuses */}
          <section className="v2-card">
            <div className="v2-card-head">
              <h2 className="v2-section-title">{t("v2.throughputAndOutput")}</h2>
            </div>
            <div className="v2-field-grid">
              <label className="v2-field">
                <span>{tLocale(locale, "v2.ui.138d89a6", "Local Throughput (%)")}</span>
                <input
                  className="v2-input tnum"
                  type="number"
                  min={-90}
                  max={500}
                  value={activeScenario.localThroughput}
                  onChange={(e) =>
                    updateActiveScenario((s) => ({ ...s, localThroughput: Number(e.target.value) || 0 }))
                  }
                />
              </label>

              <label className="v2-field">
                <span>{tLocale(locale, "v2.ui.8f073f15", "Local Output Bonus (%)")}</span>
                <input
                  className="v2-input tnum"
                  type="number"
                  min={-90}
                  max={300}
                  value={activeScenario.localOutputBonus}
                  onChange={(e) =>
                    updateActiveScenario((s) => ({ ...s, localOutputBonus: Number(e.target.value) || 0 }))
                  }
                />
              </label>

              <label className="v2-field">
                <span>{tLocale(locale, "v2.ui.26585b75", "Global Throughput (%)")}</span>
                <input
                  className="v2-input tnum"
                  type="number"
                  min={-90}
                  max={500}
                  value={calcState.globalThroughput}
                  onChange={(e) =>
                    setCalcState((prev) =>
                      prev ? { ...prev, globalThroughput: Number(e.target.value) || 0 } : prev,
                    )
                  }
                />
              </label>

              <label className="v2-field">
                <span>{tLocale(locale, "v2.ui.7f1cb6d2", "Global Output Bonus (%)")}</span>
                <input
                  className="v2-input tnum"
                  type="number"
                  min={-90}
                  max={300}
                  value={calcState.globalOutputBonus}
                  onChange={(e) =>
                    setCalcState((prev) =>
                      prev ? { ...prev, globalOutputBonus: Number(e.target.value) || 0 } : prev,
                    )
                  }
                />
              </label>

              <label className="v2-field">
                <span>
                  {tLocale(
                    locale,
                    "board.economy.outputCalc.localEmployeeBonus",
                    "Scenario Employment (%) · Negative reduces jobs",
                  )}
                </span>
                <SignedPercentInput
                  value={activeScenario.localEmployeeBonus ?? 0}
                  onCommit={(next) =>
                    updateActiveScenario((s) => ({
                      ...s,
                      localEmployeeBonus: next,
                    }))
                  }
                />
              </label>

              <label className="v2-field">
                <span>
                  {tLocale(
                    locale,
                    "board.economy.outputCalc.globalEmployeeBonus",
                    "Global Employment (%) · Shared",
                  )}
                </span>
                <SignedPercentInput
                  value={calcState.globalEmployeeBonus ?? 0}
                  onCommit={(next) =>
                    setCalcState((prev) =>
                      prev
                        ? {
                            ...prev,
                            globalEmployeeBonus: next,
                          }
                        : prev,
                    )
                  }
                />
              </label>

              <label className="v2-field">
                <span>{tLocale(locale, "v2.ui.be450e38", "Avg Weekly Wage (0 = Gross)")}</span>
                <input
                  className="v2-input tnum"
                  type="number"
                  step="0.5"
                  min={0}
                  max={200}
                  value={calcState.avgWeeklyWage}
                  onChange={(e) =>
                    setCalcState((prev) =>
                      prev ? { ...prev, avgWeeklyWage: Math.max(0, Number(e.target.value) || 0) } : prev,
                    )
                  }
                />
              </label>

              <label className="v2-field">
                <span>{tLocale(locale, "v2.ui.25d6c86e", "State Region Traits")}</span>
                <select
                  className="v2-input"
                  value={activeScenario.selectedStateKey}
                  onChange={(e) =>
                    updateActiveScenario((s) => ({ ...s, selectedStateKey: e.target.value }))
                  }
                >
                  <option value="">{tLocale(locale, "v2.ui.54f8f2c4", "None")}</option>
                  {stateRegions
                    .filter((st) => Array.isArray(st.traits) && st.traits.length > 0)
                    .slice(0, 300)
                    .map((st) => (
                      <option key={st.key} value={st.key}>
                        {entityText(i18n, st, "name", st.key)}
                      </option>
                    ))}
                </select>
              </label>
            </div>

            {/* Quick Employment Reduction Presets & Matching VC/In-Game Sources */}
            <div
              style={{
                marginTop: 14,
                paddingTop: 12,
                borderTop: "1px solid color-mix(in srgb, var(--vic-border-subtle) 55%, transparent)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <span className="v2-muted" style={{ fontSize: "var(--text-xs)", fontWeight: 700 }}>
                  {tLocale(
                    locale,
                    "board.economy.outputCalc.empQuickPresets",
                    "Employment Reduction Presets (Scenario)",
                  )}
                </span>
                <div className="v2-slot-bar">
                  {EMPLOYEE_BONUS_PRESETS.map((pct) => {
                    const selected = (activeScenario.localEmployeeBonus ?? 0) === pct;
                    return (
                      <button
                        key={pct}
                        type="button"
                        aria-pressed={selected}
                        className={`v2-slot-chip tnum ${selected ? "is-active" : ""}`}
                        style={{ height: 28, padding: "0 10px", fontSize: "var(--text-xs)" }}
                        onClick={() => updateActiveScenario((s) => ({ ...s, localEmployeeBonus: pct }))}
                      >
                        {pct === 0 ? "0%" : `${pct}%`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {matchingEmployeeTechs.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)", fontWeight: 700 }}>
                    {tLocale(
                      locale,
                      "board.economy.outputCalc.empTechSources",
                      "Matching Employment Technologies (Scenario)",
                    )}
                  </span>
                  <div className="v2-slot-bar">
                    {matchingEmployeeTechs.map(({ tech, ratio }) => {
                      const active = (activeScenario.activeTechnologyKeys ?? []).includes(tech.key);
                      return (
                        <button
                          key={tech.key}
                          type="button"
                          aria-pressed={active}
                          className={`v2-slot-chip ${active ? "is-active" : ""}`}
                          style={{ height: 30, padding: "0 10px", fontSize: "var(--text-xs)" }}
                          onClick={() => {
                            updateActiveScenario((s) => {
                              const prev = s.activeTechnologyKeys ?? [];
                              const next = prev.includes(tech.key)
                                ? prev.filter((k) => k !== tech.key)
                                : [...prev, tech.key];
                              return { ...s, activeTechnologyKeys: next };
                            });
                          }}
                        >
                          <span>{entityText(i18n, tech, "name", tech.key)}</span>
                          <span className="tnum" style={{ color: ratio < 0 ? "var(--vic-positive)" : undefined }}>
                            {formatSignedPct(ratio, locale, 0)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {matchingEmployeeCompanies.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)", fontWeight: 700 }}>
                    {tLocale(
                      locale,
                      "board.economy.outputCalc.empProsperitySources",
                      "Matching Employment Company Prosperity (Scenario)",
                    )}
                  </span>
                  <div className="v2-slot-bar">
                    {matchingEmployeeCompanies.map(({ company, ratio }) => {
                      const active = (activeScenario.companyProsperityKeys ?? []).includes(company.key);
                      return (
                        <button
                          key={company.key}
                          type="button"
                          aria-pressed={active}
                          className={`v2-slot-chip ${active ? "is-active" : ""}`}
                          style={{ height: 30, padding: "0 10px", fontSize: "var(--text-xs)" }}
                          onClick={() => {
                            updateActiveScenario((s) => {
                              const prev = s.companyProsperityKeys ?? [];
                              const next = prev.includes(company.key)
                                ? prev.filter((k) => k !== company.key)
                                : [...prev, company.key];
                              return { ...s, companyProsperityKeys: next };
                            });
                          }}
                        >
                          <span>{entityText(i18n, company, "name", company.key)}</span>
                          <span className="tnum" style={{ color: ratio < 0 ? "var(--vic-positive)" : undefined }}>
                            {formatSignedPct(ratio, locale, 0)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {activeMetrics && activeMetrics.totalEmployeeBonus !== 0 ? (
                <div className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
                  {(() => {
                    const parts: string[] = [];
                    if (activeMetrics.stateTraitEmployeeBonus) {
                      parts.push(
                        `${tLocale(locale, "board.economy.outputCalc.tpTrait", "State Trait")} ${formatSignedPct(activeMetrics.stateTraitEmployeeBonus, locale, 1)}`,
                      );
                    }
                    if (activeMetrics.companyProsperityEmployeeBonus) {
                      parts.push(
                        `${tLocale(locale, "board.economy.outputCalc.tpProsperity", "Prosperity")} ${formatSignedPct(activeMetrics.companyProsperityEmployeeBonus, locale, 1)}`,
                      );
                    }
                    if (activeMetrics.technologyEmployeeBonus) {
                      parts.push(
                        `${tLocale(locale, "board.economy.outputCalc.tpTech", "Technology")} ${formatSignedPct(activeMetrics.technologyEmployeeBonus, locale, 1)}`,
                      );
                    }
                    if (activeMetrics.globalEmployeeBonus) {
                      parts.push(
                        `${tLocale(locale, "board.economy.outputCalc.globalEmployeeShort", "Global")} ${formatSignedPct(activeMetrics.globalEmployeeBonus, locale, 1)}`,
                      );
                    }
                    if (activeMetrics.localEmployeeBonus) {
                      parts.push(
                        `${tLocale(locale, "board.economy.outputCalc.localEmployeeShort", "Scenario")} ${formatSignedPct(activeMetrics.localEmployeeBonus, locale, 1)}`,
                      );
                    }
                    const multText = `×${formatNumber(activeMetrics.employmentMultiplier, locale, 2)}`;
                    const label = tLocale(locale, "board.economy.outputCalc.empMultShort", "Employment");
                    return `${label}: ${formatSignedPct(activeMetrics.totalEmployeeBonus, locale, 1)} (${multText})${parts.length ? ` · ${parts.join(" + ")}` : ""}`;
                  })()}
                </div>
              ) : null}
            </div>
          </section>

          {/* Market Price Offset Sliders */}
          {computed.allGoods.length > 0 ? (
            <section className="v2-card">
              <div className="v2-card-head">
                <h2 className="v2-section-title">{t("v2.priceAdjustments")}</h2>
                <button
                  type="button"
                  className="v2-btn is-sm"
                  onClick={() => setCalcState((prev) => (prev ? { ...prev, priceOffsets: {} } : prev))}
                >
                  {t("v2.resetPrices")}
                </button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {computed.allGoods.map((goodKey) => {
                  const good: GoodRecord | undefined = goodByKey.get(goodKey);
                  const offset = calcState.priceOffsets[goodKey] ?? 0;
                  const effPrice = good ? engine.effectiveGoodPrice(good, offset) : 0;
                  return (
                    <div key={goodKey} className="v2-slider-row">
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        {good ? (
                          <img
                            src={entityIconUrl(good.icon, "goods", goodKey)}
                            alt=""
                            style={{ width: 18, height: 18, objectFit: "contain" }}
                            onError={(e) => {
                              e.currentTarget.style.display = "none";
                            }}
                          />
                        ) : null}
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {entityText(i18n, good, "name", goodKey)}
                        </span>
                      </span>
                      <input
                        className="v2-range"
                        type="range"
                        min={-75}
                        max={75}
                        step={5}
                        value={offset}
                        aria-label={entityText(i18n, good, "name", goodKey)}
                        onChange={(e) => {
                          const nextVal = Number(e.target.value);
                          setCalcState((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  priceOffsets: { ...prev.priceOffsets, [goodKey]: nextVal },
                                }
                              : prev,
                          );
                        }}
                      />
                      <span className="tnum" style={{ textAlign: "right", fontSize: "var(--text-xs)" }}>
                        {offset > 0 ? `+${offset}%` : `${offset}%`} (£{formatNumber(effPrice, locale, 1)})
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>

        {/* RIGHT COLUMN: Sticky Real-Time Results */}
        <div className="v2-calc-results" ref={resultsRef}>
          {activeMetrics ? (
            <>
              <section className="v2-card">
                <div className="v2-card-head">
                  <h2 className="v2-section-title">
                    {activeBuilding ? entityText(i18n, activeBuilding, "name", activeBuilding.key) : ""}
                    <span className="v2-tag tnum">Lv.{activeMetrics.level}</span>
                  </h2>
                  {activeResult.diff ? (
                    <span className="v2-tag is-accent">
                      vs {SLOT_LETTERS[calcState.baselineIndex] || calcState.baselineIndex + 1}
                    </span>
                  ) : null}
                </div>

                <div className="v2-kpi-grid">
                  <div className="v2-kpi-tile">
                    <span className="v2-kpi-label">{t("v2.weeklyProfit")}</span>
                    <span
                      className={`v2-kpi-val ${primaryWeeklyNet >= 0 ? "is-positive" : "is-negative"}`}
                    >
                      {formatMoney(primaryWeeklyNet, locale, 1)}
                    </span>
                    {activeResult.diff ? (
                      <span className="v2-muted tnum" style={{ fontSize: "12px" }}>
                        {formatSignedMoney(
                          useProfitMode
                            ? activeResult.diff.estimatedWeeklyProfit
                            : activeResult.diff.weeklyNetValue,
                          locale,
                          1,
                        )}
                      </span>
                    ) : null}
                  </div>

                  <div className="v2-kpi-tile">
                    <span className="v2-kpi-label">{t("v2.productivity")}</span>
                    <span className="v2-kpi-val is-accent">
                      {formatMoney(activeMetrics.productivity, locale, 2)}
                    </span>
                    {activeResult.diff?.productivity != null ? (
                      <span className="v2-muted tnum" style={{ fontSize: "12px" }}>
                        {formatSignedMoney(activeResult.diff.productivity, locale, 2)}
                      </span>
                    ) : null}
                  </div>

                  <div className="v2-kpi-tile">
                    <span className="v2-kpi-label">{t("v2.weeklyOutput")}</span>
                    <span className="v2-kpi-val">{formatMoney(activeMetrics.weeklyOutputValue, locale, 1)}</span>
                  </div>

                  <div className="v2-kpi-tile">
                    <span className="v2-kpi-label">{t("v2.weeklyInput")}</span>
                    <span className="v2-kpi-val">{formatMoney(activeMetrics.weeklyInputValue, locale, 1)}</span>
                  </div>

                  <div className="v2-kpi-tile">
                    <span className="v2-kpi-label">{t("v2.throughputTotal")}</span>
                    <span className="v2-kpi-val">{formatSignedPct(activeMetrics.totalThroughputBonus, locale, 1)}</span>
                    <span className="v2-muted tnum" style={{ fontSize: "12px" }}>
                      {t("v2.eosBonus")} {formatSignedPct(activeMetrics.scaleBonus, locale, 1)}
                    </span>
                  </div>

                  <div className="v2-kpi-tile">
                    <span className="v2-kpi-label">{t("v2.employment")}</span>
                    <span className="v2-kpi-val">{formatNumber(activeMetrics.totalEmployment, locale, 0)}</span>
                    {activeResult.diff?.totalEmployment != null && activeResult.diff.totalEmployment !== 0 ? (
                      <span className="v2-muted tnum" style={{ fontSize: "12px" }}>
                        {activeResult.diff.totalEmployment > 0 ? "+" : ""}
                        {formatNumber(activeResult.diff.totalEmployment, locale, 0)}
                      </span>
                    ) : null}
                    {activeMetrics.totalEmployeeBonus !== 0 ? (
                      <span
                        className="tnum"
                        style={{
                          fontSize: "12px",
                          color:
                            activeMetrics.totalEmployeeBonus < 0
                              ? "var(--vic-positive)"
                              : "var(--vic-text-muted)",
                        }}
                      >
                        {tLocale(locale, "board.economy.outputCalc.empMultShort", "Employment")}{" "}
                        {formatSignedPct(activeMetrics.totalEmployeeBonus, locale, 1)} (×
                        {formatNumber(activeMetrics.employmentMultiplier, locale, 2)})
                      </span>
                    ) : null}
                    <span className="v2-muted tnum" style={{ fontSize: "12px" }}>
                      CP {formatNumber(activeMetrics.constructionPoints, locale, 0)}
                    </span>
                  </div>
                </div>
              </section>

              {/* Multi-Scenario Comparison Table */}
              {computed.results.length > 1 ? (
                <section className="v2-card">
                  <div className="v2-card-head">
                    <h2 className="v2-section-title">{t("v2.scenarioCompare")}</h2>
                  </div>
                  <div className="v2-table-wrap">
                    <table className="v2-table">
                      <thead>
                        <tr>
                          <th>{tLocale(locale, "v2.ui.66bb8eb3", "Scenario")}</th>
                          <th className="is-num">{t("v2.weeklyProfit")}</th>
                          <th className="is-num">{t("v2.productivity")}</th>
                          <th className="is-num">{tLocale(locale, "v2.ui.6553b22c", "GDP / 100 CP")}</th>
                          <th className="is-num">{t("v2.employment")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {computed.results.map((r, idx) => {
                          if (!r.metrics) return null;
                          const net = useProfitMode
                            ? r.metrics.estimatedWeeklyProfit ?? r.metrics.weeklyNetValue
                            : r.metrics.weeklyNetValue;
                          return (
                            <tr key={r.scenario.id}>
                              <td>
                                <strong>{SLOT_LETTERS[idx] || idx + 1}</strong>{" "}
                                {r.building ? entityText(i18n, r.building, "name", r.building.key) : ""} Lv.
                                {r.scenario.level}
                              </td>
                              <td className="is-num">{formatMoney(net, locale, 1)}</td>
                              <td className="is-num">{formatMoney(r.metrics.productivity, locale, 2)}</td>
                              <td className="is-num">{formatMoney(r.metrics.gdpPer100Construction, locale, 0)}</td>
                              <td className="is-num">{formatNumber(r.metrics.totalEmployment, locale, 0)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              ) : null}

              {/* Goods Input/Output Table */}
              <section className="v2-card">
                <div className="v2-card-head">
                  <h2 className="v2-section-title">{t("v2.goodsBreakdown")}</h2>
                </div>
                <div className="v2-table-wrap">
                  <table className="v2-table">
                    <thead>
                      <tr>
                        <th>{tLocale(locale, "board.economy.outputCalc.goodCol", "Good")}</th>
                        <th className="is-num">{tLocale(locale, "board.economy.planner.colInput", "Input")}</th>
                        <th className="is-num">{tLocale(locale, "board.economy.planner.colOutput", "Output")}</th>
                        <th className="is-num">{tLocale(locale, "v2.ui.0289a3ec", "Price")}</th>
                        <th className="is-num">{tLocale(locale, "v2.ui.b69a6eaa", "Net Value")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {computed.allGoods.map((gk) => {
                        const inputQty = activeMetrics.inputs.get(gk) || 0;
                        const outputQty = activeMetrics.outputs.get(gk) || 0;
                        if (inputQty === 0 && outputQty === 0) return null;
                        const good = goodByKey.get(gk);
                        const price = good ? engine.effectiveGoodPrice(good, calcState.priceOffsets[gk] ?? 0) : 0;
                        const netVal = (outputQty - inputQty) * price;
                        return (
                          <tr key={gk}>
                            <td>{entityText(i18n, good, "name", gk)}</td>
                            <td className="is-num" style={{ color: inputQty > 0 ? "var(--vic-negative)" : undefined }}>
                              {inputQty > 0 ? `-${formatNumber(inputQty, locale, 1)}` : "—"}
                            </td>
                            <td className="is-num" style={{ color: outputQty > 0 ? "var(--vic-positive)" : undefined }}>
                              {outputQty > 0 ? `+${formatNumber(outputQty, locale, 1)}` : "—"}
                            </td>
                            <td className="is-num">£{formatNumber(price, locale, 1)}</td>
                            <td
                              className="is-num"
                              style={{ color: netVal >= 0 ? "var(--vic-positive)" : "var(--vic-negative)" }}
                            >
                              {formatSignedMoney(netVal, locale, 1)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Break-even Thresholds & 5x5 Dual Price Matrix */}
              {thresholds.length > 0 ? (
                <section className="v2-card">
                  <div className="v2-card-head">
                    <h2 className="v2-section-title">{t("v2.priceThresholds")}</h2>
                  </div>
                  <div className="v2-table-wrap">
                    <table className="v2-table">
                      <thead>
                        <tr>
                          <th>{tLocale(locale, "board.economy.outputCalc.goodCol", "Good")}</th>
                          <th className="is-num">{tLocale(locale, "v2.ui.56028b13", "Break-Even Offset")}</th>
                          <th className="is-num">{tLocale(locale, "v2.ui.e42543e9", "In ±75% Range")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {thresholds.map((row) => (
                          <tr key={row.goodKey}>
                            <td>{entityText(i18n, goodByKey.get(row.goodKey), "name", row.goodKey)}</td>
                            <td className="is-num">
                              {row.baseBreakEven
                                ? `${row.baseBreakEven.pct > 0 ? "+" : ""}${row.baseBreakEven.pct}%`
                                : "—"}
                            </td>
                            <td className="is-num">
                              {row.baseBreakEven
                                ? row.baseBreakEven.inRange
                                  ? tLocale(locale, "ui.yes", "Yes")
                                  : tLocale(locale, "v2.ui.a2ac39d7", "Outside")
                                : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ) : null}

              {dualGrid ? (
                <section className="v2-card">
                  <div className="v2-card-head">
                    <h2 className="v2-section-title">{t("v2.priceMatrix")}</h2>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      <label className="v2-select-wrap">
                        <select
                          aria-label={tLocale(locale, "v2.ui.9020eb5d", "Row Good")}
                          value={matrixRowGood}
                          onChange={(e) => setMatrixRowGood(e.target.value)}
                        >
                          {computed.allGoods.map((gk) => (
                            <option key={gk} value={gk}>
                              {entityText(i18n, goodByKey.get(gk), "name", gk)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="v2-select-wrap">
                        <select
                          aria-label={tLocale(locale, "v2.ui.7536dc67", "Column Good")}
                          value={matrixColGood}
                          onChange={(e) => setMatrixColGood(e.target.value)}
                        >
                          {computed.allGoods.map((gk) => (
                            <option key={gk} value={gk}>
                              {entityText(i18n, goodByKey.get(gk), "name", gk)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="v2-wide-expand-btn"
                        title={t("v2.dialog.expandTable", "View full table in wide dialog")}
                        onClick={() => setMatrixModalOpen(true)}
                      >
                        <LucideIcon name="maximize-2" size={13} />
                        <span>{t("v2.dialog.expandView", "Wide View")}</span>
                      </button>
                    </div>
                  </div>
                  <div className="v2-table-wrap">
                    <table className="v2-table">
                      <thead>
                        <tr>
                          <th>
                            {entityText(i18n, goodByKey.get(matrixRowGood), "name", matrixRowGood)} \{" "}
                            {entityText(i18n, goodByKey.get(matrixColGood), "name", matrixColGood)}
                          </th>
                          {dualGrid.steps.map((step) => (
                            <th key={step} className="is-num">
                              {step > 0 ? `+${step}%` : `${step}%`}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {dualGrid.rows.map((row) => (
                          <tr key={row.rowPct}>
                            <td className="tnum" style={{ fontWeight: 700 }}>
                              {row.rowPct > 0 ? `+${row.rowPct}%` : `${row.rowPct}%`}
                            </td>
                            {row.cells.map((cell) => {
                              const displayVal = dualGrid.hasTarget ? cell.delta : cell.value;
                              const isPos = cell.winner === "pos" || cell.winner === "target";
                              const isNeg = cell.winner === "neg" || cell.winner === "base";
                              return (
                                <td
                                  key={cell.colPct}
                                  className={`v2-matrix-cell ${isPos ? "is-pos" : isNeg ? "is-neg" : ""}`}
                                >
                                  {displayVal !== null && displayVal !== undefined
                                    ? `${dualGrid.hasTarget && displayVal > 0 ? "+" : ""}£${formatNumber(displayVal, locale, 1)}`
                                    : "—"}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <WideDialog
                    open={matrixModalOpen}
                    onClose={() => setMatrixModalOpen(false)}
                    title={t("v2.priceMatrix")}
                    subtitle={`${entityText(i18n, goodByKey.get(matrixRowGood), "name", matrixRowGood)} × ${entityText(i18n, goodByKey.get(matrixColGood), "name", matrixColGood)}`}
                    icon="grid-3x3"
                    maxWidth={1060}
                    headerActions={
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <label className="v2-select-wrap">
                          <select
                            aria-label={tLocale(locale, "v2.ui.9020eb5d", "Row Good")}
                            value={matrixRowGood}
                            onChange={(e) => setMatrixRowGood(e.target.value)}
                          >
                            {computed.allGoods.map((gk) => (
                              <option key={gk} value={gk}>
                                {entityText(i18n, goodByKey.get(gk), "name", gk)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="v2-select-wrap">
                          <select
                            aria-label={tLocale(locale, "v2.ui.7536dc67", "Column Good")}
                            value={matrixColGood}
                            onChange={(e) => setMatrixColGood(e.target.value)}
                          >
                            {computed.allGoods.map((gk) => (
                              <option key={gk} value={gk}>
                                {entityText(i18n, goodByKey.get(gk), "name", gk)}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    }
                  >
                    <div className="v2-table-wrap">
                      <table className="v2-table">
                        <thead>
                          <tr>
                            <th>
                              {entityText(i18n, goodByKey.get(matrixRowGood), "name", matrixRowGood)} \{" "}
                              {entityText(i18n, goodByKey.get(matrixColGood), "name", matrixColGood)}
                            </th>
                            {dualGrid.steps.map((step) => (
                              <th key={step} className="is-num">
                                {step > 0 ? `+${step}%` : `${step}%`}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {dualGrid.rows.map((row) => (
                            <tr key={row.rowPct}>
                              <td className="tnum" style={{ fontWeight: 700 }}>
                                {row.rowPct > 0 ? `+${row.rowPct}%` : `${row.rowPct}%`}
                              </td>
                              {row.cells.map((cell) => {
                                const displayVal = dualGrid.hasTarget ? cell.delta : cell.value;
                                const isPos = cell.winner === "pos" || cell.winner === "target";
                                const isNeg = cell.winner === "neg" || cell.winner === "base";
                                return (
                                  <td
                                    key={cell.colPct}
                                    className={`v2-matrix-cell ${isPos ? "is-pos" : isNeg ? "is-neg" : ""}`}
                                  >
                                    {displayVal !== null && displayVal !== undefined
                                      ? `${dualGrid.hasTarget && displayVal > 0 ? "+" : ""}£${formatNumber(displayVal, locale, 1)}`
                                      : "—"}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </WideDialog>
                </section>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
