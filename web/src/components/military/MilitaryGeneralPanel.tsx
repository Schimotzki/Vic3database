import { useEffect, useMemo, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard } from "@/components/PdxScriptCard";
import { WideDialog } from "@/components/WideDialog";
import { useApp } from "@/core/app-context";
import {
  DEFAULT_SHIP_VETERANCY_LEVELS,
  DEFAULT_UNIT_EXPERIENCE_LEVELS,
  computeVeterancyDilution,
  resolveMilitaryDefines,
} from "@/core/domain/military-calc";
import {
  formatMilitaryModifierValue,
  getMilitaryDisplayName,
  getMilitaryPolarityClass,
} from "@/core/domain/military-engine";
import { assetUrl, entityText, formatNumber } from "@/core/i18n";
import { isRouteSupportedBySite } from "@/core/site-manifest";
import type {
  CharacterTraitRecord,
  CompanyRecord,
  MilitaryExtendedData,
  PrestigeGoodRecord,
} from "@/core/types";

interface MilitaryGeneralPanelProps {
  militaryExtended: MilitaryExtendedData | null;
}

const DEFENSE_GOOD_KEYS = new Set([
  "small_arms",
  "artillery",
  "ammunition",
  "tanks",
  "aeroplanes",
  "radios",
  "manowars",
  "ironclads",
  "explosives",
]);

const DEFENSE_BUILDING_KEYS = new Set([
  "building_arms_industry",
  "building_artillery_foundry",
  "building_munition_plant",
  "building_military_shipyard",
  "building_war_machine_industry",
  "building_explosives_factory",
  "building_electrics_industry",
]);

