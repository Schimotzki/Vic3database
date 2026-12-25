import { useEffect, useMemo } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import { isRouteSupportedBySite } from "@/core/site-manifest";
import {
  getDecisionId,
  getDecisionName,
  getEventTitle,
  getJournalId,
  getJournalTitle,
  mergeUnifiedEvents,
  normalizeEventKey,
  resolveContentIconUrl,
} from "@/core/domain/society-engine";
import {
  getCountryCapitalKey,
  getCountryCultureTraits,
  getCountryLocationStrategicRegions,
  getCountryPrimaryCultureKeys,
  getCountryStartingStateCount,
  getCountryStartingStateKeys,
  isCountryFlagTrue,
} from "@/core/domain/country-engine";
import { entityText, formatNumber, localizedCompare, tLocale } from "@/core/i18n";
import type {
  CountryPrimaryCulturePath,
  CountryRecord,
  CultureRecord,
  CultureTraitRef,
  StateRegionRecord,
  StrategicRegionRecord,
} from "@/core/types";

interface CountrySocietyTabProps {
  country: CountryRecord;
  byTag: ReadonlyMap<string, CountryRecord>;
  byCulture: ReadonlyMap<string, CultureRecord>;
}

interface CountryRegionsTabProps {
  country: CountryRecord;
  byTag: ReadonlyMap<string, CountryRecord>;
  byCulture: ReadonlyMap<string, CultureRecord>;
  byStateRegion: ReadonlyMap<string, StateRegionRecord>;
  byStrategicRegion: ReadonlyMap<string, StrategicRegionRecord>;
}

interface NormalizedCultureRoute extends CountryPrimaryCulturePath {
  cultureKey: string;
  routeKind: "direct" | "conditional" | "replacement";
}

function GroupedCultureTraitPills({
  groups,
  traits,
  kind,
}: {
  groups: CultureTraitRef[];
  traits: CultureTraitRef[];
  kind: "heritage" | "language" | "tradition";
}) {
  const { i18n, t } = useApp();
  if (groups.length === 0 && traits.length === 0) {
    return <span className="v2-muted">{t("ui.none", "无")}</span>;
  }

  const traitsByGroup = new Map<string, CultureTraitRef[]>();
  const orphanTraits: CultureTraitRef[] = [];
  for (const tr of traits) {
    if (tr.group_key) {
      const bucket = traitsByGroup.get(tr.group_key) || [];
      bucket.push(tr);
      traitsByGroup.set(tr.group_key, bucket);
    } else {
      orphanTraits.push(tr);
    }
  }

  const pillClass =
    kind === "heritage"
      ? "is-country-heritage"
      : kind === "language"
        ? "is-country-language"
        : "is-country-tradition";
  const groupClass =
    kind === "heritage"
      ? "is-country-heritage-group"
      : kind === "language"
        ? "is-country-language-group"
        : "is-country-tradition";

  const nodes: React.ReactNode[] = [];
  for (const g of groups) {
    const label = entityText(i18n, g, "name", g.key);
    nodes.push(
      <span key={`g:${g.key}`} className={`v2-culture-trait-pill ${groupClass}`} title={g.key}>
        {label}
      </span>,
    );
    for (const child of traitsByGroup.get(g.key) || []) {
      const cLabel = entityText(i18n, child, "name", child.key);
      nodes.push(
        <span key={`t:${child.key}`} className={`v2-culture-trait-pill ${pillClass}`} title={child.key}>
          {cLabel}
        </span>,
      );
    }
    traitsByGroup.delete(g.key);
  }
  for (const list of traitsByGroup.values()) {
    for (const tr of list) {
      const label = entityText(i18n, tr, "name", tr.key);
      nodes.push(
        <span key={`u:${tr.key}`} className={`v2-culture-trait-pill ${pillClass}`} title={tr.key}>
          {label}
        </span>,
      );
    }
  }
  for (const tr of orphanTraits) {
    const label = entityText(i18n, tr, "name", tr.key);
    nodes.push(
      <span key={`o:${tr.key}`} className={`v2-culture-trait-pill ${pillClass}`} title={tr.key}>
        {label}
      </span>,
    );
  }

  return <div className="v2-pill-flow">{nodes}</div>;
}

