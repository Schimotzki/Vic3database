import { isChineseLocale } from "@/core/locales-config";
import { useEffect, useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import {
  getCountryCapitalKey,
  getCountryColorHex,
  getCountryColorRgb,
  getCountryDefaultFlagUrl,
  getCountryDisplayName,
  getCountryPrimaryCultureKeys,
  getCountryStartingStateCount,
  isCountryFlagTrue,
} from "@/core/domain/country-engine";
import {
  getReligionDisplayName,
  getReligionIconUrl,
} from "@/core/domain/culture-engine";
import { getAchievementIconUrl } from "@/core/domain/achievement-engine";
import { entityText, formatNumber, tLocale } from "@/core/i18n";
import { isRouteSupportedBySite } from "@/core/site-manifest";
import { normalizeModChange, siteDisplayTitle } from "@/core/site-manifest";
import { useAchievedAchievements } from "@/core/site-preferences";
import type {
  BuildingRecord,
  CharacterPortraitEntry,
  CharacterRecord,
  CharacterRefs,
  ContentByCountryBucket,
  CountryFlagEntry,
  CountryRecord,
  CultureRecord,
  DecisionRecord,
  EventRecord,
  GeographicRegionRecord,
  IdeologyRecord,
  InterestGroupRecord,
  JournalEntryRecord,
  LawAmendmentRecord,
  LawGroupRecord,
  LawRecord,
  PartyRecord,
  ReligionRecord,
  StateRegionRecord,
  StrategicRegionRecord,
  TechnologyRecord,
} from "@/core/types";
import {
  CountryCharactersTab,
  CountryFlavorTab,
  CountryInterestGroupsTab,
} from "./CountryIgFlavorCharsTabs";
import { CountryRegionsTab, CountrySocietyTab } from "./CountrySocietyRegionsTab";
import {
  CountryDiplomacyTab,
  CountryLawsTab,
  CountryResourcesTab,
  CountryTechnologyTab,
} from "./CountryStartingDataTabs";
import { CountryVariantsTab } from "./CountryVariantsTab";

export type CountryDetailTabKey =
  | "variants"
  | "society"
  | "regions"
  | "resources"
  | "technology"
  | "laws"
  | "diplomacy"
  | "interest-groups"
  | "flavor"
  | "characters";

export const COUNTRY_DETAIL_TAB_KEYS: readonly CountryDetailTabKey[] = Object.freeze([
  "variants",
  "society",
  "regions",
  "resources",
  "technology",
  "laws",
  "diplomacy",
  "interest-groups",
  "flavor",
  "characters",
]);

interface CountryDetailViewProps {
  country: CountryRecord;
  activeTab: CountryDetailTabKey;
  subtab?: string;
  flagMap: Readonly<Record<string, CountryFlagEntry>>;
  byTag: ReadonlyMap<string, CountryRecord>;
  byCulture: ReadonlyMap<string, CultureRecord>;
  byStateRegion: ReadonlyMap<string, StateRegionRecord>;
  byStrategicRegion: ReadonlyMap<string, StrategicRegionRecord>;
  byGeographicRegion: ReadonlyMap<string, GeographicRegionRecord>;
  byBuilding: ReadonlyMap<string, BuildingRecord>;
  byReligion: ReadonlyMap<string, ReligionRecord>;
  byLaw: ReadonlyMap<string, LawRecord>;
  lawGroupsByKey: ReadonlyMap<string, LawGroupRecord>;
  amendmentsByKey: ReadonlyMap<string, LawAmendmentRecord>;
  byInterestGroup: ReadonlyMap<string, InterestGroupRecord>;
  byIdeology: ReadonlyMap<string, IdeologyRecord>;
  technologies: TechnologyRecord[];
  parties: PartyRecord[];
  journalEntries: JournalEntryRecord[];
  journalEntryGroups: Array<Record<string, unknown>>;
  events: EventRecord[];
  decisions: DecisionRecord[];
  contentByCountry: Readonly<Record<string, ContentByCountryBucket>>;
  characters: CharacterRecord[];
  characterRefs: CharacterRefs | null;
  characterPortraits: Readonly<Record<string, CharacterPortraitEntry | string>>;
  hasCharacterModule: boolean;
  tabLoading?: boolean;
  availableChunks?: Readonly<Record<string, unknown>>;
  loadedChunks?: ReadonlySet<string>;
  onSelectTab: (tab: CountryDetailTabKey, sub?: string) => void;
  onBackToBoard: () => void;
}

function fallbackFlagUrl(src: string): string {
  if (src.startsWith("/vc/assets/")) return src.slice(3);
  return "";
}

export function CountryDetailView({
  country,
  activeTab,
  subtab,
  flagMap,
  byTag,
  byCulture,
  byStateRegion,
  byStrategicRegion,
  byGeographicRegion,
  byBuilding,
  byReligion,
  byLaw,
  lawGroupsByKey,
  amendmentsByKey,
  byInterestGroup,
  byIdeology,
  technologies,
  parties,
  journalEntries,
  journalEntryGroups,
  events,
  decisions,
  contentByCountry,
  characters,
  characterRefs,
  characterPortraits,
  hasCharacterModule,
  tabLoading = false,
  availableChunks,
  loadedChunks,
  onSelectTab,
  onBackToBoard,
}: CountryDetailViewProps) {
  const { i18n, locale, manifest, route, dataset, navigate, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const { achievedKeys } = useAchievedAchievements();
  const canNavigateAchievement = isRouteSupportedBySite(manifest, "/achievement");
  const relatedAchievements = useMemo(() => {
    const tagUpper = country.tag.toUpperCase();
    return (dataset?.achievements || []).filter((ach) =>
      (ach.related_countries || []).some((rc) => String(rc.tag || "").toUpperCase() === tagUpper),
    );
  }, [dataset?.achievements, country.tag]);
  const canNavigateCulture = isRouteSupportedBySite(manifest, "/culture");
  const canNavigateReligion = isRouteSupportedBySite(manifest, "/religion");
  const [flagBroken, setFlagBroken] = useState(false);

  useEffect(() => {
    setFlagBroken(false);
  }, [country.tag]);

  const { displayName, baseName } = useMemo(
    () =>
      getCountryDisplayName(country, {
        i18n,
        byTag,
        byStateRegion,
        byGeographicRegion,
        byLaw,
      }),
    [country, i18n, byTag, byStateRegion, byGeographicRegion, byLaw],
  );

  const existsAtStart = isCountryFlagTrue(country.existsAtStart);
  const startingStateCount = getCountryStartingStateCount(country);

  const tabs = useMemo(() => {
    const flagEntry = flagMap[country.tag];
    const variantsCount =
      (flagEntry?.variants?.length || 0) +
      (country.dynamicNameVariants?.length || 0) +
      (country.dynamicMapColorRules?.length || 0);
    const startingLawCount = country.startingLaws?.length || 0;
    const startingDiploCount = country.startingDiplomacy?.length || 0;
    const hasTechSnapshot =
      country.startingTechnologyTier != null ||
      (country.startingTechnologies?.length || 0) > 0 ||
      (country.startingTechnologyTemplateTechnologies?.length || 0) > 0 ||
      (country.startingTechnologyEras?.length || 0) > 0;
    const igFlavorCount = (country.interestGroups || []).filter((g) => g.display_name?.is_flavored).length;
    const hasIgChunk = !availableChunks || Boolean(availableChunks.ideology);
    const hasContentChunk = !availableChunks || Boolean(availableChunks.content || availableChunks.party);
    const hasTechChunk = !availableChunks || Boolean(availableChunks.technology);
    const hasLawChunk = !availableChunks || Boolean(availableChunks.law);

    const flavorLoaded = Boolean(loadedChunks?.has("content") || loadedChunks?.has("party"));
    const flavorBucket = contentByCountry[country.tag];
    const flavorCount = flavorLoaded
      ? (flavorBucket?.journals?.length || 0) +
        (flavorBucket?.events?.length || 0) +
        (flavorBucket?.decisions?.length || 0)
      : null;

    const charLoaded = Boolean(loadedChunks?.has("character"));
    const charBucket = characterRefs?.byCountry?.[country.tag];
    const charCount = charLoaded
      ? charBucket
        ? (charBucket.starting?.length || 0) +
          (charBucket.template?.length || 0) +
          (charBucket.event?.length || 0)
        : characters.filter(
            (ch) =>
              (ch.starting_country_tags || []).includes(country.tag) ||
              (ch.country_tags || []).includes(country.tag),
          ).length
      : null;

    const list: Array<{
      key: CountryDetailTabKey;
      label: string;
      count?: number | null;
      dimmed?: boolean;
    }> = [
      {
        key: "variants",
        label: t("board.country.tabs.variants", "Variants"),
        count: variantsCount > 0 ? variantsCount : null,
        dimmed: variantsCount === 0,
      },
      {
        key: "society",
        label: t("board.country.tabs.society", "Society"),
      },
      {
        key: "regions",
        label: t("board.country.tabs.regions", "Regions"),
        count: startingStateCount > 0 ? startingStateCount : null,
      },
      {
        key: "resources",
        label: t("board.country.tabs.resources", "Resources"),
        dimmed: startingStateCount === 0,
      },
      {
        key: "technology",
        label: t("board.country.tabs.technology", "Technology"),
        dimmed: !existsAtStart || !hasTechChunk || !hasTechSnapshot,
      },
      {
        key: "laws",
        label: t("board.country.tabs.laws", "Laws"),
        count: existsAtStart && startingLawCount > 0 ? startingLawCount : null,
        dimmed: !existsAtStart || !hasLawChunk || startingLawCount === 0,
      },
      {
        key: "diplomacy",
        label: t("board.country.tabs.diplomacy", "Diplomacy"),
        count: existsAtStart && startingDiploCount > 0 ? startingDiploCount : null,
        dimmed: !existsAtStart || startingDiploCount === 0,
      },
      {
        key: "interest-groups",
        label: t("board.country.tabs.interestGroups", "Interest Groups"),
        count: igFlavorCount > 0 ? igFlavorCount : null,
        dimmed: !hasIgChunk && !(country.interestGroups && country.interestGroups.length > 0),
      },
      {
        key: "flavor",
        label: t("board.country.tabs.flavor", "Flavor"),
        count: flavorCount != null && flavorCount > 0 ? flavorCount : null,
        dimmed: !hasContentChunk || (flavorLoaded && flavorCount === 0),
      },
    ];
    if (hasCharacterModule) {
      list.push({
        key: "characters",
        label: t("board.country.tabs.characters", "Characters"),
        count: charCount != null && charCount > 0 ? charCount : null,
        dimmed: charLoaded && charCount === 0,
      });
    }
    return list;
  }, [
    t,
    isEn,
    hasCharacterModule,
    flagMap,
    country,
    existsAtStart,
    startingStateCount,
    availableChunks,
    loadedChunks,
    contentByCountry,
    characterRefs,
    characters,
  ]);

  const [tabsScrolledEnd, setTabsScrolledEnd] = useState(true);
  const tabsRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = tabsRef.current;
    if (!el) return;
    const update = () => {
      const canScroll = el.scrollWidth > el.clientWidth + 1;
      const atEnd = !canScroll || el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
      setTabsScrolledEnd(atEnd);
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    ro?.observe(el);
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      ro?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [tabs]);

  // Sync document.title strictly with sub-tab specification (docs/AGENT_WORKFLOW.md 3.4)
  useEffect(() => {
    const tabLabel = tabs.find((x) => x.key === activeTab)?.label || "";
    const siteName = siteDisplayTitle(manifest, locale);
    document.title = tabLabel
      ? `${displayName} (${country.tag}) · ${tabLabel} - ${siteName}`
      : `${displayName} (${country.tag}) - ${siteName}`;
  }, [displayName, country.tag, activeTab, tabs, manifest, locale]);

  const flagUrl = getCountryDefaultFlagUrl(country.tag, flagMap);
  const colorHex = getCountryColorHex(country);
  const colorRgb = getCountryColorRgb(country);
  const capitalKey = getCountryCapitalKey(country);
  const capitalRec = capitalKey ? byStateRegion.get(capitalKey) : null;
  const primaryCultureKeys = getCountryPrimaryCultureKeys(country);
  const religionKey = country.religion || "";
  const religionRec = religionKey ? byReligion.get(religionKey) : null;
  const modChange = route.siteId !== "vic3" ? normalizeModChange(country, route.siteId) : null;

  const countryTypeLabel = country.countryType
    ? (country.countryTypeLoc ? i18n.dataMessages[country.countryTypeLoc] : "") ||
      t(`enum.countryType.${country.countryType}`, country.countryType)
    : t("ui.none", "None");

  const countryTierLabel = country.tier
    ? (country.tierLoc ? i18n.dataMessages[country.tierLoc] : "") ||
      t(`enum.tier.${country.tier}`, country.tier)
    : t("ui.none", "None");

  return (
    <div className="v2-country-detail">
      {/* Header Bar */}
      <header className="v2-card v2-country-detail-head">
        <div className="v2-country-detail-title-row">
          <button
            type="button"
            className="v2-icon-btn"
            onClick={onBackToBoard}
            aria-label={tLocale(locale, "v2.ui.c0d0f695", "Back to Countries")}
            title={tLocale(locale, "v2.ui.c0d0f695", "Back to Countries")}
          >
            <LucideIcon name="arrow-left" size={16} />
            <span>{tLocale(locale, "nav.country", "Countries")}</span>
          </button>

          <div className="v2-country-title-identity">
            {flagUrl && !flagBroken ? (
              <img
                className="v2-country-flag-title"
                src={flagUrl}
                alt={`${displayName} (${country.tag})`}
                onError={(e) => {
                  const fb = fallbackFlagUrl(e.currentTarget.getAttribute("src") || "");
                  if (fb && e.currentTarget.dataset.fbTried !== "1") {
                    e.currentTarget.dataset.fbTried = "1";
                    e.currentTarget.src = fb;
                  } else {
                    setFlagBroken(true);
                  }
                }}
              />
            ) : (
              <span
                className="v2-country-color-title"
                style={{ backgroundColor: colorHex || "var(--vic-border-subtle)" }}
                aria-hidden="true"
              />
            )}
            <div className="v2-country-title-copy">
              <div className="v2-country-title-line">
                <h1 title={baseName !== displayName ? baseName : undefined}>{displayName}</h1>
                <span className="v2-country-tag-code is-lg">{country.tag}</span>
                {modChange ? (
                  <span
                    className={`v2-tag ${modChange.kind === "added" ? "is-positive" : "is-accent"}`}
                  >
                    {modChange.source}{" "}
                    {modChange.kind === "added"
                      ? tLocale(locale, "board.company.diffAdded", "Added")
                      : tLocale(locale, "v2.ui.064b1dc6", "Adjusted")}
                  </span>
                ) : null}
              </div>
              {baseName !== displayName ? (
                <p className="v2-muted v2-country-base-subtitle">
                  {tLocale(locale, "v2.ui.ad9caafc", "Base definition: {v0}", { v0: baseName })}
                </p>
              ) : null}
            </div>
          </div>

          <div className="v2-country-head-actions">
            {isRouteSupportedBySite(manifest, "/company/solver") ? (
              <button
                type="button"
                className="v2-btn-secondary"
                onClick={() => navigate("/company/solver", { query: { ctry: country.tag } })}
              >
                <LucideIcon name="briefcase" size={14} />
                <span>{t("v2.country.openCompanySolver", "Company Solver")}</span>
              </button>
            ) : null}
            <button
              type="button"
              className="v2-btn-secondary"
              onClick={() => navigate("/culture/incorporation", { query: { tag: country.tag } })}
            >
              <LucideIcon name="clock" size={14} />
              <span>{tLocale(locale, "v2.ui.a1ff600a", "Incorporation")}</span>
            </button>
            {startingStateCount > 0 ? (
              <button
                type="button"
                className="v2-btn-secondary"
                onClick={() => navigate("/region", { query: { owner: country.tag } })}
              >
                <LucideIcon name="map" size={14} />
                <span>{tLocale(locale, "v2.ui.f5d3b9c2", "Map")}</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* Layer 1: 6-card Core Overview */}
        <section
          className="v2-country-overview-grid"
          aria-label={t("board.country.overview", "Country Overview")}
        >
          <div className="v2-country-overview-card">
            <span className="v2-country-overview-label">
              {t("board.country.type", "Country Type")}
            </span>
            <div className="v2-country-overview-value">
              <span className="v2-tag">{countryTypeLabel}</span>
            </div>
          </div>

          <div className="v2-country-overview-card">
            <span className="v2-country-overview-label">
              {t("board.country.tier", "Country Tier")}
            </span>
            <div className="v2-country-overview-value">
              <span className="v2-tag is-accent">{countryTierLabel}</span>
            </div>
          </div>

          <div className="v2-country-overview-card">
            <span className="v2-country-overview-label">
              {t("board.country.capital", "Capital")}
            </span>
            <div className="v2-country-overview-value">
              {capitalKey ? (
                <EntityPill
                  colorGroup={2}
                  iconSrc="/assets/concept-icons/state.png"
                  label={entityText(i18n, capitalRec || { key: capitalKey }, "name", capitalKey)}
                  onClick={() => navigate(`/state-region/${encodeURIComponent(capitalKey)}`)}
                />
              ) : (
                <span className="v2-muted">{t("ui.none", "None")}</span>
              )}
            </div>
          </div>

          <div className="v2-country-overview-card">
            <span className="v2-country-overview-label">
              {t("board.country.primaryCulture", "Primary Cultures")}
            </span>
            <div className="v2-country-overview-value">
              {primaryCultureKeys.length > 0 ? (
                <div className="v2-pill-flow">
                  {primaryCultureKeys.map((ck) => (
                    <EntityPill
                      key={ck}
                      colorGroup={10}
                      iconSrc="/assets/concept-icons/state_homelands.png"
                      label={entityText(i18n, byCulture.get(ck) || { key: ck }, "name", ck)}
                      interactive={canNavigateCulture}
                      onClick={
                        canNavigateCulture
                          ? () => navigate(`/culture/${encodeURIComponent(ck)}`)
                          : undefined
                      }
                    />
                  ))}
                </div>
              ) : (
                <span className="v2-muted">{t("ui.none", "None")}</span>
              )}
            </div>
          </div>

          <div className="v2-country-overview-card">
            <span className="v2-country-overview-label">
              {t("board.country.religion", "State Religion")}
            </span>
            <div className="v2-country-overview-value">
              {religionKey ? (
                <EntityPill
                  colorGroup={10}
                  iconSrc={getReligionIconUrl(religionRec, route.siteId)}
                  label={
                    religionRec
                      ? getReligionDisplayName(religionRec, i18n)
                      : entityText(i18n, { key: religionKey }, "name", religionKey)
                  }
                  interactive={canNavigateReligion}
                  onClick={
                    canNavigateReligion
                      ? () => navigate(`/religion/${encodeURIComponent(religionKey)}`)
                      : undefined
                  }
                />
              ) : (
                <span className="v2-muted">{t("ui.none", "None")}</span>
              )}
            </div>
          </div>

          <div className="v2-country-overview-card">
            <span className="v2-country-overview-label">
              {t("board.country.standardColor", "Map Color")}
            </span>
            <div className="v2-country-overview-value">
              {colorHex ? (
                <span className="v2-color-chip-inline v2-num">
                  <span
                    className="v2-color-swatch"
                    style={{ backgroundColor: colorHex }}
                    aria-hidden="true"
                  />
                  <span className="v2-mono">{colorHex.toUpperCase()}</span>
                  {colorRgb ? (
                    <span className="v2-muted">RGB {colorRgb.join(", ")}</span>
                  ) : null}
                </span>
              ) : (
                <span className="v2-muted">{t("ui.none", "None")}</span>
              )}
            </div>
          </div>
        </section>

        {relatedAchievements.length > 0 ? (
          <section
            className="v2-card"
            style={{
              padding: "10px 14px",
              marginBottom: 12,
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "8px 12px",
            }}
            aria-label={tLocale(locale, "v2.ui.82c64271", "Related Achievements")}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: "var(--text-xs)",
                fontWeight: 700,
                color: "var(--vic-text-muted)",
              }}
            >
              <LucideIcon name="trophy" size={14} />
              <span>
                {tLocale(locale, "v2.ui.3e7b846d", "Related Achievements ({v0})", { v0: relatedAchievements.length })}
              </span>
            </span>
            <div className="v2-pill-flow">
              {relatedAchievements.map((ach) => {
                const achName = entityText(i18n, ach, "name", ach.key);
                const done = achievedKeys.has(ach.key);
                const target = `/achievement/${encodeURIComponent(ach.key)}`;
                return (
                  <EntityPill
                    key={ach.key}
                    colorGroup={11}
                    iconSrc={getAchievementIconUrl(ach)}
                    label={done ? `${achName} ✓` : achName}
                    interactive={canNavigateAchievement}
                    href={canNavigateAchievement ? buildHref(target) : undefined}
                    onClick={canNavigateAchievement ? () => navigate(target) : undefined}
                  />
                );
              })}
            </div>
          </section>
        ) : null}

        {/* 10-Tab Navigation */}
        <div className={`v2-country-detail-tabs-wrap${tabsScrolledEnd ? " is-scrolled-end" : ""}`}>
          <nav
            ref={tabsRef}
            className="v2-country-detail-tabs"
            role="tablist"
            aria-label={t("board.country.detailSections", "Country Detail Sections")}
          >
            {tabs.map((tab) => {
              const selected = tab.key === activeTab;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={`v2-country-detail-tab-btn ${selected ? "is-active" : ""} ${tab.dimmed && !selected ? "is-dimmed" : ""}`}
                  onClick={() => onSelectTab(tab.key)}
                >
                  <span>{tab.label}</span>
                  {tab.count != null && tab.count > 0 ? (
                    <span className="v2-tab-count v2-num">{formatNumber(tab.count, locale, 0)}</span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Active Tab Panel */}
      <div className="v2-country-detail-panel" role="tabpanel">
        {activeTab === "variants" ? <CountryVariantsTab country={country} flagMap={flagMap} /> : null}
        {activeTab === "society" ? (
          <CountrySocietyTab country={country} byTag={byTag} byCulture={byCulture} />
        ) : null}
        {activeTab === "regions" ? (
          <CountryRegionsTab
            country={country}
            byTag={byTag}
            byCulture={byCulture}
            byStateRegion={byStateRegion}
            byStrategicRegion={byStrategicRegion}
          />
        ) : null}
        {activeTab === "resources" ? (
          <CountryResourcesTab
            country={country}
            byStateRegion={byStateRegion}
            byBuilding={byBuilding}
          />
        ) : null}
        {activeTab === "technology" ? (
          <CountryTechnologyTab
            country={country}
            technologies={technologies}
            loading={tabLoading}
          />
        ) : null}
        {activeTab === "laws" ? (
          <CountryLawsTab
            country={country}
            lawGroupsByKey={lawGroupsByKey}
            amendmentsByKey={amendmentsByKey}
            loading={tabLoading}
          />
        ) : null}
        {activeTab === "diplomacy" ? <CountryDiplomacyTab country={country} byTag={byTag} /> : null}
        {activeTab === "interest-groups" ? (
          <CountryInterestGroupsTab
            key={country.tag}
            country={country}
            byInterestGroup={byInterestGroup}
            byIdeology={byIdeology}
            initialSubtab={subtab}
            loading={tabLoading}
            onSubtabChange={(igKey) => onSelectTab("interest-groups", igKey)}
          />
        ) : null}
        {activeTab === "flavor" ? (
          <CountryFlavorTab
            key={country.tag}
            country={country}
            parties={parties}
            journalEntries={journalEntries}
            journalEntryGroups={journalEntryGroups}
            events={events}
            decisions={decisions}
            contentByCountry={contentByCountry}
            initialSubtab={subtab}
            loading={tabLoading}
            onSubtabChange={(fTab) => onSelectTab("flavor", fTab)}
          />
        ) : null}
        {activeTab === "characters" ? (
          <CountryCharactersTab
            key={country.tag}
            country={country}
            characters={characters}
            characterRefs={characterRefs}
            characterPortraits={characterPortraits}
            loading={tabLoading}
          />
        ) : null}
      </div>
    </div>
  );
}
