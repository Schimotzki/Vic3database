import { isChineseLocale } from "@/core/locales-config";
import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { DecisionDetailView } from "@/components/society/DecisionDetailView";
import { EventDetailView } from "@/components/society/EventDetailView";
import { JournalDetailView } from "@/components/society/JournalDetailView";
import { useApp } from "@/core/app-context";
import {
  buildEventReverseTriggers,
  buildJournalActivationSources,
  extractJournalMechanicsSummary,
  filterAndGroupDecisions,
  filterAndGroupEvents,
  filterAndGroupJournals,
  getDecisionGroupKey,
  getDecisionGroupLabel,
  getDecisionId,
  getDecisionName,
  getEventDlcInfo,
  getEventGroupKey,
  getEventGroupTitle,
  getEventTitle,
  getEventTypeLabel,
  getJournalDlcIds,
  getJournalGroupKey,
  getJournalGroupName,
  getJournalId,
  getJournalTitle,
  getSocietyModChange,
  mergeUnifiedEvents,
  normalizeEventKey,
  parseSocietyRoute,
  resolveContentIconUrl,
  type JournalFeatureFilter,
  type SocietyBoardTab,
} from "@/core/domain/society-engine";
import { formatNumber, localizedCompare, tLocale } from "@/core/i18n";
import { siteDisplayTitle } from "@/core/site-manifest";
import "@/styles/society-boards.css";

const INITIAL_RENDER_CAP = 200;
const RENDER_CAP_STEP = 250;

