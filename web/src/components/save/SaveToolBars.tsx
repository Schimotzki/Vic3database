import { useEffect, useMemo, useRef, useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import type { CompanySolverFilterState } from "@/core/domain/company-tools-engine";
import {
  formatPlannerCompactMoney,
  type PlannerEntry,
  type PlannerPlanTotals,
  type PlannerState,
} from "@/core/domain/industry-planner-engine";
import { entityText, formatNumber } from "@/core/i18n";
import {
  buildSaveArmyComposerPreset,
  buildSaveCompanySolverPreset,
  buildSaveIncorporationPreset,
  buildSaveIndustryPlannerPreset,
  buildSaveNavyComposerPreset,
  buildSaveOutputCalculatorPreset,
  buildSavePopQualificationsPreset,
  buildSaveStateStatisticsPreset,
  buildSaveTechSimulatorPreset,
  type SavePlannerExcludedBuilding,
} from "@/core/save-parser/adapters";
import type { ArmyUnitEntry, FleetShipEntry } from "@/core/domain/military-calc";
import type { PopCalcState } from "@/core/domain/pop-qualifications-engine";
import { useSaveAdvisor } from "@/core/save-parser/save-store";
import type {
  BuildingRecord,
  CombatUnitGroupRecord,
  CombatUnitTypeRecord,
  CompanyRecord,
  CountryRecord,
  GoodRecord,
  LawRecord,
  MobilizationOptionRecord,
  ProductionMethodGroupRecord,
  ProductionMethodRecord,
  ShipModificationRecord,
  ShipTypeRecord,
  StateRegionRecord,
  TechnologyRecord,
} from "@/core/types";
import { SaveToolPresetBar } from "./SaveToolPresetBar";

// ---------- 1. Company Solver Preset Bar ----------

export interface SaveSolverPresetBarProps {
  countryByTag: ReadonlyMap<string, CountryRecord>;
  stateByKey: ReadonlyMap<string, StateRegionRecord>;
  companyByKey: ReadonlyMap<string, CompanyRecord>;
  techByKey: ReadonlyMap<string, TechnologyRecord>;
  lawByKey: ReadonlyMap<string, LawRecord>;
  currentFilterState: CompanySolverFilterState;
  selectedSolutionCompanies?: CompanyRecord[];
  onApplyFilterState: (next: CompanySolverFilterState) => void;
}

export function SaveSolverPresetBar({
  countryByTag,
  stateByKey,
  companyByKey,
  techByKey,
  lawByKey,
  currentFilterState,
  selectedSolutionCompanies,
  onApplyFilterState,
}: SaveSolverPresetBarProps) {
  const { i18n, t } = useApp();
  const { snapshot, selectedCountryId } = useSaveAdvisor();
  const staticBackupRef = useRef<CompanySolverFilterState | null>(null);
  const [applied, setApplied] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [warningNote, setWarningNote] = useState("");

  useEffect(() => {
    setFeedback("");
    setWarningNote("");
  }, [snapshot?.id, selectedCountryId]);

  const preset = useMemo(() => {
    if (!snapshot || selectedCountryId === null) return null;
    return buildSaveCompanySolverPreset(snapshot, selectedCountryId, {
      countryByTag,
      stateByKey,
      companyByKey,
      techByKey,
      lawByKey,
    });
  }, [snapshot, selectedCountryId, countryByTag, stateByKey, companyByKey, techByKey, lawByKey]);

  const unlockedTechSet = useMemo(
    () => new Set(preset?.unlockedTechKeys ?? []),
    [preset?.unlockedTechKeys],
  );

  // Live tech-readiness check for the currently selected solver solution against active save
  const solutionTechCheck = useMemo(() => {
    if (!preset || !selectedSolutionCompanies || selectedSolutionCompanies.length === 0) {
      return null;
    }
    if (preset.unlockedTechKeys.length === 0) return null;
    const gaps: Array<{ companyKey: string; companyName: string; missingTechNames: string[] }> = [];
    for (const comp of selectedSolutionCompanies) {
      const reqs = (comp.required_technologies || [])
        .map((item) => (typeof item === "string" ? item : item?.key || ""))
        .filter(Boolean);
      const missing = reqs.filter((tk) => !unlockedTechSet.has(tk));
      if (missing.length > 0) {
        const compName = entityText(i18n, comp, "name", comp.key);
        const missingTechNames = missing.map((tk) => {
          const rec = techByKey.get(tk);
          return rec ? entityText(i18n, rec, "name", tk) : tk;
        });
        gaps.push({ companyKey: comp.key, companyName: compName, missingTechNames });
      }
    }
    return {
      totalCompanies: selectedSolutionCompanies.length,
      readyCount: selectedSolutionCompanies.length - gaps.length,
      gaps,
    };
  }, [preset, selectedSolutionCompanies, unlockedTechSet, techByKey, i18n]);

  const summaryText = preset
    ? t(
        "v2.save.solverSummary",
        "{states} states · {techs} techs · {used}/{total} companies ({free} free slots est.)",
        {
          states: preset.ownedStateRegionKeys.length,
          techs: preset.unlockedTechKeys.length,
          used: preset.usedSlots,
          total: preset.estimatedTotalSlots,
          free: preset.availableSlots,
        },
      )
    : "";

  const handleApply = () => {
    if (!preset) return;
    if (!applied) {
      staticBackupRef.current = {
        ...currentFilterState,
        selectedBuildings: [...currentFilterState.selectedBuildings],
        selectedStateRegions: [...currentFilterState.selectedStateRegions],
        selectedStrategicRegions: [...currentFilterState.selectedStrategicRegions],
        requiredCompanies: [...currentFilterState.requiredCompanies],
        excludedCompanies: [...currentFilterState.excludedCompanies],
      };
    }
    const targetStates =
      preset.incorporatedStateRegionKeys.length > 0
        ? preset.incorporatedStateRegionKeys
        : preset.ownedStateRegionKeys;
    const next: CompanySolverFilterState = {
      ...currentFilterState,
      selectedCountryTag: preset.matchedCountryTag,
      selectedStateRegions: targetStates,
      selectedStrategicRegions: [],
      requiredCompanies: preset.knownExistingCompanyKeys,
      autoCompanyCount: false,
      companyCount: Math.max(1, Math.min(30, preset.estimatedTotalSlots)),
    };
    onApplyFilterState(next);
    setApplied(true);
    setFeedback(
      t(
        "v2.save.solverApplied",
        "Applied {tag}: {states} states, {companies} existing companies, {slots} total slots est. ({techs} unlocked techs).",
        {
          tag: preset.countryTag,
          states: targetStates.length,
          companies: preset.knownExistingCompanyKeys.length,
          slots: preset.estimatedTotalSlots,
          techs: preset.unlockedTechKeys.length,
        },
      ),
    );

    const notes: string[] = [];
    if (preset.unknownExistingCompanyKeys.length > 0) {
      notes.push(
        t("v2.save.solverUnknownCompanies", "Skipped {count} unknown/Mod companies: {list}", {
          count: preset.unknownExistingCompanyKeys.length,
          list: preset.unknownExistingCompanyKeys.slice(0, 4).join(", "),
        }),
      );
    }
    if (currentFilterState.selectedBuildings.length === 0) {
      notes.push(
        t(
          "v2.save.solverPickBuildingsHint",
          "Next: select target industries below and click Solve to compute optimal combinations.",
        ),
      );
    }
    setWarningNote(notes.join(" · "));
  };

  const handleRestore = () => {
    if (!staticBackupRef.current) return;
    onApplyFilterState(staticBackupRef.current);
    staticBackupRef.current = null;
    setApplied(false);
    setFeedback("");
    setWarningNote("");
  };

  const techCheckNode = solutionTechCheck ? (
    <div className="v2-save-tech-check tnum">
      {solutionTechCheck.gaps.length === 0 ? (
        <span className="v2-save-tech-ok">
          <LucideIcon name="check-circle-2" size={14} />
          <span>
            {t(
              "v2.save.solverTechAllReady",
              "Save Tech Check: all {count} companies in this plan have required technologies unlocked.",
              { count: solutionTechCheck.totalCompanies },
            )}
          </span>
        </span>
      ) : (
        <div className="v2-save-tech-gaps">
          <LucideIcon name="flask-conical" size={14} />
          <span>
            {t(
              "v2.save.solverTechGaps",
              "Save Tech Check ({ready}/{total} ready):",
              {
                ready: solutionTechCheck.readyCount,
                total: solutionTechCheck.totalCompanies,
              },
            )}
          </span>
          {solutionTechCheck.gaps.map((g) => (
            <span key={g.companyKey} className="v2-save-chip is-warn">
              {g.companyName}: -{g.missingTechNames.join(", ")}
            </span>
          ))}
        </div>
      )}
    </div>
  ) : null;

  return (
    <SaveToolPresetBar
      summaryText={summaryText}
      applyLabel={t("v2.save.applyToSolver", "Import Save to Solver")}
      onApply={handleApply}
      canRestoreStatic={applied && Boolean(staticBackupRef.current)}
      onRestoreStatic={handleRestore}
      feedback={feedback}
      warningNote={warningNote}
      detailsNode={techCheckNode}
    />
  );
}

// ---------- 2. Industry Planner Preset Bar ----------

export interface SavePlannerPresetBarProps {
  countryByTag: ReadonlyMap<string, CountryRecord>;
  stateByKey: ReadonlyMap<string, StateRegionRecord>;
  buildingByKey: ReadonlyMap<string, BuildingRecord>;
  pmGroupByKey: ReadonlyMap<string, ProductionMethodGroupRecord>;
  pmByKey: ReadonlyMap<string, ProductionMethodRecord>;
  goodByKey: ReadonlyMap<string, GoodRecord>;
  companyByKey: ReadonlyMap<string, CompanyRecord>;
  techByKey: ReadonlyMap<string, TechnologyRecord>;
  currentPlannerState: PlannerState | null;
  currentTotals?: PlannerPlanTotals | null;
  /** Recomputes frozen baseline entries under the live global params (prices, throughput, decrees) */
  computeBaselineTotals?: (baselineEntries: PlannerEntry[]) => PlannerPlanTotals | null;
  onApplyPlannerState: (next: PlannerState) => void;
}

interface FrozenSaveBaseline {
  annualGdp: number;
  totalEmployment: number;
  weeklyNetValue: number;
}

export function SavePlannerPresetBar({
  countryByTag,
  stateByKey,
  buildingByKey,
  pmGroupByKey,
  pmByKey,
  goodByKey,
  companyByKey,
  techByKey,
  currentPlannerState,
  currentTotals,
  computeBaselineTotals,
  onApplyPlannerState,
}: SavePlannerPresetBarProps) {
  const { locale, i18n, t } = useApp();
  const { snapshot, selectedCountryId } = useSaveAdvisor();
  const [targetStateId, setTargetStateId] = useState<number | "all">("all");
  const staticBackupRef = useRef<PlannerState | null>(null);
  const [baselineEntries, setBaselineEntries] = useState<PlannerEntry[] | null>(null);
  const captureBaselineRef = useRef(false);
  const [applied, setApplied] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [lastExcluded, setLastExcluded] = useState<SavePlannerExcludedBuilding[]>([]);
  const [fallbackBaselineTotals, setFallbackBaselineTotals] = useState<FrozenSaveBaseline | null>(null);

  // Reset state picker, baseline & stale feedback whenever active save or observed country changes
  useEffect(() => {
    setTargetStateId("all");
    setFeedback("");
    setLastExcluded([]);
    setFallbackBaselineTotals(null);
    setBaselineEntries(null);
    captureBaselineRef.current = false;
  }, [snapshot?.id, selectedCountryId]);

  // Fallback capture if caller did not provide computeBaselineTotals
  useEffect(() => {
    if (!captureBaselineRef.current || !currentTotals) return;
    captureBaselineRef.current = false;
    setFallbackBaselineTotals({
      annualGdp: currentTotals.annualGdp,
      totalEmployment: currentTotals.totalEmployment,
      weeklyNetValue: currentTotals.weeklyNetValue,
    });
  }, [currentTotals]);

  // Recompute frozen save baseline under live global params (prices, throughput, decrees)
  const baselineTotals = useMemo<FrozenSaveBaseline | null>(() => {
    if (!applied) return null;
    if (baselineEntries && computeBaselineTotals) {
      const recomputed = computeBaselineTotals(baselineEntries);
      if (recomputed) {
        return {
          annualGdp: recomputed.annualGdp,
          totalEmployment: recomputed.totalEmployment,
          weeklyNetValue: recomputed.weeklyNetValue,
        };
      }
    }
    return fallbackBaselineTotals;
  }, [applied, baselineEntries, computeBaselineTotals, fallbackBaselineTotals]);

  // Always validate targetStateId against the active country BEFORE calling the adapter
  const safeTargetStateId = useMemo<number | "all">(() => {
    if (targetStateId === "all" || !snapshot || selectedCountryId === null) return "all";
    const country = snapshot.countries[selectedCountryId];
    return country && country.ownedStateIds.includes(targetStateId) ? targetStateId : "all";
  }, [targetStateId, snapshot, selectedCountryId]);

  const preset = useMemo(() => {
    if (!snapshot || selectedCountryId === null) return null;
    return buildSaveIndustryPlannerPreset(
      snapshot,
      selectedCountryId,
      {
        countryByTag,
        stateByKey,
        buildingByKey,
        pmGroupByKey,
        pmByKey,
        goodByKey,
        companyByKey,
        techByKey,
      },
      { targetStateId: safeTargetStateId },
    );
  }, [
    snapshot,
    selectedCountryId,
    countryByTag,
    stateByKey,
    buildingByKey,
    pmGroupByKey,
    pmByKey,
    goodByKey,
    companyByKey,
    techByKey,
    safeTargetStateId,
  ]);

  const summaryText = preset
    ? t(
        "v2.save.plannerSummary",
        "{buildings} buildings · {states} states · {companies} companies · {prices}",
        {
          buildings: preset.entries.length,
          states: preset.selectedStateKeys.length,
          companies: preset.companyThroughputConfigs.length,
          prices: preset.hasLiveMarketPrices
            ? t("v2.save.livePricesYes", "live market prices")
            : t("v2.save.livePricesNo", "baseline prices"),
        },
      )
    : "";

  const reasonLabel = (reason: SavePlannerExcludedBuilding["reason"]): string => {
    switch (reason) {
      case "non_productive_building":
        return t("v2.save.reasonNonProductive", "Monument / Company HQ");
      case "unknown_building":
        return t("v2.save.reasonUnknownBuilding", "Unknown / Mod building");
      case "missing_pms":
        return t("v2.save.reasonMissingPms", "Missing PM list");
      case "incompatible_pms":
        return t("v2.save.reasonIncompatiblePms", "Incompatible PMs");
    }
  };

  const handleApply = () => {
    if (!preset || !currentPlannerState) return;
    if (!applied) {
      staticBackupRef.current = {
        ...currentPlannerState,
        entries: currentPlannerState.entries.map((e) => ({ ...e, methodKeys: [...e.methodKeys] })),
        selectedStateKeys: [...currentPlannerState.selectedStateKeys],
        priceOffsets: { ...currentPlannerState.priceOffsets },
        companyThroughputConfigs: currentPlannerState.companyThroughputConfigs.map((c) => ({
          ...c,
          selectedExtensions: [...c.selectedExtensions],
        })),
        companyProsperityKeys: [...currentPlannerState.companyProsperityKeys],
        activeTechnologyKeys: [...(currentPlannerState.activeTechnologyKeys || [])],
      };
    }
    const clonedEntries = preset.entries.map((e) => ({ ...e, methodKeys: [...e.methodKeys] }));
    setBaselineEntries(clonedEntries.map((e) => ({ ...e, methodKeys: [...e.methodKeys] })));
    captureBaselineRef.current = true;
    setFallbackBaselineTotals(null);

    const next: PlannerState = {
      ...currentPlannerState,
      entries: clonedEntries,
      selectedStateKeys: preset.selectedStateKeys,
      importedCountryTag: preset.matchedCountryTag,
      techEraPreset: preset.techEraPreset || currentPlannerState.techEraPreset,
      priceOffsets: preset.hasLiveMarketPrices ? preset.priceOffsets : {},
      importedCompanyKeys: preset.companyThroughputConfigs.map((c) => c.companyKey),
      companyThroughputConfigs: preset.companyThroughputConfigs,
      companyProsperityKeys: preset.companyProsperityKeys,
    };
    onApplyPlannerState(next);
    setApplied(true);
    setLastExcluded(preset.excludedBuildings);
    setFeedback(
      t(
        "v2.save.plannerApplied",
        "Imported {entries} building rows ({excluded} excluded) across {states} states for {tag}.",
        {
          entries: preset.entries.length,
          excluded: preset.excludedBuildings.length,
          states: preset.selectedStateKeys.length,
          tag: preset.countryTag,
        },
      ),
    );
  };

  const handleResetToSaveBaseline = () => {
    if (!baselineEntries || !currentPlannerState) return;
    const restored = baselineEntries.map((e) => ({ ...e, methodKeys: [...e.methodKeys] }));
    captureBaselineRef.current = true;
    onApplyPlannerState({
      ...currentPlannerState,
      entries: restored,
    });
  };

  const handleRestore = () => {
    if (!staticBackupRef.current) return;
    onApplyPlannerState(staticBackupRef.current);
    staticBackupRef.current = null;
    setBaselineEntries(null);
    captureBaselineRef.current = false;
    setFallbackBaselineTotals(null);
    setApplied(false);
    setFeedback("");
    setLastExcluded([]);
  };

  const statePicker =
    preset && preset.stateOptions.length > 0 ? (
      <select
        className="v2-save-country-select tnum"
        aria-label={t("v2.save.plannerScopeState", "Target save state")}
        value={safeTargetStateId === "all" ? "all" : String(safeTargetStateId)}
        onChange={(e) => {
          const val = e.target.value;
          setTargetStateId(val === "all" ? "all" : Number(val));
        }}
      >
        <option value="all">
          {t("v2.save.plannerAllStates", "All owned states ({count})", {
            count: preset.stateOptions.length,
          })}
        </option>
        {preset.stateOptions.map((st) => {
          const rec = stateByKey.get(st.regionKey);
          const name = rec ? entityText(i18n, rec, "name", st.regionKey) : st.regionKey;
          return (
            <option key={st.stateId} value={String(st.stateId)}>
              {name} ({st.totalLevels} lvls)
            </option>
          );
        })}
      </select>
    ) : null;

  const deltaTone = (v: number) => (v > 0.5 ? "is-pos" : v < -0.5 ? "is-neg" : "is-neu");
  const fmtMoneyDelta = (v: number) =>
    `${v > 0 ? "+" : v < 0 ? "-" : ""}£${formatPlannerCompactMoney(Math.abs(v), locale)}`;
  const fmtIntDelta = (v: number) =>
    `${v > 0 ? "+" : ""}${formatNumber(Math.round(v), locale, 0)}`;

  const deltaGdp = baselineTotals && currentTotals ? currentTotals.annualGdp - baselineTotals.annualGdp : 0;
  const deltaEmp =
    baselineTotals && currentTotals ? currentTotals.totalEmployment - baselineTotals.totalEmployment : 0;
  const deltaNet =
    baselineTotals && currentTotals ? currentTotals.weeklyNetValue - baselineTotals.weeklyNetValue : 0;
  const hasDelta =
    Boolean(baselineTotals && currentTotals) &&
    (Math.abs(deltaGdp) >= 1 || Math.abs(deltaEmp) >= 1 || Math.abs(deltaNet) >= 1);

  const detailsNode = (
    <>
      {applied && baselineTotals && currentTotals ? (
        <div className="v2-save-delta-strip tnum">
          <div className="v2-save-delta-items">
            <span className="v2-save-delta-label">
              {t("v2.save.plannerDeltaTitle", "vs. Save Baseline:")}
            </span>
            <span className="v2-save-delta-pill">
              <span>{t("v2.save.deltaGdp", "Δ GDP")}</span>
              <span className={`v2-save-delta-val ${deltaTone(deltaGdp)}`}>
                {fmtMoneyDelta(deltaGdp)}
              </span>
            </span>
            <span className="v2-save-delta-pill">
              <span>{t("v2.save.deltaEmp", "Δ Jobs")}</span>
              <span className={`v2-save-delta-val ${deltaTone(deltaEmp)}`}>
                {fmtIntDelta(deltaEmp)}
              </span>
            </span>
            <span className="v2-save-delta-pill">
              <span>{t("v2.save.deltaWeeklyNet", "Δ Weekly Net")}</span>
              <span className={`v2-save-delta-val ${deltaTone(deltaNet)}`}>
                {fmtMoneyDelta(deltaNet)}
              </span>
            </span>
          </div>
          {hasDelta && baselineEntries ? (
            <button type="button" className="v2-save-bar-btn" onClick={handleResetToSaveBaseline}>
              <LucideIcon name="rotate-ccw" size={13} />
              <span>{t("v2.save.resetSaveBuildings", "Reset Save Buildings")}</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {lastExcluded.length > 0 ? (
        <details className="v2-save-excluded-details">
          <summary className="tnum">
            {t("v2.save.plannerExcludedToggle", "View {count} excluded save buildings", {
              count: lastExcluded.length,
            })}
          </summary>
          <ul className="v2-save-excluded-list tnum">
            {lastExcluded.slice(0, 60).map((item) => {
              const stRec = item.regionKey ? stateByKey.get(item.regionKey) : undefined;
              const stName = stRec
                ? entityText(i18n, stRec, "name", item.regionKey || "")
                : item.regionKey || "-";
              return (
                <li key={item.buildingId}>
                  <code>{item.buildingKey}</code> · {stName} · Lv.{item.levels} ({reasonLabel(item.reason)})
                </li>
              );
            })}
            {lastExcluded.length > 60 ? <li>+{lastExcluded.length - 60} …</li> : null}
          </ul>
        </details>
      ) : null}
    </>
  );

  return (
    <SaveToolPresetBar
      summaryText={summaryText}
      applyLabel={t("v2.save.applyToPlanner", "Import Save to Planner")}
      onApply={handleApply}
      extraControls={statePicker}
      canRestoreStatic={applied && Boolean(staticBackupRef.current)}
      onRestoreStatic={handleRestore}
      feedback={feedback}
      detailsNode={detailsNode}
    />
  );
}

// ---------- 3. Incorporation Calculator Preset Bar (/culture/incorporation) ----------

export interface SaveIncorporationPresetBarProps {
  countryByTag: ReadonlyMap<string, CountryRecord>;
  stateByKey: ReadonlyMap<string, StateRegionRecord>;
  onApplyIncorporation: (payload: {
    countryTag: string;
    ownedStateKeys: string[];
  }) => void;
}

export function SaveIncorporationPresetBar({
  countryByTag,
  stateByKey,
  onApplyIncorporation,
}: SaveIncorporationPresetBarProps) {
  const { t } = useApp();
  const { snapshot, selectedCountryId } = useSaveAdvisor();
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    setFeedback("");
  }, [snapshot?.id, selectedCountryId]);

  const preset = useMemo(() => {
    if (!snapshot || selectedCountryId === null) return null;
    return buildSaveIncorporationPreset(snapshot, selectedCountryId, {
      countryByTag,
      stateByKey,
    });
  }, [snapshot, selectedCountryId, countryByTag, stateByKey]);

  const summaryText = preset
    ? t(
        "v2.save.incSummary",
        "{owned} owned states ({inc} incorporated · {uninc} unincorporated)",
        {
          owned: preset.ownedStateKeys.length,
          inc: preset.incorporatedStateKeys.length,
          uninc: preset.unincorporatedStateKeys.length,
        },
      )
    : "";

  const handleApply = () => {
    if (!preset) return;
    onApplyIncorporation({
      countryTag: preset.matchedCountryTag,
      ownedStateKeys: preset.ownedStateKeys,
    });
    setFeedback(
      t(
        "v2.save.incApplied",
        "Loaded {tag} with {owned} current states into the Incorporation Calculator.",
        {
          tag: preset.countryTag,
          owned: preset.ownedStateKeys.length,
        },
      ),
    );
  };

  return (
    <SaveToolPresetBar
      summaryText={summaryText}
      applyLabel={t("v2.save.applyToInc", "Import Save Territory")}
      onApply={handleApply}
      feedback={feedback}
    />
  );
}

// ---------- 4. State Statistics Preset Bar (/region/statistics) ----------

export interface SaveStateStatsPresetBarProps {
  countryByTag: ReadonlyMap<string, CountryRecord>;
  landStateKeySet: ReadonlySet<string>;
  currentCountryTag: string;
  currentStateKeys: string[];
  onApplyStateStats: (payload: { countryTag: string; stateKeys: string[] }) => void;
}

export function SaveStateStatsPresetBar({
  countryByTag,
  landStateKeySet,
  currentCountryTag,
  currentStateKeys,
  onApplyStateStats,
}: SaveStateStatsPresetBarProps) {
  const { t } = useApp();
  const { snapshot, selectedCountryId } = useSaveAdvisor();
  const staticBackupRef = useRef<{ countryTag: string; stateKeys: string[] } | null>(null);
  const [applied, setApplied] = useState(false);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    setFeedback("");
  }, [snapshot?.id, selectedCountryId]);

  const preset = useMemo(() => {
    if (!snapshot || selectedCountryId === null) return null;
    return buildSaveStateStatisticsPreset(snapshot, selectedCountryId, {
      countryByTag,
      landStateKeySet,
    });
  }, [snapshot, selectedCountryId, countryByTag, landStateKeySet]);

  const summaryText = preset
    ? t(
        "v2.save.statsSummary",
        "{states} land states in current borders ({unknown} unknown skipped)",
        {
          states: preset.selectedStateKeys.length,
          unknown: preset.unknownRegionKeys.length,
        },
      )
    : "";

  const handleApply = () => {
    if (!preset) return;
    if (!applied) {
      staticBackupRef.current = {
        countryTag: currentCountryTag,
        stateKeys: [...currentStateKeys],
      };
    }
    onApplyStateStats({
      countryTag: preset.matchedCountryTag,
      stateKeys: preset.selectedStateKeys,
    });
    setApplied(true);
    setFeedback(
      t("v2.save.statsApplied", "Loaded {states} owned states for {tag}.", {
        states: preset.selectedStateKeys.length,
        tag: preset.countryTag,
      }),
    );
  };

  const handleRestore = () => {
    if (!staticBackupRef.current) return;
    onApplyStateStats(staticBackupRef.current);
    staticBackupRef.current = null;
    setApplied(false);
    setFeedback("");
  };

  return (
    <SaveToolPresetBar
      summaryText={summaryText}
      applyLabel={t("v2.save.applyToStats", "Import Save Territory")}
      onApply={handleApply}
      canRestoreStatic={applied && Boolean(staticBackupRef.current)}
      onRestoreStatic={handleRestore}
      feedback={feedback}
    />
  );
}

// ---------- 5. Technology Simulator Preset Bar (/technology/simulator) ----------

export interface SaveTechSimulatorPresetBarProps {
  countryByTag: ReadonlyMap<string, CountryRecord>;
  techByKey: ReadonlyMap<string, TechnologyRecord>;
  currentCountryTag: string;
  currentUnlockedKeys: ReadonlySet<string>;
  onApplyTechSave: (payload: { countryTag: string; unlockedKeys: Set<string> }) => void;
}

export function SaveTechSimulatorPresetBar({
  countryByTag,
  techByKey,
  currentCountryTag,
  currentUnlockedKeys,
  onApplyTechSave,
}: SaveTechSimulatorPresetBarProps) {
  const { t } = useApp();
  const { snapshot, selectedCountryId } = useSaveAdvisor();
  const staticBackupRef = useRef<{ countryTag: string; unlockedKeys: string[] } | null>(null);
  const [applied, setApplied] = useState(false);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    setFeedback("");
  }, [snapshot?.id, selectedCountryId]);

  const preset = useMemo(() => {
    if (!snapshot || selectedCountryId === null) return null;
    return buildSaveTechSimulatorPreset(snapshot, selectedCountryId, {
      countryByTag,
      techByKey,
    });
  }, [snapshot, selectedCountryId, countryByTag, techByKey]);

  const summaryText = preset
    ? t("v2.save.techSimSummary", "{unlocked}/{total} technologies unlocked ({unknown} unknown skipped)", {
        unlocked: preset.unlockedTechKeys.length,
        total: preset.totalTechCount,
        unknown: preset.unknownTechKeys.length,
      })
    : "";

  const handleApply = () => {
    if (!preset) return;
    if (!applied) {
      staticBackupRef.current = {
        countryTag: currentCountryTag,
        unlockedKeys: Array.from(currentUnlockedKeys),
      };
    }
    onApplyTechSave({
      countryTag: preset.matchedCountryTag,
      unlockedKeys: new Set(preset.unlockedTechKeys),
    });
    setApplied(true);
    setFeedback(
      t("v2.save.techSimApplied", "Loaded {unlocked} unlocked technologies for {tag} into Tech Simulator.", {
        unlocked: preset.unlockedTechKeys.length,
        tag: preset.countryTag,
      }),
    );
  };

  const handleRestore = () => {
    if (!staticBackupRef.current) return;
    onApplyTechSave({
      countryTag: staticBackupRef.current.countryTag,
      unlockedKeys: new Set(staticBackupRef.current.unlockedKeys),
    });
    staticBackupRef.current = null;
    setApplied(false);
    setFeedback("");
  };

  return (
    <SaveToolPresetBar
      summaryText={summaryText}
      applyLabel={t("v2.save.applyToTechSim", "Import Save Tech Tree")}
      onApply={handleApply}
      canRestoreStatic={applied && Boolean(staticBackupRef.current)}
      onRestoreStatic={handleRestore}
      feedback={feedback}
    />
  );
}

