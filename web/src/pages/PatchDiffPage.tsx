import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { WideDialog } from "@/components/WideDialog";
import { useApp } from "@/core/app-context";
import { trackToolAction } from "@/core/telemetry";
import {
  buildAvailableDiffSources,
  buildSingleEntityFieldSummary,
  buildSplitScriptRows,
  computeLineDiff,
  DIFF_ENTITY_META_MAP,
  DIFF_ENTITY_TYPES,
  DIFF_PRESETS,
  filterDiffItems,
  filterDiffLinesWithContext,
  formatDiffSourceLabel,
  formatUnifiedDiffText,
  getDiffFieldLabel,
  loadAndCompareDiffSources,
  parseDiffQuery,
  parseDiffSourceId,
  serializeDiffQuery,
  type DiffChangeKind,
  type DiffComparisonResult,
  type DiffEntityItem,
  type DiffEntityType,
  type FieldDiffEntry,
} from "@/core/domain/diff-engine";
import { formatNumber } from "@/core/i18n";
import { isChineseLocale } from "@/core/locales-config";
import { buildCleanUrl } from "@/core/router";
import { siteDisplayTitle } from "@/core/site-manifest";
import "@/styles/diff-page.css";

const PAGE_BATCH_SIZE = 60;

const COLOR_DOT_VAR: Record<number, string> = {
  1: "var(--v2-pdx-c1)",
  2: "var(--v2-pdx-c2)",
  3: "var(--v2-pdx-c3)",
  4: "var(--v2-pdx-c4)",
  5: "var(--v2-pdx-c5)",
  6: "var(--v2-pdx-c6)",
  7: "var(--v2-pdx-c7)",
  8: "var(--v2-pdx-c8)",
  9: "var(--v2-pdx-c9)",
  10: "var(--v2-pdx-c10)",
  11: "var(--v2-pdx-c11)",
};

function formatDeltaText(delta: number | null | undefined): string {
  if (delta === null || delta === undefined || Number.isNaN(delta)) return "—";
  const sign = delta > 0 ? "+" : "";
  return `${sign}${Number(delta.toFixed(4))}`;
}

const LOC_KEY_IN_DIFF_RE = /\b(?:concept_[a-z0-9_]+|[a-z][a-z0-9_]*_tt|[a-z][a-z0-9_]+\.tt)\b/gi;
const CUSTOM_TOOLTIP_ASSIGN_RE = /\b(?:custom_tooltip|text)\s*=\s*"?([a-z][a-z0-9_.-]{3,})"?/gi;
const IGNORED_ASSIGN_VALUES = new Set(["yes", "no", "true", "false", "root", "this", "prev", "scope", "always", "none"]);

export function extractDiffLocKeys(text: string | null | undefined, limit = 8): string[] {
  if (!text) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  const pushKey = (raw: string) => {
    const key = raw.trim();
    if (!key || seen.has(key) || IGNORED_ASSIGN_VALUES.has(key.toLowerCase())) return;
    seen.add(key);
    out.push(key);
  };
  for (const m of text.matchAll(LOC_KEY_IN_DIFF_RE)) {
    pushKey(m[0]);
    if (out.length >= limit) return out;
  }
  for (const m of text.matchAll(CUSTOM_TOOLTIP_ASSIGN_RE)) {
    const val = m[1] || "";
    if (val.includes("_") || val.includes(".")) {
      pushKey(val);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

function DiffLocKeyChips({
  keys,
  onLookup,
  label,
}: {
  keys: string[];
  onLookup: (key: string) => void;
  label: string;
}) {
  if (keys.length === 0) return null;
  return (
    <div className="v2-diff-loc-chips" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6, alignItems: "center" }}>
      <span className="v2-muted" style={{ fontSize: "12px", display: "inline-flex", alignItems: "center", gap: 4 }}>
        <LucideIcon name="languages" size={12} />
        <span>{label}</span>
      </span>
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          className="v2-btn is-sm"
          style={{ height: 22, padding: "0 7px", fontSize: "12px", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}
          onClick={() => onLookup(k)}
        >
          <span>{k}</span>
          <LucideIcon name="arrow-up-right" size={11} />
        </button>
      ))}
    </div>
  );
}

function ScriptDiffBlock({
  before,
  after,
  maxLines,
  onlyChanged = false,
}: {
  before: string;
  after: string;
  maxLines?: number;
  onlyChanged?: boolean;
}) {
  const { navigate, t } = useApp();
  const rawLines = useMemo(() => computeLineDiff(before, after), [before, after]);
  const displayLines = useMemo(
    () => (onlyChanged ? filterDiffLinesWithContext(rawLines, 3) : rawLines),
    [rawLines, onlyChanged],
  );
  const shown = maxLines ? displayLines.slice(0, maxLines) : displayLines;
  const locKeys = useMemo(() => {
    const changedText = rawLines
      .filter((l) => l.kind === "added" || l.kind === "removed")
      .map((l) => l.text)
      .join("\n");
    const keys = extractDiffLocKeys(changedText || `${before}\n${after}`, 10);
    return keys;
  }, [rawLines, before, after]);

  return (
    <div>
      {shown.map((line, idx) => {
        if (line.kind === "separator") {
          return (
            <div key={`sep-${idx}`} className="v2-diff-script-line is-sep">
              <span className="v2-diff-script-ln">…</span>
              <span className="v2-diff-script-ln">…</span>
              <span className="v2-diff-script-sign">⋮</span>
              <span>… {line.skipped} unchanged lines …</span>
            </div>
          );
        }
        return (
          <div
            key={idx}
            className={`v2-diff-script-line ${
              line.kind === "added" ? "is-added" : line.kind === "removed" ? "is-removed" : ""
            }`}
          >
            <span className="v2-diff-script-ln">{line.lineA ?? ""}</span>
            <span className="v2-diff-script-ln">{line.lineB ?? ""}</span>
            <span className="v2-diff-script-sign">
              {line.kind === "added" ? "+" : line.kind === "removed" ? "-" : " "}
            </span>
            <span>{line.text}</span>
          </div>
        );
      })}
      {maxLines && displayLines.length > maxLines ? (
        <div className="v2-diff-script-line">
          <span className="v2-diff-script-ln">…</span>
          <span className="v2-diff-script-ln">…</span>
          <span className="v2-diff-script-sign"> </span>
          <span className="v2-muted">+{displayLines.length - maxLines}</span>
        </div>
      ) : null}
      <DiffLocKeyChips
        keys={locKeys}
        label={t("v2.diff.lookupLocKeys", "12-Locale Lookup (/loc):")}
        onLookup={(k) => navigate("/loc", { query: { q: k } })}
      />
    </div>
  );
}

