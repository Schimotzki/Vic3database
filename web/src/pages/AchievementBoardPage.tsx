import { isChineseLocale } from "@/core/locales-config";
import { useEffect, useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard } from "@/components/PdxScriptCard";
import { useApp } from "@/core/app-context";
import {
  ACHIEVEMENT_DLC_CATALOG,
  ACHIEVEMENT_GROUP_ORDER,
  cleanAchievementLocText,
  filterAchievements,
  getAchievementGroupLabel,
  getAchievementIconUrl,
  getAchievementModChange,
  groupAchievementsByDifficulty,
  parseAchievementRoute,
  resolveAchievementDlc,
} from "@/core/domain/achievement-engine";
import { buildCountryDisplayNameLookup } from "@/core/domain/state-statistics-engine";
import { entityText, formatNumber, tLocale, pickBilingualText } from "@/core/i18n";
import { isRouteSupportedBySite, siteDisplayTitle } from "@/core/site-manifest";
import {
  parseAchievedProgressJson,
  serializeAchievedProgress,
  useAchievedAchievements,
} from "@/core/site-preferences";
import type { AchievementRecord } from "@/core/types";
import "@/styles/achievement-board.css";

const VALID_GROUP_SET = new Set<string>(ACHIEVEMENT_GROUP_ORDER);
const VALID_DLC_SET = new Set<string>(ACHIEVEMENT_DLC_CATALOG.map((d) => d.id));
const ACH_VIEW_STORAGE_KEY = "vicdata-achievement-view";

type AchievementViewMode = "wall" | "list";

function readStoredAchievementView(): AchievementViewMode {
  if (typeof window === "undefined") return "wall";
  try {
    return window.localStorage.getItem(ACH_VIEW_STORAGE_KEY) === "list" ? "list" : "wall";
  } catch {
    return "wall";
  }
}

function persistAchievementView(mode: AchievementViewMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ACH_VIEW_STORAGE_KEY, mode);
  } catch {
    // Ignore storage access errors
  }
}

