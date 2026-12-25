import React, { useEffect, useMemo, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { EconomyImg } from "@/components/economy/EconomyImg";
import { useApp } from "@/core/app-context";
import {
  buildBuildingReverseRelations,
  buildingIconUrls,
  companyIconUrls,
  computeBuildingCombinationSummary,
  extractEconomyRefKey,
  extractLawKeyFromCondition,
  formatPmEffectValue,
  getPmGroupMethodKeys,
  goodIconUrls,
  groupBuildingsForBoard,
  popIconUrl,
  productionMethodIconUrls,
  resolveBuildingConstructionCost,
  resolveBuildingGroupFlags,
  resolveEconomyModifierTone,
  splitPmEffects,
} from "@/core/domain/economy-boards-engine";
import { loadEconomyEngine, type EconomyCalcApi } from "@/core/domain/economy-engine";
import { entityIconUrl, entityText, formatNumber, lawIconUrl, localizedCompare, tLocale, pickBilingualText } from "@/core/i18n";
import { isRouteSupportedBySite, normalizeModChange, siteDisplayTitle } from "@/core/site-manifest";
import { getLocaleConfig, isChineseLocale } from "@/core/locales-config";
import type {
  BuildingRecord,
  CompanyRecord,
  GoodRecord,
  LawRecord,
  Locale,
  ProductionMethodGroupRecord,
  ProductionMethodRecord,
  TechnologyRecord,
} from "@/core/types";
import "@/styles/economy-boards.css";

function parseBuildingRoute(routePath: string): string {
  const match = /^\/building\/([^/?#]+)$/.exec(routePath);
  if (!match) return "";
  const seg = decodeURIComponent(match[1]);
  if (seg === "output" || seg === "planner") return "";
  return seg;
}

function formatCompactNum(value: number, locale: Locale, maxDigits = 2): string {
  if (!Number.isFinite(value)) return "0";
  return new Intl.NumberFormat(getLocaleConfig(locale).intlLocale, {
    maximumFractionDigits: maxDigits,
    useGrouping: false,
  }).format(Math.round(value * 100) / 100);
}

export function BuildingBoardPage() {
  const { route, manifest, locale, dataset, i18n, ensureChunks, navigate, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const selectedKey = parseBuildingRoute(route.routePath);

  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedBoardGroup, setSelectedBoardGroup] = useState<string>("all");
  const [modKinds, setModKinds] = useState<Set<string>>(() => new Set());
  const [selectedPmByGroup, setSelectedPmByGroup] = useState<Record<string, string>>({});
  const [focusedGroupKey, setFocusedGroupKey] = useState("");
  const [calcApi, setCalcApi] = useState<EconomyCalcApi | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      ensureChunks(["building", "goods", "company", "law", "technology"]),
      loadEconomyEngine().catch(() => null),
    ])
      .then(([, api]) => {
        if (!cancelled && api) setCalcApi(api);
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
  const companies = dataset?.companies ?? [];
  const laws = dataset?.laws ?? [];
  const technologies = dataset?.technologies ?? [];

  const buildingByKey = useMemo(
    () => new Map<string, BuildingRecord>(buildings.map((b) => [b.key, b])),
    [buildings],
  );
  const buildingGroupByKey = useMemo(
    () => new Map(buildingGroups.map((g) => [g.key, g])),
    [buildingGroups],
  );
  const pmGroupByKey = useMemo(
    () => new Map<string, ProductionMethodGroupRecord>(pmGroups.map((g) => [g.key, g])),
    [pmGroups],
  );
  const pmByKey = useMemo(
    () => new Map<string, ProductionMethodRecord>(pms.map((m) => [m.key, m])),
    [pms],
  );
  const goodByKey = useMemo(
    () => new Map<string, GoodRecord>(goods.map((g) => [g.key, g])),
    [goods],
  );
  const techByKey = useMemo(
    () => new Map<string, TechnologyRecord>(technologies.map((tech) => [tech.key, tech])),
    [technologies],
  );
  const lawByKey = useMemo(
    () => new Map(laws.map((law) => [law.key, law])),
    [laws],
  );
  const lawByName = useMemo(() => {
    const map = new Map<string, (typeof laws)[number]>();
    for (const law of laws) {
      const nameObj = (law.loc?.name && typeof law.loc.name === "object" ? law.loc.name : null) as Record<string, string | undefined> | null;
      const zh = (nameObj?.["zh-Hans"] || (typeof law.loc?.["zh-Hans"] === "string" ? law.loc["zh-Hans"] : "") || "").trim();
      const en = (nameObj?.en || (typeof law.loc?.en === "string" ? law.loc.en : "") || "").trim();
      const cur = entityText(i18n, law, "name", "").trim();
      if (zh) map.set(zh, law);
      if (en) map.set(en.toLowerCase(), law);
      if (cur) map.set(cur.toLowerCase(), law);
    }
    return map;
  }, [laws, i18n]);

  const activeBuilding = selectedKey ? buildingByKey.get(selectedKey) || null : null;

  // Reset per-building PM overrides when switching building
  useEffect(() => {
    setSelectedPmByGroup({});
    setFocusedGroupKey("");
  }, [selectedKey]);

  // Document title sync
  useEffect(() => {
    const siteName = siteDisplayTitle(manifest, locale);
    const boardLabel = t("nav.building", "Buildings");
    if (activeBuilding) {
      const bName = entityText(i18n, activeBuilding, "name", activeBuilding.key);
      document.title = `${bName} - ${boardLabel} - ${siteName}`;
    } else {
      document.title = `${boardLabel} - ${siteName}`;
    }
  }, [manifest, locale, activeBuilding, i18n, t, isEn]);

  const hasIntrinsicModChanges = useMemo(
    () => buildings.some((b) => Boolean(normalizeModChange(b, route.siteId))),
    [buildings, route.siteId],
  );

  const groupedBoard = useMemo(
    () => groupBuildingsForBoard(buildings, searchQuery, modKinds, route.siteId, i18n),
    [buildings, searchQuery, modKinds, route.siteId, i18n],
  );

  const visibleGroupedBoard = useMemo(
    () =>
      selectedBoardGroup === "all"
        ? groupedBoard
        : groupedBoard.filter((grp) => grp.key === selectedBoardGroup),
    [groupedBoard, selectedBoardGroup],
  );

  const allGroupTotal = useMemo(
    () => groupedBoard.reduce((acc, grp) => acc + grp.buildings.length, 0),
    [groupedBoard],
  );

  const filteredTotal = useMemo(
    () => visibleGroupedBoard.reduce((acc, grp) => acc + grp.buildings.length, 0),
    [visibleGroupedBoard],
  );

  const toggleModKind = (kind: string) => {
    setModKinds((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  };

  const handleLinkClick = (e: React.MouseEvent, targetPath: string, query?: Record<string, string>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(targetPath, query ? { query } : undefined);
  };

  // ==========================================================================
  // Detail View (/building/:key)
  // ==========================================================================
  if (selectedKey) {
    if (loading && !activeBuilding) {
      return (
        <div className="v2-econ-shell">
          <div className="v2-card">
            <p className="v2-muted" style={{ margin: 0 }}>
              {tLocale(locale, "v2.ui.bc4d29c5", "Loading building data…")}
            </p>
          </div>
        </div>
      );
    }

    if (!activeBuilding) {
      return (
        <div className="v2-econ-shell">
          <div className="v2-card">
            <p className="v2-muted" style={{ margin: "0 0 12px" }}>
              {tLocale(locale, "v2.ui.b2a09d14", "Building not found: {v0}", { v0: selectedKey })}
            </p>
            <a
              className="v2-econ-action-link is-secondary"
              href={buildHref("/building")}
              onClick={(e) => handleLinkClick(e, "/building")}
            >
              <LucideIcon name="arrow-left" size={15} />
              <span>{tLocale(locale, "v2.ui.66e81b8c", "Back to Buildings")}</span>
            </a>
          </div>
        </div>
      );
    }

    const buildingName = entityText(i18n, activeBuilding, "name", activeBuilding.key);
    const buildingDesc = entityText(i18n, activeBuilding, "description", "");
    const bGroupKey = activeBuilding.building_group?.key || "";
    const bGroupFlags = resolveBuildingGroupFlags(activeBuilding, buildingGroupByKey);
    const bGroupLabel = activeBuilding.building_group
      ? entityText(i18n, activeBuilding.building_group, "name", bGroupKey)
      : "";
    const boardGroupLabel = activeBuilding.board_group
      ? entityText(i18n, activeBuilding.board_group, "name", activeBuilding.board_group.key)
      : "";
    const buildingMod = normalizeModChange(activeBuilding, route.siteId);

    const methodGroups = (activeBuilding.production_method_group_keys || [])
      .map((gk) => pmGroupByKey.get(gk))
      .filter((g): g is ProductionMethodGroupRecord => Boolean(g));

    const activeSelectedMethods: Array<{ group: ProductionMethodGroupRecord; method: ProductionMethodRecord }> = [];
    for (const grp of methodGroups) {
      const mKeys = getPmGroupMethodKeys(grp);
      const chosenKey = selectedPmByGroup[grp.key];
      const method =
        (chosenKey ? pmByKey.get(chosenKey) : undefined) ||
        mKeys.map((k) => pmByKey.get(k)).find(Boolean);
      if (method) {
        activeSelectedMethods.push({ group: grp, method });
      }
    }

    const summary = computeBuildingCombinationSummary(
      activeSelectedMethods.map((x) => x.method),
      goodByKey,
    );

    const reverseRel = buildBuildingReverseRelations(activeBuilding.key, companies, laws);
    const sortByName = <T extends { key: string; loc?: Record<string, string | undefined> }>(arr: T[]) =>
      [...arr].sort((a, b) =>
        localizedCompare(entityText(i18n, a, "name", a.key), entityText(i18n, b, "name", b.key), locale),
      );
    const primaryCompanies = sortByName(reverseRel.primaryCompanies);
    const extensionCompanies = sortByName(reverseRel.extensionCompanies);
    const disallowingLaws = sortByName(reverseRel.disallowingLaws);
    const removingLaws = sortByName(reverseRel.removingLaws);

    const canOpenCalc = Boolean(
      isRouteSupportedBySite(manifest, "/building/output") &&
        (!calcApi || !calcApi.isExcludedPlannerBuilding(activeBuilding)),
    );
    const calcQuery: Record<string, string> = {
      b: activeBuilding.key,
    };
    const chosenPmList = activeSelectedMethods.map((x) => x.method.key).filter(Boolean);
    if (chosenPmList.length > 0) {
      calcQuery.pm = chosenPmList.join(",");
    }

    const canOpenResourceMap = Boolean(
      activeBuilding.resource_map_available && isRouteSupportedBySite(manifest, "/region"),
    );

    const constructionCost = resolveBuildingConstructionCost(activeBuilding);

    const popName = (popKey: string, effect?: { loc?: Record<string, string | undefined> }) => {
      const fb = effect
        ? entityText(i18n, effect, "name", popKey)
            .replace(/\/级$/, "")
            .replace(/ Per Level$/i, "")
        : popKey;
      return t(`enum.popType.${popKey}`, fb);
    };

    const pmScalingLabel = (scaling?: string) => {
      const map: Record<string, { zh: string; en: string }> = {
        unscaled: { zh: "固定", en: "Unscaled" },
        level_scaled: { zh: "按等级缩放", en: "Per Level" },
        workforce_scaled: { zh: "按雇佣缩放", en: "Workforce Scaled" },
      };
      const entry = scaling ? map[scaling] : undefined;
      return t(
        `board.economy.scaling.${scaling || "fixed"}`,
        entry ? (pickBilingualText(locale, entry.zh, entry.en)) : scaling || "",
      );
    };

    return (
      <div className="v2-econ-shell">
        <div className="v2-econ-topbar">
          <a
            className="v2-econ-action-link is-secondary"
            href={buildHref("/building")}
            onClick={(e) => handleLinkClick(e, "/building")}
          >
            <LucideIcon name="arrow-left" size={15} />
            <span>{tLocale(locale, "v2.ui.9ca13cfc", "All Buildings")}</span>
          </a>
          <nav className="v2-econ-crumbs" aria-label={tLocale(locale, "v2.ui.84875c27", "Breadcrumb")}>
            <a href={buildHref("/building")} onClick={(e) => handleLinkClick(e, "/building")}>
              {t("nav.building", "Buildings")}
            </a>
            <span aria-hidden="true">/</span>
            <span>{buildingName}</span>
          </nav>
        </div>

        {/* Layer 1: Hero Summary */}
        <section className="v2-econ-hero">
          <div className="v2-econ-hero-main">
            <EconomyImg
              className="v2-econ-hero-icon"
              icon={buildingIconUrls(activeBuilding, route.siteId)}
            />
            <div className="v2-econ-hero-titles">
              <div className="v2-econ-hero-title-line">
                <h1>{buildingName}</h1>
                <span className="v2-econ-hero-key">{activeBuilding.key}</span>
              </div>
              <div className="v2-econ-meta-row">
                {boardGroupLabel ? (
                  <span className="v2-econ-meta-pill">{boardGroupLabel}</span>
                ) : null}
                {bGroupLabel && bGroupLabel !== boardGroupLabel ? (
                  <span className="v2-econ-meta-pill">{bGroupLabel}</span>
                ) : null}
                {Number.isFinite(Number(constructionCost)) && Number(constructionCost) > 0 ? (
                  <span className="v2-econ-meta-pill is-accent">
                    {tLocale(locale, "v2.ui.be9d1598", "Construction")} {formatNumber(Number(constructionCost), locale, 0)}
                  </span>
                ) : null}
                {bGroupFlags.economyOfScale ? (
                  <span className="v2-econ-meta-pill is-positive">
                    {tLocale(locale, "v2.ui.383cde5f", "Economy of Scale")}
                  </span>
                ) : null}
                {bGroupFlags.isGovernmentFunded ? (
                  <span className="v2-econ-meta-pill">
                    {tLocale(locale, "v2.ui.9745fd35", "Government Funded")}
                  </span>
                ) : null}
                {buildingMod ? (
                  <span className="v2-tag is-accent">
                    {buildingMod.source} {buildingMod.kind === "added" ? (tLocale(locale, "v2.ui.7bbf0212", "New")) : (tLocale(locale, "v2.ui.064b1dc6", "Adjusted"))}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="v2-econ-hero-actions">
            {canOpenCalc ? (
              <a
                className="v2-econ-action-link"
                href={buildHref("/building/output", { query: calcQuery })}
                onClick={(e) => handleLinkClick(e, "/building/output", calcQuery)}
              >
                <LucideIcon name="calculator" size={15} />
                <span>{t("board.economy.openOutputCalc", "Open in Output Calculator")}</span>
              </a>
            ) : null}
            {isRouteSupportedBySite(manifest, "/building/planner") ? (() => {
              const plannerQuery: Record<string, string> = {
                b: `${activeBuilding.key}:1${chosenPmList.length ? `:${chosenPmList.join("+")}` : ""}`,
              };
              return (
                <a
                  className="v2-econ-action-link is-secondary"
                  href={buildHref("/building/planner", { query: plannerQuery })}
                  onClick={(e) => handleLinkClick(e, "/building/planner", plannerQuery)}
                >
                  <LucideIcon name="factory" size={15} />
                  <span>{tLocale(locale, "v2.ui.46311861", "Open in Industry Planner")}</span>
                </a>
              );
            })() : null}
            {isRouteSupportedBySite(manifest, "/company/solver") ? (() => {
              const solverQuery = { b: activeBuilding.key };
              return (
                <a
                  className="v2-econ-action-link is-secondary"
                  href={buildHref("/company/solver", { query: solverQuery })}
                  onClick={(e) => handleLinkClick(e, "/company/solver", solverQuery)}
                >
                  <LucideIcon name="workflow" size={15} />
                  <span>{tLocale(locale, "v2.ui.6dd8d625", "Find Covering Companies")}</span>
                </a>
              );
            })() : null}
            {canOpenResourceMap ? (
              <a
                className="v2-econ-action-link is-secondary"
                href={buildHref("/region", { query: { layer: "resource", res: activeBuilding.key } })}
                onClick={(e) =>
                  handleLinkClick(e, "/region", { layer: "resource", res: activeBuilding.key })
                }
              >
                <LucideIcon name="map" size={15} />
                <span>{t("board.economy.openResourceMap", "Open Resource Map")}</span>
              </a>
            ) : null}
          </div>

          {buildingDesc ? <p className="v2-econ-hero-desc">{buildingDesc}</p> : null}
        </section>

        {/* Layer 1/2: Live PM Combination Summary */}
        {methodGroups.length > 0 ? (
          <section className="v2-econ-section">
            <div className="v2-econ-section-head">
              <h2>
                <LucideIcon name="layers" size={18} />
                <span>{t("board.economy.currentCombination", "Current Production Method Summary (Level 1)")}</span>
              </h2>
              <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
                {tLocale(locale, "v2.ui.eaef9c26", "{v0} active PM slots", { v0: activeSelectedMethods.length })}
              </span>
            </div>

            <div className="v2-pm-summary-grid">
              <div className="v2-pm-summary-box">
                <span className="v2-pm-summary-label">
                  {t("board.economy.standardOutputLabel", "Standard Productivity (Base Prices)").replace(/[:：]\s*$/, "")}
                </span>
                <span className="v2-pm-summary-kpi">
                  {summary.annualProfitPerWorker !== null
                    ? tLocale(locale, "v2.ui.73084551", "£{v0} / yr", { v0: formatCompactNum(summary.annualProfitPerWorker, locale, 2) })
                    : summary.profitUnavailableReason === "no_workforce"
                      ? t("board.economy.unavailableNoWorkforce", "N/A (No workforce)")
                      : t("board.economy.unavailableMissingPrice", "N/A (Missing price)")}
                </span>
              </div>

              <div className="v2-pm-summary-box">
                <span className="v2-pm-summary-label">
                  {t("board.economy.workforceLabel", "Workforce").replace(/[:：]\s*$/, "")}
                  {summary.totalWorkforce > 0 ? ` (${formatNumber(summary.totalWorkforce, locale, 0)})` : ""}
                </span>
                {summary.employees.length > 0 ? (
                  <div className="v2-pm-io-side">
                    {summary.employees.map((emp) => (
                      <span
                        key={emp.popKey}
                        className="v2-pm-token"
                        title={`${formatCompactNum(emp.value, locale)} ${popName(emp.popKey, emp.effect)}`}
                      >
                        <EconomyImg icon={popIconUrl(emp.popKey)} />
                        <span>{formatCompactNum(emp.value, locale)}</span>
                        <span className="v2-muted" style={{ fontSize: 12 }}>
                          {popName(emp.popKey, emp.effect)}
                        </span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="v2-muted" style={{ fontSize: "var(--text-sm)" }}>
                    {t("ui.none", "None")}
                  </span>
                )}
              </div>

              <div className="v2-pm-summary-box">
                <span className="v2-pm-summary-label">
                  {t("board.economy.inputGoodsLabel", "Input Goods").replace(/[:：]\s*$/, "")}
                </span>
                {summary.inputs.length > 0 ? (
                  <div className="v2-pm-io-side">
                    {summary.inputs.map((inp) => {
                      const g = goodByKey.get(inp.goodKey);
                      const gName = g ? entityText(i18n, g, "name", inp.goodKey) : inp.goodKey;
                      const href = buildHref(`/goods/${encodeURIComponent(inp.goodKey)}`);
                      return (
                        <a
                          key={inp.goodKey}
                          className="v2-pm-token is-neg"
                          href={href}
                          title={`${gName} -${formatCompactNum(inp.value, locale)}`}
                          onClick={(e) => handleLinkClick(e, `/goods/${encodeURIComponent(inp.goodKey)}`)}
                        >
                          <b>−</b>
                          <EconomyImg icon={goodIconUrls(g || inp.goodKey, route.siteId)} />
                          <span>{formatCompactNum(inp.value, locale)}</span>
                        </a>
                      );
                    })}
                  </div>
                ) : (
                  <span className="v2-muted" style={{ fontSize: "var(--text-sm)" }}>
                    {t("ui.none", "None")}
                  </span>
                )}
              </div>

              <div className="v2-pm-summary-box">
                <span className="v2-pm-summary-label">
                  {t("board.economy.outputGoodsLabel", "Output Goods").replace(/[:：]\s*$/, "")}
                </span>
                {summary.outputs.length > 0 ? (
                  <div className="v2-pm-io-side">
                    {summary.outputs.map((out) => {
                      const g = goodByKey.get(out.goodKey);
                      const gName = g ? entityText(i18n, g, "name", out.goodKey) : out.goodKey;
                      const href = buildHref(`/goods/${encodeURIComponent(out.goodKey)}`);
                      return (
                        <a
                          key={out.goodKey}
                          className="v2-pm-token is-pos"
                          href={href}
                          title={`${gName} +${formatCompactNum(out.value, locale)}`}
                          onClick={(e) => handleLinkClick(e, `/goods/${encodeURIComponent(out.goodKey)}`)}
                        >
                          <b>+</b>
                          <EconomyImg icon={goodIconUrls(g || out.goodKey, route.siteId)} />
                          <span>{formatCompactNum(out.value, locale)}</span>
                        </a>
                      );
                    })}
                  </div>
                ) : (
                  <span className="v2-muted" style={{ fontSize: "var(--text-sm)" }}>
                    {t("ui.none", "None")}
                  </span>
                )}
              </div>
            </div>

            {summary.modifiers.length > 0 ? (
              <ul className="v2-econ-mod-list">
                {summary.modifiers.map((eff, idx) => {
                  const effName = entityText(i18n, eff, "name", eff.key);
                  const effVal = formatPmEffectValue(eff, i18n);
                  const tone = resolveEconomyModifierTone({ key: eff.key, value: eff.value });
                  const condText = eff.condition
                    ? entityText(i18n, eff.condition, "summary", eff.condition.raw || "")
                    : "";
                  return (
                    <li key={`${eff.key}:${eff.scaling}:${idx}`} className="v2-econ-mod-item">
                      <span className="v2-econ-mod-name">
                        {effName}
                        {eff.scaling && eff.scaling !== "workforce_scaled" ? (
                          <span className="v2-muted" style={{ marginLeft: 6, fontSize: 12 }}>
                            ({pmScalingLabel(eff.scaling)})
                          </span>
                        ) : null}
                        {condText ? (
                          <span className="v2-muted" style={{ marginLeft: 6, fontSize: 12 }}>
                            [{condText}]
                          </span>
                        ) : null}
                      </span>
                      <span className={`v2-econ-mod-val is-${tone}`}>{effVal}</span>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>
        ) : null}

        {/* Layer 2: Interactive Production Methods (frameless block so each PM row is a single crisp card layer) */}
        <section className="v2-econ-block">
          <div className="v2-econ-section-head">
            <h2>
              <LucideIcon name="sliders-horizontal" size={18} />
              <span>{t("board.economy.productionMethods", "Production Methods")}</span>
            </h2>
          </div>

          {methodGroups.length > 0 ? (
            <>
              {methodGroups.length >= 3 ? (
                <div className="v2-pm-strip" role="group" aria-label={tLocale(locale, "v2.ui.10a46ed2", "Active production method slots")}>
                  {activeSelectedMethods.map(({ group, method }) => {
                    const gLabel = entityText(i18n, group, "name", group.key);
                    const mLabel = entityText(i18n, method, "name", method.key);
                    const isFocused = focusedGroupKey === group.key;
                    return (
                      <button
                        key={group.key}
                        type="button"
                        className={`v2-pm-slot-btn ${isFocused ? "is-open" : ""}`}
                        aria-pressed={isFocused}
                        onClick={() => setFocusedGroupKey(isFocused ? "" : group.key)}
                      >
                        <EconomyImg icon={productionMethodIconUrls(method, route.siteId)} />
                        <span className="v2-pm-slot-text">
                          <span className="v2-pm-slot-group">{gLabel}</span>
                          <span className="v2-pm-slot-current">{mLabel}</span>
                        </span>
                      </button>
                    );
                  })}
                  {focusedGroupKey ? (
                    <button
                      type="button"
                      className="v2-econ-chip is-active"
                      style={{ height: 44, padding: "0 12px" }}
                      onClick={() => setFocusedGroupKey("")}
                    >
                      <LucideIcon name="layout-grid" size={14} />
                      <span>
                        {tLocale(locale, "v2.ui.24e0c07b", "Show all ({v0})", { v0: methodGroups.length })}
                      </span>
                    </button>
                  ) : null}
                </div>
              ) : null}

              <div className="v2-pm-groups-grid">
                {methodGroups
                  .filter((grp) => !focusedGroupKey || grp.key === focusedGroupKey)
                  .map((grp) => {
                    const mKeys = getPmGroupMethodKeys(grp);
                    const methods = mKeys
                      .map((k) => pmByKey.get(k))
                      .filter((m): m is ProductionMethodRecord => Boolean(m));
                    const chosenKey = selectedPmByGroup[grp.key] || methods[0]?.key || "";
                    const grpMod = normalizeModChange(grp, route.siteId);
                    return (
                      <div
                        key={grp.key}
                        className={`v2-pm-group-card ${focusedGroupKey === grp.key ? "is-highlighted" : ""}`}
                      >
                        <div className="v2-pm-group-title">
                          <span>{entityText(i18n, grp, "name", grp.key)}</span>
                          {grpMod ? (
                            <span className="v2-tag is-vc">
                              {grpMod.source} {grpMod.kind === "added" ? (tLocale(locale, "v2.ui.7bbf0212", "New")) : (tLocale(locale, "v2.ui.064b1dc6", "Adjusted"))}
                            </span>
                          ) : null}
                        </div>

                        {methods.map((pm) => {
                          const isSelected = pm.key === chosenKey;
                          const split = splitPmEffects(pm);
                          const pmMod = normalizeModChange(pm, route.siteId);
                          const extraMods = [...split.unscaled, ...split.workforceScaled, ...split.levelScaled];
                          const unlockTechs = (pm.unlocking_technologies || [])
                            .map((ref) => extractEconomyRefKey(ref))
                            .filter(Boolean);
                          const requiredLawConds = (pm.availability_conditions || []).filter(
                            (c) => c.kind === "required_law",
                          );
                          const disallowedLawConds = (pm.availability_conditions || []).filter(
                            (c) => c.kind === "disallowed_law",
                          );
                          const otherConds = (pm.availability_conditions || []).filter(
                            (c) =>
                              c.kind !== "technology" &&
                              c.kind !== "required_law" &&
                              c.kind !== "disallowed_law",
                          );

                          const renderLawCondItems = (conds: typeof requiredLawConds) =>
                            conds.map((c, idx) => {
                              const rawKey = extractLawKeyFromCondition(c);
                              const summary = entityText(i18n, c, "summary", c.raw || "").trim();
                              const matchedLaw =
                                (rawKey ? lawByKey.get(rawKey) : undefined) ||
                                (summary ? lawByName.get(summary) || lawByName.get(summary.toLowerCase()) : undefined);
                              if (matchedLaw) {
                                const label = entityText(i18n, matchedLaw, "name", matchedLaw.key);
                                return (
                                  <EntityPill
                                    key={`${matchedLaw.key}:${idx}`}
                                    label={label}
                                    colorGroup={4}
                                    iconSrc={entityIconUrl(matchedLaw.icon, "laws", matchedLaw.key)}
                                    href={buildHref(`/law/${encodeURIComponent(matchedLaw.key)}`)}
                                    onClick={(e) =>
                                      handleLinkClick(e, `/law/${encodeURIComponent(matchedLaw.key)}`)
                                    }
                                  />
                                );
                              }
                              return summary ? (
                                <span key={`lawtxt:${idx}`} className="v2-econ-meta-pill">
                                  {summary}
                                </span>
                              ) : null;
                            });

                          return (
                            <article
                              key={pm.key}
                              className={`v2-pm-row ${isSelected ? "is-selected" : ""}`}
                              onClick={(e) => {
                                if ((e.target as HTMLElement).closest("a, button")) return;
                                setSelectedPmByGroup((prev) => ({ ...prev, [grp.key]: pm.key }));
                              }}
                            >
                              <div className="v2-pm-row-head">
                                <button
                                  type="button"
                                  className="v2-pm-select-btn"
                                  aria-pressed={isSelected}
                                  onClick={() =>
                                    setSelectedPmByGroup((prev) => ({ ...prev, [grp.key]: pm.key }))
                                  }
                                >
                                  <EconomyImg icon={productionMethodIconUrls(pm, route.siteId)} />
                                  <span>{entityText(i18n, pm, "name", pm.key)}</span>
                                </button>
                                <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                  {pmMod ? (
                                    <span className="v2-tag is-vc">
                                      {pmMod.source} {pmMod.kind === "added" ? (tLocale(locale, "v2.ui.7bbf0212", "New")) : (tLocale(locale, "v2.ui.064b1dc6", "Adjusted"))}
                                    </span>
                                  ) : null}
                                  {isSelected ? (
                                    <span className="v2-tag is-positive">
                                      {tLocale(locale, "v2.ui.7b7b93a5", "Active")}
                                    </span>
                                  ) : null}
                                </div>
                              </div>

                              {(split.inputs.length > 0 || split.outputs.length > 0) ? (
                                <div className="v2-pm-io-line">
                                  {split.inputs.length > 0 ? (
                                    <div className="v2-pm-io-side">
                                      {split.inputs.map((eff) => {
                                        const gKey = eff.key.match(/^goods_input_([a-z0-9_]+)_add$/)?.[1] || "";
                                        const g = goodByKey.get(gKey);
                                        const rawVal = Number(eff.value || 0);
                                        const gName = g ? entityText(i18n, g, "name", gKey) : gKey;
                                        return (
                                          <span
                                            key={eff.key}
                                            className={`v2-pm-token ${rawVal > 0 ? "is-neg" : "is-pos"}`}
                                            title={`${tLocale(locale, "v2.ui.f3ea0805", "Input")} ${gName} ${formatCompactNum(rawVal, locale)}`}
                                          >
                                            <b>{rawVal < 0 ? "+" : "−"}</b>
                                            <EconomyImg icon={goodIconUrls(g || gKey, route.siteId)} />
                                            <span>{formatCompactNum(Math.abs(rawVal), locale)}</span>
                                          </span>
                                        );
                                      })}
                                    </div>
                                  ) : null}
                                  {split.inputs.length > 0 && split.outputs.length > 0 ? (
                                    <span className="v2-pm-io-arrow" aria-hidden="true">→</span>
                                  ) : null}
                                  {split.outputs.length > 0 ? (
                                    <div className="v2-pm-io-side">
                                      {split.outputs.map((eff) => {
                                        const gKey = eff.key.match(/^goods_output_([a-z0-9_]+)_add$/)?.[1] || "";
                                        const g = goodByKey.get(gKey);
                                        const rawVal = Number(eff.value || 0);
                                        const gName = g ? entityText(i18n, g, "name", gKey) : gKey;
                                        return (
                                          <span
                                            key={eff.key}
                                            className={`v2-pm-token ${rawVal >= 0 ? "is-pos" : "is-neg"}`}
                                            title={`${tLocale(locale, "board.economy.planner.colOutput", "Output")} ${gName} ${formatCompactNum(rawVal, locale)}`}
                                          >
                                            <b>{rawVal >= 0 ? "+" : "−"}</b>
                                            <EconomyImg icon={goodIconUrls(g || gKey, route.siteId)} />
                                            <span>{formatCompactNum(Math.abs(rawVal), locale)}</span>
                                          </span>
                                        );
                                      })}
                                    </div>
                                  ) : null}
                                </div>
                              ) : null}

                              {split.workforce.length > 0 ? (
                                <div className="v2-pm-io-side">
                                  {split.workforce.map((eff) => {
                                    const pKey = eff.key.match(/^building_employment_(.+)_add$/)?.[1] || "";
                                    const val = Number(eff.value || 0);
                                    const sign = val < 0 ? "−" : "+";
                                    const label = popName(pKey, eff);
                                    return (
                                      <span
                                        key={eff.key}
                                        className="v2-pm-token"
                                        title={`${sign}${formatCompactNum(Math.abs(val), locale)} ${label}`}
                                      >
                                        <EconomyImg icon={popIconUrl(pKey)} />
                                        <span>
                                          {sign}
                                          {formatCompactNum(Math.abs(val), locale)}
                                        </span>
                                      </span>
                                    );
                                  })}
                                </div>
                              ) : null}

                              {(unlockTechs.length > 0 ||
                                requiredLawConds.length > 0 ||
                                disallowedLawConds.length > 0 ||
                                otherConds.length > 0 ||
                                extraMods.length > 0) ? (
                                <div className="v2-pm-extras">
                                  {unlockTechs.length > 0 ? (
                                    <div className="v2-pm-extra-line">
                                      <span>{tLocale(locale, "v2.ui.2fca0383", "Tech:")}</span>
                                      {unlockTechs.map((tk) => {
                                        const tech = techByKey.get(tk);
                                        const tLabel = tech ? entityText(i18n, tech, "name", tk) : tk;
                                        return (
                                          <EntityPill
                                            key={tk}
                                            label={tLabel}
                                            colorGroup={7}
                                            iconSrc={entityIconUrl(tech?.icon, "technologies", tk)}
                                            href={buildHref(`/technology/${encodeURIComponent(tk)}`)}
                                            onClick={(e) =>
                                              handleLinkClick(e, `/technology/${encodeURIComponent(tk)}`)
                                            }
                                          />
                                        );
                                      })}
                                    </div>
                                  ) : null}
                                  {requiredLawConds.length > 0 ? (
                                    <div className="v2-pm-extra-line">
                                      <span>{tLocale(locale, "v2.ui.df4e3c30", "Requires Law:")}</span>
                                      {renderLawCondItems(requiredLawConds)}
                                    </div>
                                  ) : null}
                                  {disallowedLawConds.length > 0 ? (
                                    <div className="v2-pm-extra-line">
                                      <span>{tLocale(locale, "v2.ui.b4e71f83", "Disallowed Law:")}</span>
                                      {renderLawCondItems(disallowedLawConds)}
                                    </div>
                                  ) : null}
                                  {otherConds.length > 0 ? (
                                    <div className="v2-pm-extra-line">
                                      <span>{tLocale(locale, "v2.ui.b9876d72", "Conditions:")}</span>
                                      <span>
                                        {otherConds
                                          .map((c) => entityText(i18n, c, "summary", c.raw || ""))
                                          .filter(Boolean)
                                          .join(tLocale(locale, "board.culture.incorporation.summarySeparator", "; "))}
                                      </span>
                                    </div>
                                  ) : null}
                                  {extraMods.length > 0 ? (
                                    <div className="v2-pm-extra-line">
                                      {extraMods.map((eff, i) => {
                                        const tone = resolveEconomyModifierTone({
                                          key: eff.key,
                                          value: eff.value,
                                        });
                                        return (
                                          <span key={`${eff.key}:${i}`} className="v2-econ-meta-pill">
                                            <span>{entityText(i18n, eff, "name", eff.key)}</span>
                                            <strong className={`v2-econ-mod-val is-${tone}`}>
                                              {formatPmEffectValue(eff, i18n)}
                                            </strong>
                                          </span>
                                        );
                                      })}
                                    </div>
                                  ) : null}
                                </div>
                              ) : null}
                            </article>
                          );
                        })}
                      </div>
                    );
                  })}
              </div>
            </>
          ) : (
            <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
              {t("board.economy.noProductionMethods", "No selectable production methods.")}
            </p>
          )}
        </section>

        {/* Layer 2: Cross-Entity Relations (Techs, Companies, Laws) */}
        {(activeBuilding.unlocking_technologies?.length ||
          primaryCompanies.length > 0 ||
          extensionCompanies.length > 0 ||
          disallowingLaws.length > 0 ||
          removingLaws.length > 0) ? (
          <section className="v2-econ-section">
            <div className="v2-econ-section-head">
              <h2>
                <LucideIcon name="link" size={18} />
                <span>{tLocale(locale, "v2.ui.ccdf4347", "Related Technologies, Companies & Laws")}</span>
              </h2>
            </div>

            <div className="v2-company-kv-list">
              {activeBuilding.unlocking_technologies?.length ? (
                <div className="v2-company-kv-row">
                  <span className="v2-company-kv-label">
                    {t("board.economy.unlockingTechnologies", "Unlocking Tech")}
                  </span>
                  <div className="v2-pill-flow">
                    {activeBuilding.unlocking_technologies.map((ref) => {
                      const tk = extractEconomyRefKey(ref);
                      const tech = techByKey.get(tk);
                      const label = tech ? entityText(i18n, tech, "name", tk) : tk;
                      return (
                        <EntityPill
                          key={tk}
                          label={label}
                          colorGroup={7}
                          iconSrc={entityIconUrl(tech?.icon, "technologies", tk)}
                          href={buildHref(`/technology/${encodeURIComponent(tk)}`)}
                          onClick={(e) => handleLinkClick(e, `/technology/${encodeURIComponent(tk)}`)}
                        />
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {primaryCompanies.length > 0 ? (
                <div className="v2-company-kv-row">
                  <span className="v2-company-kv-label">
                    {tLocale(locale, "v2.ui.af7d1f10", "Primary Companies")}
                  </span>
                  <div className="v2-pill-flow">
                    {primaryCompanies.map((co: CompanyRecord) => (
                      <EntityPill
                        key={co.key}
                        label={entityText(i18n, co, "name", co.key)}
                        colorGroup={3}
                        iconSrc={companyIconUrls(co, route.siteId).src}
                        href={buildHref(`/company/${encodeURIComponent(co.key)}`)}
                        onClick={(e) => handleLinkClick(e, `/company/${encodeURIComponent(co.key)}`)}
                      />
                    ))}
                  </div>
                </div>
              ) : null}

              {extensionCompanies.length > 0 ? (
                <div className="v2-company-kv-row">
                  <span className="v2-company-kv-label">
                    {tLocale(locale, "v2.ui.239e9987", "Extension Companies")}
                  </span>
                  <div className="v2-pill-flow">
                    {extensionCompanies.map((co: CompanyRecord) => (
                      <EntityPill
                        key={co.key}
                        label={entityText(i18n, co, "name", co.key)}
                        colorGroup={3}
                        iconSrc={companyIconUrls(co, route.siteId).src}
                        href={buildHref(`/company/${encodeURIComponent(co.key)}`)}
                        onClick={(e) => handleLinkClick(e, `/company/${encodeURIComponent(co.key)}`)}
                      />
                    ))}
                  </div>
                </div>
              ) : null}

              {disallowingLaws.length > 0 ? (
                <div className="v2-company-kv-row">
                  <span className="v2-company-kv-label">
                    {tLocale(locale, "v2.ui.7314a1cb", "Disallowed by Laws")}
                  </span>
                  <div className="v2-pill-flow">
                    {disallowingLaws.map((law: LawRecord) => (
                      <EntityPill
                        key={law.key}
                        label={entityText(i18n, law, "name", law.key)}
                        colorGroup={4}
                        iconSrc={lawIconUrl(law.icon)}
                        href={buildHref(`/law/${encodeURIComponent(law.key)}`)}
                        onClick={(e) => handleLinkClick(e, `/law/${encodeURIComponent(law.key)}`)}
                      />
                    ))}
                  </div>
                </div>
              ) : null}

              {removingLaws.length > 0 ? (
                <div className="v2-company-kv-row">
                  <span className="v2-company-kv-label">
                    {tLocale(locale, "v2.ui.06336f90", "Removed on Enact")}
                  </span>
                  <div className="v2-pill-flow">
                    {removingLaws.map((law: LawRecord) => (
                      <EntityPill
                        key={law.key}
                        label={entityText(i18n, law, "name", law.key)}
                        colorGroup={4}
                        iconSrc={lawIconUrl(law.icon)}
                        href={buildHref(`/law/${encodeURIComponent(law.key)}`)}
                        onClick={(e) => handleLinkClick(e, `/law/${encodeURIComponent(law.key)}`)}
                      />
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* Layer 3: Source Verification */}
        <details className="v2-econ-footnote">
          <summary>
            {t("board.economy.sourceData", "Source Definition Metadata")}
          </summary>
          <dl className="v2-econ-facts" style={{ marginTop: 10 }}>
            <div className="v2-econ-fact">
              <dt>{t("board.economy.internalKey", "Internal Key")}</dt>
              <dd>{activeBuilding.key}</dd>
            </div>
            <div className="v2-econ-fact">
              <dt>{t("board.economy.sourceFile", "Source File")}</dt>
              <dd>{activeBuilding.source_file || t("ui.none", "None")}</dd>
            </div>
            {activeBuilding.city_type ? (
              <div className="v2-econ-fact">
                <dt>{tLocale(locale, "v2.ui.45ec5650", "City Type")}</dt>
                <dd>{activeBuilding.city_type}</dd>
              </div>
            ) : null}
          </dl>
        </details>
      </div>
    );
  }

  // ==========================================================================
  // Overview Board (/building)
  // ==========================================================================
  return (
    <div className="v2-econ-shell">
      <header className="v2-econ-head">
        <div>
          <h1>{t("nav.building", "Buildings")}</h1>
          <p>
            {tLocale(locale, "v2.ui.83479264", "Browse all buildings by category, inspect interactive production method combinations, and jump directly to Output Calculator or Resource Maps.")}
          </p>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {isRouteSupportedBySite(manifest, "/building/output") ? (
            <a
              className="v2-econ-action-link"
              href={buildHref("/building/output")}
              onClick={(e) => handleLinkClick(e, "/building/output")}
            >
              <LucideIcon name="calculator" size={15} />
              <span>{t("nav.outputCalculator", "Output Calculator")}</span>
            </a>
          ) : null}
          {isRouteSupportedBySite(manifest, "/building/planner") ? (
            <a
              className="v2-econ-action-link is-secondary"
              href={buildHref("/building/planner")}
              onClick={(e) => handleLinkClick(e, "/building/planner")}
            >
              <LucideIcon name="factory" size={15} />
              <span>{t("nav.industryPlanner", "Industry Planner")}</span>
            </a>
          ) : null}
        </div>
      </header>

      <div className="v2-econ-toolbar">
        <div className="v2-econ-search-wrap">
          <span className="v2-econ-search-icon">
            <LucideIcon name="search" size={15} />
          </span>
          <input
            type="search"
            className="v2-econ-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("board.economy.searchPlaceholder", "Search building name, key, or group…")}
            aria-label={tLocale(locale, "v2.ui.080ee2be", "Search buildings")}
          />
          {searchQuery ? (
            <button
              type="button"
              className="v2-econ-search-clear"
              onClick={() => setSearchQuery("")}
              aria-label={tLocale(locale, "board.prestige.clearSearch", "Clear")}
            >
              <LucideIcon name="x" size={14} />
            </button>
          ) : null}
        </div>

        {hasIntrinsicModChanges ? (
          <div className="v2-econ-filter-group" role="group" aria-label={tLocale(locale, "v2.ui.4bb809eb", "Mod changes")}>
            <button
              type="button"
              className="v2-econ-chip"
              aria-pressed={modKinds.has("added")}
              onClick={() => toggleModKind("added")}
            >
              {t("filter.vcAdded", "Mod Added")}
            </button>
            <button
              type="button"
              className="v2-econ-chip"
              aria-pressed={modKinds.has("adjusted")}
              onClick={() => toggleModKind("adjusted")}
            >
              {t("filter.vcAdjusted", "Mod Adjusted")}
            </button>
          </div>
        ) : null}

        <strong className="v2-econ-count">
          {tLocale(locale, "v2.ui.ac7a4f27", "{v0} buildings", { v0: formatNumber(filteredTotal, locale, 0) })}
        </strong>
      </div>

      {groupedBoard.length > 1 ? (
        <div className="v2-econ-filter-bar v2-building-cat-bar" role="group" aria-label={tLocale(locale, "v2.ui.6a89e2a7", "Building categories")}>
          <button
            type="button"
            className="v2-econ-chip"
            aria-pressed={selectedBoardGroup === "all"}
            onClick={() => setSelectedBoardGroup("all")}
          >
            <span>{tLocale(locale, "v2.ui.853d9ecb", "All")}</span>
            <span className="v2-econ-seg-count">{formatNumber(allGroupTotal, locale, 0)}</span>
          </button>
          {groupedBoard.map((grp) => (
            <button
              key={grp.key}
              type="button"
              className="v2-econ-chip"
              aria-pressed={selectedBoardGroup === grp.key}
              onClick={() =>
                setSelectedBoardGroup((prev) => (prev === grp.key ? "all" : grp.key))
              }
            >
              <span>{grp.label}</span>
              <span className="v2-econ-seg-count">{formatNumber(grp.buildings.length, locale, 0)}</span>
            </button>
          ))}
        </div>
      ) : null}

      {loading && buildings.length === 0 ? (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.05b84983", "Loading buildings…")}
          </p>
        </div>
      ) : visibleGroupedBoard.length === 0 ? (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {t("v2.noResults", "No matching buildings.")}
          </p>
        </div>
      ) : (
        <div className="v2-econ-groups">
          {visibleGroupedBoard.map((grp) => (
            <section key={grp.key} className="v2-econ-group">
              <div className="v2-econ-group-head">
                <h2>{grp.label}</h2>
                <small>{formatNumber(grp.buildings.length, locale, 0)}</small>
              </div>
              <div className="v2-econ-wall-grid">
                {grp.buildings.map((building) => {
                  const name = entityText(i18n, building, "name", building.key);
                  const href = buildHref(`/building/${encodeURIComponent(building.key)}`);
                  const mod = normalizeModChange(building, route.siteId);
                  return (
                    <a
                      key={building.key}
                      className="v2-econ-wall-card"
                      href={href}
                      onClick={(e) =>
                        handleLinkClick(e, `/building/${encodeURIComponent(building.key)}`)
                      }
                    >
                      <EconomyImg icon={buildingIconUrls(building, route.siteId)} />
                      <span className="v2-econ-wall-name">{name}</span>
                      {mod ? (
                        <span className="v2-econ-wall-badge v2-tag is-vc">
                          {mod.source}
                        </span>
                      ) : null}
                    </a>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