// ---------- 6. Company Composer Preset Bar (/company/composer) ----------

export interface SaveComposerPresetBarProps {
  countryByTag: ReadonlyMap<string, CountryRecord>;
  stateByKey: ReadonlyMap<string, StateRegionRecord>;
  companyByKey: ReadonlyMap<string, CompanyRecord>;
  currentCountryTag: string;
  currentCompanyKeys: string[];
  onApplyComposerSave: (payload: { countryTag: string; companyKeys: string[] }) => void;
}

export function SaveComposerPresetBar({
  countryByTag,
  stateByKey,
  companyByKey,
  currentCountryTag,
  currentCompanyKeys,
  onApplyComposerSave,
}: SaveComposerPresetBarProps) {
  const { t } = useApp();
  const { snapshot, selectedCountryId } = useSaveAdvisor();
  const staticBackupRef = useRef<{ countryTag: string; companyKeys: string[] } | null>(null);
  const [applied, setApplied] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [warningNote, setWarningNote] = useState("");

  useEffect(() => {
    setFeedback("");
    setWarningNote("");
  }, [snapshot?.id, selectedCountryId]);

  const preset = useMemo(() => {
    if (!snapshot || selectedCountryId === null) return null;
    return buildSaveCompanySolverPreset(snapshot, selectedCountryId, {
      countryByTag,
      stateByKey,
      companyByKey,
    });
  }, [snapshot, selectedCountryId, countryByTag, stateByKey, companyByKey]);

  const summaryText = preset
    ? t(
        "v2.save.composerSummary",
        "{known} known active companies ({unknown} unknown/Mod skipped)",
        {
          known: preset.knownExistingCompanyKeys.length,
          unknown: preset.unknownExistingCompanyKeys.length,
        },
      )
    : "";

  const handleApply = () => {
    if (!preset) return;
    if (!applied) {
      staticBackupRef.current = {
        countryTag: currentCountryTag,
        companyKeys: [...currentCompanyKeys],
      };
    }
    onApplyComposerSave({
      countryTag: preset.matchedCountryTag,
      companyKeys: preset.knownExistingCompanyKeys,
    });
    setApplied(true);
    setFeedback(
      t("v2.save.composerApplied", "Loaded {count} existing companies for {tag} into Company Composer.", {
        count: preset.knownExistingCompanyKeys.length,
        tag: preset.countryTag,
      }),
    );
    setWarningNote(
      preset.unknownExistingCompanyKeys.length > 0
        ? t("v2.save.solverUnknownCompanies", "Skipped {count} unknown/Mod companies: {list}", {
            count: preset.unknownExistingCompanyKeys.length,
            list: preset.unknownExistingCompanyKeys.slice(0, 4).join(", "),
          })
        : "",
    );
  };

  const handleRestore = () => {
    if (!staticBackupRef.current) return;
    onApplyComposerSave(staticBackupRef.current);
    staticBackupRef.current = null;
    setApplied(false);
    setFeedback("");
    setWarningNote("");
  };

  return (
    <SaveToolPresetBar
      summaryText={summaryText}
      applyLabel={t("v2.save.applyToComposer", "Import Active Companies")}
      onApply={handleApply}
      canRestoreStatic={applied && Boolean(staticBackupRef.current)}
      onRestoreStatic={handleRestore}
      feedback={feedback}
      warningNote={warningNote}
    />
  );
}