export function MilitaryGeneralPanel({ militaryExtended }: MilitaryGeneralPanelProps) {
  const { manifest, locale, dataset, i18n, ensureChunks, navigate, buildHref, t } = useApp();

  const [traitSearch, setTraitSearch] = useState("");
  const [traitFilter, setTraitFilter] = useState<"all" | "army" | "navy">("all");
  const [selectedTrait, setSelectedTrait] = useState<CharacterTraitRecord | null>(null);
  const [dilBranch, setDilBranch] = useState<"army" | "navy">("army");
  const [dilCurrentXp, setDilCurrentXp] = useState(500);
  const [dilReplacePct, setDilReplacePct] = useState(35);

  useEffect(() => {
    ensureChunks(["company", "goods", "character"]).catch(() => {});
  }, [ensureChunks]);

  const defs = useMemo(() => resolveMilitaryDefines(militaryExtended), [militaryExtended]);

  const landVetLevels = useMemo(
    () =>
      militaryExtended?.unit_experience_levels?.length
        ? militaryExtended.unit_experience_levels
        : DEFAULT_UNIT_EXPERIENCE_LEVELS,
    [militaryExtended],
  );
  const shipVetLevels = useMemo(
    () =>
      militaryExtended?.ship_veterancy_levels?.length
        ? militaryExtended.ship_veterancy_levels
        : DEFAULT_SHIP_VETERANCY_LEVELS,
    [militaryExtended],
  );
  const ranks = useMemo(() => militaryExtended?.commander_ranks || [], [militaryExtended]);

  const dilution = useMemo(
    () =>
      computeVeterancyDilution({
        currentExp: dilCurrentXp,
        replacementPct: dilReplacePct,
        isNavy: dilBranch === "navy",
        defines: defs,
        armyLevels: landVetLevels,
        navyLevels: shipVetLevels,
      }),
    [dilCurrentXp, dilReplacePct, dilBranch, defs, landVetLevels, shipVetLevels],
  );

  // Defense Industry Companies & Prestige Military Goods
  const defensePrestigeGoods = useMemo(() => {
    const list = (dataset?.prestigeGoods || []) as PrestigeGoodRecord[];
    return list.filter((pg) => DEFENSE_GOOD_KEYS.has(String(pg.base_good_key || "")));
  }, [dataset?.prestigeGoods]);

  const defenseCompanies = useMemo(() => {
    const companies = (dataset?.companies || []) as CompanyRecord[];
    const pgKeySet = new Set(defensePrestigeGoods.map((pg) => pg.key));
    const toKey = (ref: { key: string } | string) => (typeof ref === "string" ? ref : ref.key);
    return companies.filter((c) => {
      const bKeys = [
        ...(c.building_types || []).map(toKey),
        ...(c.extension_building_types || []).map(toKey),
      ];
      const pgKeys = (c.possible_prestige_goods || []).map(toKey);
      return (
        bKeys.some((bk) => DEFENSE_BUILDING_KEYS.has(bk)) ||
        pgKeys.some((pk) => pgKeySet.has(pk))
      );
    });
  }, [dataset?.companies, defensePrestigeGoods]);

  // Commander traits with military command modifiers
  const militaryTraits = useMemo(() => {
    const all = (dataset?.characterTraits || []) as CharacterTraitRecord[];
    return all.filter((tr) => {
      const cmd = tr.modifiers?.command || tr.modifiers?.command_modifier || [];
      if (cmd.length === 0) return false;
      const hasArmy = cmd.some(
        (m) =>
          m.key.startsWith("unit_") ||
          m.key.startsWith("character_battle_condition_") ||
          m.key.includes("advancement") ||
          m.key.includes("battle_casualties"),
      );
      const hasNavy = cmd.some(
        (m) =>
          m.key.startsWith("ship_") ||
          m.key.includes("blockade") ||
          m.key.includes("convoy") ||
          m.key.includes("naval") ||
          m.key.includes("piracy"),
      );
      if (traitFilter === "army" && !hasArmy) return false;
      if (traitFilter === "navy" && !hasNavy) return false;
      if (traitSearch.trim()) {
        const q = traitSearch.trim().toLowerCase();
        const name = entityText(i18n, tr, "name", tr.key).toLowerCase();
        if (!name.includes(q) && !tr.key.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [dataset?.characterTraits, traitFilter, traitSearch, i18n]);

  const canNavCompany = isRouteSupportedBySite(manifest, "/company");
  const canNavGoods = isRouteSupportedBySite(manifest, "/goods");

  return (
    <div className="v2-mil-tactics-stack">
      {/* Section 1: Defense Industry Companies & Prestige Military Goods */}
      <section className="v2-mil-section">
        <h2>{t("board.military.p2.general.defenseTitle", "Defense Industry Companies & Prestige Military Goods")}</h2>
        <p className="v2-muted" style={{ margin: 0, fontSize: "13.5px", lineHeight: 1.6 }}>
          {t(
            "board.military.p2.general.prestigeRule",
            "Prestige goods supplied to armed forces scale linearly from 0% to 100% input share: Army gains up to +{aOff}% Offense, +{aDef}% Defense, +{aMor}% Morale Recovery; Navy gains up to +{nHull}% Hull Damage, +{nCrew}% Crew Damage, +{nArm}% Armor.",
            {
              aOff: Math.round(defs.prestigeArmyOffenseMult * 100),
              aDef: Math.round(defs.prestigeArmyDefenseMult * 100),
              aMor: Math.round(defs.prestigeArmyMoraleRecoveryMult * 100),
              nHull: Math.round(defs.prestigeNavyHullDamageMult * 100),
              nCrew: Math.round(defs.prestigeNavyCrewDamageMult * 100),
              nArm: Math.round(defs.prestigeNavyArmorMult * 100),
            },
          )}
        </p>

        <div className="v2-mil-general-top-split">
          <div className="v2-mil-slot-card">
            <strong>
              {t("board.military.p2.general.prestigeGoodsLabel", "Prestige Military Goods")} (
              <span className="v2-num">{defensePrestigeGoods.length}</span>)
            </strong>
            <div className="v2-pill-flow">
              {defensePrestigeGoods.map((pg) => {
                const label = entityText(i18n, pg, "name", pg.key);
                const baseGood = pg.base_good_key || "";
                const target = baseGood ? `/goods/${encodeURIComponent(baseGood)}` : "";
                return (
                  <EntityPill
                    key={pg.key}
                    colorGroup={3}
                    iconSrc={
                      typeof pg.icon === "object" && pg.icon?.site_path
                        ? assetUrl(pg.icon.site_path)
                        : baseGood
                          ? assetUrl(`assets/goods/${encodeURIComponent(baseGood)}.webp`)
                          : undefined
                    }
                    label={label}
                    interactive={Boolean(canNavGoods && target)}
                    href={canNavGoods && target ? buildHref(target) : undefined}
                    onClick={
                      canNavGoods && target
                        ? () => navigate(target)
                        : undefined
                    }
                  />
                );
              })}
            </div>
          </div>

          <div className="v2-mil-slot-card">
            <strong>
              {t("board.military.p2.general.defenseCompaniesLabel", "Defense Industry Companies")} (
              <span className="v2-num">{defenseCompanies.length}</span>)
            </strong>
            <div className="v2-pill-flow">
              {defenseCompanies.map((c) => {
                const label = entityText(i18n, c, "name", c.key);
                const target = `/company/${encodeURIComponent(c.key)}`;
                return (
                  <EntityPill
                    key={c.key}
                    colorGroup={3}
                    iconSrc={
                      typeof c.icon === "object" && c.icon?.site_path
                        ? assetUrl(c.icon.site_path)
                        : undefined
                    }
                    label={label}
                    interactive={canNavCompany}
                    href={canNavCompany ? buildHref(target) : undefined}
                    onClick={canNavCompany ? () => navigate(target) : undefined}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: 5-Tier Veterancy & Upgrade Dilution Rules */}
      <section className="v2-mil-section">
        <h2>{t("board.military.p2.general.vetTitle", "5-Tier Army & Navy Veterancy & Upgrade Dilution Rules")}</h2>
        <div className="v2-mil-alert is-warn" style={{ marginBottom: 4 }}>
          <LucideIcon name="info" size={16} />
          <div>
            <strong>{t("board.military.p2.general.dilutionTitle", "Upgrade Pace, Readjustment & Crew Experience Decay")}</strong>
            <p>
              {t(
                "board.military.p2.general.dilutionDesc",
                "Mobilized armies upgrade up to {armyUp}% of battalions/week (fleets {navyUp}%/week). Re-equipping/replacements dilute battalion experience proportionally and trigger PM readjustment (-80% major / -20% minor). Ship crews decay by {decay}%/week (min -{minDec}) when idle off-mission (max cap {cap} XP).",
                {
                  armyUp: Math.round(defs.weeklyMaxUnitUpgradesArmy * 100),
                  navyUp: Math.round(defs.weeklyMaxUnitUpgradesFleet * 100),
                  decay: Math.round(defs.shipVeterancyDecayRate * 100),
                  minDec: defs.shipVeterancyMinDecay,
                  cap: defs.shipMaxVeterancyExp,
                },
              )}
            </p>
          </div>
        </div>

        {/* Compact 3-Control Veterancy Dilution & Idle Decay Mini-Calculator */}
        <div className="v2-mil-dilution-bar">
          <div className="v2-mil-dilution-controls">
            <div className="v2-mil-param-block">
              <span className="v2-mil-param-label">
                {t("board.military.p2.general.simTitle", "Veterancy Dilution & Idle Decay Calculator")}
              </span>
              <div className="v2-mil-segmented" role="group">
                <button
                  type="button"
                  className={`v2-mil-seg-btn ${dilBranch === "army" ? "is-active" : ""}`}
                  aria-pressed={dilBranch === "army"}
                  onClick={() => {
                    setDilBranch("army");
                    setDilCurrentXp((v) => Math.min(800, v));
                  }}
                >
                  {t("board.military.branch.army", "Army")}
                </button>
                <button
                  type="button"
                  className={`v2-mil-seg-btn ${dilBranch === "navy" ? "is-active" : ""}`}
                  aria-pressed={dilBranch === "navy"}
                  onClick={() => setDilBranch("navy")}
                >
                  {t("board.military.branch.navy", "Navy")}
                </button>
              </div>
            </div>

            <div className="v2-mil-param-block">
              <div className="v2-mil-slider-head">
                <span className="v2-mil-param-label">
                  {t("board.military.p2.general.simCurrentXp", "Current XP")}
                </span>
                <strong className="v2-num">
                  {formatNumber(dilution.beforeExp, locale, 0)} / {dilution.maxExp} (Lv.{dilution.beforeLevel})
                </strong>
              </div>
              <input
                type="range"
                min={0}
                max={dilution.maxExp}
                step={25}
                value={dilution.beforeExp}
                onChange={(e) => setDilCurrentXp(Number(e.target.value))}
              />
            </div>

            <div className="v2-mil-param-block">
              <div className="v2-mil-slider-head">
                <span className="v2-mil-param-label">
                  {t("board.military.p2.general.simReplacePct", "Upgrade / Replacement %")}
                </span>
                <strong className="v2-num">{dilReplacePct}%</strong>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={dilReplacePct}
                onChange={(e) => setDilReplacePct(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="v2-mil-dilution-results">
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.general.simAfterXp", "Post-Dilution XP")}</span>
              <strong className="v2-num">{formatNumber(dilution.afterExp, locale, 0)}</strong>
            </div>
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.general.simTierChange", "Tier Shift")}</span>
              <strong className={`v2-num ${dilution.levelDropped > 0 ? "is-bad" : "is-good"}`}>
                {dilution.levelDropped > 0
                  ? t("board.military.p2.general.simTierDrop", "Lv.{from} → Lv.{to} (-{drop} tier)", {
                      from: dilution.beforeLevel,
                      to: dilution.afterLevel,
                      drop: dilution.levelDropped,
                    })
                  : t("board.military.p2.general.simTierKeep", "Keeps Lv.{lv}", {
                      lv: dilution.afterLevel,
                    })}
              </strong>
            </div>
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.general.simUpgradeTime", "Mobilized Upgrade Time")}</span>
              <strong className="v2-num">
                {t("board.military.p2.general.simWeeksUnit", "{w} wks", { w: dilution.upgradeWeeks })}
              </strong>
            </div>
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.general.simNavyDecay", "Idle XP Decay")}</span>
              <strong className="v2-num">
                {dilBranch === "army"
                  ? t("board.military.p2.general.simArmyNoDecay", "No idle decay (Army)")
                  : dilution.navyIdleDecayWeeksToDrop !== null
                    ? t("board.military.p2.general.simWeeksUnit", "{w} wks", {
                        w: dilution.navyIdleDecayWeeksToDrop,
                      })
                    : t("board.military.p2.general.simAtBaseTier", "Already at Lv.0")}
              </strong>
            </div>
          </div>
        </div>

        <div className="v2-mil-general-split">
          <div className="v2-mil-table-scroll">
            <h3 style={{ margin: "0 0 8px", fontSize: "15px" }}>
              {t("board.military.p2.general.armyVetTable", "Army Unit Experience Levels")}
            </h3>
            <table className="v2-mil-data-table">
              <thead>
                <tr>
                  <th>{t("board.military.p2.general.colTier", "Tier")}</th>
                  <th className="is-num">{t("board.military.p2.general.colXpNeed", "Step XP")}</th>
                  <th>{t("board.military.p2.tactics.colModifiers", "Modifiers")}</th>
                </tr>
              </thead>
              <tbody>
                {landVetLevels.map((lv) => (
                  <tr key={lv.key}>
                    <td className="v2-mil-nowrap-cell">
                      <strong className="v2-num">Lv.{lv.level}</strong> {getMilitaryDisplayName(lv, i18n)}
                    </td>
                    <td className="is-num v2-num">{formatNumber(lv.needed_experience, locale, 0)}</td>
                    <td>
                      {lv.unit_modifiers?.length ? (
                        <div className="v2-mil-stats-row">
                          {lv.unit_modifiers.map((m, idx) => (
                            <span key={`${m.key}:${idx}`} className="v2-mil-stat-chip">
                              <span>{entityText(i18n, m, "name", m.key)}</span>
                              <strong className={`v2-mil-val ${getMilitaryPolarityClass(m)}`}>
                                {formatMilitaryModifierValue(m, locale)}
                              </strong>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="v2-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="v2-mil-table-scroll">
            <h3 style={{ margin: "0 0 8px", fontSize: "15px" }}>
              {t("board.military.p2.general.navyVetTable", "Naval Ship Veterancy Levels")}
            </h3>
            <table className="v2-mil-data-table">
              <thead>
                <tr>
                  <th>{t("board.military.p2.general.colTier", "Tier")}</th>
                  <th className="is-num">{t("board.military.p2.general.colXpThreshold", "XP Threshold")}</th>
                  <th>{t("board.military.p2.tactics.colModifiers", "Modifiers")}</th>
                </tr>
              </thead>
              <tbody>
                {shipVetLevels.map((lv) => (
                  <tr key={lv.key}>
                    <td className="v2-mil-nowrap-cell">
                      <strong className="v2-num">Lv.{lv.level}</strong> {getMilitaryDisplayName(lv, i18n)}
                    </td>
                    <td className="is-num v2-num">{formatNumber(lv.experience_threshold, locale, 0)}</td>
                    <td>
                      {lv.modifiers?.length ? (
                        <div className="v2-mil-stats-row">
                          {lv.modifiers.map((m, idx) => (
                            <span key={`${m.key}:${idx}`} className="v2-mil-stat-chip">
                              <span>{entityText(i18n, m, "name", m.key)}</span>
                              <strong className={`v2-mil-val ${getMilitaryPolarityClass(m)}`}>
                                {formatMilitaryModifierValue(m, locale)}
                              </strong>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="v2-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Section 3: Commander Ranks (6 tiers) */}
      <section className="v2-mil-section">
        <h2>{t("board.military.p2.general.ranksTitle", "Commander Ranks Reference")}</h2>
        <div className="v2-mil-table-scroll">
          <table className="v2-mil-data-table">
            <thead>
              <tr>
                <th>{t("board.military.p2.general.colRank", "Rank")}</th>
                <th>{t("board.military.p2.general.colGenTitle", "General / Admiral")}</th>
                <th className="is-num">{t("board.military.p2.general.colArmyCap", "Army Limit")}</th>
                <th className="is-num">{t("board.military.p2.general.colNavyCap", "Fleet Limit")}</th>
                <th className="is-num">{t("board.military.p2.general.colSeaRegions", "Sea Regions")}</th>
                <th className="is-num">{t("board.military.p2.general.colBur", "Bureaucracy")}</th>
              </tr>
            </thead>
            <tbody>
              {ranks.map((r) => {
                const armyCap = r.general_modifiers?.find((m) => m.key === "character_command_limit_add")?.value ?? 0;
                const navyCap = r.admiral_modifiers?.find((m) => m.key === "character_command_limit_add")?.value ?? 0;
                const seaReg = r.admiral_modifiers?.find((m) => m.key === "character_naval_mission_area_add")?.value ?? 0;
                const bur = r.country_modifiers?.find((m) => m.key === "country_bureaucracy_add")?.value ?? 0;
                const genTitle = entityText(i18n, r, "titleGeneral", r.title_general_en || r.key);
                const admTitle = entityText(i18n, r, "titleAdmiral", r.title_admiral_en || r.key);
                return (
                  <tr key={r.key}>
                    <td className="v2-num v2-mil-nowrap-cell">
                      <strong>
                        {r.key === "commander_rank_ruler"
                          ? t("board.military.p2.general.rankRuler", "Ruler")
                          : `#${r.rank_value}`}
                      </strong>
                    </td>
                    <td>
                      {genTitle}
                      {admTitle && admTitle !== genTitle ? ` / ${admTitle}` : ""}
                    </td>
                    <td className="is-num v2-num">+{formatNumber(Number(armyCap), locale, 0)}</td>
                    <td className="is-num v2-num">+{formatNumber(Number(navyCap), locale, 0)}</td>
                    <td className="is-num v2-num">+{formatNumber(Number(seaReg), locale, 0)}</td>
                    <td className="is-num v2-num">{formatNumber(Number(bur), locale, 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 4: Military Commander Traits Quick Reference */}
      <section className="v2-mil-section">
        <div className="v2-mil-section-head">
          <h2>
            {t("board.military.p2.general.traitsTitle", "Military Commander Traits Quick Reference")} (
            <span className="v2-num">{militaryTraits.length}</span>)
          </h2>
          <div className="v2-mil-composer-toolbar">
            <div className="v2-mil-segmented" role="group">
              {(
                [
                  ["all", t("board.military.p2.general.filterAll", "All")],
                  ["army", t("board.military.branch.army", "Army")],
                  ["navy", t("board.military.branch.navy", "Navy")],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`v2-mil-seg-btn ${traitFilter === val ? "is-active" : ""}`}
                  aria-pressed={traitFilter === val}
                  onClick={() => setTraitFilter(val)}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="v2-mil-search-box" style={{ minWidth: 200 }}>
              <LucideIcon name="search" size={14} />
              <input
                type="search"
                value={traitSearch}
                placeholder={t("board.military.p2.general.searchTraits", "Filter traits…")}
                onChange={(e) => setTraitSearch(e.target.value)}
              />
            </label>
          </div>
        </div>

        <div className="v2-mil-fort-grid">
          {militaryTraits.map((tr) => (
            <div key={tr.key} className="v2-mil-slot-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <strong>{entityText(i18n, tr, "name", tr.key)}</strong>
                {tr.possible_raw ? (
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={() => setSelectedTrait(tr)}
                  >
                    <LucideIcon name="code-xml" size={13} />
                  </button>
                ) : null}
              </div>
              <div className="v2-mil-stats-row">
                {(tr.modifiers?.command || tr.modifiers?.command_modifier || []).map((m, idx) => (
                  <span key={`${m.key}:${idx}`} className="v2-mil-stat-chip">
                    <span>{entityText(i18n, m, "name", m.key)}</span>
                    <strong className={`v2-mil-val ${m.polarity === "good" ? "is-good" : m.polarity === "bad" ? "is-bad" : ""}`}>
                      {m.percent
                        ? `${Number(m.value || 0) > 0 ? "+" : ""}${formatNumber(Number(m.value || 0) * 100, locale, 0)}%`
                        : `${Number(m.value || 0) > 0 ? "+" : ""}${formatNumber(Number(m.value || 0), locale, 2)}`}
                    </strong>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <WideDialog
        open={Boolean(selectedTrait)}
        onClose={() => setSelectedTrait(null)}
        title={selectedTrait ? entityText(i18n, selectedTrait, "name", selectedTrait.key) : ""}
      >
        {selectedTrait?.possible_raw ? (
          <PdxScriptCard
            defaultOpen={true}
            sections={[
              {
                key: selectedTrait.key,
                title: t("board.military.p2.tactics.scriptTrigger", "Script Trigger"),
                raw: selectedTrait.possible_raw,
                scope: "character",
                mode: "trigger",
              },
            ]}
          />
        ) : null}
      </WideDialog>
    </div>
  );
}
