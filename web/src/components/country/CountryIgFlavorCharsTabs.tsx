import { useEffect, useMemo, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { IgTraitSlots } from "@/components/IgTraitSlots";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard, type ScriptSectionInput } from "@/components/PdxScriptCard";
import { useApp } from "@/core/app-context";
import {
  characterPortraitUrl,
  interestGroupIconUrl,
  resolveCountryInterestGroupTabs,
} from "@/core/domain/country-engine";
import {
  buildIgRuleEffectScriptRaw,
  formatGameSourcePath,
  formatPartyVariantName,
  normalizeMultiBlockTriggerRaw,
  resolveIdeologyIconUrl,
} from "@/core/domain/politics-engine";
import { isChineseLocale } from "@/core/locales-config";
import { entityText, fileBaseName, formatNumber, localizedCompare, tLocale } from "@/core/i18n";
import { isRouteSupportedBySite, normalizeModChange } from "@/core/site-manifest";
import "@/styles/politics.css";
import type {
  CharacterPortraitEntry,
  CharacterRecord,
  CharacterRefs,
  ContentByCountryBucket,
  CountryRecord,
  DecisionRecord,
  EventRecord,
  IdeologyRecord,
  InterestGroupConditionVariant,
  InterestGroupRecord,
  InterestGroupTraitRecord,
  InterestGroupVariantRule,
  JournalEntryRecord,
  Locale,
  PartyRecord,
} from "@/core/types";

interface CountryInterestGroupsTabProps {
  country: CountryRecord;
  byInterestGroup: ReadonlyMap<string, InterestGroupRecord>;
  byIdeology: ReadonlyMap<string, IdeologyRecord>;
  initialSubtab?: string;
  loading?: boolean;
  onSubtabChange?: (igKey: string) => void;
}

interface CountryFlavorTabProps {
  country: CountryRecord;
  parties: PartyRecord[];
  journalEntries: JournalEntryRecord[];
  journalEntryGroups: Array<Record<string, unknown>>;
  events: EventRecord[];
  decisions: DecisionRecord[];
  contentByCountry: Readonly<Record<string, ContentByCountryBucket>>;
  initialSubtab?: string;
  loading?: boolean;
  onSubtabChange?: (flavorTab: "journal" | "event" | "decision") => void;
}

interface CountryCharactersTabProps {
  country: CountryRecord;
  characters: CharacterRecord[];
  characterRefs: CharacterRefs | null;
  characterPortraits: Readonly<Record<string, CharacterPortraitEntry | string>>;
  loading?: boolean;
}

function IgTraitSlotList({ traits }: { traits: InterestGroupTraitRecord[] | undefined }) {
  const { dataset } = useApp();
  const byIgTrait = useMemo(
    () => new Map((dataset?.interestGroupTraits || []).map((tr) => [tr.key, tr])),
    [dataset?.interestGroupTraits],
  );
  return <IgTraitSlots traits={traits} byIgTrait={byIgTrait} />;
}

