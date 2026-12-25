import React, { useEffect, useMemo, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { NestedTooltip } from "@/components/NestedTooltip";
import { EconomyImg } from "@/components/economy/EconomyImg";
import { WealthNeedsCharts } from "@/components/economy/WealthNeedsCharts";
import { useApp } from "@/core/app-context";
import {
  GOOD_CATEGORY_ORDER,
  NEEDS_SOL_TIERS,
  POP_NEED_WEALTH_RANGE,
  buildingIconUrls,
  companyIconUrls,
  formatWealthLevelRanges,
  getGoodCategoryLabel,
  getPrestigeGoodProfile,
  getSolTierForWealth,
  goodIconUrls,
  isPrestigeGoodGeneric,
  isPrestigeGoodHidden,
  normalizeNeedsSnapshot,
  parseGoodsSubRoute,
  prestigeGoodIconUrls,
  resolveGoodConsumptionTaxCost,
  solIconUrl,
  type GoodsSubRoute,
} from "@/core/domain/economy-boards-engine";
import {
  buildGoodBuildingPmReverseIndex,
  type GoodBuildingPmReverseEntry,
} from "@/core/domain/reverse-index-engine";
import { getReligionIconUrl } from "@/core/domain/culture-engine";
import { entityText, formatNumber, localizedCompare, tLocale, pickBilingualText } from "@/core/i18n";
import { normalizeModChange, siteDisplayTitle } from "@/core/site-manifest";
import { getLocaleConfig, isChineseLocale } from "@/core/locales-config";
import type {
  BuildingRecord,
  CompanyRecord,
  CultureRecord,
  GoodRecord,
  Locale,
  PrestigeGoodRecord,
  ProductionMethodGroupRecord,
  ProductionMethodRecord,
  ReligionRecord,
  TechnologyRecord,
} from "@/core/types";
import "@/styles/economy-boards.css";

function formatNum(value: number | null | undefined, locale: Locale, maxDigits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return tLocale(locale, "v2.ui.41bf91c9", "Not set");
  }
  return new Intl.NumberFormat(getLocaleConfig(locale).intlLocale, {
    maximumFractionDigits: maxDigits,
    useGrouping: false,
  }).format(Math.round(value * 100) / 100);
}

function formatPct(value: number | null | undefined, locale: Locale): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return tLocale(locale, "v2.ui.41bf91c9", "Not set");
  }
  return `${formatNum(value * 100, locale, 1)}%`;
}

function formatWealthCellParts(value: number): { lead: string; dim: string } {
  const rounded = Math.round(value);
  const formatted = rounded.toLocaleString("en-US");
  if (rounded >= 1_000_000) {
    const idx = formatted.lastIndexOf(",");
    if (idx > 0) return { lead: formatted.slice(0, idx), dim: formatted.slice(idx) };
  } else if (rounded > 10_000) {
    const idx = formatted.indexOf(",");
    if (idx > 0) return { lead: formatted.slice(0, idx), dim: formatted.slice(idx) };
  }
  return { lead: formatted, dim: "" };
}