// ---------- 7. Army Composer Preset Bar ----------

export interface SaveArmyPresetBarProps {
  combatUnitTypes: readonly CombatUnitTypeRecord[];
  byUnitGroup: ReadonlyMap<string, CombatUnitGroupRecord>;
  mobilizationOptions: readonly MobilizationOptionRecord[];
  byTech: ReadonlyMap<string, TechnologyRecord>;
  byGood: ReadonlyMap<string, GoodRecord>;
  currentState: {
    entries: ArmyUnitEntry[];
    mobilizationKeys: string[];
    plannerEra: number;
    priceOffsets: Record<string, number>;
  };
  onApplyArmySave: (patch: {
    entries: ArmyUnitEntry[];
    mobilizationKeys: string[];
    plannerEra: number;
    priceOffsets: Record<string, number>;
    unlockedUnitKeys: string[] | null;
  }) => void;
}

export function SaveArmyPresetBar({
  combatUnitTypes,
  byUnitGroup,
  mobilizationOptions,
  byTech,
  byGood,
  currentState,
  onApplyArmySave,
}: SaveArmyPresetBarProps) {
  const { locale, t } = useApp();
  const { snapshot, selectedCountryId } = useSaveAdvisor();
  const backupRef = useRef<SaveArmyPresetBarProps["currentState"] | null>(null);
  const [applied, setApplied] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [warningNote, setWarningNote] = useState("");

  useEffect(() => {
    setFeedback("");
    setWarningNote("");
  }, [snapshot?.id, selectedCountryId]);

  const preset = useMemo(() => {
    if (!snapshot || selectedCountryId === null) return null;
    return buildSaveArmyComposerPreset(snapshot, selectedCountryId, {
      combatUnitTypes,
      byUnitGroup,
      mobilizationOptions,
      byTech,
      byGood,
    });
  }, [snapshot, selectedCountryId, combatUnitTypes, byUnitGroup, mobilizationOptions, byTech, byGood]);

  const summaryText = preset
    ? t(
        "v2.save.armySummary",
        "Era {era} · {units} unlocked units · {mobs} mobs{scale}{prices}",
        {
          era: preset.techEra,
          units: preset.unlockedUnitKeys.length,
          mobs: preset.unlockedMobKeys.length,
          scale:
            preset.saveArmyUnits !== null
              ? ` · ${formatNumber(preset.saveArmyUnits, locale, 0)} (${preset.saveArmyFormations ?? 0})`
              : "",
          prices: preset.hasLiveMarketPrices
            ? ` · ${t("v2.save.livePricesTag", "Live Prices")}`
            : "",
        },
      )
    : "";

  const handleApply = () => {
    if (!preset) return;
    if (!applied) {
      backupRef.current = {
        entries: currentState.entries.map((e) => ({ ...e })),
        mobilizationKeys: [...currentState.mobilizationKeys],
        plannerEra: currentState.plannerEra,
        priceOffsets: { ...currentState.priceOffsets },
      };
    }
    onApplyArmySave({
      entries:
        preset.suggestedEntries.length > 0 ? preset.suggestedEntries : currentState.entries,
      mobilizationKeys:
        preset.suggestedMobilizationKeys.length > 0
          ? preset.suggestedMobilizationKeys
          : currentState.mobilizationKeys,
      plannerEra: preset.techEra,
      priceOffsets: preset.priceOffsets,
      unlockedUnitKeys: preset.unlockedTechCount > 0 ? preset.unlockedUnitKeys : null,
    });
    setApplied(true);
    setFeedback(
      t(
        "v2.save.armyApplied",
        "Applied {tag}: Era {era}, {unlocked} unlocked units, {prices} live market price offsets.",
        {
          tag: preset.countryTag,
          era: preset.techEra,
          unlocked: preset.unlockedUnitKeys.length,
          prices: Object.keys(preset.priceOffsets).length,
        },
      ),
    );
    setWarningNote(
      !preset.hasLiveMarketPrices
        ? t("v2.save.noLivePricesHint", "Live market prices are not present in this save; base prices are used.")
        : "",
    );
  };

  const handleRestore = () => {
    if (!backupRef.current) return;
    onApplyArmySave({ ...backupRef.current, unlockedUnitKeys: null });
    backupRef.current = null;
    setApplied(false);
    setFeedback("");
    setWarningNote("");
  };

  return (
    <SaveToolPresetBar
      summaryText={summaryText}
      applyLabel={t("v2.save.applyToArmy", "Apply Save Army")}
      onApply={handleApply}
      canRestoreStatic={applied && Boolean(backupRef.current)}
      onRestoreStatic={handleRestore}
      feedback={feedback}
      warningNote={warningNote}
    />
  );
}

