import { useEffect, useMemo, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import {
  buildModifierReverseIndex,
  filterModifierReverseIndex,
  type ModifierAggregateEntry,
  type ModifierSourceKind,
} from "@/core/domain/reverse-index-engine";
import { entityText, formatNumber } from "@/core/i18n";
import { isRouteSupportedBySite, siteDisplayTitle } from "@/core/site-manifest";
import "@/styles/modifiers-board.css";

const SOURCE_KINDS: ReadonlyArray<{
  key: ModifierSourceKind;
  labelKey: string;
  fallback: string;
  colorGroup: 2 | 3 | 4 | 7 | 9;
}> = [
  { key: "law", labelKey: "v2.modifiers.source.law", fallback: "Laws", colorGroup: 4 },
  { key: "amendment", labelKey: "v2.modifiers.source.amendment", fallback: "Amendments", colorGroup: 4 },
  { key: "technology", labelKey: "v2.modifiers.source.technology", fallback: "Technologies", colorGroup: 7 },
  { key: "company", labelKey: "v2.modifiers.source.company", fallback: "Companies", colorGroup: 3 },
  { key: "state_trait", labelKey: "v2.modifiers.source.stateTrait", fallback: "State Traits", colorGroup: 2 },
  { key: "character_trait", labelKey: "v2.modifiers.source.characterTrait", fallback: "Character Traits", colorGroup: 9 },
];

export function ModifiersBoardPage() {
  const { route, manifest, locale, dataset, i18n, ensureChunks, navigate, buildHref, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(() => route.query.get("q") || "");
  const [sourceFilter, setSourceFilter] = useState<ModifierSourceKind | "all">(() => {
    const raw = (route.query.get("source") || "").trim() as ModifierSourceKind;
    return SOURCE_KINDS.some((s) => s.key === raw) ? raw : "all";
  });

  const routeModifierKey = useMemo(() => {
    const clean = route.routePath.replace(/^\/+/, "");
    const segs = clean.split("/");
    if (segs[0] === "modifiers" && segs[1]) {
      try {
        return decodeURIComponent(segs[1]);
      } catch {
        return segs[1];
      }
    }
    return route.query.get("key") || "";
  }, [route.routePath, route.query]);

  const [selectedKey, setSelectedKey] = useState<string>(routeModifierKey);
  const [visibleLimit, setVisibleLimit] = useState<number>(120);

  useEffect(() => {
    setVisibleLimit(120);
  }, [search, sourceFilter]);

  useEffect(() => {
    if (routeModifierKey) setSelectedKey(routeModifierKey);
  }, [routeModifierKey]);

  useEffect(() => {
    const q = route.query.get("q");
    if (q !== null) setSearch(q);
  }, [route.query]);

  useEffect(() => {
    const siteName = siteDisplayTitle(manifest, locale);
    const title = t("v2.modifiers.pageTitle", "Modifier & Trait Reverse Lookup");
    document.title = `${title} - ${siteName}`;
  }, [manifest, locale, t]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const chunks: string[] = [];
    if (isRouteSupportedBySite(manifest, "/law")) chunks.push("law");
    if (isRouteSupportedBySite(manifest, "/technology")) chunks.push("technology");
    if (isRouteSupportedBySite(manifest, "/company")) chunks.push("company");
    if (isRouteSupportedBySite(manifest, "/region")) chunks.push("region");
    if (isRouteSupportedBySite(manifest, "/character")) chunks.push("character");

    ensureChunks(chunks)
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks, manifest]);

  const allEntries = useMemo(
    () => buildModifierReverseIndex(dataset, i18n, locale),
    [dataset, i18n, locale],
  );

  // Neutral symbol suffix only for display names that collide across multiple modifier keys.
  const duplicateSuffixMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of allEntries) {
      counts.set(entry.displayName, (counts.get(entry.displayName) || 0) + 1);
    }
    const suffixes = new Map<string, string>();
    for (const entry of allEntries) {
      if ((counts.get(entry.displayName) || 0) <= 1) continue;
      if (entry.isBoolean) {
        suffixes.set(entry.key, "(0/1)");
      } else if (entry.isPercent) {
        suffixes.set(entry.key, "(%)");
      } else {
        suffixes.set(entry.key, "(+)");
      }
    }
    return suffixes;
  }, [allEntries]);

  const filteredEntries = useMemo(
    () => filterModifierReverseIndex(allEntries, { query: search, sourceKind: sourceFilter }),
    [allEntries, search, sourceFilter],
  );

  const activeEntry: ModifierAggregateEntry | null = useMemo(() => {
    if (selectedKey) {
      const exact = allEntries.find((e) => e.key === selectedKey);
      if (exact) return exact;
    }
    return filteredEntries[0] || allEntries[0] || null;
  }, [selectedKey, allEntries, filteredEntries]);

  const kindLabelMap = useMemo(() => {
    const m = new Map<ModifierSourceKind, string>();
    for (const item of SOURCE_KINDS) {
      m.set(item.key, t(item.labelKey, item.fallback));
    }
    return m;
  }, [t]);

  const techByKey = useMemo(
    () => new Map((dataset?.technologies || []).map((tr) => [tr.key, tr])),
    [dataset?.technologies],
  );

  const formatContextLabel = (subLabel?: string): string => {
    if (!subLabel) return "—";
    const keyMap: Record<string, [string, string]> = {
      institution: ["v2.modifiers.ctx.institution", "Per Institution Level"],
      sponsor: ["v2.modifiers.ctx.sponsor", "Amendment Sponsor"],
      prosperity: ["v2.modifiers.ctx.prosperity", "Prosperity Bonus"],
      character: ["v2.modifiers.ctx.character", "Character"],
      character_modifier: ["v2.modifiers.ctx.character", "Character"],
      command: ["v2.modifiers.ctx.command", "Commander"],
      command_modifier: ["v2.modifiers.ctx.command", "Commander"],
      country: ["v2.modifiers.ctx.country", "Country"],
      country_modifier: ["v2.modifiers.ctx.country", "Country"],
      interest_group: ["v2.modifiers.ctx.interestGroup", "Interest Group"],
      interest_group_modifier: ["v2.modifiers.ctx.interestGroup", "Interest Group"],
      agitator: ["v2.modifiers.ctx.agitator", "Agitator"],
      agitator_modifier: ["v2.modifiers.ctx.agitator", "Agitator"],
      battle: ["v2.modifiers.ctx.battle", "Battle"],
      executive: ["v2.modifiers.ctx.executive", "Executive"],
      executive_modifier: ["v2.modifiers.ctx.executive", "Executive"],
      tech: ["v2.modifiers.ctx.tech", "Technology Trigger"],
    };
    const hit = keyMap[subLabel];
    if (hit) return t(hit[0], hit[1]);
    const techRec = techByKey.get(subLabel);
    if (techRec) {
      return `${t("v2.modifiers.ctx.techPrefix", "Tech:")} ${entityText(i18n, techRec, "name", subLabel)}`;
    }
    return subLabel;
  };

  const visibleOccurrences = useMemo(() => {
    if (!activeEntry) return [];
    if (sourceFilter === "all") return activeEntry.occurrences;
    return activeEntry.occurrences.filter((o) => o.sourceKind === sourceFilter);
  }, [activeEntry, sourceFilter]);

  const handleSelectModifier = (modKey: string) => {
    setSelectedKey(modKey);
    const params = new URLSearchParams();
    if (search.trim()) params.set("q", search.trim());
    if (sourceFilter !== "all") params.set("source", sourceFilter);
    navigate(`/modifiers/${encodeURIComponent(modKey)}`, {
      query: params,
      replace: true,
    });
  };

  return (
    <section className="v2-mod-shell" aria-label={t("v2.modifiers.pageTitle", "Modifier & Trait Reverse Lookup")}>
      <header className="v2-mod-header">
        <div className="v2-mod-header-top">
          <div>
            <h1 className="v2-mod-title">
              <LucideIcon name="sparkles" size={20} />
              <span>{t("v2.modifiers.pageTitle", "Modifier & Trait Reverse Lookup")}</span>
            </h1>
            <p className="v2-muted v2-mod-lead">
              {t(
                "v2.modifiers.pageLead",
                "Trace every source of a modifier across laws, amendments, technologies, company prosperity, state traits, and character traits.",
              )}
            </p>
          </div>
          <div className="v2-mod-stats tnum">
            <span className="v2-tag">
              {t("v2.modifiers.totalCount", "{count} modifiers", {
                count: formatNumber(allEntries.length, locale, 0),
              })}
            </span>
          </div>
        </div>

        <div className="v2-mod-controls">
          <div className="v2-mod-search-wrap">
            <LucideIcon name="search" size={15} />
            <input
              type="search"
              className="v2-input v2-mod-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(
                "v2.modifiers.searchPlaceholder",
                "Search modifier name, script key, or source entity…",
              )}
              aria-label={t("v2.modifiers.searchAria", "Search modifiers")}
            />
          </div>

          <div className="v2-mod-filter-chips" role="group" aria-label={t("v2.modifiers.filterSourceAria", "Filter by source category")}>
            <button
              type="button"
              className={`v2-btn is-sm ${sourceFilter === "all" ? "is-primary" : ""}`}
              aria-pressed={sourceFilter === "all"}
              onClick={() => setSourceFilter("all")}
            >
              {t("v2.modifiers.source.all", "All Sources")}
            </button>
            {SOURCE_KINDS.map((item) => (
              <button
                key={item.key}
                type="button"
                className={`v2-btn is-sm ${sourceFilter === item.key ? "is-primary" : ""}`}
                aria-pressed={sourceFilter === item.key}
                onClick={() => setSourceFilter(item.key)}
              >
                {t(item.labelKey, item.fallback)}
              </button>
            ))}
          </div>
        </div>
      </header>

      {loading && allEntries.length === 0 ? (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {t("v2.modifiers.loading", "Indexing cross-entity modifiers across laws, technologies, companies, and traits…")}
          </p>
        </div>
      ) : (
        <div className="v2-mod-layout">
          {/* Left list */}
          <aside className="v2-mod-list-pane" aria-label={t("v2.modifiers.listAria", "Modifier list")}>
            <div className="v2-mod-list-meta tnum">
              <span>
                {t("v2.modifiers.matchedCount", "Showing {shown} of {total}", {
                  shown: formatNumber(Math.min(filteredEntries.length, visibleLimit), locale, 0),
                  total: formatNumber(filteredEntries.length, locale, 0),
                })}
              </span>
            </div>
            <div className="v2-mod-list-scroll">
              {filteredEntries.length === 0 ? (
                <p className="v2-muted" style={{ padding: "12px", margin: 0, fontSize: "var(--text-sm)" }}>
                  {t("v2.modifiers.empty", "No matching modifiers found.")}
                </p>
              ) : (
                <>
                  {filteredEntries.slice(0, visibleLimit).map((entry) => {
                    const isActive = activeEntry?.key === entry.key;
                    const suffix = duplicateSuffixMap.get(entry.key);
                    return (
                      <button
                        key={entry.key}
                        type="button"
                        className={`v2-mod-list-item ${isActive ? "is-active" : ""}`}
                        aria-current={isActive ? "true" : undefined}
                        onClick={() => handleSelectModifier(entry.key)}
                      >
                        <div className="v2-mod-list-item-main">
                          <strong>
                            {entry.displayName}
                            {suffix ? <span className="v2-mod-suffix"> {suffix}</span> : null}
                          </strong>
                          <code className="v2-mod-key-code">{entry.key}</code>
                        </div>
                        <span className="v2-tag tnum">{entry.totalSources}</span>
                      </button>
                    );
                  })}
                  {filteredEntries.length > visibleLimit ? (
                    <div style={{ padding: "10px 12px", display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="v2-btn is-sm"
                        style={{ flex: 1 }}
                        onClick={() => setVisibleLimit((v) => v + 200)}
                      >
                        {t("v2.modifiers.loadMore", "Load More (+{n})", {
                          n: Math.min(200, filteredEntries.length - visibleLimit),
                        })}
                      </button>
                      <button
                        type="button"
                        className="v2-btn is-sm"
                        onClick={() => setVisibleLimit(filteredEntries.length)}
                      >
                        {t("v2.modifiers.showAll", "Show All ({total})", {
                          total: filteredEntries.length,
                        })}
                      </button>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </aside>

          {/* Right detail */}
          <div className="v2-mod-detail-pane">
            {activeEntry ? (
              <div className="v2-card v2-mod-detail-card">
                <div className="v2-mod-detail-head">
                  <div>
                    <h2 className="v2-mod-detail-title">
                      {activeEntry.displayName}
                      {duplicateSuffixMap.get(activeEntry.key) ? (
                        <span className="v2-mod-suffix"> {duplicateSuffixMap.get(activeEntry.key)}</span>
                      ) : null}
                    </h2>
                    <div className="v2-mod-detail-meta">
                      <code className="v2-mod-key-code">{activeEntry.key}</code>
                      <button
                        type="button"
                        className="v2-btn is-sm"
                        style={{ height: 24, fontSize: "12px" }}
                        onClick={() => navigate("/loc", { query: { q: activeEntry.key } })}
                      >
                        <LucideIcon name="languages" size={12} />
                        <span>{t("v2.modifiers.lookupInLoc", "Inspect in /loc")}</span>
                      </button>
                    </div>
                  </div>
                  <div className="v2-mod-kind-badges">
                    {SOURCE_KINDS.map((sk) => {
                      const cnt = activeEntry.byKindCounts[sk.key] || 0;
                      if (cnt <= 0) return null;
                      return (
                        <span key={sk.key} className="v2-tag tnum">
                          {kindLabelMap.get(sk.key)} ×{cnt}
                        </span>
                      );
                    })}
                  </div>
                </div>

                <div className="v2-mod-table-wrap">
                  <table className="v2-mod-table">
                    <thead>
                      <tr>
                        <th>{t("v2.modifiers.colCategory", "Category")}</th>
                        <th>{t("v2.modifiers.colSource", "Source Entity")}</th>
                        <th>{t("v2.modifiers.colContext", "Context")}</th>
                        <th className="is-num">{t("v2.modifiers.colValue", "Value")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleOccurrences.map((occ) => {
                        const valClass =
                          occ.tone === "positive"
                            ? "v2-delta-pos"
                            : occ.tone === "negative"
                              ? "v2-delta-neg"
                              : "";
                        return (
                          <tr key={occ.id}>
                            <td>
                              <span className="v2-tag">{kindLabelMap.get(occ.sourceKind)}</span>
                            </td>
                            <td>
                              <EntityPill
                                label={occ.entityName}
                                colorGroup={occ.colorGroup}
                                href={buildHref(occ.routePath)}
                                onClick={(e) => {
                                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                                  e.preventDefault();
                                  navigate(occ.routePath);
                                }}
                              />
                            </td>
                            <td className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                              {formatContextLabel(occ.subLabel)}
                            </td>
                            <td className={`is-num tnum ${valClass}`}>
                              <strong>{occ.valueText}</strong>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="v2-card">
                <p className="v2-muted" style={{ margin: 0 }}>
                  {t("v2.modifiers.selectHint", "Select a modifier on the left to inspect all sources.")}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