function IgRulesDetails({
  countryTag,
  igKey,
  rules,
}: {
  countryTag: string;
  igKey?: string;
  rules: InterestGroupVariantRule[] | undefined;
}) {
  const { i18n, locale, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const validRules = (rules || []).filter(Boolean);
  if (validRules.length === 0) return null;

  return (
    <details className="v2-ig-rules-fold">
      <summary className="v2-ig-rules-summary">
        <span>
          {t("board.ideology.matchingRules", "Matching Rules")} (
          {formatNumber(validRules.length, locale, 0)})
        </span>
      </summary>
      <div className="v2-ig-rules-body">
        {validRules.map((rule, idx) => {
          const condRaw = typeof rule.condition_raw === "string" ? rule.condition_raw.trim() : String(rule.trigger_raw || "").trim();
          const isElse = condRaw.toLowerCase() === "else";
          const normalizedCond = isElse ? "" : normalizeMultiBlockTriggerRaw(condRaw);
          const srcRel = formatGameSourcePath(rule.source_file);
          const condSummary =
            (typeof rule.condition_summary_zh === "string" && !isEn ? rule.condition_summary_zh : "") ||
            (rule.loc?.conditionSummary ? i18n.dataMessages[rule.loc.conditionSummary] || "" : "");
          const ruleNames = Array.isArray(rule.names)
            ? (rule.names as Array<{ key?: string; loc?: Record<string, string | undefined> }>)
            : [];
          const ruleTraits = Array.isArray(rule.traits)
            ? (rule.traits as Array<{ key?: string; loc?: Record<string, string | undefined> }>)
            : [];
          const ruleAdded = Array.isArray(rule.added_ideologies)
            ? (rule.added_ideologies as Array<{ key?: string; loc?: Record<string, string | undefined> }>)
            : [];
          const ruleRemoved = Array.isArray(rule.removed_ideologies)
            ? (rule.removed_ideologies as Array<{ key?: string; loc?: Record<string, string | undefined> }>)
            : [];

          return (
            <div key={`${rule.key || "rule"}:${idx}`} className="v2-ig-rule-item">
              {(srcRel || condSummary) ? (
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "4px 10px" }}>
                  {condSummary ? <p className="v2-ig-rule-summary-text" style={{ margin: 0 }}>{condSummary}</p> : <span />}
                  {srcRel ? <code className="v2-party-source-tag v2-mono" title={srcRel}>{srcRel}</code> : null}
                </div>
              ) : null}
              <dl className="v2-mini-dl is-inline">
                {ruleNames.length > 0 ? (
                  <div>
                    <dt>{t("board.ideology.name", "Name")}</dt>
                    <dd>{ruleNames.map((n) => entityText(i18n, n, "name", n.key || "")).join(" / ")}</dd>
                  </div>
                ) : null}
                {ruleTraits.length > 0 ? (
                  <div>
                    <dt>{t("board.ideology.traits", "Traits")}</dt>
                    <dd>{ruleTraits.map((tr) => entityText(i18n, tr, "name", tr.key || "")).join(" / ")}</dd>
                  </div>
                ) : null}
                {ruleAdded.length > 0 ? (
                  <div>
                    <dt>{t("board.ideology.added", "Added")}</dt>
                    <dd>{ruleAdded.map((id) => entityText(i18n, id, "name", id.key || "")).join(" / ")}</dd>
                  </div>
                ) : null}
                {ruleRemoved.length > 0 ? (
                  <div>
                    <dt>{t("board.ideology.removed", "Removed")}</dt>
                    <dd>{ruleRemoved.map((id) => entityText(i18n, id, "name", id.key || "")).join(" / ")}</dd>
                  </div>
                ) : null}
              </dl>
              {(() => {
                const effRaw = buildIgRuleEffectScriptRaw(igKey || "", rule);
                const sections: ScriptSectionInput[] = [];
                if (normalizedCond) {
                  sections.push({
                    key: `ig-rule-cond-${idx}`,
                    title: t("board.law.conditionScript", "Trigger"),
                    raw: normalizedCond,
                    mode: "trigger",
                  });
                }
                if (effRaw) {
                  sections.push({
                    key: `ig-rule-eff-${idx}`,
                    title: tLocale(locale, "v2.ui.9097375b", "Effects"),
                    raw: effRaw,
                    mode: "effect",
                  });
                }
                if (sections.length === 0 && !isElse) return null;
                return (
                  <>
                    {!normalizedCond && isElse ? (
                      <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-xs)" }}>
                        {tLocale(locale, "v2.ui.92c370e3", "Fallback branch (else): applies when preceding conditions are not met.")}
                      </p>
                    ) : null}
                    {sections.length > 0 ? (
                      <PdxScriptCard
                        scope="country"
                        selfEntityKey={countryTag}
                        inline
                        sections={sections}
                      />
                    ) : null}
                  </>
                );
              })()}
            </div>
          );
        })}
      </div>
    </details>
  );
}

