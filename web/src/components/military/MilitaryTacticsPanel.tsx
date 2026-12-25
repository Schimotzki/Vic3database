import { useEffect, useMemo, useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard } from "@/components/PdxScriptCard";
import { WideDialog } from "@/components/WideDialog";
import { useApp } from "@/core/app-context";
import {
  computeCombatWidth,
  computeLandBattleConditionOdds,
  computeLandConditionExpectedModifiers,
  computeNavalBattleConditionOdds,
  computeNavalConditionExpectedModifiers,
  type BattleConditionReason,
} from "@/core/domain/military-calc";
import {
  formatMilitaryModifierValue,
  getMilitaryDisplayName,
  getMilitaryPolarityClass,
} from "@/core/domain/military-engine";
import { entityText, formatNumber } from "@/core/i18n";
import type {
  BattleConditionRecord,
  CharacterTraitRecord,
  CommanderOrderRecord,
  MilitaryExtendedData,
  MilitaryModifierEntry,
  NavalMissionRecord,
  TerrainCombatRecord,
} from "@/core/types";

interface MilitaryTacticsPanelProps {
  branch: "army" | "navy";
  militaryExtended: MilitaryExtendedData | null;
}

const TERRAIN_TRAIT_KEYS = new Set([
  "plains_commander",
  "forest_commander",
  "mountain_commander",
]);

const SEA_HARVEST_OPTIONS = [
  { key: "none", labelKey: "board.military.p2.tactics.seaNormal", fallback: "Standard Sea" },
  { key: "calm_waters", labelKey: "board.military.p2.tactics.seaCalm", fallback: "Calm Waters" },
  { key: "strong_winds", labelKey: "board.military.p2.tactics.seaWinds", fallback: "Strong Winds" },
  { key: "fog", labelKey: "board.military.p2.tactics.seaFog", fallback: "Fog" },
  { key: "rough_waters", labelKey: "board.military.p2.tactics.seaRough", fallback: "Rough Waters" },
  { key: "tropical_storm", labelKey: "board.military.p2.tactics.seaStorm", fallback: "Tropical Storm" },
  { key: "cyclone", labelKey: "board.military.p2.tactics.seaCyclone", fallback: "Cyclone" },
  { key: "ice", labelKey: "board.military.p2.tactics.seaIce", fallback: "Sea Ice" },
] as const;

const NAVAL_MISSION_DEP_KEYS: Readonly<Record<string, ReadonlyArray<[string, string]>>> = {
  naval_mission_type_project_power: [
    ["board.military.p2.tactics.dep.powerProj", "Power Projection"],
    ["board.military.p2.tactics.dep.seaPresence", "Sea Presence"],
    ["board.military.p2.tactics.dep.hullDmg", "Hull Damage"],
  ],
  naval_mission_type_intercept: [
    ["board.military.p2.tactics.dep.detection", "Detection"],
    ["board.military.p2.tactics.dep.speed", "Speed"],
    ["board.military.p2.tactics.dep.hullDmg", "Hull Damage"],
  ],
  naval_mission_type_protect_supply: [
    ["board.military.p2.tactics.dep.screening", "Screening Ratio"],
    ["board.military.p2.tactics.dep.detection", "Detection"],
    ["board.military.p2.tactics.dep.antiSub", "Anti-Sub Accuracy"],
  ],
  naval_mission_type_raid_supply: [
    ["board.military.p2.tactics.dep.stealth", "Low Visibility"],
    ["board.military.p2.tactics.dep.vulnExploit", "Vulnerability Exploit"],
    ["board.military.p2.tactics.dep.speed", "Speed"],
  ],
  naval_mission_type_blockade: [
    ["board.military.p2.tactics.dep.blockade", "Blockade Strength"],
    ["board.military.p2.tactics.dep.presence50", "Sea Presence ≥ 50%"],
    ["board.military.p2.tactics.dep.screening", "Screening Ratio"],
  ],
  naval_mission_type_port_bombardment: [
    ["board.military.p2.tactics.dep.hullDmg", "Hull Damage"],
    ["board.military.p2.tactics.dep.presence10", "Sea Presence ≥ 10%"],
    ["board.military.p2.tactics.dep.vsFort", "vs Naval Fortification"],
  ],
  naval_mission_type_hunt_pirates: [
    ["board.military.p2.tactics.dep.detection", "Detection"],
    ["board.military.p2.tactics.dep.screening", "Screening Ratio"],
    ["board.military.p2.tactics.dep.speed", "Speed"],
  ],
  naval_mission_type_piracy: [
    ["board.military.p2.tactics.dep.stealth", "Low Visibility"],
    ["board.military.p2.tactics.dep.speed", "Speed"],
    ["board.military.p2.tactics.dep.piracyCap", "Piracy Capacity"],
  ],
  naval_mission_type_privateer: [
    ["board.military.p2.tactics.dep.stealth", "Low Visibility"],
    ["board.military.p2.tactics.dep.speed", "Speed"],
    ["board.military.p2.tactics.dep.piracyCap", "Piracy Capacity"],
  ],
};

const TERRAIN_LABEL_KEYS: Readonly<Record<string, [string, string]>> = {
  label_flat: ["board.military.p2.tactics.lblFlat", "Flat Terrain"],
  label_forested: ["board.military.p2.tactics.lblForested", "Forested Terrain"],
  label_elevated: ["board.military.p2.tactics.lblElevated", "Elevated Terrain"],
  label_hazardous: ["board.military.p2.tactics.lblHazardous", "Hazardous Terrain"],
  label_water: ["board.military.p2.tactics.lblWater", "Water / Crossing"],
  label_developed: ["board.military.p2.tactics.lblDeveloped", "Developed Terrain"],
};

