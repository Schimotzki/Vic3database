import { isChineseLocale } from "@/core/locales-config";
import { useMemo } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard, type ScriptSectionInput } from "@/components/PdxScriptCard";
import { useApp } from "@/core/app-context";
import {
  CHARACTER_DEFAULT_PORTRAIT_URL,
  getCharacterAppearanceLabel,
  getCharacterDisplayName,
  getCharacterDlcInfo,
  getCharacterModChange,
  getCharacterOrderedCountryTags,
  getCharacterRoleLabel,
  getCharacterTraitName,
  normalizeCharacterDnaSourcePath,
  resolveCharacterPortrait,
  resolveCharacterReligionIconUrl,
  resolveCharacterRoleIconUrl,
  resolveCharacterTraitIconUrl,
} from "@/core/domain/character-engine";
import { getCountryDisplayName, interestGroupIconUrl } from "@/core/domain/country-engine";
import { companyIconUrls } from "@/core/domain/economy-boards-engine";
import { resolveIdeologyIconUrl } from "@/core/domain/politics-engine";
import {
  getDecisionName,
  getEventTitle,
  getJournalTitle,
  resolveContentIconUrl,
  type UnifiedEventRecord,
} from "@/core/domain/society-engine";
import { entityText, tLocale } from "@/core/i18n";
import { isRouteSupportedBySite } from "@/core/site-manifest";
import type {
  CharacterPortraitEntry,
  CharacterRecord,
  CharacterTraitRecord,
  CompanyRecord,
  CountryRecord,
  CultureRecord,
  DecisionRecord,
  GeographicRegionRecord,
  IdeologyRecord,
  InterestGroupRecord,
  JournalEntryRecord,
  LawRecord,
  ReligionRecord,
  StateRegionRecord,
} from "@/core/types";

interface CharacterDetailViewProps {
  character: CharacterRecord;
  portraitsMap: Readonly<Record<string, CharacterPortraitEntry | string>>;
  byTag: ReadonlyMap<string, CountryRecord>;
  byCulture: ReadonlyMap<string, CultureRecord>;
  byReligion: ReadonlyMap<string, ReligionRecord>;
  byInterestGroup: ReadonlyMap<string, InterestGroupRecord>;
  byIdeology: ReadonlyMap<string, IdeologyRecord>;
  byTrait: ReadonlyMap<string, CharacterTraitRecord>;
  byCompany: ReadonlyMap<string, CompanyRecord>;
  byStateRegion: ReadonlyMap<string, StateRegionRecord>;
  byGeoRegion: ReadonlyMap<string, GeographicRegionRecord>;
  byLaw: ReadonlyMap<string, LawRecord>;
  byJournal: ReadonlyMap<string, JournalEntryRecord>;
  byEvent: ReadonlyMap<string, UnifiedEventRecord>;
  byDecision: ReadonlyMap<string, DecisionRecord>;
  onBack: () => void;
}

