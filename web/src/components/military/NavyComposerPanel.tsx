import { useEffect, useMemo, useRef, useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { SaveNavyPresetBar } from "@/components/save/SaveToolBars";
import { useApp } from "@/core/app-context";
import { copyTextToClipboard } from "@/core/clipboard";
import { trackToolAction } from "@/core/telemetry";
import {
  DEFAULT_SHIP_VETERANCY_LEVELS,
  buildPlannerQueryFromMilitaryGoods,
  buildShipConfigForPreset,
  computeAutoScreenPlan,
  computeFleetComposition,
  decodeFleetComposerQuery,
  encodeFleetComposerQuery,
  type ColdSeaSeverity,
  type FleetComposerInput,
  type FleetShipEntry,
  type ShipLoadoutPresetTier,
} from "@/core/domain/military-calc";
import {
  MILITARY_SHIP_CORE_SLOTS,
  createDefaultShipConfig,
  getMilitaryDisplayName,
  getShipImageUrl,
  type ShipConfigState,
} from "@/core/domain/military-engine";
import { assetUrl, entityText, formatNumber } from "@/core/i18n";
import { isRouteSupportedBySite } from "@/core/site-manifest";
import type {
  GoodRecord,
  MilitaryExtendedData,
  ShipGroupRecord,
  ShipModificationRecord,
  ShipModificationSlotRecord,
  ShipTypeRecord,
  TechnologyRecord,
} from "@/core/types";

interface NavyComposerPanelProps {
  shipGroups: ShipGroupRecord[];
  shipTypes: ShipTypeRecord[];
  shipModificationSlots: ShipModificationSlotRecord[];
  shipModifications: ShipModificationRecord[];
  byShip: ReadonlyMap<string, ShipTypeRecord>;
  byShipGroup: ReadonlyMap<string, ShipGroupRecord>;
  byShipSlot: ReadonlyMap<string, ShipModificationSlotRecord>;
  byShipMod: ReadonlyMap<string, ShipModificationRecord>;
  byTech: ReadonlyMap<string, TechnologyRecord>;
  byGood: ReadonlyMap<string, GoodRecord>;
  militaryExtended: MilitaryExtendedData | null;
}

const DEFAULT_FLEET_ENTRIES = (byShip: ReadonlyMap<string, ShipTypeRecord>): FleetShipEntry[] => {
  const result: FleetShipEntry[] = [];
  const prefer: Array<[string, number]> = [
    ["ship_type_dreadnought", 4],
    ["ship_type_light_cruiser", 8],
    ["ship_type_destroyer", 12],
  ];
  for (const [key, count] of prefer) {
    const ship = byShip.get(key);
    if (ship) {
      result.push({
        id: `init_${key}`,
        shipKey: key,
        count,
        config: createDefaultShipConfig(ship),
      });
    }
  }
  if (result.length === 0) {
    const first = [...byShip.values()].find((s) => s.key !== "ship_type_supply_ship");
    if (first) {
      result.push({
        id: `init_${first.key}`,
        shipKey: first.key,
        count: 10,
        config: createDefaultShipConfig(first),
      });
    }
  }
  return result;
};

export function NavyComposerPanel({
  shipGroups,
  shipTypes,
  byShip,
  byShipGroup,
  byShipSlot,
  byShipMod,
  byTech,
  byGood,
  militaryExtended,
}: NavyComposerPanelProps) {
  const { route, manifest, locale, i18n, ensureChunks, navigate, buildHref, t } = useApp();
  const summaryRef = useRef<HTMLElement | null>(null);
  const seqRef = useRef(1);

  const selectableShips = useMemo(
    () => shipTypes.filter((s) => s.key !== "ship_type_supply_ship"),
    [shipTypes],
  );

  const [entries, setEntries] = useState<FleetShipEntry[]>([]);
  const [coldSeverity, setColdSeverity] = useState<ColdSeaSeverity>("none");
  const [supplyFulfillmentPct, setSupplyFulfillmentPct] = useState(100);
  const [veterancyLevel, setVeterancyLevel] = useState(0);
  const [prestigeSupplyPct, setPrestigeSupplyPct] = useState(0);
  const [docked, setDocked] = useState(false);
  const [seaRegionsCount, setSeaRegionsCount] = useState(1);
  const [presetEra, setPresetEra] = useState(4);
  const [priceOffsets, setPriceOffsets] = useState<Record<string, number>>({});
  const [saveUnlockedShipKeys, setSaveUnlockedShipKeys] = useState<ReadonlySet<string> | null>(null);
  const [expandedEntryId, setExpandedEntryId] = useState<string>("");
  const [shipToAdd, setShipToAdd] = useState<string>("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [sendingPlanner, setSendingPlanner] = useState(false);
  const hydratedQueryRef = useRef<string>("");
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
      tool: "navy_composer",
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
      trackToolAction({ siteId: ctx.siteId, locale: ctx.locale, tool: "navy_composer", action: "calc" });
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [entries, coldSeverity, supplyFulfillmentPct, veterancyLevel, prestigeSupplyPct, docked, seaRegionsCount, priceOffsets]);

  const routeQueryStr = route.query.toString();

  // Hydrate from URL query (?f=... or ?addShip=...) or initialize default fleet
  useEffect(() => {
    if (byShip.size === 0) return;
    if (hydratedQueryRef.current === `${route.siteId}|${routeQueryStr}` && entries.length > 0) return;
    hydratedQueryRef.current = `${route.siteId}|${routeQueryStr}`;

    const decoded = decodeFleetComposerQuery(route.query, byShip);
    if (decoded) {
      if (decoded.entries && decoded.entries.length > 0) {
        if (route.query.get("addShip") && !route.query.get("f") && entries.length > 0) {
          setEntries((prev) => [...prev, ...decoded.entries!]);
          setExpandedEntryId(decoded.entries[0].id);
        } else {
          setEntries(decoded.entries);
          if (route.query.get("addShip")) {
            setExpandedEntryId(decoded.entries[0].id);
          }
        }
      } else if (entries.length === 0) {
        setEntries(DEFAULT_FLEET_ENTRIES(byShip));
      }
      if (decoded.coldSeverity) setColdSeverity(decoded.coldSeverity);
      if (typeof decoded.supplyFulfillmentPct === "number") setSupplyFulfillmentPct(decoded.supplyFulfillmentPct);
      if (typeof decoded.veterancyLevel === "number") setVeterancyLevel(decoded.veterancyLevel);
      if (typeof decoded.prestigeSupplyPct === "number") setPrestigeSupplyPct(decoded.prestigeSupplyPct);
      if (typeof decoded.docked === "boolean") setDocked(decoded.docked);
      if (typeof decoded.seaRegionsCount === "number") setSeaRegionsCount(decoded.seaRegionsCount);
      return;
    }

    if (entries.length === 0) {
      setEntries(DEFAULT_FLEET_ENTRIES(byShip));
    }
  }, [byShip, route.siteId, routeQueryStr, route.query]);

  useEffect(() => {
    if (!shipToAdd && selectableShips.length > 0) {
      setShipToAdd(selectableShips[0].key);
    }
  }, [selectableShips, shipToAdd]);

  const inputState: FleetComposerInput = useMemo(
    () => ({
      entries,
      coldSeverity,
      supplyFulfillmentPct,
      veterancyLevel,
      prestigeSupplyPct,
      docked,
      seaRegionsCount,
      priceOffsets,
    }),
    [entries, coldSeverity, supplyFulfillmentPct, veterancyLevel, prestigeSupplyPct, docked, seaRegionsCount, priceOffsets],
  );

  const result = useMemo(
    () => computeFleetComposition(inputState, { byShip, byShipMod, byGood, militaryExtended }),
    [inputState, byShip, byShipMod, byGood, militaryExtended],
  );

  const autoScreenPlan = useMemo(
    () => computeAutoScreenPlan(entries, { byShip, byShipMod, byTech, presetEra }),
    [entries, byShip, byShipMod, byTech, presetEra],
  );

  const syncFleetUrl = (nextInput: FleetComposerInput) => {
    const qs = encodeFleetComposerQuery(nextInput);
    const rel = buildHref("/military/navy/composer", { query: qs });
    window.history.replaceState(null, "", rel);
  };

  const applyFleetPreset = (presetId: "sail" | "dreadnought" | "wolfpack" | "amphibious") => {
    const specs: Record<
      "sail" | "dreadnought" | "wolfpack" | "amphibious",
      { era: number; tier: ShipLoadoutPresetTier; ships: Array<[string[], number]> }
    > = {
      sail: {
        era: 1,
        tier: "medium",
        ships: [
          [["ship_type_ship_of_the_line"], 6],
          [["ship_type_frigate"], 12],
        ],
      },
      dreadnought: {
        era: 4,
        tier: "medium",
        ships: [
          [["ship_type_dreadnought", "ship_type_pre_dreadnought"], 4],
          [["ship_type_light_cruiser", "ship_type_protected_cruiser"], 8],
          [["ship_type_destroyer", "ship_type_torpedo_boat_destroyer"], 12],
        ],
      },
      wolfpack: {
        era: 5,
        tier: "max",
        ships: [[["ship_type_submarine", "ship_type_torpedo_boat"], 20]],
      },
      amphibious: {
        era: 4,
        tier: "medium",
        ships: [
          [["ship_type_troop_ship", "ship_type_early_troop_ship"], 10],
          [["ship_type_light_cruiser", "ship_type_protected_cruiser"], 6],
          [["ship_type_destroyer", "ship_type_torpedo_boat_destroyer"], 16],
        ],
      },
    };
    const spec = specs[presetId];
    const nextEntries: FleetShipEntry[] = [];
    for (const [candidates, count] of spec.ships) {
      const hitKey = candidates.find((k) => byShip.has(k));
      if (!hitKey) continue;
      const ship = byShip.get(hitKey)!;
      seqRef.current += 1;
      nextEntries.push({
        id: `preset_${presetId}_${seqRef.current}_${hitKey}`,
        shipKey: hitKey,
        count,
        config: buildShipConfigForPreset(ship, spec.tier, byShipMod, byTech, spec.era),
      });
    }
    if (nextEntries.length === 0) return;
    setPresetEra(spec.era);
    setEntries(nextEntries);
    setExpandedEntryId("");
    syncFleetUrl({ ...inputState, entries: nextEntries });
  };

  const duplicateEntry = (entry: FleetShipEntry) => {
    seqRef.current += 1;
    const copyId = `dup_${seqRef.current}_${entry.shipKey}`;
    const cloned: FleetShipEntry = {
      id: copyId,
      shipKey: entry.shipKey,
      count: entry.count,
      config: {
        slots: { ...entry.config.slots },
        utilities: [...entry.config.utilities],
      },
    };
    setEntries((prev) => {
      const idx = prev.findIndex((e) => e.id === entry.id);
      if (idx < 0) return [...prev, cloned];
      const next = [...prev];
      next.splice(idx + 1, 0, cloned);
      return next;
    });
    setExpandedEntryId(copyId);
  };

  const handleApplyAutoScreen = () => {
    if (!autoScreenPlan) return;
    setEntries(autoScreenPlan.nextEntries);
    syncFleetUrl({ ...inputState, entries: autoScreenPlan.nextEntries });
  };

  const vetLevels = useMemo(
    () =>
      militaryExtended?.ship_veterancy_levels?.length
        ? militaryExtended.ship_veterancy_levels
        : DEFAULT_SHIP_VETERANCY_LEVELS,
    [militaryExtended],
  );

  const addShipRow = (key: string) => {
    const ship = byShip.get(key);
    if (!ship) return;
    seqRef.current += 1;
    const id = `fleet_${seqRef.current}_${key}`;
    setEntries((prev) => [
      ...prev,
      { id, shipKey: key, count: 4, config: createDefaultShipConfig(ship) },
    ]);
  };

  const updateEntryCount = (id: string, nextCount: number) => {
    const safe = Math.max(0, Math.min(999, Math.floor(Number(nextCount) || 0)));
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, count: safe } : e)));
  };

  const removeEntry = (id: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== id));
    if (expandedEntryId === id) setExpandedEntryId("");
  };

  const updateEntryConfig = (id: string, updater: (cfg: ShipConfigState, ship: ShipTypeRecord) => ShipConfigState) => {
    setEntries((prev) =>
      prev.map((e) => {
        if (e.id !== id) return e;
        const ship = byShip.get(e.shipKey);
        if (!ship) return e;
        return { ...e, config: updater(e.config, ship) };
      }),
    );
  };

  const applyEraPresetAll = (tier: ShipLoadoutPresetTier) => {
    setEntries((prev) =>
      prev.map((e) => {
        const ship = byShip.get(e.shipKey);
        if (!ship) return e;
        return {
          ...e,
          config: buildShipConfigForPreset(ship, tier, byShipMod, byTech, presetEra),
        };
      }),
    );
  };

  const handleCopyShareLink = () => {
    const qs = encodeFleetComposerQuery(inputState);
    const rel = buildHref("/military/navy/composer", { query: qs });
    const full = new URL(rel, window.location.origin).toString();
    window.history.replaceState(null, "", rel);
    void copyTextToClipboard(full).then((ok) => {
      if (!ok) return;
      trackToolAction({ siteId: manifest.id, locale, tool: "navy_composer", action: "share" });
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
        result.upkeepGoods.map((r) => ({ goodKey: r.goodKey, amount: r.amount })),
        { era: presetEra, buildings, byPmGroup, byPm, byTech },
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
  const slowestShip = result.slowestShipKey ? byShip.get(result.slowestShipKey) : null;
  const hasPriceOffsets = Object.keys(priceOffsets).length > 0;

  return (
    <div className="v2-mil-composer-shell">
      <SaveNavyPresetBar
        shipTypes={shipTypes}
        byShipMod={byShipMod}
        byTech={byTech}
        byGood={byGood}
        currentState={{ entries, presetEra, priceOffsets }}
        onApplyNavySave={(patch) => {
          setEntries(patch.entries);
          setPresetEra(patch.presetEra);
          setPriceOffsets(patch.priceOffsets);
          setSaveUnlockedShipKeys(patch.unlockedShipKeys ? new Set(patch.unlockedShipKeys) : null);
          setExpandedEntryId("");
          syncFleetUrl({ ...inputState, entries: patch.entries, priceOffsets: patch.priceOffsets });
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
        {/* Left: Controls & Ship Roster (STRICTLY NO <a> LINKS per DESIGN.md) */}
        <div className="v2-mil-composer-controls">
          <section className="v2-mil-section">
            <div className="v2-mil-section-head">
              <div>
                <h2>{t("board.military.p2.navy.rosterTitle", "Fleet Roster & Refit Configuration")}</h2>
                <p className="v2-muted" style={{ margin: "2px 0 0", fontSize: "13px" }}>
                  {t(
                    "board.military.p2.navy.rosterHint",
                    "Configure ship classes, counts, era refit tiers, and individual modification slots.",
                  )}
                </p>
              </div>
              <div className="v2-mil-composer-toolbar">
                <label className="v2-mil-inline-field">
                  <span>{t("board.military.p2.eraLabel", "Era")}</span>
                  <select
                    value={presetEra}
                    onChange={(e) => setPresetEra(Number(e.target.value))}
                    aria-label={t("board.military.p2.eraLabel", "Era")}
                  >
                    {[1, 2, 3, 4, 5].map((era) => (
                      <option key={era} value={era}>
                        {t("board.military.p2.eraOption", "Era {n}", { n: era })}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className="v2-btn is-sm" onClick={() => applyEraPresetAll("medium")}>
                  {t("board.military.p2.navy.applyMedium", "Apply Era Medium")}
                </button>
                <button type="button" className="v2-btn is-sm" onClick={() => applyEraPresetAll("max")}>
                  {t("board.military.p2.navy.applyMax", "Apply Era Max")}
                </button>
                <button
                  type="button"
                  className="v2-btn is-sm"
                  onClick={() => {
                    setEntries(DEFAULT_FLEET_ENTRIES(byShip));
                    setPriceOffsets({});
                    setSaveUnlockedShipKeys(null);
                  }}
                >
                  <LucideIcon name="rotate-ccw" size={13} />
                  <span>{t("board.military.p2.action.reset", "Reset")}</span>
                </button>
              </div>
            </div>

            {/* Fleet Tactical Presets */}
            <div className="v2-mil-preset-bar">
              <span className="v2-mil-preset-label">
                {t("board.military.p2.navy.presetsLabel", "Fleet Presets")}
              </span>
              <div className="v2-mil-preset-btns">
                <button type="button" className="v2-btn is-sm" onClick={() => applyFleetPreset("sail")}>
                  {t("board.military.p2.navy.presetSail", "Age of Sail (Era 1)")}
                </button>
                <button type="button" className="v2-btn is-sm" onClick={() => applyFleetPreset("dreadnought")}>
                  {t("board.military.p2.navy.presetDreadnought", "Dreadnought Line (Era 4)")}
                </button>
                <button type="button" className="v2-btn is-sm" onClick={() => applyFleetPreset("wolfpack")}>
                  {t("board.military.p2.navy.presetWolfpack", "Submarine Wolfpack")}
                </button>
                <button type="button" className="v2-btn is-sm" onClick={() => applyFleetPreset("amphibious")}>
                  {t("board.military.p2.navy.presetAmphibious", "Amphibious Escort")}
                </button>
              </div>
            </div>

            {/* Add ship selector */}
            <div className="v2-mil-add-row">
              <select
                className="v2-mil-select-grow"
                value={shipToAdd}
                onChange={(e) => setShipToAdd(e.target.value)}
                aria-label={t("board.military.p2.navy.selectShip", "Select Ship Class")}
              >
                {shipGroups
                  .filter((g) => g.key !== "ship_group_supply_ships")
                  .map((group) => {
                    const groupShips = selectableShips.filter((s) => s.ship_group === group.key);
                    if (groupShips.length === 0) return null;
                    return (
                      <optgroup key={group.key} label={getMilitaryDisplayName(group, i18n)}>
                        {groupShips.map((ship) => (
                          <option key={ship.key} value={ship.key}>
                            {getMilitaryDisplayName(ship, i18n)}
                            {saveUnlockedShipKeys && !saveUnlockedShipKeys.has(ship.key)
                              ? ` [${t("v2.save.lockedInSave", "Locked")}]`
                              : ""}
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
              </select>
              <button
                type="button"
                className="v2-btn is-primary is-sm"
                onClick={() => addShipRow(shipToAdd)}
              >
                <LucideIcon name="plus" size={14} />
                <span>{t("board.military.p2.navy.addShip", "Add Ship")}</span>
              </button>
            </div>

            {/* Ship entries */}
            {entries.length === 0 ? (
              <p className="v2-muted" style={{ margin: "8px 0 0" }}>
                {t("board.military.p2.navy.emptyFleet", "No ships in fleet yet. Add a ship class above.")}
              </p>
            ) : (
              <div className="v2-mil-entry-list">
                {entries.map((entry) => {
                  const ship = byShip.get(entry.shipKey);
                  if (!ship) return null;
                  const bd = result.entriesBreakdown.find((b) => b.id === entry.id);
                  const group = byShipGroup.get(ship.ship_group);
                  const isExpanded = expandedEntryId === entry.id;
                  const utilLimit = Number(ship.utility_slot_count || 0);
                  const allowedUtils = [
                    ...new Set(
                      ["ship_mod_slot_utility_1", "ship_mod_slot_utility_2", "ship_mod_slot_utility_3"].flatMap(
                        (k) => ship.modifications?.[k] || [],
                      ),
                    ),
                  ]
                    .map((k) => byShipMod.get(k))
                    .filter((m): m is ShipModificationRecord => Boolean(m));

                  return (
                    <div key={entry.id} className="v2-mil-entry-card">
                      <div className="v2-mil-entry-head">
                        <div className="v2-mil-entry-ident">
                          <img
                            className="v2-mil-entry-ship-img"
                            src={getShipImageUrl(ship)}
                            alt=""
                            onError={(e) => {
                              e.currentTarget.style.display = "none";
                            }}
                          />
                          <div className="v2-mil-entry-title">
                            <strong>{getMilitaryDisplayName(ship, i18n)}</strong>
                            <span className="v2-muted" style={{ fontSize: "12px" }}>
                              {group ? getMilitaryDisplayName(group, i18n) : ship.ship_group}
                              {bd ? (
                                <>
                                  {" · "}
                                  <span className="v2-num">
                                    {t("board.military.p2.navy.shortScreen", "Scr")} {formatNumber(bd.screeningPerShip, locale, 0)}
                                    {" / "}
                                    {t("board.military.p2.navy.shortVuln", "Vuln")} {formatNumber(bd.vulnerabilityPerShip, locale, 0)}
                                    {" · "}
                                    {t("board.military.p2.navy.shortSpeed", "Spd")} {formatNumber(bd.speed, locale, 1)}
                                  </span>
                                </>
                              ) : null}
                            </span>
                          </div>
                        </div>

                        <div className="v2-mil-entry-actions">
                          <div className="v2-mil-stepper">
                            <button
                              type="button"
                              className="v2-btn is-sm"
                              onClick={() => updateEntryCount(entry.id, entry.count - 1)}
                              aria-label="-1"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={999}
                              className="v2-mil-count-input v2-num"
                              value={entry.count}
                              onChange={(e) => updateEntryCount(entry.id, Number(e.target.value))}
                            />
                            <button
                              type="button"
                              className="v2-btn is-sm"
                              onClick={() => updateEntryCount(entry.id, entry.count + 1)}
                              aria-label="+1"
                            >
                              +
                            </button>
                          </div>
                          <button
                            type="button"
                            className={`v2-btn is-sm ${isExpanded ? "is-primary" : ""}`}
                            aria-pressed={isExpanded}
                            onClick={() => setExpandedEntryId(isExpanded ? "" : entry.id)}
                          >
                            <LucideIcon name="sliders-horizontal" size={13} />
                            <span>{t("board.military.p2.navy.refitBtn", "Refit")}</span>
                          </button>
                          <button
                            type="button"
                            className="v2-btn is-sm"
                            onClick={() => duplicateEntry(entry)}
                            title={t("board.military.p2.navy.duplicateRow", "Duplicate Row")}
                            aria-label={t("board.military.p2.navy.duplicateRow", "Duplicate Row")}
                          >
                            <LucideIcon name="copy" size={13} />
                          </button>
                          <button
                            type="button"
                            className="v2-btn is-sm"
                            onClick={() => removeEntry(entry.id)}
                            aria-label={t("board.military.p2.remove", "Remove")}
                          >
                            <LucideIcon name="trash-2" size={13} />
                          </button>
                        </div>
                      </div>

                      {isExpanded ? (
                        <div className="v2-mil-refit-drawer">
                          <div className="v2-mil-refit-slots">
                            {MILITARY_SHIP_CORE_SLOTS.map((slotKey) => {
                              const modKeys = ship.modifications?.[slotKey] || [];
                              if (modKeys.length === 0) return null;
                              const slotObj = byShipSlot.get(slotKey);
                              const activeKey = entry.config.slots[slotKey] || "";
                              return (
                                <label key={slotKey} className="v2-mil-refit-slot-field">
                                  <span>{slotObj ? getMilitaryDisplayName(slotObj, i18n) : slotKey}</span>
                                  <select
                                    value={activeKey}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      updateEntryConfig(entry.id, (cfg) => {
                                        const nextSlots = { ...cfg.slots };
                                        if (!val) delete nextSlots[slotKey];
                                        else nextSlots[slotKey] = val;
                                        return { ...cfg, slots: nextSlots };
                                      });
                                    }}
                                  >
                                    <option value="">{t("board.military.p2.navy.baseHull", "Base Hull")}</option>
                                    {modKeys.map((mk) => {
                                      const mod = byShipMod.get(mk);
                                      return (
                                        <option key={mk} value={mk}>
                                          {mod ? getMilitaryDisplayName(mod, i18n) : mk}
                                        </option>
                                      );
                                    })}
                                  </select>
                                </label>
                              );
                            })}
                          </div>

                          {utilLimit > 0 && allowedUtils.length > 0 ? (
                            <div className="v2-mil-util-picker">
                              <span className="v2-muted" style={{ fontSize: "12px" }}>
                                {t("board.military.p2.navy.utilityModules", "Utility Modules")} ({entry.config.utilities.length}/{utilLimit})
                              </span>
                              <div className="v2-mil-chip-toggle-row">
                                {allowedUtils.map((mod) => {
                                  const active = entry.config.utilities.includes(mod.key);
                                  return (
                                    <button
                                      key={mod.key}
                                      type="button"
                                      className={`v2-btn is-sm ${active ? "is-primary" : ""}`}
                                      aria-pressed={active}
                                      onClick={() =>
                                        updateEntryConfig(entry.id, (cfg) => {
                                          const next = [...cfg.utilities];
                                          const idx = next.indexOf(mod.key);
                                          if (idx >= 0) next.splice(idx, 1);
                                          else {
                                            if (next.length >= utilLimit) next.shift();
                                            next.push(mod.key);
                                          }
                                          return { ...cfg, utilities: next };
                                        })
                                      }
                                    >
                                      {getMilitaryDisplayName(mod, i18n)}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ) : null}

                          {bd ? (
                            <div className="v2-mil-refit-preview">
                              <span className="v2-mil-refit-preview-label">
                                {t("board.military.p2.navy.refitPreviewLabel", "Per-Ship Refit Stats")}
                              </span>
                              <div className="v2-mil-stats-row v2-num">
                                <span className="v2-mil-stat-chip">
                                  <span>{t("board.military.p2.navy.statHullCrew", "Hull/Crew Dmg")}</span>
                                  <strong>
                                    {formatNumber(bd.hullDamagePerShip, locale, 0)} / {formatNumber(bd.crewDamagePerShip, locale, 0)}
                                  </strong>
                                </span>
                                <span className="v2-mil-stat-chip">
                                  <span>{t("board.military.p2.navy.statArmorHp", "Armor/HP")}</span>
                                  <strong>
                                    {formatNumber(bd.armorPerShip, locale, 1)} / {formatNumber(bd.hitPointsPerShip, locale, 0)}
                                  </strong>
                                </span>
                                <span className="v2-mil-stat-chip">
                                  <span>{t("board.military.p2.navy.shortSpeed", "Spd")}</span>
                                  <strong>{formatNumber(bd.speed, locale, 1)}</strong>
                                </span>
                                <span className="v2-mil-stat-chip">
                                  <span>
                                    {t("board.military.p2.navy.shortScreen", "Scr")}/{t("board.military.p2.navy.shortVuln", "Vuln")}
                                  </span>
                                  <strong>
                                    {formatNumber(bd.screeningPerShip, locale, 0)} / {formatNumber(bd.vulnerabilityPerShip, locale, 0)}
                                  </strong>
                                </span>
                                <span className="v2-mil-stat-chip">
                                  <span>{t("board.military.p2.navy.statProj", "Projection")}</span>
                                  <strong>{formatNumber(bd.powerProjectionPerShip, locale, 0)}</strong>
                                </span>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Environment, Veterancy, Supply & Cold Sea Controls */}
          <section className="v2-mil-section">
            <h2>{t("board.military.p2.navy.envTitle", "Mission Environment, Veterancy & Logistics")}</h2>
            <div className="v2-mil-params-grid">
              {/* 1.15 Cold Sea 3-tier switch (Decision A) */}
              <div className="v2-mil-param-block">
                <span className="v2-mil-param-label">
                  {t("board.military.p2.navy.coldSeaLabel", "Cold Sea Region (1.15 NSeasons)")}
                </span>
                <div className="v2-mil-segmented" role="group">
                  {(
                    [
                      ["none", t("board.military.p2.navy.coldNone", "Normal (0%)")],
                      ["moderate", t("board.military.p2.navy.coldModerate", "Moderate (+33% Supply / -50% Spd)")],
                      ["severe", t("board.military.p2.navy.coldSevere", "Severe (+66% Supply / -95% Spd)")],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`v2-mil-seg-btn ${coldSeverity === val ? "is-active" : ""}`}
                      aria-pressed={coldSeverity === val}
                      onClick={() => setColdSeverity(val)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Fleet posture & sea regions */}
              <div className="v2-mil-param-block">
                <span className="v2-mil-param-label">
                  {t("board.military.p2.navy.postureLabel", "Deployment & Mission Scope")}
                </span>
                <div className="v2-mil-inline-controls">
                  <button
                    type="button"
                    className={`v2-btn is-sm ${!docked ? "is-primary" : ""}`}
                    aria-pressed={!docked}
                    onClick={() => setDocked(false)}
                  >
                    {t("board.military.p2.navy.atSea", "At Sea (100% Upkeep)")}
                  </button>
                  <button
                    type="button"
                    className={`v2-btn is-sm ${docked ? "is-primary" : ""}`}
                    aria-pressed={docked}
                    onClick={() => setDocked(true)}
                  >
                    {t("board.military.p2.navy.docked", "Docked (-80% Upkeep)")}
                  </button>
                  <label className="v2-mil-inline-field">
                    <span>{t("board.military.p2.navy.seaRegions", "Sea Regions")}</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      className="v2-mil-count-input v2-num"
                      value={seaRegionsCount}
                      onChange={(e) => setSeaRegionsCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                    />
                  </label>
                </div>
              </div>

              {/* Supply fulfillment slider (95% redline check) */}
              <div className="v2-mil-param-block">
                <div className="v2-mil-slider-head">
                  <span className="v2-mil-param-label">
                    {t("board.military.p2.navy.supplyFulfillment", "Supply Ship Fulfillment")}
                  </span>
                  <strong className="v2-num">{supplyFulfillmentPct}%</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={supplyFulfillmentPct}
                  onChange={(e) => setSupplyFulfillmentPct(Number(e.target.value))}
                />
              </div>

              {/* Prestige Naval Goods slider */}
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

              {/* Ship Veterancy 5 tiers */}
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
              <h2>{t("board.military.p2.navy.summaryTitle", "Fleet Telemetry & Diagnostics")}</h2>
              <span className="v2-muted v2-num" style={{ fontSize: "13px" }}>
                {result.totalShips} {t("board.military.p2.navy.shipsUnit", "Ships")} ·{" "}
                {formatNumber(result.totalCrew, locale, 0)} {t("board.military.p2.navy.sailorsUnit", "Sailors")}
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

          {/* Alerts: Screening Torpedo Warning & 95% Supply Redline */}
          <div className="v2-mil-alert-stack">
            {result.screeningStatus === "critical_exposed" ? (
              <div className="v2-mil-alert is-danger">
                <LucideIcon name="alert-triangle" size={16} />
                <div>
                  <strong>{t("board.military.p2.navy.alertCritScreenTitle", "Critical: Capital Ships Exposed to Torpedo Focus Fire")}</strong>
                  <p>
                    {t(
                      "board.military.p2.navy.alertCritScreenDesc",
                      "Screening ratio {ratio}% is below the 25% raiding exposure threshold. Unscreened ships suffer up to +{extra}% vulnerability damage.",
                      {
                        ratio: formatNumber(result.screeningRatio * 100, locale, 1),
                        extra: formatNumber(result.maxUnscreenedExtraDamagePct, locale, 0),
                      },
                    )}
                  </p>
                  {autoScreenPlan ? (
                    <div className="v2-mil-alert-action">
                      <span className="v2-muted v2-num" style={{ fontSize: "12px" }}>
                        {t("board.military.p2.navy.screenDeficitHint", "Screening deficit: {deficit} pts (+{net} net/ship).", {
                          deficit: formatNumber(autoScreenPlan.neededDeficit, locale, 0),
                          net: formatNumber(autoScreenPlan.netScreenPerShip, locale, 0),
                        })}
                      </span>
                      <button type="button" className="v2-btn is-sm is-primary" onClick={handleApplyAutoScreen}>
                        <LucideIcon name="shield-plus" size={13} />
                        <span>
                          {t("board.military.p2.navy.autoScreenBtn", "Auto-Screen (+{n} {ship})", {
                            n: autoScreenPlan.shipsToAdd,
                            ship: byShip.get(autoScreenPlan.escortShipKey)
                              ? getMilitaryDisplayName(byShip.get(autoScreenPlan.escortShipKey)!, i18n)
                              : autoScreenPlan.escortShipKey,
                          })}
                        </span>
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : result.screeningStatus === "under_screened" ? (
              <div className="v2-mil-alert is-warn">
                <LucideIcon name="shield-alert" size={16} />
                <div>
                  <strong>{t("board.military.p2.navy.alertLowScreenTitle", "Under-Screened Fleet")}</strong>
                  <p>
                    {t(
                      "board.military.p2.navy.alertLowScreenDesc",
                      "Screening covers {ratio}% of total vulnerability ({scr} / {vuln}). Add light cruisers or destroyers to reach 100%.",
                      {
                        ratio: formatNumber(result.screeningRatio * 100, locale, 1),
                        scr: formatNumber(result.totalScreening, locale, 0),
                        vuln: formatNumber(result.totalVulnerability, locale, 0),
                      },
                    )}
                  </p>
                  {autoScreenPlan ? (
                    <div className="v2-mil-alert-action">
                      <span className="v2-muted v2-num" style={{ fontSize: "12px" }}>
                        {t("board.military.p2.navy.screenDeficitHint", "Screening deficit: {deficit} pts (+{net} net/ship).", {
                          deficit: formatNumber(autoScreenPlan.neededDeficit, locale, 0),
                          net: formatNumber(autoScreenPlan.netScreenPerShip, locale, 0),
                        })}
                      </span>
                      <button type="button" className="v2-btn is-sm is-primary" onClick={handleApplyAutoScreen}>
                        <LucideIcon name="shield-plus" size={13} />
                        <span>
                          {t("board.military.p2.navy.autoScreenBtn", "Auto-Screen (+{n} {ship})", {
                            n: autoScreenPlan.shipsToAdd,
                            ship: byShip.get(autoScreenPlan.escortShipKey)
                              ? getMilitaryDisplayName(byShip.get(autoScreenPlan.escortShipKey)!, i18n)
                              : autoScreenPlan.escortShipKey,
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
                  <strong>{t("board.military.p2.navy.alertSafeScreenTitle", "Full Screening Coverage (≥ 100%)")}</strong>
                  <p>
                    {t(
                      "board.military.p2.navy.alertSafeScreenDesc",
                      "Ratio {ratio}% ({scr} / {vuln}). Up to 90% of attacks on high-vulnerability ships are diverted.",
                      {
                        ratio: formatNumber(result.screeningRatio * 100, locale, 1),
                        scr: formatNumber(result.totalScreening, locale, 0),
                        vuln: formatNumber(result.totalVulnerability, locale, 0),
                      },
                    )}
                  </p>
                </div>
              </div>
            )}

            {result.supplyStatus !== "ok" ? (
              <div className={`v2-mil-alert ${result.supplyStatus === "critical_org" ? "is-danger" : "is-warn"}`}>
                <LucideIcon name="alert-circle" size={16} />
                <div>
                  <strong>
                    {result.supplyStatus === "critical_org"
                      ? t("board.military.p2.navy.alertSupplyCrit", "Critical Supply Shortage (< 25% Organization Penalty)")
                      : t("board.military.p2.navy.alertSupply95", "Below 95% Supply Safety Redline")}
                  </strong>
                  <p>
                    {t(
                      "board.military.p2.navy.alertSupplyDesc",
                      "Current supply fulfillment is {pct}%. Maintain ≥ 95% supply ships ({need} baseline / {rep} replenish) to prevent attrition & organization decay.",
                      {
                        pct: result.supplyFulfillmentPct,
                        need: result.supplyShipsRequired,
                        rep: result.supplyShipsReplenish,
                      },
                    )}
                  </p>
                </div>
              </div>
            ) : null}
          </div>

          {/* Fleet Hull Composition Bar */}
          {result.totalShips > 0 ? (
            <div className="v2-mil-comp-block">
              <div className="v2-mil-comp-head">
                <span>{t("board.military.p2.navy.compTitle", "Fleet Hull Composition")}</span>
                <span className="v2-muted v2-num">
                  {result.totalShips} {t("board.military.p2.navy.shipsUnit", "Ships")}
                </span>
              </div>
              <div className="v2-mil-comp-bar">
                {result.groupBreakdown.capital > 0 ? (
                  <span
                    className="v2-mil-seg-cap"
                    style={{ width: `${(result.groupBreakdown.capital / result.totalShips) * 100}%` }}
                  />
                ) : null}
                {result.groupBreakdown.cruiser > 0 ? (
                  <span
                    className="v2-mil-seg-cru"
                    style={{ width: `${(result.groupBreakdown.cruiser / result.totalShips) * 100}%` }}
                  />
                ) : null}
                {result.groupBreakdown.torpedoSub > 0 ? (
                  <span
                    className="v2-mil-seg-torp"
                    style={{ width: `${(result.groupBreakdown.torpedoSub / result.totalShips) * 100}%` }}
                  />
                ) : null}
                {result.groupBreakdown.transport > 0 ? (
                  <span
                    className="v2-mil-seg-trn"
                    style={{ width: `${(result.groupBreakdown.transport / result.totalShips) * 100}%` }}
                  />
                ) : null}
              </div>
              <div className="v2-mil-comp-legend v2-num">
                {result.groupBreakdown.capital > 0 ? (
                  <span>
                    <i className="v2-mil-dot v2-mil-seg-cap" />
                    {t("board.military.p2.navy.compCapital", "Capital")} {result.groupBreakdown.capital}
                  </span>
                ) : null}
                {result.groupBreakdown.cruiser > 0 ? (
                  <span>
                    <i className="v2-mil-dot v2-mil-seg-cru" />
                    {t("board.military.p2.navy.compCruiser", "Cruisers")} {result.groupBreakdown.cruiser}
                  </span>
                ) : null}
                {result.groupBreakdown.torpedoSub > 0 ? (
                  <span>
                    <i className="v2-mil-dot v2-mil-seg-torp" />
                    {t("board.military.p2.navy.compTorpSub", "Torpedo/Sub")} {result.groupBreakdown.torpedoSub}
                  </span>
                ) : null}
                {result.groupBreakdown.transport > 0 ? (
                  <span>
                    <i className="v2-mil-dot v2-mil-seg-trn" />
                    {t("board.military.p2.navy.compTransport", "Transports")} {result.groupBreakdown.transport}
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Core KPI grid */}
          <div className="v2-mil-kpi-grid">
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.navy.kpiPowerProj", "Power Projection")}</span>
              <strong className="v2-num">{formatNumber(result.totalPowerProjection, locale, 0)}</strong>
              <small className="v2-muted v2-num">
                {t("board.military.p2.navy.kpiBlockade", "Blockade Strength")}: {formatNumber(result.totalBlockadeStrength, locale, 0)}
              </small>
            </div>
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.navy.kpiFirepower", "Total Hull / Crew Damage")}</span>
              <strong className="v2-num">
                {formatNumber(result.totalHullDamage, locale, 0)} / {formatNumber(result.totalCrewDamage, locale, 0)}
              </strong>
              <small className="v2-muted v2-num">
                {t("board.military.p2.navy.totalHpHint", "Total HP: {hp}", {
                  hp: formatNumber(result.totalHitPoints, locale, 0),
                })}
              </small>
            </div>
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.navy.kpiSpeed", "Bottleneck Speed")}</span>
              <strong className={`v2-num ${result.coldSpeedPenaltyPct < 0 ? "is-bad" : ""}`}>
                {formatNumber(result.effectiveSpeed, locale, 2)}
              </strong>
              <small className="v2-muted">
                {slowestShip ? getMilitaryDisplayName(slowestShip, i18n) : "-"}
                {result.coldSpeedPenaltyPct < 0 ? ` (${result.coldSpeedPenaltyPct}%)` : ""}
              </small>
            </div>
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.navy.kpiSupplyShips", "Supply Ships Needed")}</span>
              <strong className="v2-num">{result.supplyShipsRequired}</strong>
              <small className="v2-muted v2-num">
                {docked
                  ? t("board.military.p2.navy.dockedNoSupply", "Docked — 0 supply ships required")
                  : `${t("board.military.p2.navy.replenishHint", "Replenish: {n} · {pts} pts", {
                      n: result.supplyShipsReplenish,
                      pts: formatNumber(result.effectiveSupplyNeed, locale, 0),
                    })}${
                      result.seaRegionSupplyMultiplier > 1 || result.coldSupplyMultiplier > 1
                        ? ` · ${t("board.military.p2.navy.supplyMultNote", "Sea ×{sea} · Cold ×{cold}", {
                            sea: formatNumber(result.seaRegionSupplyMultiplier, locale, 2),
                            cold: formatNumber(result.coldSupplyMultiplier, locale, 2),
                          })}`
                        : ""
                    }`}
              </small>
            </div>
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.navy.kpiNavalAdmin", "Naval Admin Pool")}</span>
              <strong className="v2-num">
                Lv.{result.navalAdminLevelsNeeded}
              </strong>
              <small className="v2-muted v2-num">
                {t("board.military.p2.navy.sailorSlots", "{crew} ({slots} slots)", {
                  crew: formatNumber(result.totalCrew, locale, 0),
                  slots: result.assignmentSlotsNeeded,
                })}
              </small>
            </div>
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.navy.kpiTransport", "Amphibious Lift")}</span>
              <strong className="v2-num">
                {formatNumber(result.carryingCapacity, locale, 1)} / {formatNumber(result.marineCapacity, locale, 1)}
              </strong>
              <small className="v2-muted">
                {t("board.military.p2.navy.transportSub", "Regular Battalions / Marines")}
              </small>
            </div>
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.navy.kpiDetection", "Avg Detection / Visibility")}</span>
              <strong className="v2-num">
                {formatNumber(result.avgDetection, locale, 1)} / {formatNumber(result.avgVisibility, locale, 1)}
              </strong>
              <small className="v2-muted v2-num">
                {t("board.military.p2.navy.subExposureHint", "Sub Spot {spot}% · Exposed {exp}%", {
                  spot: formatNumber(result.spotEnemySubChancePct, locale, 2),
                  exp: formatNumber(result.spottedByEnemyChancePct, locale, 2),
                })}
              </small>
            </div>
            <div className="v2-mil-kpi">
              <span>{t("board.military.p2.navy.kpiWeeklyUpkeep", "Weekly Goods Upkeep")}</span>
              <strong className="v2-num">£{formatNumber(result.weeklyUpkeepCost, locale, 0)}</strong>
              <small className="v2-muted v2-num">
                {t("board.military.p2.navy.buildCostHint", "Build: £{cost}", {
                  cost: formatNumber(result.totalConstructionCost, locale, 0),
                })}
              </small>
            </div>
          </div>

          {/* Weekly Goods Table */}
          {result.upkeepGoods.length > 0 ? (
            <div className="v2-mil-summary-table-wrap">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <h3>{t("board.military.p2.navy.upkeepGoodsTitle", "Weekly Upkeep & Materiel Bill")}</h3>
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
                    <th className="is-num">{t("board.military.p2.colQty", "Qty/wk")}</th>
                    <th className="is-num">
                      {hasPriceOffsets
                        ? t("v2.save.colLiveCost", "Market £")
                        : t("board.military.p2.colCost", "Base £")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.upkeepGoods.slice(0, 10).map((row) => {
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
                        <td className="is-num v2-num">{formatNumber(row.amount, locale, 2)}</td>
                        <td className="is-num v2-num">£{formatNumber(row.weeklyCost, locale, 1)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}

          {/* Planner Handoff */}
          {canNavPlanner && result.upkeepGoods.length > 0 ? (
            <button
              type="button"
              className="v2-btn is-primary v2-mil-full-btn"
              disabled={sendingPlanner}
              onClick={handleSendToPlanner}
            >
              <LucideIcon name="factory" size={15} />
              <span>
                {t("board.military.p2.sendToPlanner", "Send Demand to Industry Planner")}
              </span>
            </button>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
