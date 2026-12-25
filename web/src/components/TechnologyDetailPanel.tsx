import React from "react";
import { EntityPill, type EntityColorGroup } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard, type ScriptSectionInput } from "@/components/PdxScriptCard";
import { StateTraitDetailBlock } from "@/components/StateTraitTooltipBody";
import { TechnologyTooltipBody } from "@/components/TechnologyTooltipBody";
import {
  getCountryDisplayName,
  type CountryEngineContext,
} from "@/core/domain/country-engine";
import { resolveLawModifierTone } from "@/core/domain/law-engine";
import {
  formatGameSourcePath,
  resolveIdeologyIconUrl,
} from "@/core/domain/politics-engine";
import {
  TECHNOLOGY_CATEGORY_META,
  cleanTechnologyText,
  dedupeTechnologyReferences,
  formatTechnologyModifierName,
  formatTechnologyModifierValue,
  getTechCountryResearchStatus,
  getTechnologyCategoryLabel,
  getTechnologyEraCost,
  getTechnologyEraLabel,
  isTechnologyCategory,
  isTechnologyUnresearchable,
  normalizePartyKeyFromTechRef,
  resolveTechnologyIconUrl,
  resolveTechnologyModifierTone,
  resolveTechnologyReferenceIconUrl,
  resolveTechnologyReferenceLabel,
  type TechPathInnovationSummary,
  type TechStateTraitImpactEntry,
  type TechStateTraitImpactGroup,
  type TechnologyCategory,
  type TechnologyGraphLayout,
  type TechnologyReferenceKind,
  type TechnologyViewMode,
} from "@/core/domain/technology-engine";
import { entityText, formatNumber, type I18nRuntime, tLocale, pickBilingualText } from "@/core/i18n";
import { stateTraitIconUrl } from "@/core/map/map-layers";
import { normalizeModChange } from "@/core/site-manifest";
import { buildTechReverseAssociations } from "@/core/domain/reverse-index-engine";
import { getDecisionName, getJournalTitle } from "@/core/domain/society-engine";
import { isRouteSupportedBySite } from "@/core/site-manifest";
import type {
  BuildingRecord,
  CompanyRecord,
  CountryRecord,
  DecisionRecord,
  IdeologyRecord,
  JournalEntryRecord,
  LawGroupRecord,
  LawRecord,
  Locale,
  PartyRecord,
  ProductionMethodRecord,
  SiteId,
  SiteManifest,
  TechnologyEraRecord,
  TechnologyRecord,
  TechnologyReferenceItem,
} from "@/core/types";

const STARTING_COUNTRY_PREVIEW = 18;

function toneToColor(tone: "positive" | "negative" | "neutral"): string {
  if (tone === "positive") return "var(--vic-positive)";
  if (tone === "negative") return "var(--vic-negative)";
  return "var(--vic-num-base)";
}

export interface TechnologyDetailPanelProps {
  activeTech: TechnologyRecord | null;
  activeCategory: TechnologyCategory;
  viewMode: TechnologyViewMode;
  locale: Locale;
  isEn: boolean;
  siteId: SiteId;
  manifest: SiteManifest;
  i18n: I18nRuntime;
  t: (key: string, fallback: string) => string;
  eras: readonly TechnologyEraRecord[];
  techByKey: ReadonlyMap<string, TechnologyRecord>;
  lawByKey: ReadonlyMap<string, LawRecord>;
  lawGroupByKey: ReadonlyMap<string, LawGroupRecord>;
  ideologyByKey: ReadonlyMap<string, IdeologyRecord>;
  partyByKey: ReadonlyMap<string, PartyRecord>;
  buildingByKey: ReadonlyMap<string, BuildingRecord>;
  pmByKey: ReadonlyMap<string, ProductionMethodRecord>;
  companyByKey: ReadonlyMap<string, CompanyRecord>;
  companies?: readonly CompanyRecord[];
  journalEntries?: readonly JournalEntryRecord[];
  decisions?: readonly DecisionRecord[];
  graphLayout: TechnologyGraphLayout;
  isFilterMismatch: boolean;
  orderedFilteredKeys: readonly string[];
  activePathSummary: TechPathInnovationSummary | null;
  activePrerequisites: readonly TechnologyRecord[];
  activeUnlocks: readonly TechnologyRecord[];
  activeStartingCountries: readonly CountryRecord[];
  activeStateTraitImpacts: readonly TechStateTraitImpactEntry[];
  activeStateTraitGroups: readonly TechStateTraitImpactGroup[];
  activeShipModifications?: readonly TechnologyReferenceItem[];
  activeScriptSections: ScriptSectionInput[];
  selectedOverlayCountry: CountryRecord | null;
  countryOwnedTechSet: ReadonlySet<string> | null;
  countryNameCtx: Pick<
    CountryEngineContext,
    "byTag" | "byStateRegion" | "byGeographicRegion" | "byLaw" | "i18n"
  >;
  expandStartingCountries: boolean;
  onToggleExpandStartingCountries: () => void;
  canNavCountry: boolean;
  canNavLaw: boolean;
  canNavParty: boolean;
  canNavIdeology: boolean;
  canNavMilitary?: boolean;
  canNavBuilding?: boolean;
  canNavCompany?: boolean;
  buildHref: (path: string, opts?: { query?: Record<string, string> }) => string;
  navigate: (path: string, opts?: { query?: Record<string, string>; replace?: boolean }) => void;
  onSpaLinkClick: (
    e: React.MouseEvent<HTMLAnchorElement>,
    path: string,
    query?: Record<string, string>,
  ) => void;
  buildTreeQuery: () => Record<string, string>;
  buildListQuery: () => Record<string, string> | undefined;
  techDetailRoute: (
    techKey: string,
    modeOverride?: TechnologyViewMode,
  ) => { path: string; query?: Record<string, string> };
  techCategoryRoute: (
    cat: TechnologyCategory,
    modeOverride?: TechnologyViewMode,
  ) => { path: string; query?: Record<string, string> };
  onNavigateAndPanToTech: (techKey: string) => void;
  onPanToCurrentNode: (techKey: string) => void;
  onResetAllFilters: () => void;
}