function collectCultureExpansionRoutes(country: CountryRecord): Map<string, NormalizedCultureRoute[]> {
  const raw: NormalizedCultureRoute[] = [
    ...(country.primaryCultureExpansionPaths || []).map((p) => ({
      ...p,
      cultureKey: p.culture || "",
      routeKind: (p.eligible_when ? "conditional" : "direct") as "conditional" | "direct",
    })),
    ...(country.primaryCultureConditionalPaths || []).map((p) => ({
      ...p,
      cultureKey: p.culture || "",
      routeKind: "conditional" as const,
    })),
    ...(country.primaryCultureReplacementPaths || []).map((p) => ({
      ...p,
      cultureKey: p.added_culture || p.culture || "",
      routeKind: "replacement" as const,
    })),
  ];

  const unique = new Map<string, NormalizedCultureRoute>();
  for (const r of raw) {
    if (!r.cultureKey) continue;
    const sig = [
      r.cultureKey,
      r.removed_culture || "",
      r.routeKind,
      JSON.stringify(r.eligible_when || {}),
      r.content_type || "",
      r.content_id || "",
      r.effect_kind || "",
      r.source_file || "",
      r.source_line || 0,
    ].join("|");
    if (!unique.has(sig)) unique.set(sig, r);
  }

  const grouped = new Map<string, NormalizedCultureRoute[]>();
  for (const r of unique.values()) {
    const list = grouped.get(r.cultureKey) || [];
    list.push(r);
    grouped.set(r.cultureKey, list);
  }
  return grouped;
}

function getExclusiveAlternatives(
  country: CountryRecord,
  cultureKey: string,
  route: NormalizedCultureRoute,
): string[][] {
  const signatures = new Set<string>();
  const out: string[][] = [];
  for (const group of country.primaryCultureOptionGroups || []) {
    const allOptions = group.options || [];
    const matched = allOptions.filter((opt) => (opt.added_primary_cultures || []).includes(cultureKey));
    if (matched.length === 0) continue;
    const origins = route.eligible_when?.was_formed_from_any || [];
    const narrowed =
      origins.length > 0
        ? matched.filter((opt) => (opt.was_formed_from_any || []).some((o) => origins.includes(o)))
        : matched;
    const selected = new Set(narrowed.length > 0 ? narrowed : matched);
    for (const opt of allOptions) {
      if (selected.has(opt)) continue;
      const cultures = [...new Set(opt.added_primary_cultures || [])].sort();
      if (cultures.length === 0) continue;
      const sig = cultures.join("|");
      if (signatures.has(sig)) continue;
      signatures.add(sig);
      out.push(cultures);
    }
  }
  return out;
}