export function GoodsBoardPage() {
  const { route, manifest, locale, dataset, i18n, ensureChunks, navigate, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const sub = parseGoodsSubRoute(route.routePath);

  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [modKinds, setModKinds] = useState<Set<string>>(() => new Set());

  // Prestige goods sub-board filters
  const [pgSearch, setPgSearch] = useState("");
  const [pgKind, setPgKind] = useState<"all" | "special" | "generic">("all");
  const [pgCategory, setPgCategory] = useState<string>("all");
  const [pgEffect, setPgEffect] = useState<"all" | "military" | "building" | "needs" | "trade">("all");
  const [pgGroupBy, setPgGroupBy] = useState<"baseGood" | "category" | "none">("baseGood");
  const [pgSort, setPgSort] = useState<"name" | "companies" | "price">("name");
  const [expandAllConsumers, setExpandAllConsumers] = useState(false);
  const [pgMobileFiltersOpen, setPgMobileFiltersOpen] = useState(false);

  // Needs comparison toggle & Wealth view mode
  const [compareBaseline, setCompareBaseline] = useState(false);
  const [wealthViewMode, setWealthViewMode] = useState<"table" | "line" | "pie">("table");
  const [pmEraFilter, setPmEraFilter] = useState<"all" | number>("all");
  const [pmCatFilter, setPmCatFilter] = useState<string>("all");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const chunks =
      sub.panel === "needs" || sub.panel === "wealth"
        ? ["goods", "needs"]
        : ["goods", "building", "company", "culture", "religion", "technology"];
    ensureChunks(chunks).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks, sub.panel]);

  useEffect(() => {
    setExpandAllConsumers(false);
    setPmEraFilter("all");
    setPmCatFilter("all");
  }, [sub.key, sub.panel]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const raf = requestAnimationFrame(() => {
      const nav = document.querySelector(".v2-econ-subnav") as HTMLElement | null;
      const activeTab = nav?.querySelector(".v2-econ-subnav-tab.is-active") as HTMLElement | null;
      if (nav && activeTab) {
        const targetLeft = activeTab.offsetLeft + activeTab.offsetWidth - nav.clientWidth + 8;
        if (targetLeft > 0) nav.scrollLeft = targetLeft;
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [sub.panel, loading]);

  const goods = dataset?.goods ?? [];
  const prestigeGoods = dataset?.prestigeGoods ?? [];
  const buildings = dataset?.buildings ?? [];
  const pmGroups = dataset?.productionMethodGroups ?? [];
  const productionMethods = dataset?.productionMethods ?? [];
  const technologies = dataset?.technologies ?? [];
  const companies = dataset?.companies ?? [];
  const cultures = dataset?.cultures ?? [];
  const religions = dataset?.religions ?? [];
  const needsData = dataset?.needsData ?? null;

  const goodByKey = useMemo(() => new Map<string, GoodRecord>(goods.map((g) => [g.key, g])), [goods]);
  const goodsByPopNeedKey = useMemo(() => {
    const map = new Map<string, Array<{ good: GoodRecord; weight?: number | null; isDefault?: boolean }>>();
    for (const g of goods) {
      for (const n of g.pop_needs || []) {
        if (!n?.key) continue;
        const list = map.get(n.key) || [];
        list.push({ good: g, weight: n.weight, isDefault: n.is_default });
        map.set(n.key, list);
      }
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault)) ||
          Number(b.weight ?? 0) - Number(a.weight ?? 0) ||
          localizedCompare(
            entityText(i18n, a.good, "name", a.good.key),
            entityText(i18n, b.good, "name", b.good.key),
            locale,
          ),
      );
    }
    return map;
  }, [goods, i18n, locale]);
  const prestigeByKey = useMemo(
    () => new Map<string, PrestigeGoodRecord>(prestigeGoods.map((p) => [p.key, p])),
    [prestigeGoods],
  );
  const buildingByKey = useMemo(
    () => new Map<string, BuildingRecord>(buildings.map((b) => [b.key, b])),
    [buildings],
  );
  const pmGroupByKey = useMemo(
    () => new Map<string, ProductionMethodGroupRecord>(pmGroups.map((g) => [g.key, g])),
    [pmGroups],
  );
  const pmByKey = useMemo(
    () => new Map<string, ProductionMethodRecord>(productionMethods.map((m) => [m.key, m])),
    [productionMethods],
  );
  const techByKey = useMemo(
    () => new Map<string, TechnologyRecord>(technologies.map((tech) => [tech.key, tech])),
    [technologies],
  );
  const companyByKey = useMemo(
    () => new Map<string, CompanyRecord>(companies.map((c) => [c.key, c])),
    [companies],
  );
  const cultureByKey = useMemo(
    () => new Map<string, CultureRecord>(cultures.map((c) => [c.key, c])),
    [cultures],
  );
  const religionByKey = useMemo(
    () => new Map<string, ReligionRecord>(religions.map((r) => [r.key, r])),
    [religions],
  );

  const visiblePrestige = useMemo(
    () => prestigeGoods.filter((p) => !isPrestigeGoodHidden(p)),
    [prestigeGoods],
  );

  const activeGood = sub.panel === "list" && sub.key ? goodByKey.get(sub.key) || null : null;
  const activePrestige =
    sub.panel === "prestige" && sub.key ? prestigeByKey.get(sub.key) || null : null;

  // Sub-board document.title strictly aligned with AGENTS.md Section 3.4
  useEffect(() => {
    const siteName = siteDisplayTitle(manifest, locale);
    if (sub.panel === "prestige") {
      const subTitle = t("board.needs.prestigeGoods", "Prestige Goods");
      if (activePrestige) {
        const pName = entityText(i18n, activePrestige, "name", activePrestige.key);
        document.title = `${pName} - ${subTitle} - ${siteName}`;
      } else {
        document.title = `${subTitle} - ${siteName}`;
      }
      return;
    }
    if (sub.panel === "needs") {
      document.title = `${t("board.needs.populationNeeds", "Pop Needs")} - ${siteName}`;
      return;
    }
    if (sub.panel === "wealth") {
      document.title = `${t("board.needs.wealthNeedsTable", "Wealth Needs Table")} - ${siteName}`;
      return;
    }
    const boardTitle = t("nav.goods", "Goods");
    if (activeGood) {
      const gName = entityText(i18n, activeGood, "name", activeGood.key);
      document.title = `${gName} - ${boardTitle} - ${siteName}`;
    } else {
      document.title = `${boardTitle} - ${siteName}`;
    }
  }, [manifest, locale, sub.panel, activeGood, activePrestige, i18n, t, isEn]);

  const handleLinkClick = (e: React.MouseEvent, targetPath: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(targetPath);
  };

  const toggleModKind = (kind: string) => {
    setModKinds((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  };

  const renderSubnav = () => {
    const tabs: Array<{ id: GoodsSubRoute["panel"]; path: string; label: string; count?: number }> = [
      {
        id: "list",
        path: "/goods",
        label: t("board.needs.goodsList", "Goods List"),
        count: goods.length || undefined,
      },
      ...(visiblePrestige.length > 0
        ? [
            {
              id: "prestige" as const,
              path: "/goods/prestige",
              label: t("board.needs.prestigeGoods", "Prestige Goods"),
              count: visiblePrestige.length,
            },
          ]
        : []),
      {
        id: "needs",
        path: "/goods/needs/substitutes",
        label: t("board.needs.populationNeeds", "Pop Needs"),
      },
      {
        id: "wealth",
        path: "/goods/needs/wealth",
        label: t("board.needs.wealthNeedsTable", "Wealth Needs Table"),
      },
    ];
    return (
      <nav className="v2-econ-subnav" aria-label={t("board.needs.goodsPanelAria", "Goods sections")}>
        {tabs.map((tab) => (
          <a
            key={tab.id}
            className={`v2-econ-subnav-tab ${sub.panel === tab.id ? "is-active" : ""}`}
            href={buildHref(tab.path)}
            aria-current={sub.panel === tab.id ? "page" : undefined}
            onClick={(e) => handleLinkClick(e, tab.path)}
          >
            <span>{tab.label}</span>
            {tab.count ? <span className="v2-econ-seg-count">{tab.count}</span> : null}
          </a>
        ))}
      </nav>
    );
  };

  // ==========================================================================
  // 1. Goods Detail (/goods/:key)
  // ==========================================================================
  if (sub.panel === "list" && sub.key) {
    if (loading && !activeGood) {
      return (
        <div className="v2-econ-shell">
          {renderSubnav()}
          <div className="v2-card">
            <p className="v2-muted" style={{ margin: 0 }}>
              {tLocale(locale, "v2.ui.18282aba", "Loading good data…")}
            </p>
          </div>
        </div>
      );
    }
    if (!activeGood) {
      return (
        <div className="v2-econ-shell">
          {renderSubnav()}
          <div className="v2-card">
            <p className="v2-muted" style={{ margin: "0 0 12px" }}>
              {tLocale(locale, "v2.ui.78bd84b1", "Good not found: {v0}", { v0: sub.key })}
            </p>
            <a
              className="v2-econ-action-link is-secondary"
              href={buildHref("/goods")}
              onClick={(e) => handleLinkClick(e, "/goods")}
            >
              <LucideIcon name="arrow-left" size={15} />
              <span>{tLocale(locale, "v2.ui.94850c84", "Back to Goods")}</span>
            </a>
          </div>
        </div>
      );
    }

    const goodName = entityText(i18n, activeGood, "name", activeGood.key);
    const goodDesc = entityText(i18n, activeGood, "description", "");
    const goodMod = normalizeModChange(activeGood, route.siteId);
    const price = activeGood.price ?? activeGood.cost;
    const taxInfo = resolveGoodConsumptionTaxCost(activeGood);
    const catLabel = getGoodCategoryLabel(activeGood.category, i18n);
    const yesNo = (v?: boolean) => (v ? t("ui.yes", "Yes") : t("ui.no", "No"));

    const variants = (activeGood.prestige_good_keys || [])
      .map((pk) => prestigeByKey.get(pk))
      .filter((p): p is PrestigeGoodRecord => Boolean(p && !isPrestigeGoodHidden(p)));

    const renderCulturePills = (refs?: Array<{ key: string; loc?: Record<string, string | undefined> }>) => {
      if (!refs || refs.length === 0) {
        return <span className="v2-muted" style={{ fontSize: "var(--text-sm)" }}>{t("ui.none", "None")}</span>;
      }
      return (
        <div className="v2-pill-flow">
          {refs.map((ref) => {
            const c = cultureByKey.get(ref.key);
            const label = c ? entityText(i18n, c, "name", ref.key) : entityText(i18n, ref, "name", ref.key);
            return (
              <EntityPill
                key={ref.key}
                label={label}
                colorGroup={10}
                iconSrc="/assets/concept-icons/state_homelands.png"
                href={buildHref(`/culture/${encodeURIComponent(ref.key)}`)}
                onClick={(e) => handleLinkClick(e, `/culture/${encodeURIComponent(ref.key)}`)}
              />
            );
          })}
        </div>
      );
    };

    const renderReligionPills = (refs?: Array<{ key: string; loc?: Record<string, string | undefined> }>) => {
      if (!refs || refs.length === 0) {
        return <span className="v2-muted" style={{ fontSize: "var(--text-sm)" }}>{t("ui.none", "None")}</span>;
      }
      return (
        <div className="v2-pill-flow">
          {refs.map((ref) => {
            const r = religionByKey.get(ref.key);
            const label = r ? entityText(i18n, r, "name", ref.key) : entityText(i18n, ref, "name", ref.key);
            return (
              <EntityPill
                key={ref.key}
                label={label}
                colorGroup={10}
                iconSrc={getReligionIconUrl(r, route.siteId)}
                href={buildHref(`/religion/${encodeURIComponent(ref.key)}`)}
                onClick={(e) => handleLinkClick(e, `/religion/${encodeURIComponent(ref.key)}`)}
              />
            );
          })}
        </div>
      );
    };

    return (
      <div className="v2-econ-shell">
        {renderSubnav()}
        <div className="v2-econ-topbar">
          <a
            className="v2-econ-action-link is-secondary"
            href={buildHref("/goods")}
            onClick={(e) => handleLinkClick(e, "/goods")}
          >
            <LucideIcon name="arrow-left" size={15} />
            <span>{tLocale(locale, "v2.ui.32cde771", "All Goods")}</span>
          </a>
          <nav className="v2-econ-crumbs" aria-label={tLocale(locale, "v2.ui.84875c27", "Breadcrumb")}>
            <a href={buildHref("/goods")} onClick={(e) => handleLinkClick(e, "/goods")}>
              {t("nav.goods", "Goods")}
            </a>
            <span aria-hidden="true">/</span>
            <span>{goodName}</span>
          </nav>
        </div>

        {/* Layer 1: Hero */}
        <section className="v2-econ-hero">
          <div className="v2-econ-hero-main">
            <EconomyImg className="v2-econ-hero-icon" icon={goodIconUrls(activeGood, route.siteId)} />
            <div className="v2-econ-hero-titles">
              <div className="v2-econ-hero-title-line">
                <h1>{goodName}</h1>
                <span className="v2-econ-hero-key">{activeGood.key}</span>
              </div>
              <div className="v2-econ-meta-row">
                <span className="v2-econ-meta-pill is-accent">
                  £{formatNum(price, locale)}
                </span>
                <span className="v2-econ-meta-pill">{catLabel}</span>
                {activeGood.is_local ? (
                  <span className="v2-econ-meta-pill">{t("board.economy.localGood", "Local Good")}</span>
                ) : null}
                {activeGood.fixed_price ? (
                  <span className="v2-econ-meta-pill">{t("board.economy.fixedPrice", "Fixed Price")}</span>
                ) : null}
                {goodMod ? (
                  <span className="v2-tag is-accent">
                    {goodMod.source} {goodMod.kind === "added" ? (tLocale(locale, "v2.ui.7bbf0212", "New")) : (tLocale(locale, "v2.ui.064b1dc6", "Adjusted"))}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
          {goodDesc ? <p className="v2-econ-hero-desc">{goodDesc}</p> : null}
        </section>

        {/* Layer 1: Core Properties */}
        <section className="v2-econ-section">
          <div className="v2-econ-section-head">
            <h2>{t("board.economy.basicProperties", "Basic Properties")}</h2>
          </div>
          <dl className="v2-econ-facts">
            <div className="v2-econ-fact">
              <dt>{t("board.economy.standardPrice", "Base Price")}</dt>
              <dd>£{formatNum(price, locale)}</dd>
            </div>
            <div className="v2-econ-fact">
              <dt>{t("board.economy.goodsCategory", "Category")}</dt>
              <dd>{catLabel}</dd>
            </div>
            <div className="v2-econ-fact">
              <dt>{t("board.economy.tradeable", "Tradeable")}</dt>
              <dd>{yesNo(activeGood.tradeable)}</dd>
            </div>
            <div className="v2-econ-fact">
              <dt>{t("board.economy.localGood", "Local Good")}</dt>
              <dd>{yesNo(activeGood.is_local)}</dd>
            </div>
            <div className="v2-econ-fact">
              <dt>{t("board.economy.fixedPrice", "Fixed Price")}</dt>
              <dd>{yesNo(activeGood.fixed_price)}</dd>
            </div>
            <div className="v2-econ-fact">
              <dt>{t("board.economy.prestigeFactor", "Prestige Factor")}</dt>
              <dd>{formatNum(activeGood.prestige_factor, locale)}</dd>
            </div>
            <div className="v2-econ-fact">
              <dt>{t("board.economy.tradedQuantity", "Traded Quantity")}</dt>
              <dd>{formatNum(activeGood.traded_quantity, locale)}</dd>
            </div>
            <div className="v2-econ-fact">
              <dt>{t("board.economy.convoyCostMultiplier", "Convoy Cost Mult")}</dt>
              <dd>{formatNum(activeGood.convoy_cost_multiplier, locale)}</dd>
            </div>
            <div className="v2-econ-fact">
              <dt>{t("board.economy.obsessionChance", "Obsession Chance")}</dt>
              <dd>{formatNum(activeGood.obsession_chance, locale)}</dd>
            </div>
            <div className="v2-econ-fact">
              <dt>{t("board.economy.consumptionTaxAuthorityCost", "Consumption Tax Cost")}</dt>
              <dd>
                {taxInfo.taxable && taxInfo.cost !== null
                  ? t(
                      "board.economy.authorityAmount",
                      tLocale(locale, "v2.ui.0f596a06", "{v0} Authority", { v0: formatNum(taxInfo.cost, locale, 0) }),
                      { value: formatNum(taxInfo.cost, locale, 0) },
                    ).replace(/(\d)(权威)/g, "$1 $2")
                  : t("board.economy.noConsumptionTax", "Cannot tax")}
              </dd>
            </div>
            <div className="v2-econ-fact">
              <dt>{t("board.economy.popConsumptionInfrastructure", "Pop Consumption Infra")}</dt>
              <dd>{yesNo(activeGood.pop_consumption_can_add_infrastructure)}</dd>
            </div>
          </dl>
        </section>

        {/* Layer 2: Buildings & Production Methods Supply & Demand (Reverse Index) */}
        {(() => {
          const revIndex = buildGoodBuildingPmReverseIndex(activeGood.key, {
            buildings,
            pmGroupByKey,
            pmByKey,
            techByKey,
            fallbackProducerRefs: activeGood.producing_buildings,
            fallbackConsumerRefs: activeGood.consuming_buildings,
          });
          const filterList = (list: GoodBuildingPmReverseEntry[]) =>
            list
              .filter((item) => pmCatFilter === "all" || item.categoryKey === pmCatFilter)
              .map((item) => {
                if (pmEraFilter === "all") return item;
                if (item.pms.length === 0) return item.minEra === pmEraFilter ? item : null;
                const matchedPms = item.pms.filter((p) => p.era === pmEraFilter);
                return matchedPms.length > 0 ? { ...item, pms: matchedPms } : null;
              })
              .filter((x): x is GoodBuildingPmReverseEntry => Boolean(x));

          const filteredProducers = filterList(revIndex.producers);
          const filteredConsumers = filterList(revIndex.consumers);
          const catLabelMap: Record<string, string> = {
            industry: t("v2.goods.cat.industry", "Industry"),
            agriculture: t("v2.goods.cat.agriculture", "Agriculture"),
            resources: t("v2.goods.cat.resources", "Resources"),
            infrastructure: t("v2.goods.cat.infrastructure", "Infrastructure"),
            government: t("v2.goods.cat.government", "Government"),
            military: t("v2.goods.cat.military", "Military"),
            urban: t("v2.goods.cat.urban", "Urban"),
            other: t("v2.goods.cat.other", "Other"),
          };

          const renderReverseRows = (
            entries: GoodBuildingPmReverseEntry[],
            direction: "produce" | "consume",
          ) => {
            if (entries.length === 0) {
              return (
                <span className="v2-muted" style={{ fontSize: "var(--text-sm)" }}>
                  {t("ui.none", "None")}
                </span>
              );
            }
            const sign = direction === "produce" ? "+" : "-";
            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {entries.map((item) => {
                  const b = item.building;
                  const bName = b ? entityText(i18n, b, "name", item.buildingKey) : item.buildingKey;
                  const bTip = (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <span className="v2-muted">
                        {catLabelMap[item.categoryKey] || item.categoryKey} ·{" "}
                        {item.minEra > 0
                          ? t("v2.goods.eraTag", "Era {n}", { n: item.minEra })
                          : t("v2.goods.eraStart", "Starting")}
                      </span>
                      {item.pms.length > 0 ? (
                        <ul style={{ margin: 0, paddingLeft: 16 }}>
                          {item.pms.slice(0, 8).map((p) => (
                            <li key={p.pmKey} className="tnum">
                              {entityText(i18n, p.pm, "name", p.pmKey)}: {sign}
                              {formatNum(p.amount, locale, 1)}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  );
                  return (
                    <div key={item.buildingKey} className="v2-good-rev-row">
                      <div className="v2-good-rev-building">
                        <NestedTooltip title={bName} content={bTip}>
                          <EntityPill
                            label={bName}
                            colorGroup={3}
                            iconSrc={buildingIconUrls(b ?? undefined, route.siteId, item.buildingKey).src}
                            href={buildHref(`/building/${encodeURIComponent(item.buildingKey)}`)}
                            onClick={(e) => handleLinkClick(e, `/building/${encodeURIComponent(item.buildingKey)}`)}
                          />
                        </NestedTooltip>
                      </div>
                      <div className="v2-pill-flow" style={{ minWidth: 0 }}>
                        {item.pms.map((p) => {
                          const pmName = entityText(i18n, p.pm, "name", p.pmKey);
                          const unlockNames = p.unlockTechKeys
                            .map((tk) => {
                              const tr = techByKey.get(tk);
                              return tr ? entityText(i18n, tr, "name", tk) : tk;
                            })
                            .filter(Boolean);
                          const pmTip = (
                            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                              <strong className="tnum">
                                {direction === "produce"
                                  ? t("v2.goods.pmOutputs", "Output per level: +{val}", {
                                      val: formatNum(p.amount, locale, 1),
                                    })
                                  : t("v2.goods.pmInputs", "Input per level: -{val}", {
                                      val: formatNum(p.amount, locale, 1),
                                    })}
                              </strong>
                              <span className="v2-muted">
                                {unlockNames.length > 0
                                  ? t("v2.goods.pmTechReq", "Requires: {techs}", {
                                      techs: unlockNames.join(", "),
                                    })
                                  : t("v2.goods.eraStart", "Starting")}
                              </span>
                            </div>
                          );
                          return (
                            <NestedTooltip key={`${item.buildingKey}:${p.pmKey}`} title={pmName} content={pmTip}>
                              <EntityPill
                                label={`${pmName} (${sign}${formatNum(p.amount, locale, 1)})`}
                                colorGroup={3}
                                href={buildHref(`/building/${encodeURIComponent(item.buildingKey)}`)}
                                onClick={(e) => handleLinkClick(e, `/building/${encodeURIComponent(item.buildingKey)}`)}
                              />
                            </NestedTooltip>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          };

          const prodPmCount = filteredProducers.reduce((s, r) => s + r.pms.length, 0);
          const consPmCount = filteredConsumers.reduce((s, r) => s + r.pms.length, 0);

          return (
            <section className="v2-econ-section">
              <div className="v2-econ-section-head" style={{ flexWrap: "wrap", gap: 8 }}>
                <h2>{tLocale(locale, "v2.ui.8bf202df", "Supply & Industrial Demand")}</h2>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                  {revIndex.availableEras.length > 1 ? (
                    <div style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }} role="group" aria-label={t("v2.goods.filterEraAria", "Filter by era")}>
                      <button
                        type="button"
                        className={`v2-btn is-sm ${pmEraFilter === "all" ? "is-primary" : ""}`}
                        style={{ height: 24, fontSize: "12px", padding: "0 8px" }}
                        aria-pressed={pmEraFilter === "all"}
                        onClick={() => setPmEraFilter("all")}
                      >
                        {t("v2.goods.allEras", "All Eras")}
                      </button>
                      {revIndex.availableEras.map((era) => (
                        <button
                          key={era}
                          type="button"
                          className={`v2-btn is-sm ${pmEraFilter === era ? "is-primary" : ""}`}
                          style={{ height: 24, fontSize: "12px", padding: "0 8px" }}
                          aria-pressed={pmEraFilter === era}
                          onClick={() => setPmEraFilter(era)}
                        >
                          {era === 0
                            ? t("v2.goods.eraStart", "Starting")
                            : t("v2.goods.eraTag", "Era {n}", { n: era })}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {revIndex.availableCategories.length > 1 ? (
                    <select
                      className="v2-select"
                      style={{ height: 26, fontSize: "12px" }}
                      value={pmCatFilter}
                      aria-label={t("v2.goods.filterCategoryAria", "Filter by building category")}
                      onChange={(e) => setPmCatFilter(e.target.value)}
                    >
                      <option value="all">{t("v2.goods.allCategories", "All Categories")}</option>
                      {revIndex.availableCategories.map((cat) => (
                        <option key={cat} value={cat}>
                          {catLabelMap[cat] || cat}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>
              </div>
              <div className="v2-company-kv-list">
                <div className="v2-company-kv-row" style={{ alignItems: "flex-start" }}>
                  <span className="v2-company-kv-label">
                    {t("board.economy.producingBuildings", "Producing Buildings")}
                    <small className="v2-muted tnum" style={{ display: "block", fontWeight: 400 }}>
                      {t("v2.goods.buildingPmCount", "{b} buildings · {pm} PMs", {
                        b: filteredProducers.length,
                        pm: prodPmCount,
                      })}
                    </small>
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {renderReverseRows(filteredProducers, "produce")}
                  </div>
                </div>
                <div className="v2-company-kv-row" style={{ alignItems: "flex-start" }}>
                  <span className="v2-company-kv-label">
                    {t("board.economy.consumingBuildings", "Consuming Buildings")}
                    <small className="v2-muted tnum" style={{ display: "block", fontWeight: 400 }}>
                      {t("v2.goods.buildingPmCount", "{b} buildings · {pm} PMs", {
                        b: filteredConsumers.length,
                        pm: consPmCount,
                      })}
                    </small>
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {renderReverseRows(filteredConsumers, "consume")}
                  </div>
                </div>
              </div>
            </section>
          );
        })()}

        {/* Layer 2: Pop Needs (frameless block: cards sit directly on page surface) */}
        <section className="v2-econ-block">
          <div className="v2-econ-section-head">
            <h2>{t("board.economy.popNeeds", "Pop Needs")}</h2>
          </div>
          {(activeGood.pop_needs || []).length > 0 ? (
            <div className="v2-good-needs-grid">
              {(activeGood.pop_needs || []).map((need) => (
                <article key={need.key} className="v2-good-need-card">
                  <h3>
                    <span>{entityText(i18n, need, "name", need.key)}</span>
                    {need.is_default ? (
                      <span className="v2-tag is-accent">
                        {t("board.economy.defaultGood", "Default")}
                      </span>
                    ) : null}
                  </h3>
                  <dl className="v2-good-need-dl">
                    <div>
                      <dt>{t("board.economy.weight", "Weight")}</dt>
                      <dd>{formatNum(need.weight, locale)}</dd>
                    </div>
                    <div>
                      <dt>{t("board.economy.wealthLevels", "Wealth Levels")}</dt>
                      <dd>{formatWealthLevelRanges(need.wealth_levels, locale)}</dd>
                    </div>
                    <div>
                      <dt>{t("board.economy.minSupplyShare", "Min Supply Share")}</dt>
                      <dd>{formatPct(need.min_supply_share, locale)}</dd>
                    </div>
                    <div>
                      <dt>{t("board.economy.maxSupplyShare", "Max Supply Share")}</dt>
                      <dd>{formatPct(need.max_supply_share, locale)}</dd>
                    </div>
                    <div>
                      <dt>{t("board.economy.obsessionDemandMinimum", "Obsession Min")}</dt>
                      <dd>{formatNum(need.obsession_demand_min, locale)}</dd>
                    </div>
                    <div>
                      <dt>{t("board.economy.obsessionDemandMultiplier", "Obsession Mult")}</dt>
                      <dd>{formatNum(need.obsession_demand_mult, locale)}</dd>
                    </div>
                    <div>
                      <dt>{t("board.economy.prestigeDemandIncrease", "Prestige Increase")}</dt>
                      <dd>{formatPct(need.prestige_goods_demand_increase, locale)}</dd>
                    </div>
                  </dl>
                  {(goodsByPopNeedKey.get(need.key)?.length || 0) > 1 ? (
                    <div className="v2-good-need-peers">
                      <span className="v2-good-need-peers-label">
                        {tLocale(locale, "v2.ui.3af94c03", "Other goods in this need")}
                      </span>
                      <div className="v2-good-need-peers-list">
                        {(goodsByPopNeedKey.get(need.key) || []).map((peer) => {
                          const isSelf = peer.good.key === activeGood.key;
                          const peerName = entityText(i18n, peer.good, "name", peer.good.key);
                          const wPct = Number.isFinite(peer.weight)
                            ? `${Math.round(Number(peer.weight) * 100)}%`
                            : "";
                          if (isSelf) {
                            return (
                              <span key={peer.good.key} className="v2-good-need-peer is-self">
                                <EconomyImg icon={goodIconUrls(peer.good, route.siteId)} />
                                <span>{peerName}</span>
                                {wPct ? <small>{wPct}</small> : null}
                              </span>
                            );
                          }
                          return (
                            <a
                              key={peer.good.key}
                              className="v2-good-need-peer"
                              href={buildHref(`/goods/${encodeURIComponent(peer.good.key)}`)}
                              onClick={(e) =>
                                handleLinkClick(e, `/goods/${encodeURIComponent(peer.good.key)}`)
                              }
                            >
                              <EconomyImg icon={goodIconUrls(peer.good, route.siteId)} />
                              <span>{peerName}</span>
                              {wPct ? <small>{wPct}</small> : null}
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          ) : (
            <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
              {t("ui.none", "None")}
            </p>
          )}
        </section>

        {/* Layer 2: Cultural Obsessions & Religious Taboos */}
        <section className="v2-econ-section">
          <div className="v2-econ-section-head">
            <h2>{tLocale(locale, "v2.ui.87ed61e6", "Cultural & Religious Relations")}</h2>
          </div>
          <div className="v2-company-kv-list">
            <div className="v2-company-kv-row">
              <span className="v2-company-kv-label">
                {t("board.economy.obsessedCultures", "Obsessed Cultures")}
              </span>
              {renderCulturePills(activeGood.obsessed_cultures)}
            </div>
            <div className="v2-company-kv-row">
              <span className="v2-company-kv-label">
                {t("board.economy.startingObsessedCultures", "Starting Obsessions")}
              </span>
              {renderCulturePills(activeGood.starting_obsessed_cultures)}
            </div>
            <div className="v2-company-kv-row">
              <span className="v2-company-kv-label">
                {t("board.economy.tabooCultures", "Taboo Cultures")}
              </span>
              {renderCulturePills(activeGood.taboo_cultures)}
            </div>
            <div className="v2-company-kv-row">
              <span className="v2-company-kv-label">
                {t("board.economy.tabooReligions", "Taboo Religions")}
              </span>
              {renderReligionPills(activeGood.taboo_religions)}
            </div>
          </div>
        </section>

        {/* Layer 2: Prestige Good Variants (frameless block: cards sit directly on page surface) */}
        {variants.length > 0 ? (
          <section className="v2-econ-block">
            <div className="v2-econ-section-head">
              <h2>
                {t("board.economy.prestigeGoods", "Prestige Good Variants")}
              </h2>
              <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
                {variants.length}
              </span>
            </div>
            <div className="v2-good-needs-grid">
              {variants.map((variant) => {
                const vName = entityText(i18n, variant, "name", variant.key);
                const vMod = normalizeModChange(variant, route.siteId);
                return (
                  <article key={variant.key} className="v2-good-need-card">
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <a
                        className="v2-company-card-link"
                        href={buildHref(`/goods/prestige/${encodeURIComponent(variant.key)}`)}
                        onClick={(e) =>
                          handleLinkClick(e, `/goods/prestige/${encodeURIComponent(variant.key)}`)
                        }
                      >
                        <EconomyImg
                          style={{ height: 32, width: 32, objectFit: "contain" }}
                          icon={prestigeGoodIconUrls(variant, route.siteId, activeGood.key)}
                        />
                        <span>{vName}</span>
                      </a>
                      {vMod ? (
                        <span className="v2-tag is-accent">
                          {vMod.source} {vMod.kind === "added" ? (tLocale(locale, "v2.ui.7bbf0212", "New")) : (tLocale(locale, "v2.ui.064b1dc6", "Adjusted"))}
                        </span>
                      ) : null}
                    </div>
                    {(variant.companies || []).length > 0 ? (
                      <div className="v2-pill-flow">
                        {(variant.companies || []).map((coRef) => {
                          const co = companyByKey.get(coRef.key);
                          const label = co
                            ? entityText(i18n, co, "name", coRef.key)
                            : entityText(i18n, coRef, "name", coRef.key);
                          return (
                            <EntityPill
                              key={coRef.key}
                              label={label}
                              colorGroup={3}
                              iconSrc={companyIconUrls(co, route.siteId).src}
                              href={buildHref(`/company/${encodeURIComponent(coRef.key)}`)}
                              onClick={(e) =>
                                handleLinkClick(e, `/company/${encodeURIComponent(coRef.key)}`)
                              }
                            />
                          );
                        })}
                      </div>
                    ) : null}
                  </article>
                );
              })}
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
              <dd>{activeGood.key}</dd>
            </div>
            <div className="v2-econ-fact">
              <dt>{t("board.economy.sourceFile", "Source File")}</dt>
              <dd>{activeGood.source_file || t("ui.none", "None")}</dd>
            </div>
          </dl>
        </details>
      </div>
    );
  }

  // ==========================================================================
  // 2. Prestige Good Detail (/goods/prestige/:key)
  // ==========================================================================
  if (sub.panel === "prestige" && sub.key) {
    if (loading && !activePrestige) {
      return (
        <div className="v2-econ-shell">
          {renderSubnav()}
          <div className="v2-card">
            <p className="v2-muted" style={{ margin: 0 }}>
              {tLocale(locale, "v2.ui.aa70a8c2", "Loading prestige good…")}
            </p>
          </div>
        </div>
      );
    }
    if (!activePrestige || isPrestigeGoodHidden(activePrestige)) {
      return (
        <div className="v2-econ-shell">
          {renderSubnav()}
          <div className="v2-card">
            <p className="v2-muted" style={{ margin: "0 0 12px" }}>
              {tLocale(locale, "v2.ui.6341dc3f", "Prestige good not found: {v0}", { v0: sub.key })}
            </p>
            <a
              className="v2-econ-action-link is-secondary"
              href={buildHref("/goods/prestige")}
              onClick={(e) => handleLinkClick(e, "/goods/prestige")}
            >
              <LucideIcon name="arrow-left" size={15} />
              <span>{tLocale(locale, "v2.ui.c491ffef", "Back to Prestige Goods")}</span>
            </a>
          </div>
        </div>
      );
    }

    const pgName = entityText(i18n, activePrestige, "name", activePrestige.key);
    const pgDesc = entityText(i18n, activePrestige, "description", "");
    const baseGood = activePrestige.base_good_key ? goodByKey.get(activePrestige.base_good_key) || null : null;
    const profile = getPrestigeGoodProfile(activePrestige);
    const isGeneric = isPrestigeGoodGeneric(activePrestige);
    const pgMod = normalizeModChange(activePrestige, route.siteId);
    const siblings = visiblePrestige.filter(
      (item) => item.base_good_key === activePrestige.base_good_key && item.key !== activePrestige.key,
    );
    const consumers = (baseGood?.consuming_buildings || [])
      .map((ref) => buildingByKey.get(ref.key) || { key: ref.key, loc: ref.loc })
      .sort((a, b) =>
        localizedCompare(entityText(i18n, a, "name", a.key), entityText(i18n, b, "name", b.key), locale),
      );
    const visibleConsumers = expandAllConsumers || consumers.length <= 12 ? consumers : consumers.slice(0, 10);

    return (
      <div className="v2-econ-shell">
        {renderSubnav()}
        <div className="v2-econ-topbar">
          <a
            className="v2-econ-action-link is-secondary"
            href={buildHref("/goods/prestige")}
            onClick={(e) => handleLinkClick(e, "/goods/prestige")}
          >
            <LucideIcon name="arrow-left" size={15} />
            <span>{tLocale(locale, "v2.ui.199fe907", "All Prestige Goods")}</span>
          </a>
          <nav className="v2-econ-crumbs" aria-label={tLocale(locale, "v2.ui.84875c27", "Breadcrumb")}>
            <a href={buildHref("/goods")} onClick={(e) => handleLinkClick(e, "/goods")}>
              {t("nav.goods", "Goods")}
            </a>
            <span aria-hidden="true">/</span>
            <a href={buildHref("/goods/prestige")} onClick={(e) => handleLinkClick(e, "/goods/prestige")}>
              {t("board.needs.prestigeGoods", "Prestige Goods")}
            </a>
            <span aria-hidden="true">/</span>
            <span>{pgName}</span>
          </nav>
        </div>

        <section className="v2-econ-hero">
          <div className="v2-econ-hero-main">
            <EconomyImg
              className="v2-econ-hero-icon"
              icon={prestigeGoodIconUrls(activePrestige, route.siteId, activePrestige.base_good_key)}
            />
            <div className="v2-econ-hero-titles">
              <div className="v2-econ-hero-title-line">
                <h1>{pgName}</h1>
                <span className="v2-econ-hero-key">{activePrestige.key}</span>
              </div>
              <div className="v2-econ-meta-row">
                <span className={`v2-econ-meta-pill ${isGeneric ? "" : "is-accent"}`}>
                  {isGeneric
                    ? t("board.prestige.kindGeneric", "Generic")
                    : t("board.prestige.kindSpecial", "Unique")}
                </span>
                {baseGood ? (
                  <EntityPill
                    label={entityText(i18n, baseGood, "name", baseGood.key)}
                    colorGroup={3}
                    iconSrc={goodIconUrls(baseGood, route.siteId).src}
                    href={buildHref(`/goods/${encodeURIComponent(baseGood.key)}`)}
                    onClick={(e) => handleLinkClick(e, `/goods/${encodeURIComponent(baseGood.key)}`)}
                  />
                ) : null}
                {pgMod ? (
                  <span className="v2-tag is-vc">
                    {pgMod.source} {pgMod.kind === "added" ? (tLocale(locale, "v2.ui.7bbf0212", "New")) : (tLocale(locale, "v2.ui.064b1dc6", "Adjusted"))}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
          {pgDesc ? <p className="v2-econ-hero-desc">{pgDesc}</p> : null}
        </section>

        {/* Prestige Bonuses (only render dedicated bonus cards when military / building / trade bonuses exist) */}
        {profile && (profile.military || profile.building || profile.tradeAdvantage) ? (
          <section className="v2-econ-block">
            <div className="v2-econ-section-head">
              <h2>{t("tooltip.section.prestigeEffects", "Prestige Bonuses")}</h2>
            </div>
            <div className="v2-prestige-bonus-grid">
              {profile.military ? (
                <article className="v2-prestige-bonus-card">
                  <h3>{t("tooltip.prestigeEffect.military", "Military")}</h3>
                  <p>
                    {tLocale(locale, "v2.ui.efdb7c36", "Scales with prestige military supply share: Army Offense & Defense up to +15%, Morale Recovery up to +25%; Naval Hull/Crew Damage & Armor up to +10%.")}
                  </p>
                </article>
              ) : null}
              {profile.building ? (
                <article className="v2-prestige-bonus-card">
                  <h3>
                    <span>{t("tooltip.prestigeEffect.building", "Building Throughput")}</span>
                    {consumers.length > 0 ? <small className="v2-muted tnum">{consumers.length}</small> : null}
                  </h3>
                  <p>
                    {t(
                      "board.prestige.buildingBonusNote",
                      "Boosts building throughput when substituting standard input goods.",
                    )}
                  </p>
                  {consumers.length > 0 ? (
                    <>
                      <div className="v2-pill-flow">
                        {visibleConsumers.map((b) => {
                          const bIcon = buildingIconUrls(b as BuildingRecord, route.siteId, b.key);
                          return (
                            <EntityPill
                              key={b.key}
                              label={entityText(i18n, b, "name", b.key)}
                              colorGroup={3}
                              iconSrc={bIcon.src}
                              iconFallbackSrc={bIcon.fallback}
                              href={buildHref(`/building/${encodeURIComponent(b.key)}`)}
                              onClick={(e) => handleLinkClick(e, `/building/${encodeURIComponent(b.key)}`)}
                            />
                          );
                        })}
                      </div>
                      {consumers.length > 12 ? (
                        <button
                          type="button"
                          className="v2-econ-chip"
                          style={{ alignSelf: "flex-start" }}
                          onClick={() => setExpandAllConsumers((v) => !v)}
                        >
                          {expandAllConsumers
                            ? t("board.prestige.collapseBuildings", "Collapse")
                            : tLocale(locale, "v2.ui.98f289c0", "Show all {v0} buildings", { v0: consumers.length })}
                        </button>
                      ) : null}
                    </>
                  ) : null}
                </article>
              ) : null}
              {profile.tradeAdvantage ? (
                <article className="v2-prestige-bonus-card">
                  <h3>{t("tooltip.prestigeEffect.tradeAdvantage", "Trade Advantage")}</h3>
                  <p>
                    {t(
                      "tooltip.prestigeEffect.tradeAdvantageNote",
                      "Up to +25% Trade Advantage multiplier when Trade Centers use Prestige Merchant Marine.",
                    )}
                  </p>
                </article>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* Unified compact info table: Pop Needs + Producing Companies + Sibling Variants (zero empty-box nesting) */}
        <section className="v2-econ-section">
          <div className="v2-company-kv-list">
            {profile && profile.needs.length > 0 ? (
              <div className="v2-company-kv-row">
                <span className="v2-company-kv-label">
                  {t("tooltip.section.prestigeNeeds", "Pop Needs")}
                </span>
                <div className="v2-pill-flow">
                  {profile.needs.map(([needKey, tier]) => {
                    const needLabel = t(`tooltip.popNeed.${needKey}`, needKey);
                    const range = POP_NEED_WEALTH_RANGE[needKey] || `${tier}+`;
                    return (
                      <span key={needKey} className="v2-econ-meta-pill">
                        {needLabel} {range}
                      </span>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="v2-company-kv-row">
              <span className="v2-company-kv-label">
                {t("board.economy.producingCompanies", "Producing Companies")}
              </span>
              {(activePrestige.companies || []).length > 0 ? (
                <div className="v2-pill-flow">
                  {(activePrestige.companies || []).map((coRef) => {
                    const co = companyByKey.get(coRef.key);
                    const label = co
                      ? entityText(i18n, co, "name", coRef.key)
                      : entityText(i18n, coRef, "name", coRef.key);
                    const coIcon = companyIconUrls(co, route.siteId);
                    return (
                      <EntityPill
                        key={coRef.key}
                        label={label}
                        colorGroup={3}
                        iconSrc={coIcon.src}
                        iconFallbackSrc={coIcon.fallback}
                        href={buildHref(`/company/${encodeURIComponent(coRef.key)}`)}
                        onClick={(e) => handleLinkClick(e, `/company/${encodeURIComponent(coRef.key)}`)}
                      />
                    );
                  })}
                </div>
              ) : (
                <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                  {t("board.prestige.noCompanies", "No producing companies.")}
                </p>
              )}
            </div>

            {siblings.length > 0 ? (
              <div className="v2-company-kv-row">
                <span className="v2-company-kv-label">
                  {t(
                    "board.prestige.otherVariantsSameBase",
                    "Other Variants",
                  )}
                </span>
                <div className="v2-pill-flow">
                  {siblings.map((sib) => {
                    const sIcon = prestigeGoodIconUrls(sib, route.siteId, sib.base_good_key);
                    return (
                      <EntityPill
                        key={sib.key}
                        label={entityText(i18n, sib, "name", sib.key)}
                        colorGroup={3}
                        iconSrc={sIcon.src}
                        iconFallbackSrc={sIcon.fallback}
                        href={buildHref(`/goods/prestige/${encodeURIComponent(sib.key)}`)}
                        onClick={(e) => handleLinkClick(e, `/goods/prestige/${encodeURIComponent(sib.key)}`)}
                      />
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </section>
      </div>
    );
  }

  // ==========================================================================
  // 3. Pop Needs Substitutes & Wealth Table (/goods/needs/substitutes & /wealth)
  // ==========================================================================
  if (sub.panel === "needs" || sub.panel === "wealth") {
    const current = normalizeNeedsSnapshot(needsData?.current);
    const baseline = normalizeNeedsSnapshot(needsData?.baseline);
    const compareAvailable = Boolean(baseline);
    const compareActive = compareAvailable && compareBaseline;

    return (
      <div className="v2-econ-shell">
        {renderSubnav()}
        <header className="v2-econ-head">
          <div>
            <h1>
              {sub.panel === "wealth"
                ? t("board.needs.wealthNeedsTable", "Wealth Level Needs Table")
                : t("board.needs.populationNeeds", "Pop Needs & Goods Substitution")}
            </h1>
            <p>
              {sub.panel === "wealth"
                ? wealthViewMode === "line"
                  ? tLocale(locale, "v2.ui.f90d3e83", "Hover chart to inspect values at each wealth level; click legend items to toggle curves or hover a legend to focus.")
                  : wealthViewMode === "pie"
                    ? tLocale(locale, "v2.ui.44bd4ef1", "Drag the slider or pick a Standard of Living preset to inspect the consumption share breakdown at that wealth level.")
                    : t("board.needs.wealthNote", "Each column corresponds to a Wealth level (1–99).")
                        .replace(/大于(\d)/g, "大于 $1")
                        .replace(/达到(\d)/g, "达到 $1")
                        .replace(/(\d)的/g, "$1 的")
                        .replace(/(\d)后/g, "$1 后")
                : t("board.needs.substitutesNote", "Goods icons list default status, substitution weight, and min-max supply share across wealth ranges.")
                    .replace("灰色部分", "空白深色区域")}
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {sub.panel === "wealth" ? (
              <div className="v2-econ-seg" role="group" aria-label={tLocale(locale, "v2.ui.3b48f148", "Display format")}>
                {(
                  [
                    ["table", tLocale(locale, "v2.ui.100634a7", "Table")],
                    ["line", tLocale(locale, "v2.ui.e3973c10", "Line Chart")],
                    ["pie", tLocale(locale, "v2.ui.65e27466", "Share Pie")],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    className={`v2-econ-seg-btn ${wealthViewMode === m ? "is-active" : ""}`}
                    aria-pressed={wealthViewMode === m}
                    onClick={() => setWealthViewMode(m)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : null}
            {compareAvailable && (sub.panel === "needs" || wealthViewMode === "table") ? (
              <button
                type="button"
                className={`v2-econ-chip v2-needs-compare-btn ${compareActive ? "is-active" : ""}`}
                style={{ height: 36, padding: "0 12px" }}
                aria-pressed={compareActive}
                onClick={() => setCompareBaseline((v) => !v)}
              >
                <LucideIcon name="git-compare" size={14} />
                <span>{t("board.needs.compareOriginal", "Compare with Vanilla")}</span>
              </button>
            ) : null}
          </div>
        </header>

        {compareActive && (sub.panel === "needs" || wealthViewMode === "table") ? (
          <div className="v2-needs-diff-legend" role="note">
            <span className="v2-needs-diff-pill">
              <i className="is-inc" />
              <span>{t("board.needs.increaseLegend", "Increased vs Vanilla")}</span>
            </span>
            <span className="v2-needs-diff-pill">
              <i className="is-dec" />
              <span>{t("board.needs.decreaseLegend", "Decreased vs Vanilla")}</span>
            </span>
            <span className="v2-needs-diff-pill">
              <i className="is-add" />
              <span>{t("board.needs.addedLegend", "Added in Mod")}</span>
            </span>
            <span className="v2-muted" style={{ fontSize: 12.5, marginLeft: "auto" }}>
              {tLocale(locale, "v2.ui.a2cb2691", "Hover cells to inspect vanilla values")}
            </span>
          </div>
        ) : null}

        {loading && !current ? (
          <div className="v2-card">
            <p className="v2-muted" style={{ margin: 0 }}>
              {tLocale(locale, "v2.ui.e6dd0f6f", "Loading pop needs dataset…")}
            </p>
          </div>
        ) : !current ? (
          <div className="v2-card">
            <p className="v2-muted" style={{ margin: 0 }}>
              {t("board.needs.loadError", "Pop needs data unavailable.")}
            </p>
          </div>
        ) : sub.panel === "needs" ? (
          <>
            <div className="v2-needs-axis-legend" role="note">
              <span className="v2-needs-axis-legend-item">
                <i className="v2-needs-axis-swatch is-active-bar" aria-hidden="true" />
                <span>{pickBilingualText(locale, "彩色条＝生效区间", "Colored bar = Active range")}</span>
              </span>
              <span className="v2-needs-axis-legend-item">
                <i className="v2-needs-axis-swatch is-empty-track" aria-hidden="true" />
                <span>{pickBilingualText(locale, "空白深色轨道＝无需求", "Dark track = No demand")}</span>
              </span>
              <span className="v2-needs-axis-legend-item">
                <i className="v2-needs-axis-swatch is-callout" aria-hidden="true" />
                <span>{pickBilingualText(locale, "虚线标注框＝窄区间商品", "Dashed callout = Narrow-range goods")}</span>
              </span>
            </div>
            <div className="v2-needs-axis-wrap">
              <div className="v2-needs-axis">
                <div className="v2-needs-ruler-row" aria-hidden="true">
                  <div className="v2-needs-row-label">
                    <small>{tLocale(locale, "v2.ui.34ed10ee", "Wealth Scale")}</small>
                  </div>
                  <div className="v2-needs-ruler-track">
                    {[1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 99].map((lv) => (
                      <span
                        key={lv}
                        className="v2-needs-ruler-tick"
                        style={{ left: `${((lv - 1) / 99) * 100}%` }}
                      >
                        {lv}
                      </span>
                    ))}
                  </div>
                </div>
                {current.needs.map((need) => {
                  const [start, end] = need.range;
                  const leftPct = ((start - 1) / 99) * 100;
                  const widthPct = ((end - start + 1) / 99) * 100;
                  const isNarrow = end - start + 1 <= 26;
                  const placeCalloutLeft = leftPct > 55 || leftPct + widthPct > 65;
                  const baseNeed = baseline?.needs.find((n) => n.key === need.key);
                  const baseEntryMap = new Map((baseNeed?.entries || []).map((e) => [e.goods_key, e]));
                  const chipsNode = (need.entries || []).map((entry) => {
                    const g = goodByKey.get(entry.goods_key);
                    const gName = g ? entityText(i18n, g, "name", entry.goods_key) : entry.goods_key;
                    const isDef = need.default_good_key === entry.goods_key;
                    const baseEnt = baseEntryMap.get(entry.goods_key);
                    const isAdded = compareActive && !baseEnt;
                    const weightDiff =
                      compareActive && baseEnt && Number.isFinite(entry.weight) && Number.isFinite(baseEnt.weight)
                        ? Number(entry.weight) - Number(baseEnt.weight)
                        : 0;
                    const shareText =
                      Number.isFinite(entry.min_supply_share) && Number.isFinite(entry.max_supply_share)
                        ? `${Math.round(Number(entry.min_supply_share) * 100)}–${Math.round(Number(entry.max_supply_share) * 100)}%`
                        : "";
                    const weightText = Number.isFinite(entry.weight)
                      ? `${Math.round(Number(entry.weight) * 100)}%`
                      : "";
                    const detailParts = [
                      isDef ? (tLocale(locale, "v2.ui.35845dfd", "Def")) : "",
                      weightText,
                      shareText,
                    ].filter(Boolean);
                    const fullTitle = `${gName} (${detailParts.join(" · ")})`;
                    return (
                      <a
                        key={entry.goods_key}
                        className="v2-needs-good-chip"
                        href={buildHref(`/goods/${encodeURIComponent(entry.goods_key)}`)}
                        title={fullTitle}
                        onClick={(e) =>
                          handleLinkClick(e, `/goods/${encodeURIComponent(entry.goods_key)}`)
                        }
                      >
                        <EconomyImg icon={goodIconUrls(g || entry.goods_key, route.siteId)} />
                        <span className="v2-needs-good-name">{gName}</span>
                        {detailParts.length > 0 ? (
                          <span className="v2-muted">
                            ({isDef ? (tLocale(locale, "v2.ui.35845dfd", "Def")) : ""}
                            {isDef && (weightText || shareText) ? (tLocale(locale, "board.economy.listSeparator", ", ")) : ""}
                            {weightText}
                            {weightDiff !== 0 ? (
                              <span className={weightDiff > 0 ? "v2-needs-delta-inc" : "v2-needs-delta-dec"}>
                                {weightDiff > 0 ? `+${Math.round(weightDiff * 100)}%` : `${Math.round(weightDiff * 100)}%`}
                              </span>
                            ) : null}
                            {weightText && shareText ? " · " : ""}
                            {shareText})
                          </span>
                        ) : null}
                        {isAdded ? (
                          <span className="v2-needs-delta-add">{tLocale(locale, "v2.ui.7bbf0212", "New")}</span>
                        ) : null}
                      </a>
                    );
                  });

                  return (
                    <div key={need.key} className="v2-needs-row">
                      <div className="v2-needs-row-label">
                        <strong>{entityText(i18n, need, "name", need.key)}</strong>
                        <small>{tLocale(locale, "v2.ui.32d1ac27", "Wealth {v0}–{v1}", { v0: start, v1: end })}</small>
                      </div>
                      <div className="v2-needs-track">
                        {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((lv) => (
                          <span
                            key={lv}
                            className="v2-needs-gridline"
                            style={{ left: `${((lv - 1) / 99) * 100}%` }}
                            aria-hidden="true"
                          />
                        ))}
                        {isNarrow ? (
                          <div className={`v2-needs-narrow-row ${placeCalloutLeft ? "is-align-left" : ""}`}>
                            <div
                              className="v2-needs-bar is-exact-span"
                              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                              title={tLocale(locale, "v2.ui.32d1ac27", "Wealth {v0}–{v1}", { v0: start, v1: end })}
                            />
                            <span
                              className={`v2-needs-outside-connector ${placeCalloutLeft ? "is-left" : ""}`}
                              style={
                                placeCalloutLeft
                                  ? { left: `calc(${leftPct.toFixed(2)}% - 12px)` }
                                  : { left: `${(leftPct + widthPct).toFixed(2)}%` }
                              }
                              aria-hidden="true"
                            />
                            <div
                              className={`v2-needs-outside-callout ${placeCalloutLeft ? "is-left" : ""}`}
                              style={
                                placeCalloutLeft
                                  ? {
                                      marginRight: `calc(${(100 - leftPct).toFixed(2)}% + 12px)`,
                                      maxWidth: `calc(${leftPct.toFixed(2)}% - 20px)`,
                                    }
                                  : {
                                      marginLeft: `calc(${(leftPct + widthPct).toFixed(2)}% + 12px)`,
                                      maxWidth: `calc(100% - ${(leftPct + widthPct).toFixed(2)}% - 20px)`,
                                    }
                              }
                            >
                              {chipsNode}
                            </div>
                          </div>
                        ) : (
                          <div
                            className="v2-needs-bar"
                            style={{ marginLeft: `${leftPct}%`, width: `${widthPct}%` }}
                          >
                            {chipsNode}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Mobile-only clean stacked card list (zero horizontal clipping) */}
            <div className="v2-needs-mobile-list">
              {current.needs.map((need) => {
                const [start, end] = need.range;
                const leftPct = ((start - 1) / 99) * 100;
                const widthPct = ((end - start + 1) / 99) * 100;
                const baseNeed = baseline?.needs.find((n) => n.key === need.key);
                const baseEntryMap = new Map((baseNeed?.entries || []).map((e) => [e.goods_key, e]));
                return (
                  <article key={`m:${need.key}`} className="v2-needs-mobile-card">
                    <div className="v2-needs-mobile-head">
                      <strong>{entityText(i18n, need, "name", need.key)}</strong>
                      <span className="v2-econ-meta-pill tnum">
                        {tLocale(locale, "v2.ui.32d1ac27", "Wealth {v0}–{v1}", { v0: start, v1: end })}
                      </span>
                    </div>
                    <div className="v2-needs-mobile-range" aria-hidden="true">
                      <span style={{ left: `${leftPct}%`, width: `${Math.max(widthPct, 3)}%` }} />
                    </div>
                    <div className="v2-needs-mobile-goods">
                      {(need.entries || []).map((entry) => {
                        const g = goodByKey.get(entry.goods_key);
                        const gName = g ? entityText(i18n, g, "name", entry.goods_key) : entry.goods_key;
                        const isDef = need.default_good_key === entry.goods_key;
                        const baseEnt = baseEntryMap.get(entry.goods_key);
                        const isAdded = compareActive && !baseEnt;
                        const shareText =
                          Number.isFinite(entry.min_supply_share) && Number.isFinite(entry.max_supply_share)
                            ? `${Math.round(Number(entry.min_supply_share) * 100)}–${Math.round(Number(entry.max_supply_share) * 100)}%`
                            : "";
                        const weightText = Number.isFinite(entry.weight)
                          ? `${Math.round(Number(entry.weight) * 100)}%`
                          : "";
                        const parts = [isDef ? (tLocale(locale, "v2.ui.35845dfd", "Def")) : "", weightText, shareText].filter(Boolean);
                        return (
                          <a
                            key={entry.goods_key}
                            className="v2-needs-good-chip"
                            href={buildHref(`/goods/${encodeURIComponent(entry.goods_key)}`)}
                            onClick={(e) =>
                              handleLinkClick(e, `/goods/${encodeURIComponent(entry.goods_key)}`)
                            }
                          >
                            <EconomyImg icon={goodIconUrls(g || entry.goods_key, route.siteId)} />
                            <span className="v2-needs-good-name">{gName}</span>
                            {parts.length > 0 ? <span className="v2-muted">({parts.join(" · ")})</span> : null}
                            {isAdded ? <span className="v2-needs-delta-add">{tLocale(locale, "v2.ui.7bbf0212", "New")}</span> : null}
                          </a>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        ) : wealthViewMode !== "table" ? (
          <WealthNeedsCharts
            mode={wealthViewMode}
            needs={current.needs}
            packages={current.packages}
          />
        ) : (
          <>
            <div className="v2-needs-scroll-hint" aria-hidden="true">
              {tLocale(locale, "v2.ui.7ba920e1", "← Swipe horizontally to browse Wealth Lv.1–99 →")}
            </div>
            <div className="v2-needs-wealth-wrap">
              <table className="v2-needs-wealth-table">
              <thead>
                <tr className="v2-needs-wealth-head-levels">
                  <th>{t("board.needs.projectWealth", "Need / Wealth")}</th>
                  {current.packages.map((pkg) => {
                    const tier = getSolTierForWealth(pkg.level);
                    const isTierStart = tier.start === pkg.level && pkg.level > 1;
                    return (
                      <th
                        key={pkg.level}
                        className={`v2-sol-${tier.key}${isTierStart ? " is-tier-start" : ""}`}
                      >
                        {pkg.level}
                      </th>
                    );
                  })}
                </tr>
                <tr className="v2-needs-wealth-head-tiers">
                  <th>{t("board.needs.solTier", "SoL Tier")}</th>
                  {NEEDS_SOL_TIERS.map((tier) => {
                    const span = current.packages.filter(
                      (p) => p.level >= tier.start && p.level <= tier.end,
                    ).length;
                    if (span <= 0) return null;
                    return (
                      <th
                        key={tier.key}
                        colSpan={span}
                        className={`v2-sol-${tier.key}${tier.start > 1 ? " is-tier-start" : ""}`}
                      >
                        <span className="v2-sol-tier-head">
                          <EconomyImg icon={solIconUrl(tier.key)} className="v2-sol-icon" />
                          <span>{pickBilingualText(locale, tier.zh, tier.en)}</span>
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>{t("board.needs.politicalStrength", "Political Strength")}</strong></td>
                  {current.packages.map((pkg) => {
                    const isTierStart = NEEDS_SOL_TIERS.some((tier) => tier.start === pkg.level && pkg.level > 1);
                    const ps = pkg.political_strength;
                    const psText = Number.isFinite(ps)
                      ? Number(ps) < 1
                        ? Number(ps).toFixed(2)
                        : Number(ps) < 10 && !Number.isInteger(Number(ps))
                          ? Number(ps).toFixed(1)
                          : formatNum(ps, locale, 0)
                      : "—";
                    return (
                      <td key={pkg.level} className={isTierStart ? "is-tier-start" : undefined}>
                        {psText}
                      </td>
                    );
                  })}
                </tr>
                {current.needs.map((need) => (
                  <tr key={need.key}>
                    <td><strong>{entityText(i18n, need, "name", need.key)}</strong></td>
                    {current.packages.map((pkg) => {
                      const isTierStart = NEEDS_SOL_TIERS.some((tier) => tier.start === pkg.level && pkg.level > 1);
                      const val = pkg.values?.[need.key];
                      if (!Number.isFinite(val)) {
                        return (
                          <td key={pkg.level} className={`v2-muted${isTierStart ? " is-tier-start" : ""}`}>
                            —
                          </td>
                        );
                      }
                      const parts = formatWealthCellParts(Number(val));
                      const basePkg = compareActive ? baseline?.packages.find((p) => p.level === pkg.level) : null;
                      const baseVal = basePkg?.values?.[need.key];
                      const deltaCls =
                        compareActive && Number.isFinite(baseVal) && Number(val) !== Number(baseVal)
                          ? Number(val) > Number(baseVal)
                            ? "v2-needs-delta-inc"
                            : "v2-needs-delta-dec"
                          : compareActive && !Number.isFinite(baseVal)
                            ? "v2-needs-delta-add"
                            : "";
                      const cls = [deltaCls, isTierStart ? "is-tier-start" : ""].filter(Boolean).join(" ");
                      const baseTip =
                        compareActive && Number.isFinite(baseVal) && Number(val) !== Number(baseVal)
                          ? tLocale(locale, "v2.ui.8343e1aa", " (Vanilla: {v0})", { v0: baseVal })
                          : compareActive && !Number.isFinite(baseVal)
                            ? tLocale(locale, "v2.ui.99c92baf", " (Added in Mod)")
                            : "";
                      return (
                        <td
                          key={pkg.level}
                          className={cls || undefined}
                          title={`${getSolTierForWealth(pkg.level)[isChineseLocale(locale) ? "zh" : "en"]} · Lv ${pkg.level}: ${val}${baseTip}`}
                        >
                          {parts.lead}
                          {parts.dim ? <span className="v2-needs-num-dim">{parts.dim}</span> : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr className="v2-needs-wealth-total-row">
                  <td><strong>{t("board.needs.total", "Total")}</strong></td>
                  {current.packages.map((pkg) => {
                    const isTierStart = NEEDS_SOL_TIERS.some((tier) => tier.start === pkg.level && pkg.level > 1);
                    const total = current.needs.reduce((acc, n) => {
                      const v = pkg.values?.[n.key];
                      return Number.isFinite(v) ? acc + Number(v) : acc;
                    }, 0);
                    const parts = formatWealthCellParts(total);
                    const basePkg = compareActive ? baseline?.packages.find((p) => p.level === pkg.level) : null;
                    const baseTotal = basePkg
                      ? (baseline?.needs || []).reduce((acc, n) => {
                          const v = basePkg.values?.[n.key];
                          return Number.isFinite(v) ? acc + Number(v) : acc;
                        }, 0)
                      : null;
                    const deltaCls =
                      compareActive && baseTotal !== null && Math.round(total) !== Math.round(baseTotal)
                        ? total > baseTotal
                          ? "v2-needs-delta-inc"
                          : "v2-needs-delta-dec"
                        : "";
                    const cls = [deltaCls, isTierStart ? "is-tier-start" : ""].filter(Boolean).join(" ");
                    const totalBaseTip =
                      compareActive && baseTotal !== null && Math.round(total) !== Math.round(baseTotal)
                        ? tLocale(locale, "v2.ui.8343e1aa", " (Vanilla: {v0})", { v0: Math.round(baseTotal) })
                        : "";
                    return (
                      <td key={pkg.level} className={cls || undefined} title={`Lv ${pkg.level}: ${Math.round(total)}${totalBaseTip}`}>
                        <strong>
                          {parts.lead}
                          {parts.dim ? <span className="v2-needs-num-dim">{parts.dim}</span> : null}
                        </strong>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
            </div>
          </>
        )}
      </div>
    );
  }

  // ==========================================================================
  // 4. Prestige Goods Overview (/goods/prestige)
  // ==========================================================================
  if (sub.panel === "prestige") {
    const hasPgModChanges = visiblePrestige.some((p) => Boolean(normalizeModChange(p, route.siteId)));
    const filteredPg = visiblePrestige.filter((item) => {
      if (modKinds.size > 0) {
        const mod = normalizeModChange(item, route.siteId);
        if (!mod || !modKinds.has(mod.kind)) return false;
      }
      const isGen = isPrestigeGoodGeneric(item);
      if (pgKind === "special" && isGen) return false;
      if (pgKind === "generic" && !isGen) return false;
      const base = item.base_good_key ? goodByKey.get(item.base_good_key) : undefined;
      const cat = base?.category || "other";
      if (pgCategory !== "all" && cat !== pgCategory) return false;
      if (pgEffect !== "all") {
        const prof = getPrestigeGoodProfile(item);
        if (pgEffect === "military" && !prof?.military) return false;
        if (pgEffect === "building" && !prof?.building) return false;
        if (pgEffect === "needs" && !(prof?.needs || []).length) return false;
        if (pgEffect === "trade" && !prof?.tradeAdvantage) return false;
      }
      const needle = pgSearch.trim().toLocaleLowerCase();
      if (needle) {
        const name = entityText(i18n, item, "name", item.key);
        const baseName = base ? entityText(i18n, base, "name", base.key) : "";
        const coNames = (item.companies || []).map((c) => {
          const rec = companyByKey.get(c.key);
          return rec ? entityText(i18n, rec, "name", c.key) : c.key;
        });
        const blob = [name, item.key, baseName, item.base_good_key, ...coNames]
          .filter(Boolean)
          .join("\n")
          .toLocaleLowerCase();
        if (!blob.includes(needle)) return false;
      }
      return true;
    });

    const sortedPg = [...filteredPg].sort((a, b) => {
      if (pgSort === "companies") {
        const diff = (b.companies?.length || 0) - (a.companies?.length || 0);
        if (diff !== 0) return diff;
      } else if (pgSort === "price") {
        const lp = Number(goodByKey.get(a.base_good_key || "")?.price ?? 0);
        const rp = Number(goodByKey.get(b.base_good_key || "")?.price ?? 0);
        if (rp !== lp) return rp - lp;
      }
      return localizedCompare(entityText(i18n, a, "name", a.key), entityText(i18n, b, "name", b.key), locale);
    });

    const pgGroups: Array<{ key: string; label: string; baseGood?: GoodRecord; items: PrestigeGoodRecord[] }> = [];
    if (pgGroupBy === "none") {
      if (sortedPg.length > 0) pgGroups.push({ key: "all", label: "", items: sortedPg });
    } else if (pgGroupBy === "baseGood") {
      const map = new Map<string, { key: string; label: string; baseGood?: GoodRecord; items: PrestigeGoodRecord[] }>();
      for (const item of sortedPg) {
        const bk = item.base_good_key || "other";
        if (!map.has(bk)) {
          const base = goodByKey.get(bk);
          map.set(bk, {
            key: bk,
            label: base ? entityText(i18n, base, "name", bk) : bk,
            baseGood: base,
            items: [],
          });
        }
        map.get(bk)!.items.push(item);
      }
      pgGroups.push(
        ...[...map.values()].sort(
          (a, b) => b.items.length - a.items.length || localizedCompare(a.label, b.label, locale),
        ),
      );
    } else {
      const map = new Map<string, { key: string; label: string; items: PrestigeGoodRecord[] }>();
      for (const item of sortedPg) {
        const cat = goodByKey.get(item.base_good_key || "")?.category || "other";
        if (!map.has(cat)) {
          map.set(cat, { key: cat, label: getGoodCategoryLabel(cat, i18n), items: [] });
        }
        map.get(cat)!.items.push(item);
      }
      pgGroups.push(
        ...[...map.values()].sort(
          (a, b) =>
            (GOOD_CATEGORY_ORDER.indexOf(a.key as (typeof GOOD_CATEGORY_ORDER)[number]) + 1 || 99) -
              (GOOD_CATEGORY_ORDER.indexOf(b.key as (typeof GOOD_CATEGORY_ORDER)[number]) + 1 || 99) ||
            localizedCompare(a.label, b.label, locale),
        ),
      );
    }

    const genericCount = visiblePrestige.filter(isPrestigeGoodGeneric).length;
    const specialCount = visiblePrestige.length - genericCount;

    return (
      <div className="v2-econ-shell">
        {renderSubnav()}
        <header className="v2-econ-head">
          <div>
            <h1>{t("board.needs.prestigeGoods", "Prestige Goods")}</h1>
            <p>
              {tLocale(locale, "v2.ui.fc7907f4", "Inspect unique and generic prestige goods, their throughput/military/trade/consumption bonuses, and producing companies.")}
            </p>
          </div>
        </header>

        <div className="v2-econ-toolbar">
          <div className="v2-econ-seg" role="group" aria-label={tLocale(locale, "v2.ui.d987babe", "Source")}>
            {(
              [
                ["all", t("board.prestige.kindAll", "All"), visiblePrestige.length],
                ["special", t("board.prestige.kindSpecial", "Unique"), specialCount],
                ["generic", t("board.prestige.kindGeneric", "Generic"), genericCount],
              ] as const
            ).map(([val, label, count]) => (
              <button
                key={val}
                type="button"
                className={`v2-econ-seg-btn ${pgKind === val ? "is-active" : ""}`}
                aria-pressed={pgKind === val}
                onClick={() => setPgKind(val)}
              >
                <span>{label}</span>
                <span className="v2-econ-seg-count">{count}</span>
              </button>
            ))}
          </div>

          <div className="v2-econ-search-wrap">
            <span className="v2-econ-search-icon">
              <LucideIcon name="search" size={15} />
            </span>
            <input
              type="search"
              className="v2-econ-search-input"
              value={pgSearch}
              onChange={(e) => setPgSearch(e.target.value)}
              placeholder={t("board.prestige.searchPlaceholder", "Search prestige goods, base goods, or companies…")}
            />
            {pgSearch ? (
              <button type="button" className="v2-econ-search-clear" onClick={() => setPgSearch("")}>
                <LucideIcon name="x" size={14} />
              </button>
            ) : null}
          </div>

          <select
            className="v2-econ-select"
            value={pgGroupBy}
            onChange={(e) => setPgGroupBy(e.target.value as "baseGood" | "category" | "none")}
            aria-label={t("board.prestige.groupByAria", "Group by")}
          >
            <option value="baseGood">{t("board.prestige.groupByBaseGood", "Group by Base Good")}</option>
            <option value="category">{t("board.prestige.groupByCategory", "Group by Category")}</option>
            <option value="none">{t("board.prestige.groupByNone", "Flat Grid")}</option>
          </select>

          <select
            className="v2-econ-select"
            value={pgSort}
            onChange={(e) => setPgSort(e.target.value as "name" | "companies" | "price")}
            aria-label={t("board.prestige.sortAria", "Sort by")}
          >
            <option value="name">{t("board.prestige.sortName", "Sort by Name")}</option>
            <option value="companies">{t("board.prestige.sortCompanies", "Sort by Companies")}</option>
            <option value="price">{t("board.prestige.sortPrice", "Sort by Base Price")}</option>
          </select>

          <button
            type="button"
            className={`v2-econ-chip v2-prestige-filter-toggle ${pgMobileFiltersOpen ? "is-active" : ""}`}
            style={{ height: 36, padding: "0 12px" }}
            aria-expanded={pgMobileFiltersOpen}
            onClick={() => setPgMobileFiltersOpen((v) => !v)}
          >
            <LucideIcon name="sliders-horizontal" size={14} />
            <span>
              {tLocale(locale, "ui.filters", "Filters")}
              {(() => {
                const n =
                  (pgCategory !== "all" ? 1 : 0) +
                  (pgEffect !== "all" ? 1 : 0) +
                  modKinds.size;
                return n > 0 ? ` (${n})` : "";
              })()}
            </span>
          </button>

          <strong className="v2-econ-count">
            {tLocale(locale, "v2.ui.d091635f", "{v0} items", { v0: sortedPg.length })}
          </strong>
        </div>

        <div className={`v2-econ-filter-bar v2-prestige-filter-bar ${pgMobileFiltersOpen ? "is-open" : ""}`}>
          <div className="v2-econ-filter-group">
            <span className="v2-econ-filter-label">{tLocale(locale, "v2.ui.9aa01b5a", "Category")}</span>
            {["all", "luxury", "industrial", "staple", "military"].map((cat) => (
              <button
                key={cat}
                type="button"
                className="v2-econ-chip"
                aria-pressed={pgCategory === cat}
                onClick={() => setPgCategory(cat)}
              >
                {cat === "all" ? t("board.prestige.categoryAll", "All") : getGoodCategoryLabel(cat, i18n)}
              </button>
            ))}
          </div>
          <div className="v2-econ-filter-group">
            <span className="v2-econ-filter-label">{tLocale(locale, "v2.ui.2af44749", "Bonus")}</span>
            {(
              [
                ["all", t("board.prestige.effectAll", "All")],
                ["military", t("tooltip.prestigeEffect.military", "Military")],
                ["building", t("tooltip.prestigeEffect.building", "Building")],
                ["needs", t("board.prestige.effectNeeds", "Pop Needs")],
                ["trade", t("tooltip.prestigeEffect.tradeAdvantage", "Trade Advantage")],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className="v2-econ-chip"
                aria-pressed={pgEffect === val}
                onClick={() => setPgEffect(val)}
              >
                {label}
              </button>
            ))}
          </div>
          {hasPgModChanges ? (
            <div className="v2-econ-filter-group">
              <span className="v2-econ-filter-label">{tLocale(locale, "v2.ui.65b634a9", "Mod")}</span>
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
        </div>

        <div className={pgGroupBy === "baseGood" ? "v2-prestige-groups is-base-good-groups" : "v2-econ-groups"}>
          {pgGroups.length === 0 ? (
            <div className="v2-card">
              <p className="v2-muted" style={{ margin: 0 }}>
                {t("board.prestige.empty", "No matching prestige goods.")}
              </p>
            </div>
          ) : (
            pgGroups.map((grp) => {
              const isCluster = pgGroupBy === "baseGood";
              const clusterStyle = isCluster
                ? ({ "--cluster-span": grp.items.length } as React.CSSProperties)
                : undefined;
              return (
                <section
                  key={grp.key}
                  className={isCluster ? "v2-prestige-group is-base-good-cluster" : "v2-econ-group"}
                  style={clusterStyle}
                >
                  {grp.label ? (
                    <div className={isCluster ? "v2-prestige-group-heading" : "v2-econ-group-head"}>
                      {grp.baseGood ? <EconomyImg icon={goodIconUrls(grp.baseGood, route.siteId)} /> : null}
                      <span title={grp.label}>{grp.label}</span>
                      <small>{grp.items.length}</small>
                    </div>
                  ) : null}
                  <div className={isCluster ? "v2-prestige-grid is-base-good-grid" : "v2-prestige-grid"}>
                    {grp.items.map((item) => {
                      const name = entityText(i18n, item, "name", item.key);
                      const mod = normalizeModChange(item, route.siteId);
                      const baseG = item.base_good_key ? goodByKey.get(item.base_good_key) : undefined;
                      const baseLabel = baseG ? entityText(i18n, baseG, "name", baseG.key) : item.base_good_key || "";
                      const prof = getPrestigeGoodProfile(item);
                      const isGen = isPrestigeGoodGeneric(item);
                      const bonusTags: string[] = [];
                      if (prof?.military) bonusTags.push(t("tooltip.prestigeEffect.military", "Military"));
                      if (prof?.building) bonusTags.push(t("tooltip.prestigeEffect.building", "Building Throughput"));
                      if (prof?.tradeAdvantage) bonusTags.push(t("tooltip.prestigeEffect.tradeAdvantage", "Trade Advantage"));
                      if (prof?.needs?.length) {
                        for (const [nk] of prof.needs) {
                          bonusTags.push(t(`tooltip.popNeed.${nk}`, nk));
                        }
                      }
                      const coNames = (item.companies || []).slice(0, 4).map((cRef) => {
                        const co = companyByKey.get(cRef.key);
                        return co ? entityText(i18n, co, "name", cRef.key) : entityText(i18n, cRef, "name", cRef.key);
                      });
                      const extraCoCount = Math.max(0, (item.companies || []).length - coNames.length);
                      const tipContent = (
                        <div className="v2-prestige-tip-body">
                          <div className="v2-prestige-tip-meta">
                            <span>
                              {isGen
                                ? t("board.prestige.kindGeneric", "Generic")
                                : t("board.prestige.kindSpecial", "Unique")}
                            </span>
                            {baseLabel ? <span>· {baseLabel}</span> : null}
                            {mod ? (
                              <span className="v2-prestige-tip-mod">
                                · {mod.source} {mod.kind === "added" ? (tLocale(locale, "v2.ui.7bbf0212", "New")) : (tLocale(locale, "v2.ui.064b1dc6", "Adjusted"))}
                              </span>
                            ) : null}
                          </div>
                          {bonusTags.length > 0 ? (
                            <div className="v2-prestige-tip-row">
                              <span className="v2-muted">{tLocale(locale, "v2.ui.788ee4ae", "Bonuses:")}</span>
                              <span>{bonusTags.join(" · ")}</span>
                            </div>
                          ) : null}
                          {coNames.length > 0 ? (
                            <div className="v2-prestige-tip-row">
                              <span className="v2-muted">{tLocale(locale, "v2.ui.4106c749", "Companies:")}</span>
                              <span>
                                {coNames.join(tLocale(locale, "ui.listSeparator", ", "))}
                                {extraCoCount > 0 ? (tLocale(locale, "v2.ui.19d38b64", " +{v0}", { v0: extraCoCount })) : ""}
                              </span>
                            </div>
                          ) : null}
                        </div>
                      );
                      return (
                        <NestedTooltip key={item.key} title={name} content={tipContent}>
                          <a
                            className="v2-prestige-card"
                            href={buildHref(`/goods/prestige/${encodeURIComponent(item.key)}`)}
                            onClick={(e) =>
                              handleLinkClick(e, `/goods/prestige/${encodeURIComponent(item.key)}`)
                            }
                          >
                            <div className="v2-prestige-card-media">
                              <EconomyImg
                                className="v2-prestige-card-icon"
                                icon={prestigeGoodIconUrls(item, route.siteId, item.base_good_key)}
                              />
                            </div>
                            <span className="v2-prestige-card-name">{name}</span>
                            {mod ? (
                              <span
                                className={`v2-prestige-mod-badge ${mod.kind === "added" ? "is-added" : "is-adjusted"}`}
                              >
                                {mod.source}
                              </span>
                            ) : null}
                          </a>
                        </NestedTooltip>
                      );
                    })}
                  </div>
                </section>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // ==========================================================================
  // 5. Goods Overview (/goods)
  // ==========================================================================
  const hasGoodModChanges = goods.some((g) => Boolean(normalizeModChange(g, route.siteId)));
  const groupedGoods = (() => {
    const needle = searchQuery.trim().toLocaleLowerCase();
    const map = new Map<string, { key: string; label: string; items: GoodRecord[] }>();
    for (const good of goods) {
      if (modKinds.size > 0) {
        const mod = normalizeModChange(good, route.siteId);
        if (!mod || !modKinds.has(mod.kind)) continue;
      }
      const name = entityText(i18n, good, "name", good.key);
      if (needle) {
        const cat = getGoodCategoryLabel(good.category, i18n);
        const blob = [name, good.key, cat].join("\n").toLocaleLowerCase();
        if (!blob.includes(needle)) continue;
      }
      const catKey = good.category || "other";
      if (!map.has(catKey)) {
        map.set(catKey, { key: catKey, label: getGoodCategoryLabel(catKey, i18n), items: [] });
      }
      map.get(catKey)!.items.push(good);
    }
    const groups = [...map.values()].sort(
      (a, b) =>
        (GOOD_CATEGORY_ORDER.indexOf(a.key as (typeof GOOD_CATEGORY_ORDER)[number]) + 1 || 99) -
          (GOOD_CATEGORY_ORDER.indexOf(b.key as (typeof GOOD_CATEGORY_ORDER)[number]) + 1 || 99) ||
        localizedCompare(a.label, b.label, locale),
    );
    for (const g of groups) {
      g.items.sort((a, b) =>
        localizedCompare(entityText(i18n, a, "name", a.key), entityText(i18n, b, "name", b.key), locale),
      );
    }
    return groups;
  })();
  const goodsTotal = groupedGoods.reduce((acc, grp) => acc + grp.items.length, 0);

  return (
    <div className="v2-econ-shell">
      {renderSubnav()}
      <header className="v2-econ-head">
        <div>
          <h1>{t("nav.goods", "Goods")}</h1>
          <p>
            {tLocale(locale, "v2.ui.f5569a50", "Explore all tradeable & local goods, base prices, industrial supply/demand buildings, pop needs, cultural obsessions, and prestige variants.")}
          </p>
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
            placeholder={t("board.economy.searchPlaceholder", "Search good name, key, or category…")}
            aria-label={tLocale(locale, "v2.ui.ef178dd0", "Search goods")}
          />
          {searchQuery ? (
            <button type="button" className="v2-econ-search-clear" onClick={() => setSearchQuery("")}>
              <LucideIcon name="x" size={14} />
            </button>
          ) : null}
        </div>

        {hasGoodModChanges ? (
          <div className="v2-econ-filter-group">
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
          {tLocale(locale, "v2.ui.1c65c906", "{v0} goods", { v0: formatNumber(goodsTotal, locale, 0) })}
        </strong>
      </div>

      {loading && goods.length === 0 ? (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.f24554e6", "Loading goods…")}
          </p>
        </div>
      ) : groupedGoods.length === 0 ? (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {t("v2.noResults", "No matching goods.")}
          </p>
        </div>
      ) : (
        <div className="v2-econ-groups">
          {groupedGoods.map((grp) => (
            <section key={grp.key} className="v2-econ-group">
              <div className="v2-econ-group-head">
                <h2>{grp.label}</h2>
                <small>{grp.items.length}</small>
              </div>
              <div className="v2-econ-wall-grid">
                {grp.items.map((good) => {
                  const name = entityText(i18n, good, "name", good.key);
                  const price = good.price ?? good.cost;
                  const mod = normalizeModChange(good, route.siteId);
                  return (
                    <a
                      key={good.key}
                      className="v2-econ-wall-card"
                      href={buildHref(`/goods/${encodeURIComponent(good.key)}`)}
                      onClick={(e) => handleLinkClick(e, `/goods/${encodeURIComponent(good.key)}`)}
                    >
                      <EconomyImg icon={goodIconUrls(good, route.siteId)} />
                      <span className="v2-econ-wall-name">{name}</span>
                      {Number.isFinite(price) ? (
                        <span className="v2-econ-wall-sub">£{formatNum(price, locale, 0)}</span>
                      ) : null}
                      {mod ? (
                        <span className="v2-econ-wall-badge v2-tag is-accent">{mod.source}</span>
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
