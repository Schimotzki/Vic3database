import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { WideDialog } from "@/components/WideDialog";
import { useApp } from "@/core/app-context";
import { loadSearchIndex } from "@/core/data-loader";
import {
  cleanPdxLocText,
  collectRuntimeDatasetRefs,
  extractNestedLookupKey,
  formatParadoxYmlSnippet,
  getDefaultLocSource,
  hydrateLocMetaEntries,
  loadLocLookupLocale,
  loadLocLookupMeta,
  loadLocLookupVcOverrides,
  parseLocQuery,
  searchLocEntries,
  serializeLocQuery,
  tokenizeRawPdxText,
  type LocCategoryFilter,
  type LocEntryRecord,
  type LocLookupMetaPayload,
  type LocReferenceItem,
  type LocSourceFilter,
} from "@/core/domain/loc-lookup-engine";
import { formatNumber } from "@/core/i18n";
import { getLocaleConfig, LOCALE_LIST, type Locale } from "@/core/locales-config";
import { buildCleanUrl } from "@/core/router";
import { siteDisplayTitle } from "@/core/site-manifest";
import { normalizeTelemetrySearchQuery, trackSearch } from "@/core/telemetry";
import type { SearchIndex } from "@/core/types";
import "@/styles/loc-lookup-page.css";

const LIST_BATCH = 80;

const EXAMPLE_KEYS = [
  "ethno_nationalist_leaders.tt",
  "concept_political_movement",
  "agitator_spawn_tt",
];

function RawTokenizedText({
  raw,
  knownKeys,
  onJumpKey,
}: {
  raw: string;
  knownKeys?: ReadonlySet<string>;
  onJumpKey?: (nestedKey: string) => void;
}) {
  const tokens = useMemo(() => tokenizeRawPdxText(raw), [raw]);
  if (!raw) return <span className="v2-muted">—</span>;
  return (
    <>
      {tokens.map((tok, idx) => {
        const nestedTarget = knownKeys && onJumpKey ? extractNestedLookupKey(tok, knownKeys) : null;
        if (tok.kind === "macro") {
          return nestedTarget ? (
            <button
              key={idx}
              type="button"
              className="v2-loc-tok-macro v2-loc-tok-link"
              title={`→ ${nestedTarget}`}
              onClick={() => onJumpKey?.(nestedTarget)}
            >
              {tok.text}
            </button>
          ) : (
            <span key={idx} className="v2-loc-tok-macro">
              {tok.text}
            </span>
          );
        }
        if (tok.kind === "bracket") {
          return nestedTarget ? (
            <button
              key={idx}
              type="button"
              className="v2-loc-tok-bracket v2-loc-tok-link"
              title={`→ ${nestedTarget}`}
              onClick={() => onJumpKey?.(nestedTarget)}
            >
              {tok.text}
            </button>
          ) : (
            <span key={idx} className="v2-loc-tok-bracket">
              {tok.text}
            </span>
          );
        }
        if (tok.kind === "color") {
          return (
            <span key={idx} className="v2-loc-tok-color">
              {tok.text}
            </span>
          );
        }
        if (tok.kind === "icon") {
          return (
            <span key={idx} className="v2-loc-tok-icon">
              {tok.text}
            </span>
          );
        }
        if (tok.kind === "newline") {
          return (
            <span key={idx} className="v2-loc-tok-nl">
              {tok.text}
            </span>
          );
        }
        return <span key={idx}>{tok.text}</span>;
      })}
    </>
  );
}