export function TechnologyDetailPanel({
  activeTech,
  activeCategory,
  viewMode,
  locale,
  isEn: _isEn,
  siteId,
  manifest,
  i18n,
  t,
  eras,
  techByKey,
  lawByKey,
  lawGroupByKey,
  ideologyByKey,
  partyByKey,
  buildingByKey,
  pmByKey,
  companyByKey,
  companies = [],
  journalEntries = [],
  decisions = [],
  graphLayout,
  isFilterMismatch,
  orderedFilteredKeys,
  activePathSummary,
  activePrerequisites,
  activeUnlocks,
  activeStartingCountries,
  activeStateTraitImpacts,
  activeStateTraitGroups,
  activeShipModifications = [],
  activeScriptSections,
  selectedOverlayCountry,
  countryOwnedTechSet,
  countryNameCtx,
  expandStartingCountries,
  onToggleExpandStartingCountries,
  canNavCountry,
  canNavLaw,
  canNavParty,
  canNavIdeology,
  canNavMilitary = false,
  canNavBuilding = false,
  canNavCompany = false,
  buildHref,
  navigate,
  onSpaLinkClick,
  buildTreeQuery,
  buildListQuery,
  techDetailRoute,
  techCategoryRoute,
  onNavigateAndPanToTech,
  onPanToCurrentNode,
  onResetAllFilters,
}: TechnologyDetailPanelProps) {
  if (!activeTech) {
    return (
      <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
        {t("v2.noResults", "No matching technologies.")}
      </p>
    );
  }

  const renderReferenceTooltip = (
    item: TechnologyReferenceItem,
    kind: TechnologyReferenceKind,
  ): React.ReactNode => {
    if (kind === "law") {
      const law = lawByKey.get(item.key);
      if (law) {
        const grp = lawGroupByKey.get(law.group_key);
        const desc = cleanTechnologyText(entityText(i18n, law, "desc", ""), i18n);
        const mods = (law.modifiers || []).slice(0, 4);
        return (
          <div className="v2-tech-tip">
            <div className="v2-tech-tip-meta">
              {grp ? (
                <span className="v2-tech-tip-pill">
                  {entityText(i18n, grp, "name", grp.key)}
                </span>
              ) : null}
              {law.progressiveness !== undefined ? (
                <span className="v2-tech-tip-pill tnum">
                  {tLocale(locale, "board.law.progressiveness", "Progressiveness")}{" "}
                  {law.progressiveness > 0 ? `+${law.progressiveness}` : law.progressiveness}
                </span>
              ) : null}
            </div>
            {mods.length > 0 ? (
              <div className="v2-tech-tip-mods">
                {mods.map((m, idx) => (
                  <div key={`${m.key}-${idx}`} className="v2-tech-tip-mod-row">
                    <span>{formatTechnologyModifierName(m, i18n)}</span>
                    <strong
                      className="tnum"
                      style={{ color: toneToColor(resolveLawModifierTone(m)) }}
                    >
                      {formatTechnologyModifierValue(m, i18n)}
                    </strong>
                  </div>
                ))}
              </div>
            ) : null}
            {desc ? <p className="v2-tech-tip-desc">{desc}</p> : null}
          </div>
        );
      }
    }

    if (kind === "party") {
      const pk = normalizePartyKeyFromTechRef(item.key);
      const party = partyByKey.get(pk);
      const variantCount = party?.name_variants?.length ?? 0;
      const desc = party ? cleanTechnologyText(entityText(i18n, party, "desc", ""), i18n) : "";
      return (
        <div className="v2-tech-tip">
          <div className="v2-tech-tip-meta">
            <span className="v2-tech-tip-pill">{tLocale(locale, "tooltip.category.party", "Political Party")}</span>
            {variantCount > 0 ? (
              <span className="v2-tech-tip-pill tnum">
                {tLocale(locale, "v2.ui.5494406a", "{v0} flavor names", { v0: variantCount })}
              </span>
            ) : null}
          </div>
          {desc ? <p className="v2-tech-tip-desc">{desc}</p> : null}
          <code className="v2-muted" style={{ fontSize: "12px" }}>{pk}</code>
        </div>
      );
    }

    if (kind === "building") {
      const bld = buildingByKey.get(item.key);
      const grpName = bld?.building_group
        ? entityText(i18n, bld.building_group, "name", bld.building_group.key)
        : "";
      const cost = bld?.required_construction;
      const pmGroupCount = bld?.production_method_group_keys?.length ?? 0;
      return (
        <div className="v2-tech-tip">
          <div className="v2-tech-tip-meta">
            <span className="v2-tech-tip-pill">{tLocale(locale, "board.economy.scope.building", "Building")}</span>
            {grpName ? <span className="v2-tech-tip-pill">{grpName}</span> : null}
            {cost ? (
              <span className="v2-tech-tip-pill tnum">
                {tLocale(locale, "v2.ui.7174c9a3", "Construction {v0}", { v0: cost })}
              </span>
            ) : null}
          </div>
          {pmGroupCount > 0 ? (
            <div className="v2-tech-tip-line">
              <span className="v2-muted">{tLocale(locale, "v2.ui.3f91dfb4", "PM Groups:")}</span>
              <span className="tnum">{pmGroupCount}</span>
            </div>
          ) : null}
          <code className="v2-muted" style={{ fontSize: "12px" }}>{item.key}</code>
        </div>
      );
    }

    if (kind === "production-method") {
      const pm = pmByKey.get(item.key);
      const effects = (pm?.effects || []).slice(0, 5);
      return (
        <div className="v2-tech-tip">
          <div className="v2-tech-tip-meta">
            <span className="v2-tech-tip-pill">{tLocale(locale, "entity.productionMethod", "Production Method")}</span>
          </div>
          {effects.length > 0 ? (
            <div className="v2-tech-tip-mods">
              {effects.map((eff, idx) => {
                const effName = cleanTechnologyText(entityText(i18n, eff, "name", eff.key), i18n);
                const val = Number(eff.value);
                const valStr = Number.isFinite(val)
                  ? `${val > 0 ? "+" : ""}${formatNumber(val, locale, 2)}`
                  : "";
                return (
                  <div key={`${eff.key}-${idx}`} className="v2-tech-tip-mod-row">
                    <span>{effName}</span>
                    {valStr ? <strong className="tnum">{valStr}</strong> : null}
                  </div>
                );
              })}
            </div>
          ) : null}
          <code className="v2-muted" style={{ fontSize: "12px" }}>{item.key}</code>
        </div>
      );
    }

    if (kind === "company") {
      const co = companyByKey.get(item.key);
      const prosperity = (co?.prosperity_modifier || []).slice(0, 4);
      const bldCount = co?.building_types?.length ?? 0;
      return (
        <div className="v2-tech-tip">
          <div className="v2-tech-tip-meta">
            <span className="v2-tech-tip-pill">{tLocale(locale, "entity.company", "Company")}</span>
            {bldCount > 0 ? (
              <span className="v2-tech-tip-pill tnum">
                {tLocale(locale, "v2.ui.3d9a05fb", "{v0} core buildings", { v0: bldCount })}
              </span>
            ) : null}
          </div>
          {prosperity.length > 0 ? (
            <div className="v2-tech-tip-mods">
              <div className="v2-muted" style={{ fontSize: "12px" }}>
                {tLocale(locale, "tooltip.section.prosperity", "Prosperity Bonus")}
              </div>
              {prosperity.map((m, idx) => (
                <div key={`${m.key}-${idx}`} className="v2-tech-tip-mod-row">
                  <span>{formatTechnologyModifierName(m, i18n)}</span>
                  <strong
                    className="tnum"
                    style={{ color: toneToColor(resolveTechnologyModifierTone(m)) }}
                  >
                    {formatTechnologyModifierValue(m, i18n)}
                  </strong>
                </div>
              ))}
            </div>
          ) : null}
          <code className="v2-muted" style={{ fontSize: "12px" }}>{item.key}</code>
        </div>
      );
    }

    const descFromLoc =
      cleanTechnologyText(entityText(i18n, item, "description", ""), i18n) ||
      cleanTechnologyText(i18n.dataMessages[`item:0:${item.key}.description`] || "", i18n);
    const kindLabels: Record<TechnologyReferenceKind, { zh: string; en: string }> = {
      "combat-unit": { zh: "陆军兵种", en: "Land Combat Unit" },
      "ship-type": { zh: "海军舰型", en: "Naval Ship Type" },
      "mobilization-option": { zh: "军队动员选项", en: "Mobilization Option" },
      "ship-modification": { zh: "舰船改装", en: "Ship Modification" },
      "diplomatic-action": { zh: "外交行动", en: "Diplomatic Action" },
      "treaty-article": { zh: "条约条款", en: "Treaty Article" },
      law: { zh: "法律", en: "Law" },
      party: { zh: "政党", en: "Party" },
      building: { zh: "建筑", en: "Building" },
      "production-method": { zh: "生产方式", en: "Production Method" },
      company: { zh: "公司", en: "Company" },
    };
    const kLabel = kindLabels[kind];
    return (
      <div className="v2-tech-tip">
        <div className="v2-tech-tip-meta">
          <span className="v2-tech-tip-pill">{pickBilingualText(locale, kLabel.zh, kLabel.en)}</span>
        </div>
        {descFromLoc && descFromLoc !== item.key ? (
          <p className="v2-tech-tip-desc" style={{ borderTop: 0, paddingTop: 0 }}>
            {descFromLoc}
          </p>
        ) : null}
        <code className="v2-muted" style={{ fontSize: "12px" }}>{item.key}</code>
      </div>
    );
  };

  const renderReferenceGroup = (
    labelZh: string,
    labelEn: string,
    items: readonly TechnologyReferenceItem[] | undefined,
    kind: TechnologyReferenceKind,
    colorGroup: EntityColorGroup,
  ) => {
    const deduped = dedupeTechnologyReferences(items, kind, i18n);
    if (deduped.length === 0) return null;

    return (
      <div className="v2-tech-rel-row" key={kind}>
        <span className="v2-tech-rel-label">
          {pickBilingualText(locale, labelZh, labelEn)}
          <small className="tnum"> ({deduped.length})</small>
        </span>
        <div className="v2-pill-flow">
          {deduped.map((item) => {
            const name = resolveTechnologyReferenceLabel(item, kind, i18n);
            const iconSrc = resolveTechnologyReferenceIconUrl(item, kind, siteId);
            let targetPath = "";
            let targetQuery: Record<string, string> | undefined;
            if (kind === "law" && canNavLaw) {
              targetPath = `/law/${encodeURIComponent(item.key)}`;
            } else if (kind === "party" && canNavParty) {
              const pk = normalizePartyKeyFromTechRef(item.key);
              if (partyByKey.size === 0 || partyByKey.has(pk)) {
                targetPath = `/party/${encodeURIComponent(pk)}`;
              }
            } else if (kind === "building" && canNavBuilding) {
              targetPath = `/building/${encodeURIComponent(item.key)}`;
            } else if (kind === "company" && canNavCompany) {
              targetPath = `/company/${encodeURIComponent(item.key)}`;
            } else if (kind === "combat-unit" && canNavMilitary) {
              targetPath = `/military/army/units/${encodeURIComponent(item.key)}`;
            } else if (kind === "ship-type" && canNavMilitary) {
              targetPath = `/military/navy/ships/${encodeURIComponent(item.key)}`;
            } else if (kind === "mobilization-option" && canNavMilitary) {
              targetPath = `/military/army/mobilization/${encodeURIComponent(item.key)}`;
            } else if (kind === "ship-modification" && canNavMilitary) {
              targetPath = "/military/navy/modifications";
              targetQuery = { focus: item.key };
            }
            const interactive = Boolean(targetPath);
            return (
              <EntityPill
                key={`${kind}:${item.key}`}
                label={name}
                colorGroup={colorGroup}
                iconSrc={iconSrc || undefined}
                interactive={interactive}
                href={interactive ? buildHref(targetPath, targetQuery ? { query: targetQuery } : undefined) : undefined}
                onClick={interactive ? () => navigate(targetPath, targetQuery ? { query: targetQuery } : undefined) : undefined}
                tooltipTitle={name}
                tooltipContent={renderReferenceTooltip(item, kind)}
              />
            );
          })}
        </div>
      </div>
    );
  };

  const techName = entityText(i18n, activeTech, "name", activeTech.key);
  const techIcon = resolveTechnologyIconUrl(activeTech.icon, activeTech.key, siteId);
  const techCat = isTechnologyCategory(activeTech.category)
    ? activeTech.category
    : activeCategory;
  const catLabel = getTechnologyCategoryLabel(techCat, locale);
  const eraLabel = getTechnologyEraLabel(activeTech.era, eras, i18n);
  const eraCost = getTechnologyEraCost(activeTech, eras);
  const modChange = normalizeModChange(activeTech, manifest.id);
  const unresearchable = isTechnologyUnresearchable(activeTech);
  const cleanedDesc = cleanTechnologyText(
    entityText(i18n, activeTech, "description", ""),
    i18n,
  );

  const refs = activeTech.references || {};
  const relatedGroupMeta = [
    { labelZh: "关联法律", labelEn: "Related Laws", items: refs.laws, kind: "law" as const, color: 4 as const },
    { labelZh: "解锁政党", labelEn: "Unlocks Parties", items: refs.parties, kind: "party" as const, color: 5 as const },
    { labelZh: "解锁建筑", labelEn: "Unlocked Buildings", items: refs.buildings, kind: "building" as const, color: 3 as const },
    { labelZh: "解锁生产方式", labelEn: "Production Methods", items: refs.production_methods, kind: "production-method" as const, color: 3 as const },
    { labelZh: "关联公司", labelEn: "Related Companies", items: refs.companies, kind: "company" as const, color: 3 as const },
    { labelZh: "解锁陆军兵种", labelEn: "Land Units", items: refs.combat_units, kind: "combat-unit" as const, color: 8 as const },
    { labelZh: "解锁海军舰型", labelEn: "Naval Ships", items: refs.ship_types, kind: "ship-type" as const, color: 8 as const },
    { labelZh: "舰船改装", labelEn: "Ship Modifications", items: activeShipModifications, kind: "ship-modification" as const, color: 8 as const },
    { labelZh: "军队动员选项", labelEn: "Mobilization Options", items: refs.mobilization_options, kind: "mobilization-option" as const, color: 8 as const },
    { labelZh: "外交行动", labelEn: "Diplomatic Actions", items: refs.diplomatic_actions, kind: "diplomatic-action" as const, color: 6 as const },
    { labelZh: "条约条款", labelEn: "Treaty Articles", items: refs.treaty_articles, kind: "treaty-article" as const, color: 6 as const },
  ];
  const totalRelatedCount = relatedGroupMeta.reduce(
    (sum, g) => sum + dedupeTechnologyReferences(g.items, g.kind, i18n).length,
    0,
  );
  const relatedGroups = relatedGroupMeta
    .map((g) => renderReferenceGroup(g.labelZh, g.labelEn, g.items, g.kind, g.color))
    .filter(Boolean);

  const reverseAssoc = buildTechReverseAssociations(activeTech.key, {
    journalEntries,
    decisions,
    companies,
  });
  const canNavJournal = isRouteSupportedBySite(manifest, "/journal");
  const canNavDecision = isRouteSupportedBySite(manifest, "/decision");
  const existingCompanyRefKeys = new Set((refs.companies || []).map((c) => c.key));
  const extraConditionCompanies = reverseAssoc.companies.filter(
    (c) => !existingCompanyRefKeys.has(c.key),
  );
  const reverseTotalCount =
    reverseAssoc.journals.length +
    reverseAssoc.decisions.length +
    extraConditionCompanies.length;

  const researchResults = activeTech.research_results || [];
  const overlayCountryDisplay = selectedOverlayCountry
    ? getCountryDisplayName(selectedOverlayCountry, countryNameCtx).displayName
    : "";
  const activeCountryStatus = countryOwnedTechSet
    ? getTechCountryResearchStatus(activeTech, countryOwnedTechSet)
    : null;

  const backRoute = techCategoryRoute(activeCategory);
  const catRoute = techCategoryRoute(techCat);
  const listDetailQuery = buildListQuery();

  return (
    <>
      {/* Mobile Back Button */}
      <div className="v2-tech-mobile-back">
        <a
          className="v2-btn v2-btn-sm"
          href={buildHref(backRoute.path, backRoute.query ? { query: backRoute.query } : undefined)}
          onClick={(e) => onSpaLinkClick(e, backRoute.path, backRoute.query)}
        >
          <LucideIcon name="arrow-left" size={14} />
          <span>
            {viewMode === "tree"
              ? tLocale(locale, "v2.ui.e7287276", "Back to Technology Tree")
              : tLocale(locale, "v2.ui.7639b9d6", "Back to Technology List")}
          </span>
        </a>
      </div>

      {/* Filter Mismatch Banner */}
      {isFilterMismatch ? (
        <div className="v2-tech-filter-mismatch" role="status">
          <span>
            {tLocale(locale, "v2.ui.09e876af", "The currently opened technology is hidden by active filters.")}
          </span>
          <div className="v2-tech-filter-mismatch-actions">
            {orderedFilteredKeys[0] ? (
              <button
                type="button"
                className="v2-btn v2-btn-sm"
                onClick={() => onNavigateAndPanToTech(orderedFilteredKeys[0])}
              >
                {tLocale(locale, "v2.ui.f58f57e8", "Open first match")}
              </button>
            ) : null}
            <button
              type="button"
              className="v2-btn v2-btn-sm"
              onClick={onResetAllFilters}
            >
              {tLocale(locale, "v2.ui.e4cbca4c", "Reset filters")}
            </button>
          </div>
        </div>
      ) : null}

      {/* Hero Section (strict 26px metadata alignment) */}
      <header className="v2-tech-hero">
        {techIcon ? (
          <img
            className="v2-tech-hero-watermark"
            src={techIcon}
            alt=""
            aria-hidden="true"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        ) : null}
        {techIcon ? (
          <img
            className="v2-tech-hero-icon"
            src={techIcon}
            alt=""
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        ) : null}
        <div className="v2-tech-hero-main">
          <h1>{techName}</h1>
          <div className="v2-tech-hero-meta">
            <code>{activeTech.key}</code>
            <EntityPill
              label={catLabel}
              colorGroup={7}
              iconSrc={TECHNOLOGY_CATEGORY_META[techCat]?.icon}
              href={buildHref(catRoute.path, catRoute.query ? { query: catRoute.query } : undefined)}
              onClick={() => navigate(catRoute.path, catRoute.query ? { query: catRoute.query } : undefined)}
            />
            {eraLabel ? (
              <span className="v2-tag tnum">
                {eraLabel}
                {eraCost !== null
                  ? ` · ${formatNumber(eraCost, locale, 0)} ${tLocale(locale, "v2.ui.9462c1de", "Innovation")}`
                  : ""}
              </span>
            ) : null}
            {activeCountryStatus ? (
              <span
                className={`v2-tag ${
                  activeCountryStatus === "researched"
                    ? "is-positive"
                    : activeCountryStatus === "available"
                      ? "is-accent"
                      : ""
                }`}
              >
                {overlayCountryDisplay} ·{" "}
                {activeCountryStatus === "researched"
                  ? tLocale(locale, "v2.ui.96642e47", "Starting")
                  : activeCountryStatus === "available"
                    ? tLocale(locale, "v2.ui.1a0176f7", "Available")
                    : tLocale(locale, "v2.ui.e9393bb9", "Locked")}
              </span>
            ) : null}
            {unresearchable ? (
              <span
                className="v2-tag"
                style={{
                  borderColor: "rgba(201, 123, 139, 0.48)",
                  background: "rgba(201, 123, 139, 0.16)",
                  color: "#e9b9c2",
                }}
              >
                {tLocale(locale, "v2.ui.718227c1", "Cannot Be Researched")}
              </span>
            ) : null}
            {modChange ? (
              <span className="v2-tag is-accent">
                {modChange.source}
                {modChange.kind === "added"
                  ? tLocale(locale, "v2.ui.b181292c", " Added")
                  : tLocale(locale, "v2.ui.5f7d2a2a", " Adjusted")}
              </span>
            ) : null}
            {activeTech.source_file ? (
              <span
                className="v2-tech-source-path"
                title={formatGameSourcePath(activeTech.source_file)}
              >
                {formatGameSourcePath(activeTech.source_file)}
              </span>
            ) : null}
          </div>
          {cleanedDesc ? <p className="v2-tech-desc">{cleanedDesc}</p> : null}
        </div>
      </header>

      {/* Target Route Cumulative Innovation Summary + Clean URL Link to Standalone Simulator */}
      {activePathSummary && activePathSummary.totalInnovationCost > 0 && !unresearchable ? (
        <section className="v2-tech-route-cost" aria-label={tLocale(locale, "v2.ui.ba5a72e4", "Target Route Cost")}>
          <div className="v2-tech-route-cost-head">
            <span className="v2-tech-route-cost-title">
              <LucideIcon name="compass" size={14} />
              <span>{tLocale(locale, "v2.ui.2a28e853", "Target Route Innovation")}</span>
            </span>
            {(() => {
              const simQuery: Record<string, string> = { target: activeTech.key };
              if (selectedOverlayCountry) simQuery.country = selectedOverlayCountry.tag;
              return (
                <a
                  className="v2-btn v2-btn-sm v2-tech-sim-launch-btn"
                  href={buildHref("/technology/simulator", { query: simQuery })}
                  onClick={(e) => onSpaLinkClick(e, "/technology/simulator", simQuery)}
                >
                  <LucideIcon name="sliders-horizontal" size={13} />
                  <span>{tLocale(locale, "v2.ui.81d356aa", "Open in Tech Simulator")}</span>
                </a>
              );
            })()}
          </div>

          <div className="v2-tech-route-cost-metrics">
            <div className="v2-tech-route-metric">
              <span className="v2-muted">
                {tLocale(locale, "v2.ui.24fa5b6b", "Base Path ({v0} techs)", { v0: activePathSummary.totalTechCount })}
              </span>
              <strong className="tnum">
                {formatNumber(activePathSummary.totalInnovationCost, locale, 0)}{" "}
                <small>{tLocale(locale, "v2.ui.9462c1de", "Innovation")}</small>
              </strong>
            </div>

            {selectedOverlayCountry ? (
              <div className="v2-tech-route-metric is-country">
                <span className="v2-muted">
                  {tLocale(locale, "v2.ui.29d901b7", "Remaining for {v0}", { v0: overlayCountryDisplay })}
                </span>
                <strong className="tnum">
                  {formatNumber(activePathSummary.remainingInnovationCost, locale, 0)}{" "}
                  <small>
                    {tLocale(locale, "v2.ui.f61dd319", "({v0}/{v1} owned)", { v0: activePathSummary.countryOwnedCount, v1: activePathSummary.totalTechCount })}
                  </small>
                </strong>
              </div>
            ) : null}
          </div>

          {activePathSummary.byEra.length > 1 ? (
            <div className="v2-tech-route-eras">
              {activePathSummary.byEra.map((eb) => (
                <span key={eb.eraKey} className="v2-tech-route-era-chip tnum">
                  {getTechnologyEraLabel(eb.eraKey, eras, i18n)} ×{eb.count}
                </span>
              ))}
            </div>
          ) : null}

          <p className="v2-tech-route-footnote">
            {tLocale(locale, "v2.ui.1c497082", "Base cost only. Use the Tech Simulator tool for ahead-of-time era penalties, tech spread, Power Bloc Advanced Research, and modifiers.")}
          </p>
        </section>
      ) : null}

      {/* Layer 1: Technology Tree Lineage + Local Mini-Graph */}
      <section className="v2-tech-section">
        <div className="v2-tech-section-head">
          <h2>{tLocale(locale, "v2.ui.39c642ea", "Research Lineage")}</h2>
          {viewMode === "list" ? (
            <a
              className="v2-btn v2-btn-sm v2-tech-desktop-only"
              href={buildHref(
                `/technology/${encodeURIComponent(activeTech.key)}`,
                { query: buildTreeQuery() },
              )}
              onClick={(e) =>
                onSpaLinkClick(
                  e,
                  `/technology/${encodeURIComponent(activeTech.key)}`,
                  buildTreeQuery(),
                )
              }
            >
              <LucideIcon name="git-branch" size={14} />
              <span>{tLocale(locale, "v2.ui.ec98f90c", "Locate in Tree")}</span>
            </a>
          ) : (
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              {graphLayout.nodes.has(activeTech.key) ? (
                <button
                  type="button"
                  className="v2-btn v2-btn-sm v2-tech-desktop-only"
                  onClick={() => onPanToCurrentNode(activeTech.key)}
                >
                  <LucideIcon name="crosshair" size={13} />
                  <span>{tLocale(locale, "v2.ui.4182f861", "Pan to Node")}</span>
                </button>
              ) : null}
              <a
                className="v2-btn v2-btn-sm v2-tech-desktop-only"
                href={buildHref(
                  `/technology/${encodeURIComponent(activeTech.key)}`,
                  listDetailQuery ? { query: listDetailQuery } : undefined,
                )}
                onClick={(e) =>
                  onSpaLinkClick(
                    e,
                    `/technology/${encodeURIComponent(activeTech.key)}`,
                    listDetailQuery,
                  )
                }
              >
                <LucideIcon name="panel-left" size={14} />
                <span>{tLocale(locale, "v2.ui.56f17038", "Full Detail")}</span>
              </a>
            </div>
          )}
        </div>

        {/* Local Upstream -> Current -> Downstream Mini-Graph */}
        <div className="v2-tech-mini-graph" aria-label={tLocale(locale, "v2.ui.d5e27839", "Local lineage map")}>
          <div className="v2-tech-mini-col">
            <div className="v2-tech-mini-col-head">
              {t("board.technology.prerequisites", "Prerequisites")}
            </div>
            {activePrerequisites.length > 0 ? (
              <div className="v2-tech-mini-stack">
                {activePrerequisites.map((pre) => {
                  const next = techDetailRoute(pre.key);
                  const preName = entityText(i18n, pre, "name", pre.key);
                  return (
                    <EntityPill
                      key={pre.key}
                      label={preName}
                      colorGroup={7}
                      iconSrc={resolveTechnologyIconUrl(pre.icon, pre.key, siteId)}
                      href={buildHref(next.path, next.query ? { query: next.query } : undefined)}
                      onClick={() => onNavigateAndPanToTech(pre.key)}
                      tooltipTitle={preName}
                      tooltipContent={
                        <TechnologyTooltipBody
                          tech={techByKey.get(pre.key) || pre}
                          fallbackKey={pre.key}
                          eras={eras}
                          techByKey={techByKey}
                          i18n={i18n}
                          siteId={manifest.id}
                        />
                      }
                    />
                  );
                })}
              </div>
            ) : (
              <span className="v2-tech-mini-empty">
                {tLocale(locale, "v2.ui.3bb1480b", "Root tech")}
              </span>
            )}
          </div>

          <div className="v2-tech-mini-arrow" aria-hidden="true">
            <LucideIcon name="arrow-right" size={14} />
          </div>

          <div className="v2-tech-mini-col is-center">
            <div className="v2-tech-mini-col-head">{tLocale(locale, "v2.ui.27e66fb2", "Current")}</div>
            <div className="v2-tech-mini-current">
              {techIcon ? (
                <img
                  src={techIcon}
                  alt=""
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              ) : null}
              <span>{techName}</span>
            </div>
          </div>

          <div className="v2-tech-mini-arrow" aria-hidden="true">
            <LucideIcon name="arrow-right" size={14} />
          </div>

          <div className="v2-tech-mini-col">
            <div className="v2-tech-mini-col-head">
              {t("board.technology.unlocks", "Unlocks")}
            </div>
            {activeUnlocks.length > 0 ? (
              <div className="v2-tech-mini-stack">
                {activeUnlocks.map((u) => {
                  const next = techDetailRoute(u.key);
                  const uName = entityText(i18n, u, "name", u.key);
                  return (
                    <EntityPill
                      key={u.key}
                      label={uName}
                      colorGroup={7}
                      iconSrc={resolveTechnologyIconUrl(u.icon, u.key, siteId)}
                      href={buildHref(next.path, next.query ? { query: next.query } : undefined)}
                      onClick={() => onNavigateAndPanToTech(u.key)}
                      tooltipTitle={uName}
                      tooltipContent={
                        <TechnologyTooltipBody
                          tech={techByKey.get(u.key) || u}
                          fallbackKey={u.key}
                          eras={eras}
                          techByKey={techByKey}
                          i18n={i18n}
                          siteId={manifest.id}
                        />
                      }
                    />
                  );
                })}
              </div>
            ) : (
              <span className="v2-tech-mini-empty">
                {tLocale(locale, "v2.ui.59c693c3", "Terminal tech")}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Layer 2: Modifiers (Vertical list + exact polarity coloring) */}
      {(activeTech.modifiers?.length ?? 0) > 0 ? (
        <section className="v2-tech-section">
          <div className="v2-tech-section-head">
            <h2>{t("board.technology.modifiers", "Modifiers")}</h2>
            <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
              {activeTech.modifiers!.length}
            </span>
          </div>
          <div className="v2-tech-mod-list">
            {activeTech.modifiers!.map((mod, idx) => {
              const tone = resolveTechnologyModifierTone(mod);
              const valText = formatTechnologyModifierValue(mod, i18n);
              const modBadge = normalizeModChange(mod, manifest.id);
              return (
                <div key={`${mod.key}-${idx}`} className="v2-tech-mod-row">
                  <span className="v2-tech-mod-name" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <span>{formatTechnologyModifierName(mod, i18n)}</span>
                    <button
                      type="button"
                      className="v2-icon-btn"
                      style={{ width: 20, height: 20 }}
                      title={t("v2.modifiers.traceSource", "Trace all sources of this modifier")}
                      aria-label={t("v2.modifiers.traceSource", "Trace all sources of this modifier")}
                      onClick={() => navigate(`/modifiers/${encodeURIComponent(mod.key)}`)}
                    >
                      <LucideIcon name="search" size={11} />
                    </button>
                    {modBadge ? (
                      <span className="v2-tech-mini-badge is-mod">{modBadge.source}</span>
                    ) : null}
                  </span>
                  <strong
                    className="v2-tech-mod-val tnum"
                    style={{ color: toneToColor(tone) }}
                  >
                    {valText}
                  </strong>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Layer 2: One-time Research Outcomes */}
      {researchResults.length > 0 ? (
        <section className="v2-tech-section">
          <div className="v2-tech-section-head">
            <h2>{t("board.technology.researchResults", "Research Outcomes")}</h2>
          </div>
          <div className="v2-tech-outcome-list">
            {researchResults.map((res, idx) => {
              if (res.kind === "ideology") {
                const fromObj = res.from ? ideologyByKey.get(res.from.key) : null;
                const toObj = res.to ? ideologyByKey.get(res.to.key) : null;
                const fromLabel = res.from
                  ? entityText(i18n, fromObj || res.from, "name", res.from.key)
                  : "";
                const toLabel = res.to
                  ? entityText(i18n, toObj || res.to, "name", res.to.key)
                  : "";
                if (!toLabel) return null;
                const sameDisplayName = Boolean(
                  fromLabel &&
                    fromLabel === toLabel &&
                    res.from &&
                    res.to &&
                    res.from.key !== res.to.key,
                );
                const toSuffix =
                  sameDisplayName && res.from && res.to
                    ? res.to.key.startsWith(`${res.from.key}_`)
                      ? res.to.key.slice(res.from.key.length + 1)
                      : res.to.key.replace(/^ideology_/, "")
                    : "";
                const toDisplayLabel = toSuffix ? `${toLabel} (${toSuffix})` : toLabel;
                const fromPath = res.from ? `/ideology/${encodeURIComponent(res.from.key)}` : "";
                const toPath = res.to ? `/ideology/${encodeURIComponent(res.to.key)}` : "";
                return (
                  <div key={`ideology-${idx}`} className="v2-tech-outcome-row">
                    <span className="v2-tech-outcome-kind">
                      {t("board.technology.ideologyChanges", "Ideology Change")}
                    </span>
                    <div className="v2-tech-outcome-value">
                      {res.from && fromLabel ? (
                        <>
                          <EntityPill
                            label={fromLabel}
                            colorGroup={9}
                            iconSrc={resolveIdeologyIconUrl(fromObj?.icon, siteId)}
                            interactive={canNavIdeology}
                            href={canNavIdeology ? buildHref(fromPath) : undefined}
                            onClick={canNavIdeology ? () => navigate(fromPath) : undefined}
                            tooltipTitle={fromLabel}
                            tooltipContent={
                              <div className="v2-tech-tip">
                                <div className="v2-tech-tip-meta">
                                  <span className="v2-tech-tip-pill">
                                    {fromObj?.character_ideology
                                      ? tLocale(locale, "v2.ui.3159ed99", "Character Ideology")
                                      : tLocale(locale, "v2.ui.7643badc", "Interest Group Ideology")}
                                  </span>
                                </div>
                                {fromObj && cleanTechnologyText(entityText(i18n, fromObj, "desc", ""), i18n) ? (
                                  <p className="v2-tech-tip-desc" style={{ borderTop: 0, paddingTop: 0 }}>
                                    {cleanTechnologyText(entityText(i18n, fromObj, "desc", ""), i18n)}
                                  </p>
                                ) : null}
                                <code className="v2-muted" style={{ fontSize: "12px" }}>{res.from.key}</code>
                              </div>
                            }
                          />
                          <span className="v2-muted" aria-hidden="true">→</span>
                        </>
                      ) : null}
                      <EntityPill
                        label={toDisplayLabel}
                        colorGroup={9}
                        iconSrc={resolveIdeologyIconUrl(toObj?.icon, siteId)}
                        interactive={canNavIdeology}
                        href={canNavIdeology ? buildHref(toPath) : undefined}
                        onClick={canNavIdeology ? () => navigate(toPath) : undefined}
                        tooltipTitle={toDisplayLabel}
                        tooltipContent={
                          <div className="v2-tech-tip">
                            <div className="v2-tech-tip-meta">
                              <span className="v2-tech-tip-pill">
                                {toObj?.character_ideology
                                  ? tLocale(locale, "v2.ui.3159ed99", "Character Ideology")
                                  : tLocale(locale, "v2.ui.7643badc", "Interest Group Ideology")}
                              </span>
                            </div>
                            {toObj && cleanTechnologyText(entityText(i18n, toObj, "desc", ""), i18n) ? (
                              <p className="v2-tech-tip-desc" style={{ borderTop: 0, paddingTop: 0 }}>
                                {cleanTechnologyText(entityText(i18n, toObj, "desc", ""), i18n)}
                              </p>
                            ) : null}
                            <code className="v2-muted" style={{ fontSize: "12px" }}>{res.to?.key || ""}</code>
                          </div>
                        }
                      />
                    </div>
                  </div>
                );
              }

              if (res.kind === "journal" || res.kind === "event") {
                const label = entityText(i18n, res, "name", res.key || "");
                if (!label) return null;
                return (
                  <div key={`${res.kind}-${idx}`} className="v2-tech-outcome-row">
                    <span className="v2-tech-outcome-kind">
                      {res.kind === "journal"
                        ? tLocale(locale, "v2.ui.d70c6278", "Journal Entry")
                        : tLocale(locale, "entity.event", "Event")}
                    </span>
                    <div className="v2-tech-outcome-value">
                      <EntityPill label={label} colorGroup={11} interactive={false} />
                    </div>
                  </div>
                );
              }

              if (res.kind === "political-movement") {
                return (
                  <div key={`pm-${idx}`} className="v2-tech-outcome-row">
                    <span className="v2-tech-outcome-kind">
                      {tLocale(locale, "enum.ideologyType.movement", "Political Movement")}
                    </span>
                    <div className="v2-tech-outcome-value">
                      <span style={{ fontSize: "var(--text-sm)" }}>
                        {t(
                          "board.technology.politicalMovement",
                          "Starts a political movement",
                        )}
                      </span>
                    </div>
                  </div>
                );
              }

              return null;
            })}
          </div>
        </section>
      ) : null}

      {/* Layer 2: Unlocks & Related Game Entities */}
      {relatedGroups.length > 0 ? (
        <section className="v2-tech-section">
          <div className="v2-tech-section-head">
            <h2>{t("board.technology.relatedContent", "Unlocks & Related Content")}</h2>
            <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
              {totalRelatedCount}
            </span>
          </div>
          <div className="v2-tech-rel-grid">{relatedGroups}</div>
        </section>
      ) : null}

      {/* Layer 2: Reverse Associations (Journals, Decisions & Company Establishment Conditions) */}
      {reverseTotalCount > 0 ? (
        <section className="v2-tech-section">
          <div className="v2-tech-section-head">
            <h2>{t("v2.tech.reverseAssocTitle", "Referenced By (Journals, Decisions & Companies)")}</h2>
            <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
              {reverseTotalCount}
            </span>
          </div>
          <div className="v2-tech-rel-grid">
            {reverseAssoc.journals.length > 0 ? (
              <div className="v2-tech-rel-group">
                <div className="v2-tech-rel-group-head">
                  <span>{t("v2.tech.reverseJournals", "Related Journal Entries")}</span>
                  <span className="v2-muted tnum">{reverseAssoc.journals.length}</span>
                </div>
                <div className="v2-pill-flow">
                  {reverseAssoc.journals.map((ref) => {
                    const label = getJournalTitle(ref.record as JournalEntryRecord, locale, i18n.dataMessages);
                    const target = `/journal/${encodeURIComponent(ref.key)}`;
                    return (
                      <EntityPill
                        key={ref.key}
                        label={label}
                        colorGroup={11}
                        href={canNavJournal ? buildHref(target) : undefined}
                        interactive={canNavJournal}
                        tooltipTitle={label}
                        tooltipContent={
                          <span className="v2-muted">
                            {t("v2.tech.reverseJournalTip", "References this technology in journal script triggers/effects.")}
                          </span>
                        }
                        onClick={canNavJournal ? (e) => onSpaLinkClick(e as React.MouseEvent<HTMLAnchorElement>, target) : undefined}
                      />
                    );
                  })}
                </div>
              </div>
            ) : null}

            {reverseAssoc.decisions.length > 0 ? (
              <div className="v2-tech-rel-group">
                <div className="v2-tech-rel-group-head">
                  <span>{t("v2.tech.reverseDecisions", "Related Decisions")}</span>
                  <span className="v2-muted tnum">{reverseAssoc.decisions.length}</span>
                </div>
                <div className="v2-pill-flow">
                  {reverseAssoc.decisions.map((ref) => {
                    const label = getDecisionName(ref.record as DecisionRecord, locale, i18n.dataMessages);
                    const target = `/decision/${encodeURIComponent(ref.key)}`;
                    return (
                      <EntityPill
                        key={ref.key}
                        label={label}
                        colorGroup={11}
                        href={canNavDecision ? buildHref(target) : undefined}
                        interactive={canNavDecision}
                        tooltipTitle={label}
                        tooltipContent={
                          <span className="v2-muted">
                            {t("v2.tech.reverseDecisionTip", "References this technology in decision availability or effects.")}
                          </span>
                        }
                        onClick={canNavDecision ? (e) => onSpaLinkClick(e as React.MouseEvent<HTMLAnchorElement>, target) : undefined}
                      />
                    );
                  })}
                </div>
              </div>
            ) : null}

            {extraConditionCompanies.length > 0 ? (
              <div className="v2-tech-rel-group">
                <div className="v2-tech-rel-group-head">
                  <span>{t("v2.tech.reverseCompanyConditions", "Company Establishment Conditions")}</span>
                  <span className="v2-muted tnum">{extraConditionCompanies.length}</span>
                </div>
                <div className="v2-pill-flow">
                  {extraConditionCompanies.map((ref) => {
                    const label = entityText(i18n, ref.record, "name", ref.key);
                    const target = `/company/${encodeURIComponent(ref.key)}`;
                    const relNote =
                      ref.relation === "prestige"
                        ? t("v2.tech.companyRelPrestige", "Prestige good unlock trigger")
                        : ref.relation === "required"
                          ? t("v2.tech.companyRelRequired", "Required technology")
                          : t("v2.tech.companyRelCondition", "Company potential/possible condition");
                    return (
                      <EntityPill
                        key={ref.key}
                        label={label}
                        colorGroup={3}
                        href={canNavCompany ? buildHref(target) : undefined}
                        interactive={canNavCompany}
                        tooltipTitle={label}
                        tooltipContent={<span className="v2-muted">{relNote}</span>}
                        onClick={canNavCompany ? (e) => onSpaLinkClick(e as React.MouseEvent<HTMLAnchorElement>, target) : undefined}
                      />
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Layer 2: State Trait Impacts */}
      {activeStateTraitGroups.length > 0 ? (
        <section className="v2-tech-section">
          <div className="v2-tech-section-head">
            <h2>{tLocale(locale, "v2.ui.b60653f6", "State Trait Impacts")}</h2>
            <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
              {tLocale(locale, "v2.ui.21792a92", "{v0} traits", { v0: activeStateTraitImpacts.length })}
            </span>
          </div>
          <div className="v2-tech-trait-impact-list">
            {activeStateTraitGroups.map((group) => (
              <div key={group.groupKey} className="v2-tech-trait-group-card">
                <div className="v2-tech-trait-group-head">
                  <span className="v2-tech-trait-group-kind">
                    {group.kind === "disable"
                      ? tLocale(locale, "v2.ui.8c075acb", "Disables State Trait")
                      : group.kind === "colonize"
                        ? tLocale(locale, "v2.ui.02955242", "Required for Colonization")
                        : tLocale(locale, "v2.ui.3f9ed0d3", "Alters Trait Modifiers")}
                  </span>
                  {group.modifiers.length > 0 ? (
                    <div className="v2-tech-trait-impact-mods">
                      {group.modifiers.map((m, idx) => (
                        <span key={`${m.key}-${idx}`} className="v2-tech-trait-mod-chip">
                          <span>{m.name}</span>
                          <strong className="tnum" style={{ color: toneToColor(m.tone) }}>
                            {m.valueText}
                          </strong>
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <span className="v2-muted tnum v2-tech-trait-group-count">
                    {group.traits.length}
                  </span>
                </div>
                <div className="v2-pill-flow">
                  {group.traits.map(({ trait, traitName }) => (
                    <EntityPill
                      key={trait.key}
                      label={traitName}
                      colorGroup={2}
                      iconSrc={stateTraitIconUrl(trait, siteId)}
                      interactive={false}
                      tooltipTitle={traitName}
                      tooltipContent={
                        <StateTraitDetailBlock
                          trait={trait}
                          i18n={i18n}
                          siteId={siteId}
                          technologiesByKey={techByKey}
                          compact
                        />
                      }
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Layer 2: 1836 Starting Countries (Sorted by Great Power Rank) */}
      {(activeStartingCountries.length > 0 || unresearchable) ? (
        <section className="v2-tech-section">
          <div className="v2-tech-section-head">
            <h2>
              {unresearchable
                ? t(
                    "board.technology.obtainableCountries",
                    "Countries with This Technology",
                  )
                : tLocale(locale, "v2.ui.72a587cd", "1836 Starting Countries (By Rank)")}
            </h2>
            <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
              {tLocale(locale, "v2.ui.de420301", "{v0} countries", { v0: activeStartingCountries.length })}
            </span>
          </div>

          {unresearchable ? (
            <p className="v2-tech-notice">
              {activeStartingCountries.length > 0
                ? t(
                    "board.technology.unresearchableNote",
                    "Cannot be researched normally; only starting countries possess this technology:",
                  )
                : tLocale(locale, "v2.ui.1927b453", "Cannot be researched normally and no country starts with it in 1836 (unlocked via special mechanics, companies, or events).")}
            </p>
          ) : null}

          {activeStartingCountries.length > 0 ? (
            <div>
              <div className="v2-pill-flow">
                {(expandStartingCountries
                  ? activeStartingCountries
                  : activeStartingCountries.slice(0, STARTING_COUNTRY_PREVIEW)
                ).map((country) => {
                  const path = `/country/${encodeURIComponent(country.tag)}`;
                  const display = getCountryDisplayName(country, countryNameCtx).displayName;
                  return (
                    <EntityPill
                      key={country.tag}
                      label={display}
                      tagPrefix={country.tag}
                      colorGroup={1}
                      interactive={canNavCountry}
                      href={canNavCountry ? buildHref(path) : undefined}
                      onClick={canNavCountry ? () => navigate(path) : undefined}
                    />
                  );
                })}
              </div>
              {activeStartingCountries.length > STARTING_COUNTRY_PREVIEW ? (
                <button
                  type="button"
                  className="v2-btn v2-btn-sm"
                  style={{ marginTop: 8 }}
                  onClick={onToggleExpandStartingCountries}
                >
                  {expandStartingCountries
                    ? tLocale(locale, "v2.ui.a389c4e6", "Collapse country list")
                    : tLocale(locale, "v2.ui.632445de", "Show all {v0} countries", { v0: activeStartingCountries.length })}
                </button>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Layer 3: Paradox Script Conditions & AI Weights */}
      {activeScriptSections.length > 0 ? (
        <section className="v2-tech-section">
          <div className="v2-tech-section-head">
            <h2>{tLocale(locale, "v2.ui.7db1c29a", "Scripts & Research Rules")}</h2>
          </div>
          <PdxScriptCard
            sections={activeScriptSections}
            scope="country"
            selfEntityKey={activeTech.key}
            inline
          />
        </section>
      ) : null}
    </>
  );
}
