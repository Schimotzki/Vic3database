import { useEffect, useMemo, useRef, useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { SaveArmyPresetBar } from "@/components/save/SaveToolBars";
import { useApp } from "@/core/app-context";
import { copyTextToClipboard } from "@/core/clipboard";
import { trackToolAction } from "@/core/telemetry";
import {
  DEFAULT_UNIT_EXPERIENCE_LEVELS,
  buildPlannerQueryFromMilitaryGoods,
  computeArmyComposition,
  computeAutoInfantryPlan,
  decodeArmyComposerQuery,
  encodeArmyComposerQuery,
  type ArmyComposerInput,
  type ArmyUnitEntry,
} from "@/core/domain/military-calc";
import {
  getCombatUnitImageUrl,
  getMilitaryDisplayName,
  getMobilizationIconUrl,
  summarizeMobilizationPenalty,
} from "@/core/domain/military-engine";
import { assetUrl, entityText, formatNumber } from "@/core/i18n";
import { isRouteSupportedBySite } from "@/core/site-manifest";
import type {
  CombatUnitGroupRecord,
  CombatUnitTypeRecord,
  GoodRecord,
  MilitaryExtendedData,
  MobilizationOptionGroupRecord,
  MobilizationOptionRecord,
  TechnologyRecord,
} from "@/core/types";

interface ArmyComposerPanelProps {
  combatUnitGroups: CombatUnitGroupRecord[];
  combatUnitTypes: CombatUnitTypeRecord[];
  mobilizationOptionGroups: MobilizationOptionGroupRecord[];
  mobilizationOptions: MobilizationOptionRecord[];
  byUnitGroup: ReadonlyMap<string, CombatUnitGroupRecord>;
  byUnit: ReadonlyMap<string, CombatUnitTypeRecord>;
  byMob: ReadonlyMap<string, MobilizationOptionRecord>;
  byTech: ReadonlyMap<string, TechnologyRecord>;
  byGood: ReadonlyMap<string, GoodRecord>;
  militaryExtended: MilitaryExtendedData | null;
}

const DEFAULT_ARMY_ENTRIES = (byUnit: ReadonlyMap<string, CombatUnitTypeRecord>): ArmyUnitEntry[] => {
  const prefer: Array<[string, number, number]> = [
    ["combat_unit_type_trench_infantry", 50, 20],
    ["combat_unit_type_shrapnel_artillery", 30, 10],
    ["combat_unit_type_lancers", 10, 0],
  ];
  const res: ArmyUnitEntry[] = [];
  for (const [key, regularCount, conscriptCount] of prefer) {
    if (byUnit.has(key)) {
      res.push({ unitKey: key, regularCount, conscriptCount });
    }
  }
  if (res.length === 0) {
    const first = [...byUnit.values()][0];
    if (first) res.push({ unitKey: first.key, regularCount: 40, conscriptCount: 10 });
  }
  return res;
};

export function ArmyComposerPanel({
  combatUnitGroups,
  combatUnitTypes,
  mobilizationOptionGroups,
  mobilizationOptions,
  byUnitGroup,
  byUnit,
  byMob,
  byTech,
  byGood,
  militaryExtended,
}: ArmyComposerPanelProps) {
  const { route, manifest, locale, i18n, ensureChunks, navigate, buildHref, t } = useApp();
  const summaryRef = useRef<HTMLElement | null>(null);

  const [entries, setEntries] = useState<ArmyUnitEntry[]>([]);
  const [mobilizationKeys, setMobilizationKeys] = useState<string[]>([]);
  const [toggledMidWarKeys, setToggledMidWarKeys] = useState<string[]>([]);
  const [veterancyLevel, setVeterancyLevel] = useState(0);
  const [prestigeSupplyPct, setPrestigeSupplyPct] = useState(0);
  const [navalInvasionMode, setNavalInvasionMode] = useState(false);
  const [plannerEra, setPlannerEra] = useState(3);
  const [priceOffsets, setPriceOffsets] = useState<Record<string, number>>({});
  const [saveUnlockedUnitKeys, setSaveUnlockedUnitKeys] = useState<ReadonlySet<string> | null>(null);
  const [unitToAdd, setUnitToAdd] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [sendingPlanner, setSendingPlanner] = useState(false);
  const hydratedQueryRef = useRef("");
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
      tool: "army_composer",
      action: "open",
    });
  }, [manifest.id]);

  useEffect(() => {
    if (entries.length === 0) return;
    if (!calcHydratedRef.current) {
      calcHydratedRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      const ctx = telemetryCtxRef.current;
      trackToolAction({ siteId: ctx.siteId, locale: ctx.locale, tool: "army_composer", action: "calc" });
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [entries, mobilizationKeys, veterancyLevel, prestigeSupplyPct, navalInvasionMode, toggledMidWarKeys, priceOffsets]);

  const routeQueryStr = route.query.toString();

  // Always include locked base supplies mobilization option by default if present
  const lockedBaseMobKeys = useMemo(
    () => mobilizationOptions.filter((m) => m.can_be_turned_off === false).map((m) => m.key),
    [mobilizationOptions],
  );

  useEffect(() => {
    if (byUnit.size === 0) return;
    if (hydratedQueryRef.current === `${route.siteId}|${routeQueryStr}` && entries.length > 0) return;
    hydratedQueryRef.current = `${route.siteId}|${routeQueryStr}`;

    const decoded = decodeArmyComposerQuery(route.query, byUnit, byMob);
    if (decoded) {
      setEntries(decoded.entries && decoded.entries.length > 0 ? decoded.entries : DEFAULT_ARMY_ENTRIES(byUnit));
      const mergedMobs = [...new Set([...lockedBaseMobKeys, ...(decoded.mobilizationKeys || [])])];
      setMobilizationKeys(mergedMobs);
      if (typeof decoded.veterancyLevel === "number") setVeterancyLevel(decoded.veterancyLevel);
      if (typeof decoded.prestigeSupplyPct === "number") setPrestigeSupplyPct(decoded.prestigeSupplyPct);
      if (typeof decoded.navalInvasionMode === "boolean") setNavalInvasionMode(decoded.navalInvasionMode);
      return;
    }

    if (entries.length === 0) {
      setEntries(DEFAULT_ARMY_ENTRIES(byUnit));
      setMobilizationKeys(lockedBaseMobKeys);
    }
  }, [byUnit, byMob, lockedBaseMobKeys, route.siteId, routeQueryStr, route.query]);

  useEffect(() => {
    if (!unitToAdd && combatUnitTypes.length > 0) {
      setUnitToAdd(combatUnitTypes[0].key);
    }
  }, [combatUnitTypes, unitToAdd]);

  const inputState: ArmyComposerInput = useMemo(
    () => ({
      entries,
      mobilizationKeys,
      veterancyLevel,
      prestigeSupplyPct,
      navalInvasionMode,
      toggledMidWarKeys,
      priceOffsets,
    }),
    [entries, mobilizationKeys, veterancyLevel, prestigeSupplyPct, navalInvasionMode, toggledMidWarKeys, priceOffsets],
  );

  const result = useMemo(
    () => computeArmyComposition(inputState, { byUnit, byUnitGroup, byMob, byGood, militaryExtended }),
    [inputState, byUnit, byUnitGroup, byMob, byGood, militaryExtended],
  );

  const autoInfPlan = useMemo(
    () => computeAutoInfantryPlan(entries, { byUnit, byUnitGroup }),
    [entries, byUnit, byUnitGroup],
  );

  const syncArmyUrl = (nextInput: ArmyComposerInput) => {
    const qs = encodeArmyComposerQuery(nextInput);
    const rel = buildHref("/military/army/composer", { query: qs });
    window.history.replaceState(null, "", rel);
  };

  const applyArmyPreset = (presetId: "1836" | "1870" | "wwi" | "marines") => {
    const specs: Record<
      "1836" | "1870" | "wwi" | "marines",
      { era: number; invasion: boolean; rows: Array<[string[], number, number]> }
    > = {
      "1836": {
        era: 1,
        invasion: false,
        rows: [
          [["combat_unit_type_line_infantry", "combat_unit_type_irregular_infantry"], 30, 10],
          [["combat_unit_type_cannon_artillery"], 15, 0],
          [["combat_unit_type_hussars", "combat_unit_type_cuirassiers"], 5, 0],
        ],
      },
      "1870": {
        era: 2,
        invasion: false,
        rows: [
          [["combat_unit_type_skirmish_infantry", "combat_unit_type_line_infantry"], 40, 15],
          [["combat_unit_type_mobile_artillery", "combat_unit_type_cannon_artillery"], 25, 5],
          [["combat_unit_type_dragoons", "combat_unit_type_hussars"], 10, 0],
        ],
      },
      wwi: {
        era: 4,
        invasion: false,
        rows: [
          [["combat_unit_type_trench_infantry", "combat_unit_type_skirmish_infantry"], 50, 20],
          [["combat_unit_type_shrapnel_artillery", "combat_unit_type_siege_artillery"], 30, 10],
          [["combat_unit_type_lancers", "combat_unit_type_light_tanks"], 10, 0],
        ],
      },
      marines: {
        era: 4,
        invasion: true,
        rows: [
          [
            [
              "combat_unit_type_high_tier_marines",
              "combat_unit_type_mid_tier_marines",
              "combat_unit_type_low_tier_marines",
            ],
            30,
            0,
          ],
        ],
      },
    };
    const spec = specs[presetId];
    const nextEntries: ArmyUnitEntry[] = [];
    for (const [candidates, regularCount, conscriptCount] of spec.rows) {
      const hitKey = candidates.find((k) => byUnit.has(k));
      if (hitKey) nextEntries.push({ unitKey: hitKey, regularCount, conscriptCount });
    }
    if (nextEntries.length === 0) return;
    setPlannerEra(spec.era);
    setNavalInvasionMode(spec.invasion);
    setEntries(nextEntries);
    syncArmyUrl({ ...inputState, entries: nextEntries, navalInvasionMode: spec.invasion });
  };

  const applyMobPreset = (mode: "basic" | "field") => {
    if (mode === "basic") {
      setMobilizationKeys(lockedBaseMobKeys);
      setToggledMidWarKeys([]);
      syncArmyUrl({ ...inputState, mobilizationKeys: lockedBaseMobKeys, toggledMidWarKeys: [] });
      return;
    }
    const recommended = [
      "mobilization_option_extra_supplies",
      "mobilization_option_field_hospitals",
      "mobilization_option_rail_transport",
      "mobilization_option_motorized_recon",
    ].filter((k) => byMob.has(k));
    const nextMobs = [...new Set([...lockedBaseMobKeys, ...recommended])];
    setMobilizationKeys(nextMobs);
    syncArmyUrl({ ...inputState, mobilizationKeys: nextMobs });
  };

  const handleApplyAutoInfantry = () => {
    if (!autoInfPlan) return;
    setEntries(autoInfPlan.nextEntries);
    syncArmyUrl({ ...inputState, entries: autoInfPlan.nextEntries });
  };

  const vetLevels = useMemo(
    () =>
      militaryExtended?.unit_experience_levels?.length
        ? militaryExtended.unit_experience_levels
        : DEFAULT_UNIT_EXPERIENCE_LEVELS,
    [militaryExtended],
  );

  const addUnitRow = (unitKey: string) => {
    if (!unitKey || !byUnit.has(unitKey)) return;
    setEntries((prev) => {
      if (prev.some((e) => e.unitKey === unitKey)) {
        return prev.map((e) => (e.unitKey === unitKey ? { ...e, regularCount: e.regularCount + 10 } : e));
      }
      return [...prev, { unitKey, regularCount: 20, conscriptCount: 0 }];
    });
  };

  const updateCounts = (unitKey: string, field: "regularCount" | "conscriptCount", value: number) => {
    const safe = Math.max(0, Math.min(999, Math.floor(Number(value) || 0)));
    setEntries((prev) => prev.map((e) => (e.unitKey === unitKey ? { ...e, [field]: safe } : e)));
  };

  const removeUnitRow = (unitKey: string) => {
    setEntries((prev) => prev.filter((e) => e.unitKey !== unitKey));
  };

  const toggleMobilization = (opt: MobilizationOptionRecord) => {
    if (opt.can_be_turned_off === false) return;
    setMobilizationKeys((prev) =>
      prev.includes(opt.key) ? prev.filter((k) => k !== opt.key) : [...prev, opt.key],
    );
  };

  const toggleMidWarTest = (optKey: string) => {
    setToggledMidWarKeys((prev) =>
      prev.includes(optKey) ? prev.filter((k) => k !== optKey) : [...prev, optKey],
    );
  };

  const handleCopyShareLink = () => {
    const qs = encodeArmyComposerQuery(inputState);
    const rel = buildHref("/military/army/composer", { query: qs });
    const full = new URL(rel, window.location.origin).toString();
    window.history.replaceState(null, "", rel);
    void copyTextToClipboard(full).then((ok) => {
      if (!ok) return;
      trackToolAction({ siteId: manifest.id, locale, tool: "army_composer", action: "share" });
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    });
  };

  const handleSendToPlanner = async () => {
    if (sendingPlanner) return;
    setSendingPlanner(true);
    try {
      const loaded = await ensureChunks(["building", "goods", "technology"]);
      const buildings = loaded?.buildings || [];
      const byPmGroup = new Map((loaded?.productionMethodGroups || []).map((g) => [g.key, g]));
      const byPm = new Map((loaded?.productionMethods || []).map((p) => [p.key, p]));
      const { params } = buildPlannerQueryFromMilitaryGoods(
        result.goodsRows.map((r) => ({ goodKey: r.goodKey, amount: r.warAmount })),
        { era: plannerEra, buildings, byPmGroup, byPm, byTech },
      );
      const pEntries = Object.entries(priceOffsets).filter(([, v]) => Number(v) !== 0);
      if (pEntries.length > 0) {
        params.set("pr", pEntries.map(([k, v]) => `${k}:${v}`).join(","));
      }
      navigate("/building/planner", { query: params });
    } finally {
      setSendingPlanner(false);
    }
  };

  const canNavPlanner = isRouteSupportedBySite(manifest, "/building/planner");

  const sortedMobGroups = useMemo(
    () =>
      [...mobilizationOptionGroups].sort(
        (a, b) => Number(b.weight || 0) - Number(a.weight || 0) || Number(a.order || 99) - Number(b.order || 99),
      ),
    [mobilizationOptionGroups],
  );

  const hasPriceOffsets = Object.keys(priceOffsets).length > 0;

  return (
    <div className="v2-mil-composer-shell">
      <SaveArmyPresetBar
        combatUnitTypes={combatUnitTypes}
        byUnitGroup={byUnitGroup}
        mobilizationOptions={mobilizationOptions}
        byTech={byTech}
        byGood={byGood}
        currentState={{ entries, mobilizationKeys, plannerEra, priceOffsets }}
        onApplyArmySave={(patch) => {
          setEntries(patch.entries);
          setMobilizationKeys(patch.mobilizationKeys);
          setPlannerEra(patch.plannerEra);
          setPriceOffsets(patch.priceOffsets);
          setSaveUnlockedUnitKeys(patch.unlockedUnitKeys ? new Set(patch.unlockedUnitKeys) : null);
          syncArmyUrl({
            ...inputState,
            entries: patch.entries,
            mobilizationKeys: patch.mobilizationKeys,
            priceOffsets: patch.priceOffsets,
          });
        }}
      />

      <div className="v2-mil-composer-mobile-jump">
        <button
          type="button"
          className="v2-btn is-sm is-primary"
          onClick={() => summaryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
        >
          <LucideIcon name="bar-chart-3" size={14} />
          <span>{t("board.military.p2.jumpToSummary", "Jump to Summary")}</span>
        </button>
      </div>

      <div className="v2-mil-composer-grid">
        {/* Left: Controls (STRICTLY NO <a> LINKS per DESIGN.md) */}
        <div className="v2-mil-composer-controls">
          {/* Unit Roster */}
          <section className="v2-mil-section">
            <div className="v2-mil-section-head">
              <div>
                <h2>{t("board.military.p2.army.rosterTitle", "Army Composition (Regulars & Conscripts)")}</h2>
                <p className="v2-muted" style={{ margin: "2px 0 0", fontSize: "13px" }}>
                  {t(
                    "board.military.p2.army.rosterHint",
                    "Keep Infantry + Marines ≥ 50% of total battalions to avoid the Special Units organization penalty (-50× excess ratio).",
                  )}
                </p>
              </div>
              <button
                type="button"
                className="v2-btn is-sm"
                onClick={() => {
                  setEntries(DEFAULT_ARMY_ENTRIES(byUnit));
                  setMobilizationKeys(lockedBaseMobKeys);
                  setToggledMidWarKeys([]);
                  setPriceOffsets({});
                  setSaveUnlockedUnitKeys(null);
                }}
              >
                <LucideIcon name="rotate-ccw" size={13} />
                <span>{t("board.military.p2.action.reset", "Reset")}</span>
              </button>
            </div>

            {/* Army Tactical Presets */}
            <div className="v2-mil-preset-bar">
              <span className="v2-mil-preset-label">
                {t("board.military.p2.army.presetsLabel", "Army Presets")}
              </span>
              <div className="v2-mil-preset-btns">
                <button type="button" className="v2-btn is-sm" onClick={() => applyArmyPreset("1836")}>
                  {t("board.military.p2.army.preset1836", "1836 Line & Cannon")}
                </button>
                <button type="button" className="v2-btn is-sm" onClick={() => applyArmyPreset("1870")}>
                  {t("board.military.p2.army.preset1870", "1870 Skirmish & Mobile")}
                </button>
                <button type="button" className="v2-btn is-sm" onClick={() => applyArmyPreset("wwi")}>
                  {t("board.military.p2.army.presetWwi", "WWI Trench & Shrapnel")}
                </button>
                <button type="button" className="v2-btn is-sm" onClick={() => applyArmyPreset("marines")}>
                  {t("board.military.p2.army.presetMarines", "Marine Assault Division")}
                </button>
              </div>
            </div>

            <div className="v2-mil-add-row">
              <select
                className="v2-mil-select-grow"
                value={unitToAdd}
                onChange={(e) => setUnitToAdd(e.target.value)}
                aria-label={t("board.military.p2.army.selectUnit", "Select Combat Unit")}
              >
                {combatUnitGroups.map((group) => {
                  const groupUnits = combatUnitTypes.filter((u) => u.group === group.key);
                  if (groupUnits.length === 0) return null;
                  return (
                    <optgroup key={group.key} label={getMilitaryDisplayName(group, i18n)}>
                      {groupUnits.map((u) => (
                        <option key={u.key} value={u.key}>
                          {getMilitaryDisplayName(u, i18n)}
                          {saveUnlockedUnitKeys && !saveUnlockedUnitKeys.has(u.key)
                            ? ` [${t("v2.save.lockedInSave", "Locked")}]`
                            : ""}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
              <button type="button" className="v2-btn is-primary is-sm" onClick={() => addUnitRow(unitToAdd)}>
                <LucideIcon name="plus" size={14} />
                <span>{t("board.military.p2.army.addUnit", "Add Unit")}</span>
              </button>
            </div>

            {entries.length === 0 ? (
              <p className="v2-muted" style={{ margin: "8px 0 0" }}>
                {t("board.military.p2.army.emptyArmy", "No battalions added yet. Select a unit type above.")}
              </p>
            ) : (
              <div className="v2-mil-entry-list">
                {entries.map((entry) => {
                  const unit = byUnit.get(entry.unitKey);
                  if (!unit) return null;
                  const group = byUnitGroup.get(unit.group);
                  return (
                    <div key={entry.unitKey} className="v2-mil-entry-card">
                      <div className="v2-mil-entry-head">
                        <div className="v2-mil-entry-ident">
                          <img
                            className="v2-mil-entry-unit-img"
                            src={getCombatUnitImageUrl(unit)}
                            alt=""
                            onError={(e) => {
                              e.currentTarget.style.display = "none";
                            }}
                          />
                          <div className="v2-mil-entry-title">
                            <strong>{getMilitaryDisplayName(unit, i18n)}</strong>
                            <span className="v2-muted" style={{ fontSize: "12px" }}>
                              {group ? getMilitaryDisplayName(group, i18n) : unit.group}
                            </span>
                          </div>
                        </div>

                        <div className="v2-mil-army-counts">
                          <label className="v2-mil-inline-field">
                            <span>{t("board.military.p2.army.regulars", "Regular")}</span>
                            <input
                              type="number"
                              min={0}
                              max={999}
                              className="v2-mil-count-input v2-num"
                              value={entry.regularCount}
                              onChange={(e) => updateCounts(entry.unitKey, "regularCount", Number(e.target.value))}
                            />
                          </label>
                          <label className="v2-mil-inline-field">
                            <span>{t("board.military.p2.army.conscripts", "Conscript")}</span>
                            <input
                              type="number"
                              min={0}
                              max={999}
                              className="v2-mil-count-input v2-num"
                              value={entry.conscriptCount}
                              onChange={(e) => updateCounts(entry.unitKey, "conscriptCount", Number(e.target.value))}
                            />
                          </label>
                          <button
                            type="button"
                            className="v2-btn is-sm"
                            onClick={() => removeUnitRow(entry.unitKey)}
                            aria-label={t("board.military.p2.remove", "Remove")}
                          >
                            <LucideIcon name="trash-2" size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 18 Mobilization Options Picker */}
          <section className="v2-mil-section">
            <div className="v2-mil-section-head">
              <div>
                <h2>
                  {t("board.military.p2.army.mobTitle", "Mobilization Options")} (
                  <span className="v2-num">{mobilizationKeys.length}/{mobilizationOptions.length}</span>)
                </h2>
                <p className="v2-muted" style={{ margin: "2px 0 0", fontSize: "13px" }}>
                  {t(
                    "board.military.p2.army.mobHint",
                    "Click to enable options. Use the mid-war toggle badge to simulate organization/morale shock when switching while mobilized.",
                  )}
                </p>
              </div>
              <div className="v2-mil-composer-toolbar">
                <button type="button" className="v2-btn is-sm" onClick={() => applyMobPreset("basic")}>
                  {t("board.military.p2.army.mobPresetBasic", "Basic Supplies Only")}
                </button>
                <button type="button" className="v2-btn is-sm" onClick={() => applyMobPreset("field")}>
                  {t("board.military.p2.army.mobPresetField", "Recommended Field Kit")}
                </button>
              </div>
            </div>

            <div className="v2-mil-mob-picker-groups">
              {sortedMobGroups.map((grp) => {
                const items = mobilizationOptions
                  .filter((o) => o.group === grp.key)
                  .sort((a, b) => Number(a.order || 99) - Number(b.order || 99));
                if (items.length === 0) return null;
                return (
                  <div key={grp.key} className="v2-mil-mob-picker-group">
                    <h3>{getMilitaryDisplayName(grp, i18n)}</h3>
                    <div className="v2-mil-mob-chip-grid">
                      {items.map((opt) => {
                        const active = mobilizationKeys.includes(opt.key);
                        const locked = opt.can_be_turned_off === false;
                        const penalty = summarizeMobilizationPenalty(opt, locale);
                        const simulatedToggle = toggledMidWarKeys.includes(opt.key);
                        return (
                          <div
                            key={opt.key}
                            className={`v2-mil-mob-option-item ${active ? "is-active" : ""} ${locked ? "is-locked" : ""}`}
                          >
                            <button
                              type="button"
                              className="v2-mil-mob-toggle-btn"
                              aria-pressed={active}
                              disabled={locked}
                              onClick={() => toggleMobilization(opt)}
                            >
                              {getMobilizationIconUrl(opt) ? (
                                <img
                                  src={getMobilizationIconUrl(opt)}
                                  alt=""
                                  onError={(e) => {
                                    e.currentTarget.style.display = "none";
                                  }}
                                />
                              ) : null}
                              <span className="v2-mil-mob-option-text">
                                <strong>{getMilitaryDisplayName(opt, i18n)}</strong>
                                {penalty?.text ? <small className="v2-muted">{penalty.text}</small> : null}
                              </span>
                            </button>
                            {!locked && penalty?.text ? (
                              <button
                                type="button"
                                className={`v2-mil-midwar-btn ${simulatedToggle ? "is-active" : ""}`}
                                aria-pressed={simulatedToggle}
                                title={t("board.military.p2.army.simMidWarTip", "Simulate mid-war toggle penalty")}
                                onClick={() => toggleMidWarTest(opt.key)}
                              >
                                <LucideIcon name="zap" size={12} />
                              </button>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Veterancy, Prestige Goods, Amphibious Mode */}
          <section className="v2-mil-section">
            <h2>{t("board.military.p2.army.modifiersTitle", "Veterancy, Prestige Supply & Combat Context")}</h2>
            <div className="v2-mil-params-grid">
              <div className="v2-mil-param-block">
                <div className="v2-mil-slider-head">
                  <span className="v2-mil-param-label">
                    {t("board.military.p2.prestigeSupply", "Prestige Military Goods Share")}
                  </span>
                  <strong className="v2-num">{prestigeSupplyPct}%</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={prestigeSupplyPct}
                  onChange={(e) => setPrestigeSupplyPct(Number(e.target.value))}
                />
              </div>

              <div className="v2-mil-param-block">
                <span className="v2-mil-param-label">
                  {t("board.military.p2.army.landingMode", "Naval Invasion / Amphibious Landing")}
                </span>
                <div className="v2-mil-inline-controls">
                  <button
                    type="button"
                    className={`v2-btn is-sm ${!navalInvasionMode ? "is-primary" : ""}`}
                    aria-pressed={!navalInvasionMode}
                    onClick={() => setNavalInvasionMode(false)}
                  >
                    {t("board.military.p2.army.landFront", "Land Front")}
                  </button>
                  <button
                    type="button"
                    className={`v2-btn is-sm ${navalInvasionMode ? "is-primary" : ""}`}
                    aria-pressed={navalInvasionMode}
                    onClick={() => setNavalInvasionMode(true)}
                  >
                    {t("board.military.p2.army.amphibious", "Naval Invasion (-25% Non-Marines)")}
                  </button>
                </div>
              </div>

              <div className="v2-mil-param-block v2-mil-param-span2">
                <span className="v2-mil-param-label">
                  {t("board.military.p2.veterancyLevel", "Veterancy Tier (0–4)")}
                </span>
                <div className="v2-mil-segmented" role="group">
                  {vetLevels.map((lv) => (
                    <button
                      key={lv.key}
                      type="button"
                      className={`v2-mil-seg-btn ${veterancyLevel === lv.level ? "is-active" : ""}`}
                      aria-pressed={veterancyLevel === lv.level}
                      onClick={() => setVeterancyLevel(lv.level)}
                    >
                      Lv.{lv.level} {getMilitaryDisplayName(lv, i18n)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Right: Sticky Summary Dashboard */}
        <aside ref={summaryRef} className="v2-mil-composer-summary">
          <div className="v2-mil-summary-head">
            <div>
              <h2>{t("board.military.p2.army.summaryTitle", "Army Diagnostics & Logistics Bill")}</h2>
              <span className="v2-muted v2-num" style={{ fontSize: "13px" }}>
                {result.totalBattalions} {t("board.military.p2.army.battalionsUnit", "Battalions")} (
                {result.regularTotal} / {result.conscriptTotal})
              </span>
            </div>
            <button type="button" className="v2-btn is-sm" onClick={handleCopyShareLink}>
              <LucideIcon name={copiedLink ? "check" : "share-2"} size={14} />
              <span>
                {copiedLink
                  ? t("board.military.p2.action.copied", "Copied")
                  : t("board.military.p2.action.share", "Share")}
              </span>
            </button>
          </div>

          {/* Redline alerts */}
          <div className="v2-mil-alert-stack">
            {result.belowInfantryRedline ? (
              <div className="v2-mil-alert is-danger">
                <LucideIcon name="alert-triangle" size={16} />
                <div>
                  <strong>{t("board.military.p2.army.alertInfantryTitle", "Infantry Ratio Below 50% Redline")}</strong>
                  <p>
                    {t(
                      "board.military.p2.army.alertInfantryDesc",
                      "Infantry + Marines share is {inf}%. Target Organization drops by {pen} to {org}% (combat penalty {cpen}%).",
                      {
                        inf: formatNumber(result.infantryShare * 100, locale, 1),
                        pen: formatNumber(result.organizationPenaltyFromRatio, locale, 1),
                        org: formatNumber(result.targetOrganization, locale, 1),
                        cpen: formatNumber(result.lowOrgCombatPenaltyPct * 100, locale, 1),
                      },
                    )}
                  </p>
                  {autoInfPlan ? (
                    <div className="v2-mil-alert-action">
                      <button type="button" className="v2-btn is-sm is-primary" onClick={handleApplyAutoInfantry}>
                        <LucideIcon name="shield-plus" size={13} />
                        <span>
                          {t("board.military.p2.army.autoInfantryBtn", "Top Up Infantry to 50% (+{n})", {
                            n: autoInfPlan.deficit,
                          })}
                        </span>
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="v2-mil-alert is-ok">
                <LucideIcon name="shield-check" size={16} />
                <div>
                  <strong>{t("board.military.p2.army.alertInfantryOk", "Balanced Composition (Target Org 100%)")}</strong>
                  <p>
                    {t(
                      "board.military.p2.army.ratioBreakdown",
                      "Infantry/Marines {inf}% · Artillery {art}% · Cavalry {cav}%",
                      {
                        inf: formatNumber(result.infantryShare * 100, locale, 1),
                        art: formatNumber((result.totalBattalions ? result.artilleryCount / result.totalBattalions : 0) * 100, locale, 1),
                        cav: formatNumber((result.totalBattalions ? result.cavalryCount / result.totalBattalions : 0) * 100, locale, 1),
                      },
                    )}
                  </p>
                </div>
              </div>
            )}

            {navalInvasionMode && result.avgLandingEfficiencyPenalty < 0 ? (
              <div className="v2-mil-alert is-warn">
                <LucideIcon name="anchor" size={16} />
                <div>
                  <strong>{t("board.military.p2.army.alertLandingTitle", "Amphibious Landing Penalty Active")}</strong>
                  <p>
                    {t(
                      "board.military.p2.army.alertLandingDesc",
                      "Average landing efficiency modifier is {pen}%. Substitute Marines ({marines} currently) to eliminate the -25% penalty.",
                      {
                        pen: formatNumber(result.avgLandingEfficiencyPenalty * 100, locale, 1),
                        marines: result.marineCount,
                      },
                    )}
                  </p>
                </div>
              </div>
            ) : null}

            {result.togglePenalties.length > 0 ? (
              <div className="v2-mil-alert is-warn">
                <LucideIcon name="zap" size={16} />
                <div>
                  <strong>{t("board.military.p2.army.alertToggleTitle", "Mid-War Mobilization Toggle Shock")}</strong>
                  <p>
                    {t(
                      "board.military.p2.army.alertToggleDesc",
                      "Toggling {n} option(s) while ≥50% mobilized inflicts Organization {org}% and Morale {mor}%.",
                      {
                        n: result.togglePenalties.length,
                        org: formatNumber(result.totalToggleOrgDeltaPct, locale, 0),
                        mor: formatNumber(result.totalToggleMoraleDeltaPct, locale, 0),
                      },
                    )}
                  </p>
                </div>
              </div>
            ) : null}
          </div>

          {/* Branch Composition Bar with 50% Redline Marker */}
          {result.totalBattalions > 0 ? (
            <div className="v2-mil-comp-block">
              <div className="v2-mil-comp-head">
                <span>{t("board.military.p2.army.compTitle", "Branch Ratio (50% Infantry Redline)")}</span>
                <span className={`v2-num ${result.belowInfantryRedline ? "is-bad" : "is-good"}`}>
                  {formatNumber(result.infantryShare * 100, locale, 1)}%
                </span>
              </div>
              <div className="v2-mil-comp-bar is-with-redline">
                {result.infantryCount - result.marineCount > 0 ? (
                  <span
                    className="v2-mil-seg-inf"
                    style={{ width: `${((result.infantryCount - result.marineCount) / result.totalBattalions) * 100}%` }}
                  />
                ) : null}
                {result.marineCount > 0 ? (
                  <span
                    className="v2-mil-seg-mar"
                    style={{ width: `${(result.marineCount / result.totalBattalions) * 100}%` }}
                  />
                ) : null}
                {result.artilleryCount > 0 ? (
                  <span
                    className="v2-mil-seg-art"
                    style={{ width: `${(result.artilleryCount / result.totalBattalions) * 100}%` }}
                  />
                ) : null}
                {result.cavalryCount > 0 ? (
                  <span
                    className="v2-mil-seg-cav"
                    style={{ width: `${(result.cavalryCount / result.totalBattalions) * 100}%` }}
                  />
                ) : null}
                <i className="v2-mil-redline-mark" aria-hidden="true" />
              </div>
              <div className="v2-mil-comp-legend v2-num">
                {result.infantryCount - result.marineCount > 0 ? (
                  <span>
                    <i className="v2-mil-dot v2-mil-seg-inf" />
                    {t("board.military.p2.army.compInf", "Infantry")} {result.infantryCount - result.marineCount}
                  </span>
                ) : null}
                {result.marineCount > 0 ? (
                  <span>
                    <i className="v2-mil-dot v2-mil-seg-mar" />
                    {t("board.military.p2.army.compMarines", "Marines")} {result.marineCount}
                  </span>
                ) : null}
                {result.artilleryCount > 0 ? (
                  <span>
                    <i className="v2-mil-dot v2-mil-seg-art" />
                    {t("board.military.p2.army.compArt", "Artillery")} {result.artilleryCount}
                  </span>
                ) : null}
                {result.cavalryCount > 0 ? (
                  <span>
                    <i className="v2-mil-dot v2-mil-seg-cav" />
                    {t("board.military.p2.army.compCav", "Cavalry")} {result.cavalryCount}
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Core KPI grid */}
          <div className="v2-mil-kpi-grid">
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.army.kpiOffDef", "Avg Offense / Defense")}</span>
              <strong className="v2-num">
                {formatNumber(result.effectiveOffenseAvg, locale, 1)} / {formatNumber(result.effectiveDefenseAvg, locale, 1)}
              </strong>
              <small className="v2-muted v2-num">
                {t("board.military.p2.navy.kpiPowerProj", "Power Projection")}: {formatNumber(result.powerProjection, locale, 0)}
              </small>
            </div>
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.army.kpiTargetOrg", "Target Organization")}</span>
              <strong className={`v2-num ${result.belowInfantryRedline ? "is-bad" : "is-good"}`}>
                {formatNumber(result.targetOrganization, locale, 1)}%
              </strong>
              <small className="v2-muted v2-num">
                {t("board.military.p2.army.conscriptShare", "Conscripts: {pct}%", {
                  pct: formatNumber(result.conscriptShare * 100, locale, 1),
                })}
              </small>
            </div>
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.army.kpiInfrastructure", "Barracks / Conscription")}</span>
              <strong className="v2-num">
                Lv.{result.barracksLevelsNeeded} / Lv.{result.conscriptionCentersNeeded}
              </strong>
              <small className="v2-muted v2-num">
                {t("board.military.p2.army.totalManpowerHint", "Total Manpower: {men}", {
                  men: formatNumber(result.totalManpower, locale, 0),
                })}
              </small>
            </div>
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.army.kpiKillRecovery", "1.15 Kill vs Recovery Rate")}</span>
              <strong className="v2-num">
                +{formatNumber(result.avgKillRateAdd * 100, locale, 0)}% / {formatNumber(result.effectiveRecoveryShare * 100, locale, 0)}%
              </strong>
              <small className="v2-muted v2-num">
                {t("board.military.p2.army.casualtyPer1k", "Per 1k: {kia} KIA · {rec} Rec · {dmin}–{dmax} Dep.", {
                  kia: result.kiaPer1000Casualties,
                  rec: result.recoveredPer1000Casualties,
                  dmin: result.dependentsMinPer1000,
                  dmax: result.dependentsMaxPer1000,
                })}
              </small>
            </div>
            <div className="v2-mil-kpi v2-mil-kpi-span2">
              <span>{t("board.military.p2.army.kpiBudget", "Peace vs Mobilized Cost")}</span>
              <strong className="v2-num">
                £{formatNumber(result.peaceWeeklyGoodsCost, locale, 0)} → £{formatNumber(result.warWeeklyGoodsCost, locale, 0)}
              </strong>
              <small className="v2-muted v2-num">
                {t("board.military.p2.army.warExtraCost", "War Surge: +£{delta}/wk", {
                  delta: formatNumber(result.warExtraGoodsCost, locale, 0),
                })}
              </small>
            </div>
          </div>

          {/* Goods Comparison Table */}
          {result.goodsRows.length > 0 ? (
            <div className="v2-mil-summary-table-wrap">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <h3>{t("board.military.p2.army.goodsBillTitle", "Peace vs Mobilized Goods Consumption")}</h3>
                {hasPriceOffsets ? (
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={() => setPriceOffsets({})}
                  >
                    <LucideIcon name="rotate-ccw" size={12} />
                    <span>{t("v2.save.resetMarketPrices", "Reset to Base Prices")}</span>
                  </button>
                ) : null}
              </div>
              <table className="v2-mil-mini-table">
                <thead>
                  <tr>
                    <th>{t("board.military.p2.colGood", "Good")}</th>
                    <th className="is-num">{t("board.military.p2.army.colPeace", "Peace")}</th>
                    <th className="is-num">{t("board.military.p2.army.colWar", "Mobilized")}</th>
                    <th className="is-num">
                      {hasPriceOffsets
                        ? t("v2.save.colLiveCost", "Market £")
                        : t("board.military.p2.colCost", "Base £")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.goodsRows.map((row) => {
                    const good = byGood.get(row.goodKey);
                    const name = good ? entityText(i18n, good, "name", row.goodKey) : row.goodKey;
                    return (
                      <tr key={row.goodKey}>
                        <td>
                          <span className="v2-mil-good-cell">
                            <img
                              src={assetUrl(`assets/goods/${encodeURIComponent(row.goodKey)}.webp`)}
                              alt=""
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                              }}
                            />
                            <span>{name}</span>
                            {row.priceOffsetPct !== 0 ? (
                              <span
                                className={`v2-num ${row.priceOffsetPct > 0 ? "v2-delta-neg" : "v2-delta-pos"}`}
                                style={{ fontSize: "12px" }}
                              >
                                {row.priceOffsetPct > 0 ? `+${row.priceOffsetPct}%` : `${row.priceOffsetPct}%`}
                              </span>
                            ) : null}
                          </span>
                        </td>
                        <td className="is-num v2-num">{formatNumber(row.peaceAmount, locale, 1)}</td>
                        <td className="is-num v2-num">{formatNumber(row.warAmount, locale, 1)}</td>
                        <td className="is-num v2-num">£{formatNumber(row.warWeeklyCost, locale, 0)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}

          {/* Planner Handoff with Era Picker */}
          {canNavPlanner && result.goodsRows.length > 0 ? (
            <div className="v2-mil-planner-bridge">
              <label className="v2-mil-inline-field">
                <span>{t("board.military.p2.eraLabel", "Era")}</span>
                <select
                  value={plannerEra}
                  onChange={(e) => setPlannerEra(Number(e.target.value))}
                  aria-label={t("board.military.p2.eraLabel", "Era")}
                >
                  {[1, 2, 3, 4, 5].map((era) => (
                    <option key={era} value={era}>
                      {t("board.military.p2.eraOption", "Era {n}", { n: era })}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="v2-btn is-primary"
                style={{ flex: 1 }}
                disabled={sendingPlanner}
                onClick={handleSendToPlanner}
              >
                <LucideIcon name="factory" size={15} />
                <span>
                  {t("board.military.p2.sendToPlanner", "Send Demand to Industry Planner")}
                </span>
              </button>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