// Collapse identical farmland variants (farmland_rye/rice/millet/wheat/maize) into one representative entry
const COLLAPSED_FARMLAND_KEYS = new Set([
  "farmland_rice",
  "farmland_millet",
  "farmland_wheat",
  "farmland_maize",
  "cleared_land",
]);

export function MilitaryTacticsPanel({ branch, militaryExtended }: MilitaryTacticsPanelProps) {
  const { route, locale, dataset, i18n, ensureChunks, t } = useApp();

  useEffect(() => {
    ensureChunks(["character"]).catch(() => {});
  }, [ensureChunks]);

  const rawTerrains = useMemo(
    () =>
      (militaryExtended?.terrain_combat || []).filter(
        (tr) => !tr.is_water && typeof tr.combat_width === "number",
      ),
    [militaryExtended],
  );

  // Deduplicate identical-name farmland variants so users don't see 7 identical "Farmland (×1.5)" options
  const terrains = useMemo(() => {
    const filtered = rawTerrains.filter((tr) => !COLLAPSED_FARMLAND_KEYS.has(tr.key));
    const seenNameCw = new Set<string>();
    const deduped: TerrainCombatRecord[] = [];
    for (const tr of filtered) {
      const display = getMilitaryDisplayName(tr, i18n);
      const sig = `${display}|${tr.combat_width}|${(tr.labels || []).join(",")}`;
      if (seenNameCw.has(sig)) continue;
      seenNameCw.add(sig);
      deduped.push(tr);
    }
    return deduped;
  }, [rawTerrains, i18n]);

  const byTerrain = useMemo(
    () => new Map(rawTerrains.map((tr) => [tr.key, tr])),
    [rawTerrains],
  );

  const orders = useMemo(() => militaryExtended?.commander_orders || [], [militaryExtended]);
  const landConditions = useMemo(() => militaryExtended?.battle_conditions || [], [militaryExtended]);
  const byLandCondition = useMemo(
    () => new Map<string, BattleConditionRecord>(landConditions.map((c) => [c.key, c])),
    [landConditions],
  );
  const navalMissions = useMemo(() => militaryExtended?.naval_missions || [], [militaryExtended]);
  const navalConditions = useMemo(() => militaryExtended?.naval_battle_conditions || [], [militaryExtended]);
  const fortPms = useMemo(() => militaryExtended?.naval_fortification_pms || [], [militaryExtended]);

  const allTraits = useMemo(
    () => (dataset?.characterTraits || []) as CharacterTraitRecord[],
    [dataset?.characterTraits],
  );
  const byTrait = useMemo(
    () => new Map(allTraits.map((tr) => [tr.key, tr])),
    [allTraits],
  );

  // Filter commander traits that affect battle condition weights
  const relevantTraits = useMemo(() => {
    return allTraits.filter((tr) => {
      if (TERRAIN_TRAIT_KEYS.has(tr.key)) return true;
      const mods = [
        ...(tr.modifiers?.command || tr.modifiers?.command_modifier || []),
        ...(tr.modifiers?.character || tr.modifiers?.character_modifier || []),
      ];
      return mods.some((m) => m.key.startsWith("character_battle_condition_"));
    });
  }, [allTraits]);

  // Resolve Paradox dynamic placeholders such as [GetBattleCondition('battle_condition_xxx').GetName] & @icon!
  const formatCleanModName = (entry: MilitaryModifierEntry): string => {
    const raw = entityText(i18n, entry, "name", entry.key);
    return raw
      .replace(/\[GetBattleCondition\(\s*['"]([^'"]+)['"]\s*\)\.GetName\]/g, (_m, condKey: string) => {
        const cond = byLandCondition.get(condKey);
        return cond ? getMilitaryDisplayName(cond, i18n) : condKey;
      })
      .replace(/@[a-z0-9_]+!/gi, "")
      .trim();
  };

  const formatReasonTag = (r: BattleConditionReason): string => {
    const sign = r.delta > 0 ? "+" : "";
    const valStr = r.isPercent ? `${sign}${r.delta}%` : `${sign}${r.delta}`;
    if (r.kind === "terrain") {
      const tr = byTerrain.get(r.key) || (r.key === "farmlands" ? byTerrain.get("farmland_rye") : undefined);
      const name = tr ? getMilitaryDisplayName(tr, i18n) : r.key;
      return `${name} ${valStr}`;
    }
    if (r.kind === "label") {
      const pair = TERRAIN_LABEL_KEYS[r.key];
      const name = pair ? t(pair[0], pair[1]) : r.key;
      return `${name} ${valStr}`;
    }
    if (r.kind === "trait") {
      const tr = byTrait.get(r.key);
      const name = tr ? entityText(i18n, tr, "name", r.key) : r.key;
      return `${name} ${valStr}`;
    }
    // modifier: character_battle_condition_<slug>_mult
    const slug = r.key.replace(/^character_battle_condition_/, "").replace(/_mult$/, "");
    const cond = byLandCondition.get(`battle_condition_${slug}`);
    const condName = cond ? getMilitaryDisplayName(cond, i18n) : r.key;
    return `${condName} ${t("board.military.p2.tactics.weightWord", "Weight")} ${valStr}`;
  };

  // Combat width mini-calculator state
  const [cwTerrainKey, setCwTerrainKey] = useState("plains");
  const [cwInfra, setCwInfra] = useState(60);
  const [cwOwn, setCwOwn] = useState(80);
  const [cwEnemy, setCwEnemy] = useState(40);
  const [cwFrontLen, setCwFrontLen] = useState(4);
  const [cwNavalInvasion, setCwNavalInvasion] = useState(false);
  const [cwHasCommander, setCwHasCommander] = useState(true);

  // Sync terrain from URL query (?terrain=mountain etc.) when linked from Interactive Map
  const queryTerrain = (route.query.get("terrain") || "").trim().toLowerCase();
  useEffect(() => {
    if (!queryTerrain || terrains.length === 0) return;
    const direct = terrains.find((tr) => tr.key === queryTerrain);
    if (direct) {
      setCwTerrainKey(direct.key);
      return;
    }
    const alias = terrains.find(
      (tr) =>
        tr.key === `${queryTerrain}s` ||
        `${tr.key}s` === queryTerrain ||
        (queryTerrain === "farmlands" && tr.key.startsWith("farmland_")),
    );
    if (alias) setCwTerrainKey(alias.key);
  }, [queryTerrain, terrains]);

  // Land battle condition simulator state
  const [simSide, setSimSide] = useState<"attacker" | "defender">("attacker");
  const [simOrderKey, setSimOrderKey] = useState("advance");
  const [simTraitKeys, setSimTraitKeys] = useState<string[]>([]);
  const [simGuerilla, setSimGuerilla] = useState(false);

  // Naval condition simulator state
  const [seaWeather, setSeaWeather] = useState("none");

  // Script inspection modal
  const [scriptModal, setScriptModal] = useState<{
    title: string;
    key: string;
    raw: string;
    scope: string;
  } | null>(null);

  const selectedTerrain = useMemo(
    () => terrains.find((tr) => tr.key === cwTerrainKey) || terrains[0] || null,
    [terrains, cwTerrainKey],
  );

  const cwResult = useMemo(
    () =>
      computeCombatWidth({
        infrastructure: cwInfra,
        terrainCombatWidth: Number(selectedTerrain?.combat_width ?? 1),
        ownBattalions: cwOwn,
        enemyBattalions: cwEnemy,
        frontLength: cwFrontLen,
        isNavalInvasion: cwNavalInvasion,
        hasCommander: cwHasCommander,
      }),
    [cwInfra, selectedTerrain, cwOwn, cwEnemy, cwFrontLen, cwNavalInvasion, cwHasCommander],
  );

  const selectedOrder = useMemo(
    () => orders.find((o) => o.key === simOrderKey) || null,
    [orders, simOrderKey],
  );

  const selectedTraits = useMemo(() => {
    const set = new Set(simTraitKeys);
    return relevantTraits.filter((tr) => set.has(tr.key));
  }, [relevantTraits, simTraitKeys]);

  const landOdds = useMemo(
    () =>
      computeLandBattleConditionOdds(landConditions, {
        side: simSide,
        terrain: selectedTerrain,
        order: selectedOrder,
        traits: selectedTraits,
        isGuerillaWar: simGuerilla,
      }),
    [landConditions, simSide, selectedTerrain, selectedOrder, selectedTraits, simGuerilla],
  );

  const navalOdds = useMemo(
    () => computeNavalBattleConditionOdds(navalConditions, seaWeather),
    [navalConditions, seaWeather],
  );

  const landEv = useMemo(
    () => computeLandConditionExpectedModifiers(landOdds.regular),
    [landOdds.regular],
  );

  const navalEv = useMemo(
    () => computeNavalConditionExpectedModifiers(navalOdds.rows),
    [navalOdds.rows],
  );

  const fmtSignedPct = (val: number) =>
    `${val > 0 ? "+" : ""}${formatNumber(val * 100, locale, 1)}%`;

  const evTone = (val: number, lowerIsBetter = false): string => {
    if (Math.abs(val) < 1e-4) return "";
    const good = lowerIsBetter ? val < 0 : val > 0;
    return good ? "is-good" : "is-bad";
  };

  const toggleTrait = (key: string) => {
    setSimTraitKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const renderOrderScriptBtn = (order: CommanderOrderRecord) => {
    if (!order.possible_raw) return <span className="v2-muted">—</span>;
    return (
      <button
        type="button"
        className="v2-btn is-sm"
        title={t("board.military.p2.tactics.scriptTrigger", "Script Trigger")}
        onClick={() =>
          setScriptModal({
            title: getMilitaryDisplayName(order, i18n),
            key: order.key,
            raw: order.possible_raw || "",
            scope: "character",
          })
        }
      >
        <LucideIcon name="code-xml" size={13} />
      </button>
    );
  };

  const renderMissionScriptBtn = (mission: NavalMissionRecord) => {
    if (!mission.potential_raw) return <span className="v2-muted">—</span>;
    return (
      <button
        type="button"
        className="v2-btn is-sm"
        title={t("board.military.p2.tactics.scriptTrigger", "Script Trigger")}
        onClick={() =>
          setScriptModal({
            title: getMilitaryDisplayName(mission, i18n),
            key: mission.key,
            raw: mission.potential_raw || "",
            scope: "military_formation",
          })
        }
      >
        <LucideIcon name="code-xml" size={13} />
      </button>
    );
  };

  if (branch === "navy") {
    const coreMissions = navalMissions.filter((m) => !m.requires_dlc);
    const dlcMissions = navalMissions.filter((m) => Boolean(m.requires_dlc));
    return (
      <div className="v2-mil-tactics-stack">
        {/* 1. Naval Battle Condition Odds Simulator */}
        <section className="v2-mil-section">
          <div className="v2-mil-section-head">
            <div>
              <h2>{t("board.military.p2.tactics.navalCondTitle", "Naval Battle Condition Probability Simulator")}</h2>
              <p className="v2-muted" style={{ margin: "2px 0 0", fontSize: "13px" }}>
                {t(
                  "board.military.p2.tactics.navalCondHint",
                  "Select the active sea region weather condition to calculate exact roll odds and periodic storm hull/crew damage.",
                )}
              </p>
            </div>
          </div>

          <div className="v2-mil-segmented" role="group">
            {SEA_HARVEST_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                className={`v2-mil-seg-btn ${seaWeather === opt.key ? "is-active" : ""}`}
                aria-pressed={seaWeather === opt.key}
                onClick={() => setSeaWeather(opt.key)}
              >
                {t(opt.labelKey, opt.fallback)}
              </button>
            ))}
          </div>

          <div className="v2-mil-ev-strip">
            <span className="v2-mil-ev-label">
              {t("board.military.p2.tactics.evTitle", "Probability-Weighted Expected Value (EV)")}
            </span>
            <div className="v2-mil-ev-chips v2-num">
              <span className="v2-mil-stat-chip">
                <span>{t("board.military.p2.tactics.evAcc", "Exp. Accuracy")}</span>
                <strong className={`v2-mil-val ${evTone(navalEv.accuracyMult)}`}>
                  {fmtSignedPct(navalEv.accuracyMult)}
                </strong>
              </span>
              <span className="v2-mil-stat-chip">
                <span>{t("board.military.p2.tactics.evSpd", "Exp. Speed")}</span>
                <strong className={`v2-mil-val ${evTone(navalEv.speedMult)}`}>
                  {fmtSignedPct(navalEv.speedMult)}
                </strong>
              </span>
              <span className="v2-mil-stat-chip">
                <span>{t("board.military.p2.tactics.evScr", "Exp. Screening")}</span>
                <strong className={`v2-mil-val ${evTone(navalEv.screeningMult)}`}>
                  {fmtSignedPct(navalEv.screeningMult)}
                </strong>
              </span>
              {navalEv.expectedStormHullDmg > 0 || navalEv.expectedStormCrewDmg > 0 ? (
                <span className="v2-mil-stat-chip">
                  <span>{t("board.military.p2.tactics.evStorm", "Exp. Storm Damage")}</span>
                  <strong className="v2-mil-val is-bad">
                    -{formatNumber(navalEv.expectedStormHullDmg, locale, 1)} / -{formatNumber(navalEv.expectedStormCrewDmg, locale, 1)}
                  </strong>
                </span>
              ) : null}
            </div>
          </div>

          <div className="v2-mil-odds-list">
            {navalOdds.rows.map((row) => (
              <div key={row.condition.key} className={`v2-mil-odds-row ${row.probabilityPct <= 0 ? "is-zero" : ""}`}>
                <div className="v2-mil-odds-main">
                  <div className="v2-mil-odds-head">
                    <strong>{getMilitaryDisplayName(row.condition, i18n)}</strong>
                    <span className="v2-muted v2-num" style={{ fontSize: "12px" }}>
                      w = {formatNumber(row.weight, locale, 1)}
                    </span>
                    <strong className="v2-mil-odds-pct v2-num">
                      {formatNumber(row.probabilityPct, locale, 1)}%
                    </strong>
                  </div>
                  <div className="v2-mil-odds-bar">
                    <span style={{ width: `${Math.min(100, row.probabilityPct)}%` }} />
                  </div>
                  <div className="v2-mil-stats-row">
                    {(row.condition.modifiers || []).map((m, idx) => (
                      <span key={`${m.key}:${idx}`} className="v2-mil-stat-chip">
                        <span>{formatCleanModName(m)}</span>
                        <strong className={`v2-mil-val ${getMilitaryPolarityClass(m)}`}>
                          {formatMilitaryModifierValue(m, locale)}
                        </strong>
                      </span>
                    ))}
                    {row.condition.max_hull_damage ? (
                      <span className="v2-mil-stat-chip v2-num">
                        {t("board.military.p2.tactics.stormDmg", "Storm Damage: Hull {h} / Crew {c} (every {p}t)", {
                          h: row.condition.max_hull_damage,
                          c: row.condition.max_crew_damage || 0,
                          p: row.condition.period || 0,
                        })}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Naval Missions Matrix */}
        <section className="v2-mil-section">
          <h2>{t("board.military.p2.tactics.navalMissionsTitle", "1.15 Naval Missions & Attribute Dependencies")}</h2>
          <div className="v2-mil-table-scroll">
            <table className="v2-mil-data-table">
              <thead>
                <tr>
                  <th>{t("board.military.p2.tactics.colMission", "Mission")}</th>
                  <th>{t("board.military.p2.tactics.colDeps", "Key Attribute Dependencies")}</th>
                  <th>{t("board.military.p2.tactics.colModifiers", "Command Modifiers")}</th>
                  <th className="is-num">{t("board.military.p2.tactics.colExp", "Exp/wk")}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {[...coreMissions, ...dlcMissions].map((m) => (
                  <tr key={m.key}>
                    <td>
                      <strong>{getMilitaryDisplayName(m, i18n)}</strong>
                      {m.requires_dlc ? (
                        <span className="v2-tag" style={{ marginLeft: 6 }}>
                          DLC
                        </span>
                      ) : null}
                      <div>
                        <code className="v2-mono" style={{ fontSize: "12px" }}>{m.key}</code>
                      </div>
                    </td>
                    <td>
                      <div className="v2-mil-stats-row">
                        {(NAVAL_MISSION_DEP_KEYS[m.key] || []).map(([depKey, depFallback]) => (
                          <span key={depKey} className="v2-tag">
                            {t(depKey, depFallback)}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      {m.command_modifiers?.length ? (
                        <div className="v2-mil-stats-row">
                          {m.command_modifiers.map((mod, idx) => (
                            <span key={`${mod.key}:${idx}`} className="v2-mil-stat-chip">
                              <span>{formatCleanModName(mod)}</span>
                              <strong className={`v2-mil-val ${getMilitaryPolarityClass(mod)}`}>
                                {formatMilitaryModifierValue(mod, locale)}
                              </strong>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="v2-muted">—</span>
                      )}
                    </td>
                    <td className="is-num v2-num">+{formatNumber(m.experience || 0, locale, 1)}</td>
                    <td style={{ textAlign: "right" }}>{renderMissionScriptBtn(m)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 3. Strait Control & Naval Fortifications */}
        <section className="v2-mil-section">
          <h2>{t("board.military.p2.tactics.fortTitle", "Strait Control & Naval Fortification Rules")}</h2>
          <p className="v2-muted" style={{ margin: 0, fontSize: "13.5px", lineHeight: 1.6 }}>
            {t(
              "board.military.p2.tactics.fortRuleDesc",
              "Coastal states can build Naval Fortifications (up to base max level 5). Active fortifications grant strait passage control, boost naval battle and landing defense, and resist port bombardment and blockade.",
            )}
          </p>
          <div className="v2-mil-fort-grid">
            {fortPms.map((pm) => (
              <div key={pm.key} className="v2-mil-slot-card">
                <strong>{getMilitaryDisplayName(pm, i18n)}</strong>
                <div className="v2-mil-stats-row">
                  {(pm.state_modifiers || []).map((mod, idx) => (
                    <span key={`${mod.key}:${idx}`} className="v2-mil-stat-chip">
                      <span>{formatCleanModName(mod)}{mod.is_boolean ? ":" : ""}</span>
                      <strong className={`v2-mil-val ${getMilitaryPolarityClass(mod)}`}>
                        {formatMilitaryModifierValue(mod, locale)}
                      </strong>
                    </span>
                  ))}
                </div>
                {pm.building_goods?.length ? (
                  <div className="v2-mil-stats-row" style={{ marginTop: 4 }}>
                    {pm.building_goods.map((g) => (
                      <span key={g.key} className="v2-mil-nowrap-chip v2-num">
                        {formatCleanModName(g)}: {g.value}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </section>

        <WideDialog
          open={Boolean(scriptModal)}
          onClose={() => setScriptModal(null)}
          title={scriptModal?.title || ""}
        >
          {scriptModal ? (
            <PdxScriptCard
              defaultOpen={true}
              sections={[
                {
                  key: scriptModal.key,
                  title: t("board.military.p2.tactics.scriptTrigger", "Script Trigger"),
                  raw: scriptModal.raw,
                  scope: scriptModal.scope,
                  mode: "trigger",
                },
              ]}
            />
          ) : null}
        </WideDialog>
      </div>
    );
  }

  /* ───────────────────────── ARMY TACTICS & COMBAT WIDTH ───────────────────────── */
  return (
    <div className="v2-mil-tactics-stack">
      {/* 1. Pinned Combat Width Mini-Calculator */}
      <section className="v2-mil-section v2-mil-cw-box">
        <div className="v2-mil-section-head">
          <div>
            <h2>{t("board.military.p2.tactics.cwTitle", "Combat Width Mini-Calculator (command_values.txt)")}</h2>
            <p className="v2-muted" style={{ margin: "2px 0 0", fontSize: "13px" }}>
              {t(
                "board.military.p2.tactics.cwFormula",
                "Base Width = ceil((5 + 0.5 × Infrastructure) × Terrain Multiplier), minus front dispersion, up to 3× numeric advantage on land fronts.",
              )}
            </p>
          </div>
        </div>

        <div className="v2-mil-cw-layout">
          <div className="v2-mil-cw-inputs">
            <label className="v2-mil-field">
              <span>{t("board.military.p2.tactics.terrain", "Province Terrain")}</span>
              <select value={cwTerrainKey} onChange={(e) => setCwTerrainKey(e.target.value)}>
                {terrains.map((tr) => (
                  <option key={tr.key} value={tr.key}>
                    {getMilitaryDisplayName(tr, i18n)} (×{tr.combat_width})
                  </option>
                ))}
              </select>
            </label>
            <label className="v2-mil-field">
              <span>{t("board.military.p2.tactics.infra", "State Infrastructure")}</span>
              <input
                type="number"
                min={0}
                max={2000}
                className="v2-num"
                value={cwInfra}
                onChange={(e) => setCwInfra(Math.max(0, Number(e.target.value) || 0))}
              />
            </label>
            <label className="v2-mil-field">
              <span>{t("board.military.p2.tactics.ownBat", "Own Front Battalions")}</span>
              <input
                type="number"
                min={1}
                max={5000}
                className="v2-num"
                value={cwOwn}
                onChange={(e) => setCwOwn(Math.max(1, Number(e.target.value) || 1))}
              />
            </label>
            <label className="v2-mil-field">
              <span>{t("board.military.p2.tactics.enemyBat", "Enemy Front Battalions")}</span>
              <input
                type="number"
                min={0}
                max={5000}
                className="v2-num"
                value={cwEnemy}
                onChange={(e) => setCwEnemy(Math.max(0, Number(e.target.value) || 0))}
              />
            </label>
            <label className="v2-mil-field">
              <span>{t("board.military.p2.tactics.frontLen", "Front Length (Provinces)")}</span>
              <input
                type="number"
                min={1}
                max={200}
                className="v2-num"
                value={cwFrontLen}
                onChange={(e) => setCwFrontLen(Math.max(1, Number(e.target.value) || 1))}
              />
            </label>
            <div className="v2-mil-field">
              <span>{t("board.military.p2.tactics.battleFlags", "Battle Context")}</span>
              <div className="v2-mil-inline-controls">
                <button
                  type="button"
                  className={`v2-btn is-sm ${cwNavalInvasion ? "is-primary" : ""}`}
                  aria-pressed={cwNavalInvasion}
                  onClick={() => setCwNavalInvasion((v) => !v)}
                >
                  {t("board.military.p2.tactics.navalInvasion", "Naval Invasion")}
                </button>
                <button
                  type="button"
                  className={`v2-btn is-sm ${cwHasCommander ? "is-primary" : ""}`}
                  aria-pressed={cwHasCommander}
                  onClick={() => setCwHasCommander((v) => !v)}
                >
                  {t("board.military.p2.tactics.hasGeneral", "General Present")}
                </button>
              </div>
            </div>
          </div>

          <div className="v2-mil-cw-results">
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.tactics.cwBase", "Terrain × Infra Width")}</span>
              <strong className="v2-num">{cwResult.baseWidthCeil}</strong>
              <small className="v2-muted v2-num">
                {t("board.military.p2.tactics.cwRaw", "Raw {val} (×{mult})", {
                  val: formatNumber(cwResult.rawForceLimit, locale, 2),
                  mult: selectedTerrain?.combat_width ?? 1,
                })}
              </small>
            </div>
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.tactics.cwDispersion", "Max Front Dispersion")}</span>
              <strong className="v2-num">-{cwResult.dispersionMaxSubtract}</strong>
              <small className="v2-muted v2-num">
                [{cwResult.afterDispersionMin} – {cwResult.afterDispersionMax}]
              </small>
            </div>
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.tactics.cwAdvCap", "Numeric Adv. Max Mult")}</span>
              <strong className="v2-num">×{formatNumber(cwResult.numericAdvantageMaxMult, locale, 2)}</strong>
              <small className="v2-muted">
                {cwNavalInvasion
                  ? t("board.military.p2.tactics.cwNoAdvInv", "Disabled in Naval Invasion")
                  : t("board.military.p2.tactics.cwAdvMax", "Hard cap ×3.00")}
              </small>
            </div>
            <div className="v2-mil-kpi is-accent">
              <span>{t("board.military.p2.tactics.cwFinalRange", "Engaged Battalions Range")}</span>
              <strong className="v2-num">
                {cwResult.finalMin} – {cwResult.finalMax}
              </strong>
              <small className="v2-muted">
                {t("board.military.p2.tactics.cwFinalSub", "Min – Max rolled battle size")}
              </small>
            </div>
            {(() => {
              const scaleMax = Math.max(cwOwn, cwResult.baseWidthCeil, cwResult.finalMax, 1);
              const leftPct = (cwResult.finalMin / scaleMax) * 100;
              const widthPct = Math.max(2, ((cwResult.finalMax - cwResult.finalMin) / scaleMax) * 100);
              const capPct = Math.min(100, (cwResult.baseWidthCeil / scaleMax) * 100);
              const isCapped = cwOwn > cwResult.baseWidthCeil;
              return (
                <div className="v2-mil-cw-range-viz">
                  <div className="v2-mil-comp-head">
                    <span>{t("board.military.p2.tactics.cwRangeBarTitle", "Engaged Battalions Range Visualizer")}</span>
                    <span className="v2-muted v2-num">
                      {isCapped
                        ? t("board.military.p2.tactics.cwCappedTag", "Capped by Terrain × Infra ({cap})", {
                            cap: cwResult.baseWidthCeil,
                          })
                        : t("board.military.p2.tactics.cwUncappedTag", "All Battalions Fit (Cap {cap})", {
                            cap: cwResult.baseWidthCeil,
                          })}
                    </span>
                  </div>
                  <div className="v2-mil-cw-track">
                    <div
                      className="v2-mil-cw-fill-min"
                      style={{ width: `${leftPct}%` }}
                    />
                    <div
                      className="v2-mil-cw-fill-band"
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    />
                    <i
                      className="v2-mil-cw-cap-line"
                      style={{ left: `${capPct}%` }}
                      aria-hidden="true"
                    />
                  </div>
                  <div className="v2-mil-cw-scale v2-num">
                    <span>0</span>
                    <span>
                      {cwResult.finalMin}–{cwResult.finalMax} / {cwOwn}
                    </span>
                    <span>{scaleMax}</span>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      </section>

      {/* 2. Land Battle Condition Odds Simulator */}
      <section className="v2-mil-section">
        <div className="v2-mil-section-head">
          <div>
            <h2>{t("board.military.p2.tactics.landCondTitle", "Land Battle Condition Draw Probability")}</h2>
            <p className="v2-muted" style={{ margin: "2px 0 0", fontSize: "13px" }}>
              {t(
                "board.military.p2.tactics.landCondHint",
                "Combines selected terrain (synced with calculator above), commander order, and commander traits to calculate exact initial roll odds.",
              )}
            </p>
          </div>
        </div>

        <div className="v2-mil-params-grid">
          <div className="v2-mil-param-block">
            <span className="v2-mil-param-label">{t("board.military.p2.tactics.side", "Battle Role")}</span>
            <div className="v2-mil-segmented" role="group">
              <button
                type="button"
                className={`v2-mil-seg-btn ${simSide === "attacker" ? "is-active" : ""}`}
                aria-pressed={simSide === "attacker"}
                onClick={() => {
                  setSimSide("attacker");
                  if (selectedOrder?.behavior === "defend") setSimOrderKey("advance");
                }}
              >
                {t("board.military.p2.tactics.attacker", "Advancing (Attacker)")}
              </button>
              <button
                type="button"
                className={`v2-mil-seg-btn ${simSide === "defender" ? "is-active" : ""}`}
                aria-pressed={simSide === "defender"}
                onClick={() => {
                  setSimSide("defender");
                  if (selectedOrder?.behavior === "advance") setSimOrderKey("defend");
                }}
              >
                {t("board.military.p2.tactics.defender", "Defending (Defender)")}
              </button>
            </div>
          </div>

          <div className="v2-mil-param-block">
            <span className="v2-mil-param-label">{t("board.military.p2.tactics.order", "Commander Order")}</span>
            <div className="v2-mil-inline-controls">
              <select
                className="v2-mil-select-grow"
                value={simOrderKey}
                onChange={(e) => setSimOrderKey(e.target.value)}
              >
                {orders
                  .filter((o) => (simSide === "attacker" ? o.behavior === "advance" : o.behavior === "defend"))
                  .map((o) => (
                    <option key={o.key} value={o.key}>
                      {getMilitaryDisplayName(o, i18n)}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                className={`v2-btn is-sm ${simGuerilla ? "is-primary" : ""}`}
                aria-pressed={simGuerilla}
                onClick={() => setSimGuerilla((v) => !v)}
              >
                {t("board.military.p2.tactics.guerillaMode", "Guerilla War")}
              </button>
            </div>
          </div>

          {relevantTraits.length > 0 ? (
            <div className="v2-mil-param-block v2-mil-param-span2">
              <span className="v2-mil-param-label">
                {t("board.military.p2.tactics.traits", "Commander Traits Affecting Conditions")}
              </span>
              <div className="v2-mil-chip-toggle-row">
                {relevantTraits.map((tr) => {
                  const active = simTraitKeys.includes(tr.key);
                  return (
                    <button
                      key={tr.key}
                      type="button"
                      className={`v2-btn is-sm ${active ? "is-primary" : ""}`}
                      aria-pressed={active}
                      onClick={() => toggleTrait(tr.key)}
                    >
                      {entityText(i18n, tr, "name", tr.key)}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        <div className="v2-mil-ev-strip">
          <span className="v2-mil-ev-label">
            {t("board.military.p2.tactics.evTitle", "Probability-Weighted Expected Value (EV)")}
          </span>
          <div className="v2-mil-ev-chips v2-num">
            <span className="v2-mil-stat-chip">
              <span>{t("board.military.p2.tactics.evOff", "Exp. Offense")}</span>
              <strong className={`v2-mil-val ${evTone(landEv.offenseMult)}`}>
                {fmtSignedPct(landEv.offenseMult)}
              </strong>
            </span>
            <span className="v2-mil-stat-chip">
              <span>{t("board.military.p2.tactics.evDef", "Exp. Defense")}</span>
              <strong className={`v2-mil-val ${evTone(landEv.defenseMult)}`}>
                {fmtSignedPct(landEv.defenseMult)}
              </strong>
            </span>
            <span className="v2-mil-stat-chip">
              <span>{t("board.military.p2.tactics.evMorDmg", "Exp. Morale Dmg")}</span>
              <strong className={`v2-mil-val ${evTone(landEv.moraleDamageMult)}`}>
                {fmtSignedPct(landEv.moraleDamageMult)}
              </strong>
            </span>
            <span className="v2-mil-stat-chip">
              <span>{t("board.military.p2.tactics.evMorLoss", "Exp. Morale Loss")}</span>
              <strong className={`v2-mil-val ${evTone(landEv.moraleLossMult, true)}`}>
                {fmtSignedPct(landEv.moraleLossMult)}
              </strong>
            </span>
            <span className="v2-mil-stat-chip">
              <span>{t("board.military.p2.tactics.evCas", "Exp. Casualties")}</span>
              <strong className={`v2-mil-val ${evTone(landEv.casualtiesMult, true)}`}>
                {fmtSignedPct(landEv.casualtiesMult)}
              </strong>
            </span>
            <span className="v2-mil-stat-chip">
              <span>{t("board.military.p2.tactics.evKill", "Exp. Kill Rate")}</span>
              <strong className={`v2-mil-val ${evTone(landEv.killRateAdd)}`}>
                {fmtSignedPct(landEv.killRateAdd)}
              </strong>
            </span>
          </div>
        </div>

        <div className="v2-mil-odds-list">
          {landOdds.regular.map((row) => (
            <div
              key={row.condition.key}
              className={`v2-mil-odds-row ${!row.eligible || row.probabilityPct <= 0 ? "is-zero" : ""}`}
            >
              <div className="v2-mil-odds-main">
                <div className="v2-mil-odds-head">
                  <strong>{getMilitaryDisplayName(row.condition, i18n)}</strong>
                  {row.condition.side === "attacker" ? (
                    <span className="v2-tag">{t("board.military.p2.tactics.sideAttacker", "Attacker Only")}</span>
                  ) : row.condition.side === "defender" ? (
                    <span className="v2-tag">{t("board.military.p2.tactics.sideDefender", "Defender Only")}</span>
                  ) : null}
                  <span className="v2-muted v2-num" style={{ fontSize: "12px" }}>
                    {row.eligible ? `w = ${formatNumber(row.weight, locale, 2)}` : t("board.military.p2.tactics.ineligible", "Ineligible")}
                  </span>
                  <strong className="v2-mil-odds-pct v2-num">
                    {formatNumber(row.probabilityPct, locale, 1)}%
                  </strong>
                </div>
                <div className="v2-mil-odds-bar">
                  <span style={{ width: `${Math.min(100, row.probabilityPct)}%` }} />
                </div>
                <div className="v2-mil-stats-row">
                  {(row.condition.modifiers || []).map((m, idx) => (
                    <span key={`${m.key}:${idx}`} className="v2-mil-stat-chip">
                      <span>{formatCleanModName(m)}</span>
                      <strong className={`v2-mil-val ${getMilitaryPolarityClass(m)}`}>
                        {formatMilitaryModifierValue(m, locale)}
                      </strong>
                    </span>
                  ))}
                  {row.reasons.map((r, idx) => (
                    <span key={`${r.kind}:${r.key}:${idx}`} className="v2-tag">
                      {formatReasonTag(r)}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>

        {landOdds.instantSwitch.length > 0 ? (
          <div style={{ marginTop: 12 }}>
            <h3 style={{ margin: "0 0 8px", fontSize: "15px" }}>
              {t("board.military.p2.tactics.instantTitle", "Instant-Switch Battle Conditions (Manpower Thresholds)")}
            </h3>
            <div className="v2-mil-fort-grid">
              {landOdds.instantSwitch.map((c) => (
                <div key={c.key} className="v2-mil-slot-card">
                  <strong>{getMilitaryDisplayName(c, i18n)}</strong>
                  <div className="v2-mil-stats-row">
                    {(c.modifiers || []).map((m, idx) => (
                      <span key={`${m.key}:${idx}`} className="v2-mil-stat-chip">
                        <span>{formatCleanModName(m)}</span>
                        <strong className={`v2-mil-val ${getMilitaryPolarityClass(m)}`}>
                          {formatMilitaryModifierValue(m, locale)}
                        </strong>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* 3. All 12 Commander Orders Reference Table */}
      <section className="v2-mil-section">
        <h2>{t("board.military.p2.tactics.ordersTableTitle", "Commander Orders Reference")}</h2>
        <div className="v2-mil-table-scroll">
          <table className="v2-mil-data-table">
            <thead>
              <tr>
                <th>{t("board.military.p2.tactics.colOrder", "Order")}</th>
                <th>{t("board.military.p2.tactics.colBehavior", "Behavior")}</th>
                <th>{t("board.military.p2.tactics.colModifiers", "Modifiers")}</th>
                <th>{t("board.military.p2.tactics.colReqTraits", "Required Traits")}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.key}>
                  <td className="v2-mil-nowrap-cell">
                    <strong>{getMilitaryDisplayName(o, i18n)}</strong>
                    <div>
                      <code className="v2-mono" style={{ fontSize: "12px" }}>{o.key}</code>
                    </div>
                  </td>
                  <td className="v2-mil-nowrap-cell">
                    <span className="v2-tag">
                      {o.behavior === "advance"
                        ? t("board.military.p2.tactics.behaviorAdvance", "Advance")
                        : o.behavior === "defend"
                          ? t("board.military.p2.tactics.behaviorDefend", "Defend")
                          : o.behavior || "-"}
                    </span>
                  </td>
                  <td>
                    <div className="v2-mil-stats-row">
                      {(o.modifiers || []).map((m, idx) => (
                        <span key={`${m.key}:${idx}`} className="v2-mil-stat-chip">
                          <span>{formatCleanModName(m)}</span>
                          <strong className={`v2-mil-val ${getMilitaryPolarityClass(m)}`}>
                            {formatMilitaryModifierValue(m, locale)}
                          </strong>
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    {o.required_traits?.length ? (
                      <div className="v2-mil-stats-row">
                        {o.required_traits.map((tk) => {
                          const tr = byTrait.get(tk);
                          return (
                            <span key={tk} className="v2-tag">
                              {tr ? entityText(i18n, tr, "name", tk) : tk}
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="v2-muted">—</span>
                    )}
                  </td>
                  <td style={{ textAlign: "right" }}>{renderOrderScriptBtn(o)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <WideDialog
        open={Boolean(scriptModal)}
        onClose={() => setScriptModal(null)}
        title={scriptModal?.title || ""}
      >
        {scriptModal ? (
          <PdxScriptCard
            defaultOpen={true}
            sections={[
              {
                key: scriptModal.key,
                title: t("board.military.p2.tactics.scriptTrigger", "Script Trigger"),
                raw: scriptModal.raw,
                scope: scriptModal.scope,
                mode: "trigger",
              },
            ]}
          />
        ) : null}
      </WideDialog>
    </div>
  );
}