// ---------- 8. Navy Composer Preset Bar ----------

export interface SaveNavyPresetBarProps {
  shipTypes: readonly ShipTypeRecord[];
  byShipMod: ReadonlyMap<string, ShipModificationRecord>;
  byTech: ReadonlyMap<string, TechnologyRecord>;
  byGood: ReadonlyMap<string, GoodRecord>;
  currentState: {
    entries: FleetShipEntry[];
    presetEra: number;
    priceOffsets: Record<string, number>;
  };
  onApplyNavySave: (patch: {
    entries: FleetShipEntry[];
    presetEra: number;
    priceOffsets: Record<string, number>;
    unlockedShipKeys: string[] | null;
  }) => void;
}

export function SaveNavyPresetBar({
  shipTypes,
  byShipMod,
  byTech,
  byGood,
  currentState,
  onApplyNavySave,
}: SaveNavyPresetBarProps) {
  const { locale, t } = useApp();
  const { snapshot, selectedCountryId } = useSaveAdvisor();
  const backupRef = useRef<SaveNavyPresetBarProps["currentState"] | null>(null);
  const [applied, setApplied] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [warningNote, setWarningNote] = useState("");

  useEffect(() => {
    setFeedback("");
    setWarningNote("");
  }, [snapshot?.id, selectedCountryId]);

  const preset = useMemo(() => {
    if (!snapshot || selectedCountryId === null) return null;
    return buildSaveNavyComposerPreset(snapshot, selectedCountryId, {
      shipTypes,
      byShipMod,
      byTech,
      byGood,
    });
  }, [snapshot, selectedCountryId, shipTypes, byShipMod, byTech, byGood]);

  const summaryText = preset
    ? t(
        "v2.save.navySummary",
        "Era {era} · {ships} unlocked ship classes · {mods} refits{scale}{prices}",
        {
          era: preset.techEra,
          ships: preset.unlockedShipKeys.length,
          mods: preset.unlockedShipModKeys.length,
          scale:
            preset.saveNavyUnits !== null
              ? ` · ${formatNumber(preset.saveNavyUnits, locale, 0)} (${preset.saveNavyFormations ?? 0})`
              : "",
          prices: preset.hasLiveMarketPrices
            ? ` · ${t("v2.save.livePricesTag", "Live Prices")}`
            : "",
        },
      )
    : "";

  const handleApply = () => {
    if (!preset) return;
    if (!applied) {
      backupRef.current = {
        entries: currentState.entries.map((e) => ({
          ...e,
          config: { slots: { ...e.config.slots }, utilities: [...e.config.utilities] },
        })),
        presetEra: currentState.presetEra,
        priceOffsets: { ...currentState.priceOffsets },
      };
    }
    onApplyNavySave({
      entries:
        preset.suggestedEntries.length > 0 ? preset.suggestedEntries : currentState.entries,
      presetEra: preset.techEra,
      priceOffsets: preset.priceOffsets,
      unlockedShipKeys: preset.unlockedTechCount > 0 ? preset.unlockedShipKeys : null,
    });
    setApplied(true);
    setFeedback(
      t(
        "v2.save.navyApplied",
        "Applied {tag}: Era {era}, {unlocked} unlocked ships, {prices} live market price offsets.",
        {
          tag: preset.countryTag,
          era: preset.techEra,
          unlocked: preset.unlockedShipKeys.length,
          prices: Object.keys(preset.priceOffsets).length,
        },
      ),
    );
    setWarningNote(
      !preset.hasLiveMarketPrices
        ? t("v2.save.noLivePricesHint", "Live market prices are not present in this save; base prices are used.")
        : "",
    );
  };

  const handleRestore = () => {
    if (!backupRef.current) return;
    onApplyNavySave({ ...backupRef.current, unlockedShipKeys: null });
    backupRef.current = null;
    setApplied(false);
    setFeedback("");
    setWarningNote("");
  };

  return (
    <SaveToolPresetBar
      summaryText={summaryText}
      applyLabel={t("v2.save.applyToNavy", "Apply Save Fleet")}
      onApply={handleApply}
      canRestoreStatic={applied && Boolean(backupRef.current)}
      onRestoreStatic={handleRestore}
      feedback={feedback}
      warningNote={warningNote}
    />
  );
}