export function CountrySocietyTab({ country, byTag, byCulture }: CountrySocietyTabProps) {
  const { manifest, route: appRoute, dataset, i18n, locale, ensureChunks, navigate, buildHref, t } = useApp();
  const canNavigateCulture = isRouteSupportedBySite(manifest, "/culture");
  const canNavigateJournal = isRouteSupportedBySite(manifest, "/journal");
  const canNavigateEvent = isRouteSupportedBySite(manifest, "/event");
  const canNavigateDecision = isRouteSupportedBySite(manifest, "/decision");
  const primaryCultureKeys = getCountryPrimaryCultureKeys(country);
  const traits = getCountryCultureTraits(country, byCulture);
  const expansionGroups = collectCultureExpansionRoutes(country);

  const hasContentRoutes = useMemo(() => {
    for (const routes of expansionGroups.values()) {
      for (const r of routes) {
        const k = r.content_type || r.effect_kind || "";
        if (k === "journal" || k === "event" || k === "decision") return true;
      }
    }
    return false;
  }, [expansionGroups]);

  useEffect(() => {
    if (!hasContentRoutes) return;
    if (!canNavigateJournal && !canNavigateEvent && !canNavigateDecision) return;
    void ensureChunks(["content", "event"]).catch(() => undefined);
  }, [hasContentRoutes, canNavigateJournal, canNavigateEvent, canNavigateDecision, ensureChunks]);

  const byJournal = useMemo(
    () => new Map((dataset?.journalEntries || []).map((j) => [getJournalId(j), j])),
    [dataset?.journalEntries],
  );
  const byDecision = useMemo(
    () => new Map((dataset?.decisions || []).map((d) => [getDecisionId(d), d])),
    [dataset?.decisions],
  );
  const byEvent = useMemo(() => {
    const merged = mergeUnifiedEvents(dataset?.events || [], dataset?.contentEvents || []);
    return new Map(merged.map((e) => [e.key, e]));
  }, [dataset?.events, dataset?.contentEvents]);

  const sortedExpansionEntries = [...expansionGroups.entries()].sort(([a], [b]) => {
    const na = entityText(i18n, byCulture.get(a) || { key: a });
    const nb = entityText(i18n, byCulture.get(b) || { key: b });
    return localizedCompare(na, nb, locale) || a.localeCompare(b);
  });

  const sourceTypeLabel = (route: NormalizedCultureRoute): string => {
    const map: Record<string, string> = {
      event: t("board.country.primaryCulturePath.sourceType.event", "Event"),
      journal: t("board.country.primaryCulturePath.sourceType.journal", "Journal"),
      decision: t("board.country.primaryCulturePath.sourceType.decision", "Decision"),
      on_action: t("board.country.primaryCulturePath.sourceType.onAction", "On Action"),
      scripted_button: t("board.country.primaryCulturePath.sourceType.scriptedButton", "Scripted Button"),
      scripted_effect: t("board.country.primaryCulturePath.sourceType.scriptedEffect", "Scripted Effect"),
      amendment: t("board.country.primaryCulturePath.sourceType.amendment", "Amendment"),
    };
    return map[route.effect_kind || ""] || map[route.content_type || ""] || (tLocale(locale, "v2.ui.3644a0cb", "Script"));
  };

  const renderCulturePill = (cKey: string) => {
    const rec = byCulture.get(cKey);
    return (
      <EntityPill
        key={cKey}
        colorGroup={10}
        iconSrc="/assets/concept-icons/state_homelands.png"
        label={entityText(i18n, rec || { key: cKey }, "name", cKey)}
        interactive={canNavigateCulture}
        onClick={
          canNavigateCulture
            ? (e) => {
                e.stopPropagation();
                navigate(`/culture/${encodeURIComponent(cKey)}`);
              }
            : undefined
        }
      />
    );
  };

  return (
    <div className="v2-country-tab-stack">
      <section className="v2-card v2-country-section">
        <div className="v2-country-section-head">
          <h3>{t("board.country.section.society", "Society & Culture")}</h3>
        </div>

        <dl className="v2-field-dl">
          <div className="v2-field-row">
            <dt>{t("board.country.primaryCulture", "Primary Cultures")}</dt>
            <dd>
              {primaryCultureKeys.length > 0 ? (
                <div className="v2-pill-flow">{primaryCultureKeys.map(renderCulturePill)}</div>
              ) : (
                <span className="v2-muted">{t("ui.none", "无")}</span>
              )}
            </dd>
          </div>

          {sortedExpansionEntries.length > 0 ? (
            <div className="v2-field-row">
              <dt>
                {t(
                  "board.country.expandablePrimaryCultures",
                  "Expandable Primary Cultures",
                )}
              </dt>
              <dd>
                <div className="v2-expansion-list">
                  {sortedExpansionEntries.map(([cKey, routes]) => {
                    const hasExclusive = routes.some(
                      (r) => getExclusiveAlternatives(country, cKey, r).length > 0,
                    );
                    const kindSet = new Set<string>(routes.map((r) => r.routeKind));
                    if (hasExclusive) kindSet.add("exclusive");
                    const kindLabels = (["direct", "conditional", "exclusive", "replacement"] as const)
                      .filter((k) => kindSet.has(k))
                      .map((k) =>
                        t(
                          `board.country.primaryCulturePath.${k}`,
                          k === "direct"
                            ? tLocale(locale, "board.country.primaryCulturePath.direct", "Direct gain")
                            : k === "conditional"
                              ? tLocale(locale, "board.country.primaryCulturePath.conditional", "Conditional gain")
                              : k === "exclusive"
                                ? tLocale(locale, "board.country.primaryCulturePath.exclusive", "Exclusive choice")
                                : tLocale(locale, "board.country.primaryCulturePath.replacement", "Replacement"),
                        ),
                      );
                    return (
                      <details key={cKey} className="v2-expansion-group">
                        <summary className="v2-expansion-summary">
                          <span>{renderCulturePill(cKey)}</span>
                          <span className="v2-muted v2-expansion-kinds">
                            {kindLabels.join(tLocale(locale, "v2.ui.549ca3e0", " · "))}
                          </span>
                        </summary>
                        <div className="v2-expansion-body">
                          {routes.map((route, idx) => {
                            const cond = route.eligible_when || {};
                            const alternatives = getExclusiveAlternatives(country, cKey, route);
                            const condParts: string[] = [];
                            if (cond.homeland_culture) {
                              const cname = entityText(
                                i18n,
                                byCulture.get(cond.homeland_culture) || { key: cond.homeland_culture },
                              );
                              condParts.push(
                                tLocale(locale, "v2.ui.b199e38a", "Has {v0} homelands", { v0: cname }),
                              );
                            }
                            if (cond.culture_present) {
                              const cname = entityText(
                                i18n,
                                byCulture.get(cond.culture_present) || { key: cond.culture_present },
                              );
                              condParts.push(tLocale(locale, "v2.ui.48458261", "Has {v0} Pops", { v0: cname }));
                            }
                            if (cond.was_formed_from_any?.length) {
                              const names = cond.was_formed_from_any.map((tg) =>
                                entityText(i18n, byTag.get(tg) || { tag: tg }, "name", tg),
                              );
                              condParts.push(
                                tLocale(locale, "v2.ui.1b024f7d", "Formed from {v0}", { v0: names.join(", "), v1: names.join("、") }),
                              );
                            }
                            if (cond.country_or_was_formed_from_any?.length) {
                              const names = cond.country_or_was_formed_from_any.map((tg) =>
                                entityText(i18n, byTag.get(tg) || { tag: tg }, "name", tg),
                              );
                              condParts.push(
                                tLocale(locale, "v2.ui.d4bfb9fa", "Is or formed from {v0}", { v0: names.join(", "), v1: names.join("、") }),
                              );
                            }
                            if (cond.primary_cultures_any?.length) {
                              const names = cond.primary_cultures_any.map((ck) =>
                                entityText(i18n, byCulture.get(ck) || { key: ck }),
                              );
                              condParts.push(
                                tLocale(locale, "v2.ui.7666b55c", "Primary cultures include {v0}", { v0: names.join(", "), v1: names.join("、") }),
                              );
                            }
                            if (cond.requires_variable === "chose_integration_var") {
                              condParts.push(
                                tLocale(locale, "v2.ui.9bc8a87b", "Selected linguistic integration"),
                              );
                            }
                            if (cond.minimum_culture_acceptance === "acceptance_status_5") {
                              condParts.push(
                                tLocale(locale, "v2.ui.a4418d04", "Average cultural acceptance at least level 5"),
                              );
                            }
                            if (cond.has_journal_entry === "je_unify_afghanistan") {
                              condParts.push(
                                tLocale(locale, "v2.ui.ec059342", "Active Afghanistan unification journal"),
                              );
                            }

                            const contentKind = route.content_type || route.effect_kind || "";
                            const contentId = String(route.content_id || "").trim();
                            const renderContentSource = () => {
                              if (!contentId) return null;
                              if (contentKind === "journal") {
                                const j = byJournal.get(contentId);
                                const label = j ? getJournalTitle(j, locale, i18n.dataMessages) : contentId;
                                const icon = j ? resolveContentIconUrl(j.icon, appRoute.siteId) : "";
                                const interactive = canNavigateJournal && Boolean(j);
                                const path = `/journal/${encodeURIComponent(contentId)}`;
                                return (
                                  <EntityPill
                                    colorGroup={11}
                                    iconSrc={icon || undefined}
                                    label={label}
                                    interactive={interactive}
                                    href={interactive ? buildHref(path) : undefined}
                                    onClick={interactive ? () => navigate(path) : undefined}
                                    tooltipTitle={label}
                                    tooltipContent={<code className="v2-mono">{contentId}</code>}
                                  />
                                );
                              }
                              if (contentKind === "event") {
                                const normId = normalizeEventKey(contentId);
                                const ev = byEvent.get(normId);
                                const label = ev ? getEventTitle(ev, locale, i18n) : contentId;
                                const icon = ev ? resolveContentIconUrl(ev.icon, appRoute.siteId) : "";
                                const interactive = canNavigateEvent && Boolean(ev);
                                const path = `/event/${encodeURIComponent(normId)}`;
                                return (
                                  <EntityPill
                                    colorGroup={11}
                                    iconSrc={icon || undefined}
                                    label={label}
                                    interactive={interactive}
                                    href={interactive ? buildHref(path) : undefined}
                                    onClick={interactive ? () => navigate(path) : undefined}
                                    tooltipTitle={label}
                                    tooltipContent={<code className="v2-mono">{normId}</code>}
                                  />
                                );
                              }
                              if (contentKind === "decision") {
                                const d = byDecision.get(contentId);
                                const label = d ? getDecisionName(d, locale, i18n.dataMessages) : contentId;
                                const interactive = canNavigateDecision && Boolean(d);
                                const path = `/decision/${encodeURIComponent(contentId)}`;
                                return (
                                  <EntityPill
                                    colorGroup={11}
                                    label={label}
                                    interactive={interactive}
                                    href={interactive ? buildHref(path) : undefined}
                                    onClick={interactive ? () => navigate(path) : undefined}
                                    tooltipTitle={label}
                                    tooltipContent={<code className="v2-mono">{contentId}</code>}
                                  />
                                );
                              }
                              return <code className="v2-mono">{contentId}</code>;
                            };

                            return (
                              <article key={`${cKey}:${idx}`} className="v2-expansion-route">
                                <div className="v2-expansion-route-meta">
                                  <span className="v2-tag">{sourceTypeLabel(route)}</span>
                                  {renderContentSource()}
                                  {route.source_file ? (
                                    <span className="v2-muted v2-mono">
                                      {route.source_file.split(/[\\/]/).pop()}
                                      {route.source_line ? `:${route.source_line}` : ""}
                                    </span>
                                  ) : null}
                                </div>
                                {condParts.length > 0 ? (
                                  <p className="v2-expansion-line">
                                    <strong>
                                      {t("board.country.primaryCulturePath.condition", "Condition")}
                                      {tLocale(locale, "ui.colon", ": ")}
                                    </strong>
                                    {condParts.join(tLocale(locale, "board.culture.incorporation.summarySeparator", "; "))}
                                  </p>
                                ) : null}
                                {route.removed_culture ? (
                                  <p className="v2-expansion-line">
                                    {tLocale(locale, "v2.ui.ce850ecd", "Replaces ")}
                                    {renderCulturePill(route.removed_culture)}
                                  </p>
                                ) : null}
                                {alternatives.length > 0 ? (
                                  <div className="v2-expansion-exclusive">
                                    <span className="v2-muted">
                                      {t(
                                        "board.country.primaryCulturePath.mutuallyExclusiveRoutes",
                                        "Mutually exclusive outcomes:",
                                      )}
                                    </span>
                                    <div className="v2-pill-flow">
                                      {alternatives.map((altSet, aIdx) => (
                                        <span key={aIdx} className="v2-pill-flow">
                                          {altSet.map(renderCulturePill)}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                ) : null}
                              </article>
                            );
                          })}
                        </div>
                      </details>
                    );
                  })}
                </div>
              </dd>
            </div>
          ) : null}

          <div className="v2-field-row">
            <dt>{t("board.country.heritage", "Heritage")}</dt>
            <dd>
              <GroupedCultureTraitPills
                groups={traits.heritageGroups}
                traits={traits.heritages}
                kind="heritage"
              />
            </dd>
          </div>

          <div className="v2-field-row">
            <dt>{t("board.country.language", "Language")}</dt>
            <dd>
              <GroupedCultureTraitPills
                groups={traits.languageGroups}
                traits={traits.languages}
                kind="language"
              />
            </dd>
          </div>

          <div className="v2-field-row">
            <dt>{t("board.country.tradition", "Traditions")}</dt>
            <dd>
              <GroupedCultureTraitPills groups={[]} traits={traits.traditions} kind="tradition" />
            </dd>
          </div>

          {country.canFormTags && country.canFormTags.length > 0 ? (
            <div className="v2-field-row">
              <dt>{t("board.country.canForm", "Can Form (Same Culture)")}</dt>
              <dd>
                <div className="v2-pill-flow">
                  {country.canFormTags.map((tg) => {
                    const target = byTag.get(tg);
                    return (
                      <EntityPill
                        key={tg}
                        colorGroup={1}
                        tagPrefix={tg}
                        label={entityText(i18n, target || { tag: tg }, "name", tg)}
                        onClick={() => navigate(`/country/${encodeURIComponent(tg)}`)}
                      />
                    );
                  })}
                </div>
              </dd>
            </div>
          ) : null}
        </dl>
      </section>
    </div>
  );
}

export function CountryRegionsTab({
  country,
  byTag,
  byCulture,
  byStateRegion,
  byStrategicRegion,
}: CountryRegionsTabProps) {
  const { manifest, i18n, locale, navigate, t } = useApp();
  const canNavigateCulture = isRouteSupportedBySite(manifest, "/culture");

  const capitalKey = getCountryCapitalKey(country);
  const capitalRec = capitalKey ? byStateRegion.get(capitalKey) : null;
  const locationSRs = getCountryLocationStrategicRegions(country, byStateRegion, byStrategicRegion);
  const startingStateKeys = getCountryStartingStateKeys(country);
  const startingStateCount = getCountryStartingStateCount(country);

  const renderStatePills = (keys: string[], annotateSplit = false) => {
    if (!keys.length) return <span className="v2-muted">{t("ui.none", "无")}</span>;
    const splitSuffix = t("board.country.splitStartingState", " (split)");
    return (
      <div className="v2-pill-flow">
        {keys.map((key) => {
          const st = byStateRegion.get(key);
          const isSplit = annotateSplit && (st?.starting_owners?.length || 0) > 1;
          const baseName = entityText(i18n, st || { key }, "name", key);
          return (
            <EntityPill
              key={key}
              colorGroup={2}
              iconSrc="/assets/concept-icons/state.png"
              label={isSplit ? `${baseName}${splitSuffix}` : baseName}
              onClick={() => navigate(`/state-region/${encodeURIComponent(key)}`)}
            />
          );
        })}
      </div>
    );
  };

  const renderSrPills = (refs: Array<{ key: string; loc?: Record<string, string | undefined> }> | undefined) => {
    if (!refs || refs.length === 0) return <span className="v2-muted">{t("ui.none", "无")}</span>;
    return (
      <div className="v2-pill-flow">
        {refs.map((ref) => {
          const sr = byStrategicRegion.get(ref.key) || ref;
          return (
            <EntityPill
              key={ref.key}
              colorGroup={2}
              iconSrc="/assets/concept-icons/active_interest.png"
              label={entityText(i18n, sr, "name", ref.key)}
              onClick={() => navigate("/region", { query: { sr: ref.key } })}
            />
          );
        })}
      </div>
    );
  };

  const specialMechanicText = country.specialMechanic
    ? i18n.dataMessages[country.specialMechanic] ||
      i18n.uiMessages[country.specialMechanic] ||
      (country.specialMechanic.includes(":") ? "" : country.specialMechanic)
    : "";

  const boolLabel = (val: unknown) => (isCountryFlagTrue(val) ? (tLocale(locale, "ui.yes", "Yes")) : tLocale(locale, "ui.no", "No"));

  const formationStateRegionKeys = (country.formationStateRegions || []).map((r) => r.key);
  const locationStateRegionKeys = (country.locationStateRegions || []).map((r) => r.key);

  return (
    <div className="v2-country-tab-stack">
      <section className="v2-card v2-country-section">
        <div className="v2-country-section-head">
          <h3>{t("board.country.section.regions", "Regions & Territory")}</h3>
          <div className="v2-country-quick-actions">
            <button
              type="button"
              className="v2-btn-secondary"
              onClick={() => navigate("/culture/incorporation", { query: { tag: country.tag } })}
            >
              <LucideIcon name="clock" size={14} />
              <span>
                {t(
                  "board.country.openIncorporationCalculator",
                  "Incorporation Calculator",
                )}
              </span>
            </button>
            {startingStateCount > 0 ? (
              <button
                type="button"
                className="v2-btn-secondary"
                onClick={() => navigate("/region", { query: { owner: country.tag } })}
              >
                <LucideIcon name="map" size={14} />
                <span>
                  {t(
                    "board.country.openStateStatistics",
                    "View Starting States on Map",
                  )}
                </span>
              </button>
            ) : null}
          </div>
        </div>

        <dl className="v2-field-dl">
          <div className="v2-field-row">
            <dt>{t("board.country.capital", "Capital")}</dt>
            <dd>
              {capitalKey ? (
                <EntityPill
                  colorGroup={2}
                  iconSrc="/assets/concept-icons/state.png"
                  label={entityText(i18n, capitalRec || { key: capitalKey }, "name", capitalKey)}
                  onClick={() => navigate(`/state-region/${encodeURIComponent(capitalKey)}`)}
                />
              ) : (
                <span className="v2-muted">{t("ui.none", "无")}</span>
              )}
            </dd>
          </div>

          <div className="v2-field-row">
            <dt>{t("board.country.locationStrategicRegions", "Strategic Regions")}</dt>
            <dd>{renderSrPills(locationSRs)}</dd>
          </div>

          {locationStateRegionKeys.length > 0 ? (
            <div className="v2-field-row">
              <dt>{t("board.country.locationStateRegions", "State Regions")}</dt>
              <dd>{renderStatePills(locationStateRegionKeys)}</dd>
            </div>
          ) : null}

          {country.primaryCultureHomelandStrategicRegions?.length ? (
            <div className="v2-field-row">
              <dt>
                {t(
                  "board.country.primaryCultureHomelandStrategicRegions",
                  "Primary Culture Homeland SRs",
                )}
              </dt>
              <dd>{renderSrPills(country.primaryCultureHomelandStrategicRegions)}</dd>
            </div>
          ) : null}

          <div className="v2-field-row">
            <dt>{t("board.country.startingStateCount", "Starting States")}</dt>
            <dd className="v2-num">{formatNumber(startingStateCount, locale, 0)}</dd>
          </div>

          {startingStateKeys.length > 0 ? (
            <div className="v2-field-row">
              <dt>{t("board.country.startingStates", "Starting State Regions")}</dt>
              <dd>{renderStatePills(startingStateKeys, true)}</dd>
            </div>
          ) : null}

          {specialMechanicText ? (
            <div className="v2-field-row">
              <dt>{t("board.country.specialMechanic", "Special Mechanic")}</dt>
              <dd>{specialMechanicText}</dd>
            </div>
          ) : null}

          <div className="v2-field-row">
            <dt>{t("board.country.isMinorFormable", "Minor Formable")}</dt>
            <dd>{boolLabel(country.isMinorFormable)}</dd>
          </div>

          <div className="v2-field-row">
            <dt>{t("board.country.isMajorFormable", "Major Formable")}</dt>
            <dd>{boolLabel(country.isMajorFormable)}</dd>
          </div>

          {country.canFormTags?.length ? (
            <div className="v2-field-row">
              <dt>{t("board.country.canForm", "Can Form")}</dt>
              <dd>
                <div className="v2-pill-flow">
                  {country.canFormTags.map((tg) => (
                    <EntityPill
                      key={tg}
                      colorGroup={1}
                      tagPrefix={tg}
                      label={entityText(i18n, byTag.get(tg) || { tag: tg }, "name", tg)}
                      onClick={() => navigate(`/country/${encodeURIComponent(tg)}`)}
                    />
                  ))}
                </div>
              </dd>
            </div>
          ) : null}

          {country.formationRequiredCultures?.length ? (
            <div className="v2-field-row">
              <dt>{t("board.country.formationCultures", "Formation Cultures")}</dt>
              <dd>
                <div className="v2-pill-flow">
                  {country.formationRequiredCultures.map((ck) => (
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
              </dd>
            </div>
          ) : null}

          {country.formationStrategicRegions?.length ? (
            <div className="v2-field-row">
              <dt>
                {t(
                  "board.country.formationStrategicRegions",
                  "Formation Strategic Regions",
                )}
              </dt>
              <dd>{renderSrPills(country.formationStrategicRegions)}</dd>
            </div>
          ) : null}

          {formationStateRegionKeys.length > 0 ? (
            <div className="v2-field-row">
              <dt>
                {t(
                  "board.country.formationStateRegions",
                  "Formation State Regions",
                )}
              </dt>
              <dd>{renderStatePills(formationStateRegionKeys)}</dd>
            </div>
          ) : null}

          {country.formationStates?.length ? (
            <div className="v2-field-row">
              <dt>{t("board.country.formationStates", "Explicit Formation States")}</dt>
              <dd>{renderStatePills(country.formationStates)}</dd>
            </div>
          ) : null}

          {country.formationRegion ? (
            <div className="v2-field-row">
              <dt>{t("board.country.formationRegion", "Formation Region")}</dt>
              <dd className="v2-mono">{country.formationRegion}</dd>
            </div>
          ) : null}

          <div className="v2-field-row">
            <dt>{t("board.country.isReleasable", "Releasable")}</dt>
            <dd>{boolLabel(country.isReleasable)}</dd>
          </div>

          {country.releaseStates?.length ? (
            <div className="v2-field-row">
              <dt>{t("board.country.releaseStates", "Release States")}</dt>
              <dd>{renderStatePills(country.releaseStates)}</dd>
            </div>
          ) : null}
        </dl>
      </section>
    </div>
  );
}
