import { isChineseLocale } from "@/core/locales-config";
import type React from "react";
import { useEffect, useMemo, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { IgTraitSlots } from "@/components/IgTraitSlots";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard, type ScriptSectionInput } from "@/components/PdxScriptCard";
import { useApp } from "@/core/app-context";
import {
  getCountryDisplayName,
  interestGroupIconUrl,
  sortIgTraitsForCountry,
} from "@/core/domain/country-engine";
import {
  IG_DEVOUT_RELIGION_GROUPS,
  IG_DEVOUT_RELIGION_PARENT_GROUPS,
  INTEREST_GROUP_BOARD_ORDER,
  buildIgRuleEffectScriptRaw,
  buildInterestGroupVariants,
  cleanGameDescriptionText,
  formatGameSourcePath,
  getDevoutReligionIconUrl,
  getDevoutReligionLabel,
  getInterestGroupPalette,
  normalizeMultiBlockTriggerRaw,
  partitionPopAttractionEntries,
  resolveIdeologyIconUrl,
  resolveIgFlavorIdeologies,
  type ResolvedIgIdeologyRef,
  type ResolvedIgVariant,
} from "@/core/domain/politics-engine";
import { entityText, formatNumber, tLocale } from "@/core/i18n";
import { isRouteSupportedBySite, normalizeModChange, siteDisplayTitle } from "@/core/site-manifest";
import type {
  InterestGroupPopAttractionEntry,
  InterestGroupRecord,
} from "@/core/types";
import "@/styles/country.css";
import "@/styles/culture-religion.css";
import "@/styles/politics.css";

const COUNTRY_PREVIEW_LIMIT = 24;

function parseInterestGroupRoute(routePath: string): {
  groupKey: string;
  flavorKey: string;
} {
  const parts = routePath
    .replace(/^\/+|\/+$/g, "")
    .split("/")
    .map((p) => {
      try {
        return decodeURIComponent(p);
      } catch {
        return p;
      }
    });
  if (parts[0] !== "interest-group" || !parts[1]) {
    return { groupKey: "", flavorKey: "" };
  }
  if (parts[2] === "flavor" && parts[3]) {
    return { groupKey: parts[1], flavorKey: parts.slice(3).join("/") };
  }
  return { groupKey: parts[1], flavorKey: "" };
}