function SplitScriptDiffBlock({
  before,
  after,
  labelA,
  labelB,
  onlyChanged = false,
}: {
  before: string;
  after: string;
  labelA: string;
  labelB: string;
  onlyChanged?: boolean;
}) {
  const { navigate, t } = useApp();
  const rows = useMemo(
    () => buildSplitScriptRows(before, after, onlyChanged, 3),
    [before, after, onlyChanged],
  );
  const locKeys = useMemo(
    () => extractDiffLocKeys(`${before}\n${after}`, 12),
    [before, after],
  );
  return (
    <div className="v2-diff-side-by-side">
      <div className="v2-diff-side-headers">
        <div className="v2-diff-side-pane-head">{labelA}</div>
        <div className="v2-diff-side-pane-head">{labelB}</div>
      </div>
      <div className="v2-diff-split-table">
        {rows.map((row, idx) => {
          if ("kind" in row) {
            return (
              <div key={`ssep-${idx}`} className="v2-diff-split-sep">
                … {row.skipped} unchanged lines …
              </div>
            );
          }
          return (
            <div key={idx} className="v2-diff-split-row">
              <div className={`v2-diff-side-pane is-${row.leftKind}`}>
                <span className="v2-diff-script-ln">{row.leftLine ?? ""}</span>
                <span className="v2-diff-script-sign">
                  {row.leftKind === "removed" ? "-" : " "}
                </span>
                <span>{row.leftText}</span>
              </div>
              <div className={`v2-diff-side-pane is-${row.rightKind}`}>
                <span className="v2-diff-script-ln">{row.rightLine ?? ""}</span>
                <span className="v2-diff-script-sign">
                  {row.rightKind === "added" ? "+" : " "}
                </span>
                <span>{row.rightText}</span>
              </div>
            </div>
          );
        })}
      </div>
      <DiffLocKeyChips
        keys={locKeys}
        label={t("v2.diff.lookupLocKeys", "12-Locale Lookup (/loc):")}
        onLookup={(k) => navigate("/loc", { query: { q: k } })}
      />
    </div>
  );
}