// ---------- 9. Output Calculator Preset Bar ----------

export interface SaveOutputCalcPresetBarProps {
  activeBuildingKey: string;
  stateByKey: ReadonlyMap<string, StateRegionRecord>;
  buildingByKey: ReadonlyMap<string, BuildingRecord>;
  pmGroupByKey: ReadonlyMap<string, ProductionMethodGroupRecord>;
  pmByKey: ReadonlyMap<string, ProductionMethodRecord>;
  goodByKey: ReadonlyMap<string, GoodRecord>;
  companyByKey: ReadonlyMap<string, CompanyRecord>;
  techByKey?: ReadonlyMap<string, TechnologyRecord>;
  currentSnapshot: {
    priceOffsets: Record<string, number>;
    methodKeys: string[];
    level: number;
    selectedStateKey: string;
    companyKey: string;
    companyProsperityKeys: string[];
  };
  onApplyOutputSave: (patch: {
    priceOffsets: Record<string, number>;
    methodKeys: string[];
    level?: number;
    selectedStateKey: string;
    companyKey: string;
    companyProsperityKeys: string[];
  }) => void;
}

export function SaveOutputCalcPresetBar({
  activeBuildingKey,
  stateByKey,
  buildingByKey,
  pmGroupByKey,
  pmByKey,
  goodByKey,
  companyByKey,
  techByKey,
  currentSnapshot,
  onApplyOutputSave,
}: SaveOutputCalcPresetBarProps) {
  const { i18n, t } = useApp();
  const { snapshot, selectedCountryId } = useSaveAdvisor();
  const [targetStateId, setTargetStateId] = useState<number | null>(null);
  const backupRef = useRef<SaveOutputCalcPresetBarProps["currentSnapshot"] | null>(null);
  const [applied, setApplied] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [warningNote, setWarningNote] = useState("");

  useEffect(() => {
    setTargetStateId(null);
    setFeedback("");
    setWarningNote("");
  }, [snapshot?.id, selectedCountryId]);

  const preset = useMemo(() => {
    if (!snapshot || selectedCountryId === null) return null;
    return buildSaveOutputCalculatorPreset(
      snapshot,
      selectedCountryId,
      {
        stateByKey,
        buildingByKey,
        pmGroupByKey,
        pmByKey,
        goodByKey,
        companyByKey,
        techByKey,
      },
      { buildingKey: activeBuildingKey, targetStateId },
    );
  }, [
    snapshot,
    selectedCountryId,
    stateByKey,
    buildingByKey,
    pmGroupByKey,
    pmByKey,
    goodByKey,
    companyByKey,
    techByKey,
    activeBuildingKey,
    targetStateId,
  ]);

  const summaryText = preset
    ? t(
        "v2.save.outputCalcSummary",
        "Era {era} · {prices} market prices · {companies} active companies",
        {
          era: preset.techEra,
          prices: Object.keys(preset.priceOffsets).length,
          companies: preset.companyProsperityKeys.length,
        },
      )
    : "";

  const handleApply = () => {
    if (!preset) return;
    if (!applied) {
      backupRef.current = {
        priceOffsets: { ...currentSnapshot.priceOffsets },
        methodKeys: [...currentSnapshot.methodKeys],
        level: currentSnapshot.level,
        selectedStateKey: currentSnapshot.selectedStateKey,
        companyKey: currentSnapshot.companyKey,
        companyProsperityKeys: [...currentSnapshot.companyProsperityKeys],
      };
    }
    onApplyOutputSave({
      priceOffsets: preset.priceOffsets,
      methodKeys:
        preset.recommendedMethodKeys.length > 0
          ? preset.recommendedMethodKeys
          : currentSnapshot.methodKeys,
      level: preset.matchedLevel ?? undefined,
      selectedStateKey: preset.selectedStateKey,
      companyKey: preset.matchedCompanyKey,
      companyProsperityKeys: preset.companyProsperityKeys,
    });
    setApplied(true);
    setFeedback(
      t(
        "v2.save.outputCalcApplied",
        "Applied {tag}: {prices} market prices, {pmMode}, {company}.",
        {
          tag: preset.countryTag,
          prices: Object.keys(preset.priceOffsets).length,
          pmMode:
            preset.methodSource === "save_building"
              ? t("v2.save.pmFromBuilding", "actual state PMs")
              : t("v2.save.pmFromTech", "unlocked tech PMs"),
          company: preset.matchedCompanyKey
            ? entityText(i18n, companyByKey.get(preset.matchedCompanyKey), "name", preset.matchedCompanyKey)
            : t("v2.save.noMatchingCompany", "no covering company"),
        },
      ),
    );
    setWarningNote(
      !preset.hasLiveMarketPrices
        ? t("v2.save.noLivePricesHint", "Live market prices are not present in this save; base prices are used.")
        : "",
    );
  };

  const handleRestore = () => {
    if (!backupRef.current) return;
    onApplyOutputSave(backupRef.current);
    backupRef.current = null;
    setApplied(false);
    setFeedback("");
    setWarningNote("");
  };

  const statePicker =
    preset && preset.stateOptions.length > 0 ? (
      <label className="v2-save-tool-select-wrap">
        <span>{t("v2.save.targetState", "Target State")}</span>
        <select
          className="v2-save-tool-select"
          value={String(targetStateId ?? preset.selectedStateId ?? "")}
          onChange={(e) => setTargetStateId(e.target.value ? Number(e.target.value) : null)}
          aria-label={t("v2.save.targetState", "Target State")}
        >
          {preset.stateOptions.slice(0, 80).map((opt) => {
            const sr = stateByKey.get(opt.regionKey);
            const name = sr ? entityText(i18n, sr, "name", opt.regionKey) : opt.regionKey;
            const lvTag = opt.hasActiveBuilding ? ` (Lv.${opt.activeBuildingLevels})` : "";
            return (
              <option key={opt.stateId} value={String(opt.stateId)}>
                {name}
                {lvTag}
              </option>
            );
          })}
        </select>
      </label>
    ) : null;

  return (
    <SaveToolPresetBar
      summaryText={summaryText}
      applyLabel={t("v2.save.applyToOutputCalc", "Apply Save Prices & PMs")}
      onApply={handleApply}
      extraControls={statePicker}
      canRestoreStatic={applied && Boolean(backupRef.current)}
      onRestoreStatic={handleRestore}
      feedback={feedback}
      warningNote={warningNote}
    />
  );
}