export function InterestGroupBoardPage() {
  const { route, manifest, locale, dataset, i18n, ensureChunks, navigate, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const parsed = useMemo(() => parseInterestGroupRoute(route.routePath), [route.routePath]);

  const onSpaLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, targetPath: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(targetPath);
  };

  const [loading, setLoading] = useState(true);
  const [expandCountries, setExpandCountries] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const chunks = ["ideology", "country", "region", "law", "religion"];
    if (dataset?.index?.chunks?.event) chunks.push("event");
    if (dataset?.index?.chunks?.content) chunks.push("content");
    ensureChunks(chunks)
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks, route.siteId, route.versionParam, dataset?.index]);

  const interestGroups = dataset?.interestGroups ?? [];
  const interestGroupTraits = dataset?.interestGroupTraits ?? [];
  const ideologies = dataset?.ideologies ?? [];
  const countries = dataset?.countries ?? [];
  const stateRegions = dataset?.stateRegions ?? [];
  const geographicRegions = dataset?.geographicRegions ?? [];
  const laws = dataset?.laws ?? [];
  const events = dataset?.events ?? [];

  const byInterestGroup = useMemo(
    () => new Map(interestGroups.map((ig) => [ig.key, ig])),
    [interestGroups],
  );
  const byIgTrait = useMemo(
    () => new Map(interestGroupTraits.map((tr) => [tr.key, tr])),
    [interestGroupTraits],
  );
  const byIdeology = useMemo(() => new Map(ideologies.map((id) => [id.key, id])), [ideologies]);
  const byTag = useMemo(() => new Map(countries.map((c) => [c.tag, c])), [countries]);
  const byStateRegion = useMemo(() => new Map(stateRegions.map((s) => [s.key, s])), [stateRegions]);
  const byGeoRegion = useMemo(
    () => new Map(geographicRegions.map((g) => [g.key, g])),
    [geographicRegions],
  );
  const byLaw = useMemo(() => new Map(laws.map((l) => [l.key, l])), [laws]);
  const byEvent = useMemo(
    () => new Map(events.filter((e) => e.key || e.id).map((e) => [String(e.key || e.id), e])),
    [events],
  );

  const orderedGroups = useMemo(() => {
    const out: InterestGroupRecord[] = [];
    for (const key of INTEREST_GROUP_BOARD_ORDER) {
      const found = byInterestGroup.get(key);
      if (found) out.push(found);
    }
    for (const ig of interestGroups) {
      if (!INTEREST_GROUP_BOARD_ORDER.includes(ig.key)) out.push(ig);
    }
    return out;
  }, [interestGroups, byInterestGroup]);

  const selectedGroup = parsed.groupKey ? byInterestGroup.get(parsed.groupKey) || null : null;

  const boardVariantCounts = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;
    if (selectedGroup) return { map, total };
    for (const group of orderedGroups) {
      const cnt = buildInterestGroupVariants(group, {
        countries,
        byTag,
        byGeoRegion,
        i18n,
        siteId: route.siteId,
      }).length;
      map.set(group.key, cnt);
      total += cnt;
    }
    return { map, total };
  }, [selectedGroup, orderedGroups, countries, byTag, byGeoRegion, i18n, route.siteId]);

  const variants = useMemo(() => {
    if (!selectedGroup) return [];
    return buildInterestGroupVariants(selectedGroup, {
      countries,
      byTag,
      byGeoRegion,
      i18n,
      siteId: route.siteId,
    });
  }, [selectedGroup, countries, byTag, byGeoRegion, i18n, route.siteId]);

  const selectedFlavor = useMemo(() => {
    if (!parsed.flavorKey || variants.length === 0) return null;
    return (
      variants.find((v) => v.key === parsed.flavorKey) ||
      variants.find((v) => v.key.startsWith(`${parsed.flavorKey}:`)) ||
      null
    );
  }, [parsed.flavorKey, variants]);

  useEffect(() => {
    setExpandCountries(false);
  }, [parsed.groupKey, parsed.flavorKey]);

  // Dynamic browser tab title
  useEffect(() => {
    const siteName = siteDisplayTitle(manifest, locale);
    const boardLabel = t("nav.interestGroup", "Interest Groups");
    if (selectedGroup && selectedFlavor) {
      document.title = `${selectedFlavor.name} - ${entityText(i18n, selectedGroup, "name", selectedGroup.key)} - ${siteName}`;
    } else if (selectedGroup) {
      document.title = `${entityText(i18n, selectedGroup, "name", selectedGroup.key)} - ${boardLabel} - ${siteName}`;
    } else {
      document.title = `${boardLabel} - ${siteName}`;
    }
  }, [manifest, locale, isEn, t, i18n, selectedGroup, selectedFlavor]);

  const textLookup = useMemo(
    () => ({ byInterestGroup, byIdeology, byLaw }),
    [byInterestGroup, byIdeology, byLaw],
  );

  const canNavCountry = isRouteSupportedBySite(manifest, "/country");
  const canNavIdeology = isRouteSupportedBySite(manifest, "/ideology");
  const canNavReligion = isRouteSupportedBySite(manifest, "/religion");

  const countryNameCtx = useMemo(
    () => ({ i18n, byTag, byStateRegion, byGeographicRegion: byGeoRegion, byLaw }),
    [i18n, byTag, byStateRegion, byGeoRegion, byLaw],
  );

  const renderCountryPills = (tags: string[]) => {
    if (!tags || tags.length === 0) {
      return (
        <span className="v2-muted" style={{ fontSize: "var(--text-sm)" }}>
          {t("interestGroup.noStartingCountries", "No starting countries")}
        </span>
      );
    }
    const visible =
      tags.length > COUNTRY_PREVIEW_LIMIT && !expandCountries
        ? tags.slice(0, COUNTRY_PREVIEW_LIMIT)
        : tags;
    return (
      <div className="v2-ig-country-block">
        <div className="v2-pill-flow">
          {visible.map((tag) => {
            const c = byTag.get(tag);
            const label = c
              ? getCountryDisplayName(c, countryNameCtx).displayName || entityText(i18n, c, "name", tag)
              : tag;
            return (
              <EntityPill
                key={tag}
                colorGroup={1}
                tagPrefix={tag}
                label={label}
                interactive={canNavCountry}
                href={canNavCountry ? buildHref(`/country/${encodeURIComponent(tag)}`) : undefined}
                onClick={canNavCountry ? () => navigate(`/country/${encodeURIComponent(tag)}`) : undefined}
              />
            );
          })}
        </div>
        {tags.length > COUNTRY_PREVIEW_LIMIT ? (
          <button
            type="button"
            className="v2-expand-toggle-btn"
            style={{ marginTop: 8 }}
            onClick={() => setExpandCountries((v) => !v)}
          >
            <LucideIcon name={expandCountries ? "chevron-up" : "chevron-down"} size={13} />
            <span>
              {expandCountries
                ? tLocale(locale, "v2.ui.57860bb0", "Collapse")
                : tLocale(locale, "v2.ui.632445de", "Show all {v0} countries", { v0: tags.length })}
            </span>
          </button>
        ) : null}
      </div>
    );
  };

  const renderIdeologyPills = (list: ResolvedIgIdeologyRef[], extraClass = "") => {
    if (!list || list.length === 0) return null;
    return (
      <div className="v2-pill-flow">
        {list.map((ref) => {
          const base = byIdeology.get(ref.key);
          const label = entityText(i18n, base || ref, "name", ref.key);
          const icon = resolveIdeologyIconUrl(base?.icon || ref.icon, route.siteId);
          return (
            <EntityPill
              key={ref.key}
              colorGroup={9}
              iconSrc={icon}
              label={label}
              className={extraClass}
              interactive={canNavIdeology}
              href={canNavIdeology ? buildHref(`/ideology/${encodeURIComponent(ref.key)}`) : undefined}
              onClick={
                canNavIdeology ? () => navigate(`/ideology/${encodeURIComponent(ref.key)}`) : undefined
              }
            />
          );
        })}
      </div>
    );
  };

  const renderPopAttractionSection = (
    entries: InterestGroupPopAttractionEntry[] | undefined,
    defaultOpen = false,
  ) => {
    const { baseItems, conditionalItems } = partitionPopAttractionEntries(entries, i18n);
    const totalCount = baseItems.length + conditionalItems.length;
    const sep = t("ui.listSeparator", ", ");
    const colon = t("ui.colon", ": ");

    const formatConditionLines = (entry: InterestGroupPopAttractionEntry): string[] => {
      const lines: string[] = [];
      const addNamed = (
        items: Array<{ key: string; negated?: boolean; loc?: Record<string, string | undefined> }> | undefined,
        posLabel: string,
        negLabel: string,
      ) => {
        const pos = (items || [])
          .filter((x) => !x.negated)
          .map((x) =>
            cleanGameDescriptionText(
              entityText(i18n, x, "name", x.key).replace(/@[A-Za-z0-9_]+!/g, ""),
              i18n,
            ),
          )
          .filter(Boolean);
        const neg = (items || [])
          .filter((x) => x.negated)
          .map((x) =>
            cleanGameDescriptionText(
              entityText(i18n, x, "name", x.key).replace(/@[A-Za-z0-9_]+!/g, ""),
              i18n,
            ),
          )
          .filter(Boolean);
        if (pos.length) lines.push(`${posLabel}${colon}${pos.join(sep)}`);
        if (neg.length) lines.push(`${negLabel}${colon}${neg.join(sep)}`);
      };
      addNamed(
        entry.pop_types,
        t("interestGroup.conditionPopulation", "Pop"),
        t("interestGroup.conditionNotPopulation", "Not pop"),
      );
      addNamed(
        entry.employment_building_groups,
        t("interestGroup.conditionEmployment", "Employed in"),
        t("interestGroup.conditionNotEmployment", "Not employed in"),
      );
      const summary = entityText(i18n, entry, "conditionSummary", "");
      if (summary) lines.push(summary);
      if (entry.is_otherwise) lines.push(t("interestGroup.otherwise", "Otherwise"));
      if (lines.length === 0) {
        lines.push(t("interestGroup.noExtraConditions", "No extra conditions"));
      }
      return lines;
    };

    const conditionalSections: ScriptSectionInput[] = conditionalItems
      .filter((item) => Boolean(item.normalizedRaw))
      .map((item) => {
        const otherwiseSuffix = item.isOtherwise
          ? tLocale(locale, "v2.ui.3f58b319", " (Otherwise)")
          : "";
        return {
          key: item.key,
          title: `${item.groupLabel} · ${item.valueLabel}${otherwiseSuffix}`,
          raw: item.normalizedRaw,
          scope: "pop",
          mode: "trigger" as const,
        };
      });

    const fallbackConditionalItems = conditionalItems.filter((item) => !item.normalizedRaw);
    const hasBothZones = baseItems.length > 0 && conditionalItems.length > 0;

    return (
      <details className="v2-pol-disclosure" open={defaultOpen || undefined}>
        <summary className="v2-pol-disclosure-summary">
          <span className="v2-pol-disclosure-title">
            <LucideIcon name="users" size={16} />
            <span>{t("interestGroup.populationAttraction", "Pop Attraction")}</span>
            <span className="v2-tag v2-num">{totalCount}</span>
          </span>
          <span className="v2-pol-disclosure-right">
            <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
              {t("interestGroup.populationAttractionHint", "Expand attraction modifiers")}
            </span>
            <LucideIcon name="chevron-down" size={15} className="v2-pol-disclosure-caret" />
          </span>
        </summary>
        <div className="v2-pol-disclosure-body v2-ig-pop-body">
          {totalCount === 0 ? (
            <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
              {t("interestGroup.noPopulationAttraction", "No pop attraction entries.")}
            </p>
          ) : (
            <>
              {baseItems.length > 0 ? (
                <div className="v2-ig-pop-zone">
                  {hasBothZones ? (
                    <div className="v2-ig-pop-subhead">
                      <span>{tLocale(locale, "v2.ui.09da37c6", "Base Pop Weights")}</span>
                      <span className="v2-ig-flavor-row-cnt v2-num">{baseItems.length}</span>
                    </div>
                  ) : null}
                  <div className="v2-ig-pop-base-grid">
                    {baseItems.map((item) => (
                      <div key={item.key} className="v2-ig-pop-base-item">
                        <div className="v2-ig-pop-base-who">
                          {item.popKey ? (
                            <EntityPill
                              label={item.label}
                              colorGroup={10}
                              iconSrc={`/assets/pops/${item.popKey}.webp`}
                              interactive={false}
                            />
                          ) : (
                            <span className="v2-ig-pop-generic-label">{item.label}</span>
                          )}
                        </div>
                        <strong className="v2-ig-pop-base-val v2-num">
                          {item.values.join(" + ")}
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {conditionalItems.length > 0 ? (
                <div className="v2-ig-pop-zone v2-ig-pop-cond-card">
                  {hasBothZones ? (
                    <div className="v2-ig-pop-subhead">
                      <span>{tLocale(locale, "v2.ui.cd828fbf", "Conditional Attraction")}</span>
                      <span className="v2-ig-flavor-row-cnt v2-num">{conditionalItems.length}</span>
                    </div>
                  ) : null}
                  {conditionalSections.length > 0 ? (
                    <PdxScriptCard
                      scope="pop"
                      inline
                      sections={conditionalSections}
                    />
                  ) : null}
                  {fallbackConditionalItems.length > 0 ? (
                    <ul className="v2-ig-pop-list">
                      {fallbackConditionalItems.map((item) => (
                        <li
                          key={item.key}
                          className={`v2-ig-pop-item ${item.isOtherwise ? "is-otherwise" : ""}`}
                        >
                          <strong className="v2-num">
                            {item.groupLabel} · {item.valueLabel}
                          </strong>
                          <div className="v2-ig-pop-cond">
                            {formatConditionLines(item.entry).map((line, lIdx) => (
                              <span key={lIdx}>{line}</span>
                            ))}
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </div>
      </details>
    );
  };

  const renderPotentialTriggerNote = (flavor: ResolvedIgVariant) => {
    const contentKind =
      flavor.triggerContentKind || (flavor.triggerEventIds.length > 0 ? "event" : "");
    const contentId = flavor.triggerContentId || flavor.triggerEventIds[0] || "";
    const sourceGroupKey = flavor.triggerInterestGroupKey;
    if (!contentKind || !contentId) return null;

    const ev = contentKind === "event" ? byEvent.get(contentId) : undefined;
    const contentLabel =
      flavor.triggerContentTitle ||
      flavor.triggerEventTitle ||
      (isEn ? ev?.locales?.en?.title : ev?.locales?.zhHans?.title) ||
      ev?.locales?.en?.title ||
      contentId;

    const srcGroup = sourceGroupKey ? byInterestGroup.get(sourceGroupKey) : null;
    const srcFlavor =
      flavor.triggerInterestGroupFlavorKey && srcGroup
        ? variants.find((v) => v.key === flavor.triggerInterestGroupFlavorKey)
        : null;
    const sourceLabel = srcFlavor?.name || (srcGroup ? entityText(i18n, srcGroup, "name", sourceGroupKey) : sourceGroupKey);
    const sourceRoute = flavor.triggerInterestGroupFlavorKey
      ? `/interest-group/${encodeURIComponent(sourceGroupKey)}/flavor/${encodeURIComponent(flavor.triggerInterestGroupFlavorKey)}`
      : sourceGroupKey
        ? `/interest-group/${encodeURIComponent(sourceGroupKey)}`
        : "";

    const kindLabel =
      contentKind === "journal"
        ? tLocale(locale, "v2.ui.3a18ee50", "journal entry")
        : contentKind === "decision"
          ? tLocale(locale, "v2.ui.1e567d25", "decision")
          : tLocale(locale, "v2.ui.eecb4d7e", "event");

    const extraSources = (flavor.triggerContentSources || []).filter(
      (s) => s?.content_id && s.content_id !== contentId,
    );

    const renderContentLink = (kind: string, id: string, label: string) => {
      const prefix = kind === "journal" ? "/journal" : kind === "decision" ? "/decision" : "/event";
      const path = `${prefix}/${encodeURIComponent(id)}`;
      if (!isRouteSupportedBySite(manifest, prefix)) {
        return <strong>{label}</strong>;
      }
      return (
        <a href={buildHref(path)} onClick={(e) => onSpaLinkClick(e, path)}>
          <strong>{label}</strong>
        </a>
      );
    };

    return (
      <div className="v2-ig-potential-banner">
        <LucideIcon name="sparkles" size={16} />
        <div>
          {isEn ? (
            <>
              Triggered by {kindLabel} {renderContentLink(contentKind, contentId, contentLabel)}
              {sourceLabel && sourceRoute ? (
                <>
                  ; transforms{" "}
                  <a
                    href={buildHref(sourceRoute)}
                    onClick={(e) => onSpaLinkClick(e, sourceRoute)}
                  >
                    {sourceLabel}
                  </a>{" "}
                  into this flavor.
                </>
              ) : (
                "."
              )}
            </>
          ) : (
            <>
              由{kindLabel}「{renderContentLink(contentKind, contentId, contentLabel)}」触发
              {sourceLabel && sourceRoute ? (
                <>
                  ，
                  <a
                    href={buildHref(sourceRoute)}
                    onClick={(e) => onSpaLinkClick(e, sourceRoute)}
                  >
                    {sourceLabel}
                  </a>{" "}
                  将转变为该风味。
                </>
              ) : (
                "。"
              )}
            </>
          )}
          {extraSources.length > 0 ? (
            <span className="v2-muted" style={{ marginLeft: 6 }}>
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
            </span>
          ) : null}
        </div>
      </div>
    );
  };

  if (loading && interestGroups.length === 0) {
    return (
      <div className="v2-card">
        <p className="v2-muted" style={{ margin: 0 }}>
          {tLocale(locale, "v2.ui.9d03ac20", "Loading interest groups…")}
        </p>
      </div>
    );
  }

  // =========================================================================
  // VIEW C: INTEREST GROUP FLAVOR SUBPAGE
  // =========================================================================
  if (selectedGroup && selectedFlavor) {
    const palette = getInterestGroupPalette(selectedGroup);
    const groupName = entityText(i18n, selectedGroup, "name", selectedGroup.key);
    const groupDesc = cleanGameDescriptionText(
      entityText(i18n, selectedGroup, "description", ""),
      i18n,
      textLookup,
    );
    const icon = interestGroupIconUrl(selectedGroup.texture || selectedGroup.icon);
    const flavorIdeologies = resolveIgFlavorIdeologies(selectedGroup, selectedFlavor);
    const charIdeologies: ResolvedIgIdeologyRef[] = (selectedGroup.character_ideologies || []).map(
      (item) => (typeof item === "string" ? { key: item } : { key: item.key, icon: item.icon, loc: item.loc }),
    );
    const flavorRules = selectedFlavor.rules || [];
    const flavorSourceFiles = [
      ...new Set(
        flavorRules
          .map((r) => formatGameSourcePath(r?.source_file))
          .filter(Boolean),
      ),
    ];
    const displayCountries =
      selectedFlavor.countries.length > 0 ? selectedFlavor.countries : selectedFlavor.countryTags;

    return (
      <section
        className="v2-pol-shell v2-ig-detail-shell"
        style={
          {
            "--ig-color": palette.standard,
            "--ig-bg": palette.background,
            "--ig-text": palette.text,
          } as React.CSSProperties
        }
      >
        <div className="v2-pol-topbar">
          <button
            type="button"
            className="v2-btn is-sm"
            onClick={() => navigate(`/interest-group/${encodeURIComponent(selectedGroup.key)}`)}
          >
            <LucideIcon name="arrow-left" size={14} />
            <span>{tLocale(locale, "v2.ui.f63d46ff", "Back to {v0}", { v0: groupName })}</span>
          </button>
          <nav className="v2-pol-crumbs" aria-label="breadcrumb">
            <a
              href={buildHref("/interest-group")}
              onClick={(e) => onSpaLinkClick(e, "/interest-group")}
            >
              {t("nav.interestGroup", "Interest Groups")}
            </a>
            <span aria-hidden="true">/</span>
            <a
              href={buildHref(`/interest-group/${encodeURIComponent(selectedGroup.key)}`)}
              onClick={(e) => onSpaLinkClick(e, `/interest-group/${encodeURIComponent(selectedGroup.key)}`)}
            >
              {groupName}
            </a>
            <span aria-hidden="true">/</span>
            <span>{selectedFlavor.name}</span>
          </nav>
        </div>

        <header className="v2-ig-hero">
          {icon ? <img className="v2-ig-hero-watermark" src={icon} alt="" aria-hidden="true" /> : null}
          {icon ? <img className="v2-ig-hero-icon" src={icon} alt="" /> : null}
          <div className="v2-ig-hero-body">
            <h1>
              <span>{selectedFlavor.name}</span>
              <span className="v2-ig-hero-parent">
                （
                <a
                  href={buildHref(`/interest-group/${encodeURIComponent(selectedGroup.key)}`)}
                  onClick={(e) => onSpaLinkClick(e, `/interest-group/${encodeURIComponent(selectedGroup.key)}`)}
                >
                  {groupName}
                </a>
                ）
              </span>
            </h1>
            <div className="v2-ig-hero-meta">
              <code className="v2-mono">{selectedFlavor.key}</code>
              {selectedFlavor.religion ? (
                <EntityPill
                  colorGroup={10}
                  iconSrc={getDevoutReligionIconUrl(selectedFlavor.religion)}
                  label={getDevoutReligionLabel(selectedFlavor.religion, i18n)}
                  interactive={canNavReligion}
                  href={
                    canNavReligion
                      ? buildHref(`/religion/${encodeURIComponent(selectedFlavor.religion)}`)
                      : undefined
                  }
                  onClick={
                    canNavReligion
                      ? () => navigate(`/religion/${encodeURIComponent(selectedFlavor.religion)}`)
                      : undefined
                  }
                />
              ) : null}
              {selectedFlavor.isPotential ? (
                <span className="v2-tag">
                  {t("interestGroup.laterAvailable", "Post-start / Potential")}
                </span>
              ) : null}
              {flavorSourceFiles.slice(0, 2).map((srcPath) => (
                <code key={srcPath} className="v2-mono v2-ig-source-code" title={srcPath}>
                  {srcPath}
                </code>
              ))}
              {flavorSourceFiles.length > 2 ? (
                <span className="v2-muted v2-num" style={{ fontSize: "var(--text-xs)" }}>
                  +{flavorSourceFiles.length - 2} {tLocale(locale, "v2.ui.2b513abc", "files")}
                </span>
              ) : null}
            </div>
            {groupDesc ? <p className="v2-ig-hero-desc">{groupDesc}</p> : null}
          </div>
        </header>

        {renderPotentialTriggerNote(selectedFlavor)}

        <section className="v2-card v2-pol-section">
          <div className="v2-pol-section-head">
            <h2>{t("interestGroup.traits", "Traits")}</h2>
            <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
              {tLocale(locale, "v2.ui.21c54c63", "Ordered by Approval: Unhappy → Happy → Loyal")}
            </span>
          </div>
          <IgTraitSlots traits={selectedFlavor.traits} byIgTrait={byIgTrait} />
        </section>

        <section className="v2-card v2-pol-section">
          <div className="v2-pol-section-head">
            <h2>{t("interestGroup.applicableCountries", "Applicable Countries")}</h2>
            <span className="v2-tag v2-num">{formatNumber(displayCountries.length, locale, 0)}</span>
          </div>
          {renderCountryPills(displayCountries)}
        </section>

        <section className="v2-card v2-pol-section">
          <div className="v2-pol-section-head">
            <h2>{t("interestGroup.ideologies", "Ideologies")}</h2>
          </div>
          <div className="v2-ig-ideology-groups">
            {flavorIdeologies.length > 0 ? renderIdeologyPills(flavorIdeologies) : null}
            {charIdeologies.length > 0 ? (
              <div className="v2-ig-sub-row">
                <span className="v2-muted">{t("interestGroup.characterIdeologies", "Character Ideologies")}</span>
                {renderIdeologyPills(charIdeologies)}
              </div>
            ) : null}
            {selectedFlavor.addedIdeologies.length > 0 ? (
              <div className="v2-ig-sub-row">
                <span className="v2-tag is-positive">{t("board.ideology.added", "Added")}</span>
                {renderIdeologyPills(selectedFlavor.addedIdeologies)}
              </div>
            ) : null}
            {selectedFlavor.removedIdeologies.length > 0 ? (
              <div className="v2-ig-sub-row">
                <span className="v2-tag is-negative">{t("board.ideology.removed", "Removed")}</span>
                {renderIdeologyPills(selectedFlavor.removedIdeologies)}
              </div>
            ) : null}
          </div>
        </section>

        {flavorRules.length > 0 ? (
          <section className="v2-card v2-pol-section">
            <div className="v2-pol-section-head">
              <h2>
                {tLocale(locale, "v2.ui.11bbba9a", "Origin, Effects & Trigger Rules")}
              </h2>
              <span className="v2-tag v2-num">{flavorRules.length}</span>
            </div>
            <div className="v2-ig-rule-branch-list">
              {flavorRules.map((rule, idx) => {
                const srcPath = formatGameSourcePath(rule.source_file);
                const srcWithLine =
                  srcPath && rule.source_line ? `${srcPath}:${rule.source_line}` : srcPath;
                const rawCond = String(rule.condition_raw || rule.trigger_raw || "").trim();
                const isElse = rawCond.toLowerCase() === "else";
                const normalizedCond = isElse ? "" : normalizeMultiBlockTriggerRaw(rawCond);
                const isHistoryFile = /^common\/history\//i.test(srcPath);

                const rNames = Array.isArray(rule.names) ? rule.names : [];
                const rTraits = Array.isArray(rule.traits) ? rule.traits : [];
                const rAdded = Array.isArray(rule.added_ideologies) ? rule.added_ideologies : [];
                const rRemoved = Array.isArray(rule.removed_ideologies) ? rule.removed_ideologies : [];

                const roleTags: string[] = [];
                if (rNames.length > 0) roleTags.push(tLocale(locale, "v2.ui.c3115818", "Flavor Name"));
                if (rAdded.length > 0 || rRemoved.length > 0) roleTags.push(tLocale(locale, "nav.ideology", "Ideologies"));
                if (rTraits.length > 0) roleTags.push(tLocale(locale, "interestGroup.traits", "Traits"));

                const effectRaw = buildIgRuleEffectScriptRaw(selectedGroup.key, rule);
                const cardSections: ScriptSectionInput[] = [];
                if (normalizedCond) {
                  cardSections.push({
                    key: `ig-flavor-cond-${idx}`,
                    title: t("board.law.conditionScript", "Trigger"),
                    raw: normalizedCond,
                    scope: "country",
                    mode: "trigger",
                  });
                }
                if (effectRaw) {
                  cardSections.push({
                    key: `ig-flavor-eff-${idx}`,
                    title: tLocale(locale, "v2.ui.9097375b", "Effects"),
                    raw: effectRaw,
                    scope: "country",
                    mode: "effect",
                  });
                }

                return (
                  <article key={`flavor-rule-${idx}`} className="v2-ig-rule-branch">
                    <header className="v2-ig-rule-branch-head">
                      <span className="v2-party-branch-index v2-num">{idx + 1}</span>
                      <h3>
                        {roleTags.length > 0
                          ? roleTags.join(tLocale(locale, "v2.ui.45e12b70", " · "))
                          : tLocale(locale, "v2.ui.13fb57eb", "Rule {v0}", { v0: idx + 1 })}
                      </h3>
                      {srcWithLine ? (
                        <code className="v2-party-source-tag v2-mono" title={srcWithLine}>
                          {srcWithLine}
                        </code>
                      ) : null}
                    </header>

                    {!normalizedCond ? (
                      <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                        {isElse
                          ? tLocale(locale, "v2.ui.ad060736", "Fallback branch (else): applies when preceding conditions are not met.")
                          : isHistoryFile
                            ? tLocale(locale, "v2.ui.0fa7aa5d", "Assigned directly in the country's 1836 history script with no extra trigger conditions.")
                            : tLocale(locale, "v2.ui.f514273f", "No additional trigger conditions.")}
                      </p>
                    ) : null}

                    {cardSections.length > 0 ? (
                      <PdxScriptCard
                        scope="country"
                        selfEntityKey={selectedGroup.key}
                        inline
                        sections={cardSections}
                      />
                    ) : null}
                  </article>
                );
              })}
            </div>
          </section>
        ) : null}

        {renderPopAttractionSection(selectedGroup.pop_attraction)}
      </section>
    );
  }

  // =========================================================================
  // VIEW B: INTEREST GROUP DETAIL PAGE
  // =========================================================================
  if (selectedGroup) {
    const palette = getInterestGroupPalette(selectedGroup);
    const groupName = entityText(i18n, selectedGroup, "name", selectedGroup.key);
    const groupDesc = cleanGameDescriptionText(
      entityText(i18n, selectedGroup, "description", ""),
      i18n,
      textLookup,
    );
    const icon = interestGroupIconUrl(selectedGroup.texture || selectedGroup.icon);
    const modChange = route.siteId !== "vic3" ? normalizeModChange(selectedGroup, route.siteId) : null;

    const namedVariants = variants.filter((v) => !v.isTraitOnly && !v.isConditionVariant);
    const conditionVariants = variants.filter((v) => v.isConditionVariant);
    const countryVariants = variants.filter((v) => v.isTraitOnly);

    const baseTraits = sortIgTraitsForCountry(selectedGroup.base_traits).map((x) => x.trait);
    const baseIdeologies = resolveIgFlavorIdeologies(selectedGroup, null);
    const charIdeologies: ResolvedIgIdeologyRef[] = (selectedGroup.character_ideologies || []).map(
      (item) => (typeof item === "string" ? { key: item } : { key: item.key, icon: item.icon, loc: item.loc }),
    );

    // Devout religion matrix grouping
    const devoutByReligion = new Map<string, ResolvedIgVariant[]>();
    if (selectedGroup.key === "ig_devout") {
      for (const v of variants) {
        if (!v.religion) continue;
        const list = devoutByReligion.get(v.religion) || [];
        list.push(v);
        devoutByReligion.set(v.religion, list);
      }
    }
    const devoutGroupsByKey = new Map(IG_DEVOUT_RELIGION_GROUPS.map((g) => [g.key, g]));

    return (
      <section
        className="v2-pol-shell v2-ig-detail-shell"
        style={
          {
            "--ig-color": palette.standard,
            "--ig-bg": palette.background,
            "--ig-text": palette.text,
          } as React.CSSProperties
        }
      >
        <div className="v2-pol-topbar">
          <button type="button" className="v2-btn is-sm" onClick={() => navigate("/interest-group")}>
            <LucideIcon name="arrow-left" size={14} />
            <span>{tLocale(locale, "v2.ui.f80ba81d", "Back to Interest Groups")}</span>
          </button>
          <nav className="v2-pol-crumbs" aria-label="breadcrumb">
            <a
              href={buildHref("/interest-group")}
              onClick={(e) => onSpaLinkClick(e, "/interest-group")}
            >
              {t("nav.interestGroup", "Interest Groups")}
            </a>
            <span aria-hidden="true">/</span>
            <span>{groupName}</span>
          </nav>
        </div>

        <header className="v2-ig-hero">
          {icon ? <img className="v2-ig-hero-watermark" src={icon} alt="" aria-hidden="true" /> : null}
          {icon ? <img className="v2-ig-hero-icon" src={icon} alt="" /> : null}
          <div className="v2-ig-hero-body">
            <h1>{groupName}</h1>
            <div className="v2-ig-hero-meta">
              <code className="v2-mono">{selectedGroup.key}</code>
              {selectedGroup.source_file ? (
                <code className="v2-mono v2-ig-source-code" title={formatGameSourcePath(selectedGroup.source_file)}>
                  {formatGameSourcePath(selectedGroup.source_file)}
                </code>
              ) : null}
              {modChange ? (
                <span className="v2-tag is-mod">
                  {modChange.kind === "added"
                    ? t("vc.badge.added", `${modChange.source}${tLocale(locale, "v2.ui.5aee164e", " New")}`)
                    : t("vc.badge.adjusted", `${modChange.source}${tLocale(locale, "v2.ui.edae8b6a", " Adjusted")}`)}
                </span>
              ) : null}
              <span className="v2-tag v2-num">
                {t("interestGroup.variantCount", tLocale(locale, "v2.ui.b0fb5317", "{v0} variants", { v0: variants.length }), {
                  count: formatNumber(variants.length, locale, 0),
                })}
              </span>
            </div>
            {groupDesc ? <p className="v2-ig-hero-desc">{groupDesc}</p> : null}
          </div>
        </header>

        {/* Devout Religion Hierarchy Navigation Matrix */}
        {selectedGroup.key === "ig_devout" ? (
          <section className="v2-card v2-pol-section">
            <div className="v2-pol-section-head">
              <h2>{tLocale(locale, "v2.ui.12743cb7", "Devout Flavors by Religion")}</h2>
              <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                {tLocale(locale, "v2.ui.51d1c401", "Click a flavor to inspect traits, ideologies, and countries")}
              </span>
            </div>
            <div className="v2-ig-devout-matrix">
              {IG_DEVOUT_RELIGION_PARENT_GROUPS.map((parent) => {
                const subGroups = parent.groups
                  .map((gk) => devoutGroupsByKey.get(gk))
                  .filter(
                    (g): g is NonNullable<typeof g> =>
                      Boolean(g && g.religions.some((r) => devoutByReligion.has(r))),
                  );
                if (subGroups.length === 0) return null;
                return (
                  <div key={parent.key} className="v2-ig-devout-parent">
                    <h3>{t(parent.nameKey, parent.key)}</h3>
                    <div className="v2-ig-devout-subgroups">
                      {subGroups.map((sg) => (
                        <div key={sg.key} className="v2-ig-devout-subgroup">
                          <h4>{t(sg.nameKey, sg.key)}</h4>
                          <div className="v2-ig-devout-rows">
                            {sg.religions
                              .filter((rel) => devoutByReligion.has(rel))
                              .map((rel) => {
                                const relFlavors = devoutByReligion.get(rel) || [];
                                const relIcon = getDevoutReligionIconUrl(rel);
                                return (
                                  <div key={rel} className="v2-ig-devout-row">
                                    <button
                                      type="button"
                                      className="v2-ig-devout-rel-btn"
                                      disabled={!canNavReligion}
                                      onClick={() =>
                                        canNavReligion && navigate(`/religion/${encodeURIComponent(rel)}`)
                                      }
                                    >
                                      {relIcon ? <img src={relIcon} alt="" loading="lazy" /> : null}
                                      <span>{getDevoutReligionLabel(rel, i18n)}</span>
                                    </button>
                                    <div className="v2-ig-flavor-chip-flow">
                                      {relFlavors.map((fv) => {
                                        const fvPath = `/interest-group/${encodeURIComponent(selectedGroup.key)}/flavor/${encodeURIComponent(fv.key)}`;
                                        return (
                                          <a
                                            key={fv.key}
                                            href={buildHref(fvPath)}
                                            className="v2-ig-flavor-chip"
                                            onClick={(e) => onSpaLinkClick(e, fvPath)}
                                          >
                                            {fv.name}
                                          </a>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : (
          <>
            {/* Named / Condition / Country Flavor Link Rows */}
            {(namedVariants.length > 0 || conditionVariants.length > 0 || countryVariants.length > 0) ? (
              <section className="v2-card v2-pol-section">
                <div className="v2-pol-section-head">
                  <h2>{t("interestGroup.flavorVariants", "Flavor Variants")}</h2>
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "v2.ui.f47bb48b", "Click any variant for dedicated subpage")}
                  </span>
                </div>
                <div className="v2-ig-flavor-rows">
                  {namedVariants.length > 0 ? (
                    <div className="v2-ig-flavor-row">
                      <h3>
                        <span>{t("interestGroup.namedVariants", "Named Flavors")}</span>
                        <span className="v2-ig-flavor-row-cnt v2-num">{namedVariants.length}</span>
                      </h3>
                      <div className="v2-ig-flavor-chip-flow">
                        {namedVariants.map((fv) => {
                          const fvPath = `/interest-group/${encodeURIComponent(selectedGroup.key)}/flavor/${encodeURIComponent(fv.key)}`;
                          return (
                            <a
                              key={fv.key}
                              href={buildHref(fvPath)}
                              className="v2-ig-flavor-chip"
                              onClick={(e) => onSpaLinkClick(e, fvPath)}
                            >
                              <span>{fv.name}</span>
                              {fv.countries.length > 0 ? (
                                <span className="v2-ig-flavor-chip-cnt v2-num">{fv.countries.length}</span>
                              ) : null}
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                  {conditionVariants.length > 0 ? (
                    <div className="v2-ig-flavor-row">
                      <h3>
                        <span>{t("interestGroup.conditionVariants", "Condition Variants")}</span>
                        <span className="v2-ig-flavor-row-cnt v2-num">{conditionVariants.length}</span>
                      </h3>
                      <div className="v2-ig-flavor-chip-flow">
                        {conditionVariants.map((fv) => {
                          const fvPath = `/interest-group/${encodeURIComponent(selectedGroup.key)}/flavor/${encodeURIComponent(fv.key)}`;
                          return (
                            <a
                              key={fv.key}
                              href={buildHref(fvPath)}
                              className="v2-ig-flavor-chip"
                              onClick={(e) => onSpaLinkClick(e, fvPath)}
                            >
                              <span>{fv.name}</span>
                              {fv.countries.length > 0 ? (
                                <span className="v2-ig-flavor-chip-cnt v2-num">{fv.countries.length}</span>
                              ) : null}
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                  {countryVariants.length > 0 ? (
                    <div className="v2-ig-flavor-row">
                      <h3>
                        <span>{t("interestGroup.specialCountryVariants", "Country Flavors")}</span>
                        <span className="v2-ig-flavor-row-cnt v2-num">{countryVariants.length}</span>
                      </h3>
                      <div className="v2-ig-flavor-chip-flow">
                        {countryVariants.map((fv) => {
                          const fvPath = `/interest-group/${encodeURIComponent(selectedGroup.key)}/flavor/${encodeURIComponent(fv.key)}`;
                          return (
                            <a
                              key={fv.key}
                              href={buildHref(fvPath)}
                              className="v2-ig-flavor-chip"
                              onClick={(e) => onSpaLinkClick(e, fvPath)}
                            >
                              <span>{fv.name}</span>
                              {fv.countries.length > 0 ? (
                                <span className="v2-ig-flavor-chip-cnt v2-num">{fv.countries.length}</span>
                              ) : null}
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              </section>
            ) : null}
          </>
        )}

        {/* Base Traits & Ideologies (variants open in their dedicated subpages above) */}
        <section className="v2-card v2-pol-section">
          <div className="v2-pol-section-head">
            <h2>{tLocale(locale, "v2.ui.a0eca682", "Base Traits & Ideologies")}</h2>
            <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
              {tLocale(locale, "v2.ui.21c54c63", "Ordered by Approval: Unhappy → Happy → Loyal")}
            </span>
          </div>

          <IgTraitSlots traits={baseTraits} byIgTrait={byIgTrait} />

          <div className="v2-ig-ideology-groups" style={{ marginTop: 14 }}>
            <div className="v2-ig-sub-row">
              <span className="v2-muted">{t("interestGroup.ideologies", "Ideologies")}</span>
              {renderIdeologyPills(baseIdeologies)}
            </div>
            {charIdeologies.length > 0 ? (
              <div className="v2-ig-sub-row">
                <span className="v2-muted">
                  {t("interestGroup.characterIdeologies", "Character Ideologies")}
                </span>
                {renderIdeologyPills(charIdeologies)}
              </div>
            ) : null}
          </div>
        </section>

        {renderPopAttractionSection(selectedGroup.pop_attraction, true)}
      </section>
    );
  }

  // =========================================================================
  // VIEW A: INTEREST GROUP BOARD LIST (PURE DIRECTORY CARDS — B2 SIBLING)
  // =========================================================================
  return (
    <section className="v2-pol-shell v2-ig-board-shell">
      <header className="v2-ig-board-heading">
        <div className="v2-ig-board-heading-main">
          <h1>{t("nav.interestGroup", "Interest Groups")}</h1>
          <p className="v2-muted">
            {tLocale(locale, "v2.ui.922b34a5", "8 core interest groups, base ideologies, traits, pop attraction, and flavor variants.")}
          </p>
        </div>
        <div className="v2-ig-board-stats v2-num">
          <span>
            <strong>{formatNumber(orderedGroups.length, locale, 0)}</strong>{" "}
            {tLocale(locale, "v2.ui.f19ff8ba", "Groups")}
          </span>
          <i aria-hidden="true" />
          <span>
            <strong>{formatNumber(interestGroupTraits.length, locale, 0)}</strong>{" "}
            {tLocale(locale, "interestGroup.traits", "Traits")}
          </span>
          <i aria-hidden="true" />
          <span>
            <strong>{formatNumber(boardVariantCounts.total, locale, 0)}</strong>{" "}
            {tLocale(locale, "v2.ui.0dd1df2a", "Flavors")}
          </span>
        </div>
      </header>

      <div className="v2-ig-board-grid">
        {orderedGroups.map((group) => {
          const palette = getInterestGroupPalette(group);
          const name = entityText(i18n, group, "name", group.key);
          const desc = cleanGameDescriptionText(
            entityText(i18n, group, "description", ""),
            i18n,
            textLookup,
          );
          const icon = interestGroupIconUrl(group.texture || group.icon);
          const modChange = route.siteId !== "vic3" ? normalizeModChange(group, route.siteId) : null;
          const variantCount = boardVariantCounts.map.get(group.key) ?? 0;
          const detailPath = `/interest-group/${encodeURIComponent(group.key)}`;

          const baseIdeos: ResolvedIgIdeologyRef[] = (group.ideologies || []).map((item) =>
            typeof item === "string"
              ? { key: item }
              : { key: item.key, icon: item.icon, loc: item.loc },
          );

          return (
            <a
              key={group.key}
              href={buildHref(detailPath)}
              title={group.key}
              className="v2-ig-board-card"
              data-ig-key={group.key}
              style={
                {
                  "--ig-color": palette.standard,
                  "--ig-bg": palette.background,
                  "--ig-text": palette.text,
                } as React.CSSProperties
              }
              onClick={(e) => onSpaLinkClick(e, detailPath)}
            >
              {icon ? (
                <img className="v2-ig-card-watermark" src={icon} alt="" aria-hidden="true" />
              ) : null}

              <span className="v2-ig-card-top">
                <span className="v2-ig-card-badge">
                  {icon ? <img src={icon} alt="" loading="lazy" /> : null}
                </span>
                <span className="v2-ig-card-title">
                  <strong>{name}</strong>
                  {modChange ? (
                    <span className="v2-ig-card-subline">
                      <span className="v2-tag is-mod">
                        {modChange.kind === "added"
                          ? t("vc.badge.added", `${modChange.source}${tLocale(locale, "v2.ui.5aee164e", " New")}`)
                          : t("vc.badge.adjusted", `${modChange.source}${tLocale(locale, "v2.ui.edae8b6a", " Adjusted")}`)}
                      </span>
                    </span>
                  ) : null}
                </span>
              </span>

              {desc ? <span className="v2-ig-card-desc">{desc}</span> : null}

              {baseIdeos.length > 0 ? (
                <span className="v2-ig-card-ideos">
                  {baseIdeos.map((ref) => {
                    const base = byIdeology.get(ref.key);
                    const iLabel = entityText(i18n, base || ref, "name", ref.key);
                    const iIcon = resolveIdeologyIconUrl(base?.icon || ref.icon, route.siteId);
                    return (
                      <EntityPill
                        key={ref.key}
                        colorGroup={9}
                        iconSrc={iIcon}
                        label={iLabel}
                        interactive={false}
                      />
                    );
                  })}
                </span>
              ) : null}

              <span className="v2-ig-card-foot">
                <span className="v2-ig-card-variant-cnt v2-num">
                  {group.key === "ig_devout"
                    ? tLocale(locale, "v2.ui.6b01f7c9", "{v0} faiths", { v0: variantCount })
                    : tLocale(locale, "v2.ui.ef70092c", "{v0} flavor variants", { v0: variantCount })}
                </span>
                <span className="v2-ig-card-enter">
                  <span>{tLocale(locale, "ui.detail", "Details")}</span>
                  <LucideIcon name="arrow-right" size={13} />
                </span>
              </span>
            </a>
          );
        })}
      </div>
    </section>
  );
}
