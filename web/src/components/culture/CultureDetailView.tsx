import type { Locale } from "@/core/locales-config";
import { useEffect, useMemo, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { InteractiveMapCanvas } from "@/components/InteractiveMapCanvas";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard } from "@/components/PdxScriptCard";
import { useApp } from "@/core/app-context";
import {
  extractCultureRefKey,
  getCultureColorHex,
  getCultureHomelandStateKeys,
  getCultureObsessionKeys,
  getCultureReligionKey,
  getCultureTabooKeys,
  getCultureTraditionRefs,
  getReligionDisplayName,
  getReligionIconUrl,
  normalizeSameTraditionGroups,
  resolveGroupedStartingObsessionTraces,
} from "@/core/domain/culture-engine";
import { entityIconUrl, entityText, formatNumber, tLocale } from "@/core/i18n";
import type { MapLayerMode } from "@/core/map/map-layers";
import { normalizeModChange } from "@/core/site-manifest";
import type {
  BuildingRecord,
  CountryRecord,
  CultureRecord,
  GoodRecord,
  JournalEntryRecord,
  MapDataPayload,
  ReligionRecord,
  StateRegionRecord,
  StrategicRegionRecord,
  VectorMapTopology,
} from "@/core/types";

const COLLAPSE_THRESHOLD = 20;
const CULTURE_DETAIL_MAP_LAYERS: MapLayerMode[] = ["culture", "incorporation"];

export interface CultureDetailViewProps {
  culture: CultureRecord;
  byCulture: ReadonlyMap<string, CultureRecord>;
  byCountry: ReadonlyMap<string, CountryRecord>;
  byReligion: ReadonlyMap<string, ReligionRecord>;
  byStateRegion: ReadonlyMap<string, StateRegionRecord>;
  byStrategicRegion: ReadonlyMap<string, StrategicRegionRecord>;
  byGood: ReadonlyMap<string, GoodRecord>;
  byBuilding: ReadonlyMap<string, BuildingRecord>;
  stateRegions: StateRegionRecord[];
  strategicRegions: StrategicRegionRecord[];
  countries: CountryRecord[];
  journalEntries: JournalEntryRecord[];
  mapData: MapDataPayload | null;
  vectorTopology: VectorMapTopology | null;
  mapLoading: boolean;
  onBack: () => void;
  onFilterByTrait: (param: "hg" | "h" | "lg" | "l" | "tr", key: string) => void;
}

/**
 * Clean all-or-nothing collapsible pill group:
 * <= threshold renders inline immediately; > threshold collapses cleanly to a single expand button
 * (no awkward half-truncated rows) and obeys the section-wide "Expand All / Collapse All" signal.
 */
function CollapsiblePillGroup<T>({
  items,
  renderItem,
  locale,
  forceExpanded,
  limit = COLLAPSE_THRESHOLD,
}: {
  items: readonly T[];
  renderItem: (item: T) => React.ReactNode;
  locale: Locale;
  forceExpanded?: boolean | null;
  limit?: number;
}) {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (forceExpanded === true) setExpanded(true);
    else if (forceExpanded === false) setExpanded(false);
  }, [forceExpanded]);

  if (items.length === 0) return null;
  if (items.length <= limit) {
    return <div className="v2-pill-flow">{items.map(renderItem)}</div>;
  }

  return (
    <div className="v2-collapsible-pill-wrap">
      {expanded ? (
        <>
          <div className="v2-pill-flow">{items.map(renderItem)}</div>
          <button
            type="button"
            className="v2-expand-toggle-btn"
            onClick={() => setExpanded(false)}
          >
            <LucideIcon name="chevron-up" size={13} />
            <span>{tLocale(locale, "v2.ui.collapseItems", "Collapse ({v0})", { v0: items.length })}</span>
          </button>
        </>
      ) : (
        <button
          type="button"
          className="v2-expand-toggle-btn"
          onClick={() => setExpanded(true)}
        >
          <LucideIcon name="chevron-down" size={13} />
          <span>{tLocale(locale, "v2.ui.showAllItems", "Show all {v0} items", { v0: items.length })}</span>
        </button>
      )}
    </div>
  );
}