// ---------- 10. Pop Qualifications Preset Bar ----------

export interface SavePopQualPresetBarProps {
  countryByTag: ReadonlyMap<string, CountryRecord>;
  stateByKey: ReadonlyMap<string, StateRegionRecord>;
  lawByKey: ReadonlyMap<string, LawRecord>;
  currentCalcState: PopCalcState;
  currentCountryTag: string;
  onApplyPopQualSave: (patch: Partial<PopCalcState>, countryTag: string, stateKey: string) => void;
}

export function SavePopQualPresetBar({
  countryByTag,
  stateByKey,
  lawByKey,
  currentCalcState,
  currentCountryTag,
  onApplyPopQualSave,
}: SavePopQualPresetBarProps) {
  const { i18n, locale, t } = useApp();
  const { snapshot, selectedCountryId } = useSaveAdvisor();
  const [targetStateId, setTargetStateId] = useState<number | null>(null);
  const backupRef = useRef<{ state: PopCalcState; countryTag: string } | null>(null);
  const [applied, setApplied] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [warningNote, setWarningNote] = useState("");

  useEffect(() => {
    setTargetStateId(null);
    setFeedback("");
    setWarningNote("");
  }, [snapshot?.id, selectedCountryId]);

  const preset = useMemo(() => {
    if (!snapshot || selectedCountryId === null) return null;
    return buildSavePopQualificationsPreset(
      snapshot,
      selectedCountryId,
      { countryByTag, stateByKey, lawByKey },
      { targetStateId },
    );
  }, [snapshot, selectedCountryId, countryByTag, stateByKey, lawByKey, targetStateId]);

  const chosenOpt = useMemo(
    () =>
      preset?.stateOptions.find((s) => s.stateId === preset.selectedStateId) ||
      preset?.stateOptions[0] ||
      null,
    [preset],
  );

  const summaryText = preset
    ? t(
        "v2.save.popQualSummary",
        "{laws} active laws · {states} states{stateInfo}",
        {
          laws: preset.activeLawCount,
          states: preset.stateOptions.length,
          stateInfo: chosenOpt
            ? ` · ${formatNumber(chosenOpt.population, locale, 0)} / ${chosenOpt.literacy}%`
            : "",
        },
      )
    : "";

  const handleApply = () => {
    if (!preset) return;
    if (!applied) {
      backupRef.current = {
        state: {
          ...currentCalcState,
          acceptanceBonusIds: [...currentCalcState.acceptanceBonusIds],
          activeModifierIds: [...currentCalcState.activeModifierIds],
        },
        countryTag: currentCountryTag,
      };
    }
    onApplyPopQualSave(preset.lawPatch, preset.matchedCountryTag || preset.countryTag, preset.selectedStateKey);
    setApplied(true);
    const stRec = preset.selectedStateKey ? stateByKey.get(preset.selectedStateKey) : undefined;
    const stName = stRec ? entityText(i18n, stRec, "name", preset.selectedStateKey) : preset.selectedStateKey;
    setFeedback(
      t(
        "v2.save.popQualApplied",
        "Applied {tag} ({state}): {laws} laws, workforce {wf}, literacy {lit}%.",
        {
          tag: preset.countryTag,
          state: stName || "—",
          laws: preset.activeLawCount,
          wf: formatNumber(preset.lawPatch.workforce ?? 0, locale, 0),
          lit: preset.lawPatch.literacy ?? 30,
        },
      ),
    );
    const usesBaseline =
      chosenOpt && (chosenOpt.populationSource === "baseline" || chosenOpt.literacySource === "baseline");
    setWarningNote(
      usesBaseline
        ? t(
            "v2.save.popQualBaselineHint",
            "Laws come directly from your save; state population/literacy use baseline estimates (pops block skipped for speed) and can be fine-tuned below.",
          )
        : "",
    );
  };

  const handleRestore = () => {
    if (!backupRef.current) return;
    onApplyPopQualSave(backupRef.current.state, backupRef.current.countryTag, "");
    backupRef.current = null;
    setApplied(false);
    setFeedback("");
    setWarningNote("");
  };

  const statePicker =
    preset && preset.stateOptions.length > 0 ? (
      <label className="v2-save-tool-select-wrap">
        <span>{t("v2.save.targetState", "Target State")}</span>
        <select
          className="v2-save-tool-select"
          value={String(targetStateId ?? preset.selectedStateId ?? "")}
          onChange={(e) => setTargetStateId(e.target.value ? Number(e.target.value) : null)}
          aria-label={t("v2.save.targetState", "Target State")}
        >
          {preset.stateOptions.slice(0, 80).map((opt) => {
            const sr = stateByKey.get(opt.regionKey);
            const name = sr ? entityText(i18n, sr, "name", opt.regionKey) : opt.regionKey;
            return (
              <option key={opt.stateId} value={String(opt.stateId)}>
                {name} ({formatNumber(opt.population, locale, 0)})
              </option>
            );
          })}
        </select>
      </label>
    ) : null;

  return (
    <SaveToolPresetBar
      summaryText={summaryText}
      applyLabel={t("v2.save.applyToPopQual", "Apply Save State & Laws")}
      onApply={handleApply}
      extraControls={statePicker}
      canRestoreStatic={applied && Boolean(backupRef.current)}
      onRestoreStatic={handleRestore}
      feedback={feedback}
      warningNote={warningNote}
    />
  );
}
