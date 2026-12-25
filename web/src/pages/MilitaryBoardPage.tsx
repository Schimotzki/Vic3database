import { isChineseLocale } from "@/core/locales-config";
import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard, type ScriptSectionInput } from "@/components/PdxScriptCard";

const NavyComposerPanel = lazy(() =>
  import("@/components/military/NavyComposerPanel").then((m) => ({ default: m.NavyComposerPanel })),
);
const ArmyComposerPanel = lazy(() =>
  import("@/components/military/ArmyComposerPanel").then((m) => ({ default: m.ArmyComposerPanel })),
);
const MilitaryTacticsPanel = lazy(() =>
  import("@/components/military/MilitaryTacticsPanel").then((m) => ({ default: m.MilitaryTacticsPanel })),
);
const MilitaryGeneralPanel = lazy(() =>
  import("@/components/military/MilitaryGeneralPanel").then((m) => ({ default: m.MilitaryGeneralPanel })),
);
import { useApp } from "@/core/app-context";
import {
  MILITARY_CULTURE_GRAPHICS_OPTIONS,
  MILITARY_SHIP_CORE_SLOTS,
  MILITARY_SHIP_CORE_STAT_ORDER,
  MILITARY_SHIP_SECONDARY_STAT_ORDER,
  computeShipEffectiveStats,
  createDefaultShipConfig,
  formatMilitaryAbsoluteValue,
  formatMilitaryModifierValue,
  getCombatUnitImageUrl,
  getMilitaryDescription,
  getMilitaryDisplayName,
  getMilitaryPolarityClass,
  getMilitaryStatIconUrl,
  getMilitaryTechLabel,
  getMobilizationIconUrl,
  getShipDefaultSlots,
  getShipImageUrl,
  isShipConfigDefault,
  matchesMilitarySearch,
  parseMilitaryRoute,
  parseMobilizationPenalties,
  parseShipConfigFromQuery,
  serializeShipConfigToQuery,
  summarizeMobilizationPenalty,
  type ShipConfigState,
} from "@/core/domain/military-engine";
import { assetUrl, entityText, formatNumber, tLocale, pickBilingualText } from "@/core/i18n";
import { resolveTechnologyIconUrl } from "@/core/domain/technology-engine";
import { isRouteSupportedBySite, siteDisplayTitle } from "@/core/site-manifest";
import type {
  CombatUnitTypeRecord,
  GoodRecord,
  MilitaryModifierEntry,
  MilitaryTechRef,
  MobilizationOptionRecord,
  ShipTypeRecord,
  TechnologyRecord,
} from "@/core/types";
import "@/styles/military-board.css";

function StatIcon({ statKey, title }: { statKey: string; title?: string }) {
  const src = getMilitaryStatIconUrl(statKey);
  if (!src) return null;
  return (
    <img
      className="v2-mil-stat-icon"
      src={src}
      alt=""
      aria-hidden="true"
      title={title}
      onError={(e) => {
        e.currentTarget.style.display = "none";
      }}
    />
  );
}