export function CultureDetailView({
  culture,
  byCulture,
  byCountry,
  byReligion,
  byStateRegion,
  byStrategicRegion,
  byGood,
  byBuilding,
  stateRegions,
  strategicRegions,
  countries,
  journalEntries,
  mapData,
  vectorTopology,
  mapLoading,
  onBack,
  onFilterByTrait,
}: CultureDetailViewProps) {
  const { route, manifest, locale, i18n, navigate, buildHref, t } = useApp();
  const [showMap, setShowMap] = useState(() => (culture.homeland_state_regions || []).length > 0);
  const [detailMapMode, setDetailMapMode] = useState<MapLayerMode>("culture");
  const [relationsExpandAll, setRelationsExpandAll] = useState<boolean | null>(null);

  useEffect(() => {
    setRelationsExpandAll(null);
    setShowMap((culture.homeland_state_regions || []).length > 0);
  }, [culture.key, culture.homeland_state_regions]);

  const displayName = entityText(i18n, culture, "name", culture.key);
  const colorHex = getCultureColorHex(culture);
  const colorRgb = culture.color?.rgb;
  const religionKey = getCultureReligionKey(culture);
  const religionRec = religionKey ? byReligion.get(religionKey) : null;
  const religionIcon = getReligionIconUrl(religionRec, route.siteId);
  const religionLabel = religionRec
    ? getReligionDisplayName(religionRec, i18n)
    : religionKey
      ? entityText(i18n, typeof culture.religion === "object" ? culture.religion : { key: religionKey }, "name", religionKey)
      : "";

  const traditions = useMemo(() => getCultureTraditionRefs(culture), [culture]);
  const homelandStateKeys = useMemo(() => getCultureHomelandStateKeys(culture), [culture]);
  const homelandStateSet = useMemo(() => new Set(homelandStateKeys), [homelandStateKeys]);
  const obsessionKeys = useMemo(() => getCultureObsessionKeys(culture), [culture]);
  const tabooKeys = useMemo(() => getCultureTabooKeys(culture), [culture]);
  const startingObsessions = culture.starting_obsessions || [];
  const groupedStartingObsessions = useMemo(
    () => resolveGroupedStartingObsessionTraces(culture.key, startingObsessions, journalEntries, i18n),
    [culture.key, startingObsessions, journalEntries, i18n],
  );
  const sameTraditionGroups = useMemo(() => normalizeSameTraditionGroups(culture), [culture]);
  const relatedCountries = culture.related_countries || [];
  const modChange = route.siteId !== "vic3" ? normalizeModChange(culture, route.siteId) : null;

  const culturesMapMutable = useMemo(
    () => new Map<string, CultureRecord>(byCulture),
    [byCulture],
  );
  const buildingsMapMutable = useMemo(
    () => new Map<string, BuildingRecord>(byBuilding),
    [byBuilding],
  );

  const hasAnyLongRelationGroup = useMemo(() => {
    const countClean = (arr: Array<{ key: string } | string> | undefined) =>
      (arr || []).map(extractCultureRefKey).filter((k) => Boolean(k && k !== culture.key)).length;
    if (relatedCountries.length > COLLAPSE_THRESHOLD) return true;
    if (countClean(culture.same_language_cultures) > COLLAPSE_THRESHOLD) return true;
    if (countClean(culture.same_language_group_cultures) > COLLAPSE_THRESHOLD) return true;
    if (countClean(culture.same_heritage_cultures) > COLLAPSE_THRESHOLD) return true;
    if (countClean(culture.same_heritage_group_cultures) > COLLAPSE_THRESHOLD) return true;
    return sameTraditionGroups.some(
      (g) => g.cultureKeys.filter((ck) => ck !== culture.key).length > COLLAPSE_THRESHOLD,
    );
  }, [culture, relatedCountries, sameTraditionGroups]);

  const renderCultureRefList = (
    refs: Array<{ key: string; loc?: Record<string, string | undefined> } | string> | undefined,
    groupId: string,
  ) => {
    const keys = (refs || []).map(extractCultureRefKey).filter((k) => Boolean(k && k !== culture.key));
    if (keys.length === 0) {
      return <span className="v2-muted">{t("ui.none", "None")}</span>;
    }
    return (
      <CollapsiblePillGroup
        key={`${culture.key}:${groupId}`}
        items={keys}
        locale={locale}
        forceExpanded={relationsExpandAll}
        renderItem={(ck) => {
          const rec = byCulture.get(ck);
          const label = entityText(i18n, rec || { key: ck }, "name", ck);
          return (
            <EntityPill
              key={ck}
              colorGroup={10}
              iconSrc="/assets/concept-icons/state_homelands.png"
              label={label}
              onClick={() => navigate(`/culture/${encodeURIComponent(ck)}`)}
            />
          );
        }}
      />
    );
  };

  const renderGoodsList = (keys: string[]) => {
    if (keys.length === 0) {
      return <span className="v2-muted">{t("ui.none", "None")}</span>;
    }
    return (
      <div className="v2-pill-flow">
        {keys.map((gk) => {
          const rec = byGood.get(gk);
          const label = rec
            ? entityText(i18n, rec, "name", gk)
            : i18n.dataMessages[`goods:${gk}.name`] || gk;
          const icon = entityIconUrl(rec?.icon, "goods", gk);
          const gPath = `/goods/${encodeURIComponent(gk)}`;
          return (
            <EntityPill
              key={gk}
              colorGroup={3}
              iconSrc={icon}
              label={label}
              href={buildHref(gPath)}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                navigate(gPath);
              }}
            />
          );
        })}
      </div>
    );
  };

  return (
    <div className="v2-culture-detail">
      {/* Header & Flat Summary Bar (Single-layer card, zero Russian-doll nesting) */}
      <section className="v2-card v2-culture-hero-card">
        <div className="v2-culture-detail-head">
          <div className="v2-culture-detail-identity">
            <button
              type="button"
              className="v2-btn-secondary"
              onClick={onBack}
              aria-label={t("ui.back", "Back to Cultures")}
            >
              <LucideIcon name="arrow-left" size={15} />
              <span>{t("ui.back", "Back")}</span>
            </button>
            <span
              className="v2-culture-color-block"
              style={{ backgroundColor: colorHex }}
              aria-hidden="true"
            />
            <div className="v2-culture-detail-title-copy">
              <div className="v2-culture-detail-title-line">
                <h1>{displayName}</h1>
                <span className="v2-tag v2-mono">{culture.key}</span>
                {modChange ? (
                  <span className="v2-tag is-accent">
                    {modChange.source}{" "}
                    {modChange.kind === "added"
                      ? tLocale(locale, "board.company.diffAdded", "Added")
                      : tLocale(locale, "v2.ui.064b1dc6", "Adjusted")}
                  </span>
                ) : null}
              </div>
              <div className="v2-culture-row-pills">
                {culture.heritage_group ? (
                  <button
                    type="button"
                    className="v2-culture-trait-pill is-country-heritage-group v2-culture-trait-btn"
                    title={culture.heritage_group.key}
                    onClick={() => onFilterByTrait("hg", culture.heritage_group!.key)}
                  >
                    {entityText(i18n, culture.heritage_group, "name", culture.heritage_group.key)}
                  </button>
                ) : null}
                {culture.heritage ? (
                  <button
                    type="button"
                    className="v2-culture-trait-pill is-country-heritage v2-culture-trait-btn"
                    title={culture.heritage.key}
                    onClick={() => onFilterByTrait("h", culture.heritage!.key)}
                  >
                    {entityText(i18n, culture.heritage, "name", culture.heritage.key)}
                  </button>
                ) : null}
                {culture.language_group ? (
                  <button
                    type="button"
                    className="v2-culture-trait-pill is-country-language-group v2-culture-trait-btn"
                    title={culture.language_group.key}
                    onClick={() => onFilterByTrait("lg", culture.language_group!.key)}
                  >
                    {entityText(i18n, culture.language_group, "name", culture.language_group.key)}
                  </button>
                ) : null}
                {culture.language ? (
                  <button
                    type="button"
                    className="v2-culture-trait-pill is-country-language v2-culture-trait-btn"
                    title={culture.language.key}
                    onClick={() => onFilterByTrait("l", culture.language!.key)}
                  >
                    {entityText(i18n, culture.language, "name", culture.language.key)}
                  </button>
                ) : null}
                {traditions.map((tr) => (
                  <button
                    key={tr.key}
                    type="button"
                    className="v2-culture-trait-pill is-country-tradition v2-culture-trait-btn"
                    title={tr.key}
                    onClick={() => onFilterByTrait("tr", tr.key)}
                  >
                    {entityText(i18n, tr, "name", tr.key)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="v2-country-head-actions">
            {manifest.modules.showMap ? (
              <button
                type="button"
                className="v2-btn-secondary"
                onClick={() => navigate("/culture", { query: { selected: culture.key } })}
              >
                <LucideIcon name="locate-fixed" size={14} />
                <span>{tLocale(locale, "v2.ui.1e0cb87f", "Locate on Culture Map")}</span>
              </button>
            ) : null}
            <button
              type="button"
              className="v2-btn-secondary"
              onClick={() =>
                navigate("/culture/incorporation", {
                  query: { cultures: culture.key },
                })
              }
            >
              <LucideIcon name="milestone" size={14} />
              <span>
                {t("board.culture.incorporation.title", "Incorporation Calculator")}
              </span>
            </button>
          </div>
        </div>

        <div className="v2-culture-summary-bar">
          <div className="v2-culture-summary-cell">
            <span className="v2-culture-summary-label">
              {t("board.culture.startingPopulation", "Starting Population")}
            </span>
            <span className="v2-culture-summary-value">
              {culture.starting_population != null
                ? formatNumber(Number(culture.starting_population), locale, 0)
                : "—"}
            </span>
          </div>
          <div className="v2-culture-summary-cell">
            <span className="v2-culture-summary-label">
              {t("board.culture.defaultReligion", "Default Religion")}
            </span>
            <span className="v2-culture-summary-value">
              {religionKey ? (
                <EntityPill
                  colorGroup={10}
                  iconSrc={religionIcon}
                  label={religionLabel}
                  onClick={() => navigate(`/religion/${encodeURIComponent(religionKey)}`)}
                />
              ) : (
                <span className="v2-muted">{t("ui.none", "None")}</span>
              )}
            </span>
          </div>
          <div className="v2-culture-summary-cell">
            <span className="v2-culture-summary-label">
              {t("board.culture.homelandStateRegions", "Homeland State Regions")}
            </span>
            <span className="v2-culture-summary-value">
              {formatNumber(homelandStateKeys.length, locale, 0)}
            </span>
          </div>
          <div className="v2-culture-summary-cell">
            <span className="v2-culture-summary-label">
              {t("board.culture.relatedCountries", "Related Countries")}
            </span>
            <span className="v2-culture-summary-value">
              {formatNumber(relatedCountries.length, locale, 0)}
            </span>
          </div>
        </div>
      </section>

      {/* Embedded Pure-Vector Homeland & Affinity Map (also available for zero-homeland cultures) */}
      {manifest.modules.showMap ? (
        <section className="v2-card v2-detail-map-card">
          <div className="v2-detail-map-head">
            <h2 style={{ margin: 0, fontSize: "var(--text-base)" }}>
              {homelandStateKeys.length > 0
                ? tLocale(locale, "v2.ui.129c0b41", "Homelands & Cultural Affinity Map")
                : tLocale(locale, "v2.ui.f92d05e7", "Cultural Affinity & Incorporation Map")}
            </h2>
            <button
              type="button"
              className="v2-btn-secondary"
              onClick={() => setShowMap((v) => !v)}
            >
              <LucideIcon name={showMap ? "chevron-up" : "chevron-down"} size={14} />
              <span>{showMap ? (tLocale(locale, "v2.ui.2f31f22f", "Hide Map")) : (tLocale(locale, "v2.ui.20dc7464", "Show Map"))}</span>
            </button>
          </div>
          {showMap ? (
            <InteractiveMapCanvas
              mapData={mapData}
              vectorTopology={vectorTopology}
              mapLoading={mapLoading}
              stateRegions={stateRegions}
              strategicRegions={strategicRegions}
              countries={countries}
              culturesByKey={culturesMapMutable}
              buildingsByKey={buildingsMapMutable}
              vanillaBaseline={null}
              hasVanillaBaseline={false}
              availableResourceKeys={[]}
              availableTraits={[]}
              allowedLayerModes={CULTURE_DETAIL_MAP_LAYERS}
              hideBoxSelect
              hideOwnerDropdown
              hintDesktop={
                tLocale(locale, "v2.ui.ec166ac9", "Click: open state details · Scroll: zoom · Middle-click/Alt: lock tooltip")
              }
              hintMobile={
                tLocale(locale, "v2.ui.28348958", "Tap: state details · Pinch: zoom")
              }
              visibleStateKeys={null}
              selectedStateKeys={homelandStateSet}
              onToggleSelectState={(sk) => navigate(`/state-region/${encodeURIComponent(sk)}`)}
              onBoxSelectStates={() => undefined}
              onOpenStateDetail={(sk) => navigate(`/state-region/${encodeURIComponent(sk)}`)}
              layerMode={detailMapMode}
              onLayerModeChange={setDetailMapMode}
              layerResourceKey=""
              onLayerResourceKeyChange={() => undefined}
              layerTraitKey=""
              onLayerTraitKeyChange={() => undefined}
              selectedCulture={culture}
              incorporationCultureKeys={[culture.key]}
              focusStateKeys={homelandStateKeys}
            />
          ) : null}
        </section>
      ) : null}

      {/* Section 1: Basic Info */}
      <section className="v2-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: "var(--text-lg)" }}>
          {t("board.culture.section.basic", "Basic Information")}
        </h2>
        <div className="v2-detail-field-table">
          <div className="v2-detail-field-label">
            {t("board.culture.color", "Color")}
          </div>
          <div className="v2-detail-field-value">
            <span className="v2-color-chip-inline v2-num">
              <span className="v2-color-swatch" style={{ backgroundColor: colorHex }} aria-hidden="true" />
              <span className="v2-mono">{colorHex.toUpperCase()}</span>
              {Array.isArray(colorRgb) && colorRgb.length === 3 ? (
                <span className="v2-muted">RGB {colorRgb.join(", ")}</span>
              ) : null}
            </span>
          </div>

          <div className="v2-detail-field-label">
            {t("board.culture.heritage", "Heritage")}
          </div>
          <div className="v2-detail-field-value">
            <div className="v2-pill-flow">
              {culture.heritage_group ? (
                <button
                  type="button"
                  className="v2-culture-trait-pill is-country-heritage-group v2-culture-trait-btn"
                  onClick={() => onFilterByTrait("hg", culture.heritage_group!.key)}
                >
                  {entityText(i18n, culture.heritage_group, "name", culture.heritage_group.key)}
                </button>
              ) : null}
              {culture.heritage ? (
                <button
                  type="button"
                  className="v2-culture-trait-pill is-country-heritage v2-culture-trait-btn"
                  onClick={() => onFilterByTrait("h", culture.heritage!.key)}
                >
                  {entityText(i18n, culture.heritage, "name", culture.heritage.key)}
                </button>
              ) : null}
              {!culture.heritage_group && !culture.heritage ? (
                <span className="v2-muted">{t("ui.none", "None")}</span>
              ) : null}
            </div>
          </div>

          <div className="v2-detail-field-label">
            {t("board.culture.language", "Language")}
          </div>
          <div className="v2-detail-field-value">
            <div className="v2-pill-flow">
              {culture.language_group ? (
                <button
                  type="button"
                  className="v2-culture-trait-pill is-country-language-group v2-culture-trait-btn"
                  onClick={() => onFilterByTrait("lg", culture.language_group!.key)}
                >
                  {entityText(i18n, culture.language_group, "name", culture.language_group.key)}
                </button>
              ) : null}
              {culture.language ? (
                <button
                  type="button"
                  className="v2-culture-trait-pill is-country-language v2-culture-trait-btn"
                  onClick={() => onFilterByTrait("l", culture.language!.key)}
                >
                  {entityText(i18n, culture.language, "name", culture.language.key)}
                </button>
              ) : null}
              {!culture.language_group && !culture.language ? (
                <span className="v2-muted">{t("ui.none", "None")}</span>
              ) : null}
            </div>
          </div>

          <div className="v2-detail-field-label">
            {t("board.culture.tradition", "Traditions")}
          </div>
          <div className="v2-detail-field-value">
            {traditions.length > 0 ? (
              <div className="v2-pill-flow">
                {traditions.map((tr) => (
                  <button
                    key={tr.key}
                    type="button"
                    className="v2-culture-trait-pill is-country-tradition v2-culture-trait-btn"
                    onClick={() => onFilterByTrait("tr", tr.key)}
                  >
                    {entityText(i18n, tr, "name", tr.key)}
                  </button>
                ))}
              </div>
            ) : (
              <span className="v2-muted">{t("ui.none", "None")}</span>
            )}
          </div>

          <div className="v2-detail-field-label">
            {t("board.culture.homelandStrategicRegions", "Homeland Strategic Regions")}
          </div>
          <div className="v2-detail-field-value">
            {(culture.homeland_strategic_regions || []).length > 0 ? (
              <div className="v2-pill-flow">
                {(culture.homeland_strategic_regions || []).map((sr) => {
                  const rec = byStrategicRegion.get(sr.key);
                  const label = entityText(i18n, rec || sr, "name", sr.key);
                  return (
                    <EntityPill
                      key={sr.key}
                      colorGroup={2}
                      iconSrc="/assets/concept-icons/active_interest.png"
                      label={label}
                      onClick={() => navigate("/region", { query: { sr: sr.key } })}
                    />
                  );
                })}
              </div>
            ) : (
              <span className="v2-muted">{t("ui.none", "None")}</span>
            )}
          </div>

          <div className="v2-detail-field-label is-last">
            {t("board.culture.homelandStateRegions", "Homeland State Regions")}
          </div>
          <div className="v2-detail-field-value is-last">
            {homelandStateKeys.length > 0 ? (
              <CollapsiblePillGroup
                key={`${culture.key}:homelands`}
                items={homelandStateKeys}
                locale={locale}
                renderItem={(sk) => {
                  const rec = byStateRegion.get(sk);
                  const label = entityText(i18n, rec || { key: sk }, "name", sk);
                  return (
                    <EntityPill
                      key={sk}
                      colorGroup={2}
                      iconSrc="/assets/concept-icons/state.png"
                      label={label}
                      onClick={() => navigate(`/state-region/${encodeURIComponent(sk)}`)}
                    />
                  );
                }}
              />
            ) : (
              <span className="v2-muted">{t("ui.none", "None")}</span>
            )}
          </div>
        </div>
      </section>

      {/* Section 2: Consumption */}
      <section className="v2-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: "var(--text-lg)" }}>
          {t("board.culture.section.consumption", "Consumption")}
        </h2>
        <div className="v2-detail-field-table">
          <div className="v2-detail-field-label">
            {t("board.culture.obsessions", "Obsessions")}
          </div>
          <div className="v2-detail-field-value">{renderGoodsList(obsessionKeys)}</div>

          {groupedStartingObsessions.length > 0 ? (
            <>
              <div className="v2-detail-field-label">
                {t("board.culture.startingObsessions", "1836 Additional Obsessions")}
              </div>
              <div className="v2-detail-field-value">
                <div className="v2-starting-obsession-list">
                  {groupedStartingObsessions.map((group) => (
                    <div key={group.groupKey} className="v2-starting-obsession-entry">
                      <div className="v2-starting-obsession-inline">
                        {group.obsessions.map((obs) => {
                          const rec = byGood.get(obs.key);
                          const label = rec
                            ? entityText(i18n, rec, "name", obs.key)
                            : entityText(i18n, obs, "name", obs.key);
                          const icon = entityIconUrl(rec?.icon, "goods", obs.key);
                          const gPath = `/goods/${encodeURIComponent(obs.key)}`;
                          return (
                            <EntityPill
                              key={obs.id || obs.key}
                              colorGroup={3}
                              iconSrc={icon}
                              label={label}
                              href={buildHref(gPath)}
                              onClick={(e) => {
                                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                                e.preventDefault();
                                navigate(gPath);
                              }}
                            />
                          );
                        })}
                        {group.trace.locations.map((loc) => (
                          <span key={`${loc.journalKey}:${loc.scriptKey}`} className="v2-starting-obsession-refs">
                            {loc.countryTags.map((tg) => {
                              const cRec = byCountry.get(tg);
                              return (
                                <EntityPill
                                  key={tg}
                                  colorGroup={1}
                                  tagPrefix={tg}
                                  label={entityText(i18n, cRec || { tag: tg }, "name", tg)}
                                  onClick={() => navigate(`/country/${encodeURIComponent(tg)}`)}
                                />
                              );
                            })}
                            <EntityPill
                              colorGroup={11}
                              label={loc.journalName}
                              href={buildHref(`/journal/${encodeURIComponent(loc.journalKey)}`)}
                              tooltipTitle={loc.journalName}
                              tooltipContent={
                                <span className="v2-muted">
                                  <code className="v2-mono">{loc.journalKey}</code>
                                  {tLocale(locale, "v2.ui.f59f49c3", " · Open journal details")}
                                </span>
                              }
                              onClick={() => navigate(`/journal/${encodeURIComponent(loc.journalKey)}`)}
                            />
                          </span>
                        ))}
                      </div>
                      {group.trace.locations.some((loc) => loc.journalFile || loc.scriptFile) ? (
                        <div className="v2-source-loc-list">
                          {group.trace.locations.map((loc) => (
                            <div
                              key={`loc:${loc.journalKey}:${loc.scriptKey}`}
                              className="v2-source-loc-line"
                            >
                              {loc.journalFile ? (
                                <span>
                                  {tLocale(locale, "v2.ui.bf5642bb", "Journal: ")}
                                  <code className="v2-mono">
                                    {loc.journalFile}
                                    {loc.effectLineRange
                                      ? ` (${loc.effectLineRange})`
                                      : loc.journalLineRange
                                        ? ` (${loc.journalLineRange})`
                                        : ""}
                                  </code>
                                  {loc.journalKey ? (
                                    <span className="v2-muted">
                                      {" "}
                                      · {loc.journalKey}
                                      {loc.journalLineRange && loc.effectLineRange
                                        ? ` [${loc.journalLineRange}]`
                                        : ""}
                                    </span>
                                  ) : null}
                                </span>
                              ) : null}
                              {loc.scriptFile || loc.scriptKey ? (
                                <span>
                                  {loc.journalFile ? " → " : ""}
                                  {tLocale(locale, "v2.ui.efccb894", "Scripted Effect: ")}
                                  <code className="v2-mono">
                                    {loc.scriptFile || ""}
                                    {loc.scriptKey ? ` · ${loc.scriptKey}` : ""}
                                  </code>
                                </span>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      ) : null}
                      {group.trace.sections.length > 0 ? (
                        <div className="v2-starting-obsession-script">
                          <PdxScriptCard
                            scope="country"
                            selfEntityKey={group.firstCountryTag}
                            compact
                            summaryLabel={tLocale(locale, "v2.ui.8a5cb00c", "Trigger Script & Explanation")}
                            sections={group.trace.sections.map((sec) => ({
                              key: sec.key,
                              title: sec.title,
                              raw: sec.raw,
                              scope: sec.scope,
                              mode: sec.mode,
                            }))}
                          />
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : null}

          <div className="v2-detail-field-label is-last">
            {t("board.culture.taboos", "Taboos")}
          </div>
          <div className="v2-detail-field-value is-last">{renderGoodsList(tabooKeys)}</div>
        </div>
      </section>

      {/* Section 3: Relations (Ordered by cultural affinity strength: Same Language -> Language Group -> Heritage -> Heritage Group -> Tradition) */}
      <section className="v2-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="v2-detail-map-head">
          <h2 style={{ margin: 0, fontSize: "var(--text-lg)" }}>
            {t("board.culture.section.related", "Related Entities")}
          </h2>
          {hasAnyLongRelationGroup ? (
            <div style={{ display: "inline-flex", gap: 6 }}>
              <button
                type="button"
                className="v2-expand-toggle-btn"
                onClick={() => setRelationsExpandAll((prev) => (prev === true ? false : true))}
              >
                <LucideIcon name={relationsExpandAll === true ? "chevron-up" : "chevron-down"} size={13} />
                <span>
                  {relationsExpandAll === true
                    ? tLocale(locale, "v2.ui.5d6a3c3e", "Collapse All")
                    : tLocale(locale, "v2.ui.7b9fb320", "Expand All")}
                </span>
              </button>
            </div>
          ) : null}
        </div>
        <div className="v2-detail-field-table">
          <div className="v2-detail-field-label">
            {t("board.culture.relatedCountries", "Related Countries")}
          </div>
          <div className="v2-detail-field-value">
            {relatedCountries.length > 0 ? (
              <CollapsiblePillGroup
                key={`${culture.key}:countries`}
                items={relatedCountries}
                locale={locale}
                forceExpanded={relationsExpandAll}
                renderItem={(cRef) => {
                  const rec = byCountry.get(cRef.tag);
                  const label = entityText(i18n, rec || cRef, "name", cRef.tag);
                  return (
                    <EntityPill
                      key={cRef.tag}
                      colorGroup={1}
                      tagPrefix={cRef.tag}
                      label={label}
                      onClick={() => navigate(`/country/${encodeURIComponent(cRef.tag)}`)}
                    />
                  );
                }}
              />
            ) : (
              <span className="v2-muted">{t("ui.none", "None")}</span>
            )}
          </div>

          <div className="v2-detail-field-label">
            {t("board.culture.sameLanguageCultures", "Same Language")}
          </div>
          <div className="v2-detail-field-value">
            {renderCultureRefList(culture.same_language_cultures, "sameLang")}
          </div>

          <div className="v2-detail-field-label">
            {t("board.culture.sameLanguageGroupCultures", "Same Language Group")}
          </div>
          <div className="v2-detail-field-value">
            {renderCultureRefList(culture.same_language_group_cultures, "sameLangGrp")}
          </div>

          <div className="v2-detail-field-label">
            {t("board.culture.sameHeritageCultures", "Same Heritage")}
          </div>
          <div className="v2-detail-field-value">
            {renderCultureRefList(culture.same_heritage_cultures, "sameHer")}
          </div>

          <div className="v2-detail-field-label">
            {t("board.culture.sameHeritageGroupCultures", "Same Heritage Group")}
          </div>
          <div className="v2-detail-field-value">
            {renderCultureRefList(culture.same_heritage_group_cultures, "sameHerGrp")}
          </div>

          <div className="v2-detail-field-label is-last">
            {t("board.culture.sameTraditionCultures", "Same Tradition")}
          </div>
          <div className="v2-detail-field-value is-last">
            {sameTraditionGroups.length > 0 ? (
              <div className="v2-same-tradition-stack">
                {sameTraditionGroups.map((grp) => {
                  const others = grp.cultureKeys.filter((ck) => ck !== culture.key);
                  if (others.length === 0) return null;
                  return (
                    <div key={grp.tradition.key} className="v2-same-tradition-group">
                      <div>
                        <button
                          type="button"
                          className="v2-culture-trait-pill is-country-tradition v2-culture-trait-btn"
                          onClick={() => onFilterByTrait("tr", grp.tradition.key)}
                        >
                          {entityText(i18n, grp.tradition, "name", grp.tradition.key)}
                        </button>
                      </div>
                      <CollapsiblePillGroup
                        key={`${culture.key}:trad:${grp.tradition.key}`}
                        items={others}
                        locale={locale}
                        forceExpanded={relationsExpandAll}
                        renderItem={(ck) => {
                          const rec = byCulture.get(ck);
                          const label = entityText(i18n, rec || { key: ck }, "name", ck);
                          return (
                            <EntityPill
                              key={ck}
                              colorGroup={10}
                              iconSrc="/assets/concept-icons/state_homelands.png"
                              label={label}
                              onClick={() => navigate(`/culture/${encodeURIComponent(ck)}`)}
                            />
                          );
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            ) : (
              <span className="v2-muted">{t("ui.none", "None")}</span>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