export function LocalizationLookupPage() {
  const { route, manifest, locale, version, dataset, navigate, t } = useApp();
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const initialQuery = useMemo(
    () => parseLocQuery(route.query, locale, manifest.id),
    [route.query.toString(), locale, manifest.id],
  );

  const [rawInput, setRawInput] = useState(initialQuery.q);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery.q);
  const [category, setCategory] = useState<LocCategoryFilter>(initialQuery.category);
  const [sourceFilter, setSourceFilter] = useState<LocSourceFilter>(initialQuery.source);
  const [onlyReferenced, setOnlyReferenced] = useState(initialQuery.onlyReferenced);
  const [compareLocales, setCompareLocales] = useState<Locale[]>(initialQuery.compareLocales);
  const [selectedKey, setSelectedKey] = useState(initialQuery.selectedKey);
  const [visibleCount, setVisibleCount] = useState(LIST_BATCH);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [meta, setMeta] = useState<LocLookupMetaPayload | null>(null);
  const [metaLoading, setMetaLoading] = useState(true);
  const [dictsByLocale, setDictsByLocale] = useState<Partial<Record<Locale, Record<string, string>>>>({});
  const [overridesByLocale, setOverridesByLocale] = useState<Partial<Record<Locale, Record<string, string>>>>({});
  const [loadingLocales, setLoadingLocales] = useState<Set<Locale>>(new Set());

  const [copiedId, setCopiedId] = useState("");
  const [wideOpen, setWideOpen] = useState(false);
  const [keyHistory, setKeyHistory] = useState<string[]>([]);
  const [refSearchIndex, setRefSearchIndex] = useState<SearchIndex | null>(null);

  // Lazily load current site search index to display human-readable entity titles on citation pills
  useEffect(() => {
    let cancelled = false;
    loadSearchIndex(manifest.id, version, locale).then((idx) => {
      if (!cancelled && idx) setRefSearchIndex(idx);
    });
    return () => {
      cancelled = true;
    };
  }, [manifest.id, version, locale]);

  const entityNameLookup = useMemo(() => {
    const map = new Map<string, string>();
    if (!refSearchIndex) return map;
    for (const entry of refSearchIndex.entries) {
      const name =
        entry.names?.[locale] ||
        (locale === "zh-Hant" ? entry.names?.["zh-Hans"] : "") ||
        entry.names?.en ||
        "";
      if (name && entry.key) {
        map.set(`${entry.kind}:${entry.key}`, name);
      }
    }
    return map;
  }, [refSearchIndex, locale]);

  useEffect(() => {
    document.title = `${t("v2.loc.pageTitle", "Localization Lookup")} - ${siteDisplayTitle(manifest, locale)}`;
  }, [manifest, locale, t]);

  // Sync URL ?q= when user jumps here from Ctrl+K modal
  useEffect(() => {
    const urlQ = route.query.get("q");
    if (urlQ !== null && urlQ !== rawInput) {
      setRawInput(urlQ);
      setDebouncedQuery(urlQ);
      setSelectedKey(route.query.get("key") || "");
    }
  }, [route.query.toString()]);

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(rawInput);
      setVisibleCount(LIST_BATCH);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [rawInput]);

  // Lazily load meta index once on page mount
  useEffect(() => {
    let cancelled = false;
    setMetaLoading(true);
    loadLocLookupMeta().then((payload) => {
      if (cancelled) return;
      setMeta(payload);
      setMetaLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const requiredLocales = useMemo(() => {
    const set = new Set<Locale>(compareLocales);
    set.add(locale);
    return [...set];
  }, [compareLocales, locale]);

  useEffect(() => {
    let cancelled = false;
    const missing = requiredLocales.filter((loc) => !dictsByLocale[loc]);
    if (missing.length === 0) return;

    setLoadingLocales((prev) => {
      const next = new Set(prev);
      for (const l of missing) next.add(l);
      return next;
    });

    Promise.all(
      missing.map(async (loc) => {
        const [dict, ov] = await Promise.all([
          loadLocLookupLocale(loc),
          loadLocLookupVcOverrides(loc),
        ]);
        return { loc, dict, ov };
      }),
    ).then((loaded) => {
      if (cancelled) return;
      setDictsByLocale((prev) => {
        const next = { ...prev };
        for (const item of loaded) next[item.loc] = item.dict;
        return next;
      });
      setOverridesByLocale((prev) => {
        const next = { ...prev };
        for (const item of loaded) next[item.loc] = item.ov;
        return next;
      });
      setLoadingLocales((prev) => {
        const next = new Set(prev);
        for (const item of loaded) next.delete(item.loc);
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [requiredLocales, dictsByLocale]);

  const entries = useMemo(() => (meta ? hydrateLocMetaEntries(meta) : []), [meta]);
  const knownKeySet = useMemo(() => new Set(entries.map((e) => e.key)), [entries]);

  const syncUrl = useCallback(
    (next: {
      q?: string;
      category?: LocCategoryFilter;
      source?: LocSourceFilter;
      onlyReferenced?: boolean;
      compareLocales?: Locale[];
      selectedKey?: string;
    }) => {
      const qs = serializeLocQuery(
        {
          q: next.q ?? rawInput,
          category: next.category ?? category,
          source: next.source ?? sourceFilter,
          onlyReferenced: next.onlyReferenced ?? onlyReferenced,
          compareLocales: next.compareLocales ?? compareLocales,
          selectedKey: next.selectedKey ?? selectedKey,
        },
        locale,
        manifest.id,
      );
      navigate("/loc", { query: qs, replace: true });
    },
    [rawInput, category, sourceFilter, onlyReferenced, compareLocales, selectedKey, locale, manifest.id, navigate],
  );

  const searchResult = useMemo(
    () =>
      searchLocEntries({
        entries,
        query: debouncedQuery,
        category,
        source: sourceFilter,
        onlyReferenced,
        searchLocales: requiredLocales,
        dictsByLocale,
        overridesByLocale,
        limit: 400,
      }),
    [
      entries,
      debouncedQuery,
      category,
      sourceFilter,
      onlyReferenced,
      requiredLocales,
      dictsByLocale,
      overridesByLocale,
    ],
  );

  const activeEntry: LocEntryRecord | null = useMemo(() => {
    if (searchResult.hits.length === 0) return null;
    const hit = searchResult.hits.find((h) => h.entry.key === selectedKey);
    return hit ? hit.entry : searchResult.hits[0].entry;
  }, [searchResult.hits, selectedKey]);

  const reportLocSearchNow = useCallback(
    (overrideQuery?: string) => {
      const q = (overrideQuery ?? debouncedQuery).trim();
      const normQ = normalizeTelemetrySearchQuery(q);
      if (metaLoading || loadingLocales.size > 0 || normQ.length < 2) return;
      const normDebounced = normalizeTelemetrySearchQuery(debouncedQuery);
      let exactTotal = searchResult.totalMatches;
      if (normQ !== normDebounced) {
        exactTotal = searchLocEntries({
          entries,
          query: q,
          category,
          source: sourceFilter,
          onlyReferenced,
          searchLocales: requiredLocales,
          dictsByLocale,
          overridesByLocale,
          limit: 400,
        }).totalMatches;
      }
      trackSearch({
        siteId: manifest.id,
        locale,
        query: q,
        src: "loc",
        count: exactTotal,
        zero: exactTotal === 0,
      });
    },
    [
      debouncedQuery,
      metaLoading,
      loadingLocales.size,
      manifest.id,
      locale,
      searchResult.totalMatches,
      entries,
      category,
      sourceFilter,
      onlyReferenced,
      requiredLocales,
      dictsByLocale,
      overridesByLocale,
    ],
  );

  useEffect(() => {
    const q = debouncedQuery.trim();
    if (metaLoading || loadingLocales.size > 0 || q.length < 2) return;
    const timer = window.setTimeout(() => {
      trackSearch({
        siteId: manifest.id,
        locale,
        query: q,
        src: "loc",
        count: searchResult.totalMatches,
        zero: searchResult.totalMatches === 0,
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [debouncedQuery, metaLoading, loadingLocales.size, manifest.id, locale, searchResult.totalMatches]);

  // Keep selectedKey & URL strictly synchronized when search results shift
  useEffect(() => {
    if (!activeEntry) return;
    if (selectedKey && selectedKey !== activeEntry.key) {
      setSelectedKey(activeEntry.key);
      syncUrl({ selectedKey: activeEntry.key });
    }
  }, [activeEntry?.key, selectedKey, syncUrl]);

  // Keyboard shortcuts: '/' focuses search, Up/Down steps through matching entries
  useEffect(() => {
    if (wideOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA") {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && searchResult.hits.length > 0) {
        e.preventDefault();
        const curKey = activeEntry?.key || selectedKey;
        const idx = searchResult.hits.findIndex((h) => h.entry.key === curKey);
        const nextIdx =
          e.key === "ArrowDown"
            ? Math.min(searchResult.hits.length - 1, idx + 1)
            : Math.max(0, idx - 1);
        const nextHit = searchResult.hits[nextIdx];
        if (nextHit) {
          setSelectedKey(nextHit.entry.key);
          syncUrl({ selectedKey: nextHit.entry.key });
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [wideOpen, searchResult.hits, activeEntry?.key, selectedKey, syncUrl]);

  const handleJumpNestedKey = useCallback(
    (nestedKey: string) => {
      if (!nestedKey || nestedKey === activeEntry?.key) return;
      if (activeEntry?.key) {
        setKeyHistory((prev) => [...prev.slice(-15), activeEntry.key]);
      }
      setWideOpen(false);
      setRawInput(nestedKey);
      setDebouncedQuery(nestedKey);
      setCategory("all");
      setOnlyReferenced(false);
      setSelectedKey(nestedKey);
      syncUrl({ q: nestedKey, category: "all", onlyReferenced: false, selectedKey: nestedKey });
    },
    [activeEntry?.key, syncUrl],
  );

  const handleBackNestedKey = () => {
    const prevKey = keyHistory[keyHistory.length - 1];
    if (!prevKey) return;
    setKeyHistory((prev) => prev.slice(0, -1));
    setRawInput(prevKey);
    setDebouncedQuery(prevKey);
    setSelectedKey(prevKey);
    syncUrl({ q: prevKey, selectedKey: prevKey });
  };

  const mergedRefs: LocReferenceItem[] = useMemo(() => {
    if (!activeEntry) return [];
    const runtime = collectRuntimeDatasetRefs(dataset, activeEntry.key);
    if (runtime.length === 0) return activeEntry.refs;
    const seen = new Set(activeEntry.refs.map((r) => `${r.kind}:${r.entityKey}:${r.siteId}`));
    const combined = [...activeEntry.refs];
    for (const r of runtime) {
      const sig = `${r.kind}:${r.entityKey}:${r.siteId}`;
      if (!seen.has(sig)) {
        seen.add(sig);
        combined.push(r);
      }
    }
    return combined;
  }, [activeEntry, dataset]);

  const toggleCompareLocale = (target: Locale) => {
    setCompareLocales((prev) => {
      let next: Locale[];
      if (prev.includes(target)) {
        if (prev.length <= 1) return prev;
        next = prev.filter((l) => l !== target);
      } else {
        if (prev.length >= 4) return prev;
        next = [...prev, target];
      }
      syncUrl({ compareLocales: next });
      return next;
    });
  };

  const handleResetFilters = () => {
    const defSrc = getDefaultLocSource(manifest.id);
    setRawInput("");
    setDebouncedQuery("");
    setCategory("all");
    setSourceFilter(defSrc);
    setOnlyReferenced(false);
    setSelectedKey("");
    syncUrl({ q: "", category: "all", source: defSrc, onlyReferenced: false, selectedKey: "" });
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? "" : cur)), 1600);
    });
  };

  const handleCopyShare = () => {
    const qs = serializeLocQuery(
      {
        q: rawInput,
        category,
        source: sourceFilter,
        onlyReferenced,
        compareLocales,
        selectedKey: activeEntry?.key || selectedKey,
      },
      locale,
      manifest.id,
    );
    const url = new URL(window.location.href);
    url.search = qs.toString();
    handleCopy("share", url.toString());
  };

  const categoryOptions: Array<{ id: LocCategoryFilter; labelKey: string; fallback: string }> = [
    { id: "all", labelKey: "v2.loc.cat.all", fallback: "All" },
    { id: "tooltip", labelKey: "v2.loc.cat.tooltip", fallback: "Tooltips (*.tt)" },
    { id: "concept", labelKey: "v2.loc.cat.concept", fallback: "Concepts" },
    { id: "custom_loc", labelKey: "v2.loc.cat.customLoc", fallback: "Custom Loc" },
    { id: "trigger_effect", labelKey: "v2.loc.cat.triggerEffect", fallback: "Triggers & Effects" },
    { id: "modifier", labelKey: "v2.loc.cat.modifier", fallback: "Modifiers" },
    { id: "script", labelKey: "v2.loc.cat.script", fallback: "Script Keys" },
  ];

  const sourceOptions = useMemo(() => {
    const opts: Array<{ id: LocSourceFilter; labelKey: string; fallback: string }> = [
      { id: "vanilla", labelKey: "v2.loc.src.vanilla", fallback: "Vanilla" },
      { id: "all", labelKey: "v2.loc.src.all", fallback: "All Sources" },
      { id: "vc-added", labelKey: "v2.loc.src.vcAdded", fallback: "VC Added" },
      { id: "vc-override", labelKey: "v2.loc.src.vcOverride", fallback: "VC Override" },
    ];
    if (!meta || (meta.raTraitKeys ?? 0) > 0) {
      opts.push({ id: "ra-trait", labelKey: "v2.loc.src.raTrait", fallback: "RA Traits" });
    }
    if (!meta || (meta.trrrAddedKeys ?? 0) > 0) {
      opts.push({ id: "trrr-added", labelKey: "v2.loc.src.trrrAdded", fallback: "TR-RR Compat" });
    }
    return opts;
  }, [meta]);

  const sourceLabel = (src: LocEntryRecord["source"]) => {
    if (src === "vc-override") return t("v2.loc.src.vcOverride", "VC Override");
    if (src === "vc-added") return t("v2.loc.src.vcAdded", "VC Added");
    if (src === "ra-trait") return t("v2.loc.src.raTrait", "RA Traits");
    if (src === "trrr-added") return t("v2.loc.src.trrrAdded", "TR-RR Compat");
    return t("v2.loc.src.vanilla", "Vanilla");
  };

  const refKindLabel = (kind: LocReferenceItem["kind"]) => {
    const map: Record<LocReferenceItem["kind"], [string, string]> = {
      event: ["entity.event", "Event"],
      journal: ["entity.journal", "Journal"],
      decision: ["entity.decision", "Decision"],
      law: ["entity.law", "Law"],
      amendment: ["board.law.tab.amendments", "Amendment"],
      company: ["entity.company", "Company"],
      ideology: ["entity.ideology", "Ideology"],
      building: ["entity.building", "Building"],
      character: ["entity.character", "Character"],
      scripted_trigger: ["v2.loc.ref.trigger", "Scripted Trigger"],
      scripted_effect: ["v2.loc.ref.effect", "Scripted Effect"],
      scripted_button: ["v2.loc.ref.button", "Scripted Button"],
    };
    const [k, fb] = map[kind];
    return t(k, fb);
  };

  const formatRefCountLabel = (count: number) => {
    if (locale === "de" && count === 1) return "1 Verweis";
    if (locale === "en" && count === 1) return "1 ref";
    return t("v2.loc.refCount", "{count} refs", { count });
  };

  const renderCitationsBlock = () => (
    <section className="v2-loc-refs-section">
      <div className="v2-loc-section-label">
        <strong>{t("v2.loc.citationsTitle", "Script & Entity Citations")}</strong>
        <span className="tnum">{mergedRefs.length}</span>
      </div>
      {mergedRefs.length === 0 ? (
        <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-xs)" }}>
          {t(
            "v2.loc.noCitations",
            "No direct event, journal, decision, or law script citations recorded for this key.",
          )}
        </p>
      ) : (
        <div className="v2-loc-refs-list">
          {mergedRefs.map((ref) => {
            const href = ref.routePath
              ? buildCleanUrl({
                  siteId: ref.siteId,
                  locale,
                  routePath: ref.routePath,
                })
              : undefined;
            const lookupKind = ref.kind === "amendment" ? "lawAmendment" : ref.kind;
            const resolvedName =
              entityNameLookup.get(`${lookupKind}:${ref.entityKey}`) ||
              dictsByLocale[locale]?.[ref.entityKey] ||
              "";
            const cleanedName = resolvedName
              ? cleanPdxLocText(resolvedName, dictsByLocale[locale] || {}, locale)
              : "";
            const displayTarget =
              cleanedName && cleanedName !== ref.entityKey
                ? `${cleanedName} (${ref.entityKey})`
                : ref.entityKey;
            const label = `${refKindLabel(ref.kind)}: ${displayTarget}${
              ref.siteId === "victorian-century" ? " [VC]" : ""
            }`;
            if (href) {
              return (
                <a
                  key={`${ref.kind}:${ref.entityKey}:${ref.siteId}`}
                  className="v2-loc-ref-link"
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <EntityPill
                    label={label}
                    colorGroup={ref.colorGroup}
                    interactive={false}
                  />
                  <LucideIcon name="external-link" size={12} className="v2-loc-ref-ext" />
                </a>
              );
            }
            return (
              <EntityPill
                key={`${ref.kind}:${ref.entityKey}:${ref.siteId}`}
                label={label}
                colorGroup={ref.colorGroup}
                interactive={false}
              />
            );
          })}
        </div>
      )}
    </section>
  );

  const hasAnyMarkupOnActive = useMemo(() => {
    if (!activeEntry) return false;
    return compareLocales.some((locCode) => {
      const dict = dictsByLocale[locCode];
      if (!dict) return false;
      const rawVal = dict[activeEntry.key] || "";
      if (!rawVal) return false;
      return cleanPdxLocText(rawVal, dict, locCode) !== rawVal;
    });
  }, [activeEntry, compareLocales, dictsByLocale]);

  const preferVcPrimary = sourceFilter === "vc-override";

  const renderLocaleCards = (entry: LocEntryRecord, inDialog = false) => {
    const colClass =
      compareLocales.length === 1
        ? "cols-1"
        : compareLocales.length === 3
          ? "cols-3"
          : "";
    return (
      <div className={`v2-loc-compare-grid ${colClass}`.trim()}>
        {compareLocales.map((locCode) => {
          const cfg = getLocaleConfig(locCode);
          const dict = dictsByLocale[locCode];
          const isLoadingThis = loadingLocales.has(locCode) || !dict;
          const vanillaRaw = dict?.[entry.key] || "";
          const vcOverrideVal = overridesByLocale[locCode]?.[entry.key] || "";
          const mergedVcDict = { ...(dict || {}), ...(overridesByLocale[locCode] || {}) };

          // In VC Override filter view, lead with VC overridden text and place Vanilla below as baseline comparison
          const showVcOnTop = preferVcPrimary && Boolean(vcOverrideVal);
          const primaryRaw = showVcOnTop ? vcOverrideVal : vanillaRaw;
          const primaryDict = showVcOnTop ? mergedVcDict : dict || {};
          const primaryClean = primaryRaw ? cleanPdxLocText(primaryRaw, primaryDict, locCode) : "";
          const isIdenticalToRaw = Boolean(primaryRaw) && primaryClean === primaryRaw;

          const compareRaw = showVcOnTop ? vanillaRaw : vcOverrideVal;
          const compareDict = showVcOnTop ? dict || {} : mergedVcDict;
          const compareClean = compareRaw ? cleanPdxLocText(compareRaw, compareDict, locCode) : "";

          const cleanCopyId = `${inDialog ? "dlg" : "main"}:clean:${locCode}:${entry.key}`;
          const rawCopyId = `${inDialog ? "dlg" : "main"}:raw:${locCode}:${entry.key}`;

          return (
            <section key={locCode} className="v2-loc-lang-card">
              <header className="v2-loc-lang-card-head">
                <span className="v2-loc-lang-title">
                  <span>{cfg.nativeName}</span>
                  <span className="v2-tag">{locCode}</span>
                  {showVcOnTop ? (
                    <span className="v2-loc-src-badge is-vc-override">
                      {t("v2.loc.src.vcOverride", "VC Override")}
                    </span>
                  ) : null}
                </span>
                {isIdenticalToRaw ? (
                  <span className="v2-muted" style={{ fontSize: 12 }}>
                    {t("v2.loc.plainTextTag", "Plain text")}
                  </span>
                ) : null}
              </header>

              <div>
                <div className="v2-loc-section-label">
                  <span>{t("v2.loc.cleanedLabel", "Readable Text")}</span>
                  {primaryClean ? (
                    <button
                      type="button"
                      className="v2-btn is-sm"
                      style={{ height: 24, padding: "0 7px", fontSize: 12 }}
                      onClick={() => handleCopy(cleanCopyId, primaryClean)}
                    >
                      <LucideIcon name={copiedId === cleanCopyId ? "check" : "copy"} size={12} />
                      <span>
                        {copiedId === cleanCopyId ? t("v2.copied", "Copied") : t("v2.loc.copy", "Copy")}
                      </span>
                    </button>
                  ) : null}
                </div>
                <div className="v2-loc-clean-box">
                  {isLoadingThis ? (
                    <span className="v2-muted">{t("v2.loc.loadingLocale", "Loading…")}</span>
                  ) : primaryClean ? (
                    primaryClean
                  ) : (
                    <span className="v2-muted">
                      {t("v2.loc.missingInLocale", "Not defined in this locale")}
                    </span>
                  )}
                </div>
              </div>

              {!isLoadingThis && primaryRaw && !isIdenticalToRaw ? (
                <div>
                  <div className="v2-loc-section-label">
                    <span>{t("v2.loc.rawLabel", "Raw Localization")}</span>
                    <button
                      type="button"
                      className="v2-btn is-sm"
                      style={{ height: 24, padding: "0 7px", fontSize: 12 }}
                      onClick={() => handleCopy(rawCopyId, primaryRaw)}
                    >
                      <LucideIcon name={copiedId === rawCopyId ? "check" : "copy"} size={12} />
                      <span>
                        {copiedId === rawCopyId ? t("v2.copied", "Copied") : t("v2.loc.copyRaw", "Copy Raw")}
                      </span>
                    </button>
                  </div>
                  <div className="v2-loc-raw-box">
                    <RawTokenizedText
                      raw={primaryRaw}
                      knownKeys={knownKeySet}
                      onJumpKey={handleJumpNestedKey}
                    />
                  </div>
                </div>
              ) : null}

              {compareRaw ? (
                <div className="v2-loc-override-box">
                  <div className="v2-loc-section-label" style={{ marginBottom: 0 }}>
                    <strong style={{ color: "var(--vic-num-accent)" }}>
                      {showVcOnTop
                        ? t("v2.loc.vanillaBaselineHeading", "Vanilla Baseline")
                        : t("v2.loc.vcOverrideHeading", "VC Mod Override")}
                    </strong>
                    <button
                      type="button"
                      className="v2-btn is-sm"
                      style={{ height: 22, padding: "0 7px", fontSize: 12 }}
                      onClick={() => handleCopy(`ov:${locCode}:${entry.key}`, compareRaw)}
                    >
                      <LucideIcon
                        name={copiedId === `ov:${locCode}:${entry.key}` ? "check" : "copy"}
                        size={11}
                      />
                      <span>{t("v2.loc.copyRaw", "Copy Raw")}</span>
                    </button>
                  </div>
                  <div style={{ fontSize: "var(--text-sm)", color: "var(--vic-text-primary)" }}>
                    {compareClean}
                  </div>
                  {compareClean !== compareRaw ? (
                    <div className="v2-loc-raw-box" style={{ padding: "7px 9px" }}>
                      <RawTokenizedText
                        raw={compareRaw}
                        knownKeys={knownKeySet}
                        onJumpKey={handleJumpNestedKey}
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
    );
  };

  return (
    <div className="v2-loc-page">
      <section className="v2-loc-header">
        <div className="v2-loc-header-top">
          <div>
            <h1 className="v2-loc-title">
              <LucideIcon name="languages" size={21} />
              <span>{t("v2.loc.pageTitle", "Special Text & Localization Lookup")}</span>
            </h1>
            <p className="v2-loc-lead">
              {t(
                "v2.loc.pageLead",
                "Search Paradox localization keys (*.tt, custom_loc, concepts, triggers/effects) or reverse-lookup keys from translated text across all 12 languages with raw markup & script citations.",
              )}
            </p>
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {meta ? (
              <span className="v2-tag tnum">
                {t("v2.loc.indexedCount", "{count} keys indexed", {
                  count: formatNumber(
                    sourceFilter === "vanilla"
                      ? meta.vanillaKeys
                      : sourceFilter === "vc-added"
                        ? meta.vcAddedKeys
                        : sourceFilter === "vc-override"
                          ? meta.vcOverrideKeys
                          : sourceFilter === "ra-trait"
                            ? (meta.raTraitKeys ?? 0)
                            : sourceFilter === "trrr-added"
                              ? (meta.trrrAddedKeys ?? 0)
                              : meta.totalKeys,
                    locale,
                    0,
                  ),
                })}
              </span>
            ) : null}
            <button
              type="button"
              className="v2-btn is-sm v2-loc-mobile-toggle"
              aria-expanded={mobileFiltersOpen}
              onClick={() => setMobileFiltersOpen((v) => !v)}
            >
              <LucideIcon name="sliders-horizontal" size={14} />
              <span>{t("v2.loc.toggleFilters", "Filters & Languages")}</span>
              <LucideIcon name={mobileFiltersOpen ? "chevron-up" : "chevron-down"} size={13} />
            </button>
            <button type="button" className="v2-btn is-sm" onClick={handleCopyShare}>
              <LucideIcon name={copiedId === "share" ? "check" : "link"} size={14} />
              <span>
                {copiedId === "share"
                  ? t("v2.copied", "Copied")
                  : t("v2.copyShareLink", "Copy Share Link")}
              </span>
            </button>
          </div>
        </div>

        <div className="v2-loc-search-row">
          <div className="v2-loc-search-box">
            <LucideIcon name="search" size={17} />
            <input
              ref={searchInputRef}
              type="search"
              value={rawInput}
              aria-label={t("v2.loc.searchAria", "Search localization key or translated text")}
              placeholder={t(
                "v2.loc.searchPlaceholder",
                "Enter localization key (e.g. ethno_nationalist_leaders.tt) or translated text…",
              )}
              onChange={(e) => {
                setRawInput(e.target.value);
                setSelectedKey("");
                syncUrl({ q: e.target.value, selectedKey: "" });
              }}
              onKeyDown={(e) => {
                if (!e.nativeEvent.isComposing && e.key === "Enter") {
                  setDebouncedQuery(rawInput);
                  reportLocSearchNow(rawInput);
                }
              }}
            />
            {rawInput ? (
              <button
                type="button"
                className="v2-icon-btn"
                style={{ width: 26, height: 26 }}
                aria-label={t("ui.close", "Clear")}
                onClick={() => {
                  setRawInput("");
                  setDebouncedQuery("");
                  setSelectedKey("");
                  syncUrl({ q: "", selectedKey: "" });
                }}
              >
                <LucideIcon name="x" size={14} />
              </button>
            ) : null}
          </div>
        </div>

        <div className="v2-loc-mobile-summary">
          <span>
            {sourceOptions.find((o) => o.id === sourceFilter)
              ? t(
                  sourceOptions.find((o) => o.id === sourceFilter)!.labelKey,
                  sourceOptions.find((o) => o.id === sourceFilter)!.fallback,
                )
              : sourceFilter}{" "}
            · {compareLocales.join(" + ")}
          </span>
        </div>

        <div className={`v2-loc-collapsible ${mobileFiltersOpen ? "" : "is-collapsed-mobile"}`}>
          <div className="v2-loc-examples" style={{ marginBottom: 8 }}>
            <span>{t("v2.loc.examplesLabel", "Examples:")}</span>
            {EXAMPLE_KEYS.map((ex) => (
              <button
                key={ex}
                type="button"
                className="v2-loc-example-chip"
                onClick={() => {
                  setRawInput(ex);
                  setDebouncedQuery(ex);
                  setCategory("all");
                  setOnlyReferenced(false);
                  setSelectedKey(ex);
                  setMobileFiltersOpen(false);
                  syncUrl({ q: ex, category: "all", onlyReferenced: false, selectedKey: ex });
                }}
              >
                {ex}
              </button>
            ))}
          </div>
          <div className="v2-loc-filters">
            <div className="v2-loc-filter-line">
              <span className="v2-loc-filter-label">{t("v2.loc.filterCategory", "Category:")}</span>
              {categoryOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`v2-btn is-sm ${category === opt.id ? "is-primary" : ""}`}
                  aria-pressed={category === opt.id}
                  onClick={() => {
                    setCategory(opt.id);
                    setSelectedKey("");
                    syncUrl({ category: opt.id, selectedKey: "" });
                  }}
                >
                  {t(opt.labelKey, opt.fallback)}
                </button>
              ))}
            </div>

            <div className="v2-loc-filter-line">
              <span className="v2-loc-filter-label">{t("v2.loc.filterSource", "Source:")}</span>
              {sourceOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`v2-btn is-sm ${sourceFilter === opt.id ? "is-primary" : ""}`}
                  aria-pressed={sourceFilter === opt.id}
                  onClick={() => {
                    setSourceFilter(opt.id);
                    setSelectedKey("");
                    syncUrl({ source: opt.id, selectedKey: "" });
                  }}
                >
                  {t(opt.labelKey, opt.fallback)}
                </button>
              ))}

              <label className="v2-loc-check-label" style={{ marginLeft: 6 }}>
                <input
                  type="checkbox"
                  checked={onlyReferenced}
                  onChange={(e) => {
                    setOnlyReferenced(e.target.checked);
                    setSelectedKey("");
                    syncUrl({ onlyReferenced: e.target.checked, selectedKey: "" });
                  }}
                />
                <span>{t("v2.loc.onlyReferenced", "With script citations only")}</span>
              </label>
            </div>
          </div>

          <div className="v2-loc-lang-bar">
            <span className="v2-loc-filter-label">
              {t("v2.loc.compareLocalesLabel", "Side-by-side Languages (1-4):")}
            </span>
            {LOCALE_LIST.map((item) => {
              const active = compareLocales.includes(item.code);
              const disableAdd = !active && compareLocales.length >= 4;
              return (
                <button
                  key={item.code}
                  type="button"
                  className={`v2-loc-lang-chip ${active ? "is-active" : ""}`}
                  aria-pressed={active}
                  disabled={disableAdd}
                  onClick={() => toggleCompareLocale(item.code)}
                >
                  <span>{item.nativeName}</span>
                  <span style={{ opacity: 0.7, fontSize: 12 }}>{item.code}</span>
                </button>
              );
            })}
          </div>
          <div className="v2-loc-scope-note">
            <LucideIcon name="info" size={13} />
            <span>
              {t(
                "v2.loc.scopeNote",
                "Covers special tooltips (*.tt), concepts, custom_loc, triggers/effects, modifiers & script keys (Vanilla + VC + authorized RA traits + TR-RR). For regular entity names or flavor dialogue, use global search (Ctrl+K).",
              )}
            </span>
          </div>
        </div>
      </section>

      {metaLoading ? (
        <div className="v2-card v2-loc-empty">
          {t("v2.loc.loadingIndex", "Loading localization lookup index on demand…")}
        </div>
      ) : !meta ? (
        <div className="v2-card v2-loc-empty">
          {t("v2.loc.indexUnavailable", "Localization lookup index is unavailable.")}
        </div>
      ) : searchResult.hits.length === 0 ? (
        <div className="v2-card v2-loc-empty">
          <span>{t("v2.noResults", "No matching records found.")}</span>
          <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-xs)", maxWidth: 520, textAlign: "center" }}>
            {t(
              "v2.loc.emptyScopeHint",
              "This index focuses on special script/tooltip/concept/modifier keys rather than regular flavor text. Try switching to All Sources or searching entities globally (Ctrl+K).",
            )}
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
            <button type="button" className="v2-btn is-sm" onClick={handleResetFilters}>
              <LucideIcon name="rotate-ccw" size={13} />
              <span>{t("v2.diff.resetFilters", "Reset Filters")}</span>
            </button>
            <button
              type="button"
              className="v2-btn is-sm is-primary"
              onClick={() => {
                window.dispatchEvent(
                  new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }),
                );
              }}
            >
              <LucideIcon name="search" size={13} />
              <span>{t("v2.loc.openGlobalSearch", "Global Entity Search (Ctrl+K)")}</span>
            </button>
          </div>
        </div>
      ) : (
        <section className="v2-loc-workspace">
          <div className="v2-loc-list-panel">
            <div className="v2-loc-list-head">
              <span>{t("v2.loc.resultsHeading", "Matching Entries")}</span>
              <span className="tnum">
                {formatNumber(searchResult.totalMatches, locale, 0)}
              </span>
            </div>

            <div className="v2-loc-list-scroll">
              {searchResult.hits.slice(0, visibleCount).map((hit) => {
                const isSelected = activeEntry?.key === hit.entry.key;
                const primaryDict = dictsByLocale[locale] || dictsByLocale.en || {};
                const previewRaw =
                  (preferVcPrimary ? overridesByLocale[locale]?.[hit.entry.key] : "") ||
                  primaryDict[hit.entry.key] ||
                  dictsByLocale.en?.[hit.entry.key] ||
                  "";
                const previewClean = previewRaw
                  ? cleanPdxLocText(previewRaw, primaryDict, locale)
                  : "";
                return (
                  <button
                    key={hit.entry.key}
                    type="button"
                    className={`v2-loc-list-item ${isSelected ? "is-selected" : ""}`}
                    onClick={() => {
                      reportLocSearchNow();
                      setSelectedKey(hit.entry.key);
                      syncUrl({ selectedKey: hit.entry.key });
                    }}
                  >
                    <div className="v2-loc-key-text">{hit.entry.key}</div>
                    {previewClean ? (
                      <div className="v2-loc-preview-snippet">{previewClean}</div>
                    ) : null}
                    <div className="v2-loc-badges">
                      <span className={`v2-loc-src-badge is-${hit.entry.source}`}>
                        {sourceLabel(hit.entry.source)}
                      </span>
                      {hit.entry.refs.length > 0 ? (
                        <span className="v2-tag tnum">
                          {formatRefCountLabel(hit.entry.refs.length)}
                        </span>
                      ) : null}
                      {debouncedQuery.trim() && hit.matchedIn !== "key" ? (
                        <span className="v2-tag">
                          {hit.matchedIn === "override"
                            ? t("v2.loc.matchedOverride", "Matched VC override")
                            : t("v2.loc.matchedValue", "Matched text")}
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}

              {searchResult.hits.length > visibleCount ? (
                <div style={{ padding: 12, textAlign: "center" }}>
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={() => setVisibleCount((c) => c + LIST_BATCH)}
                  >
                    {t("v2.searchPage.loadMore", "Show more ({remaining} remaining)", {
                      remaining: formatNumber(searchResult.hits.length - visibleCount, locale, 0),
                    })}
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          {activeEntry ? (
            <article className="v2-loc-detail-panel">
              <header className="v2-loc-detail-head">
                <div style={{ minWidth: 0 }}>
                  <h2 className="v2-loc-detail-key">{activeEntry.key}</h2>
                  <div className="v2-loc-meta-strip">
                    <span className={`v2-loc-src-badge is-${activeEntry.source}`}>
                      {sourceLabel(activeEntry.source)}
                    </span>
                    {activeEntry.sourceFile ? (
                      <span className="v2-loc-file-pill">
                        <LucideIcon name="file-text" size={12} />
                        <span>{activeEntry.sourceFile}</span>
                      </span>
                    ) : null}
                    {activeEntry.vcSourceFile ? (
                      <span className="v2-loc-file-pill">
                        <LucideIcon name="file-diff" size={12} />
                        <span>VC: {activeEntry.vcSourceFile}</span>
                      </span>
                    ) : null}
                  </div>
                </div>

                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {keyHistory.length > 0 ? (
                    <button
                      type="button"
                      className="v2-btn is-sm"
                      onClick={handleBackNestedKey}
                    >
                      <LucideIcon name="arrow-left" size={13} />
                      <span>{t("v2.loc.backPrevKey", "Back")}</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={() => handleCopy(`key:${activeEntry.key}`, activeEntry.key)}
                  >
                    <LucideIcon
                      name={copiedId === `key:${activeEntry.key}` ? "check" : "copy"}
                      size={13}
                    />
                    <span>
                      {copiedId === `key:${activeEntry.key}`
                        ? t("v2.copied", "Copied")
                        : t("v2.loc.copyKey", "Copy Key")}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={() => {
                      const yml = formatParadoxYmlSnippet(
                        activeEntry.key,
                        compareLocales,
                        dictsByLocale,
                        overridesByLocale,
                        preferVcPrimary,
                      );
                      if (yml) handleCopy(`yml:${activeEntry.key}`, yml);
                    }}
                  >
                    <LucideIcon
                      name={copiedId === `yml:${activeEntry.key}` ? "check" : "file-code"}
                      size={13}
                    />
                    <span>
                      {copiedId === `yml:${activeEntry.key}`
                        ? t("v2.copied", "Copied")
                        : t("v2.loc.copyYml", "Copy .yml")}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={() => setWideOpen(true)}
                  >
                    <LucideIcon name="maximize-2" size={13} />
                    <span>{t("v2.dialog.expandView", "Wide View")}</span>
                  </button>
                </div>
              </header>

              {hasAnyMarkupOnActive ? (
                <div className="v2-loc-legend">
                  <span>{t("v2.loc.legendTitle", "Markup Legend:")}</span>
                  <span className="v2-loc-tok-macro">$macro$</span>
                  <span className="v2-loc-tok-bracket">[Concept / SCOPE]</span>
                  <span className="v2-loc-tok-color">#color #!</span>
                  <span className="v2-loc-tok-icon">@icon!</span>
                </div>
              ) : null}

              {renderLocaleCards(activeEntry, false)}

              {renderCitationsBlock()}
            </article>
          ) : null}
        </section>
      )}

      <WideDialog
        open={wideOpen && Boolean(activeEntry)}
        onClose={() => setWideOpen(false)}
        title={activeEntry?.key || ""}
        subtitle={activeEntry?.sourceFile || ""}
        icon="languages"
        maxWidth={1220}
        headerActions={
          activeEntry ? (
            <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className="v2-btn is-sm"
                onClick={() => handleCopy(`dlg-key:${activeEntry.key}`, activeEntry.key)}
              >
                <LucideIcon
                  name={copiedId === `dlg-key:${activeEntry.key}` ? "check" : "copy"}
                  size={13}
                />
                <span>
                  {copiedId === `dlg-key:${activeEntry.key}`
                    ? t("v2.copied", "Copied")
                    : t("v2.loc.copyKey", "Copy Key")}
                </span>
              </button>
              <button
                type="button"
                className="v2-btn is-sm"
                onClick={() => {
                  const yml = formatParadoxYmlSnippet(
                    activeEntry.key,
                    compareLocales,
                    dictsByLocale,
                    overridesByLocale,
                    preferVcPrimary,
                  );
                  if (yml) handleCopy(`dlg-yml:${activeEntry.key}`, yml);
                }}
              >
                <LucideIcon
                  name={copiedId === `dlg-yml:${activeEntry.key}` ? "check" : "file-code"}
                  size={13}
                />
                <span>
                  {copiedId === `dlg-yml:${activeEntry.key}`
                    ? t("v2.copied", "Copied")
                    : t("v2.loc.copyYml", "Copy .yml")}
                </span>
              </button>
            </div>
          ) : null
        }
      >
        {activeEntry ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {renderLocaleCards(activeEntry, true)}
            {renderCitationsBlock()}
          </div>
        ) : null}
      </WideDialog>
    </div>
  );
}
