import { isChineseLocale } from "@/core/locales-config";
import { useEffect, useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard, type ScriptSectionGroupInput } from "@/components/PdxScriptCard";
import { WideDialog } from "@/components/WideDialog";
import { useApp } from "@/core/app-context";
import {
  getCountryDisplayName,
  interestGroupIconUrl,
  technologyIconUrl,
} from "@/core/domain/country-engine";
import {
  IDEOLOGY_TYPE_ORDER,
  INTEREST_GROUP_BOARD_ORDER,
  buildIdeologyUsageIndex,
  cleanGameDescriptionText,
  filterAndSortIdeologies,
  formatGameSourcePath,
  getIdeologyTypeKey,
  groupIdeologyLawStances,
  normalizeMultiBlockTriggerRaw,
  resolveIdeologyIconUrl,
  resolveLawIconUrl,
  uniqueIdeologyUnlockSources,
  type IdeologyFilterState,
  type IdeologyOccurrenceKey,
  type IdeologyTypeKey,
  type LawStanceKey,
} from "@/core/domain/politics-engine";
import { entityText, fileBaseName, formatNumber, tLocale } from "@/core/i18n";
import { isRouteSupportedBySite, normalizeModChange, siteDisplayTitle } from "@/core/site-manifest";
import type { IdeologyRecord, IdeologyWeightEntry } from "@/core/types";
import "@/styles/politics.css";

const COUNTRY_COLLAPSE_LIMIT = 18;