function IgPotentialTriggerNote({
  variant,
  byInterestGroup,
}: {
  variant: InterestGroupConditionVariant;
  byInterestGroup: ReadonlyMap<string, InterestGroupRecord>;
}) {
  const { i18n, locale, manifest, navigate, buildHref } = useApp();
  const isEn = !isChineseLocale(locale);

  const contentKind =
    variant.trigger_content_kind || ((variant.trigger_event_ids || []).length > 0 ? "event" : "");
  const contentId = variant.trigger_content_id || variant.trigger_event_ids?.[0] || "";
  const sourceGroupKey = variant.trigger_interest_group_key || "";
  if (!contentKind || !contentId) return null;

  const contentTitleKey =
    (variant.loc?.triggerContentTitle ? i18n.dataMessages[variant.loc.triggerContentTitle] : "") ||
    (variant.loc?.triggerEventTitle ? i18n.dataMessages[variant.loc.triggerEventTitle] : "") ||
    variant.trigger_content_title ||
    variant.trigger_event_title ||
    contentId;

  const sourceGroup = sourceGroupKey ? byInterestGroup.get(sourceGroupKey) : null;
  const sourceLabel = sourceGroup ? entityText(i18n, sourceGroup, "name", sourceGroupKey) : sourceGroupKey;

  const routePrefix =
    contentKind === "journal" ? "/journal" : contentKind === "decision" ? "/decision" : "/event";
  const canNavContent = isRouteSupportedBySite(manifest, routePrefix);

  const kindWord =
    contentKind === "journal"
      ? tLocale(locale, "v2.ui.3a18ee50", "journal entry")
      : contentKind === "decision"
        ? tLocale(locale, "v2.ui.1e567d25", "decision")
        : tLocale(locale, "v2.ui.eecb4d7e", "event");

  const extraSources = (variant.trigger_content_sources || []).filter(
    (s) => s?.content_id && s.content_id !== contentId,
  );

  const renderContentLink = (kind: string, id: string, title: string) => {
    const prefix = kind === "journal" ? "/journal" : kind === "decision" ? "/decision" : "/event";
    const path = `${prefix}/${encodeURIComponent(id)}`;
    if (!isRouteSupportedBySite(manifest, prefix)) {
      return <strong>{title}</strong>;
    }
    return (
      <a
        href={buildHref(path)}
        style={{ color: "var(--vic-accent)", textDecoration: "underline" }}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          navigate(path);
        }}
      >
        {title}
      </a>
    );
  };

  return (
    <p className="v2-ig-trigger-note">
      <LucideIcon name="sparkles" size={13} />
      <span>
        {isEn ? (
          <>
            Triggered by {kindWord}{" "}
            {canNavContent ? renderContentLink(contentKind, contentId, contentTitleKey) : `"${contentTitleKey}"`}
            {sourceLabel ? ` (transforms ${sourceLabel})` : ""}.
          </>
        ) : (
          <>
            由{kindWord}「
            {canNavContent ? renderContentLink(contentKind, contentId, contentTitleKey) : contentTitleKey}
            」触发
            {sourceLabel ? `，${sourceLabel} 将转变为该风味` : ""}。
          </>
        )}
        {extraSources.length > 0 ? (
          <>
            {" "}
            {extraSources.map((s, idx) => {
              const title =
                (isEn ? s.content_title_en : s.content_title_zh) ||
                s.content_title ||
                s.content_id ||
                "";
              const linkNode = renderContentLink(s.content_kind || "event", s.content_id || "", title);
              return (
                <span key={`${s.content_id}:${idx}`}>
                  {idx > 0 ? (tLocale(locale, "board.culture.incorporation.summarySeparator", "; ")) : null}
                  {isEn ? (
                    <>
                      {s.role === "traits" ? "Traits" : "Name"} set by {linkNode}
                    </>
                  ) : (
                    <>
                      {s.role === "traits" ? "特质" : "名称"}由「{linkNode}」设置
                    </>
                  )}
                </span>
              );
            })}
          </>
        ) : null}
      </span>
    </p>
  );
}