export function AchievementBoardPage() {
  const {
    route,
    manifest,
    locale,
    dataset,
    i18n,
    ensureChunks,
    navigate,
    buildHref,
    t,
  } = useApp();
  const isEn = !isChineseLocale(locale);
  const canCountry = isRouteSupportedBySite(manifest, "/country");

  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState(() => route.query.get("q") || "");
  const [groupFilter, setGroupFilter] = useState<string>(() => {
    const raw = (route.query.get("diff") || "").trim();
    return VALID_GROUP_SET.has(raw) ? raw : "all";
  });
  const [dlcFilter, setDlcFilter] = useState<string>(() => {
    const raw = (route.query.get("dlc") || "").trim();
    return VALID_DLC_SET.has(raw) ? raw : "all";
  });
  const [onlyRequiresDlc, setOnlyRequiresDlc] = useState(
    () => route.query.get("reqDlc") === "1" || route.query.get("reqDlc") === "true",
  );
  const [onlyHasCountries, setOnlyHasCountries] = useState(
    () => route.query.get("countryOnly") === "1" || route.query.get("countryOnly") === "true",
  );
  const [progressFilter, setProgressFilter] = useState<"all" | "todo" | "done">(() => {
    const raw = (route.query.get("progress") || "").trim();
    return raw === "todo" || raw === "done" ? raw : "all";
  });
  const [viewMode, setViewMode] = useState<AchievementViewMode>(() => {
    const raw = (route.query.get("view") || "").trim().toLowerCase();
    if (raw === "wall" || raw === "list") return raw;
    return readStoredAchievementView();
  });
  const [ioNotice, setIoNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const ioTimerRef = useRef<number | null>(null);
  const { achievedKeys, toggleAchieved, importAchieved } = useAchievedAchievements();

  useEffect(() => {
    return () => {
      if (ioTimerRef.current !== null) window.clearTimeout(ioTimerRef.current);
    };
  }, []);

  const parsedRoute = useMemo(() => parseAchievementRoute(route.routePath), [route.routePath]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const chunks = ["achievement"];
    if (canCountry) chunks.push("country");
    if (dataset?.index?.chunks?.region) chunks.push("region");
    if (dataset?.index?.chunks?.law) chunks.push("law");
    if (dataset?.index?.chunks?.technology) chunks.push("technology");
    ensureChunks(chunks)
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks, canCountry, dataset?.index?.chunks]);

  const achievements = dataset?.achievements || [];
  const countries = dataset?.countries || [];

  const countryNameByTag = useMemo(
    () => buildCountryDisplayNameLookup(countries, i18n),
    [countries, i18n],
  );

  const achByKey = useMemo(
    () => new Map(achievements.map((a) => [a.key, a])),
    [achievements],
  );

  const groupTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of achievements) {
      map.set(a.group_key, (map.get(a.group_key) || 0) + 1);
    }
    return map;
  }, [achievements]);

  const dlcCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of achievements) {
      const id = resolveAchievementDlc(a).meta.id;
      map.set(id, (map.get(id) || 0) + 1);
    }
    return map;
  }, [achievements]);

  const filtered = useMemo(() => {
    const base = filterAchievements(
      achievements,
      {
        query: searchQuery,
        groupKey: groupFilter,
        dlcId: dlcFilter,
        onlyRequiresDlc,
        onlyHasCountries,
      },
      i18n,
      countryNameByTag,
    );
    if (progressFilter === "done") return base.filter((a) => achievedKeys.has(a.key));
    if (progressFilter === "todo") return base.filter((a) => !achievedKeys.has(a.key));
    return base;
  }, [
    achievements,
    searchQuery,
    groupFilter,
    dlcFilter,
    onlyRequiresDlc,
    onlyHasCountries,
    progressFilter,
    achievedKeys,
    i18n,
    countryNameByTag,
  ]);

  const grouped = useMemo(() => groupAchievementsByDifficulty(filtered), [filtered]);

  const activeAchievement: AchievementRecord | null = useMemo(() => {
    if (parsedRoute.selectedKey && achByKey.has(parsedRoute.selectedKey)) {
      return achByKey.get(parsedRoute.selectedKey) || null;
    }
    if (viewMode === "wall") return null;
    return filtered[0] || null;
  }, [parsedRoute.selectedKey, achByKey, filtered, viewMode]);

  // Document title per AGENTS.md 3.4 sub-board rule
  useEffect(() => {
    const siteTitle = siteDisplayTitle(manifest, locale);
    const boardLabel = t("nav.achievement", "Achievements");
    if (parsedRoute.selectedKey && activeAchievement) {
      const achName = entityText(i18n, activeAchievement, "name", activeAchievement.key);
      document.title = `${achName} - ${boardLabel} - ${siteTitle}`;
    } else {
      document.title = `${boardLabel} - ${siteTitle}`;
    }
  }, [manifest, locale, parsedRoute.selectedKey, activeAchievement, i18n, isEn, t]);

  // Silently sync achievement filters & view mode to URL query via replaceState for shareable views
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const setOrDel = (k: string, val: string) => {
      if (val) params.set(k, val);
      else params.delete(k);
    };
    setOrDel("q", searchQuery.trim());
    setOrDel("diff", groupFilter !== "all" ? groupFilter : "");
    setOrDel("dlc", dlcFilter !== "all" ? dlcFilter : "");
    setOrDel("reqDlc", onlyRequiresDlc ? "1" : "");
    setOrDel("countryOnly", onlyHasCountries ? "1" : "");
    setOrDel("progress", progressFilter !== "all" ? progressFilter : "");
    setOrDel("view", viewMode === "list" ? "list" : "");
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
    const curUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== curUrl) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, [searchQuery, groupFilter, dlcFilter, onlyRequiresDlc, onlyHasCountries, progressFilter, viewMode]);

  const handleSwitchViewMode = (mode: AchievementViewMode) => {
    setViewMode(mode);
    persistAchievementView(mode);
  };

  const handleCloseDetail = () => {
    const curQuery = new URLSearchParams(window.location.search);
    const queryObj: Record<string, string> = {};
    curQuery.forEach((v, k) => {
      queryObj[k] = v;
    });
    navigate("/achievement", Object.keys(queryObj).length > 0 ? { query: queryObj } : undefined);
  };

  const orderedFiltered = useMemo(
    () => grouped.flatMap((g) => g.items),
    [grouped],
  );

  const activeIndexInFiltered = useMemo(
    () => (activeAchievement ? orderedFiltered.findIndex((a) => a.key === activeAchievement.key) : -1),
    [activeAchievement, orderedFiltered],
  );

  const handleStepAchievement = (delta: -1 | 1) => {
    if (orderedFiltered.length === 0) return;
    const baseIdx = activeIndexInFiltered >= 0 ? activeIndexInFiltered : 0;
    const nextIdx = (baseIdx + delta + orderedFiltered.length) % orderedFiltered.length;
    handleSelectAchievement(orderedFiltered[nextIdx].key);
  };

  // Escape closes side detail panel in photo wall mode; Left/Right arrows step between achievements
  useEffect(() => {
    if (!activeAchievement) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() || "";
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }
      if (e.key === "Escape" && viewMode === "wall" && parsedRoute.selectedKey) {
        handleCloseDetail();
      } else if (e.key === "ArrowLeft" && orderedFiltered.length > 1) {
        e.preventDefault();
        handleStepAchievement(-1);
      } else if (e.key === "ArrowRight" && orderedFiltered.length > 1) {
        e.preventDefault();
        handleStepAchievement(1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewMode, parsedRoute.selectedKey, activeAchievement, activeIndexInFiltered, orderedFiltered]);

  const showIoNotice = (tone: "ok" | "err", text: string) => {
    setIoNotice({ tone, text });
    if (ioTimerRef.current !== null) window.clearTimeout(ioTimerRef.current);
    ioTimerRef.current = window.setTimeout(() => {
      setIoNotice((prev) => (prev && prev.text === text ? null : prev));
      ioTimerRef.current = null;
    }, 3200);
  };

  const handleExportProgress = () => {
    const json = serializeAchievedProgress(achievedKeys);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `vic3-achievements-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showIoNotice(
      "ok",
      tLocale(locale, "v2.ui.3833b7d1", "Exported {v0} achieved items", { v0: achievedKeys.size }),
    );
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    file
      .text()
      .then((text) => {
        const validSet = new Set(achievements.map((a) => a.key));
        const res = parseAchievedProgressJson(text, validSet.size > 0 ? validSet : undefined);
        if (res.error) {
          showIoNotice(
            "err",
            tLocale(locale, "v2.ui.3e7e8bf2", "Invalid JSON checklist file"),
          );
          return;
        }
        importAchieved(res.keys, "merge");
        showIoNotice(
          "ok",
          tLocale(locale, "v2.ui.e967fa1e", "Imported {v0} items{v1}", { v0: res.keys.length, v1: res.ignored > 0 ? ` (${res.ignored} ignored)` : "", v2: res.ignored > 0 ? `（忽略 ${res.ignored} 项无效键）` : "" }),
        );
      })
      .catch(() => {
        showIoNotice("err", tLocale(locale, "v2.ui.4bd9375f", "Failed to read file"));
      });
  };

  const handleSelectAchievement = (key: string) => {
    const curQuery = new URLSearchParams(window.location.search);
    const queryObj: Record<string, string> = {};
    curQuery.forEach((v, k) => {
      queryObj[k] = v;
    });
    navigate(
      `/achievement/${encodeURIComponent(key)}`,
      Object.keys(queryObj).length > 0 ? { query: queryObj } : undefined,
    );
    if (typeof window !== "undefined" && window.innerWidth <= 960) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const resetFilters = () => {
    setSearchQuery("");
    setGroupFilter("all");
    setDlcFilter("all");
    setOnlyRequiresDlc(false);
    setOnlyHasCountries(false);
    setProgressFilter("all");
  };

  const hasFilters = Boolean(
    searchQuery ||
      groupFilter !== "all" ||
      dlcFilter !== "all" ||
      onlyRequiresDlc ||
      onlyHasCountries ||
      progressFilter !== "all",
  );

  const achievedCount = useMemo(
    () => achievements.filter((a) => achievedKeys.has(a.key)).length,
    [achievements, achievedKeys],
  );

  const activeDlcInfo = activeAchievement ? resolveAchievementDlc(activeAchievement) : null;
  const activeModChange = activeAchievement
    ? getAchievementModChange(activeAchievement, manifest.id)
    : null;

  return (
    <section className="v2-ach-shell" aria-label={t("board.achievement.overview", "Achievements")}>
      <header className="v2-ach-toolbar">
        <div className="v2-ach-toolbar-top">
          <div className="v2-ach-title-group">
            <h1 className="v2-ach-title">{t("nav.achievement", "Achievements")}</h1>
            <span className="v2-tag tnum" style={{ height: "var(--chip-height)" }}>
              {tLocale(locale, "v2.ui.2a297f88", "{v0} / {v1}", { v0: formatNumber(filtered.length, locale, 0), v1: formatNumber(achievements.length, locale, 0) })}
            </span>
            <span
              className={`v2-tag tnum ${achievedCount > 0 ? "is-positive" : ""}`}
              style={{ height: "var(--chip-height)" }}
              title={tLocale(locale, "v2.ui.259a931d", "Local browser completion checklist")}
            >
              <LucideIcon name="check" size={13} />
              <span>
                {tLocale(locale, "v2.ui.fa8211a3", "Done {v0}/{v1}", { v0: achievedCount, v1: achievements.length })}
              </span>
            </span>

            <div
              className="v2-tabs v2-ach-view-switch"
              role="group"
              aria-label={tLocale(locale, "v2.ui.7d892b6d", "Display Mode")}
            >
              <button
                type="button"
                className={`v2-tab-btn ${viewMode === "wall" ? "is-active" : ""}`}
                aria-pressed={viewMode === "wall"}
                onClick={() => handleSwitchViewMode("wall")}
              >
                <LucideIcon name="layout-grid" size={14} />
                <span>{tLocale(locale, "v2.ui.98802e13", "Photo Wall")}</span>
              </button>
              <button
                type="button"
                className={`v2-tab-btn ${viewMode === "list" ? "is-active" : ""}`}
                aria-pressed={viewMode === "list"}
                onClick={() => handleSwitchViewMode("list")}
              >
                <LucideIcon name="list" size={14} />
                <span>{tLocale(locale, "v2.ui.8a377611", "List")}</span>
              </button>
            </div>
          </div>

          <div className="v2-ach-diff-tabs" role="tablist" aria-label={tLocale(locale, "v2.ui.379fe15b", "Difficulty")}>
            <button
              type="button"
              className={`v2-ach-diff-pill ${groupFilter === "all" ? "is-active" : ""}`}
              aria-pressed={groupFilter === "all"}
              onClick={() => setGroupFilter("all")}
            >
              <span>{tLocale(locale, "ui.all", "All")}</span>
              <span className="tnum">({achievements.length})</span>
            </button>
            {ACHIEVEMENT_GROUP_ORDER.map((gk) => (
              <button
                key={gk}
                type="button"
                className={`v2-ach-diff-pill ${groupFilter === gk ? "is-active" : ""}`}
                aria-pressed={groupFilter === gk}
                onClick={() => setGroupFilter(gk)}
              >
                <span>{getAchievementGroupLabel(gk, locale)}</span>
                <span className="tnum">({groupTotals.get(gk) || 0})</span>
              </button>
            ))}
          </div>
        </div>

        <div className="v2-ach-controls">
          <div className="v2-ach-search-wrap">
            <LucideIcon name="search" size={15} />
            <input
              type="search"
              className="v2-ach-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(
                "board.achievement.searchPlaceholder",
                "Search name, description, condition, or country…",
              )}
              aria-label={t("board.achievement.search", "Search achievements")}
            />
          </div>

          <select
            className="v2-ach-select"
            value={dlcFilter}
            onChange={(e) => setDlcFilter(e.target.value)}
            aria-label={tLocale(locale, "v2.ui.494634a9", "DLC Filter")}
          >
            <option value="all">{tLocale(locale, "v2.ui.12ea81ee", "All Versions / DLCs")}</option>
            {ACHIEVEMENT_DLC_CATALOG.filter((d) => (dlcCounts.get(d.id) || 0) > 0).map((dlc) => (
              <option key={dlc.id} value={dlc.id}>
                {pickBilingualText(locale, dlc.labelZh, dlc.labelEn)} ({dlcCounts.get(dlc.id) || 0})
              </option>
            ))}
          </select>

          <button
            type="button"
            className={`v2-btn ${onlyRequiresDlc ? "is-primary" : ""}`}
            aria-pressed={onlyRequiresDlc}
            onClick={() => setOnlyRequiresDlc((v) => !v)}
          >
            <span>{tLocale(locale, "v2.ui.1a58e982", "Requires DLC")}</span>
          </button>

          <button
            type="button"
            className={`v2-btn ${onlyHasCountries ? "is-primary" : ""}`}
            aria-pressed={onlyHasCountries}
            onClick={() => setOnlyHasCountries((v) => !v)}
          >
            <span>{tLocale(locale, "v2.ui.71887eb0", "Country-Specific")}</span>
          </button>

          <select
            className="v2-ach-select"
            style={{ minWidth: 120 }}
            value={progressFilter}
            onChange={(e) => setProgressFilter(e.target.value as "all" | "todo" | "done")}
            aria-label={tLocale(locale, "v2.ui.5fffbeda", "Completion Filter")}
          >
            <option value="all">{tLocale(locale, "v2.ui.a8e8e17e", "All Progress")}</option>
            <option value="todo">{tLocale(locale, "v2.ui.fd3ce2bc", "Not Achieved")}</option>
            <option value="done">{tLocale(locale, "v2.ui.d1a048fa", "Achieved")}</option>
          </select>

          <button
            type="button"
            className="v2-btn"
            onClick={handleExportProgress}
            title={tLocale(locale, "v2.ui.e6bd6200", "Export local achievement progress as JSON")}
          >
            <LucideIcon name="download" size={14} />
            <span>{tLocale(locale, "v2.ui.5005589d", "Export JSON")}</span>
          </button>

          <button
            type="button"
            className="v2-btn"
            onClick={() => importInputRef.current?.click()}
            title={tLocale(locale, "v2.ui.c80fe99f", "Import achievement progress from JSON (merges with existing)")}
          >
            <LucideIcon name="upload" size={14} />
            <span>{tLocale(locale, "v2.ui.def8b44f", "Import JSON")}</span>
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            style={{ display: "none" }}
            onChange={handleImportFileChange}
            aria-label={tLocale(locale, "v2.ui.8f16e18d", "Import achievement progress JSON")}
          />

          {hasFilters ? (
            <button
              type="button"
              className="v2-btn"
              onClick={resetFilters}
            >
              <LucideIcon name="rotate-ccw" size={14} />
              <span>{tLocale(locale, "board.stateStatistics.reset", "Reset")}</span>
            </button>
          ) : null}
        </div>
        {ioNotice ? (
          <div
            className={`v2-ach-io-notice ${ioNotice.tone === "err" ? "is-error" : "is-ok"}`}
            role="status"
          >
            <LucideIcon name={ioNotice.tone === "err" ? "alert-circle" : "check"} size={14} />
            <span>{ioNotice.text}</span>
          </div>
        ) : null}
      </header>

      {loading && achievements.length === 0 ? (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.935eb9d5", "Loading achievements…")}
          </p>
        </div>
      ) : (
        <div
          className={`${viewMode === "wall" ? "v2-ach-wall-layout" : "v2-ach-layout"} ${
            parsedRoute.selectedKey ? "has-selected" : ""
          }`}
        >
          {/* Left Panel: Photo Wall Grid OR Master List */}
          {viewMode === "wall" ? (
            <div
              className="v2-ach-wall-panel"
              aria-label={tLocale(locale, "v2.ui.c1bc82fe", "Achievement photo wall")}
            >
              {grouped.length === 0 ? (
                <div
                  className="v2-card"
                  style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 10 }}
                >
                  <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                    {t("board.achievement.empty", "No matching achievements.")}
                  </p>
                  {hasFilters ? (
                    <button type="button" className="v2-btn" onClick={resetFilters}>
                      <LucideIcon name="rotate-ccw" size={14} />
                      <span>{tLocale(locale, "board.prestige.resetFilters", "Reset Filters")}</span>
                    </button>
                  ) : null}
                </div>
              ) : (
                grouped.map((group) => {
                  const groupAchieved = achievements.filter(
                    (a) => a.group_key === group.groupKey && achievedKeys.has(a.key),
                  ).length;
                  const groupTotal = groupTotals.get(group.groupKey) || group.items.length;
                  return (
                  <section
                    key={group.groupKey}
                    className={`v2-ach-wall-group is-${group.groupKey}`}
                  >
                    <header className="v2-ach-group-head">
                      <span className="v2-ach-group-title">
                        {getAchievementGroupLabel(group.groupKey, locale)}
                      </span>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        {groupAchieved > 0 ? (
                          <span className="v2-tag is-positive tnum" style={{ height: 22 }}>
                            <LucideIcon name="check" size={11} />
                            <span>
                              {tLocale(locale, "v2.ui.f5d8837a", "{v0}/{v1}", { v0: groupAchieved, v1: groupTotal })}
                            </span>
                          </span>
                        ) : null}
                        <span className="v2-tag tnum" style={{ height: 22 }}>
                          {group.items.length} / {groupTotal}
                        </span>
                      </div>
                    </header>
                    <div className="v2-ach-wall-grid">
                      {group.items.map((ach) => {
                        const selected = activeAchievement?.key === ach.key;
                        const done = achievedKeys.has(ach.key);
                        const name = entityText(i18n, ach, "name", ach.key);
                        const dlc = resolveAchievementDlc(ach);
                        return (
                          <div
                            key={ach.key}
                            className={`v2-ach-wall-card-wrap ${done ? "is-achieved" : ""}`}
                          >
                            <button
                              type="button"
                              className={`v2-ach-wall-card is-${group.groupKey} ${
                                selected ? "is-selected" : ""
                              } ${done ? "is-achieved" : ""}`}
                              aria-pressed={selected}
                              title={`${name} — ${pickBilingualText(locale, dlc.meta.labelZh, dlc.meta.labelEn)}`}
                              onClick={() => handleSelectAchievement(ach.key)}
                            >
                              <div className="v2-ach-wall-icon-frame">
                                <img
                                  className="v2-ach-wall-icon"
                                  src={getAchievementIconUrl(ach)}
                                  alt=""
                                  loading="lazy"
                                  decoding="async"
                                  onError={(e) => {
                                    e.currentTarget.style.visibility = "hidden";
                                  }}
                                />
                              </div>
                              <span className="v2-ach-wall-name">{name}</span>
                            </button>
                            <button
                              type="button"
                              className={`v2-ach-wall-check ${done ? "is-done" : ""}`}
                              aria-pressed={done}
                              aria-label={
                                done
                                  ? tLocale(locale, "v2.ui.197bcdbf", "Unmark {v0}", { v0: name })
                                  : tLocale(locale, "v2.ui.6a367ed6", "Mark {v0} as achieved", { v0: name })
                              }
                              title={
                                done
                                  ? tLocale(locale, "v2.ui.d9139f9b", "Achieved (click to undo)")
                                  : tLocale(locale, "v2.ui.49b2a5b7", "Mark achieved")
                              }
                              onClick={() => toggleAchieved(ach.key)}
                            >
                              <LucideIcon name="check" size={12} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                  );
                })
              )}
            </div>
          ) : (
            <aside className="v2-ach-list-panel" aria-label={tLocale(locale, "v2.ui.823d9807", "Achievement list")}>
              {grouped.length === 0 ? (
                <p className="v2-muted" style={{ margin: "12px 6px", fontSize: "var(--text-sm)" }}>
                  {t("board.achievement.empty", "No matching achievements.")}
                </p>
              ) : (
                grouped.map((group) => (
                  <div key={group.groupKey}>
                    <div className="v2-ach-group-head">
                      <span className="v2-ach-group-title">
                        {getAchievementGroupLabel(group.groupKey, locale)}
                      </span>
                      <span className="v2-tag tnum" style={{ height: 22 }}>
                        {group.items.length} / {groupTotals.get(group.groupKey) || group.items.length}
                      </span>
                    </div>
                    <div className="v2-ach-list-rows" role="listbox">
                      {group.items.map((ach) => {
                        const selected = activeAchievement?.key === ach.key;
                        const done = achievedKeys.has(ach.key);
                        const name = entityText(i18n, ach, "name", ach.key);
                        const dlc = resolveAchievementDlc(ach);
                        return (
                          <div key={ach.key} className="v2-ach-row-wrap">
                            <button
                              type="button"
                              role="option"
                              aria-selected={selected}
                              className={`v2-ach-row ${selected ? "is-selected" : ""} ${done ? "is-achieved" : ""}`}
                              onClick={() => handleSelectAchievement(ach.key)}
                            >
                              <img
                                className="v2-ach-row-icon"
                                src={getAchievementIconUrl(ach)}
                                alt=""
                                loading="lazy"
                                onError={(e) => {
                                  e.currentTarget.style.visibility = "hidden";
                                }}
                              />
                              <div className="v2-ach-row-copy">
                                <span className="v2-ach-row-name">{name}</span>
                                <span className="v2-ach-row-sub">
                                  {pickBilingualText(locale, dlc.meta.labelZh, dlc.meta.labelEn)}
                                  {ach.related_countries?.length
                                    ? ` · ${ach.related_countries.map((c) => c.tag).slice(0, 3).join(", ")}`
                                    : ""}
                                </span>
                              </div>
                            </button>
                            <button
                              type="button"
                              className={`v2-ach-check-btn ${done ? "is-done" : ""}`}
                              aria-pressed={done}
                              aria-label={
                                done
                                  ? tLocale(locale, "v2.ui.197bcdbf", "Unmark {v0}", { v0: name })
                                  : tLocale(locale, "v2.ui.6a367ed6", "Mark {v0} as achieved", { v0: name })
                              }
                              title={done ? (tLocale(locale, "v2.ui.d9139f9b", "Achieved (click to undo)")) : tLocale(locale, "v2.ui.49b2a5b7", "Mark achieved")}
                              onClick={() => toggleAchieved(ach.key)}
                            >
                              <LucideIcon name="check" size={14} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </aside>
          )}

          {/* Right Three-Tier Detail View (always visible in list mode; opens side drawer when selected in wall mode) */}
          {viewMode === "list" || activeAchievement ? (
          <div className="v2-ach-detail-pane">
            {parsedRoute.selectedKey || (activeAchievement && orderedFiltered.length > 1) ? (
              <div className="v2-ach-detail-nav-bar">
                {parsedRoute.selectedKey ? (
                  <button
                    type="button"
                    className={`v2-btn ${viewMode === "list" ? "v2-ach-mobile-back" : ""}`}
                    onClick={handleCloseDetail}
                  >
                    <LucideIcon name={viewMode === "wall" ? "x" : "arrow-left"} size={14} />
                    <span>
                      {viewMode === "wall"
                        ? tLocale(locale, "v2.ui.83bb50f8", "Close Detail (Full Wall)")
                        : tLocale(locale, "v2.ui.7bee7cb1", "Back to Achievements")}
                    </span>
                  </button>
                ) : (
                  <span />
                )}
                {activeAchievement && orderedFiltered.length > 1 ? (
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    {activeIndexInFiltered >= 0 ? (
                      <span className="v2-muted tnum" style={{ fontSize: 12 }}>
                        {activeIndexInFiltered + 1} / {orderedFiltered.length}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className="v2-btn"
                      style={{ height: 30, padding: "0 8px" }}
                      onClick={() => handleStepAchievement(-1)}
                      aria-label={tLocale(locale, "v2.ui.3d1a9cf4", "Previous achievement")}
                      title={tLocale(locale, "v2.ui.a5bba32c", "Previous (←)")}
                    >
                      <LucideIcon name="chevron-left" size={14} />
                    </button>
                    <button
                      type="button"
                      className="v2-btn"
                      style={{ height: 30, padding: "0 8px" }}
                      onClick={() => handleStepAchievement(1)}
                      aria-label={tLocale(locale, "v2.ui.3ca03c42", "Next achievement")}
                      title={tLocale(locale, "v2.ui.b0fc99c0", "Next (→)")}
                    >
                      <LucideIcon name="chevron-right" size={14} />
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {activeAchievement ? (
              <>
                {/* Layer 1: Glanceable Hero */}
                <header className="v2-ach-hero">
                  <img
                    className="v2-ach-hero-icon"
                    src={getAchievementIconUrl(activeAchievement)}
                    alt=""
                  />
                  <div className="v2-ach-hero-body">
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                      <div>
                        <h2 className="v2-ach-hero-title">
                          {entityText(i18n, activeAchievement, "name", activeAchievement.key)}
                        </h2>
                        <code className="v2-ach-hero-key">{activeAchievement.key}</code>
                      </div>
                      <button
                        type="button"
                        className={`v2-btn ${achievedKeys.has(activeAchievement.key) ? "is-primary" : ""}`}
                        aria-pressed={achievedKeys.has(activeAchievement.key)}
                        onClick={() => toggleAchieved(activeAchievement.key)}
                      >
                        <LucideIcon name="check" size={15} />
                        <span>
                          {achievedKeys.has(activeAchievement.key)
                            ? tLocale(locale, "v2.ui.d1a048fa", "Achieved")
                            : tLocale(locale, "v2.ui.a3c677bc", "Mark Achieved")}
                        </span>
                      </button>
                    </div>
                    <div className="v2-ach-hero-meta">
                      <span
                        className={`v2-tag v2-ach-diff-badge is-${activeAchievement.group_key}`}
                      >
                        {getAchievementGroupLabel(activeAchievement.group_key, locale)}
                      </span>
                      {activeDlcInfo ? (
                        <EntityPill
                          colorGroup={11}
                          label={pickBilingualText(locale, activeDlcInfo.meta.labelZh, activeDlcInfo.meta.labelEn)}
                          iconSrc={activeDlcInfo.meta.iconUrl || undefined}
                          interactive={false}
                        />
                      ) : null}
                      {activeDlcInfo?.requiresDlcFeature ? (
                        <span className="v2-tag is-accent">
                          {tLocale(locale, "v2.ui.8d2b9793", "Requires DLC Feature")}
                        </span>
                      ) : null}
                      {activeModChange ? (
                        <span className="v2-tag is-accent">
                          {activeModChange.source}{" "}
                          {activeModChange.kind === "added"
                            ? tLocale(locale, "board.company.diffAdded", "Added")
                            : tLocale(locale, "v2.ui.064b1dc6", "Adjusted")}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </header>

                {/* Layer 2: Reading Layer (Description, Conditions, Related Countries) */}
                <section className="v2-detail-layer">
                  <div className="v2-detail-layer-label">
                    {t("board.achievement.officialDescription", "Official Description")}
                  </div>
                  <p style={{ margin: 0 }}>
                    {cleanAchievementLocText(
                      entityText(
                        i18n,
                        activeAchievement,
                        "description",
                        t("ui.noDescription", "No description."),
                      ),
                      locale,
                    )}
                  </p>
                </section>

                <section className="v2-detail-layer">
                  <div className="v2-detail-layer-label">
                    {t("board.achievement.conditions", "Unlock Conditions")}
                  </div>
                  {activeAchievement.details && activeAchievement.details.length > 0 ? (
                    <ul className="v2-ach-cond-list">
                      {activeAchievement.details.map((detail) => (
                        <li key={detail.key}>
                          {cleanAchievementLocText(
                            entityText(i18n, detail, "text", detail.key),
                            locale,
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                      {t(
                        "board.achievement.noConditionDescription",
                        "No extra tooltip description in vanilla; refer to the script conditions below.",
                      )}
                    </p>
                  )}
                </section>

                {activeAchievement.related_countries && activeAchievement.related_countries.length > 0 ? (
                  <section className="v2-detail-layer">
                    <div className="v2-detail-layer-label">
                      {t("board.achievement.relatedCountries", "Related Countries")}
                    </div>
                    <div className="v2-pill-flow">
                      {activeAchievement.related_countries.map((c) => {
                        const tag = c.tag.toUpperCase();
                        const label =
                          countryNameByTag.get(tag) || entityText(i18n, c, "name", tag);
                        return (
                          <EntityPill
                            key={tag}
                            colorGroup={1}
                            tagPrefix={tag}
                            label={label}
                            interactive={canCountry}
                            href={canCountry ? buildHref(`/country/${encodeURIComponent(tag)}`) : undefined}
                            onClick={
                              canCountry
                                ? () => navigate(`/country/${encodeURIComponent(tag)}`)
                                : undefined
                            }
                          />
                        );
                      })}
                    </div>
                  </section>
                ) : null}

                {/* Layer 3: Verification Layer (PdxScriptCard) */}
                <PdxScriptCard
                  key={`${activeAchievement.key}:${locale}:${manifest.id}`}
                  defaultOpen
                  scope="country"
                  selfEntityKey={activeAchievement.key}
                  summaryLabel={t(
                    "board.achievement.interpretedScript",
                    "Mechanics & Script",
                  )}
                  renderKey={`ach:${activeAchievement.key}:${locale}`}
                  customRenderer={(runtime) => {
                    if (typeof runtime.renderAchievementInterpreterHtml === "function") {
                      const html = runtime.renderAchievementInterpreterHtml(activeAchievement);
                      if (html && html.trim()) return html;
                    }
                    const fallbackSections = [];
                    if (activeAchievement.script?.possible) {
                      fallbackSections.push({
                        key: "possible",
                        title: tLocale(locale, "v2.ui.0646c6fe", "Eligibility (possible)"),
                        raw: activeAchievement.script.possible,
                        scope: "country",
                        mode: "trigger",
                      });
                    }
                    if (activeAchievement.script?.happened) {
                      fallbackSections.push({
                        key: "happened",
                        title: tLocale(locale, "v2.ui.2d83d3e3", "Completion (happened)"),
                        raw: activeAchievement.script.happened,
                        scope: "country",
                        mode: "trigger",
                      });
                    }
                    return fallbackSections.length > 0
                      ? runtime.renderParadoxConditionCardHtml({
                          sections: fallbackSections,
                          scope: "country",
                          selfEntityKey: activeAchievement.key,
                        })
                      : "";
                  }}
                  sections={[
                    ...(activeAchievement.script?.possible
                      ? [
                          {
                            key: "possible",
                            title: tLocale(locale, "v2.ui.aa0b6fae", "Eligibility (possible)"),
                            raw: activeAchievement.script.possible,
                            scope: "country",
                            mode: "trigger" as const,
                          },
                        ]
                      : []),
                    ...(activeAchievement.script?.happened
                      ? [
                          {
                            key: "happened",
                            title: tLocale(locale, "v2.ui.e40ab04d", "Completion (happened)"),
                            raw: activeAchievement.script.happened,
                            scope: "country",
                            mode: "trigger" as const,
                          },
                        ]
                      : []),
                  ]}
                />
              </>
            ) : (
              <div className="v2-card" style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 10 }}>
                <p className="v2-muted" style={{ margin: 0 }}>
                  {hasFilters && filtered.length === 0
                    ? tLocale(locale, "v2.ui.24881f61", "No achievements match the current filters.")
                    : tLocale(locale, "v2.ui.da9109df", "Select an achievement from the list to inspect details.")}
                </p>
                {hasFilters && filtered.length === 0 ? (
                  <button type="button" className="v2-btn" onClick={resetFilters}>
                    <LucideIcon name="rotate-ccw" size={14} />
                    <span>{tLocale(locale, "board.prestige.resetFilters", "Reset Filters")}</span>
                  </button>
                ) : null}
              </div>
            )}
          </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