export function SocietyContentBoardPage() {
  const {
    route,
    manifest,
    locale,
    version,
    versionConfig,
    dataset,
    i18n,
    ensureChunks,
    navigate,
    buildHref,
    switchVersion,
    t,
  } = useApp();
  const isEn = !isChineseLocale(locale);
  const isModSite = route.siteId !== "vic3";

  const parsed = useMemo(() => parseSocietyRoute(route.routePath), [route.routePath]);
  const activeTab: SocietyBoardTab = parsed.tab;
  const selectedId = parsed.itemId;

  const readQueryMod = (q: URLSearchParams): "all" | "added" | "adjusted" => {
    const v = q.get("mod");
    return v === "added" || v === "adjusted" ? v : "all";
  };
  const readQueryFeature = (q: URLSearchParams): JournalFeatureFilter => {
    const v = q.get("feature");
    return v === "progressbar" || v === "timeout" || v === "pulse" || v === "country_specific"
      ? v
      : "all";
  };
  const readQueryFlavor = (q: URLSearchParams): "all" | "flavor" | "generic" => {
    const v = q.get("kind");
    return v === "flavor" || v === "generic" ? v : "all";
  };
  const readQueryHidden = (q: URLSearchParams): "all" | "visible_only" | "hidden_only" => {
    const v = q.get("hidden");
    return v === "visible_only" || v === "hidden_only" ? v : "all";
  };

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(() => route.query.get("q") || "");
  const [groupFilter, setGroupFilter] = useState(() => route.query.get("group") || "all");
  const [modFilter, setModFilter] = useState<"all" | "added" | "adjusted">(() => readQueryMod(route.query));
  const [journalFeature, setJournalFeature] = useState<JournalFeatureFilter>(() =>
    readQueryFeature(route.query),
  );
  const [eventType, setEventType] = useState(() => route.query.get("type") || "all");
  const [eventDlc, setEventDlc] = useState(() => route.query.get("dlc") || "all");
  const [eventFlavorKind, setEventFlavorKind] = useState<"all" | "flavor" | "generic">(() =>
    readQueryFlavor(route.query),
  );
  const [eventHiddenMode, setEventHiddenMode] = useState<"all" | "visible_only" | "hidden_only">(() =>
    readQueryHidden(route.query),
  );
  const [renderLimit, setRenderLimit] = useState(INITIAL_RENDER_CAP);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const selectedRowRef = useRef<HTMLAnchorElement | null>(null);

  const queryString = route.query.toString();

  // Sync filter state from URL query params (supports shared links & browser back/forward)
  // Preserve in-progress trailing spaces while the user is typing multi-word search queries.
  useEffect(() => {
    const q = new URLSearchParams(queryString);
    const nextQ = q.get("q") || "";
    setSearch((prev) => (prev.trim() === nextQ ? prev : nextQ));
    setGroupFilter(q.get("group") || "all");
    setModFilter(readQueryMod(q));
    setJournalFeature(readQueryFeature(q));
    setEventType(q.get("type") || "all");
    setEventDlc(q.get("dlc") || "all");
    setEventFlavorKind(readQueryFlavor(q));
    setEventHiddenMode(readQueryHidden(q));
    setRenderLimit(INITIAL_RENDER_CAP);
  }, [activeTab, route.siteId, queryString]);

  const buildFilterQuery = (overrides?: Partial<{
    q: string;
    group: string;
    mod: "all" | "added" | "adjusted";
    feature: JournalFeatureFilter;
    type: string;
    dlc: string;
    kind: "all" | "flavor" | "generic";
    hidden: "all" | "visible_only" | "hidden_only";
  }>): Record<string, string> => {
    const nextQ = overrides?.q !== undefined ? overrides.q : search;
    const nextGroup = overrides?.group !== undefined ? overrides.group : groupFilter;
    const nextMod = overrides?.mod !== undefined ? overrides.mod : modFilter;
    const nextFeature = overrides?.feature !== undefined ? overrides.feature : journalFeature;
    const nextType = overrides?.type !== undefined ? overrides.type : eventType;
    const nextDlc = overrides?.dlc !== undefined ? overrides.dlc : eventDlc;
    const nextKind = overrides?.kind !== undefined ? overrides.kind : eventFlavorKind;
    const nextHidden = overrides?.hidden !== undefined ? overrides.hidden : eventHiddenMode;
    const out: Record<string, string> = {};
    if (nextQ.trim()) out.q = nextQ.trim();
    if (nextGroup && nextGroup !== "all") out.group = nextGroup;
    if (isModSite && nextMod !== "all") out.mod = nextMod;
    if (activeTab === "journal") {
      if (nextFeature !== "all") out.feature = nextFeature;
      if (nextDlc && nextDlc !== "all") out.dlc = nextDlc;
    }
    if (activeTab === "event") {
      if (nextType && nextType !== "all") out.type = nextType;
      if (nextDlc && nextDlc !== "all") out.dlc = nextDlc;
      if (nextKind !== "all") out.kind = nextKind;
      if (nextHidden !== "all") out.hidden = nextHidden;
    }
    return out;
  };

  const activeFilterQuery = useMemo(
    () => buildFilterQuery(),
    [search, groupFilter, modFilter, journalFeature, eventType, eventDlc, eventFlavorKind, eventHiddenMode, isModSite, activeTab],
  );

  const applyFilterPatch = (
    overrides: Parameters<typeof buildFilterQuery>[0],
    targetPath = route.routePath,
  ) => {
    if (overrides?.q !== undefined) setSearch(overrides.q);
    if (overrides?.group !== undefined) setGroupFilter(overrides.group);
    if (overrides?.mod !== undefined) setModFilter(overrides.mod);
    if (overrides?.feature !== undefined) setJournalFeature(overrides.feature);
    if (overrides?.type !== undefined) setEventType(overrides.type);
    if (overrides?.dlc !== undefined) setEventDlc(overrides.dlc);
    if (overrides?.kind !== undefined) setEventFlavorKind(overrides.kind);
    if (overrides?.hidden !== undefined) setEventHiddenMode(overrides.hidden);
    navigate(targetPath, { query: buildFilterQuery(overrides), replace: true });
  };

  const handleFilterByGroup = (targetGroupKey: string) => {
    const isNarrowMobile = typeof window !== "undefined" && window.innerWidth <= 960;
    const targetPath = isNarrowMobile ? `/${activeTab}` : route.routePath;
    setGroupFilter(targetGroupKey);
    navigate(targetPath, { query: buildFilterQuery({ group: targetGroupKey }), replace: false });
  };

  useEffect(() => {
    setRenderLimit(INITIAL_RENDER_CAP);
  }, [search, groupFilter, modFilter, journalFeature, eventType, eventDlc, eventFlavorKind, eventHiddenMode]);

  // Two-stage loading: core chunks immediately for fast first paint, then interpreter context chunks in background
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    ensureChunks(["content", "event", "country"])
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    ensureChunks([
      "region",
      "character",
      "law",
      "ideology",
      "technology",
      "culture",
      "religion",
      "building",
      "goods",
      "company",
      "party",
    ]).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [ensureChunks, route.siteId, route.versionParam, dataset?.index]);

  const journalEntries = dataset?.journalEntries ?? [];
  const journalEntryGroups = dataset?.journalEntryGroups ?? [];
  const decisions = dataset?.decisions ?? [];
  const countries = dataset?.countries ?? [];
  const stateRegions = dataset?.stateRegions ?? [];
  const geographicRegions = dataset?.geographicRegions ?? [];
  const laws = dataset?.laws ?? [];
  const characters = dataset?.characters ?? [];
  const characterRefs = dataset?.characterRefs ?? null;

  const unifiedEvents = useMemo(
    () => mergeUnifiedEvents(dataset?.events ?? [], dataset?.contentEvents ?? []),
    [dataset?.events, dataset?.contentEvents],
  );

  const byTag = useMemo(() => new Map(countries.map((c) => [c.tag, c])), [countries]);
  const byStateRegion = useMemo(() => new Map(stateRegions.map((s) => [s.key, s])), [stateRegions]);
  const byGeoRegion = useMemo(() => new Map(geographicRegions.map((g) => [g.key, g])), [geographicRegions]);
  const byLaw = useMemo(() => new Map(laws.map((l) => [l.key, l])), [laws]);
  const byCharacter = useMemo(() => new Map(characters.map((ch) => [ch.key, ch])), [characters]);
  const byJournal = useMemo(
    () => new Map(journalEntries.map((j) => [getJournalId(j), j])),
    [journalEntries],
  );
  const byEvent = useMemo(
    () => new Map(unifiedEvents.map((e) => [e.key, e])),
    [unifiedEvents],
  );
  const byDecision = useMemo(
    () => new Map(decisions.map((d) => [getDecisionId(d), d])),
    [decisions],
  );
  const reverseTriggersByEvent = useMemo(
    () => buildEventReverseTriggers(journalEntries, unifiedEvents, decisions),
    [journalEntries, unifiedEvents, decisions],
  );
  const activationSourcesByJournal = useMemo(
    () => buildJournalActivationSources(journalEntries, unifiedEvents, decisions),
    [journalEntries, unifiedEvents, decisions],
  );

  // Resolve selected item by exact ID (plus normalized event key fallback)
  const selectedJournal = activeTab === "journal" && selectedId ? byJournal.get(selectedId) || null : null;
  const selectedEvent =
    activeTab === "event" && selectedId
      ? byEvent.get(selectedId) || byEvent.get(normalizeEventKey(selectedId)) || null
      : null;
  const selectedDecision = activeTab === "decision" && selectedId ? byDecision.get(selectedId) || null : null;

  // Dynamic browser tab title (AGENTS.md 3.4: sub-board title must reflect Journals / Events / Decisions)
  useEffect(() => {
    const siteName = siteDisplayTitle(manifest, locale);
    const boardName =
      activeTab === "journal"
        ? t("board.journal.filterTitle", "Journals")
        : activeTab === "event"
          ? t("board.event.filterTitle", "Events")
          : t("board.decision.filterTitle", "Decisions");

    if (selectedJournal) {
      const name = getJournalTitle(selectedJournal, locale, i18n.dataMessages);
      document.title = `${name} - ${boardName} - ${siteName}`;
    } else if (selectedEvent) {
      const name = getEventTitle(selectedEvent, locale, i18n);
      document.title = `${name} - ${boardName} - ${siteName}`;
    } else if (selectedDecision) {
      const name = getDecisionName(selectedDecision, locale, i18n.dataMessages);
      document.title = `${name} - ${boardName} - ${siteName}`;
    } else {
      document.title = `${boardName} - ${siteName}`;
    }
  }, [manifest, locale, isEn, t, i18n, activeTab, selectedJournal, selectedEvent, selectedDecision]);

  // Group dropdown options
  const journalGroupOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const j of journalEntries) {
      const g = getJournalGroupKey(j);
      counts.set(g, (counts.get(g) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([key, count]) => ({
        key,
        label: getJournalGroupName(key, journalEntryGroups, locale, i18n.dataMessages),
        count,
      }))
      .sort((a, b) => localizedCompare(a.label, b.label, locale));
  }, [journalEntries, journalEntryGroups, locale, i18n.dataMessages]);

  const eventGroupOptions = useMemo(() => {
    const map = new Map<string, { sample: (typeof unifiedEvents)[number]; count: number }>();
    for (const ev of unifiedEvents) {
      const g = getEventGroupKey(ev);
      const cur = map.get(g);
      if (cur) cur.count += 1;
      else map.set(g, { sample: ev, count: 1 });
    }
    return [...map.entries()]
      .map(([key, info]) => ({
        key,
        label: getEventGroupTitle(key, info.sample, locale, i18n),
        count: info.count,
      }))
      .sort((a, b) => localizedCompare(a.label, b.label, locale));
  }, [unifiedEvents, locale, i18n]);

  const eventTypeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const ev of unifiedEvents) set.add(ev.event_type);
    return [...set].sort((a, b) =>
      localizedCompare(getEventTypeLabel(a, locale, i18n), getEventTypeLabel(b, locale, i18n), locale),
    );
  }, [unifiedEvents, locale, i18n]);

  const eventDlcOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ev of unifiedEvents) {
      for (const id of ev.dlc_ids) {
        counts.set(id, (counts.get(id) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .map(([id, count]) => ({ id, label: getEventDlcInfo(id, i18n).name, count }))
      .sort((a, b) => localizedCompare(a.label, b.label, locale));
  }, [unifiedEvents, i18n, locale]);

  const decisionGroupOptions = useMemo(() => {
    const map = new Map<string, { sample: (typeof decisions)[number]; count: number }>();
    for (const d of decisions) {
      const g = getDecisionGroupKey(d);
      const cur = map.get(g);
      if (cur) cur.count += 1;
      else map.set(g, { sample: d, count: 1 });
    }
    return [...map.entries()]
      .map(([key, info]) => ({
        key,
        label: getDecisionGroupLabel(key, info.sample, locale, i18n.dataMessages),
        count: info.count,
      }))
      .sort((a, b) => localizedCompare(a.label, b.label, locale));
  }, [decisions, locale, i18n.dataMessages]);

  const journalDlcOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const j of journalEntries) {
      for (const dId of getJournalDlcIds(j)) {
        counts.set(dId, (counts.get(dId) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .map(([id, count]) => ({ id, label: getEventDlcInfo(id, i18n).name, count }))
      .sort((a, b) => localizedCompare(a.label, b.label, locale));
  }, [journalEntries, i18n, locale]);

  // Filtered & grouped lists
  const groupedJournals = useMemo(() => {
    if (activeTab !== "journal") return [];
    return filterAndGroupJournals(
      journalEntries,
      journalEntryGroups,
      { search, groupKey: groupFilter, feature: journalFeature, dlc: eventDlc, modChange: modFilter },
      locale,
      route.siteId,
      i18n.dataMessages,
    );
  }, [activeTab, journalEntries, journalEntryGroups, search, groupFilter, journalFeature, eventDlc, modFilter, locale, route.siteId, i18n.dataMessages]);

  const groupedEvents = useMemo(() => {
    if (activeTab !== "event") return [];
    return filterAndGroupEvents(
      unifiedEvents,
      {
        search,
        eventType,
        dlc: eventDlc,
        flavorKind: eventFlavorKind,
        hiddenMode: eventHiddenMode,
        groupKey: groupFilter,
        modChange: modFilter,
      },
      locale,
      route.siteId,
      i18n,
    );
  }, [activeTab, unifiedEvents, search, eventType, eventDlc, eventFlavorKind, eventHiddenMode, groupFilter, modFilter, locale, route.siteId, i18n]);

  const groupedDecisions = useMemo(() => {
    if (activeTab !== "decision") return [];
    return filterAndGroupDecisions(
      decisions,
      { search, groupKey: groupFilter, modChange: modFilter },
      locale,
      route.siteId,
      i18n.dataMessages,
    );
  }, [activeTab, decisions, search, groupFilter, modFilter, locale, route.siteId, i18n.dataMessages]);

  const totalMatchedCount = useMemo(() => {
    if (activeTab === "journal") return groupedJournals.reduce((acc, g) => acc + g.items.length, 0);
    if (activeTab === "event") return groupedEvents.reduce((acc, g) => acc + g.items.length, 0);
    return groupedDecisions.reduce((acc, g) => acc + g.items.length, 0);
  }, [activeTab, groupedJournals, groupedEvents, groupedDecisions]);

  const hasActiveFilter =
    Boolean(search.trim()) ||
    groupFilter !== "all" ||
    modFilter !== "all" ||
    journalFeature !== "all" ||
    eventType !== "all" ||
    eventDlc !== "all" ||
    eventFlavorKind !== "all" ||
    eventHiddenMode !== "all";

  const resetFilters = () => {
    setSearch("");
    setGroupFilter("all");
    setModFilter("all");
    setJournalFeature("all");
    setEventType("all");
    setEventDlc("all");
    setEventFlavorKind("all");
    setEventHiddenMode("all");
    navigate(route.routePath, { replace: true });
  };

  const onSpaLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    targetPath: string,
    query?: Record<string, string>,
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(targetPath, query && Object.keys(query).length > 0 ? { query } : undefined);
  };

  // Auto-select first item ONLY when no explicit ID is present in URL;
  // an explicit but missing ID must render the dedicated Not-Found fallback panel.
  const activeJournal = selectedId
    ? selectedJournal
    : activeTab === "journal"
      ? groupedJournals[0]?.items[0] || null
      : null;
  const activeEvent = selectedId
    ? selectedEvent
    : activeTab === "event"
      ? groupedEvents[0]?.items[0] || null
      : null;
  const activeDecision = selectedId
    ? selectedDecision
    : activeTab === "decision"
      ? groupedDecisions[0]?.items[0] || null
      : null;

  const hasDetailRoute = Boolean(selectedId);

  const tabs: Array<{ key: SocietyBoardTab; route: string; label: string; count: number }> = [
    {
      key: "journal",
      route: "/journal",
      label: t("board.journal.filterTitle", "Journals"),
      count: journalEntries.length,
    },
    {
      key: "event",
      route: "/event",
      label: t("board.event.filterTitle", "Events"),
      count: unifiedEvents.length,
    },
    {
      key: "decision",
      route: "/decision",
      label: t("board.decision.filterTitle", "Decisions"),
      count: decisions.length,
    },
  ];

  // Slice visible list items cleanly by renderLimit while keeping groups intact,
  // and always extend slice to include the explicitly selected URL item so the left rail highlights & scrolls to it.
  const visibleGroupsSlice = useMemo(() => {
    const baseCap = hasActiveFilter ? Math.max(renderLimit, 500) : renderLimit;
    if (activeTab === "journal") {
      let requiredCap = baseCap;
      if (selectedId) {
        let seen = 0;
        for (const g of groupedJournals) {
          const idx = g.items.findIndex((j) => getJournalId(j) === selectedId);
          if (idx >= 0) {
            requiredCap = Math.max(baseCap, seen + idx + 20);
            break;
          }
          seen += g.items.length;
        }
      }
      let remaining = requiredCap;
      const out: typeof groupedJournals = [];
      for (const g of groupedJournals) {
        if (remaining <= 0) break;
        const slice = g.items.slice(0, remaining);
        out.push({ ...g, items: slice });
        remaining -= slice.length;
      }
      return { kind: "journal" as const, groups: out, shown: requiredCap - Math.max(0, remaining) };
    }
    if (activeTab === "event") {
      let requiredCap = baseCap;
      const normSel = normalizeEventKey(selectedId);
      if (normSel) {
        let seen = 0;
        for (const g of groupedEvents) {
          const idx = g.items.findIndex((ev) => ev.key === normSel);
          if (idx >= 0) {
            requiredCap = Math.max(baseCap, seen + idx + 20);
            break;
          }
          seen += g.items.length;
        }
      }
      let remaining = requiredCap;
      const out: typeof groupedEvents = [];
      for (const g of groupedEvents) {
        if (remaining <= 0) break;
        const slice = g.items.slice(0, remaining);
        out.push({ ...g, items: slice });
        remaining -= slice.length;
      }
      return { kind: "event" as const, groups: out, shown: requiredCap - Math.max(0, remaining) };
    }
    let requiredCap = baseCap;
    if (selectedId) {
      let seen = 0;
      for (const g of groupedDecisions) {
        const idx = g.items.findIndex((d) => getDecisionId(d) === selectedId);
        if (idx >= 0) {
          requiredCap = Math.max(baseCap, seen + idx + 20);
          break;
        }
        seen += g.items.length;
      }
    }
    let remaining = requiredCap;
    const out: typeof groupedDecisions = [];
    for (const g of groupedDecisions) {
      if (remaining <= 0) break;
      const slice = g.items.slice(0, remaining);
      out.push({ ...g, items: slice });
      remaining -= slice.length;
    }
    return { kind: "decision" as const, groups: out, shown: requiredCap - Math.max(0, remaining) };
  }, [activeTab, groupedJournals, groupedEvents, groupedDecisions, renderLimit, hasActiveFilter, selectedId]);

  const flatFilteredIds = useMemo(() => {
    if (activeTab === "journal") {
      return groupedJournals.flatMap((g) => g.items.map((j) => getJournalId(j)));
    }
    if (activeTab === "event") {
      return groupedEvents.flatMap((g) => g.items.map((ev) => ev.key));
    }
    return groupedDecisions.flatMap((g) => g.items.map((d) => getDecisionId(d)));
  }, [activeTab, groupedJournals, groupedEvents, groupedDecisions]);

  const activeItemId =
    activeTab === "journal"
      ? getJournalId(activeJournal)
      : activeTab === "event"
        ? activeEvent?.key || ""
        : getDecisionId(activeDecision);

  // Desktop keyboard navigation across the filtered entry rail:
  // - Plain ArrowUp/ArrowDown only when focus is inside the left list rail (never hijacks page scroll in detail pane)
  // - Alt+ArrowUp/Alt+ArrowDown works from anywhere on desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      if (window.innerWidth <= 960) return;
      if (document.querySelector(".v2-modal-backdrop")) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const insideRail = Boolean(target?.closest(".v2-soc-list-pane"));
      if (!e.altKey && !insideRail) return;
      if (flatFilteredIds.length === 0) return;
      const curIdx = activeItemId ? flatFilteredIds.indexOf(activeItemId) : -1;
      const nextIdx =
        e.key === "ArrowDown"
          ? curIdx < 0
            ? 0
            : Math.min(flatFilteredIds.length - 1, curIdx + 1)
          : curIdx <= 0
            ? 0
            : curIdx - 1;
      const nextId = flatFilteredIds[nextIdx];
      if (!nextId || nextId === activeItemId) return;
      e.preventDefault();
      navigate(`/${activeTab}/${encodeURIComponent(nextId)}`, {
        query: Object.keys(activeFilterQuery).length > 0 ? activeFilterQuery : undefined,
        replace: true,
      });
      if (insideRail) {
        window.requestAnimationFrame(() => {
          selectedRowRef.current?.focus({ preventScroll: true });
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTab, activeItemId, flatFilteredIds, activeFilterQuery, navigate]);

  useEffect(() => {
    if (!selectedId) return;
    const container = listScrollRef.current;
    const el = selectedRowRef.current;
    if (!container || !el) return;
    const containerRect = container.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    if (elRect.top < containerRect.top || elRect.bottom > containerRect.bottom) {
      const nextTop =
        container.scrollTop +
        (elRect.top - containerRect.top) -
        container.clientHeight / 2 +
        elRect.height / 2;
      container.scrollTop = Math.max(0, nextTop);
    }
  }, [activeTab, selectedId, visibleGroupsSlice.shown]);

  const renderModTag = (mc: ReturnType<typeof getSocietyModChange>) => {
    if (!mc) return null;
    return (
      <span className={`v2-soc-mini-tag ${mc.kind === "added" ? "is-mod-added" : "is-mod-adjusted"}`}>
        {mc.source} {mc.kind === "added" ? (tLocale(locale, "v2.ui.7bbf0212", "New")) : tLocale(locale, "v2.ui.e52b72c2", "Adj")}
      </span>
    );
  };

  const activeCollectionLoaded =
    activeTab === "journal"
      ? journalEntries.length > 0
      : activeTab === "event"
        ? unifiedEvents.length > 0
        : decisions.length > 0;

  const indexedChunks = dataset?.index?.chunks;
  const latestVersion = versionConfig?.default_version || "1.15.3";
  const activeTabMissingInVersion = Boolean(
    (indexedChunks &&
      ((activeTab === "journal" && !indexedChunks.content) ||
        (activeTab === "decision" && !indexedChunks.content) ||
        (activeTab === "event" && !indexedChunks.event && !indexedChunks.content))) ||
      (!loading && !activeCollectionLoaded && manifest.data.supportsVersionSwitch && version !== latestVersion),
  );

  if (loading && !activeCollectionLoaded && !activeTabMissingInVersion) {
    return (
      <div className="v2-card">
        <p className="v2-muted" style={{ margin: 0 }}>
          {tLocale(locale, "v2.ui.0c371f1f", "Loading journals, events, and decisions…")}
        </p>
      </div>
    );
  }

  if (activeTabMissingInVersion && !activeCollectionLoaded) {
    return (
      <section className="v2-card v2-soc-empty-pane">
        <h2>
          {tLocale(locale, "v2.ui.6e3f447e", "Not archived in Victoria 3 v{v0}", { v0: version })}
        </h2>
        <p className="v2-muted" style={{ margin: 0, maxWidth: 520 }}>
          {tLocale(locale, "v2.ui.6ff10936", "Historical snapshots prior to v1.15.0 do not include exported journals, events, or decisions. Switch to the latest version to browse the complete dataset.")}
        </p>
        {manifest.data.supportsVersionSwitch && version !== latestVersion ? (
          <button
            type="button"
            className="v2-btn is-sm"
            onClick={() => switchVersion(latestVersion)}
          >
            {tLocale(locale, "v2.ui.f2b48113", "Switch to v{v0}", { v0: latestVersion })}
          </button>
        ) : null}
      </section>
    );
  }

  return (
    <section className={`v2-soc-shell ${hasDetailRoute ? "has-detail-route" : ""}`}>
      {/* Top Board Switcher + Filter Toolbar (Strictly 36px aligned controls) */}
      <header className="v2-card v2-soc-toolbar">
        <div className="v2-soc-toolbar-top">
          <nav
            className="v2-soc-tab-strip"
            aria-label={tLocale(locale, "v2.ui.7243ed2a", "Society & Content Sections")}
          >
            {tabs.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <a
                  key={tab.key}
                  href={buildHref(tab.route)}
                  className={`v2-soc-tab-link ${isActive ? "is-active" : ""}`}
                  aria-current={isActive ? "page" : undefined}
                  onClick={(e) => onSpaLinkClick(e, tab.route)}
                >
                  <span>{tab.label}</span>
                  <span className="v2-soc-tab-count v2-num">
                    {formatNumber(tab.count, locale, 0)}
                  </span>
                </a>
              );
            })}
          </nav>

          <div className="v2-soc-toolbar-stats">
            <span className="v2-muted v2-num">
              {activeTab === "journal"
                ? t("board.journal.resultCount", tLocale(locale, "v2.ui.51460992", "{v0} journals", { v0: totalMatchedCount }), {
                    count: formatNumber(totalMatchedCount, locale, 0),
                  })
                : activeTab === "event"
                  ? t("board.event.resultCount", tLocale(locale, "v2.ui.332c3961", "{v0} events", { v0: totalMatchedCount }), {
                      count: formatNumber(totalMatchedCount, locale, 0),
                    })
                  : t(
                      "board.decision.resultCount",
                      tLocale(locale, "v2.ui.1f114f95", "{v0} decisions", { v0: totalMatchedCount }),
                      { count: formatNumber(totalMatchedCount, locale, 0) },
                    )}
            </span>
          </div>
        </div>

        <div className="v2-soc-toolbar-filters">
          <div className="v2-soc-search-box">
            <LucideIcon name="search" size={15} />
            <input
              type="search"
              value={search}
              onChange={(e) => applyFilterPatch({ q: e.target.value })}
              placeholder={
                activeTab === "journal"
                  ? t("board.journal.searchPlaceholder", "Name, ID, group, or script…")
                  : activeTab === "event"
                    ? t("board.event.searchPlaceholder", "Title, description, event ID, or script…")
                    : t("board.decision.searchPlaceholder", "Name, ID, group, or script…")
              }
              aria-label={tLocale(locale, "v2.ui.ca6e1c2f", "Search entries")}
            />
          </div>

          <select
            className="v2-soc-select"
            value={groupFilter}
            onChange={(e) => applyFilterPatch({ group: e.target.value })}
            aria-label={
              activeTab === "journal"
                ? t("board.journal.groups", "Journal group")
                : activeTab === "event"
                  ? t("board.event.groups", "Event group")
                  : t("board.decision.groups", "Decision group")
            }
          >
            <option value="all">
              {activeTab === "journal"
                ? tLocale(locale, "v2.ui.86479ed9", "All Journal Groups ({v0})", { v0: journalGroupOptions.length })
                : activeTab === "event"
                  ? tLocale(locale, "v2.ui.4ebfd921", "All Event Groups ({v0})", { v0: eventGroupOptions.length })
                  : tLocale(locale, "v2.ui.4b32d465", "All Decision Groups ({v0})", { v0: decisionGroupOptions.length })}
            </option>
            {(activeTab === "journal"
              ? journalGroupOptions
              : activeTab === "event"
                ? eventGroupOptions
                : decisionGroupOptions
            ).map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label} ({opt.count})
              </option>
            ))}
          </select>

          {activeTab === "journal" ? (
            <>
              {journalDlcOptions.length > 0 ? (
                <select
                  className="v2-soc-select is-compact"
                  value={eventDlc}
                  onChange={(e) => applyFilterPatch({ dlc: e.target.value })}
                  aria-label={tLocale(locale, "v2.ui.374e047d", "DLC filter")}
                >
                  <option value="all">
                    {tLocale(locale, "v2.ui.01432fa8", "All DLCs ({v0})", { v0: journalDlcOptions.length })}
                  </option>
                  {journalDlcOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label} ({opt.count})
                    </option>
                  ))}
                </select>
              ) : null}
              <div className="v2-soc-seg-group" role="group" aria-label={tLocale(locale, "v2.ui.9b6bf301", "Journal Features")}>
                {(
                  [
                    ["all", tLocale(locale, "ui.all", "All")],
                    ["progressbar", tLocale(locale, "v2.ui.94249d2a", "Progress Bar")],
                    ["timeout", tLocale(locale, "v2.ui.013f05df", "Timeout")],
                    ["pulse", tLocale(locale, "v2.ui.6b492f6a", "Pulse")],
                    ["country_specific", tLocale(locale, "v2.ui.8acfdfa3", "Country")],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`v2-soc-seg-btn ${journalFeature === key ? "is-active" : ""}`}
                    aria-pressed={journalFeature === key}
                    onClick={() => applyFilterPatch({ feature: key })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          ) : null}

          {activeTab === "event" ? (
            <>
              <select
                className="v2-soc-select is-compact"
                value={eventType}
                onChange={(e) => applyFilterPatch({ type: e.target.value })}
                aria-label={t("board.event.types", "Event types")}
              >
                <option value="all">{t("board.event.allTypes", "All types")}</option>
                {eventTypeOptions.map((et) => (
                  <option key={et} value={et}>
                    {getEventTypeLabel(et, locale, i18n)}
                  </option>
                ))}
              </select>

              {eventDlcOptions.length > 0 ? (
                <select
                  className="v2-soc-select is-compact"
                  value={eventDlc}
                  onChange={(e) => applyFilterPatch({ dlc: e.target.value })}
                  aria-label={tLocale(locale, "v2.ui.374e047d", "DLC filter")}
                >
                  <option value="all">{tLocale(locale, "v2.ui.01432fa8", "All DLCs ({v0})", { v0: eventDlcOptions.length })}</option>
                  {eventDlcOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label} ({opt.count})
                    </option>
                  ))}
                </select>
              ) : null}

              <div className="v2-soc-seg-group" role="group" aria-label={t("board.event.flavorKinds", "Event kind")}>
                {(
                  [
                    ["all", tLocale(locale, "ui.all", "All")],
                    ["flavor", tLocale(locale, "v2.ui.1dd987f9", "Flavor")],
                    ["generic", tLocale(locale, "v2.ui.ddb9a4c4", "Generic")],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`v2-soc-seg-btn ${eventFlavorKind === key ? "is-active" : ""}`}
                    aria-pressed={eventFlavorKind === key}
                    onClick={() => applyFilterPatch({ kind: key })}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="v2-soc-seg-group" role="group" aria-label={tLocale(locale, "v2.ui.c56316b5", "Visibility")}>
                {(
                  [
                    ["all", tLocale(locale, "v2.ui.ffdd35bf", "All")],
                    ["visible_only", tLocale(locale, "v2.ui.2a4961fc", "Visible")],
                    ["hidden_only", tLocale(locale, "v2.ui.316747a7", "Hidden")],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`v2-soc-seg-btn ${eventHiddenMode === key ? "is-active" : ""}`}
                    aria-pressed={eventHiddenMode === key}
                    onClick={() => applyFilterPatch({ hidden: key })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          ) : null}

          {isModSite ? (
            <div className="v2-soc-seg-group" role="group" aria-label={tLocale(locale, "v2.ui.9a1f4144", "Mod Changes")}>
              {(
                [
                  ["all", tLocale(locale, "ui.all", "All")],
                  ["added", tLocale(locale, "v2.ui.f6a08cbd", "Mod New")],
                  ["adjusted", tLocale(locale, "v2.ui.22d61ac2", "Mod Adjusted")],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`v2-soc-seg-btn ${modFilter === key ? "is-active" : ""}`}
                  aria-pressed={modFilter === key}
                  onClick={() => applyFilterPatch({ mod: key })}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}

          {hasActiveFilter ? (
            <button type="button" className="v2-btn is-sm v2-soc-reset-btn" onClick={resetFilters}>
              <LucideIcon name="rotate-ccw" size={14} />
              <span>{t("board.journal.reset", "Reset")}</span>
            </button>
          ) : null}
        </div>
      </header>

      {/* Main Master-Detail Split Layout */}
      <div className="v2-soc-layout">
        {/* Left List Pane */}
        <aside className="v2-card v2-soc-list-pane" aria-label={tLocale(locale, "v2.ui.c67205d3", "Entry list")}>
          {totalMatchedCount === 0 ? (
            <div className="v2-soc-empty-pane">
              <p className="v2-muted">
                {activeTab === "journal"
                  ? t("board.journal.empty", "No matching journals.")
                  : activeTab === "event"
                    ? t("board.event.empty", "No matching events.")
                    : t("board.decision.empty", "No matching decisions.")}
              </p>
            </div>
          ) : (
            <div className="v2-soc-list-scroll" ref={listScrollRef}>
              {visibleGroupsSlice.kind === "journal"
                ? visibleGroupsSlice.groups.map((grp) => (
                    <section key={grp.groupKey} className="v2-soc-group">
                      <header className="v2-soc-group-head">
                        <strong title={grp.groupName}>{grp.groupName}</strong>
                        <span className="v2-muted v2-num">{formatNumber(grp.items.length, locale, 0)}</span>
                      </header>
                      <div className="v2-soc-card-list">
                        {grp.items.map((j) => {
                          const jId = getJournalId(j);
                          const isSelected = getJournalId(activeJournal) === jId;
                          const iconUrl = resolveContentIconUrl(j.icon, route.siteId);
                          const title = getJournalTitle(j, locale, i18n.dataMessages);
                          const mc = getSocietyModChange(j, route.siteId);
                          const summary = extractJournalMechanicsSummary(j);
                          const targetRoute = `/journal/${encodeURIComponent(jId)}`;
                          return (
                            <a
                              key={jId}
                              ref={isSelected ? selectedRowRef : undefined}
                              href={buildHref(targetRoute, { query: activeFilterQuery })}
                              className={`v2-soc-row-card ${isSelected ? "is-selected" : ""}`}
                              aria-current={isSelected ? "true" : undefined}
                              onClick={(e) => onSpaLinkClick(e, targetRoute, activeFilterQuery)}
                            >
                              {iconUrl ? (
                                <img className="v2-soc-row-icon" src={iconUrl} alt="" loading="lazy" />
                              ) : null}
                              <div className="v2-soc-row-body">
                                <div className="v2-soc-row-title">{title}</div>
                                <div className="v2-soc-row-sub">
                                  <code className="v2-mono">{jId}</code>
                                </div>
                                {summary.hasProgressbar || summary.timeoutRaw || summary.pulses.length > 0 || mc ? (
                                  <div className="v2-soc-row-badges">
                                    {summary.hasProgressbar ? (
                                      <span className="v2-soc-mini-tag">{tLocale(locale, "v2.ui.9141b20a", "Progress")}</span>
                                    ) : null}
                                    {summary.timeoutRaw ? (
                                      <span className="v2-soc-mini-tag">{tLocale(locale, "v2.ui.013f05df", "Timeout")}</span>
                                    ) : null}
                                    {summary.pulses.length > 0 ? (
                                      <span className="v2-soc-mini-tag">{tLocale(locale, "v2.ui.6b492f6a", "Pulse")}</span>
                                    ) : null}
                                    {renderModTag(mc)}
                                  </div>
                                ) : null}
                              </div>
                            </a>
                          );
                        })}
                      </div>
                    </section>
                  ))
                : null}

              {visibleGroupsSlice.kind === "event"
                ? visibleGroupsSlice.groups.map((grp) => (
                    <section key={grp.groupKey} className="v2-soc-group">
                      <header className="v2-soc-group-head">
                        <strong title={grp.groupTitle}>{grp.groupTitle}</strong>
                        <span className="v2-muted v2-num">{formatNumber(grp.items.length, locale, 0)}</span>
                      </header>
                      <div className="v2-soc-card-list">
                        {grp.items.map((ev) => {
                          const isSelected = activeEvent?.key === ev.key;
                          const iconUrl = resolveContentIconUrl(ev.icon, route.siteId);
                          const title = getEventTitle(ev, locale, i18n);
                          const mc = getSocietyModChange(ev, route.siteId);
                          const targetRoute = `/event/${encodeURIComponent(ev.key)}`;
                          return (
                            <a
                              key={ev.key}
                              ref={isSelected ? selectedRowRef : undefined}
                              href={buildHref(targetRoute, { query: activeFilterQuery })}
                              className={`v2-soc-row-card ${isSelected ? "is-selected" : ""}`}
                              aria-current={isSelected ? "true" : undefined}
                              onClick={(e) => onSpaLinkClick(e, targetRoute, activeFilterQuery)}
                            >
                              {iconUrl ? (
                                <img className="v2-soc-row-icon" src={iconUrl} alt="" loading="lazy" />
                              ) : null}
                              <div className="v2-soc-row-body">
                                <div className="v2-soc-row-title">{title}</div>
                                <div className="v2-soc-row-sub">
                                  <code className="v2-mono">{ev.key}</code>
                                  <span>·</span>
                                  <span>{getEventTypeLabel(ev.event_type, locale, i18n)}</span>
                                  {ev.options.length > 0 ? (
                                    <>
                                      <span>·</span>
                                      <span className="v2-num">
                                        {tLocale(locale, "v2.ui.ee483c1b", "{v0} opts", { v0: ev.options.length })}
                                      </span>
                                    </>
                                  ) : null}
                                </div>
                                {ev.hidden || mc ? (
                                  <div className="v2-soc-row-badges">
                                    {ev.hidden ? (
                                      <span className="v2-soc-mini-tag is-hidden">
                                        {t("board.event.hiddenMarker", "Hidden")}
                                      </span>
                                    ) : null}
                                    {renderModTag(mc)}
                                  </div>
                                ) : null}
                              </div>
                            </a>
                          );
                        })}
                      </div>
                    </section>
                  ))
                : null}

              {visibleGroupsSlice.kind === "decision"
                ? visibleGroupsSlice.groups.map((grp) => (
                    <section key={grp.groupKey} className="v2-soc-group">
                      <header className="v2-soc-group-head">
                        <strong title={grp.groupLabel}>{grp.groupLabel}</strong>
                        <span className="v2-muted v2-num">{formatNumber(grp.items.length, locale, 0)}</span>
                      </header>
                      <div className="v2-soc-card-list">
                        {grp.items.map((dec) => {
                          const dId = getDecisionId(dec);
                          const isSelected = getDecisionId(activeDecision) === dId;
                          const name = getDecisionName(dec, locale, i18n.dataMessages);
                          const mc = getSocietyModChange(dec, route.siteId);
                          const targetRoute = `/decision/${encodeURIComponent(dId)}`;
                          const cScopeCount = Array.isArray((dec as { country_scope?: string[] }).country_scope)
                            ? ((dec as { country_scope?: string[] }).country_scope || []).length
                            : 0;
                          return (
                            <a
                              key={dId}
                              ref={isSelected ? selectedRowRef : undefined}
                              href={buildHref(targetRoute, { query: activeFilterQuery })}
                              className={`v2-soc-row-card ${isSelected ? "is-selected" : ""}`}
                              aria-current={isSelected ? "true" : undefined}
                              onClick={(e) => onSpaLinkClick(e, targetRoute, activeFilterQuery)}
                            >
                              <div className="v2-soc-row-body">
                                <div className="v2-soc-row-title">{name}</div>
                                <div className="v2-soc-row-sub">
                                  <code className="v2-mono">{dId}</code>
                                </div>
                                {cScopeCount > 0 || mc ? (
                                  <div className="v2-soc-row-badges">
                                    {cScopeCount > 0 ? (
                                      <span className="v2-soc-mini-tag v2-num">
                                        {tLocale(locale, "v2.ui.eab74b88", "{v0} countries", { v0: cScopeCount })}
                                      </span>
                                    ) : null}
                                    {renderModTag(mc)}
                                  </div>
                                ) : null}
                              </div>
                            </a>
                          );
                        })}
                      </div>
                    </section>
                  ))
                : null}

              {visibleGroupsSlice.shown < totalMatchedCount ? (
                <div className="v2-soc-load-more">
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={() => setRenderLimit((prev) => prev + RENDER_CAP_STEP)}
                  >
                    {tLocale(locale, "v2.ui.f34720c6", "Load more ({v0} remaining)", { v0: formatNumber(totalMatchedCount - visibleGroupsSlice.shown, locale, 0) })}
                  </button>
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={() => setRenderLimit(totalMatchedCount)}
                  >
                    {tLocale(locale, "v2.ui.15e50271", "Show all")}
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </aside>

        {/* Right Detail Pane */}
        <section className="v2-card v2-soc-detail-pane" aria-label={tLocale(locale, "v2.ui.d79a85bb", "Entry detail")}>
          {activeTab === "journal" && activeJournal ? (
            <JournalDetailView
              journal={activeJournal}
              journalEntryGroups={journalEntryGroups}
              byTag={byTag}
              byJournal={byJournal}
              byEvent={byEvent}
              byDecision={byDecision}
              activatedBy={activationSourcesByJournal.get(getJournalId(activeJournal)) || []}
              byCharacter={byCharacter}
              characterRefs={characterRefs}
              byStateRegion={byStateRegion}
              byGeoRegion={byGeoRegion}
              byLaw={byLaw}
              onFilterByGroup={handleFilterByGroup}
              onBack={() => navigate("/journal", { query: activeFilterQuery })}
            />
          ) : activeTab === "event" && activeEvent ? (
            <EventDetailView
              event={activeEvent}
              byTag={byTag}
              byEvent={byEvent}
              byJournal={byJournal}
              byDecision={byDecision}
              triggeredBy={reverseTriggersByEvent.get(activeEvent.key) || []}
              byCharacter={byCharacter}
              characterRefs={characterRefs}
              byStateRegion={byStateRegion}
              byGeoRegion={byGeoRegion}
              byLaw={byLaw}
              onFilterByGroup={handleFilterByGroup}
              onBack={() => navigate("/event", { query: activeFilterQuery })}
            />
          ) : activeTab === "decision" && activeDecision ? (
            <DecisionDetailView
              decision={activeDecision}
              byTag={byTag}
              byJournal={byJournal}
              byEvent={byEvent}
              byCharacter={byCharacter}
              characterRefs={characterRefs}
              byStateRegion={byStateRegion}
              byGeoRegion={byGeoRegion}
              byLaw={byLaw}
              onFilterByGroup={handleFilterByGroup}
              onBack={() => navigate("/decision", { query: activeFilterQuery })}
            />
          ) : (
            <div className="v2-soc-empty-pane">
              <h2>
                {selectedId
                  ? tLocale(locale, "v2.ui.2d2f2426", "Entry not found")
                  : totalMatchedCount === 0
                    ? activeTab === "journal"
                      ? t("board.journal.empty", "No matching journals.")
                      : activeTab === "event"
                        ? t("board.event.empty", "No matching events.")
                        : t("board.decision.empty", "No matching decisions.")
                    : activeTab === "journal"
                      ? t("board.journal.selectTitle", "Select a journal")
                      : activeTab === "event"
                        ? t("board.event.selectTitle", "Select an event")
                        : t("board.decision.selectTitle", "Select a decision")}
              </h2>
              {selectedId ? <code className="v2-mono v2-soc-empty-id">{selectedId}</code> : null}
              <p className="v2-muted">
                {selectedId
                  ? tLocale(locale, "v2.ui.1c513672", "It may belong to a different database (e.g. Victorian Century) or game version.")
                  : totalMatchedCount === 0
                    ? tLocale(locale, "v2.ui.fc0fe69f", "Try adjusting your search keywords or resetting the active filters.")
                    : tLocale(locale, "v2.ui.78351c42", "Pick an entry from the left list to inspect its mechanics, conditions, and script.")}
              </p>
              {selectedId ? (
                <button
                  type="button"
                  className="v2-btn is-sm"
                  onClick={() => navigate(`/${activeTab}`)}
                >
                  {t("board.content.back", "Back to list")}
                </button>
              ) : totalMatchedCount === 0 && hasActiveFilter ? (
                <button type="button" className="v2-btn is-sm" onClick={resetFilters}>
                  <LucideIcon name="rotate-ccw" size={14} />
                  <span>{t("board.journal.reset", "Reset filters")}</span>
                </button>
              ) : null}
            </div>
          )}
        </section>
      </div>
    </section>
  );
}