export function MilitaryBoardPage() {
  const { route, manifest, locale, version, dataset, i18n, ensureChunks, navigate, switchVersion, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);

  const parsed = useMemo(() => {
    const base = parseMilitaryRoute(route.routePath);
    if (base.branch === "army" && base.topic === "units" && !base.selectedKey && route.query.get("terrain")) {
      return { ...base, topic: "tactics" as const };
    }
    return base;
  }, [route.routePath, route.query]);
  const focusModKey = route.query.get("focus") || "";

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [cultureGraphics, setCultureGraphics] = useState("default");
  const [shipConfigs, setShipConfigs] = useState<Record<string, ShipConfigState>>({});
  const [copiedShipLink, setCopiedShipLink] = useState(false);

  useEffect(() => {
    setSearch("");
  }, [route.siteId, parsed.branch, parsed.topic]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    ensureChunks(["military", "technology", "goods"])
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ensureChunks, route.siteId, route.versionParam, dataset?.index]);

  const combatUnitGroups = dataset?.combatUnitGroups || [];
  const combatUnitTypes = dataset?.combatUnitTypes || [];
  const shipGroups = dataset?.shipGroups || [];
  const shipTypes = dataset?.shipTypes || [];
  const shipModificationSlots = dataset?.shipModificationSlots || [];
  const shipModifications = dataset?.shipModifications || [];
  const mobilizationOptionGroups = dataset?.mobilizationOptionGroups || [];
  const mobilizationOptions = dataset?.mobilizationOptions || [];

  const byUnitGroup = useMemo(
    () => new Map(combatUnitGroups.map((g) => [g.key, g])),
    [combatUnitGroups],
  );
  const byUnit = useMemo(
    () => new Map(combatUnitTypes.map((u) => [u.key, u])),
    [combatUnitTypes],
  );
  const byShipGroup = useMemo(
    () => new Map(shipGroups.map((g) => [g.key, g])),
    [shipGroups],
  );
  const byShip = useMemo(
    () => new Map(shipTypes.map((s) => [s.key, s])),
    [shipTypes],
  );
  const byShipSlot = useMemo(
    () => new Map(shipModificationSlots.map((s) => [s.key, s])),
    [shipModificationSlots],
  );
  const byShipMod = useMemo(
    () => new Map(shipModifications.map((m) => [m.key, m])),
    [shipModifications],
  );
  const byMobGroup = useMemo(
    () => new Map(mobilizationOptionGroups.map((g) => [g.key, g])),
    [mobilizationOptionGroups],
  );
  const byMob = useMemo(
    () => new Map(mobilizationOptions.map((o) => [o.key, o])),
    [mobilizationOptions],
  );
  const byTech = useMemo<ReadonlyMap<string, TechnologyRecord>>(
    () => new Map((dataset?.technologies || []).map((tc) => [tc.key, tc])),
    [dataset?.technologies],
  );
  const byGood = useMemo<ReadonlyMap<string, GoodRecord>>(
    () => new Map((dataset?.goods || []).map((g) => [g.key, g])),
    [dataset?.goods],
  );

  const canNavGoods = isRouteSupportedBySite(manifest, "/goods");
  const canNavTech = isRouteSupportedBySite(manifest, "/technology");

  const selectedUnit = parsed.branch === "army" && parsed.topic === "units" && parsed.selectedKey
    ? byUnit.get(parsed.selectedKey) || null
    : null;
  const selectedMob = parsed.branch === "army" && parsed.topic === "mobilization" && parsed.selectedKey
    ? byMob.get(parsed.selectedKey) || null
    : null;
  const selectedShip = parsed.branch === "navy" && parsed.topic === "ships" && parsed.selectedKey
    ? byShip.get(parsed.selectedKey) || null
    : null;

  // Hydrate shared ship loadout from URL query (?slots=...&util=... or ?bare=1)
  useEffect(() => {
    if (!selectedShip) return;
    const fromUrl = parseShipConfigFromQuery(selectedShip, route.query);
    if (!fromUrl) return;
    setShipConfigs((prev) => ({ ...prev, [selectedShip.key]: fromUrl }));
  }, [selectedShip, route.query]);

  // Document title per AGENTS.md 3.4 sub-board title spec
  useEffect(() => {
    const siteTitle = siteDisplayTitle(manifest, locale);
    if (selectedUnit) {
      document.title = `${getMilitaryDisplayName(selectedUnit, i18n)} - ${siteTitle}`;
    } else if (selectedMob) {
      document.title = `${getMilitaryDisplayName(selectedMob, i18n)} - ${siteTitle}`;
    } else if (selectedShip) {
      document.title = `${getMilitaryDisplayName(selectedShip, i18n)} - ${siteTitle}`;
    } else if (parsed.branch === "general") {
      document.title = `${t("board.military.branch.general", "General Military")} - ${siteTitle}`;
    } else if (parsed.branch === "army" && parsed.topic === "composer") {
      document.title = `${t("board.military.p2.topic.armyComposer", "Army Composer")} - ${siteTitle}`;
    } else if (parsed.branch === "navy" && parsed.topic === "composer") {
      document.title = `${t("board.military.p2.topic.navyComposer", "Fleet Composer")} - ${siteTitle}`;
    } else if (parsed.topic === "tactics") {
      document.title = `${t("board.military.p2.topic.tactics", "Orders & Battle Conditions")} - ${siteTitle}`;
    } else if (parsed.topic === "mobilization") {
      document.title = `${t("board.military.topic.mobilization", "Army Mobilization")} - ${siteTitle}`;
    } else if (parsed.topic === "ships") {
      document.title = `${t("board.military.topic.ships", "Naval Ship Types")} - ${siteTitle}`;
    } else if (parsed.topic === "modifications") {
      document.title = `${t("board.military.topic.modifications", "Ship Modifications")} - ${siteTitle}`;
    } else {
      document.title = `${t("board.military.topic.units", "Army Combat Units")} - ${siteTitle}`;
    }
  }, [manifest, locale, selectedUnit, selectedMob, selectedShip, parsed.branch, parsed.topic, i18n, isEn, t]);

  const utilityMods = useMemo(
    () => shipModifications.filter((m) => m.is_utility),
    [shipModifications],
  );

  const isFullMilitaryReady = Boolean(
    combatUnitGroups.length || shipGroups.length || mobilizationOptionGroups.length || shipModifications.length,
  );

  const getShipConfig = (ship: ShipTypeRecord): ShipConfigState => {
    return shipConfigs[ship.key] || createDefaultShipConfig(ship);
  };

  const updateShipSlot = (ship: ShipTypeRecord, slotKey: string, modKey: string) => {
    setShipConfigs((prev) => {
      const cur = prev[ship.key] || createDefaultShipConfig(ship);
      const nextSlots = { ...cur.slots };
      if (nextSlots[slotKey] === modKey) delete nextSlots[slotKey];
      else nextSlots[slotKey] = modKey;
      return { ...prev, [ship.key]: { ...cur, slots: nextSlots } };
    });
  };

  const toggleShipUtility = (ship: ShipTypeRecord, modKey: string) => {
    const limit = Math.max(0, Number(ship.utility_slot_count || 0));
    if (limit === 0) return;
    setShipConfigs((prev) => {
      const cur = prev[ship.key] || createDefaultShipConfig(ship);
      const nextUtils = [...cur.utilities];
      const idx = nextUtils.indexOf(modKey);
      if (idx >= 0) {
        nextUtils.splice(idx, 1);
      } else {
        if (nextUtils.length >= limit) nextUtils.shift();
        nextUtils.push(modKey);
      }
      return { ...prev, [ship.key]: { ...cur, utilities: nextUtils } };
    });
  };

  const renderTechPills = (
    refs?: Array<MilitaryTechRef | string>,
    options?: { interactive?: boolean; stopPropagation?: boolean },
  ) => {
    const valid = (refs || []).filter(Boolean);
    if (valid.length === 0) {
      return (
        <span className="v2-tag">{t("board.military.baseUnlock", "Base")}</span>
      );
    }
    const allowNav = options?.interactive !== false;
    const stopProp = Boolean(options?.stopPropagation);
    return valid.map((ref) => {
      const info = getMilitaryTechLabel(ref, byTech, i18n);
      const techRec = byTech.get(info.key);
      const iconSrc = resolveTechnologyIconUrl(techRec?.icon, info.key, route.siteId);
      const targetPath = info.key ? `/technology/${encodeURIComponent(info.key)}` : "";
      const interactive = Boolean(allowNav && canNavTech && targetPath);
      return (
        <EntityPill
          key={info.key}
          colorGroup={7}
          iconSrc={iconSrc || undefined}
          label={info.label}
          interactive={interactive}
          href={interactive ? buildHref(targetPath) : undefined}
          onClick={
            interactive
              ? (e) => {
                  if (stopProp) e.stopPropagation();
                  navigate(targetPath);
                }
              : undefined
          }
          tooltipTitle={info.label}
          tooltipContent={
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {techRec?.era ? (
                <span className="v2-muted" style={{ fontSize: 12 }}>
                  {techRec.era.replace(/^era_/, tLocale(locale, "v2.ui.d8333d8d", "Era "))}
                </span>
              ) : null}
              <code className="v2-mono">{info.key}</code>
            </div>
          }
        />
      );
    });
  };

  const renderGoodChip = (entry: MilitaryModifierEntry, delta = 0) => {
    const goodKey = entry.good_key || "";
    const good = byGood.get(goodKey);
    const label = good ? entityText(i18n, good, "name", goodKey) : entityText(i18n, entry, "name", goodKey || entry.key);
    const qty = entry.is_percent
      ? formatMilitaryModifierValue(entry, locale)
      : formatNumber(Number(entry.value ?? 0), locale, 2);
    const hasDelta = Math.abs(delta) > 1e-9;
    const deltaStr = hasDelta ? `${delta > 0 ? "+" : ""}${formatNumber(delta, locale, 2)}` : "";
    const iconUrl = goodKey ? `/assets/goods/${encodeURIComponent(goodKey)}.webp` : "";
    const inner = (
      <>
        {iconUrl ? (
          <img
            src={iconUrl}
            alt=""
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        ) : null}
        <strong>{qty}</strong>
        {deltaStr ? (
          <small className={`v2-mil-val ${delta > 0 ? "is-bad" : "is-good"}`}>({deltaStr})</small>
        ) : null}
      </>
    );
    const title = `${label} ${qty}${deltaStr ? ` (${deltaStr})` : ""}`;
    if (canNavGoods && good) {
      const target = `/goods/${encodeURIComponent(goodKey)}`;
      return (
        <a
          key={`${entry.key}:${goodKey}`}
          href={buildHref(target)}
          className="v2-mil-good-chip"
          title={title}
          onClick={(e) => {
            e.stopPropagation();
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            navigate(target);
          }}
        >
          {inner}
        </a>
      );
    }
    return (
      <span key={`${entry.key}:${goodKey}`} className="v2-mil-good-chip" title={title}>
        {inner}
      </span>
    );
  };

  const renderModList = (mods?: MilitaryModifierEntry[], emptyText = "") => {
    const list = (mods || []).filter(Boolean);
    if (list.length === 0) {
      return emptyText ? <p className="v2-muted" style={{ margin: 0, fontSize: "13.5px" }}>{emptyText}</p> : null;
    }
    return (
      <div className="v2-mil-mod-list">
        {list.map((mod, idx) => (
          <div key={`${mod.key}:${idx}`} className="v2-mil-mod-row">
            <span className="v2-mil-mod-label">
              <StatIcon statKey={mod.key} />
              <span>{entityText(i18n, mod, "name", mod.key)}</span>
            </span>
            <strong className={`v2-mil-val ${getMilitaryPolarityClass(mod)}`}>
              {formatMilitaryModifierValue(mod, locale)}
            </strong>
          </div>
        ))}
      </div>
    );
  };

  const renderUnitDetail = (unit: CombatUnitTypeRecord) => {
    const group = byUnitGroup.get(unit.group);
    const groupUnits = combatUnitTypes
      .filter((u) => u.group === unit.group)
      .sort((a, b) => Number(a.tier_order || 99) - Number(b.tier_order || 99));
    const desc = getMilitaryDescription(unit, i18n);

    return (
      <article className="v2-mil-detail">
        <div className="v2-mil-detail-nav">
          <button type="button" className="v2-btn is-sm" onClick={() => navigate("/military/army/units")}>
            <LucideIcon name="arrow-left" size={14} />
            <span>{t("board.military.backToList", "Back to List")}</span>
          </button>
          <span className="v2-muted" style={{ fontSize: "14px" }}>
            {t("board.military.branch.army", "Army")} / {getMilitaryDisplayName(unit, i18n)}
          </span>
        </div>

        <header className="v2-mil-hero">
          <div className="v2-mil-hero-left">
            <div className="v2-mil-unit-visual">
              <img
                src={getCombatUnitImageUrl(unit, cultureGraphics)}
                alt=""
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
            </div>
            <div className="v2-mil-hero-title-group">
              <h1>{getMilitaryDisplayName(unit, i18n)}</h1>
              <div className="v2-mil-hero-meta">
                <span className="v2-mil-meta-chip">
                  <code className="v2-mono">{unit.key}</code>
                </span>
                {group ? <span className="v2-mil-meta-chip">{getMilitaryDisplayName(group, i18n)}</span> : null}
                <span className="v2-mil-meta-chip v2-num">
                  <StatIcon statKey="max_manpower" />
                  <span>
                    {t("board.military.field.manpower", "Max Manpower")}{" "}
                    {formatNumber(unit.max_manpower ?? 1000, locale, 0)}
                  </span>
                </span>
                <span className="v2-mil-meta-chip v2-num">
                  <StatIcon statKey="supply_capacity" />
                  <span>
                    {t("board.military.field.supplyCapacity", "Supply Capacity")}{" "}
                    {formatNumber(unit.supply_capacity ?? 0, locale, 0)}
                  </span>
                </span>
                {unit.conscript_peasant_levies ? (
                  <span className="v2-mil-meta-chip">
                    {t("board.military.field.conscriptPeasant", "Peasant Levies")}
                  </span>
                ) : null}
              </div>
              <div className="v2-pill-flow">{renderTechPills(unit.unlocking_technologies)}</div>
            </div>
          </div>
        </header>

        {desc ? (
          <section className="v2-mil-section">
            <p style={{ margin: 0, lineHeight: 1.65 }}>{desc}</p>
          </section>
        ) : null}

        <section className="v2-mil-section">
          <h2>{t("board.military.section.battleModifiers", "Combat Stats")}</h2>
          {renderModList(unit.battle_modifiers, t("board.military.none", "None"))}
        </section>

        {unit.formation_modifiers?.length ? (
          <section className="v2-mil-section">
            <h2>{t("board.military.section.formationModifiers", "Formation Modifiers")}</h2>
            {renderModList(unit.formation_modifiers)}
          </section>
        ) : null}

        <section className="v2-mil-section">
          <h2>{t("board.military.section.upkeep", "Upkeep & Mobilization Goods")}</h2>
          {unit.upkeep_modifiers?.length ? (
            <div className="v2-mil-goods-row">{unit.upkeep_modifiers.map((g) => renderGoodChip(g))}</div>
          ) : (
            <p className="v2-muted" style={{ margin: 0 }}>
              {t("board.military.noUpkeep", "No mobilization upkeep")}
            </p>
          )}
        </section>

        {groupUnits.length > 1 ? (
          <section className="v2-mil-section">
            <h2>{t("board.military.section.groupComparison", "Same-Group Comparison")}</h2>
            <div className="v2-mil-table-wrap">
              <table className="v2-mil-table">
                <thead>
                  <tr>
                    <th>{t("board.military.col.unit", "Unit")}</th>
                    <th>{t("board.military.col.tech", "Unlock Tech")}</th>
                    <th className="is-num">{t("board.military.stat.offense", "Offense")}</th>
                    <th className="is-num">{t("board.military.stat.defense", "Defense")}</th>
                    <th className="is-num">{t("board.military.col.moraleLoss", "Morale Loss")}</th>
                    <th>{t("board.military.col.upkeep", "Upkeep")}</th>
                  </tr>
                </thead>
                <tbody>
                  {groupUnits.map((row) => {
                    const isCurrent = row.key === unit.key;
                    const off = (row.battle_modifiers || []).find((m) => m.key === "unit_offense_add");
                    const def = (row.battle_modifiers || []).find((m) => m.key === "unit_defense_add");
                    const morale = (row.battle_modifiers || []).find((m) => m.key === "unit_morale_loss_add");
                    return (
                      <tr
                        key={row.key}
                        className={isCurrent ? "is-current" : "is-clickable"}
                        onClick={() => {
                          if (!isCurrent) navigate(`/military/army/units/${encodeURIComponent(row.key)}`);
                        }}
                      >
                        <td>
                          <strong>{getMilitaryDisplayName(row, i18n)}</strong>
                        </td>
                        <td>
                          <div className="v2-pill-flow">
                            {renderTechPills(row.unlocking_technologies?.slice(0, 1), {
                              stopPropagation: true,
                            })}
                          </div>
                        </td>
                        <td className="is-num">
                          <strong>{formatNumber(Number(off?.value ?? 0), locale, 0)}</strong>
                        </td>
                        <td className="is-num">
                          <strong>{formatNumber(Number(def?.value ?? 0), locale, 0)}</strong>
                        </td>
                        <td className="is-num">{formatNumber(Number(morale?.value ?? 0), locale, 0)}</td>
                        <td>
                          {row.upkeep_modifiers?.length ? (
                            <div className="v2-mil-goods-row">
                              {row.upkeep_modifiers.map((g) => renderGoodChip(g))}
                            </div>
                          ) : (
                            <span className="v2-muted">{t("board.military.none", "None")}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {unit.source_file ? (
          <section className="v2-mil-section">
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, fontSize: "13px" }}>
              <span className="v2-muted">{t("board.military.sourceFile", "Source File")}</span>
              <code className="v2-mono">{unit.source_file}</code>
            </div>
          </section>
        ) : null}
      </article>
    );
  };

  const renderMobDetail = (opt: MobilizationOptionRecord) => {
    const group = byMobGroup.get(opt.group);
    const desc = getMilitaryDescription(opt, i18n);
    const penalties = parseMobilizationPenalties(opt);
    const penaltySummary = summarizeMobilizationPenalty(opt, locale);
    const condSections: ScriptSectionInput[] = opt.possible_raw?.trim()
      ? [
          {
            key: "possible",
            title: t("board.military.condPossible", "Possible Conditions"),
            raw: opt.possible_raw,
            scope: "country",
            mode: "trigger",
          },
        ]
      : [];

    return (
      <article className="v2-mil-detail">
        <div className="v2-mil-detail-nav">
          <button type="button" className="v2-btn is-sm" onClick={() => navigate("/military/army/mobilization")}>
            <LucideIcon name="arrow-left" size={14} />
            <span>{t("board.military.backToList", "Back to List")}</span>
          </button>
          <span className="v2-muted" style={{ fontSize: "14px" }}>
            {t("board.military.topic.mobilization", "Army Mobilization")} /{" "}
            {getMilitaryDisplayName(opt, i18n)}
          </span>
        </div>

        <header className="v2-mil-hero">
          <div className="v2-mil-hero-left">
            <div className="v2-mil-mob-icon">
              <img
                src={getMobilizationIconUrl(opt)}
                alt=""
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
            </div>
            <div className="v2-mil-hero-title-group">
              <h1>{getMilitaryDisplayName(opt, i18n)}</h1>
              <div className="v2-mil-hero-meta">
                <span className="v2-mil-meta-chip">
                  <code className="v2-mono">{opt.key}</code>
                </span>
                {group ? <span className="v2-mil-meta-chip">{getMilitaryDisplayName(group, i18n)}</span> : null}
                {opt.can_be_turned_off === false ? (
                  <span className="v2-mil-meta-chip">
                    {t("board.military.field.cannotTurnOff", "Cannot Turn Off")}
                  </span>
                ) : null}
                {penaltySummary && !penaltySummary.locked ? (
                  <span className="v2-mil-penalty-tag">{penaltySummary.text}</span>
                ) : null}
                {(opt.unlocking_principles || []).map((pKey) => (
                  <span key={pKey} className="v2-mil-meta-chip">
                    {t("board.military.field.unlockingPrinciples", "Power Bloc Principle")}:{" "}
                    <code className="v2-mono">{pKey}</code>
                  </span>
                ))}
              </div>
              <div className="v2-pill-flow">{renderTechPills(opt.unlocking_technologies)}</div>
            </div>
          </div>
        </header>

        {desc ? (
          <section className="v2-mil-section">
            <p style={{ margin: 0, lineHeight: 1.65 }}>{desc}</p>
          </section>
        ) : null}

        <section className="v2-mil-section">
          <h2>{t("board.military.section.unitModifiers", "Army Modifiers")}</h2>
          {renderModList(opt.unit_modifiers, t("board.military.none", "None"))}
        </section>

        {penalties.length > 0 ? (
          <section className="v2-mil-section">
            <h2>{t("board.military.section.adjustPenalty", "Adjustment Penalties")}</h2>
            <div className="v2-mil-mod-list">
              {penalties.flatMap((entry) =>
                entry.effects.map((eff, idx) => {
                  const timingLabel =
                    entry.timing === "activate_mobilized"
                      ? tLocale(locale, "board.military.penalty.activateMob", "Activate while mobilized")
                      : entry.timing === "deactivate"
                        ? tLocale(locale, "board.military.penalty.deactivate", "On deactivate")
                        : tLocale(locale, "board.military.penalty.deactivateMob", "Deactivate while mobilized");
                  const statLabel =
                    eff.stat === "organization"
                      ? tLocale(locale, "board.military.penalty.organization", "Organization")
                      : tLocale(locale, "board.military.penalty.morale", "Morale");
                  return (
                    <div key={`${entry.timing}:${eff.stat}:${idx}`} className="v2-mil-mod-row">
                      <span>{`${timingLabel} · ${statLabel}`}</span>
                      <strong className={`v2-mil-val ${eff.pct < 0 ? "is-bad" : "is-good"}`}>
                        {eff.pct > 0 ? "+" : ""}
                        {formatNumber(eff.pct, locale, 0)}%
                      </strong>
                    </div>
                  );
                }),
              )}
            </div>
          </section>
        ) : null}

        <section className="v2-mil-section">
          <h2>{t("board.military.section.upkeep", "Upkeep & Mobilization Goods")}</h2>
          {opt.upkeep_modifiers?.length ? (
            <div className="v2-mil-goods-row">{opt.upkeep_modifiers.map((g) => renderGoodChip(g))}</div>
          ) : null}
          {opt.upkeep_modifiers_unscaled?.length ? (
            <div className="v2-mil-goods-row">
              {opt.upkeep_modifiers_unscaled.map((g) => renderGoodChip(g))}
            </div>
          ) : null}
          {!opt.upkeep_modifiers?.length && !opt.upkeep_modifiers_unscaled?.length ? (
            <p className="v2-muted" style={{ margin: 0 }}>{t("board.military.none", "None")}</p>
          ) : null}
        </section>

        {condSections.length > 0 ? (
          <section className="v2-mil-section">
            <h2>{t("board.military.section.conditions", "Activation Conditions")}</h2>
            <PdxScriptCard
              sections={condSections}
              scope="country"
              selfEntityKey={opt.key}
              extraClass="pdx-card-wide-label"
              inline
            />
          </section>
        ) : null}

        {opt.source_file ? (
          <section className="v2-mil-section">
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, fontSize: "13px" }}>
              <span className="v2-muted">{t("board.military.sourceFile", "Source File")}</span>
              <code className="v2-mono">{opt.source_file}</code>
            </div>
          </section>
        ) : null}
      </article>
    );
  };

  const renderShipDetail = (ship: ShipTypeRecord) => {
    const group = byShipGroup.get(ship.ship_group);
    const config = getShipConfig(ship);
    const computed = computeShipEffectiveStats(ship, config, byShipMod);
    const isDefault = isShipConfigDefault(ship, config);
    const desc = getMilitaryDescription(ship, i18n);

    const byStatKey = new Map(computed.effectiveModifiers.map((m) => [m.key, m]));
    const coreStats = MILITARY_SHIP_CORE_STAT_ORDER.map((k) => byStatKey.get(k)).filter(
      (m): m is NonNullable<typeof m> => Boolean(m),
    );
    const coreSet = new Set<string>(MILITARY_SHIP_CORE_STAT_ORDER);
    const secondaryOrdered = MILITARY_SHIP_SECONDARY_STAT_ORDER.map((k) => byStatKey.get(k)).filter(
      (m): m is NonNullable<typeof m> => Boolean(m),
    );
    const secSet = new Set<string>(MILITARY_SHIP_SECONDARY_STAT_ORDER);
    const extraBase = computed.effectiveModifiers.filter((m) => !coreSet.has(m.key) && !secSet.has(m.key));
    const secondaryStats = [...secondaryOrdered, ...extraBase];

    const utilityKeys = [
      ...new Set(
        ["ship_mod_slot_utility_1", "ship_mod_slot_utility_2", "ship_mod_slot_utility_3"].flatMap(
          (slotKey) => ship.modifications?.[slotKey] || [],
        ),
      ),
    ];
    const availableUtilities = utilityKeys
      .map((k) => byShipMod.get(k))
      .filter((m): m is NonNullable<typeof m> => Boolean(m));
    const utilityLimit = Number(ship.utility_slot_count || 0);

    const obsoleteSections: ScriptSectionInput[] = [
      ...(ship.is_obsolete_raw?.trim()
        ? [
            {
              key: "is_obsolete",
              title: t("board.military.condObsolete", "Obsolete Condition"),
              raw: ship.is_obsolete_raw,
              scope: "country",
              mode: "trigger" as const,
            },
          ]
        : []),
      ...(ship.is_very_obsolete_raw?.trim()
        ? [
            {
              key: "is_very_obsolete",
              title: t("board.military.condVeryObsolete", "Very Obsolete Condition"),
              raw: ship.is_very_obsolete_raw,
              scope: "country",
              mode: "trigger" as const,
            },
          ]
        : []),
    ];

    return (
      <article className="v2-mil-detail">
        <div className="v2-mil-detail-nav">
          <button type="button" className="v2-btn is-sm" onClick={() => navigate("/military/navy/ships")}>
            <LucideIcon name="arrow-left" size={14} />
            <span>{t("board.military.backToList", "Back to List")}</span>
          </button>
          <span className="v2-muted" style={{ fontSize: "14px" }}>
            {t("board.military.topic.ships", "Naval Ship Types")} /{" "}
            {getMilitaryDisplayName(ship, i18n)}
          </span>
        </div>

        <div className="v2-mil-ship-workspace">
          {/* Left Column: Hero + Interactive Slot Designer + Secondary Info */}
          <div className="v2-mil-ship-main">
            <header className="v2-mil-hero">
              <div className="v2-mil-hero-left">
                <div className="v2-mil-hero-title-group">
                  <h1>{getMilitaryDisplayName(ship, i18n)}</h1>
                  <div className="v2-mil-hero-meta">
                    <span className="v2-mil-meta-chip">
                      <code className="v2-mono">{ship.key}</code>
                    </span>
                    {group ? <span className="v2-mil-meta-chip">{getMilitaryDisplayName(group, i18n)}</span> : null}
                    {ship.can_be_flagship ? (
                      <span className="v2-mil-meta-chip">
                        <StatIcon statKey="flagship" />
                        <span>{t("board.military.field.flagship", "Flagship Capable")}</span>
                      </span>
                    ) : null}
                    {ship.vulnerability_exploitation != null ? (
                      <span className="v2-mil-meta-chip v2-num">
                        {t("board.military.field.vulnerabilityExploit", "Vulnerability Exploit")}:{" "}
                        {formatNumber(ship.vulnerability_exploitation, locale, 2)}
                      </span>
                    ) : null}
                    {ship.modification_construction_cost != null ? (
                      <span className="v2-mil-meta-chip v2-num">
                        {t("board.military.field.modCost", "Refit Cost")}:{" "}
                        {formatNumber(ship.modification_construction_cost, locale, 0)}
                      </span>
                    ) : null}
                  </div>
                  <div className="v2-pill-flow">{renderTechPills(ship.unlocking_technologies)}</div>
                </div>
              </div>
              <img
                className="v2-mil-hero-ship-img"
                src={getShipImageUrl(ship)}
                alt={getMilitaryDisplayName(ship, i18n)}
                onError={(e) => {
                  const fallback = group?.icon?.site_path ? assetUrl(group.icon.site_path) : "";
                  if (fallback && e.currentTarget.dataset.fb !== "1") {
                    e.currentTarget.dataset.fb = "1";
                    e.currentTarget.src = fallback;
                  } else {
                    e.currentTarget.style.display = "none";
                  }
                }}
              />
            </header>

            {desc ? (
              <section className="v2-mil-section">
                <p style={{ margin: 0, lineHeight: 1.65 }}>{desc}</p>
              </section>
            ) : null}

            {/* Core 4 Slot Designer */}
            <section className="v2-mil-section">
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <h2>{t("board.military.section.slotMods", "Ship Modifications")}</h2>
                <div style={{ display: "inline-flex", flexWrap: "wrap", gap: 8 }}>
                  <button
                    type="button"
                    className="v2-btn is-sm is-primary"
                    onClick={() => {
                      const q = serializeShipConfigToQuery(ship, config);
                      q.set("addShip", ship.key);
                      navigate("/military/navy/composer", { query: q });
                    }}
                  >
                    <LucideIcon name="plus-circle" size={13} />
                    <span>{t("board.military.p2.action.addToFleet", "Add to Fleet Composer")}</span>
                  </button>
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={() => {
                      const q = serializeShipConfigToQuery(ship, config);
                      const rel = buildHref(`/military/navy/ships/${encodeURIComponent(ship.key)}`, { query: q });
                      const fullUrl = `${window.location.origin}${rel}`;
                      window.history.replaceState(null, "", rel);
                      navigator.clipboard?.writeText(fullUrl).then(() => {
                        setCopiedShipLink(true);
                        window.setTimeout(() => setCopiedShipLink(false), 1600);
                      }).catch(() => undefined);
                    }}
                  >
                    <LucideIcon name={copiedShipLink ? "check" : "link"} size={13} />
                    <span>{copiedShipLink ? t("v2.copied", "Copied") : tLocale(locale, "v2.ui.3182e422", "Copy Loadout")}</span>
                  </button>
                  <button
                    type="button"
                    className="v2-btn is-sm v2-mil-jump-summary-btn"
                    onClick={() => {
                      document.getElementById("v2-mil-ship-summary")?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                  >
                    <LucideIcon name="arrow-down" size={13} />
                    <span>{tLocale(locale, "v2.ui.eb0163bb", "Jump to Stats")}</span>
                  </button>
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    disabled={isDefault}
                    onClick={() =>
                      setShipConfigs((prev) => ({
                        ...prev,
                        [ship.key]: { slots: getShipDefaultSlots(ship), utilities: [] },
                      }))
                    }
                  >
                    {t("board.military.action.resetMods", "Reset Default")}
                  </button>
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={() =>
                      setShipConfigs((prev) => ({
                        ...prev,
                        [ship.key]: { slots: {}, utilities: [] },
                      }))
                    }
                  >
                    {t("board.military.action.clearMods", "Base Hull")}
                  </button>
                </div>
              </div>

              <div className="v2-mil-slot-grid">
                {MILITARY_SHIP_CORE_SLOTS.map((slotKey) => {
                  const modKeys = ship.modifications?.[slotKey] || [];
                  if (modKeys.length === 0) return null;
                  const slotObj = byShipSlot.get(slotKey);
                  const activeKey = config.slots[slotKey] || "";
                  return (
                    <div key={slotKey} className="v2-mil-slot-card">
                      <div className="v2-mil-slot-head">
                        {slotObj?.icon?.site_path ? (
                          <img src={assetUrl(slotObj.icon.site_path)} alt="" />
                        ) : null}
                        <h3>{slotObj ? getMilitaryDisplayName(slotObj, i18n) : slotKey}</h3>
                      </div>
                      {modKeys.map((mk) => {
                        const mod = byShipMod.get(mk);
                        if (!mod) return null;
                        const selected = activeKey === mk;
                        const techRefs = (mod.unlocking_technologies || []).filter(Boolean);
                        return (
                          <div
                            key={mk}
                            role="button"
                            tabIndex={0}
                            className={`v2-mil-tier-btn ${selected ? "is-selected" : ""}`}
                            aria-pressed={selected}
                            onClick={() => updateShipSlot(ship, slotKey, mk)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                updateShipSlot(ship, slotKey, mk);
                              }
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              {mod.icon?.site_path ? (
                                <img
                                  src={assetUrl(mod.icon.site_path)}
                                  alt=""
                                  style={{ width: 20, height: 20, objectFit: "contain" }}
                                />
                              ) : null}
                              <strong style={{ fontSize: "13.5px" }}>{getMilitaryDisplayName(mod, i18n)}</strong>
                              {techRefs.length > 0 ? renderTechPills(techRefs, { interactive: false }) : null}
                            </div>
                            <div className="v2-mil-stats-row">
                              {(mod.modifiers || []).slice(0, 4).map((m, idx) => (
                                <span key={`${m.key}:${idx}`} className="v2-mil-stat-chip" title={entityText(i18n, m, "name", m.key)}>
                                  <StatIcon statKey={m.key} />
                                  <strong className={`v2-mil-val ${getMilitaryPolarityClass(m)}`}>
                                    {formatMilitaryModifierValue(m, locale)}
                                  </strong>
                                </span>
                              ))}
                            </div>
                            {mod.construction_goods?.length ? (
                              <div className="v2-mil-goods-row">
                                {mod.construction_goods.map((g) => renderGoodChip(g))}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Utility Slots */}
            {availableUtilities.length > 0 ? (
              <section className="v2-mil-section">
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <h2>{t("board.military.section.utilityMods", "Utility Modifications")}</h2>
                  <span className="v2-tag v2-num">
                    {tLocale(locale, "v2.ui.229fe43e", "Utility Slots {v0}/{v1}", { v0: config.utilities.length, v1: utilityLimit })}
                  </span>
                </div>
                <div className="v2-mil-slot-grid">
                  {availableUtilities.map((mod) => {
                    const selected = config.utilities.includes(mod.key);
                    return (
                      <button
                        key={mod.key}
                        type="button"
                        className={`v2-mil-tier-btn ${selected ? "is-selected" : ""}`}
                        aria-pressed={selected}
                        onClick={() => toggleShipUtility(ship, mod.key)}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                          {mod.icon?.site_path ? (
                            <img
                              src={assetUrl(mod.icon.site_path)}
                              alt=""
                              style={{ width: 22, height: 22, objectFit: "contain" }}
                            />
                          ) : null}
                          <strong>{getMilitaryDisplayName(mod, i18n)}</strong>
                        </div>
                        {renderModList(mod.modifiers)}
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* Against Ship Types, Distance Penalty & Obsolescence */}
            {computed.effectiveAgainst.length > 0 ||
            ship.distance_to_port_modifiers?.length ||
            obsoleteSections.length > 0 ? (
              <section className="v2-mil-section">
                <h2>{t("board.military.section.shipSecondaryInfo", "Matchups & Obsolescence")}</h2>
                {computed.effectiveAgainst.length > 0 ? (
                  <div className="v2-mil-mod-list">
                    {computed.effectiveAgainst.map((mod, idx) => {
                      const targetKey = mod.target_ship_key || "";
                      const targetShip = byShip.get(targetKey);
                      const label = targetShip ? getMilitaryDisplayName(targetShip, i18n) : targetKey;
                      const targetPath = `/military/navy/ships/${encodeURIComponent(targetKey)}`;
                      return (
                        <div key={`${mod.key}:${idx}`} className="v2-mil-mod-row">
                          <span className="v2-mil-mod-label">
                            <EntityPill
                              colorGroup={8}
                              label={label}
                              interactive={Boolean(targetShip)}
                              href={targetShip ? buildHref(targetPath) : undefined}
                              onClick={targetShip ? () => navigate(targetPath) : undefined}
                            />
                            <span className="v2-muted" style={{ fontSize: "13px" }}>
                              {entityText(i18n, mod, "name", mod.key)}
                            </span>
                          </span>
                          <strong className={`v2-mil-val ${getMilitaryPolarityClass(mod, mod.final_value)}`}>
                            {formatMilitaryModifierValue(mod, locale, mod.final_value)}
                          </strong>
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                {ship.distance_to_port_modifiers?.length ? (
                  <div>
                    <h3 style={{ margin: "6px 0", fontSize: "14.5px" }}>
                      {t("board.military.section.shipDistancePenalty", "Distance-to-Port Penalties")}
                    </h3>
                    {renderModList(ship.distance_to_port_modifiers)}
                  </div>
                ) : null}

                {obsoleteSections.length > 0 ? (
                  <div>
                    <h3 style={{ margin: "6px 0", fontSize: "14.5px" }}>
                      {t("board.military.section.obsolescence", "Obsolescence Triggers")}
                    </h3>
                    <PdxScriptCard
                      sections={obsoleteSections}
                      scope="country"
                      selfEntityKey={ship.key}
                      extraClass="pdx-card-wide-label"
                      inline
                    />
                  </div>
                ) : null}
              </section>
            ) : null}

            {ship.source_file ? (
              <section className="v2-mil-section">
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, fontSize: "13px" }}>
                  <span className="v2-muted">{t("board.military.sourceFile", "Source File")}</span>
                  <code className="v2-mono">{ship.source_file}</code>
                </div>
              </section>
            ) : null}
          </div>

          {/* Right Sticky Summary Panel */}
          <aside id="v2-mil-ship-summary" className="v2-mil-ship-aside" aria-label={t("board.military.section.shipStatsSummary", "Effective Ship Stats")}>
            <h2 style={{ margin: 0, fontSize: "17px" }}>
              {t("board.military.section.shipStatsSummary", "Effective Ship Stats")}
            </h2>

            {coreStats.length > 0 ? (
              <div className="v2-mil-kpi-grid">
                {coreStats.map((mod) => {
                  const hasDelta = Math.abs(mod.delta) > 1e-9;
                  const deltaClass = hasDelta ? getMilitaryPolarityClass(mod, mod.delta) : "";
                  return (
                    <div key={mod.key} className="v2-mil-mod-row">
                      <span className="v2-mil-mod-label">
                        <StatIcon statKey={mod.key} />
                        <span>{entityText(i18n, mod, "name", mod.key)}</span>
                      </span>
                      <span className="v2-mil-val">
                        <strong className={deltaClass}>
                          {formatMilitaryAbsoluteValue(mod, locale, mod.final_value)}
                        </strong>
                        {hasDelta ? (
                          <small className={deltaClass} style={{ marginLeft: 4 }}>
                            ({formatMilitaryModifierValue(mod, locale, mod.delta)})
                          </small>
                        ) : null}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : null}

            {computed.extraModifiers.length > 0 ? (
              <div>
                <div className="v2-muted" style={{ fontSize: "12.5px", fontWeight: 600, marginBottom: 6 }}>
                  {t("board.military.section.modBonus", "Modification Bonuses")}
                </div>
                {renderModList(computed.extraModifiers)}
              </div>
            ) : null}

            {secondaryStats.length > 0 ? (
              <div>
                <div className="v2-muted" style={{ fontSize: "12.5px", fontWeight: 600, marginBottom: 6 }}>
                  {t("board.military.section.shipSecondaryStats", "Detection & Logistics")}
                </div>
                <div className="v2-mil-kpi-grid">
                  {secondaryStats.map((mod) => {
                    const hasDelta = Math.abs(mod.delta) > 1e-9;
                    const deltaClass = hasDelta ? getMilitaryPolarityClass(mod, mod.delta) : "";
                    return (
                      <div key={mod.key} className="v2-mil-mod-row">
                        <span className="v2-mil-mod-label">
                          <StatIcon statKey={mod.key} />
                          <span>{entityText(i18n, mod, "name", mod.key)}</span>
                        </span>
                        <span className="v2-mil-val">
                          <strong className={deltaClass}>
                            {formatMilitaryAbsoluteValue(mod, locale, mod.final_value)}
                          </strong>
                          {hasDelta ? (
                            <small className={deltaClass} style={{ marginLeft: 4 }}>
                              ({formatMilitaryModifierValue(mod, locale, mod.delta)})
                            </small>
                          ) : null}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {computed.constructionGoods.length > 0 || ship.materiel_goods?.length ? (
              <div>
                <div className="v2-muted" style={{ fontSize: "12.5px", fontWeight: 600, marginBottom: 6 }}>
                  {t("board.military.section.constructionGoods", "Shipyard Construction Goods")}
                </div>
                <div className="v2-mil-goods-row">
                  {computed.constructionGoods.map((g) => renderGoodChip(g, g.delta))}
                </div>
                {ship.materiel_goods?.length ? (
                  <>
                    <div className="v2-muted" style={{ fontSize: "12.5px", fontWeight: 600, margin: "8px 0 6px" }}>
                      {t("board.military.section.materielGoods", "Daily Materiel Upkeep")}
                    </div>
                    <div className="v2-mil-goods-row">
                      {ship.materiel_goods.map((g) => renderGoodChip(g))}
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}
          </aside>
        </div>

        {/* Narrow-screen floating live KPI bar so slot toggles give instant feedback without scrolling */}
        {(() => {
          const quickKeys = [
            "ship_hit_points_max_add",
            "ship_armor_add",
            "ship_hull_damage_add",
            "ship_movement_speed_add",
          ];
          const quickMods = quickKeys.map((k) => byStatKey.get(k)).filter((m): m is NonNullable<typeof m> => Boolean(m));
          if (quickMods.length === 0) return null;
          return (
            <div className="v2-mil-floating-kpi" role="region" aria-label={tLocale(locale, "v2.ui.011eee6b", "Live ship KPI summary")}>
              <div className="v2-mil-floating-kpi-stats">
                {quickMods.map((mod) => {
                  const hasDelta = Math.abs(mod.delta) > 1e-9;
                  const deltaClass = hasDelta ? getMilitaryPolarityClass(mod, mod.delta) : "";
                  return (
                    <span key={mod.key} className="v2-mil-stat-chip" title={entityText(i18n, mod, "name", mod.key)}>
                      <StatIcon statKey={mod.key} />
                      <strong className={`v2-mil-val ${deltaClass}`}>
                        {formatMilitaryAbsoluteValue(mod, locale, mod.final_value)}
                      </strong>
                    </span>
                  );
                })}
              </div>
              <button
                type="button"
                className="v2-btn is-sm"
                onClick={() => {
                  document.getElementById("v2-mil-ship-summary")?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
              >
                <span>{tLocale(locale, "v2.ui.e01351fc", "Details")}</span>
              </button>
            </div>
          );
        })()}
      </article>
    );
  };

  const isDetailOpen = Boolean(selectedUnit || selectedMob || selectedShip);

  // Filtered lists
  const filteredUnits = useMemo(
    () =>
      combatUnitTypes.filter((u) =>
        matchesMilitarySearch(u, search, byTech, i18n, [
          getMilitaryDisplayName(byUnitGroup.get(u.group), i18n),
        ]),
      ),
    [combatUnitTypes, search, byTech, i18n, byUnitGroup],
  );

  const filteredMobs = useMemo(
    () =>
      mobilizationOptions.filter((o) =>
        matchesMilitarySearch(o, search, byTech, i18n, [
          getMilitaryDisplayName(byMobGroup.get(o.group), i18n),
        ]),
      ),
    [mobilizationOptions, search, byTech, i18n, byMobGroup],
  );

  const filteredShips = useMemo(
    () =>
      shipTypes.filter((s) =>
        matchesMilitarySearch(s, search, byTech, i18n, [
          getMilitaryDisplayName(byShipGroup.get(s.ship_group), i18n),
        ]),
      ),
    [shipTypes, search, byTech, i18n, byShipGroup],
  );

  const filteredUtilities = useMemo(() => {
    const base = utilityMods.filter((m) => {
      const supported = shipTypes
        .filter((s) =>
          Object.values(s.modifications || {}).some((list) => Array.isArray(list) && list.includes(m.key)),
        )
        .map((s) => getMilitaryDisplayName(s, i18n));
      return matchesMilitarySearch(m, search, byTech, i18n, supported);
    });
    if (focusModKey) {
      const focusedRec = byShipMod.get(focusModKey);
      if (focusedRec && !base.some((m) => m.key === focusedRec.key)) {
        return [focusedRec, ...base];
      }
    }
    return base;
  }, [utilityMods, shipTypes, search, byTech, i18n, focusModKey, byShipMod]);

  const activeCountText =
    parsed.topic === "composer" || parsed.topic === "tactics"
      ? ""
      : parsed.branch === "army" && parsed.topic === "mobilization"
        ? tLocale(locale, "v2.ui.759b6da7", "{v0} options", { v0: formatNumber(filteredMobs.length, locale, 0) })
        : parsed.branch === "army"
          ? tLocale(locale, "v2.ui.09a99677", "{v0} units", { v0: formatNumber(filteredUnits.length, locale, 0) })
          : parsed.branch === "navy" && parsed.topic === "modifications"
            ? tLocale(locale, "v2.ui.ea83b5cc", "{v0} modifications", { v0: formatNumber(filteredUtilities.length, locale, 0) })
            : parsed.branch === "navy"
              ? tLocale(locale, "v2.ui.810f91a1", "{v0} ship types", { v0: formatNumber(filteredShips.length, locale, 0) })
              : "";

  return (
    <div className="v2-mil-shell">
      {/* Top Branch & Sub-topic Toolbar */}
      <section className="v2-card v2-mil-toolbar">
        <div className="v2-mil-toolbar-top">
          <nav className="v2-mil-branch-strip" aria-label={t("board.military.overview", "Military Branches")}>
            {[
              { id: "army", routePath: "/military/army/units", label: t("board.military.branch.army", "Army") },
              { id: "navy", routePath: "/military/navy/ships", label: t("board.military.branch.navy", "Navy") },
              { id: "general", routePath: "/military/general", label: t("board.military.branch.general", "General") },
            ].map((b) => (
              <a
                key={b.id}
                href={buildHref(b.routePath)}
                className={`v2-mil-branch-link ${parsed.branch === b.id ? "is-active" : ""}`}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigate(b.routePath);
                }}
              >
                <span>{b.label}</span>
              </a>
            ))}
          </nav>

          {activeCountText ? (
            <span className="v2-muted v2-num" style={{ fontSize: "var(--text-sm)" }}>
              {activeCountText}
              {parsed.branch === "navy" && parsed.topic === "ships"
                ? ` · ${t("board.military.shipDefaultNote", "Default medium mods")}`
                : ""}
            </span>
          ) : null}
        </div>

        {parsed.branch !== "general" ? (
          <div className="v2-mil-toolbar-row">
            <div className="v2-mil-topic-seg">
              {parsed.branch === "army" ? (
                <>
                  <a
                    href={buildHref("/military/army/units")}
                    className={`v2-mil-topic-link ${parsed.topic === "units" ? "is-active" : ""}`}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      navigate("/military/army/units");
                    }}
                  >
                    <span>{t("board.military.topic.units", "Combat Units")}</span>
                    <span className="v2-muted v2-num">{combatUnitTypes.length}</span>
                  </a>
                  <a
                    href={buildHref("/military/army/mobilization")}
                    className={`v2-mil-topic-link ${parsed.topic === "mobilization" ? "is-active" : ""}`}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      navigate("/military/army/mobilization");
                    }}
                  >
                    <span>{t("board.military.topic.mobilization", "Mobilization")}</span>
                    <span className="v2-muted v2-num">{mobilizationOptions.length}</span>
                  </a>
                  <a
                    href={buildHref("/military/army/composer")}
                    className={`v2-mil-topic-link ${parsed.topic === "composer" ? "is-active" : ""}`}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      navigate("/military/army/composer");
                    }}
                  >
                    <LucideIcon name="calculator" size={14} />
                    <span>{t("board.military.p2.topic.armyComposer", "Army Composer")}</span>
                  </a>
                  <a
                    href={buildHref("/military/army/tactics")}
                    className={`v2-mil-topic-link ${parsed.topic === "tactics" ? "is-active" : ""}`}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      navigate("/military/army/tactics");
                    }}
                  >
                    <LucideIcon name="compass" size={14} />
                    <span>{t("board.military.p2.topic.tactics", "Orders & Conditions")}</span>
                  </a>
                </>
              ) : (
                <>
                  <a
                    href={buildHref("/military/navy/ships")}
                    className={`v2-mil-topic-link ${parsed.topic === "ships" ? "is-active" : ""}`}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      navigate("/military/navy/ships");
                    }}
                  >
                    <span>{t("board.military.topic.ships", "Ship Types")}</span>
                    <span className="v2-muted v2-num">{shipTypes.length}</span>
                  </a>
                  <a
                    href={buildHref("/military/navy/modifications")}
                    className={`v2-mil-topic-link ${parsed.topic === "modifications" ? "is-active" : ""}`}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      navigate("/military/navy/modifications");
                    }}
                  >
                    <span>{t("board.military.topic.modifications", "Ship Modifications")}</span>
                    <span className="v2-muted v2-num">{utilityMods.length}</span>
                  </a>
                  <a
                    href={buildHref("/military/navy/composer")}
                    className={`v2-mil-topic-link ${parsed.topic === "composer" ? "is-active" : ""}`}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      navigate("/military/navy/composer");
                    }}
                  >
                    <LucideIcon name="calculator" size={14} />
                    <span>{t("board.military.p2.topic.navyComposer", "Fleet Composer")}</span>
                  </a>
                  <a
                    href={buildHref("/military/navy/tactics")}
                    className={`v2-mil-topic-link ${parsed.topic === "tactics" ? "is-active" : ""}`}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      navigate("/military/navy/tactics");
                    }}
                  >
                    <LucideIcon name="compass" size={14} />
                    <span>{t("board.military.p2.topic.tactics", "Orders & Conditions")}</span>
                  </a>
                </>
              )}
            </div>

            {!isDetailOpen && parsed.topic !== "composer" && parsed.topic !== "tactics" ? (
              <div className="v2-mil-search-row">
                <label className="v2-mil-search-box">
                  <LucideIcon name="search" size={15} />
                  <input
                    type="search"
                    value={search}
                    placeholder={t("board.military.searchPlaceholder", "Name, key, or unlock tech…")}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                {search.trim() ? (
                  <button type="button" className="v2-btn v2-mil-reset-btn" onClick={() => setSearch("")}>
                    <LucideIcon name="rotate-ccw" size={14} />
                    <span>{t("ui.clearFilters", "Reset")}</span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Main Content */}
      {loading && combatUnitTypes.length === 0 && shipTypes.length === 0 ? (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.7b40ec46", "Loading military datasets…")}
          </p>
        </div>
      ) : !isFullMilitaryReady && parsed.branch !== "general" ? (
        <section className="v2-card" style={{ display: "flex", flexDirection: "column", gap: 10, alignItems: "flex-start" }}>
          <h2 style={{ margin: 0, fontSize: "var(--text-lg)" }}>
            {tLocale(locale, "v2.ui.790a8d44", "Full Military Board Requires Victoria 3 v1.15.3+")}
          </h2>
          <p className="v2-muted" style={{ margin: 0 }}>
            {t(
              "board.military.legacyUnavailable",
              tLocale(locale, "v2.ui.e2972024", "The historical snapshot v{v0} only contains a minimal military index. Switch to v1.15.3 to explore full army units, mobilization options, naval ship classes, and the ship modification designer.", { v0: version }),
              { version },
            )}
          </p>
          {manifest.data.supportsVersionSwitch ? (
            <button type="button" className="v2-btn is-primary" onClick={() => switchVersion("1.15.3")}>
              <span>{tLocale(locale, "v2.ui.146bbf44", "Switch to v1.15.3")}</span>
            </button>
          ) : null}
        </section>
      ) : selectedUnit ? (
        renderUnitDetail(selectedUnit)
      ) : selectedMob ? (
        renderMobDetail(selectedMob)
      ) : selectedShip ? (
        renderShipDetail(selectedShip)
      ) : parsed.branch === "general" ? (
        <Suspense
          fallback={
            <div className="v2-card">
              <p className="v2-muted" style={{ margin: 0 }}>
                {tLocale(locale, "v2.ui.7b40ec46", "Loading military datasets…")}
              </p>
            </div>
          }
        >
          <MilitaryGeneralPanel militaryExtended={dataset?.militaryExtended || null} />
        </Suspense>
      ) : parsed.branch === "navy" && parsed.topic === "composer" ? (
        <Suspense
          fallback={
            <div className="v2-card">
              <p className="v2-muted" style={{ margin: 0 }}>
                {tLocale(locale, "v2.ui.7b40ec46", "Loading military datasets…")}
              </p>
            </div>
          }
        >
          <NavyComposerPanel
            shipGroups={shipGroups}
            shipTypes={shipTypes}
            shipModificationSlots={shipModificationSlots}
            shipModifications={shipModifications}
            byShip={byShip}
            byShipGroup={byShipGroup}
            byShipSlot={byShipSlot}
            byShipMod={byShipMod}
            byTech={byTech}
            byGood={byGood}
            militaryExtended={dataset?.militaryExtended || null}
          />
        </Suspense>
      ) : parsed.branch === "army" && parsed.topic === "composer" ? (
        <Suspense
          fallback={
            <div className="v2-card">
              <p className="v2-muted" style={{ margin: 0 }}>
                {tLocale(locale, "v2.ui.7b40ec46", "Loading military datasets…")}
              </p>
            </div>
          }
        >
          <ArmyComposerPanel
            combatUnitGroups={combatUnitGroups}
            combatUnitTypes={combatUnitTypes}
            mobilizationOptionGroups={mobilizationOptionGroups}
            mobilizationOptions={mobilizationOptions}
            byUnitGroup={byUnitGroup}
            byUnit={byUnit}
            byMob={byMob}
            byTech={byTech}
            byGood={byGood}
            militaryExtended={dataset?.militaryExtended || null}
          />
        </Suspense>
      ) : parsed.topic === "tactics" && (parsed.branch === "army" || parsed.branch === "navy") ? (
        <Suspense
          fallback={
            <div className="v2-card">
              <p className="v2-muted" style={{ margin: 0 }}>
                {tLocale(locale, "v2.ui.7b40ec46", "Loading military datasets…")}
              </p>
            </div>
          }
        >
          <MilitaryTacticsPanel
            branch={parsed.branch}
            militaryExtended={dataset?.militaryExtended || null}
          />
        </Suspense>
      ) : parsed.branch === "army" && parsed.topic === "mobilization" ? (
        <div className="v2-mil-groups">
          {[...mobilizationOptionGroups]
            .sort((a, b) => Number(b.weight || 0) - Number(a.weight || 0) || Number(a.order || 99) - Number(b.order || 99))
            .map((group) => {
              const items = filteredMobs
                .filter((o) => o.group === group.key)
                .sort((a, b) => Number(a.order || 99) - Number(b.order || 99));
              if (items.length === 0) return null;
              return (
                <section key={group.key} className="v2-mil-group-section">
                  <div className="v2-mil-group-head">
                    <h2>
                      {getMilitaryDisplayName(group, i18n)}
                      <small>{formatNumber(items.length, locale, 0)}</small>
                    </h2>
                  </div>
                  <div className="v2-mil-mob-grid">
                    {items.map((opt) => {
                      const firstMod = opt.unit_modifiers?.[0];
                      const penalty = summarizeMobilizationPenalty(opt, locale);
                      const target = `/military/army/mobilization/${encodeURIComponent(opt.key)}`;
                      return (
                        <article
                          key={opt.key}
                          className="v2-mil-card"
                          style={{ cursor: "pointer" }}
                          tabIndex={0}
                          onClick={(e) => {
                            if ((e.target as HTMLElement)?.closest("a, button")) return;
                            navigate(target);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              navigate(target);
                            }
                          }}
                        >
                          <div className="v2-mil-mob-icon">
                            <img
                              src={getMobilizationIconUrl(opt)}
                              alt=""
                              loading="lazy"
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                              }}
                            />
                          </div>
                          <div className="v2-mil-card-body">
                            <strong className="v2-mil-card-title">
                              <a
                                href={buildHref(target)}
                                style={{ textDecoration: "none", color: "inherit" }}
                                onClick={(e) => {
                                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                                  e.preventDefault();
                                  e.stopPropagation();
                                  navigate(target);
                                }}
                              >
                                {getMilitaryDisplayName(opt, i18n)}
                              </a>
                            </strong>
                            {firstMod ? (
                              <div className="v2-mil-stats-row">
                                <span>{entityText(i18n, firstMod, "name", firstMod.key)}</span>
                                <strong className={`v2-mil-val ${getMilitaryPolarityClass(firstMod)}`}>
                                  {formatMilitaryModifierValue(firstMod, locale)}
                                </strong>
                              </div>
                            ) : null}
                            {opt.upkeep_modifiers?.length ? (
                              <div className="v2-mil-goods-row">
                                {opt.upkeep_modifiers.map((g) => renderGoodChip(g))}
                              </div>
                            ) : null}
                            {penalty ? (
                              <div>
                                <span className={`v2-mil-penalty-tag ${penalty.locked ? "is-locked" : ""}`}>
                                  {penalty.text}
                                </span>
                              </div>
                            ) : null}
                            <div className="v2-pill-flow">
                              {renderTechPills(opt.unlocking_technologies?.slice(0, 1), {
                                interactive: true,
                                stopPropagation: true,
                              })}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              );
            })}
        </div>
      ) : parsed.branch === "army" ? (
        <>
          <div className="v2-mil-culture-bar" role="radiogroup" aria-label={t("board.military.cultureGraphics.label", "Culture Graphics")}>
            <span className="v2-mil-culture-label">
              {t("board.military.cultureGraphics.label", "Culture Graphics")}
            </span>
            {MILITARY_CULTURE_GRAPHICS_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                role="radio"
                aria-checked={cultureGraphics === opt.key}
                className={`v2-mil-culture-btn ${cultureGraphics === opt.key ? "is-active" : ""}`}
                onClick={() => setCultureGraphics(opt.key)}
              >
                {t(opt.labelKey, pickBilingualText(locale, opt.zh, opt.en))}
              </button>
            ))}
          </div>

          <div className="v2-mil-groups">
            {[...combatUnitGroups]
              .sort((a, b) => Number(a.order || 99) - Number(b.order || 99))
              .map((group) => {
                const items = filteredUnits
                  .filter((u) => u.group === group.key)
                  .sort((a, b) => Number(a.tier_order || 99) - Number(b.tier_order || 99));
                if (items.length === 0) return null;
                return (
                  <section key={group.key} className="v2-mil-group-section">
                    <div className="v2-mil-group-head">
                      <h2>
                        {getMilitaryDisplayName(group, i18n)}
                        <small>{formatNumber(items.length, locale, 0)}</small>
                      </h2>
                    </div>
                    <div className="v2-mil-unit-grid">
                      {items.map((unit) => {
                        const off = (unit.battle_modifiers || []).find((m) => m.key === "unit_offense_add");
                        const def = (unit.battle_modifiers || []).find((m) => m.key === "unit_defense_add");
                        const target = `/military/army/units/${encodeURIComponent(unit.key)}`;
                        return (
                          <article
                            key={unit.key}
                            className="v2-mil-card"
                            style={{ cursor: "pointer" }}
                            tabIndex={0}
                            onClick={(e) => {
                              if ((e.target as HTMLElement)?.closest("a, button")) return;
                              navigate(target);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                navigate(target);
                              }
                            }}
                          >
                            <div className="v2-mil-unit-visual">
                              <img
                                src={getCombatUnitImageUrl(unit, cultureGraphics)}
                                alt=""
                                loading="lazy"
                                onError={(e) => {
                                  e.currentTarget.style.display = "none";
                                }}
                              />
                            </div>
                            <div className="v2-mil-card-body">
                              <strong className="v2-mil-card-title">
                                <a
                                  href={buildHref(target)}
                                  style={{ textDecoration: "none", color: "inherit" }}
                                  onClick={(e) => {
                                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                                    e.preventDefault();
                                    e.stopPropagation();
                                    navigate(target);
                                  }}
                                >
                                  {getMilitaryDisplayName(unit, i18n)}
                                </a>
                              </strong>
                              <div className="v2-pill-flow">
                                {renderTechPills(unit.unlocking_technologies?.slice(0, 1), {
                                  interactive: true,
                                  stopPropagation: true,
                                })}
                              </div>
                              <div className="v2-mil-stats-row">
                                <span className="v2-mil-stat-chip" title={t("board.military.stat.offense", "Offense")}>
                                  <StatIcon statKey="unit_offense_add" />
                                  <strong>{formatNumber(Number(off?.value ?? 0), locale, 0)}</strong>
                                </span>
                                <span className="v2-mil-stat-chip" title={t("board.military.stat.defense", "Defense")}>
                                  <StatIcon statKey="unit_defense_add" />
                                  <strong>{formatNumber(Number(def?.value ?? 0), locale, 0)}</strong>
                                </span>
                              </div>
                              {unit.upkeep_modifiers?.length ? (
                                <div className="v2-mil-goods-row">
                                  {unit.upkeep_modifiers.map((g) => renderGoodChip(g))}
                                </div>
                              ) : (
                                <span className="v2-muted" style={{ fontSize: "12.5px" }}>
                                  {t("board.military.noUpkeep", "No mobilization upkeep")}
                                </span>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
          </div>
        </>
      ) : parsed.branch === "navy" && parsed.topic === "modifications" ? (
        <div className="v2-mil-utility-grid">
          {filteredUtilities.map((mod) => {
            const supported = shipTypes.filter((s) =>
              Object.values(s.modifications || {}).some((list) => Array.isArray(list) && list.includes(mod.key)),
            );
            const focused = focusModKey === mod.key;
            return (
              <article key={mod.key} className={`v2-mil-utility-card ${focused ? "is-focused" : ""}`}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                  {mod.icon?.site_path ? (
                    <img
                      src={assetUrl(mod.icon.site_path)}
                      alt=""
                      style={{ width: 34, height: 34, objectFit: "contain", flexShrink: 0 }}
                    />
                  ) : null}
                  <div style={{ minWidth: 0 }}>
                    <h3 style={{ margin: "0 0 4px", fontSize: "16px" }}>{getMilitaryDisplayName(mod, i18n)}</h3>
                    <div className="v2-pill-flow">{renderTechPills(mod.unlocking_technologies)}</div>
                  </div>
                </div>
                {getMilitaryDescription(mod, i18n) ? (
                  <p className="v2-muted" style={{ margin: 0, fontSize: "13px", lineHeight: 1.5 }}>
                    {getMilitaryDescription(mod, i18n)}
                  </p>
                ) : null}
                {renderModList(mod.modifiers)}
                {mod.construction_goods?.length ? (
                  <div className="v2-mil-goods-row">{mod.construction_goods.map((g) => renderGoodChip(g))}</div>
                ) : null}
                <div>
                  <div className="v2-muted" style={{ fontSize: "12.5px", marginBottom: 6 }}>
                    {t("board.military.supportedShips", "Compatible Ship Types")} ({supported.length})
                  </div>
                  <div className="v2-pill-flow">
                    {supported.map((ship) => {
                      const target = `/military/navy/ships/${encodeURIComponent(ship.key)}`;
                      return (
                        <EntityPill
                          key={ship.key}
                          colorGroup={8}
                          label={getMilitaryDisplayName(ship, i18n)}
                          interactive
                          href={buildHref(target)}
                          onClick={() => navigate(target)}
                        />
                      );
                    })}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="v2-mil-groups">
          {[...shipGroups]
            .sort((a, b) => Number(a.order || 99) - Number(b.order || 99))
            .map((group) => {
              const items = filteredShips
                .filter((s) => s.ship_group === group.key)
                .sort((a, b) => Number(a.order || 99) - Number(b.order || 99));
              if (items.length === 0) return null;
              return (
                <section key={group.key} className="v2-mil-group-section">
                  <div className="v2-mil-group-head">
                    {group.icon?.site_path ? <img src={assetUrl(group.icon.site_path)} alt="" /> : null}
                    <h2>
                      {getMilitaryDisplayName(group, i18n)}
                      <small>{formatNumber(items.length, locale, 0)}</small>
                    </h2>
                  </div>
                  <div className="v2-mil-ship-grid">
                    {items.map((ship) => {
                      const computed = computeShipEffectiveStats(ship, getShipConfig(ship), byShipMod);
                      const statVal = (k: string) =>
                        computed.effectiveModifiers.find((m) => m.key === k)?.final_value ??
                        ship.stats?.[k] ??
                        0;
                      const target = `/military/navy/ships/${encodeURIComponent(ship.key)}`;
                      return (
                        <article
                          key={ship.key}
                          className="v2-mil-card is-ship"
                          style={{ cursor: "pointer" }}
                          tabIndex={0}
                          onClick={(e) => {
                            if ((e.target as HTMLElement)?.closest("a, button")) return;
                            navigate(target);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              navigate(target);
                            }
                          }}
                        >
                          <div className="v2-mil-ship-silhouette">
                            <img
                              src={getShipImageUrl(ship)}
                              alt=""
                              loading="lazy"
                              onError={(e) => {
                                const fb = group.icon?.site_path ? assetUrl(group.icon.site_path) : "";
                                if (fb && e.currentTarget.dataset.fb !== "1") {
                                  e.currentTarget.dataset.fb = "1";
                                  e.currentTarget.src = fb;
                                } else {
                                  e.currentTarget.style.display = "none";
                                }
                              }}
                            />
                          </div>
                          <div className="v2-mil-card-body">
                            <div className="v2-mil-card-title-row">
                              <strong className="v2-mil-card-title">
                                <a
                                  href={buildHref(target)}
                                  style={{ textDecoration: "none", color: "inherit" }}
                                  onClick={(e) => {
                                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                                    e.preventDefault();
                                    e.stopPropagation();
                                    navigate(target);
                                  }}
                                >
                                  {getMilitaryDisplayName(ship, i18n)}
                                </a>
                              </strong>
                              {ship.can_be_flagship ? (
                                <StatIcon statKey="flagship" title={t("board.military.field.flagship", "Flagship")} />
                              ) : null}
                            </div>
                            <div className="v2-pill-flow">
                              {renderTechPills(ship.unlocking_technologies?.slice(0, 1), {
                                interactive: true,
                                stopPropagation: true,
                              })}
                            </div>
                            <div className="v2-mil-stats-row">
                              <span className="v2-mil-stat-chip" title={tLocale(locale, "board.military.stat.hp", "Hit Points")}>
                                <StatIcon statKey="ship_hit_points_max_add" />
                                <strong>{formatNumber(statVal("ship_hit_points_max_add"), locale, 0)}</strong>
                              </span>
                              <span className="v2-mil-stat-chip" title={tLocale(locale, "board.military.stat.armor", "Armor")}>
                                <StatIcon statKey="ship_armor_add" />
                                <strong>{formatNumber(statVal("ship_armor_add"), locale, 0)}</strong>
                              </span>
                              <span className="v2-mil-stat-chip" title={tLocale(locale, "board.military.stat.hullDamage", "Hull Damage")}>
                                <StatIcon statKey="ship_hull_damage_add" />
                                <strong>{formatNumber(statVal("ship_hull_damage_add"), locale, 0)}</strong>
                              </span>
                              <span className="v2-mil-stat-chip" title={tLocale(locale, "v2.ui.c2b57466", "Speed")}>
                                <StatIcon statKey="ship_movement_speed_add" />
                                <strong>{formatNumber(statVal("ship_movement_speed_add"), locale, 1)}</strong>
                              </span>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              );
            })}
        </div>
      )}
    </div>
  );
}