export function PatchDiffPage() {
  const { route, manifest, locale, versionConfig, navigate, t } = useApp();
  const isZh = isChineseLocale(locale);

  const initialQuery = useMemo(
    () => parseDiffQuery(route.query, manifest.id),
    [route.query.toString(), manifest.id],
  );

  const [sourceAId, setSourceAId] = useState(initialQuery.sourceA);
  const [sourceBId, setSourceBId] = useState(initialQuery.sourceB);
  const [entityType, setEntityType] = useState<DiffEntityType>(initialQuery.entityType);
  const [changeFilter, setChangeFilter] = useState<"all" | DiffChangeKind>(initialQuery.changeFilter);
  const [searchText, setSearchText] = useState(initialQuery.search);
  const [onlyScript, setOnlyScript] = useState(false);
  const [selectedKey, setSelectedKey] = useState(initialQuery.selectedKey);
  const [visibleCount, setVisibleCount] = useState(PAGE_BATCH_SIZE);
  const [copiedLink, setCopiedLink] = useState(false);
  const [mobileControlsOpen, setMobileControlsOpen] = useState(false);

  // Cache observed diff summaries per (sourceA|sourceB|entityType) for instant tab badges & overview
  type TabSummaryEntry = {
    total: number;
    added: number;
    removed: number;
    modified: number;
    missing: boolean;
  };
  const [tabSummaryCache, setTabSummaryCache] = useState<Record<string, TabSummaryEntry>>({});
  const tabSummaryRef = useRef<Record<string, TabSummaryEntry>>({});
  const [onlyChangedCats, setOnlyChangedCats] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [result, setResult] = useState<DiffComparisonResult | null>(null);

  const [scriptDialog, setScriptDialog] = useState<{
    field: string;
    fieldLabel: string;
    entityName: string;
    before: string;
    after: string;
    view: "unified" | "split";
    onlyChanged: boolean;
  } | null>(null);
  const [copiedUnified, setCopiedUnified] = useState(false);
  const telemetryCtxRef = useRef({ siteId: manifest.id, locale });
  telemetryCtxRef.current = { siteId: manifest.id, locale };
  const openedSiteRef = useRef<string | null>(null);
  const initialDiffSigRef = useRef<string | null>(null);

  useEffect(() => {
    if (openedSiteRef.current === manifest.id) return;
    openedSiteRef.current = manifest.id;
    trackToolAction({
      siteId: manifest.id,
      locale: telemetryCtxRef.current.locale,
      tool: "patch_diff",
      action: "open",
    });
  }, [manifest.id]);

  const sources = useMemo(() => buildAvailableDiffSources(versionConfig), [versionConfig]);
  const sourceA = useMemo(() => parseDiffSourceId(sourceAId), [sourceAId]);
  const sourceB = useMemo(() => parseDiffSourceId(sourceBId), [sourceBId]);
  const entityMeta = DIFF_ENTITY_META_MAP.get(entityType)!;

  useEffect(() => {
    document.title = `${t("v2.diff.pageTitle", "Version & Mod Diff")} - ${siteDisplayTitle(manifest, locale)}`;
  }, [manifest, locale, t]);

  const syncUrl = useCallback(
    (next: {
      sourceA?: string;
      sourceB?: string;
      entityType?: DiffEntityType;
      changeFilter?: "all" | DiffChangeKind;
      search?: string;
      selectedKey?: string;
    }) => {
      const qs = serializeDiffQuery({
        sourceA: next.sourceA ?? sourceAId,
        sourceB: next.sourceB ?? sourceBId,
        entityType: next.entityType ?? entityType,
        changeFilter: next.changeFilter ?? changeFilter,
        search: next.search ?? searchText,
        selectedKey: next.selectedKey ?? selectedKey,
      });
      navigate("/diff", { query: qs, replace: true });
    },
    [sourceAId, sourceBId, entityType, changeFilter, searchText, selectedKey, navigate],
  );

  // Load & diff whenever sourceA / sourceB / entityType / locale changes
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg("");
    setVisibleCount(PAGE_BATCH_SIZE);

    loadAndCompareDiffSources({ sourceA, sourceB, entityType, locale })
      .then((res) => {
        if (cancelled) return;
        setResult(res);
        setLoading(false);
        const diffSig = `${sourceA.id}|${sourceB.id}|${entityType}`;
        if (initialDiffSigRef.current === null) {
          initialDiffSigRef.current = diffSig;
        } else if (initialDiffSigRef.current !== diffSig) {
          initialDiffSigRef.current = diffSig;
          const ctx = telemetryCtxRef.current;
          trackToolAction({ siteId: ctx.siteId, locale: ctx.locale, tool: "patch_diff", action: "calc", throttleMs: 0 });
        }
        const curSummary: TabSummaryEntry = {
          total: res.items.length,
          added: res.counts.added,
          removed: res.counts.removed,
          modified: res.counts.modified,
          missing: Boolean(res.missingSnapshotSide),
        };
        const curKey = `${sourceA.id}|${sourceB.id}|${entityType}`;
        tabSummaryRef.current[curKey] = curSummary;
        setTabSummaryCache((prev) => ({ ...prev, [curKey]: curSummary }));
        if (res.items.length > 0) {
          setSelectedKey((prev) =>
            prev && res.items.some((it) => it.key === prev) ? prev : res.items[0].key,
          );
        } else {
          setSelectedKey("");
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : String(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [sourceA.id, sourceB.id, entityType, locale]);

  // Background progressive scan across all 15 entity categories for the active (sourceA, sourceB) pair
  // starts only AFTER the primary category finishes loading so it never competes with active UI.
  const activePairLoaded = Boolean(
    !loading &&
      result &&
      result.sourceA.id === sourceA.id &&
      result.sourceB.id === sourceB.id,
  );

  useEffect(() => {
    if (!activePairLoaded) return;
    let cancelled = false;
    const pairPrefix = `${sourceA.id}|${sourceB.id}|`;
    const queue = DIFF_ENTITY_TYPES.map((et) => et.type).filter(
      (tType) => tabSummaryRef.current[`${pairPrefix}${tType}`] === undefined,
    );
    if (queue.length === 0) return;
    const CONCURRENCY = 2;

    const timer = window.setTimeout(() => {
      let cursor = 0;
      const runWorker = async () => {
        while (!cancelled && cursor < queue.length) {
          const nextType = queue[cursor++];
          const cacheKey = `${pairPrefix}${nextType}`;
          if (tabSummaryRef.current[cacheKey] !== undefined) continue;
          try {
            const res = await loadAndCompareDiffSources({
              sourceA,
              sourceB,
              entityType: nextType,
              locale,
              countOnly: true,
            });
            if (cancelled) return;
            const entry: TabSummaryEntry = {
              total: res.items.length,
              added: res.counts.added,
              removed: res.counts.removed,
              modified: res.counts.modified,
              missing: Boolean(res.missingSnapshotSide),
            };
            tabSummaryRef.current[cacheKey] = entry;
            setTabSummaryCache((prev) => ({ ...prev, [cacheKey]: entry }));
          } catch {
            // Non-fatal: keep unscanned tab quiet if a chunk is unavailable on an older snapshot
          }
          await new Promise((r) => window.setTimeout(r, 10));
        }
      };
      for (let w = 0; w < CONCURRENCY; w += 1) {
        void runWorker();
      }
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activePairLoaded, sourceA.id, sourceB.id, locale]);

  const overviewStats = useMemo(() => {
    let scanned = 0;
    let totalChanges = 0;
    let changedCategories = 0;
    for (const et of DIFF_ENTITY_TYPES) {
      const entry = tabSummaryCache[`${sourceA.id}|${sourceB.id}|${et.type}`];
      if (!entry) continue;
      scanned += 1;
      if (!entry.missing && entry.total > 0) {
        changedCategories += 1;
        totalChanges += entry.total;
      }
    }
    return {
      scanned,
      totalCategories: DIFF_ENTITY_TYPES.length,
      totalChanges,
      changedCategories,
    };
  }, [tabSummaryCache, sourceA.id, sourceB.id]);

  const filteredItems = useMemo(() => {
    if (!result || result.entityType !== entityType) return [];
    return filterDiffItems(result.items, {
      changeFilter,
      search: searchText,
      onlyScript,
    });
  }, [result, entityType, changeFilter, searchText, onlyScript]);

  const activeItem: DiffEntityItem | null = useMemo(() => {
    if (filteredItems.length === 0) return null;
    return filteredItems.find((it) => it.key === selectedKey) || filteredItems[0];
  }, [filteredItems, selectedKey]);

  // Keyboard Up/Down navigation across filtered diff items
  useEffect(() => {
    if (scriptDialog || filteredItems.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const idx = filteredItems.findIndex((it) => it.key === (activeItem?.key || selectedKey));
      const nextIdx =
        e.key === "ArrowDown"
          ? Math.min(filteredItems.length - 1, idx + 1)
          : Math.max(0, idx - 1);
      const nextItem = filteredItems[nextIdx];
      if (nextItem) {
        setSelectedKey(nextItem.key);
        syncUrl({ selectedKey: nextItem.key });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [scriptDialog, filteredItems, activeItem?.key, selectedKey, syncUrl]);

  // Structured fields for Added/Removed entities (replaces raw JSON dumps)
  const singleEntitySummaryFields = useMemo(() => {
    if (!activeItem || activeItem.changeKind === "modified" || !result) return [];
    const rec = activeItem.changeKind === "added" ? activeItem.rawB : activeItem.rawA;
    if (!rec) return [];
    const msgs = activeItem.changeKind === "added" ? result.messagesB : result.messagesA;
    return buildSingleEntityFieldSummary(rec, activeItem.changeKind, msgs);
  }, [activeItem, result]);

  const labelA = formatDiffSourceLabel(sourceA, locale);
  const labelB = formatDiffSourceLabel(sourceB, locale);

  const handleApplyPreset = (presetId: string) => {
    const preset = DIFF_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const nextEntity = preset.defaultEntity || entityType;
    setSourceAId(preset.sourceA);
    setSourceBId(preset.sourceB);
    setEntityType(nextEntity);
    setChangeFilter("all");
    setOnlyScript(false);
    setSearchText("");
    setSelectedKey("");
    syncUrl({
      sourceA: preset.sourceA,
      sourceB: preset.sourceB,
      entityType: nextEntity,
      changeFilter: "all",
      search: "",
      selectedKey: "",
    });
  };

  const handleSwapSources = () => {
    setSourceAId(sourceBId);
    setSourceBId(sourceAId);
    syncUrl({ sourceA: sourceBId, sourceB: sourceAId });
  };

  const handleResetFilters = () => {
    setChangeFilter("all");
    setOnlyScript(false);
    setSearchText("");
    syncUrl({ changeFilter: "all", search: "" });
  };

  const handleCopyShare = () => {
    const qs = serializeDiffQuery({
      sourceA: sourceAId,
      sourceB: sourceBId,
      entityType,
      changeFilter,
      search: searchText,
      selectedKey: activeItem?.key || selectedKey,
    });
    const nextUrl = new URL(window.location.href);
    nextUrl.search = qs.toString();
    navigator.clipboard?.writeText(nextUrl.toString()).then(() => {
      trackToolAction({ siteId: manifest.id, locale, tool: "patch_diff", action: "share" });
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    });
  };

  const buildTargetDetailHref = (targetSource: typeof sourceA, routePath: string | null) => {
    if (!routePath) return "";
    return buildCleanUrl({
      siteId: targetSource.siteId,
      locale,
      routePath,
      versionParam:
        targetSource.siteId === "vic3" && targetSource.version !== "1.15.3"
          ? targetSource.version
          : undefined,
    });
  };

  const changeBadgeLabel = (kind: DiffChangeKind) => {
    if (kind === "added") return `+ ${t("v2.diff.kind.added", "Added")}`;
    if (kind === "removed") return `- ${t("v2.diff.kind.removed", "Removed")}`;
    return `~ ${t("v2.diff.kind.modified", "Modified")}`;
  };

  const formatFieldCountLabel = (count: number) => {
    if (locale === "en" && count === 1) return "1 field";
    return t("v2.diff.fieldCount", "{count} fields", { count });
  };

  const stanceLabel = (stance: string) => {
    if (!stance) return "—";
    const keyMap: Record<string, [string, string]> = {
      strongly_approve: ["enum.lawStance.strongly_approve", "Strongly Approve"],
      approve: ["enum.lawStance.approve", "Approve"],
      neutral: ["enum.lawStance.neutral", "Neutral"],
      disapprove: ["enum.lawStance.disapprove", "Disapprove"],
      strongly_disapprove: ["enum.lawStance.strongly_disapprove", "Strongly Disapprove"],
    };
    const hit = keyMap[stance];
    return hit ? t(hit[0], hit[1]) : stance;
  };

  const formatScalarEnum = (field: string, rawText: string) => {
    if (!rawText || rawText === "—") return rawText;
    if (field === "era" && /^era_[1-5]$/.test(rawText)) {
      return t(`enum.technologyEra.${rawText}`, rawText);
    }
    if (field === "category" && (rawText === "production" || rawText === "military" || rawText === "society")) {
      return t(`enum.technology.${rawText}`, rawText);
    }
    return rawText;
  };

  const renderFieldDiff = (entry: FieldDiffEntry, item: DiffEntityItem) => {
    const humanLabel = getDiffFieldLabel(entry.field, isZh, entityType);
    const showCodeKey = humanLabel !== entry.field;

    if (entry.kind === "options" && entry.optionRows) {
      return (
        <div key={entry.field} className="v2-diff-field-card">
          <div className="v2-diff-field-head">
            <span className="v2-diff-field-title-group">
              <span className="v2-diff-field-label">{humanLabel}</span>
              {showCodeKey ? <span className="v2-diff-field-name">{entry.field}</span> : null}
            </span>
            <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
              {t("v2.diff.changedRows", "{count} changed", { count: entry.optionRows.length })}
            </span>
          </div>
          {entry.optionRows.map((opt) => (
            <div key={opt.optionKey} className="v2-diff-subrow-card">
              <div className="v2-diff-field-head">
                <span className="v2-diff-field-title-group">
                  <span style={{ fontWeight: 700, fontSize: "var(--text-sm)" }}>{opt.label}</span>
                  {opt.label !== opt.optionKey ? (
                    <span className="v2-diff-field-name">{opt.optionKey}</span>
                  ) : null}
                  <span className={`v2-diff-badge is-${opt.changeKind}`}>
                    {changeBadgeLabel(opt.changeKind)}
                  </span>
                </span>
                {(opt.scriptBefore || opt.scriptAfter) ? (
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={() =>
                      setScriptDialog({
                        field: `${entry.field}.${opt.optionKey}`,
                        fieldLabel: `${humanLabel}: ${opt.label}`,
                        entityName: item.displayName,
                        before: opt.scriptBefore,
                        after: opt.scriptAfter,
                        view: "unified",
                        onlyChanged: true,
                      })
                    }
                  >
                    <LucideIcon name="maximize-2" size={13} />
                    <span>{t("v2.diff.openScriptDialog", "Wide Script Diff")}</span>
                  </button>
                ) : null}
              </div>
              {(opt.scriptBefore || opt.scriptAfter) ? (
                <div className="v2-diff-script-preview">
                  <ScriptDiffBlock
                    before={opt.scriptBefore}
                    after={opt.scriptAfter}
                    maxLines={14}
                    onlyChanged
                  />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      );
    }

    if (entry.kind === "interestGroups" && entry.igRows) {
      return (
        <div key={entry.field} className="v2-diff-field-card">
          <div className="v2-diff-field-head">
            <span className="v2-diff-field-title-group">
              <span className="v2-diff-field-label">{humanLabel}</span>
              {showCodeKey ? <span className="v2-diff-field-name">{entry.field}</span> : null}
            </span>
            <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
              {t("v2.diff.changedRows", "{count} changed", { count: entry.igRows.length })}
            </span>
          </div>
          {entry.igRows.map((ig) => (
            <div key={ig.igKey} className="v2-diff-subrow-card">
              <div className="v2-diff-field-head">
                <span className="v2-diff-field-title-group">
                  <span style={{ fontWeight: 700, fontSize: "var(--text-sm)" }}>{ig.igLabel}</span>
                  {ig.igLabel !== ig.igKey ? (
                    <span className="v2-diff-field-name">{ig.igKey}</span>
                  ) : null}
                </span>
                {ig.govBefore !== ig.govAfter ? (
                  <span className="v2-tag">
                    {ig.govBefore || "—"} → {ig.govAfter || "—"}
                  </span>
                ) : null}
              </div>
              <div className="v2-diff-token-group">
                {ig.ideologiesAdded.map((tok) => (
                  <span key={`+i:${tok.key}`} className="v2-diff-token is-added" title={tok.key}>
                    + {tok.label}
                  </span>
                ))}
                {ig.ideologiesRemoved.map((tok) => (
                  <span key={`-i:${tok.key}`} className="v2-diff-token is-removed" title={tok.key}>
                    - {tok.label}
                  </span>
                ))}
                {ig.traitsAdded.map((tok) => (
                  <span key={`+t:${tok.key}`} className="v2-diff-token is-added" title={tok.key}>
                    + {tok.label}
                  </span>
                ))}
                {ig.traitsRemoved.map((tok) => (
                  <span key={`-t:${tok.key}`} className="v2-diff-token is-removed" title={tok.key}>
                    - {tok.label}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (entry.kind === "stances" && entry.stanceRows) {
      return (
        <div key={entry.field} className="v2-diff-field-card">
          <div className="v2-diff-field-head">
            <span className="v2-diff-field-title-group">
              <span className="v2-diff-field-label">{humanLabel}</span>
              {showCodeKey ? <span className="v2-diff-field-name">{entry.field}</span> : null}
            </span>
            <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
              {t("v2.diff.changedRows", "{count} changed", { count: entry.stanceRows.length })}
            </span>
          </div>
          <div className="v2-diff-table-wrap">
            <table className="v2-diff-table">
              <thead>
                <tr>
                  <th>{t("entity.law", "Law")}</th>
                  <th>{labelA}</th>
                  <th>{labelB}</th>
                </tr>
              </thead>
              <tbody>
                {entry.stanceRows.map((row) => (
                  <tr key={row.lawKey}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{row.lawLabel}</div>
                      {row.lawLabel !== row.lawKey ? (
                        <div className="v2-muted" style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>
                          {row.lawKey}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      {row.before ? (
                        <span className={`v2-diff-stance-pill is-${row.before}`}>
                          {stanceLabel(row.before)}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      {row.after ? (
                        <span className={`v2-diff-stance-pill is-${row.after}`}>
                          {stanceLabel(row.after)}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if ((entry.kind === "modifiers" || entry.kind === "resourceMap") && entry.modifierRows) {
      return (
        <div key={entry.field} className="v2-diff-field-card">
          <div className="v2-diff-field-head">
            <span className="v2-diff-field-title-group">
              <span className="v2-diff-field-label">{humanLabel}</span>
              {showCodeKey ? <span className="v2-diff-field-name">{entry.field}</span> : null}
            </span>
            <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
              {t("v2.diff.changedRows", "{count} changed", { count: entry.modifierRows.length })}
            </span>
          </div>
          <div className="v2-diff-table-wrap">
            <table className="v2-diff-table">
              <thead>
                <tr>
                  <th>{t("v2.diff.col.item", "Modifier / Resource")}</th>
                  <th className="is-num">{labelA}</th>
                  <th className="is-num">{labelB}</th>
                  <th className="is-num">{t("v2.diff.col.delta", "Delta")}</th>
                </tr>
              </thead>
              <tbody>
                {entry.modifierRows.map((row) => (
                  <tr key={row.key}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{row.label}</div>
                      {row.label !== row.key ? (
                        <div className="v2-muted" style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>
                          {row.key}
                        </div>
                      ) : null}
                    </td>
                    <td className="is-num">{row.beforeFormatted}</td>
                    <td className="is-num">{row.afterFormatted}</td>
                    <td className="is-num">
                      <span
                        className={
                          row.sentiment === "positive"
                            ? "v2-diff-delta-pos"
                            : row.sentiment === "negative"
                              ? "v2-diff-delta-neg"
                              : "v2-diff-delta-neu"
                        }
                      >
                        {row.changeKind === "added" && row.delta === null
                          ? `+ ${t("v2.diff.kind.added", "Added")}`
                          : row.changeKind === "removed" && row.delta === null
                            ? `- ${t("v2.diff.kind.removed", "Removed")}`
                            : row.deltaFormatted}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (entry.kind === "list" && entry.listDiff) {
      return (
        <div key={entry.field} className="v2-diff-field-card">
          <div className="v2-diff-field-head">
            <span className="v2-diff-field-title-group">
              <span className="v2-diff-field-label">{humanLabel}</span>
              {showCodeKey ? <span className="v2-diff-field-name">{entry.field}</span> : null}
            </span>
            <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
              +{entry.listDiff.added.length} / -{entry.listDiff.removed.length}
            </span>
          </div>
          <div className="v2-diff-token-group">
            {entry.listDiff.added.map((tok) => (
              <span key={`+${tok.key}`} className="v2-diff-token is-added" title={tok.key}>
                + {tok.label}
              </span>
            ))}
            {entry.listDiff.removed.map((tok) => (
              <span key={`-${tok.key}`} className="v2-diff-token is-removed" title={tok.key}>
                - {tok.label}
              </span>
            ))}
          </div>
        </div>
      );
    }

    if (entry.kind === "script") {
      return (
        <div key={entry.field} className="v2-diff-field-card">
          <div className="v2-diff-field-head">
            <span className="v2-diff-field-title-group">
              <span className="v2-diff-field-label">{humanLabel}</span>
              {showCodeKey ? <span className="v2-diff-field-name">{entry.field}</span> : null}
            </span>
            <button
              type="button"
              className="v2-btn is-sm"
              onClick={() =>
                setScriptDialog({
                  field: entry.field,
                  fieldLabel: humanLabel,
                  entityName: item.displayName,
                  before: entry.scriptBefore || "",
                  after: entry.scriptAfter || "",
                  view: "unified",
                  onlyChanged: true,
                })
              }
            >
              <LucideIcon name="maximize-2" size={13} />
              <span>{t("v2.diff.openScriptDialog", "Wide Script Diff")}</span>
            </button>
          </div>
          <div className="v2-diff-script-preview">
            <ScriptDiffBlock
              before={entry.scriptBefore || ""}
              after={entry.scriptAfter || ""}
              maxLines={20}
              onlyChanged
            />
          </div>
        </div>
      );
    }

    return (
      <div key={entry.field} className="v2-diff-field-card">
        <div className="v2-diff-field-head">
          <span className="v2-diff-field-title-group">
            <span className="v2-diff-field-label">{humanLabel}</span>
            {showCodeKey ? <span className="v2-diff-field-name">{entry.field}</span> : null}
          </span>
          {entry.kind === "number" && entry.numericDelta !== null && entry.numericDelta !== undefined ? (
            <span
              className={
                entry.sentiment === "positive"
                  ? "v2-diff-delta-pos"
                  : entry.sentiment === "negative"
                    ? "v2-diff-delta-neg"
                    : "v2-diff-delta-neu"
              }
            >
              {formatDeltaText(entry.numericDelta)}
            </span>
          ) : null}
        </div>
        <div className="v2-diff-pair-grid">
          <div className="v2-diff-val-box is-before">
            <span className="v2-diff-val-label">{labelA}</span>
            <span className={entry.kind === "number" ? "tnum" : undefined}>
              {formatScalarEnum(entry.field, entry.beforeText)}
            </span>
          </div>
          <LucideIcon name="arrow-right" size={16} />
          <div className="v2-diff-val-box is-after">
            <span className="v2-diff-val-label">{labelB}</span>
            <span className={entry.kind === "number" ? "tnum" : undefined}>
              {formatScalarEnum(entry.field, entry.afterText)}
            </span>
          </div>
        </div>
        <DiffLocKeyChips
          keys={extractDiffLocKeys(`${entry.beforeText || ""}\n${entry.afterText || ""}`, 6)}
          label={t("v2.diff.lookupLocKeys", "12-Locale Lookup (/loc):")}
          onLookup={(k) => navigate("/loc", { query: { q: k } })}
        />
      </div>
    );
  };

  return (
    <div className="v2-diff-page">
      <section className="v2-diff-header">
        <div className="v2-diff-header-top">
          <div className="v2-diff-title-wrap">
            <h1 className="v2-diff-title">
              <LucideIcon name="git-compare" size={21} />
              <span>{t("v2.diff.pageTitle", "Version & Mod Diff")}</span>
            </h1>
            <p className="v2-diff-lead">
              {t(
                "v2.diff.pageLead",
                "Compare game versions or vanilla vs Mod databases side-by-side across buildings, goods, laws, amendments, companies, technologies, regions, and scripts.",
              )}
            </p>
          </div>

          <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <button
              type="button"
              className="v2-btn is-sm v2-diff-mobile-toggle"
              aria-expanded={mobileControlsOpen}
              onClick={() => setMobileControlsOpen((v) => !v)}
            >
              <LucideIcon name="sliders-horizontal" size={14} />
              <span>{t("v2.diff.toggleControls", "Sources & Categories")}</span>
              <LucideIcon name={mobileControlsOpen ? "chevron-up" : "chevron-down"} size={13} />
            </button>
            <button type="button" className="v2-btn is-sm" onClick={handleCopyShare}>
              <LucideIcon name={copiedLink ? "check" : "link"} size={14} />
              <span>
                {copiedLink ? t("v2.copied", "Copied") : t("v2.copyShareLink", "Copy Share Link")}
              </span>
            </button>
          </div>
        </div>

        <div className="v2-diff-mobile-summary">
          <span>
            {labelA} → {labelB} · {t(entityMeta.labelKey, entityMeta.fallbackLabel)}
          </span>
        </div>

        <div className={`v2-diff-collapsible ${mobileControlsOpen ? "" : "is-collapsed-mobile"}`}>
          <div className="v2-diff-presets">
            <span className="v2-diff-preset-label">
              {t("v2.diff.presetsLabel", "Quick Presets:")}
            </span>
            {DIFF_PRESETS.map((preset) => {
              const isCurrent = sourceAId === preset.sourceA && sourceBId === preset.sourceB;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`v2-btn is-sm ${isCurrent ? "is-primary" : ""}`}
                  aria-pressed={isCurrent}
                  onClick={() => handleApplyPreset(preset.id)}
                >
                  {t(preset.labelKey, preset.fallbackLabel)}
                </button>
              );
            })}
          </div>

          <div className="v2-diff-source-bar">
            <div className="v2-diff-source-field">
              <label htmlFor="v2-diff-src-a">{t("v2.diff.sourceA", "Baseline (A)")}</label>
              <select
                id="v2-diff-src-a"
                className="v2-diff-select"
                value={sourceAId}
                onChange={(e) => {
                  setSourceAId(e.target.value);
                  syncUrl({ sourceA: e.target.value, selectedKey: "" });
                }}
              >
                {sources.map((src) => (
                  <option key={src.id} value={src.id}>
                    {formatDiffSourceLabel(src, locale)}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="v2-btn v2-diff-swap-btn"
              title={t("v2.diff.swapSources", "Swap A / B")}
              aria-label={t("v2.diff.swapSources", "Swap A / B")}
              onClick={handleSwapSources}
            >
              <LucideIcon name="arrow-left-right" size={16} />
            </button>

            <div className="v2-diff-source-field">
              <label htmlFor="v2-diff-src-b">{t("v2.diff.sourceB", "Target (B)")}</label>
              <select
                id="v2-diff-src-b"
                className="v2-diff-select"
                value={sourceBId}
                onChange={(e) => {
                  setSourceBId(e.target.value);
                  syncUrl({ sourceB: e.target.value, selectedKey: "" });
                }}
              >
                {sources.map((src) => (
                  <option key={src.id} value={src.id}>
                    {formatDiffSourceLabel(src, locale)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="v2-diff-overview-strip">
            <div className="v2-diff-overview-text tnum">
              <LucideIcon
                name={overviewStats.scanned < overviewStats.totalCategories ? "loader-circle" : "layers"}
                size={13}
              />
              {overviewStats.scanned < overviewStats.totalCategories ? (
                <span>
                  {t("v2.diff.scanningCategories", "Scanning categories {done}/{total}…", {
                    done: overviewStats.scanned,
                    total: overviewStats.totalCategories,
                  })}
                </span>
              ) : (
                <span>
                  {t(
                    "v2.diff.overviewSummary",
                    "{changes} total changes across {cats}/{total} categories",
                    {
                      changes: formatNumber(overviewStats.totalChanges, locale, 0),
                      cats: overviewStats.changedCategories,
                      total: overviewStats.totalCategories,
                    },
                  )}
                </span>
              )}
            </div>
            <label className="v2-diff-check-label">
              <input
                type="checkbox"
                checked={onlyChangedCats}
                onChange={(e) => setOnlyChangedCats(e.target.checked)}
              />
              <span>{t("v2.diff.onlyChangedCategories", "Changed categories only")}</span>
            </label>
          </div>

          <div className="v2-diff-entity-bar" role="tablist" aria-label={t("v2.diff.entityTypes", "Entity Categories")}>
            {DIFF_ENTITY_TYPES.filter((et) => {
              if (!onlyChangedCats || et.type === entityType) return true;
              const sum = tabSummaryCache[`${sourceA.id}|${sourceB.id}|${et.type}`];
              return !sum || (!sum.missing && sum.total > 0);
            }).map((et) => {
              const active = et.type === entityType;
              const summary = tabSummaryCache[`${sourceA.id}|${sourceB.id}|${et.type}`];
              const badgeTitle = summary
                ? summary.missing
                  ? t("v2.diff.snapshotMissingTitle", "Category snapshot unavailable on one side")
                  : `+${summary.added} / -${summary.removed} / ~${summary.modified}`
                : undefined;
              return (
                <button
                  key={et.type}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  title={badgeTitle}
                  className={`v2-diff-entity-chip ${active ? "is-active" : ""} ${summary && (summary.missing || summary.total === 0) ? "is-quiet" : ""}`}
                  onClick={() => {
                    setEntityType(et.type);
                    setSelectedKey("");
                    setMobileControlsOpen(false);
                    syncUrl({ entityType: et.type, selectedKey: "" });
                  }}
                >
                  <span
                    className="v2-diff-dot"
                    style={{ background: COLOR_DOT_VAR[et.colorGroup] }}
                  />
                  <span>{t(et.labelKey, et.fallbackLabel)}</span>
                  {summary !== undefined ? (
                    <span
                      className={`v2-diff-chip-count ${summary.missing || summary.total === 0 ? "is-zero" : ""}`}
                    >
                      {summary.missing ? "—" : summary.total}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="v2-diff-summary-row">
        <div className="v2-diff-kpis">
          <span className="v2-diff-kpi">
            <span>A:</span>
            <strong>{formatNumber(result?.counts.totalA ?? 0, locale, 0)}</strong>
            <span>/ B:</span>
            <strong>{formatNumber(result?.counts.totalB ?? 0, locale, 0)}</strong>
          </span>
          <span className="v2-diff-kpi is-added">
            <span>+ {t("v2.diff.kind.added", "Added")}</span>
            <strong>{formatNumber(result?.counts.added ?? 0, locale, 0)}</strong>
          </span>
          <span className="v2-diff-kpi is-removed">
            <span>- {t("v2.diff.kind.removed", "Removed")}</span>
            <strong>{formatNumber(result?.counts.removed ?? 0, locale, 0)}</strong>
          </span>
          <span className="v2-diff-kpi is-modified">
            <span>~ {t("v2.diff.kind.modified", "Modified")}</span>
            <strong>{formatNumber(result?.counts.modified ?? 0, locale, 0)}</strong>
          </span>
          {result && result.skippedSchemaFields.length > 0 ? (
            <span
              className="v2-diff-kpi"
              title={result.skippedSchemaFields.join(", ")}
            >
              <span>
                {t("v2.diff.skippedSchema", "Auto-filtered {count} schema fields", {
                  count: result.skippedSchemaFields.length,
                })}
              </span>
            </span>
          ) : null}
        </div>

        <div className="v2-diff-filter-controls">
          {(["all", "added", "removed", "modified"] as const).map((kind) => {
            const active = changeFilter === kind;
            const label =
              kind === "all"
                ? t("v2.diff.filter.all", "All Changes")
                : kind === "added"
                  ? t("v2.diff.filter.added", "Added Only")
                  : kind === "removed"
                    ? t("v2.diff.filter.removed", "Removed Only")
                    : t("v2.diff.filter.modified", "Modified Only");
            return (
              <button
                key={kind}
                type="button"
                className={`v2-btn is-sm ${active ? "is-primary" : ""}`}
                aria-pressed={active}
                onClick={() => {
                  setChangeFilter(kind);
                  syncUrl({ changeFilter: kind });
                }}
              >
                {label}
              </button>
            );
          })}

          <label className="v2-diff-check-label">
            <input
              type="checkbox"
              checked={onlyScript}
              onChange={(e) => setOnlyScript(e.target.checked)}
            />
            <span>{t("v2.diff.onlyScript", "Script changes only")}</span>
          </label>

          <input
            type="search"
            className="v2-diff-filter-input"
            value={searchText}
            placeholder={t("v2.diff.searchPlaceholder", "Filter by name, key, or modifier…")}
            onChange={(e) => {
              setSearchText(e.target.value);
              syncUrl({ search: e.target.value });
            }}
          />
        </div>
      </section>

      {errorMsg ? (
        <div className="v2-card v2-diff-empty">{errorMsg}</div>
      ) : loading ? (
        <div className="v2-card v2-diff-empty">
          {t("v2.diff.loading", "Loading and comparing snapshots…")}
        </div>
      ) : result?.missingSnapshotSide ? (
        <div className="v2-card v2-diff-notice-card">
          <LucideIcon name="info" size={20} />
          <strong>
            {t("v2.diff.snapshotMissingTitle", "Category snapshot unavailable on one side")}
          </strong>
          <p className="v2-muted" style={{ margin: 0, maxWidth: 640, fontSize: "var(--text-sm)" }}>
            {result.missingSnapshotSide === "A"
              ? t(
                  "v2.diff.snapshotMissingA",
                  "Baseline ({source}) does not include an exported snapshot for {category}, so add/remove counts cannot be computed against it.",
                  { source: labelA, category: t(entityMeta.labelKey, entityMeta.fallbackLabel) },
                )
              : result.missingSnapshotSide === "B"
                ? t(
                    "v2.diff.snapshotMissingB",
                    "Target ({source}) does not include an exported snapshot for {category}, so add/remove counts cannot be computed against it.",
                    { source: labelB, category: t(entityMeta.labelKey, entityMeta.fallbackLabel) },
                  )
                : t(
                    "v2.diff.snapshotMissingBoth",
                    "Neither selected database includes an exported snapshot for {category}.",
                    { category: t(entityMeta.labelKey, entityMeta.fallbackLabel) },
                  )}
          </p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="v2-card v2-diff-empty">
          <span>
            {t("v2.diff.noChanges", "No differences found for the selected category and filters.")}
          </span>
          {(changeFilter !== "all" || onlyScript || searchText.trim()) ? (
            <button type="button" className="v2-btn is-sm" onClick={handleResetFilters}>
              <LucideIcon name="rotate-ccw" size={13} />
              <span>{t("v2.diff.resetFilters", "Reset Filters")}</span>
            </button>
          ) : (
            <div className="v2-diff-alt-cats">
              {DIFF_ENTITY_TYPES.filter((et) => et.type !== entityType)
                .filter((et) => {
                  const s = tabSummaryCache[`${sourceA.id}|${sourceB.id}|${et.type}`];
                  return s === undefined || (!s.missing && s.total > 0);
                })
                .slice(0, 6)
                .map((et) => {
                  const s = tabSummaryCache[`${sourceA.id}|${sourceB.id}|${et.type}`];
                  return (
                    <button
                      key={et.type}
                      type="button"
                      className="v2-btn is-sm"
                      onClick={() => {
                        setEntityType(et.type);
                        setSelectedKey("");
                        syncUrl({ entityType: et.type, selectedKey: "" });
                      }}
                    >
                      <span>{t(et.labelKey, et.fallbackLabel)}</span>
                      {s !== undefined && !s.missing ? (
                        <span className="v2-tag tnum">{s.total}</span>
                      ) : null}
                    </button>
                  );
                })}
            </div>
          )}
        </div>
      ) : (
        <section className="v2-diff-workspace">
          <div className="v2-diff-list-panel">
            <div className="v2-diff-list-head">
              <span>{t(entityMeta.labelKey, entityMeta.fallbackLabel)}</span>
              <span className="tnum">
                {t("v2.diff.showingItems", "{count} items", {
                  count: formatNumber(filteredItems.length, locale, 0),
                })}
              </span>
            </div>

            <div className="v2-diff-list-scroll">
              {filteredItems.slice(0, visibleCount).map((item) => {
                const isSelected = activeItem?.key === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    title={item.key}
                    className={`v2-diff-list-item ${isSelected ? "is-selected" : ""}`}
                    onClick={() => {
                      setSelectedKey(item.key);
                      syncUrl({ selectedKey: item.key });
                    }}
                  >
                    <div className="v2-diff-item-top">
                      <span className="v2-diff-item-name">{item.displayName}</span>
                      <span className={`v2-diff-badge is-${item.changeKind}`}>
                        {changeBadgeLabel(item.changeKind)}
                      </span>
                    </div>
                    {item.changeKind === "modified" ? (
                      <div className="v2-diff-item-meta">
                        <span className="v2-tag tnum">
                          {formatFieldCountLabel(item.fieldDiffs.length)}
                        </span>
                        {item.hasScriptDiff ? (
                          <span className="v2-tag">{t("v2.diff.scriptTag", "Script")}</span>
                        ) : null}
                      </div>
                    ) : null}
                  </button>
                );
              })}

              {filteredItems.length > visibleCount ? (
                <div style={{ padding: 12, textAlign: "center" }}>
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={() => setVisibleCount((c) => c + PAGE_BATCH_SIZE)}
                  >
                    {t("v2.searchPage.loadMore", "Show more ({remaining} remaining)", {
                      remaining: formatNumber(filteredItems.length - visibleCount, locale, 0),
                    })}
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          {activeItem ? (
            <article className="v2-diff-detail-panel">
              <header className="v2-diff-detail-head">
                <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
                  <h2 className="v2-diff-detail-title">
                    <EntityPill
                      label={activeItem.displayName}
                      colorGroup={entityMeta.colorGroup}
                      interactive={false}
                    />
                    <span className={`v2-diff-badge is-${activeItem.changeKind}`}>
                      {changeBadgeLabel(activeItem.changeKind)}
                    </span>
                  </h2>
                  <span className="v2-diff-item-key">{activeItem.key}</span>
                </div>

                <div className="v2-diff-detail-links">
                  {activeItem.routeA ? (
                    <a
                      className="v2-btn is-sm"
                      href={buildTargetDetailHref(sourceA, activeItem.routeA)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <LucideIcon name="external-link" size={13} />
                      <span>{t("v2.diff.openInA", "View in A")}</span>
                    </a>
                  ) : null}
                  {activeItem.routeB ? (
                    <a
                      className="v2-btn is-sm"
                      href={buildTargetDetailHref(sourceB, activeItem.routeB)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <LucideIcon name="external-link" size={13} />
                      <span>{t("v2.diff.openInB", "View in B")}</span>
                    </a>
                  ) : null}
                </div>
              </header>

              {activeItem.changeKind === "modified" ? (
                activeItem.fieldDiffs.map((fd) => renderFieldDiff(fd, activeItem))
              ) : (
                <>
                  <div className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {activeItem.changeKind === "added"
                      ? t("v2.diff.onlyInB", "Present only in Target (B)")
                      : t("v2.diff.onlyInA", "Present only in Baseline (A)")}
                  </div>
                  {singleEntitySummaryFields.length > 0 ? (
                    singleEntitySummaryFields.map((fd) => renderFieldDiff(fd, activeItem))
                  ) : (
                    <div className="v2-diff-empty">
                      {t("v2.diff.noExtraFields", "No additional structured fields on this record.")}
                    </div>
                  )}
                </>
              )}
            </article>
          ) : null}
        </section>
      )}

      <WideDialog
        open={Boolean(scriptDialog)}
        onClose={() => setScriptDialog(null)}
        title={
          scriptDialog
            ? `${scriptDialog.entityName} — ${scriptDialog.fieldLabel}`
            : ""
        }
        subtitle={`${labelA} → ${labelB}`}
        icon="file-diff"
        maxWidth={1220}
        headerActions={
          scriptDialog ? (
            <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className={`v2-btn is-sm ${scriptDialog.view === "unified" ? "is-primary" : ""}`}
                aria-pressed={scriptDialog.view === "unified"}
                onClick={() =>
                  setScriptDialog((prev) => (prev ? { ...prev, view: "unified" } : null))
                }
              >
                {t("v2.diff.viewUnified", "Unified Diff")}
              </button>
              <button
                type="button"
                className={`v2-btn is-sm ${scriptDialog.view === "split" ? "is-primary" : ""}`}
                aria-pressed={scriptDialog.view === "split"}
                onClick={() =>
                  setScriptDialog((prev) => (prev ? { ...prev, view: "split" } : null))
                }
              >
                {t("v2.diff.viewSplit", "Side-by-Side")}
              </button>
              <button
                type="button"
                className={`v2-btn is-sm ${scriptDialog.onlyChanged ? "is-primary" : ""}`}
                aria-pressed={scriptDialog.onlyChanged}
                onClick={() =>
                  setScriptDialog((prev) =>
                    prev ? { ...prev, onlyChanged: !prev.onlyChanged } : null,
                  )
                }
              >
                {t("v2.diff.onlyChangedLines", "Changed Hunks (±3)")}
              </button>
              <button
                type="button"
                className="v2-btn is-sm"
                onClick={() => {
                  const text = formatUnifiedDiffText(
                    scriptDialog.before,
                    scriptDialog.after,
                    `${labelA} (${scriptDialog.field})`,
                    `${labelB} (${scriptDialog.field})`,
                  );
                  navigator.clipboard?.writeText(text).then(() => {
                    setCopiedUnified(true);
                    window.setTimeout(() => setCopiedUnified(false), 1600);
                  });
                }}
              >
                <LucideIcon name={copiedUnified ? "check" : "copy"} size={13} />
                <span>
                  {copiedUnified
                    ? t("v2.copied", "Copied")
                    : t("v2.diff.copyDiff", "Copy Diff")}
                </span>
              </button>
            </div>
          ) : null
        }
      >
        {scriptDialog ? (
          scriptDialog.view === "unified" ? (
            <div className="v2-diff-script-dialog-scroll">
              <ScriptDiffBlock
                before={scriptDialog.before}
                after={scriptDialog.after}
                onlyChanged={scriptDialog.onlyChanged}
              />
            </div>
          ) : (
            <SplitScriptDiffBlock
              before={scriptDialog.before}
              after={scriptDialog.after}
              labelA={labelA}
              labelB={labelB}
              onlyChanged={scriptDialog.onlyChanged}
            />
          )
        ) : null}
      </WideDialog>
    </div>
  );
}