function handleIdeologyIconError(e: React.SyntheticEvent<HTMLImageElement>): void {
  const img = e.currentTarget;
  const stage = img.dataset.fallbackStage || "";
  if (stage === "done") return;

  // Step 1: if current URL still points to .webp, try .png on the same origin/prefix first
  if (stage === "" && /\.webp(?:[?#]|$)/i.test(img.src)) {
    img.dataset.fallbackStage = "png";
    img.src = img.src.replace(/\.webp(\?.*)?$/i, ".png$1");
    return;
  }

  // Step 2: if current URL has a subsite prefix (/vc/ or /ra/), fall back to main site .png
  const subsiteMatch = /\/(?:vc|ra)\/assets\/ideologies\/([^/?#]+)/i.exec(img.src);
  if (subsiteMatch && stage !== "main") {
    const fileName = subsiteMatch[1].replace(/\.webp$/i, ".png");
    img.dataset.fallbackStage = "main";
    img.src = `/assets/ideologies/${fileName}`;
    return;
  }

  // Step 3: final fallback to main site no_ideology.png
  img.dataset.fallbackStage = "done";
  if (!img.src.endsWith("/assets/ideologies/no_ideology.png")) {
    img.src = "/assets/ideologies/no_ideology.png";
  }
}

function parseIdeologyRoute(routePath: string): { ideologyKey: string } {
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
  if (parts[0] !== "ideology" || !parts[1]) return { ideologyKey: "" };
  return { ideologyKey: parts[1] };
}

function stanceCssClass(stance: LawStanceKey): string {
  switch (stance) {
    case "strongly_approve":
      return "is-strongly-approve";
    case "approve":
      return "is-approve";
    case "disapprove":
      return "is-disapprove";
    case "strongly_disapprove":
      return "is-strongly-disapprove";
    default:
      return "is-neutral";
  }
}

function formatWeightEntryHeading(
  entry: IdeologyWeightEntry,
  _isEn: boolean,
  t: (key: string, fallback?: string, args?: Record<string, string | number>) => string,
): { badge: string; tone: "pos" | "neg" | "neutral" } {
  const num = Number(entry.value);
  const finite = Number.isFinite(num);
  if (entry.kind === "multiply") {
    const label = t("board.ideology.weightMultiplier", `×${entry.value ?? ""}`, {
      value: String(entry.value ?? ""),
    });
    const tone = finite && num < 1 ? "neg" : finite && num > 1 ? "pos" : "neutral";
    return { badge: label, tone };
  }
  if (entry.kind === "base") {
    return {
      badge: t("board.ideology.weightBase", `Base ${entry.value ?? ""}`, {
        value: String(entry.value ?? ""),
      }),
      tone: "neutral",
    };
  }
  const signed = finite ? (num > 0 ? `+${num}` : String(num)) : String(entry.value ?? "");
  return {
    badge: t("board.ideology.weightAdd", signed, { value: signed }),
    tone: finite && num > 0 ? "pos" : finite && num < 0 ? "neg" : "neutral",
  };
}

export function IdeologyBoardPage() {
  const { route, manifest, locale, dataset, i18n, ensureChunks, navigate, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const parsed = useMemo(() => parseIdeologyRoute(route.routePath), [route.routePath]);

  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<IdeologyFilterState>({
    search: "",
    type: "all",
    interestGroupKey: "",
    lawGroupKey: "",
    occurrence: "all",
    modChange: "all",
  });
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [stanceModalOpen, setStanceModalOpen] = useState(false);
  const [expandedCountryRows, setExpandedCountryRows] = useState<Set<string>>(() => new Set());
  const listPaneRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const chunks = ["ideology", "law", "technology", "country", "region"];
    if (dataset?.index?.chunks?.content) chunks.push("content");
    if (dataset?.index?.chunks?.event) chunks.push("event");
    ensureChunks(chunks)
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks, route.siteId, route.versionParam, dataset?.index]);

  // Clear VC-only modChange filter when switching back to vanilla
  useEffect(() => {
    if (route.siteId === "vic3" && filters.modChange !== "all") {
      setFilters((prev) => ({ ...prev, modChange: "all" }));
    }
  }, [route.siteId, filters.modChange]);

  const ideologies = dataset?.ideologies ?? [];
  const interestGroups = dataset?.interestGroups ?? [];
  const laws = dataset?.laws ?? [];
  const lawGroups = dataset?.lawGroups ?? [];
  const technologies = dataset?.technologies ?? [];
  const countries = dataset?.countries ?? [];
  const stateRegions = dataset?.stateRegions ?? [];
  const geographicRegions = dataset?.geographicRegions ?? [];
  const journalEntries = dataset?.journalEntries ?? [];
  const events = dataset?.events ?? [];

  const byIdeology = useMemo(() => new Map(ideologies.map((i) => [i.key, i])), [ideologies]);
  const byInterestGroup = useMemo(
    () => new Map(interestGroups.map((ig) => [ig.key, ig])),
    [interestGroups],
  );
  const byLaw = useMemo(() => new Map(laws.map((l) => [l.key, l])), [laws]);
  const byLawGroup = useMemo(() => new Map(lawGroups.map((lg) => [lg.key, lg])), [lawGroups]);
  const byTech = useMemo(() => new Map(technologies.map((tc) => [tc.key, tc])), [technologies]);
  const byTag = useMemo(() => new Map(countries.map((c) => [c.tag, c])), [countries]);
  const byStateRegion = useMemo(() => new Map(stateRegions.map((s) => [s.key, s])), [stateRegions]);
  const byGeoRegion = useMemo(
    () => new Map(geographicRegions.map((g) => [g.key, g])),
    [geographicRegions],
  );
  const byJournal = useMemo(() => {
    const m = new Map<string, { id: string; title: string }>();
    for (const je of journalEntries) {
      const id = String(je.id || je.key || (je as { script_key?: string }).script_key || "");
      if (!id) continue;
      const locs = (je as { locales?: Record<string, { name?: string }> }).locales;
      const title =
        (isEn ? locs?.en?.name : locs?.zhHans?.name) ||
        locs?.en?.name ||
        entityText(i18n, je, "name", id);
      m.set(id, { id, title });
    }
    return m;
  }, [journalEntries, isEn, i18n]);
  const byEvent = useMemo(
    () => new Map(events.filter((e) => e.key || e.id).map((e) => [String(e.key || e.id), e])),
    [events],
  );

  const usageIndex = useMemo(
    () => buildIdeologyUsageIndex(interestGroups, countries),
    [interestGroups, countries],
  );

  const filtered = useMemo(
    () =>
      filterAndSortIdeologies(ideologies, filters, usageIndex, {
        i18n,
        siteId: route.siteId,
        byLaw,
      }),
    [ideologies, filters, usageIndex, i18n, route.siteId, byLaw],
  );

  const activeIdeology: IdeologyRecord | null = useMemo(() => {
    if (parsed.ideologyKey) {
      return byIdeology.get(parsed.ideologyKey) || null;
    }
    return filtered[0] || null;
  }, [parsed.ideologyKey, byIdeology, filtered]);

  // Reset left list scroll position when filters change so top matches are immediately visible
  useEffect(() => {
    if (listPaneRef.current) {
      listPaneRef.current.scrollTop = 0;
    }
  }, [filters]);

  useEffect(() => {
    setExpandedCountryRows(new Set());
    if (!activeIdeology?.key || !listPaneRef.current) return;
    const row = listPaneRef.current.querySelector<HTMLElement>(
      `[data-ideology-key="${CSS.escape(activeIdeology.key)}"]`,
    );
    if (row) {
      row.scrollIntoView({ block: "nearest" });
    }
  }, [activeIdeology?.key]);

  // Dynamic tab title
  useEffect(() => {
    const siteName = siteDisplayTitle(manifest, locale);
    const boardTitle = t("nav.ideology", "Ideologies");
    if (parsed.ideologyKey && activeIdeology) {
      document.title = `${entityText(i18n, activeIdeology, "name", activeIdeology.key)} - ${boardTitle} - ${siteName}`;
    } else {
      document.title = `${boardTitle} - ${siteName}`;
    }
  }, [manifest, locale, isEn, t, i18n, parsed.ideologyKey, activeIdeology]);

  const typeLabel = (typeKey: IdeologyTypeKey): string =>
    t(
      `enum.ideologyType.${typeKey}`,
      typeKey === "character"
        ? tLocale(locale, "enum.ideologyType.character", "Character")
        : typeKey === "movement"
          ? tLocale(locale, "enum.ideologyType.movement", "Political Movement")
          : tLocale(locale, "entity.interestGroup", "Interest Group"),
    );

  const stanceLabel = (stance: LawStanceKey): string =>
    t(
      `enum.lawStance.${stance}`,
      stance === "strongly_approve"
        ? tLocale(locale, "v2.ui.4d1caa01", "Strongly Endorse")
        : stance === "approve"
          ? tLocale(locale, "v2.ui.1482d744", "Endorse")
          : stance === "disapprove"
            ? tLocale(locale, "enum.lawStance.disapprove", "Oppose")
            : stance === "strongly_disapprove"
              ? tLocale(locale, "v2.ui.7b910943", "Strongly Oppose")
              : tLocale(locale, "enum.lawStance.neutral", "Neutral"),
    );

  const occurrenceLabel = (occ: IdeologyOccurrenceKey): string =>
    t(
      `enum.ideologyOccurrence.${occ}`,
      occ === "default"
        ? tLocale(locale, "v2.ui.b8341457", "Default IG")
        : occ === "flavor"
          ? tLocale(locale, "v2.ui.82952b62", "Flavor / Replacement")
          : occ === "technology"
            ? tLocale(locale, "v2.ui.0b33ea1d", "Technology Unlock")
            : tLocale(locale, "v2.ui.6861a01b", "Journal Unlock"),
    );

  const groupedList = useMemo(() => {
    const visible = filtered.slice(0, 320);
    return IDEOLOGY_TYPE_ORDER.map((typeKey) => ({
      typeKey,
      items: visible.filter((item) => getIdeologyTypeKey(item) === typeKey),
    })).filter((g) => g.items.length > 0);
  }, [filtered]);

  const orderedIgOptions = useMemo(() => {
    return INTEREST_GROUP_BOARD_ORDER.map((k) => byInterestGroup.get(k)).filter(
      (x): x is NonNullable<typeof x> => Boolean(x),
    );
  }, [byInterestGroup]);

  const orderedLawGroupOptions = useMemo(() => {
    return [...lawGroups].sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999));
  }, [lawGroups]);

  const activeAdvancedFilterCount = useMemo(() => {
    let n = 0;
    if (filters.interestGroupKey) n += 1;
    if (filters.lawGroupKey) n += 1;
    if (filters.occurrence !== "all") n += 1;
    if (filters.modChange !== "all") n += 1;
    return n;
  }, [filters]);

  const hasActiveFilters = Boolean(
    filters.search.trim() ||
      filters.type !== "all" ||
      activeAdvancedFilterCount > 0,
  );

  const isActiveOutOfFilter = Boolean(
    activeIdeology &&
      hasActiveFilters &&
      !filtered.some((item) => item.key === activeIdeology.key),
  );

  const resetAllFilters = () =>
    setFilters({
      search: "",
      type: "all",
      interestGroupKey: "",
      lawGroupKey: "",
      occurrence: "all",
      modChange: "all",
    });

  const orderedVisibleKeys = useMemo(
    () => groupedList.flatMap((g) => g.items.map((item) => item.key)),
    [groupedList],
  );

  const textLookup = useMemo(
    () => ({ byInterestGroup, byIdeology, byLaw, byTechnology: byTech }),
    [byInterestGroup, byIdeology, byLaw, byTech],
  );

  const countryNameCtx = useMemo(
    () => ({ i18n, byTag, byStateRegion, byGeographicRegion: byGeoRegion, byLaw }),
    [i18n, byTag, byStateRegion, byGeoRegion, byLaw],
  );

  const canNavCountry = isRouteSupportedBySite(manifest, "/country");
  const canNavIg = isRouteSupportedBySite(manifest, "/interest-group");
  const canNavLaw = isRouteSupportedBySite(manifest, "/law");

  const activeStanceGroups = useMemo(() => {
    if (!activeIdeology) return [];
    return groupIdeologyLawStances(activeIdeology, byLawGroup, byLaw, i18n);
  }, [activeIdeology, byLawGroup, byLaw, i18n]);

  const activeUsage = activeIdeology ? usageIndex.get(activeIdeology.key) : undefined;
  const activeUnlockSources = useMemo(
    () => (activeIdeology ? uniqueIdeologyUnlockSources(activeIdeology.unlock_sources) : []),
    [activeIdeology],
  );
  const groupedUnlockSources = useMemo(() => {
    const map = new Map<string, typeof activeUnlockSources>();
    for (const src of activeUnlockSources.slice(0, 24)) {
      const list = map.get(src.kind) || [];
      list.push(src);
      map.set(src.kind, list);
    }
    return [...map.entries()];
  }, [activeUnlockSources]);

  const activeRequirementGroups = useMemo((): ScriptSectionGroupInput[] => {
    if (!activeIdeology?.character_requirements) return [];
    const req = activeIdeology.character_requirements;
    const out: ScriptSectionGroupInput[] = [];
    if (req.country?.raw) {
      out.push({
        key: "req-country",
        title: t("board.ideology.countryRequirement", "Country Requirements"),
        sections: [
          {
            key: "country-req",
            title: t("board.ideology.countryRequirement", "Country Requirements"),
            raw: req.country.raw,
            scope: "country",
            mode: "trigger",
          },
        ],
      });
    }
    if (req.interest_group_leader?.raw) {
      out.push({
        key: "req-leader",
        title: t("board.ideology.leaderRequirement", "IG Leader Requirements"),
        sections: [
          {
            key: "leader-req",
            title: t("board.ideology.leaderRequirement", "IG Leader Requirements"),
            raw: req.interest_group_leader.raw,
            scope: "ig",
            mode: "trigger",
          },
        ],
      });
    }
    if (req.non_interest_group_leader?.raw) {
      out.push({
        key: "req-non-leader",
        title: t("board.ideology.nonLeaderRequirement", "Non-Leader Requirements"),
        sections: [
          {
            key: "non-leader-req",
            title: t("board.ideology.nonLeaderRequirement", "Non-Leader Requirements"),
            raw: req.non_interest_group_leader.raw,
            scope: "country",
            mode: "trigger",
          },
        ],
      });
    }
    return out;
  }, [activeIdeology, isEn, t]);

  const renderWeightEntries = (
    title: string,
    entries: IdeologyWeightEntry[] | undefined,
    scope: string,
    rawBlock?: string,
  ) => {
    const list = entries || [];
    if (list.length === 0 && !rawBlock) return null;
    if (rawBlock && rawBlock.trim().length > 0) {
      return (
        <div className="v2-ideo-weight-group">
          <h4>{title}</h4>
          <PdxScriptCard
            scope={scope}
            inline
            sections={[
              {
                key: `weight-${scope}`,
                title,
                raw: rawBlock,
                scope,
                mode: "weight",
              },
            ]}
          />
        </div>
      );
    }
    return (
      <div className="v2-ideo-weight-group">
        <h4>{title}</h4>
        <div className="v2-ideo-weight-cards">
          {list.map((entry, idx) => {
            const { badge, tone } = formatWeightEntryHeading(entry, isEn, t);
            const descLabel =
              entry.desc === "base_value"
                ? t("board.ideology.baseValue", "Base value")
                : entry.desc || "";
            return (
              <article key={idx} className="v2-ideo-weight-card">
                <div className="v2-ideo-weight-head">
                  <strong className={`v2-num is-${tone}`}>{badge}</strong>
                  {descLabel ? <span className="v2-muted">{descLabel}</span> : null}
                </div>
                {entry.condition_raw ? (
                  <PdxScriptCard
                    scope={scope}
                    compact
                    defaultOpen
                    summaryLabel={t("board.law.conditionScript", "Condition")}
                    sections={[
                      {
                        key: `w-${scope}-${idx}`,
                        title: t("board.law.conditionScript", "Condition"),
                        raw: entry.condition_raw,
                        scope,
                        mode: "trigger",
                      },
                    ]}
                  />
                ) : null}
              </article>
            );
          })}
        </div>
      </div>
    );
  };

  if (loading && ideologies.length === 0) {
    return (
      <div className="v2-card">
        <p className="v2-muted" style={{ margin: 0 }}>
          {tLocale(locale, "v2.ui.4535d1e5", "Loading ideologies…")}
        </p>
      </div>
    );
  }

  return (
    <section className={`v2-pol-shell v2-ideo-shell ${parsed.ideologyKey ? "has-detail-route" : ""}`}>
      {/* Control Toolbar */}
      <div className="v2-card v2-pol-toolbar">
        <div className="v2-pol-toolbar-row">
          <div className="v2-pol-search-wrap">
            <LucideIcon name="search" size={16} />
            <input
              type="search"
              className="v2-input"
              value={filters.search}
              onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value }))}
              placeholder={
                tLocale(locale, "v2.ui.390ff990", "Search ideology name, key, or description…")
              }
            />
          </div>

          <div className="v2-pol-segmented" role="group" aria-label={tLocale(locale, "v2.ui.f31e9d46", "Ideology Type")}>
            {(["all", ...IDEOLOGY_TYPE_ORDER] as const).map((tp) => (
              <button
                key={tp}
                type="button"
                className={`v2-btn is-sm ${filters.type === tp ? "is-primary" : ""}`}
                aria-pressed={filters.type === tp}
                onClick={() => setFilters((prev) => ({ ...prev, type: tp }))}
              >
                {tp === "all" ? (tLocale(locale, "ui.all", "All")) : typeLabel(tp)}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`v2-btn is-sm ${showMoreFilters || activeAdvancedFilterCount > 0 ? "is-primary" : ""}`}
            aria-expanded={showMoreFilters}
            onClick={() => setShowMoreFilters((v) => !v)}
          >
            <LucideIcon name="sliders-horizontal" size={14} />
            <span>{tLocale(locale, "v2.ui.dcdc9252", "Filters")}</span>
            {activeAdvancedFilterCount > 0 ? (
              <span className="v2-pol-filter-badge v2-num">{activeAdvancedFilterCount}</span>
            ) : null}
          </button>

          {hasActiveFilters ? (
            <button
              type="button"
              className="v2-btn is-sm"
              onClick={resetAllFilters}
            >
              {tLocale(locale, "board.stateStatistics.reset", "Reset")}
            </button>
          ) : null}

          <span className="v2-tag v2-num" style={{ marginLeft: "auto" }}>
            {t(
              "board.ideology.resultCount",
              tLocale(locale, "v2.ui.f7637f70", "{v0} ideologies", { v0: filtered.length }),
              { count: formatNumber(filtered.length, locale, 0) },
            )}
          </span>
        </div>

        {showMoreFilters ? (
          <div className="v2-pol-filter-drawer">
            <label className="v2-pol-filter-field">
              <span>{t("nav.interestGroup", "Interest Group")}</span>
              <select
                className="v2-select"
                value={filters.interestGroupKey}
                onChange={(e) => setFilters((prev) => ({ ...prev, interestGroupKey: e.target.value }))}
              >
                <option value="">{tLocale(locale, "v2.ui.343fbdf8", "All Interest Groups")}</option>
                {orderedIgOptions.map((ig) => (
                  <option key={ig.key} value={ig.key}>
                    {entityText(i18n, ig, "name", ig.key)}
                  </option>
                ))}
              </select>
            </label>

            <label className="v2-pol-filter-field">
              <span>{tLocale(locale, "v2.ui.95115d03", "Affected Law Group")}</span>
              <select
                className="v2-select"
                value={filters.lawGroupKey}
                onChange={(e) => setFilters((prev) => ({ ...prev, lawGroupKey: e.target.value }))}
              >
                <option value="">{tLocale(locale, "v2.ui.e65d72df", "All Law Groups")}</option>
                {orderedLawGroupOptions.map((lg) => (
                  <option key={lg.key} value={lg.key}>
                    {entityText(i18n, lg, "name", lg.key)}
                  </option>
                ))}
              </select>
            </label>

            <label className="v2-pol-filter-field">
              <span>{tLocale(locale, "filter.occurrence", "Occurrence")}</span>
              <select
                className="v2-select"
                value={filters.occurrence}
                onChange={(e) =>
                  setFilters((prev) => ({
                    ...prev,
                    occurrence: e.target.value as IdeologyFilterState["occurrence"],
                  }))
                }
              >
                <option value="all">{tLocale(locale, "v2.ui.59a87716", "All Sources")}</option>
                {(["default", "flavor", "technology", "journal"] as const).map((occ) => (
                  <option key={occ} value={occ}>
                    {occurrenceLabel(occ)}
                  </option>
                ))}
              </select>
            </label>

            {route.siteId !== "vic3" ? (
              <label className="v2-pol-filter-field">
                <span>{tLocale(locale, "v2.ui.90fe6c9b", "Mod Changes")}</span>
                <select
                  className="v2-select"
                  value={filters.modChange}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      modChange: e.target.value as IdeologyFilterState["modChange"],
                    }))
                  }
                >
                  <option value="all">{tLocale(locale, "ui.all", "All")}</option>
                  <option value="added">{tLocale(locale, "v2.ui.092db382", "Mod Added")}</option>
                  <option value="adjusted">{tLocale(locale, "v2.ui.22d61ac2", "Mod Adjusted")}</option>
                </select>
              </label>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Master-Detail Split Layout */}
      <div className="v2-ideo-layout">
        {/* Left List */}
        <aside
          ref={listPaneRef}
          className="v2-card v2-ideo-list-pane"
          aria-label={tLocale(locale, "v2.ui.f89b9970", "Ideology List")}
        >
          {groupedList.length === 0 ? (
            <p className="v2-muted" style={{ padding: 16, margin: 0 }}>
              {t("board.ideology.empty", "No matching ideologies.")}
            </p>
          ) : (
            groupedList.map((group) => (
              <div key={group.typeKey} className="v2-ideo-list-group">
                <div className="v2-ideo-list-group-title">
                  <span>{typeLabel(group.typeKey)}</span>
                  <span className="v2-tag v2-num">{group.items.length}</span>
                </div>
                {group.items.map((ideo) => {
                  const isActive = activeIdeology?.key === ideo.key;
                  const name = entityText(i18n, ideo, "name", ideo.key);
                  const desc = cleanGameDescriptionText(
                    entityText(i18n, ideo, "description", ""),
                    i18n,
                    textLookup,
                  );
                  const icon = resolveIdeologyIconUrl(ideo.icon, route.siteId);
                  const modChange = route.siteId !== "vic3" ? normalizeModChange(ideo, route.siteId) : null;
                  const lawGroupsPreview = [...new Set((ideo.law_stances || ideo.stances || []).map((s) => s.law_group_key).filter(Boolean))].slice(0, 4);

                  return (
                    <button
                      key={ideo.key}
                      type="button"
                      data-ideology-key={ideo.key}
                      title={ideo.key}
                      className={`v2-ideo-row ${isActive ? "is-active" : ""}`}
                      aria-current={isActive ? "true" : undefined}
                      onClick={() => navigate(`/ideology/${encodeURIComponent(ideo.key)}`)}
                      onKeyDown={(e) => {
                        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
                        const curIdx = orderedVisibleKeys.indexOf(ideo.key);
                        if (curIdx < 0) return;
                        const nextIdx =
                          e.key === "ArrowDown"
                            ? Math.min(orderedVisibleKeys.length - 1, curIdx + 1)
                            : Math.max(0, curIdx - 1);
                        if (nextIdx === curIdx) return;
                        e.preventDefault();
                        const nextKey = orderedVisibleKeys[nextIdx];
                        navigate(`/ideology/${encodeURIComponent(nextKey)}`);
                        window.requestAnimationFrame(() => {
                          listPaneRef.current
                            ?.querySelector<HTMLButtonElement>(`[data-ideology-key="${CSS.escape(nextKey)}"]`)
                            ?.focus();
                        });
                      }}
                    >
                      <span className="v2-ideo-row-head">
                        <img
                          className="v2-ideo-row-icon"
                          src={icon}
                          alt=""
                          loading="lazy"
                          onError={handleIdeologyIconError}
                        />
                        <span className="v2-ideo-row-title">
                          <strong>{name}</strong>
                        </span>
                        {modChange ? (
                          <span className="v2-tag is-mod">
                            {modChange.kind === "added"
                              ? t("vc.badge.added", `${modChange.source}${tLocale(locale, "v2.ui.5aee164e", " New")}`)
                              : t("vc.badge.adjusted", `${modChange.source}${tLocale(locale, "v2.ui.edae8b6a", " Adjusted")}`)}
                          </span>
                        ) : null}
                      </span>
                      {desc ? <span className="v2-ideo-row-desc">{desc}</span> : null}
                      {lawGroupsPreview.length > 0 ? (
                        <span className="v2-ideo-row-lg-preview">
                          {lawGroupsPreview.map((lgKey) => {
                            const lg = byLawGroup.get(String(lgKey));
                            return (
                              <span key={String(lgKey)} className="v2-ideo-lg-mini">
                                {lg ? entityText(i18n, lg, "name", lg.key) : String(lgKey)}
                              </span>
                            );
                          })}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </aside>

        {/* Right Detail Panel */}
        <article className="v2-card v2-ideo-detail-pane">
          {!activeIdeology ? (
            <p className="v2-muted" style={{ margin: 0 }}>
              {t("board.ideology.empty", "Select an ideology to inspect details.")}
            </p>
          ) : (
            <>
              <div className="v2-ideo-mobile-back">
                <button
                  type="button"
                  className="v2-btn is-sm"
                  onClick={() => navigate("/ideology")}
                >
                  <LucideIcon name="arrow-left" size={14} />
                  <span>{tLocale(locale, "v2.ui.1309f774", "Back to Ideology List")}</span>
                </button>
              </div>

              {isActiveOutOfFilter ? (
                <div className="v2-ideo-filter-mismatch" role="status">
                  <span>
                    {tLocale(locale, "v2.ui.b55948b7", "This ideology does not match the active filters on the left.")}
                  </span>
                  <div className="v2-ideo-filter-mismatch-actions">
                    {filtered[0] ? (
                      <button
                        type="button"
                        className="v2-btn is-sm"
                        onClick={() => navigate(`/ideology/${encodeURIComponent(filtered[0].key)}`)}
                      >
                        {tLocale(locale, "v2.ui.090b07b0", "View first match ({v0})", { v0: entityText(i18n, filtered[0], "name", filtered[0].key) })}
                      </button>
                    ) : null}
                    <button type="button" className="v2-btn is-sm" onClick={resetAllFilters}>
                      {tLocale(locale, "v2.ui.e603430e", "Reset filters")}
                    </button>
                  </div>
                </div>
              ) : null}

              <header className="v2-ideo-detail-head">
                <img
                  key={activeIdeology.key}
                  className="v2-ideo-detail-icon"
                  src={resolveIdeologyIconUrl(activeIdeology.icon, route.siteId)}
                  alt=""
                  onError={handleIdeologyIconError}
                />
                <div className="v2-ideo-detail-title">
                  <h1>{entityText(i18n, activeIdeology, "name", activeIdeology.key)}</h1>
                  <div className="v2-ideo-detail-meta">
                    <span className="v2-tag">{typeLabel(getIdeologyTypeKey(activeIdeology))}</span>
                    <code className="v2-mono">{activeIdeology.key}</code>
                    {activeIdeology.source_file ? (
                      <code className="v2-mono" title={formatGameSourcePath(activeIdeology.source_file)}>
                        {formatGameSourcePath(activeIdeology.source_file)}
                      </code>
                    ) : null}
                    {(() => {
                      const mc = route.siteId !== "vic3" ? normalizeModChange(activeIdeology, route.siteId) : null;
                      if (!mc) return null;
                      return (
                        <span className="v2-tag is-mod">
                          {mc.kind === "added"
                            ? t("vc.badge.added", `${mc.source}${tLocale(locale, "v2.ui.5aee164e", " New")}`)
                            : t("vc.badge.adjusted", `${mc.source}${tLocale(locale, "v2.ui.edae8b6a", " Adjusted")}`)}
                        </span>
                      );
                    })()}
                    {activeIdeology.country_coverage_count != null &&
                    activeIdeology.country_coverage_count > 0 ? (
                      <span className="v2-muted v2-num" style={{ fontSize: "var(--text-xs)" }}>
                        {tLocale(locale, "v2.ui.f3dbfd4d", "{v0} starting countries", { v0: activeIdeology.country_coverage_count })}
                      </span>
                    ) : null}
                  </div>
                </div>
              </header>

              {/* Related Interest Groups */}
              {activeUsage && activeUsage.allInterestGroupKeys.length > 0 ? (
                <div className="v2-ideo-related-igs">
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {t("nav.interestGroup", "Interest Groups")}
                  </span>
                  <div className="v2-pill-flow">
                    {activeUsage.allInterestGroupKeys.slice(0, 8).map((igKey) => {
                      const ig = byInterestGroup.get(igKey);
                      const label = ig ? entityText(i18n, ig, "name", igKey) : igKey;
                      const icon = interestGroupIconUrl(ig?.texture || ig?.icon);
                      return (
                        <EntityPill
                          key={igKey}
                          colorGroup={5}
                          iconSrc={icon}
                          label={label}
                          interactive={canNavIg}
                          href={canNavIg ? buildHref(`/interest-group/${encodeURIComponent(igKey)}`) : undefined}
                          onClick={
                            canNavIg
                              ? () => navigate(`/interest-group/${encodeURIComponent(igKey)}`)
                              : undefined
                          }
                        />
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* Description */}
              {(() => {
                const desc = cleanGameDescriptionText(
                  entityText(i18n, activeIdeology, "description", ""),
                  i18n,
                  textLookup,
                );
                return desc ? <p className="v2-ideo-desc">{desc}</p> : null;
              })()}

              {/* 5-level Law Stances Matrix (Frozen 4.1 polarity exception on ideology page) */}
              <section className="v2-ideo-section">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                  <h2 style={{ margin: 0 }}>{tLocale(locale, "v2.ui.f01ba8f8", "Law Stances")}</h2>
                  {activeStanceGroups.length > 0 ? (
                    <button
                      type="button"
                      className="v2-wide-expand-btn"
                      title={t("v2.dialog.expandOverview", "Open wide overview")}
                      onClick={() => setStanceModalOpen(true)}
                    >
                      <LucideIcon name="maximize-2" size={13} />
                      <span>{t("v2.dialog.expandView", "Wide View")}</span>
                    </button>
                  ) : null}
                </div>
                {activeStanceGroups.length === 0 ? (
                  <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                    {t("board.ideology.noLawStances", "No law stance data.")}
                  </p>
                ) : (
                  <div className="v2-ideo-stance-grid">
                    {activeStanceGroups.map((grp) => (
                      <section key={grp.groupKey} className="v2-ideo-stance-card">
                        <h3>
                          {t("board.ideology.stanceToward", tLocale(locale, "v2.ui.60d7b89f", "Stance on {v0}", { v0: grp.groupName }), {
                            group: grp.groupName,
                          })}
                        </h3>
                        <div className="v2-ideo-stance-lines">
                          {grp.byStance.map((row) => (
                            <div key={row.stance} className={`v2-ideo-stance-line ${stanceCssClass(row.stance)}`}>
                              <span className="v2-ideo-stance-label">{stanceLabel(row.stance)}</span>
                              <div className="v2-ideo-stance-laws">
                                {row.laws.map((lawItem) => {
                                  const lawIcon = resolveLawIconUrl(lawItem.lawRecord?.icon, route.siteId);
                                  return (
                                    <button
                                      key={lawItem.lawKey}
                                      type="button"
                                      className={`v2-ideo-law-btn ${stanceCssClass(row.stance)}`}
                                      disabled={!canNavLaw}
                                      onClick={() =>
                                        canNavLaw && navigate(`/law/${encodeURIComponent(lawItem.lawKey)}`)
                                      }
                                    >
                                      {lawIcon ? (
                                        <img
                                          src={lawIcon}
                                          alt=""
                                          loading="lazy"
                                          onError={(e) => {
                                            e.currentTarget.style.display = "none";
                                          }}
                                        />
                                      ) : null}
                                      <span>{lawItem.lawName}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>
                    ))}
                  </div>
                )}
                <WideDialog
                  open={stanceModalOpen}
                  onClose={() => setStanceModalOpen(false)}
                  title={`${entityText(i18n, activeIdeology, "name", activeIdeology.key)} · ${tLocale(locale, "v2.ui.f01ba8f8", "Law Stances")}`}
                  subtitle={activeIdeology.key}
                  icon="scale"
                  maxWidth={1180}
                >
                  <div className="v2-ideo-stance-grid">
                    {activeStanceGroups.map((grp) => (
                      <section key={`wide-ig:${grp.groupKey}`} className="v2-ideo-stance-card">
                        <h3>
                          {t("board.ideology.stanceToward", tLocale(locale, "v2.ui.60d7b89f", "Stance on {v0}", { v0: grp.groupName }), {
                            group: grp.groupName,
                          })}
                        </h3>
                        <div className="v2-ideo-stance-lines">
                          {grp.byStance.map((row) => (
                            <div key={row.stance} className={`v2-ideo-stance-line ${stanceCssClass(row.stance)}`}>
                              <span className="v2-ideo-stance-label">{stanceLabel(row.stance)}</span>
                              <div className="v2-ideo-stance-laws">
                                {row.laws.map((lawItem) => {
                                  const lawIcon = resolveLawIconUrl(lawItem.lawRecord?.icon, route.siteId);
                                  return (
                                    <button
                                      key={lawItem.lawKey}
                                      type="button"
                                      className={`v2-ideo-law-btn ${stanceCssClass(row.stance)}`}
                                      disabled={!canNavLaw}
                                      onClick={() => {
                                        if (!canNavLaw) return;
                                        setStanceModalOpen(false);
                                        navigate(`/law/${encodeURIComponent(lawItem.lawKey)}`);
                                      }}
                                    >
                                      {lawIcon ? (
                                        <img
                                          src={lawIcon}
                                          alt=""
                                          loading="lazy"
                                          onError={(e) => {
                                            e.currentTarget.style.display = "none";
                                          }}
                                        />
                                      ) : null}
                                      <span>{lawItem.lawName}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>
                    ))}
                  </div>
                </WideDialog>
              </section>

              {/* Unlock Technologies & Journal Entries */}
              {(activeIdeology.unlock_technologies?.length || 0) > 0 ||
              (activeIdeology.unlock_journal_entries?.length || 0) > 0 ? (
                <section className="v2-ideo-section">
                  <h2>{t("board.ideology.unlockSources", "Unlock Sources")}</h2>
                  <div className="v2-pill-flow">
                    {(activeIdeology.unlock_technologies || []).map((item) => {
                      const key = typeof item === "string" ? item : item.key;
                      const tech = byTech.get(key);
                      const label = entityText(i18n, tech || (typeof item === "string" ? { key } : item), "name", key);
                      return (
                        <EntityPill
                          key={`tech:${key}`}
                          colorGroup={7}
                          iconSrc={technologyIconUrl(tech?.icon)}
                          label={label}
                          interactive={false}
                        />
                      );
                    })}
                    {(activeIdeology.unlock_journal_entries || []).map((item) => {
                      const key = typeof item === "string" ? item : item.key;
                      const je = byJournal.get(key) || byJournal.get(`je_${key}`);
                      const resolvedKey = byJournal.has(key) ? key : byJournal.has(`je_${key}`) ? `je_${key}` : key;
                      const label =
                        je?.title ||
                        entityText(i18n, typeof item === "string" ? { key } : item, "name", key);
                      const canNavJournal = isRouteSupportedBySite(manifest, "/journal");
                      const jeRoute = `/journal/${encodeURIComponent(resolvedKey)}`;
                      return (
                        <EntityPill
                          key={`je:${key}`}
                          colorGroup={11}
                          label={label}
                          interactive={canNavJournal}
                          href={canNavJournal ? buildHref(jeRoute) : undefined}
                          onClick={canNavJournal ? () => navigate(jeRoute) : undefined}
                        />
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {/* Detailed Source Rules (grouped by source kind, with action, file path & PDX interpreter) */}
              {groupedUnlockSources.length > 0 ? (
                <section className="v2-ideo-section">
                  <h2>{t("board.ideology.source", "Sources")}</h2>
                  <dl className="v2-field-dl is-compact">
                    {groupedUnlockSources.map(([kind, sources]) => {
                      const kindLabel = t(`enum.ideologySourceKind.${kind}`, kind);
                      return (
                        <div key={kind} className="v2-field-row">
                          <dt>{kindLabel}</dt>
                          <dd className="v2-ideo-source-group-list">
                            {sources.map((src, idx) => {
                              const ig = src.kind === "interest_group_flavor" ? byInterestGroup.get(src.source_key) : null;
                              const je =
                                src.kind === "event_or_journal"
                                  ? byJournal.get(src.source_key) || byJournal.get(`je_${src.source_key}`)
                                  : null;
                              const ev = src.kind === "event_or_journal" ? byEvent.get(src.source_key) : null;
                              const srcRel = formatGameSourcePath(src.source_file);
                              const rawName = entityText(i18n, src, "sourceName", src.source_key);
                              const showFile = srcRel && fileBaseName(srcRel).replace(/\.txt$/i, "") !== rawName;
                              const normalizedCond = normalizeMultiBlockTriggerRaw(src.condition_raw);
                              const actionLabel =
                                src.action === "add_ideology"
                                  ? { text: t("board.ideology.added", "Add"), cls: "is-positive" }
                                  : src.action === "remove_ideology"
                                    ? { text: t("board.ideology.removed", "Remove"), cls: "is-negative" }
                                    : null;
                              return (
                                <div key={`${src.source_key}:${idx}`} className="v2-ideo-source-entry">
                                  <div className="v2-ideo-source-dd">
                                    {actionLabel ? (
                                      <span className={`v2-tag ${actionLabel.cls}`}>{actionLabel.text}</span>
                                    ) : null}
                                    {ig ? (
                                      <EntityPill
                                        colorGroup={5}
                                        iconSrc={interestGroupIconUrl(ig.texture || ig.icon)}
                                        label={entityText(i18n, ig, "name", ig.key)}
                                        interactive={canNavIg}
                                        href={canNavIg ? buildHref(`/interest-group/${encodeURIComponent(ig.key)}`) : undefined}
                                        onClick={
                                          canNavIg
                                            ? () => navigate(`/interest-group/${encodeURIComponent(ig.key)}`)
                                            : undefined
                                        }
                                      />
                                    ) : je ? (
                                      <EntityPill colorGroup={11} label={je.title} interactive={false} />
                                    ) : ev ? (
                                      <EntityPill
                                        colorGroup={11}
                                        label={
                                          (isEn ? ev.locales?.en?.title : ev.locales?.zhHans?.title) ||
                                          ev.locales?.en?.title ||
                                          src.source_key
                                        }
                                        interactive={false}
                                      />
                                    ) : (
                                      <span>{rawName}</span>
                                    )}
                                    {showFile ? (
                                      <code className="v2-mono v2-muted" title={srcRel}>
                                        {srcRel}
                                      </code>
                                    ) : null}
                                  </div>
                                  {normalizedCond ? (
                                    <PdxScriptCard
                                      scope="country"
                                      inline
                                      sections={[
                                        {
                                          key: `ideo-src-${kind}-${idx}`,
                                          title: t("board.law.conditionScript", "Condition"),
                                          raw: normalizedCond,
                                          scope: "country",
                                          mode: "trigger",
                                        },
                                      ]}
                                    />
                                  ) : null}
                                </div>
                              );
                            })}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </section>
              ) : null}

              {/* Unassigned Flavor Definition */}
              {activeIdeology.flavor_definition_status === "unassigned" ? (
                <section className="v2-ideo-section">
                  <h2>{t("board.ideology.flavorDefinition", "Flavor Definition")}</h2>
                  <p className="v2-muted" style={{ margin: "0 0 8px", fontSize: "var(--text-sm)" }}>
                    {entityText(
                      i18n,
                      activeIdeology,
                      "flavorDefinitionNote",
                      tLocale(locale, "v2.ui.013cab05", "Flavor ideology definition; currently unassigned to any interest group in script."),
                    )}
                  </p>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <span className="v2-tag">{t("board.ideology.unassigned", "Unassigned")}</span>
                    {activeIdeology.source_file ? (
                      <code className="v2-mono v2-muted">{fileBaseName(activeIdeology.source_file)}</code>
                    ) : null}
                  </div>
                </section>
              ) : null}

              {/* Occurrence & Replacement Chain */}
              {activeUsage && activeUsage.flavorUsage.length > 0 ? (
                <section className="v2-ideo-section">
                  <h2>{t("board.ideology.occurrenceAndReplacement", "Occurrence & Replacement")}</h2>
                  <div className="v2-ideo-replacement-list">
                    {activeUsage.flavorUsage.map((rule, idx) => {
                      const rowId = `${rule.kind}:${rule.ideologyKey}:${idx}`;
                      const isExpanded = expandedCountryRows.has(rowId);
                      const visibleTags =
                        rule.countries.length > COUNTRY_COLLAPSE_LIMIT && !isExpanded
                          ? rule.countries.slice(0, COUNTRY_COLLAPSE_LIMIT)
                          : rule.countries;
                      const otherIdeo = rule.ideologyKey ? byIdeology.get(rule.ideologyKey) : null;
                      const ruleLabel = t(
                        `enum.ideologyFlavorUsage.${rule.kind}`,
                        rule.kind === "replaces"
                          ? tLocale(locale, "v2.ui.4c2dcc18", "Replaces")
                          : rule.kind === "replaced_by"
                            ? tLocale(locale, "v2.ui.86b73ed5", "Replaced by")
                            : rule.kind === "added"
                              ? tLocale(locale, "v2.ui.c5d4774e", "Added in")
                              : tLocale(locale, "v2.ui.414324fd", "Removed in"),
                      );

                      return (
                        <div key={rowId} className="v2-ideo-replacement-row">
                          <div className="v2-ideo-replacement-head">
                            <span className="v2-tag">{ruleLabel}</span>
                            {otherIdeo ? (
                              <EntityPill
                                colorGroup={9}
                                iconSrc={resolveIdeologyIconUrl(otherIdeo.icon, route.siteId)}
                                label={entityText(i18n, otherIdeo, "name", otherIdeo.key)}
                                href={buildHref(`/ideology/${encodeURIComponent(otherIdeo.key)}`)}
                                onClick={() => navigate(`/ideology/${encodeURIComponent(otherIdeo.key)}`)}
                              />
                            ) : null}
                            <span className="v2-muted v2-num" style={{ fontSize: "var(--text-xs)" }}>
                              {rule.countries.length} {tLocale(locale, "v2.ui.5a227a92", "countries")}
                            </span>
                          </div>
                          <div className="v2-pill-flow">
                            {visibleTags.map((tag) => {
                              const c = byTag.get(tag);
                              const cLabel = c
                                ? getCountryDisplayName(c, countryNameCtx).displayName || entityText(i18n, c, "name", tag)
                                : tag;
                              return (
                                <EntityPill
                                  key={tag}
                                  colorGroup={1}
                                  tagPrefix={tag}
                                  label={cLabel}
                                  interactive={canNavCountry}
                                  href={canNavCountry ? buildHref(`/country/${encodeURIComponent(tag)}`) : undefined}
                                  onClick={
                                    canNavCountry
                                      ? () => navigate(`/country/${encodeURIComponent(tag)}`)
                                      : undefined
                                  }
                                />
                              );
                            })}
                            {rule.countries.length > COUNTRY_COLLAPSE_LIMIT ? (
                              <button
                                type="button"
                                className="v2-expand-toggle-btn"
                                onClick={() =>
                                  setExpandedCountryRows((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(rowId)) next.delete(rowId);
                                    else next.add(rowId);
                                    return next;
                                  })
                                }
                              >
                                <LucideIcon name={isExpanded ? "chevron-up" : "chevron-down"} size={13} />
                                <span>
                                  {isExpanded
                                    ? tLocale(locale, "board.stateStatistics.collapseSelected", "Collapse")
                                    : tLocale(locale, "v2.ui.801e154e", "+{v0} more", { v0: rule.countries.length - COUNTRY_COLLAPSE_LIMIT })}
                                </span>
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {/* Character Generation Requirements & Weights (Layer 3) */}
              {(activeRequirementGroups.length > 0 ||
                activeIdeology.interest_group_leader_weight ||
                activeIdeology.non_interest_group_leader_weight) ? (
                <details className="v2-pol-disclosure">
                  <summary className="v2-pol-disclosure-summary">
                    <span className="v2-pol-disclosure-title">
                      <LucideIcon name="scale" size={16} />
                      <span>{t("board.ideology.characterWeight", "Character Requirements & Weights")}</span>
                    </span>
                    <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                      {t("board.ideology.requirementsAndModifiers", "Requirements & modifiers")}
                    </span>
                  </summary>
                  <div className="v2-pol-disclosure-body" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    {activeRequirementGroups.length > 0 ? (
                      <PdxScriptCard
                        scope="country"
                        selfEntityKey={activeIdeology.key}
                        sections={[]}
                        groups={activeRequirementGroups}
                        defaultOpen
                        summaryLabel={t("board.ideology.requirements", "Character Requirements")}
                      />
                    ) : null}
                    {renderWeightEntries(
                      t("board.ideology.leaderWeight", "IG Leader Weight"),
                      activeIdeology.interest_group_leader_weight?.entries,
                      "ig",
                      activeIdeology.interest_group_leader_weight?.raw,
                    )}
                    {renderWeightEntries(
                      t("board.ideology.nonLeaderWeight", "Non-Leader Weight"),
                      activeIdeology.non_interest_group_leader_weight?.entries,
                      "country",
                      activeIdeology.non_interest_group_leader_weight?.raw,
                    )}
                  </div>
                </details>
              ) : null}
            </>
          )}
        </article>
      </div>
    </section>
  );
}