export function CountryInterestGroupsTab({
  country,
  byInterestGroup,
  byIdeology,
  initialSubtab,
  loading = false,
  onSubtabChange,
}: CountryInterestGroupsTabProps) {
  const { i18n, locale, manifest, navigate, route, t } = useApp();
  const canNavIg = isRouteSupportedBySite(manifest, "/interest-group");
  const canNavIdeology = isRouteSupportedBySite(manifest, "/ideology");

  const tabs = useMemo(
    () => resolveCountryInterestGroupTabs(country, byInterestGroup, route.siteId),
    [country, byInterestGroup, route.siteId],
  );

  const defaultTabKey = useMemo(() => {
    if (initialSubtab && tabs.some((x) => x.key === initialSubtab)) return initialSubtab;
    return tabs.find((x) => x.hasStartingFlavor)?.key || tabs[0]?.key || "";
  }, [initialSubtab, tabs]);

  const [selectedKey, setSelectedKey] = useState(defaultTabKey);

  useEffect(() => {
    if (initialSubtab && tabs.some((x) => x.key === initialSubtab)) {
      setSelectedKey(initialSubtab);
    } else {
      setSelectedKey(defaultTabKey);
    }
  }, [country.tag, initialSubtab, defaultTabKey, tabs]);

  const activeKey = tabs.some((x) => x.key === selectedKey) ? selectedKey : defaultTabKey;
  const activeTab = tabs.find((x) => x.key === activeKey) || tabs[0];

  const handleSelect = (key: string) => {
    setSelectedKey(key);
    onSubtabChange?.(key);
  };

  const renderIdeologyPills = (
    list: Array<{ key: string; icon?: string; loc?: Record<string, string | undefined> } | string> | undefined,
  ) => {
    if (!list || list.length === 0) return null;
    return (
      <div className="v2-pill-flow">
        {list.map((item) => {
          const key = typeof item === "string" ? item : item.key;
          const refObj = typeof item === "string" ? undefined : item;
          const base = byIdeology.get(key);
          const label = entityText(i18n, refObj || base || { key }, "name", key);
          const icon = resolveIdeologyIconUrl(refObj?.icon || base?.icon, route.siteId);
          return (
            <EntityPill
              key={key}
              colorGroup={9}
              iconSrc={icon}
              label={label}
              interactive={canNavIdeology}
              onClick={canNavIdeology ? () => navigate(`/ideology/${encodeURIComponent(key)}`) : undefined}
            />
          );
        })}
      </div>
    );
  };

  if (loading && byInterestGroup.size === 0 && !(country.interestGroups && country.interestGroups.length > 0)) {
    return (
      <section className="v2-card v2-country-section">
        <h3>{t("board.country.tabs.interestGroups", "Interest Groups")}</h3>
        <p className="v2-muted v2-compact-empty">
          {tLocale(locale, "v2.ui.45b60e13", "Loading interest group data…")}
        </p>
      </section>
    );
  }

  return (
    <section className="v2-card v2-country-section">
      <div className="v2-country-section-head">
        <h3>{t("board.country.tabs.interestGroups", "Interest Groups")}</h3>
      </div>

      <div
        className="v2-ig-tab-grid"
        role="tablist"
        aria-label={t("board.country.interestGroupTabs", "Interest Group Selector")}
      >
        {tabs.map((tab) => {
          const icon = interestGroupIconUrl(tab.countryEntry?.texture || tab.baseRecord?.texture);
          const label =
            entityText(i18n, tab.countryEntry?.display_name || tab.countryEntry || tab.baseRecord, "name", tab.key) ||
            tab.key;
          const isSelected = tab.key === activeKey;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={`v2-ig-tab-btn ${isSelected ? "is-active" : ""}`}
              title={label}
              onClick={() => handleSelect(tab.key)}
            >
              {icon ? (
                <img
                  className="v2-ig-tab-icon"
                  src={icon}
                  alt=""
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              ) : (
                <span className="v2-ig-tab-icon-fallback">
                  <LucideIcon name="users" size={18} />
                </span>
              )}
              <span className="v2-ig-tab-name">{label}</span>
              {tab.hasStartingFlavor || tab.hasVcChange ? (
                <span className="v2-ig-status-badges">
                  {tab.hasStartingFlavor ? (
                    <span className="v2-ig-mini-badge">
                      {t("board.country.interestGroupStatus.flavor", "Flavor")}
                    </span>
                  ) : null}
                  {tab.hasVcChange ? (
                    <span className="v2-ig-mini-badge is-mod">
                      {t("vc.badge.adjusted", "Mod")}
                    </span>
                  ) : null}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {activeTab ? (
        <div className="v2-ig-panel">
          <div className="v2-ig-panel-head">
            <div style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <EntityPill
                colorGroup={5}
                iconSrc={interestGroupIconUrl(activeTab.countryEntry?.texture || activeTab.baseRecord?.texture)}
                label={entityText(
                  i18n,
                  activeTab.baseRecord || activeTab.countryEntry,
                  "name",
                  activeTab.key,
                )}
                interactive={canNavIg}
                onClick={
                  canNavIg
                    ? () => navigate(`/interest-group/${encodeURIComponent(activeTab.key)}`)
                    : undefined
                }
              />
            </div>
            <span className="v2-muted v2-num">
              {t(
                "board.country.potentialFlavorCountLabel",
                tLocale(locale, "v2.ui.e43897a7", "{v0} potential flavors", { v0: activeTab.potentialFlavors.length }),
                { count: formatNumber(activeTab.potentialFlavors.length, locale, 0) },
              )}
            </span>
          </div>

          {!activeTab.countryEntry ? (
            <p className="v2-muted v2-compact-empty">
              {t(
                "board.country.noInterestGroupData",
                "No starting data for this interest group in this country.",
              )}
            </p>
          ) : (
            <div className="v2-ig-flavor-list">
              {/* 开局生效卡片 */}
              <article className="v2-ig-flavor-card is-starting">
                <div className="v2-ig-flavor-head">
                  {canNavIg && activeTab.countryEntry.display_name?.is_flavored && activeTab.countryEntry.display_name.key ? (
                    <EntityPill
                      colorGroup={5}
                      label={entityText(
                        i18n,
                        activeTab.countryEntry.display_name || activeTab.countryEntry,
                        "name",
                        activeTab.countryEntry.display_name.key,
                      )}
                      onClick={() =>
                        navigate(
                          `/interest-group/${encodeURIComponent(activeTab.key)}/flavor/${encodeURIComponent(activeTab.countryEntry!.display_name!.key!)}`,
                        )
                      }
                    />
                  ) : (
                    <strong>
                      {entityText(
                        i18n,
                        activeTab.countryEntry.display_name || activeTab.countryEntry,
                        "name",
                        activeTab.countryEntry.display_name?.key || activeTab.key,
                      )}
                    </strong>
                  )}
                  <span className="v2-tag is-positive">
                    {t("board.country.startingFlavor", "Active at Start")}
                  </span>
                </div>
                <IgTraitSlotList traits={activeTab.countryEntry.active_traits} />
                <dl className="v2-field-dl is-compact">
                  {activeTab.countryEntry.active_ideologies?.length ? (
                    <div className="v2-field-row">
                      <dt>{t("board.ideology.title", "Ideologies")}</dt>
                      <dd>{renderIdeologyPills(activeTab.countryEntry.active_ideologies)}</dd>
                    </div>
                  ) : null}
                  {activeTab.countryEntry.added_ideologies?.length ? (
                    <div className="v2-field-row">
                      <dt>{t("board.ideology.added", "Added")}</dt>
                      <dd>{renderIdeologyPills(activeTab.countryEntry.added_ideologies)}</dd>
                    </div>
                  ) : null}
                  {activeTab.countryEntry.removed_ideologies?.length ? (
                    <div className="v2-field-row">
                      <dt>{t("board.ideology.removed", "Removed")}</dt>
                      <dd>{renderIdeologyPills(activeTab.countryEntry.removed_ideologies)}</dd>
                    </div>
                  ) : null}
                </dl>
                <IgRulesDetails
                  countryTag={country.tag}
                  igKey={activeTab.key}
                  rules={activeTab.countryEntry.applied_rules}
                />
              </article>

              {/* 潜在风味卡片 */}
              {activeTab.potentialFlavors.map((variant) => {
                const rawTraits = (variant.traits || [])
                  .map((x) => ("trait" in x && x.trait ? x.trait : (x as InterestGroupTraitRecord)))
                  .filter(Boolean);
                const vName = entityText(i18n, variant, "name", variant.key);
                return (
                  <article key={variant.key} className="v2-ig-flavor-card">
                    <div className="v2-ig-flavor-head">
                      {canNavIg ? (
                        <EntityPill
                          colorGroup={5}
                          label={vName}
                          onClick={() =>
                            navigate(
                              `/interest-group/${encodeURIComponent(activeTab.key)}/flavor/${encodeURIComponent(variant.key)}`,
                            )
                          }
                        />
                      ) : (
                        <strong>{vName}</strong>
                      )}
                      <span className="v2-tag">
                        {t("board.country.potential", "Potential")}
                      </span>
                    </div>
                    <IgPotentialTriggerNote variant={variant} byInterestGroup={byInterestGroup} />
                    <IgTraitSlotList traits={rawTraits} />
                    <dl className="v2-field-dl is-compact">
                      {variant.ideologies?.length ? (
                        <div className="v2-field-row">
                          <dt>{t("board.ideology.title", "Ideologies")}</dt>
                          <dd>{renderIdeologyPills(variant.ideologies)}</dd>
                        </div>
                      ) : null}
                      {variant.added_ideologies?.length ? (
                        <div className="v2-field-row">
                          <dt>{t("board.ideology.added", "Added")}</dt>
                          <dd>{renderIdeologyPills(variant.added_ideologies)}</dd>
                        </div>
                      ) : null}
                      {variant.removed_ideologies?.length ? (
                        <div className="v2-field-row">
                          <dt>{t("board.ideology.removed", "Removed")}</dt>
                          <dd>{renderIdeologyPills(variant.removed_ideologies)}</dd>
                        </div>
                      ) : null}
                    </dl>
                    <IgRulesDetails countryTag={country.tag} igKey={activeTab.key} rules={variant.rules} />
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

interface GroupedFlavorItem {
  id: string;
  title: string;
  groupLabel: string;
  modChange: ReturnType<typeof normalizeModChange>;
}

function groupAndSortFlavorItems(
  items: GroupedFlavorItem[],
  locale: Locale,
): Array<{ groupLabel: string; items: GroupedFlavorItem[] }> {
  const buckets = new Map<string, GroupedFlavorItem[]>();
  for (const item of items) {
    const g = item.groupLabel || (tLocale(locale, "v2.ui.76e6d302", "Other"));
    const list = buckets.get(g) || [];
    list.push(item);
    buckets.set(g, list);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => localizedCompare(a, b, locale))
    .map(([groupLabel, list]) => ({
      groupLabel,
      items: list.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })),
    }));
}

export function CountryFlavorTab({
  country,
  parties,
  journalEntries,
  journalEntryGroups,
  events,
  decisions,
  contentByCountry,
  initialSubtab,
  loading = false,
  onSubtabChange,
}: CountryFlavorTabProps) {
  const { i18n, locale, manifest, navigate, buildHref, route, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const canNavParty = isRouteSupportedBySite(manifest, "/party");
  const canNavContent = isRouteSupportedBySite(manifest, `/${initialSubtab === "event" || initialSubtab === "decision" ? initialSubtab : "journal"}`);
  const locField = isChineseLocale(locale) ? "zhHans" : "en";
  const normalizedInitialSubtab: "journal" | "event" | "decision" =
    initialSubtab === "event" || initialSubtab === "decision" ? initialSubtab : "journal";
  const [subtab, setSubtab] = useState<"journal" | "event" | "decision">(normalizedInitialSubtab);

  useEffect(() => {
    setSubtab(normalizedInitialSubtab);
  }, [country.tag, normalizedInitialSubtab]);

  const bucket = contentByCountry[country.tag] || {};
  const journalIds = useMemo(() => new Set(bucket.journals || []), [bucket.journals]);
  const eventIds = useMemo(() => new Set(bucket.events || []), [bucket.events]);
  const decisionIds = useMemo(() => new Set(bucket.decisions || []), [bucket.decisions]);

  const journalGroupLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of journalEntryGroups || []) {
      const id = String(g.id || g.key || "");
      if (!id) continue;
      const locales = g.locales as Record<string, { name?: string }> | undefined;
      const name = locales?.[locField]?.name || locales?.en?.name || id;
      map.set(id, name);
    }
    return map;
  }, [journalEntryGroups, locField]);

  const matchedPartyFlavors = useMemo(() => {
    const out: Array<{ party: PartyRecord; variantKey: string; variantName: string; partyName: string }> = [];
    const seen = new Set<string>();
    for (const party of parties) {
      const partyName = entityText(i18n, party, "name", party.key);
      for (const variant of party.name_variants || []) {
        if (!(variant.country_tags || []).includes(country.tag)) continue;
        const dedupeKey = `${party.key}:${variant.key}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        out.push({
          party,
          variantKey: variant.key,
          variantName: formatPartyVariantName(variant, i18n),
          partyName,
        });
      }
    }
    return out;
  }, [parties, country.tag, i18n]);

  const groupedJournals = useMemo(() => {
    const items: GroupedFlavorItem[] = [];
    for (const row of journalEntries) {
      const id = String(row.id || row.key || (row as { script_key?: string }).script_key || "");
      if (!id || !journalIds.has(id)) continue;
      const locales = (row as { locales?: Record<string, { name?: string }> }).locales;
      const title = locales?.[locField]?.name || locales?.en?.name || entityText(i18n, row, "name", id);
      const grpKey = String(row.group || row.group_key || "");
      const groupLabel = journalGroupLabelById.get(grpKey) || grpKey || (tLocale(locale, "v2.ui.76e6d302", "Other"));
      items.push({
        id,
        title,
        groupLabel,
        modChange: route.siteId !== "vic3" ? normalizeModChange(row, route.siteId) : null,
      });
    }
    return groupAndSortFlavorItems(items, locale);
  }, [journalEntries, journalIds, locField, i18n, journalGroupLabelById, isEn, route.siteId, locale]);

  const groupedEvents = useMemo(() => {
    const items: GroupedFlavorItem[] = [];
    for (const row of events) {
      const id = row.key || row.id || "";
      if (!id || !eventIds.has(id)) continue;
      const title =
        entityText(i18n, row, "title", "") ||
        (isEn ? row.locales?.en?.title : row.locales?.zhHans?.title) ||
        row.locales?.en?.title ||
        id;
      const ns = row.namespace || id.split(".")[0] || "";
      const gl = (row as { group_locales?: Record<string, string> }).group_locales;
      const groupLabel = gl?.[locField] || gl?.en || t(`event-group:${ns}`, ns);
      items.push({
        id,
        title,
        groupLabel,
        modChange: route.siteId !== "vic3" ? normalizeModChange(row, route.siteId) : null,
      });
    }
    return groupAndSortFlavorItems(items, locale);
  }, [events, eventIds, i18n, isEn, locField, t, route.siteId, locale]);

  const groupedDecisions = useMemo(() => {
    const items: GroupedFlavorItem[] = [];
    for (const row of decisions) {
      const id = String(row.id || row.key || (row as { script_key?: string }).script_key || "");
      if (!id || !decisionIds.has(id)) continue;
      const locales = (row as { locales?: Record<string, { name?: string }> }).locales;
      const title = locales?.[locField]?.name || locales?.en?.name || entityText(i18n, row, "name", id);
      const gl = (row as { group_locales?: Record<string, string> }).group_locales;
      const srcFile = fileBaseName(String((row as { source_file?: string }).source_file || ""));
      const groupLabel = gl?.[locField] || gl?.en || srcFile || (tLocale(locale, "v2.ui.76e6d302", "Other"));
      items.push({
        id,
        title,
        groupLabel,
        modChange: route.siteId !== "vic3" ? normalizeModChange(row, route.siteId) : null,
      });
    }
    return groupAndSortFlavorItems(items, locale);
  }, [decisions, decisionIds, locField, i18n, isEn, route.siteId, locale]);

  const tabs: Array<{ key: "journal" | "event" | "decision"; label: string; count: number }> = [
    {
      key: "journal",
      label: t("board.country.flavorContent.journals", "Journals"),
      count: bucket.journals?.length || 0,
    },
    {
      key: "event",
      label: t("board.country.flavorContent.events", "Events"),
      count: bucket.events?.length || 0,
    },
    {
      key: "decision",
      label: t("board.country.flavorContent.decisions", "Decisions"),
      count: bucket.decisions?.length || 0,
    },
  ];

  const handleSelect = (next: "journal" | "event" | "decision") => {
    setSubtab(next);
    onSubtabChange?.(next);
  };

  const activeGroups =
    subtab === "journal" ? groupedJournals : subtab === "event" ? groupedEvents : groupedDecisions;

  return (
    <div className="v2-country-tab-stack">
      {matchedPartyFlavors.length > 0 ? (
        <section className="v2-card v2-country-section">
          <div className="v2-country-section-head">
            <h3>{t("board.country.partyFlavors", "Party Flavor Names")}</h3>
            <span className="v2-muted">
              {t(
                "board.country.partyFlavorsNote",
                "Source condition explicitly references this country",
              )}
            </span>
          </div>
          <div className="v2-party-flavor-grid">
            {matchedPartyFlavors.map((item) =>
              canNavParty ? (
                <button
                  key={`${item.party.key}:${item.variantKey}`}
                  type="button"
                  className="v2-party-flavor-card v2-party-flavor-card-btn"
                  onClick={() =>
                    navigate(
                      `/party/${encodeURIComponent(item.party.key)}/flavor/${encodeURIComponent(item.variantKey)}`,
                    )
                  }
                >
                  <strong>{item.variantName}</strong>
                  <span className="v2-muted">
                    {item.partyName} · <code className="v2-mono">{item.variantKey}</code>
                  </span>
                </button>
              ) : (
                <div key={`${item.party.key}:${item.variantKey}`} className="v2-party-flavor-card">
                  <strong>{item.variantName}</strong>
                  <span className="v2-muted">
                    {item.partyName} · <code className="v2-mono">{item.variantKey}</code>
                  </span>
                </div>
              ),
            )}
          </div>
        </section>
      ) : null}

      <section className="v2-card v2-country-section">
        <div className="v2-country-section-head">
          <h3>{t("board.country.tabs.flavor", "Flavor Content")}</h3>
        </div>

        <div
          className="v2-flavor-subtabs"
          role="tablist"
          aria-label={t("board.country.flavorTabs", "Flavor Categories")}
        >
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={subtab === tab.key}
              className={`v2-flavor-subtab-btn ${subtab === tab.key ? "is-active" : ""}`}
              onClick={() => handleSelect(tab.key)}
            >
              <span>{tab.label}</span>
              <span className="v2-muted v2-num">{formatNumber(tab.count, locale, 0)}</span>
            </button>
          ))}
        </div>

        {loading && activeGroups.length === 0 ? (
          <p className="v2-muted v2-compact-empty">
            {tLocale(locale, "v2.ui.332b3d22", "Loading flavor entries…")}
          </p>
        ) : activeGroups.length === 0 ? (
          <p className="v2-muted v2-compact-empty">
            {t("board.country.flavorContent.empty", "No matching flavor entries.")}
          </p>
        ) : (
          <div className="v2-flavor-group-stack">
            {activeGroups.map((group) => (
              <div key={group.groupLabel} className="v2-flavor-group-block">
                <div className="v2-flavor-group-head">
                  <h4>{group.groupLabel}</h4>
                  <span className="v2-muted v2-num">{formatNumber(group.items.length, locale, 0)}</span>
                </div>
                <div className="v2-flavor-content-list">
                  {group.items.map((item) => {
                    const targetRoute = `/${subtab}/${encodeURIComponent(item.id)}`;
                    const rowInner = (
                      <>
                        <strong>{item.title}</strong>
                        <span className="v2-flavor-content-meta">
                          <code className="v2-mono">{item.id}</code>
                          {item.modChange ? (
                            <span
                              className={`v2-tag ${
                                item.modChange.kind === "added" ? "is-positive" : "is-accent"
                              }`}
                            >
                              {item.modChange.source}{" "}
                              {item.modChange.kind === "added"
                                ? tLocale(locale, "board.company.diffAdded", "Added")
                                : tLocale(locale, "v2.ui.064b1dc6", "Adjusted")}
                            </span>
                          ) : null}
                        </span>
                      </>
                    );
                    if (canNavContent && isRouteSupportedBySite(manifest, `/${subtab}`)) {
                      return (
                        <a
                          key={item.id}
                          href={buildHref(targetRoute)}
                          className="v2-flavor-content-row"
                          style={{ textDecoration: "none", color: "inherit", cursor: "pointer" }}
                          onClick={(e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                            e.preventDefault();
                            navigate(targetRoute);
                          }}
                        >
                          {rowInner}
                        </a>
                      );
                    }
                    return (
                      <div key={item.id} className="v2-flavor-content-row">
                        {rowInner}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function CountryCharactersTab({
  country,
  characters,
  characterRefs,
  characterPortraits,
  loading = false,
}: CountryCharactersTabProps) {
  const { i18n, locale, manifest, navigate, buildHref, route, t } = useApp();
  const canNavCharacter = isRouteSupportedBySite(manifest, "/character");

  const byChar = useMemo(() => {
    const map = new Map<string, CharacterRecord>();
    for (const ch of characters) {
      if (ch?.key) map.set(ch.key, ch);
    }
    return map;
  }, [characters]);

  const bucket = useMemo(() => {
    const fromRefs = characterRefs?.byCountry?.[country.tag];
    if (fromRefs) {
      return {
        starting: (fromRefs.starting || []).map((k) => byChar.get(k)).filter((x): x is CharacterRecord => Boolean(x)),
        template: (fromRefs.template || []).map((k) => byChar.get(k)).filter((x): x is CharacterRecord => Boolean(x)),
        event: (fromRefs.event || []).map((k) => byChar.get(k)).filter((x): x is CharacterRecord => Boolean(x)),
      };
    }
    const starting: CharacterRecord[] = [];
    const template: CharacterRecord[] = [];
    const event: CharacterRecord[] = [];
    for (const ch of characters) {
      const tags = ch.country_tags || [];
      const startTags = ch.starting_country_tags || [];
      if (startTags.includes(country.tag)) starting.push(ch);
      else if (tags.includes(country.tag)) {
        if (ch.primary_appearance === "event") event.push(ch);
        else template.push(ch);
      }
    }
    return { starting, template, event };
  }, [characterRefs, country.tag, byChar, characters]);

  const groups: Array<{ key: string; label: string; rows: CharacterRecord[] }> = [
    {
      key: "starting",
      label: t("board.character.appearance.starting", "Present at 1836 Start"),
      rows: bucket.starting,
    },
    {
      key: "template",
      label: t("board.character.appearance.template", "Historical Templates"),
      rows: bucket.template,
    },
    {
      key: "event",
      label: t("board.character.appearance.eventInline", "Event / Journal Generated"),
      rows: bucket.event,
    },
  ].filter((g) => g.rows.length > 0);

  const total = groups.reduce((acc, g) => acc + g.rows.length, 0);

  return (
    <section className="v2-card v2-country-section">
      <div className="v2-country-section-head">
        <h3>
          {t("board.country.tabs.characters", "Characters")}{" "}
          <span className="v2-muted v2-num">({formatNumber(total, locale, 0)})</span>
        </h3>
      </div>

      {loading && total === 0 ? (
        <p className="v2-muted v2-compact-empty">
          {tLocale(locale, "v2.ui.e576caab", "Loading historical characters…")}
        </p>
      ) : total === 0 ? (
        <p className="v2-muted v2-compact-empty">
          {t(
            "board.country.charactersEmpty",
            "No historical character templates or event characters recorded for this country.",
          )}
        </p>
      ) : (
        <div className="v2-char-groups">
          {groups.map((g) => (
            <details key={g.key} className="v2-char-group" open>
              <summary className="v2-char-group-summary">
                <span>{g.label}</span>
                <strong className="v2-num">{formatNumber(g.rows.length, locale, 0)}</strong>
              </summary>
              <div className="v2-char-chip-grid">
                {g.rows.map((ch) => {
                  const name = entityText(i18n, ch, "name", ch.key);
                  const portrait = characterPortraitUrl(ch, characterPortraits, route.siteId);
                  const roleLabel = ch.primary_role
                    ? t(`enum.characterRole.${ch.primary_role}`, ch.primary_role)
                    : "";
                  const windowParts = [ch.earliest_usage_date, ch.latest_usage_date].filter(Boolean);
                  const timeText = windowParts.length > 0 ? windowParts.join(" – ") : ch.birth_date || "";
                  const targetPath = `/character/${encodeURIComponent(ch.key)}`;
                  const inner = (
                    <>
                      <div className="v2-char-avatar">
                        {portrait ? (
                          <img
                            src={portrait}
                            alt=""
                            loading="lazy"
                            onError={(e) => {
                              if (e.currentTarget.dataset.fb !== "1") {
                                e.currentTarget.dataset.fb = "1";
                                e.currentTarget.className = "is-fallback";
                                e.currentTarget.src = "/assets/character-roles/default-portrait.webp";
                              } else {
                                e.currentTarget.style.display = "none";
                              }
                            }}
                          />
                        ) : (
                          <img
                            src="/assets/character-roles/default-portrait.webp"
                            alt=""
                            loading="lazy"
                            className="is-fallback"
                          />
                        )}
                      </div>
                      <div className="v2-char-copy">
                        <strong>{name}</strong>
                        <small className="v2-muted v2-num">
                          {[roleLabel, timeText].filter(Boolean).join(" · ") || ch.key}
                        </small>
                      </div>
                    </>
                  );
                  if (canNavCharacter && byChar.has(ch.key)) {
                    return (
                      <a
                        key={ch.key}
                        href={buildHref(targetPath)}
                        className="v2-char-mini-chip"
                        style={{ textDecoration: "none", color: "inherit", cursor: "pointer" }}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                          e.preventDefault();
                          navigate(targetPath);
                        }}
                      >
                        {inner}
                      </a>
                    );
                  }
                  return (
                    <div key={ch.key} className="v2-char-mini-chip">
                      {inner}
                    </div>
                  );
                })}
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