export function CharacterDetailView({
  character,
  portraitsMap,
  byTag,
  byCulture,
  byReligion,
  byInterestGroup,
  byIdeology,
  byTrait,
  byCompany,
  byStateRegion,
  byGeoRegion,
  byLaw,
  byJournal,
  byEvent,
  byDecision,
  onBack,
}: CharacterDetailViewProps) {
  const { locale, route, manifest, i18n, navigate, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);

  const name = getCharacterDisplayName(character, i18n);
  const portrait = resolveCharacterPortrait(character, portraitsMap, route.siteId);
  const modChange = getCharacterModChange(character, route.siteId);
  const orderedCountryTags = useMemo(() => getCharacterOrderedCountryTags(character), [character]);

  const cultureKey = String(character.culture_key || "").replace(/^cu:/, "");
  const religionKey = String(character.religion_key || "").replace(/^rel(?:igion)?:/, "");
  const culture = cultureKey && cultureKey !== "primary_culture" ? byCulture.get(cultureKey) : undefined;
  const religion = religionKey ? byReligion.get(religionKey) : undefined;
  const ig = character.interest_group_key ? byInterestGroup.get(character.interest_group_key) : undefined;
  const ideology = character.ideology_key ? byIdeology.get(character.ideology_key) : undefined;
  const homeRegion = character.home_region_key ? byStateRegion.get(character.home_region_key) : undefined;

  const canNavCountry = isRouteSupportedBySite(manifest, "/country");
  const canNavCulture = isRouteSupportedBySite(manifest, "/culture");
  const canNavReligion = isRouteSupportedBySite(manifest, "/religion");
  const canNavRegion = isRouteSupportedBySite(manifest, "/state-region");
  const canNavIg = isRouteSupportedBySite(manifest, "/interest-group");
  const canNavIdeology = isRouteSupportedBySite(manifest, "/ideology");
  const canNavCompany = isRouteSupportedBySite(manifest, "/company");
  const canNavJournal = isRouteSupportedBySite(manifest, "/journal");
  const canNavEvent = isRouteSupportedBySite(manifest, "/event");
  const canNavDecision = isRouteSupportedBySite(manifest, "/decision");
  const canNavTrait = isRouteSupportedBySite(manifest, "/character");

  const countryNameCtx = useMemo(
    () => ({ i18n, byTag, byStateRegion, byGeographicRegion: byGeoRegion, byLaw }),
    [i18n, byTag, byStateRegion, byGeoRegion, byLaw],
  );

  const usageSummaries = useMemo(() => {
    return (character.usage_blocks || []).map((ub) => ({
      kindTitle: t(`board.character.usage.${ub.kind}`, ub.kind),
      windowStr:
        ub.earliest_date || ub.latest_date
          ? `${ub.earliest_date || "—"} – ${ub.latest_date || "—"}`
          : "",
    }));
  }, [character.usage_blocks, t]);

  // Combine all usage_blocks + inline_trigger + on_created into ONE PdxScriptCard with shared toolbar
  const scriptSections = useMemo<ScriptSectionInput[]>(() => {
    const out: ScriptSectionInput[] = [];
    const multiUsage = (character.usage_blocks || []).length > 1;
    for (const [idx, ub] of (character.usage_blocks || []).entries()) {
      const kindTitle = t(`board.character.usage.${ub.kind}`, ub.kind);
      const prefix = multiUsage ? `${kindTitle} · ` : "";
      let addedSub = false;
      if (ub.country_trigger_raw?.trim()) {
        out.push({
          key: `ub-${idx}-country`,
          title: `${prefix}${t("board.character.usageCountry", "Country Trigger")}`,
          raw: ub.country_trigger_raw,
          scope: "country",
          mode: "trigger",
        });
        addedSub = true;
      }
      if (ub.interest_group_trigger_raw?.trim()) {
        out.push({
          key: `ub-${idx}-ig`,
          title: `${prefix}${t("board.character.usageIg", "Interest Group Trigger")}`,
          raw: ub.interest_group_trigger_raw,
          scope: "interest_group",
          mode: "trigger",
        });
        addedSub = true;
      }
      if (ub.company_trigger_raw?.trim()) {
        out.push({
          key: `ub-${idx}-company`,
          title: `${prefix}${t("board.character.usageCompany", "Company Trigger")}`,
          raw: ub.company_trigger_raw,
          scope: "company",
          mode: "trigger",
        });
        addedSub = true;
      }
      if (!addedSub && ub.raw?.trim()) {
        out.push({
          key: `ub-${idx}-raw`,
          title: kindTitle,
          raw: ub.raw,
          scope: "country",
          mode: "trigger",
        });
      }
    }
    if (character.inline_trigger_raw?.trim()) {
      out.push({
        key: "inline_trigger",
        title: t("board.character.usage.inlineTrigger", "Event / Journal Trigger"),
        raw: character.inline_trigger_raw,
        scope: "country",
        mode: "trigger",
      });
    }
    if (character.on_created_raw?.trim()) {
      out.push({
        key: "on_created",
        title: t("board.character.usage.onCreated", "On Created Effect"),
        raw: character.on_created_raw,
        scope: "character",
        mode: "effect",
      });
    }
    return out;
  }, [character, isEn, t]);

  const refs = character.references || {};
  const hasRelations = Boolean(
    refs.companies?.length ||
      refs.journals?.length ||
      refs.events?.length ||
      refs.decisions?.length,
  );

  const sourceLines = useMemo(() => {
    const rows: Array<{ badge: string; path: string }> = [];
    for (const f of character.starting_history_files || []) {
      rows.push({
        badge: t("board.character.appearance.starting", "Starting"),
        path: f,
      });
    }
    for (const f of character.source_files || []) {
      rows.push({
        badge: t("board.character.field.templateSource", "Template"),
        path: f,
      });
    }
    if (character.dna_source_file) {
      rows.push({
        badge: "DNA",
        path: normalizeCharacterDnaSourcePath(character.dna_source_file),
      });
    }
    return rows;
  }, [character, isEn, t]);

  return (
    <article className="v2-char-detail">
      <div className="v2-char-detail-nav">
        <button type="button" className="v2-btn is-sm" onClick={onBack}>
          <LucideIcon name="arrow-left" size={14} />
          <span>{t("board.character.backToList", "Back to Characters")}</span>
        </button>
        <span className="v2-char-crumb">
          {t("nav.character", "Characters")} / {name}
        </span>
      </div>

      {/* Layer 1: Scan Hero */}
      <header className="v2-char-hero">
        {portrait ? (
          <div className="v2-char-hero-portrait">
            <img
              src={portrait.portrait}
              alt={name}
              onError={(e) => {
                if (e.currentTarget.dataset.fb !== "1") {
                  e.currentTarget.dataset.fb = "1";
                  e.currentTarget.src = CHARACTER_DEFAULT_PORTRAIT_URL;
                }
              }}
            />
          </div>
        ) : (
          <div className="v2-char-hero-fallback-avatar">
            <img src={CHARACTER_DEFAULT_PORTRAIT_URL} alt="" aria-hidden="true" />
          </div>
        )}

        <div className="v2-char-hero-body">
          <div className="v2-char-hero-title-row">
            <h1>{name}</h1>
            {modChange ? (
              <span
                className={`v2-char-meta-chip ${
                  modChange.kind === "added" ? "is-mod-added" : "is-mod-adjusted"
                }`}
              >
                {modChange.source}{" "}
                {modChange.kind === "added"
                  ? tLocale(locale, "v2.ui.7bbf0212", "New")
                  : tLocale(locale, "v2.ui.064b1dc6", "Adjusted")}
              </span>
            ) : null}
          </div>

          <div className="v2-char-hero-meta">
            <span className="v2-char-meta-chip">
              <code className="v2-mono">{character.key}</code>
            </span>
            {(character.appearances || []).map((app) => (
              <span
                key={app}
                className={`v2-char-meta-chip ${
                  app === "starting" ? "is-starting" : app === "event" || app === "event_inline" ? "is-event" : ""
                }`}
              >
                {getCharacterAppearanceLabel(app, i18n)}
              </span>
            ))}
            {(character.roles || []).map((role) => (
              <span key={role} className="v2-char-meta-chip">
                <img src={resolveCharacterRoleIconUrl(role)} alt="" aria-hidden="true" />
                <span>{getCharacterRoleLabel(role, i18n)}</span>
              </span>
            ))}
            {(character.dlc_keys || []).map((dk) => {
              const dlc = getCharacterDlcInfo(dk, i18n);
              return (
                <span key={dk} className="v2-char-meta-chip" title={dlc.name}>
                  {dlc.iconUrl ? <img src={dlc.iconUrl} alt="" aria-hidden="true" /> : null}
                  <span>{dlc.name}</span>
                </span>
              );
            })}
          </div>

          <div className="v2-char-dna-note">
            {portrait ? (
              <>
                DNA: <code className="v2-mono">{character.dna_key}</code>
              </>
            ) : character.has_valid_dna && character.dna_key ? (
              <>
                {tLocale(locale, "v2.ui.53a53e3a", "Fixed DNA defined ({v0}), static portrait not bundled.", { v0: character.dna_key })}
              </>
            ) : (
              <>
                {t(
                  "board.character.dnaMissingNote",
                  "No fixed DNA configured (randomized in-game appearance).",
                )}
              </>
            )}
          </div>
        </div>
      </header>

      {/* Layer 2: Structured Profile Overview */}
      <section className="v2-char-section">
        <h2>{tLocale(locale, "v2.ui.09bbc11f", "Character Profile")}</h2>
        <div className="v2-char-overview-grid">
          <div className="v2-char-overview-item">
            <span className="v2-char-overview-label">
              {t("board.character.field.countries", "Countries")}
            </span>
            <div className="v2-char-overview-value">
              {orderedCountryTags.length > 0 ? (
                orderedCountryTags.map((tag) => {
                  const country = byTag.get(tag);
                  const label = country
                    ? getCountryDisplayName(country, countryNameCtx).displayName ||
                      entityText(i18n, country, "name", tag)
                    : tag;
                  const interactive = canNavCountry && Boolean(country);
                  const target = `/country/${encodeURIComponent(tag)}`;
                  return (
                    <EntityPill
                      key={tag}
                      colorGroup={1}
                      tagPrefix={tag}
                      label={label}
                      interactive={interactive}
                      href={interactive ? buildHref(target) : undefined}
                      onClick={interactive ? () => navigate(target) : undefined}
                    />
                  );
                })
              ) : (
                <span className="v2-muted">
                  {t("board.character.noFixedCountry", "No fixed country")}
                </span>
              )}
            </div>
          </div>

          <div className="v2-char-overview-item">
            <span className="v2-char-overview-label">
              {t("board.character.field.gender", "Gender")}
            </span>
            <div className="v2-char-overview-value">
              {character.female
                ? t("enum.gender.female", "Female")
                : t("enum.gender.male", "Male")}
            </div>
          </div>

          {character.birth_date ? (
            <div className="v2-char-overview-item">
              <span className="v2-char-overview-label">
                {t("board.character.field.birth", "Birth Date")}
              </span>
              <div className="v2-char-overview-value v2-num">{character.birth_date}</div>
            </div>
          ) : null}

          {character.age != null && String(character.age).trim() !== "" ? (
            <div className="v2-char-overview-item">
              <span className="v2-char-overview-label">
                {t("board.character.field.age", "Starting Age")}
              </span>
              <div className="v2-char-overview-value v2-num">{String(character.age)}</div>
            </div>
          ) : null}

          {character.earliest_usage_date || character.latest_usage_date ? (
            <div className="v2-char-overview-item">
              <span className="v2-char-overview-label">
                {t("board.character.field.usageWindow", "Usage Window")}
              </span>
              <div className="v2-char-overview-value v2-num">
                {`${character.earliest_usage_date || "—"} ~ ${character.latest_usage_date || "—"}`}
              </div>
            </div>
          ) : null}

          <div className="v2-char-overview-item">
            <span className="v2-char-overview-label">
              {t("board.character.field.culture", "Culture")}
            </span>
            <div className="v2-char-overview-value">
              {culture ? (
                <EntityPill
                  colorGroup={10}
                  iconSrc="/assets/concept-icons/state_homelands.png"
                  label={entityText(i18n, culture, "name", culture.key)}
                  interactive={canNavCulture}
                  href={canNavCulture ? buildHref(`/culture/${encodeURIComponent(culture.key)}`) : undefined}
                  onClick={
                    canNavCulture
                      ? () => navigate(`/culture/${encodeURIComponent(culture.key)}`)
                      : undefined
                  }
                />
              ) : (
                <span className="v2-muted">
                  {character.culture_is_primary
                    ? t("board.character.primaryCulture", "Primary Country Culture")
                    : t("board.character.unknownCulture", "Unspecified")}
                </span>
              )}
            </div>
          </div>

          <div className="v2-char-overview-item">
            <span className="v2-char-overview-label">
              {t("board.character.field.religion", "Religion")}
            </span>
            <div className="v2-char-overview-value">
              {religion ? (
                <EntityPill
                  colorGroup={10}
                  iconSrc={resolveCharacterReligionIconUrl(religion, route.siteId) || undefined}
                  label={entityText(i18n, religion, "name", religion.key)}
                  interactive={canNavReligion}
                  href={canNavReligion ? buildHref(`/religion/${encodeURIComponent(religion.key)}`) : undefined}
                  onClick={
                    canNavReligion
                      ? () => navigate(`/religion/${encodeURIComponent(religion.key)}`)
                      : undefined
                  }
                />
              ) : (
                <span className="v2-muted">
                  {character.religion_key || t("ui.none", "None")}
                </span>
              )}
            </div>
          </div>

          {homeRegion || character.home_region_key ? (
            <div className="v2-char-overview-item">
              <span className="v2-char-overview-label">
                {t("board.character.field.homeRegion", "Home State Region")}
              </span>
              <div className="v2-char-overview-value">
                {homeRegion ? (
                  <EntityPill
                    colorGroup={2}
                    iconSrc="/assets/concept-icons/state.png"
                    label={entityText(i18n, homeRegion, "name", homeRegion.key)}
                    interactive={canNavRegion}
                    href={
                      canNavRegion
                        ? buildHref(`/state-region/${encodeURIComponent(homeRegion.key)}`)
                        : undefined
                    }
                    onClick={
                      canNavRegion
                        ? () => navigate(`/state-region/${encodeURIComponent(homeRegion.key)}`)
                        : undefined
                    }
                  />
                ) : (
                  <code className="v2-mono">{character.home_region_key}</code>
                )}
              </div>
            </div>
          ) : null}

          <div className="v2-char-overview-item">
            <span className="v2-char-overview-label">
              {t("board.character.field.interestGroup", "Interest Group")}
            </span>
            <div className="v2-char-overview-value">
              {ig ? (
                <EntityPill
                  colorGroup={5}
                  iconSrc={interestGroupIconUrl(ig.texture) || undefined}
                  label={entityText(i18n, ig, "name", ig.key)}
                  interactive={canNavIg}
                  href={canNavIg ? buildHref(`/interest-group/${encodeURIComponent(ig.key)}`) : undefined}
                  onClick={
                    canNavIg
                      ? () => navigate(`/interest-group/${encodeURIComponent(ig.key)}`)
                      : undefined
                  }
                />
              ) : (
                <span className="v2-muted">
                  {character.interest_group_key || t("ui.none", "None")}
                </span>
              )}
            </div>
          </div>

          <div className="v2-char-overview-item">
            <span className="v2-char-overview-label">
              {t("board.character.field.ideology", "Personal Ideology")}
            </span>
            <div className="v2-char-overview-value">
              {ideology ? (
                <EntityPill
                  colorGroup={9}
                  iconSrc={resolveIdeologyIconUrl(ideology.icon, route.siteId) || undefined}
                  label={entityText(i18n, ideology, "name", ideology.key)}
                  interactive={canNavIdeology}
                  href={
                    canNavIdeology
                      ? buildHref(`/ideology/${encodeURIComponent(ideology.key)}`)
                      : undefined
                  }
                  onClick={
                    canNavIdeology
                      ? () => navigate(`/ideology/${encodeURIComponent(ideology.key)}`)
                      : undefined
                  }
                />
              ) : (
                <span className="v2-muted">
                  {character.ideology_key || t("ui.none", "None")}
                </span>
              )}
            </div>
          </div>

          {character.commander_rank ? (
            <div className="v2-char-overview-item">
              <span className="v2-char-overview-label">
                {t("board.character.field.commanderRank", "Commander Rank")}
              </span>
              <div className="v2-char-overview-value">
                <code className="v2-mono">{character.commander_rank}</code>
              </div>
            </div>
          ) : null}

          {character.holding_type ? (
            <div className="v2-char-overview-item">
              <span className="v2-char-overview-label">
                {t("board.character.field.holdingType", "Holding Type")}
              </span>
              <div className="v2-char-overview-value">
                <code className="v2-mono">{character.holding_type}</code>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* Layer 2: Character Traits */}
      <section className="v2-char-section">
        <h2>{t("board.character.field.traits", "Character Traits")}</h2>
        {(character.traits || []).length > 0 ? (
          <div className="v2-pill-flow">
            {(character.traits || []).map((tKey) => {
              const trait = byTrait.get(tKey);
              const label = getCharacterTraitName(trait || tKey, byTrait, i18n);
              const icon = resolveCharacterTraitIconUrl(trait, route.siteId);
              const interactive = canNavTrait && Boolean(trait);
              const target = `/character/traits/${encodeURIComponent(tKey)}`;
              return (
                <EntityPill
                  key={tKey}
                  colorGroup={9}
                  iconSrc={icon || undefined}
                  label={label}
                  interactive={interactive}
                  href={interactive ? buildHref(target) : undefined}
                  onClick={interactive ? () => navigate(target) : undefined}
                  tooltipTitle={label}
                  tooltipContent={<code className="v2-mono">{tKey}</code>}
                />
              );
            })}
          </div>
        ) : (
          <span className="v2-muted">{t("ui.none", "None")}</span>
        )}
      </section>

      {/* Layer 2: 1836 Starting Overrides */}
      {character.starting_overrides?.length ? (
        <section className="v2-char-section">
          <h2>{t("board.character.field.startingOverrides", "1836 Starting Overrides")}</h2>
          <dl className="v2-field-dl">
            {character.starting_overrides.map((item, idx) => {
              const c = byTag.get(item.country_tag);
              const cLabel = c
                ? getCountryDisplayName(c, countryNameCtx).displayName ||
                  entityText(i18n, c, "name", item.country_tag)
                : item.country_tag;
              const interactive = canNavCountry && Boolean(c);
              const target = `/country/${encodeURIComponent(item.country_tag)}`;
              return (
                <div key={`${item.country_tag}:${idx}`} className="v2-field-row">
                  <dt>
                    <EntityPill
                      colorGroup={1}
                      tagPrefix={item.country_tag}
                      label={cLabel}
                      interactive={interactive}
                      href={interactive ? buildHref(target) : undefined}
                      onClick={interactive ? () => navigate(target) : undefined}
                    />
                  </dt>
                  <dd>
                    <div className="v2-pill-flow">
                      {Object.entries(item.overrides || {}).map(([k, v]) => (
                        <code key={k} className="v2-mono" style={{ fontSize: "13px" }}>
                          {k}={Array.isArray(v) ? v.join(",") : String(v)}
                        </code>
                      ))}
                    </div>
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      ) : null}

      {/* Layer 2: Bidirectional Related Entries (Companies / Journals / Events / Decisions) */}
      {hasRelations ? (
        <section className="v2-char-section">
          <h2>{t("board.character.field.relations", "Related Entries")}</h2>
          <dl className="v2-field-dl">
            {refs.companies?.length ? (
              <div className="v2-field-row">
                <dt>{t("board.character.ref.companies", "Companies")}</dt>
                <dd>
                  <div className="v2-pill-flow">
                    {refs.companies.map((key) => {
                      const comp = byCompany.get(key);
                      const label = comp ? entityText(i18n, comp, "name", key) : key;
                      const icon = comp ? companyIconUrls(comp, route.siteId).src : "";
                      const interactive = canNavCompany && Boolean(comp);
                      const target = `/company/${encodeURIComponent(key)}`;
                      return (
                        <EntityPill
                          key={key}
                          colorGroup={3}
                          iconSrc={icon || undefined}
                          label={label}
                          interactive={interactive}
                          href={interactive ? buildHref(target) : undefined}
                          onClick={interactive ? () => navigate(target) : undefined}
                          tooltipTitle={label}
                          tooltipContent={<code className="v2-mono">{key}</code>}
                        />
                      );
                    })}
                  </div>
                </dd>
              </div>
            ) : null}

            {refs.journals?.length ? (
              <div className="v2-field-row">
                <dt>{t("board.character.ref.journals", "Journals")}</dt>
                <dd>
                  <div className="v2-pill-flow">
                    {refs.journals.map((id) => {
                      const j = byJournal.get(id);
                      const label = j ? getJournalTitle(j, locale, i18n.dataMessages) : id;
                      const icon = j ? resolveContentIconUrl(j.icon, route.siteId) : "";
                      const interactive = canNavJournal && Boolean(j);
                      const target = `/journal/${encodeURIComponent(id)}`;
                      return (
                        <EntityPill
                          key={id}
                          colorGroup={11}
                          iconSrc={icon || undefined}
                          label={label}
                          interactive={interactive}
                          href={interactive ? buildHref(target) : undefined}
                          onClick={interactive ? () => navigate(target) : undefined}
                          tooltipTitle={label}
                          tooltipContent={<code className="v2-mono">{id}</code>}
                        />
                      );
                    })}
                  </div>
                </dd>
              </div>
            ) : null}

            {refs.events?.length ? (
              <div className="v2-field-row">
                <dt>{t("board.character.ref.events", "Events")}</dt>
                <dd>
                  <div className="v2-pill-flow">
                    {refs.events.map((id) => {
                      const ev = byEvent.get(id);
                      const label = ev ? getEventTitle(ev, locale, i18n) : id;
                      const icon = ev ? resolveContentIconUrl(ev.icon, route.siteId) : "";
                      const interactive = canNavEvent && Boolean(ev);
                      const target = `/event/${encodeURIComponent(id)}`;
                      return (
                        <EntityPill
                          key={id}
                          colorGroup={11}
                          iconSrc={icon || undefined}
                          label={label}
                          interactive={interactive}
                          href={interactive ? buildHref(target) : undefined}
                          onClick={interactive ? () => navigate(target) : undefined}
                          tooltipTitle={label}
                          tooltipContent={<code className="v2-mono">{id}</code>}
                        />
                      );
                    })}
                  </div>
                </dd>
              </div>
            ) : null}

            {refs.decisions?.length ? (
              <div className="v2-field-row">
                <dt>{t("board.character.ref.decisions", "Decisions")}</dt>
                <dd>
                  <div className="v2-pill-flow">
                    {refs.decisions.map((id) => {
                      const dec = byDecision.get(id);
                      const label = dec ? getDecisionName(dec, locale, i18n.dataMessages) : id;
                      const interactive = canNavDecision && Boolean(dec);
                      const target = `/decision/${encodeURIComponent(id)}`;
                      return (
                        <EntityPill
                          key={id}
                          colorGroup={11}
                          label={label}
                          interactive={interactive}
                          href={interactive ? buildHref(target) : undefined}
                          onClick={interactive ? () => navigate(target) : undefined}
                          tooltipTitle={label}
                          tooltipContent={<code className="v2-mono">{id}</code>}
                        />
                      );
                    })}
                  </div>
                </dd>
              </div>
            ) : null}
          </dl>
        </section>
      ) : null}

      {/* Layer 3: Usage & Trigger Script (Single Shared PdxScriptCard Toolbar) */}
      {scriptSections.length > 0 ? (
        <section className="v2-char-section">
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <h2>{t("board.character.field.conditions", "Appearance & Trigger Conditions")}</h2>
            {usageSummaries.length > 0 ? (
              <div className="v2-pill-flow">
                {usageSummaries.map((u, idx) => (
                  <span key={`${u.kindTitle}:${idx}`} className="v2-char-meta-chip v2-num">
                    <span>{u.kindTitle}</span>
                    {u.windowStr ? <span className="v2-muted">{u.windowStr}</span> : null}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
          <PdxScriptCard
            sections={scriptSections}
            scope="country"
            selfEntityKey={character.key}
            extraClass="pdx-card-wide-label"
            inline
          />
        </section>
      ) : null}

      {/* Layer 3: Source Files */}
      {sourceLines.length > 0 ? (
        <section className="v2-char-section">
          <h2>{t("board.character.field.sources", "Game Source Files")}</h2>
          <div className="v2-char-source-list">
            {sourceLines.map((row, idx) => (
              <div key={`${row.badge}:${row.path}:${idx}`} className="v2-char-source-row">
                <span className="v2-tag">{row.badge}</span>
                <code className="v2-mono">{row.path}</code>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </article>
  );
}
