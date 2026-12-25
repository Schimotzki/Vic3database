import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { WideDialog } from "@/components/WideDialog";
import { useApp } from "@/core/app-context";
import { entityText } from "@/core/i18n";
import { matchesSearchWithPinyin, usePinyinReady } from "@/core/pinyin";
import { compareSaveSnapshots } from "@/core/save-parser/adapters";
import { auditSnapshotUnknownEntities } from "@/core/save-parser/audit";
import { MAX_SAVE_HISTORY_SLOTS, useSaveAdvisor } from "@/core/save-parser/save-store";
import {
  SaveParseError,
  type SaveParseErrorPayload,
  type SaveParseProgress,
  type SaveSnapshot,
  type SaveWarningItem,
} from "@/core/save-parser/types";
import { parseSaveFileInWorker } from "@/core/save-parser/worker-client";
import { getSiteManifest, siteShortLabel } from "@/core/site-manifest";
import { trackToolAction } from "@/core/telemetry";
import "./save-advisor.css";

function formatBytesMb(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

/**
 * Lazy-loaded modal for dragging/picking local .v3 save files, viewing Worker parsing progress,
 * reading 12-locale binary-to-text conversion guides, and inspecting the SaveSnapshot import report.
 */
export function SaveImportDialog() {
  const { manifest, locale, dataset, i18n, ensureChunks, navigate, switchSite, t } = useApp();
  const {
    snapshot,
    history,
    selectedCountryId,
    selectedCountry,
    dialogOpen,
    dialogTab,
    pendingFile,
    consumePendingFile,
    closeDialog,
    setSnapshot,
    loadHistorySnapshot,
    switchFromHistory,
    removeFromHistory,
    selectCountry,
    clearSnapshot,
  } = useSaveAdvisor();

  const [activeTab, setActiveTab] = useState<"import" | "report">(dialogTab);
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [progress, setProgress] = useState<SaveParseProgress | null>(null);
  const [errorPayload, setErrorPayload] = useState<SaveParseErrorPayload | null>(null);
  const [countrySearch, setCountrySearch] = useState("");
  const [auditLoading, setAuditLoading] = useState(false);
  const [compareSlotId, setCompareSlotId] = useState<string>("");
  const [compareBaselineSnap, setCompareBaselineSnap] = useState<SaveSnapshot | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const pinyinReady = usePinyinReady();
  const prevDialogOpenRef = useRef(false);

  useEffect(() => {
    setActiveTab(snapshot ? dialogTab : "import");
  }, [dialogTab, dialogOpen, snapshot]);

  useEffect(() => {
    if (dialogOpen && !prevDialogOpenRef.current) {
      trackToolAction({ siteId: manifest.id, locale, tool: "save_import", action: "open" });
    }
    prevDialogOpenRef.current = dialogOpen;
  }, [dialogOpen, manifest.id, locale]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleCancelParse = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setParsing(false);
    setProgress(null);
  }, []);

  const handleFile = useCallback(
    async (file: File | null | undefined) => {
      if (!file) return;
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setErrorPayload(null);
      setParsing(true);
      setProgress({ stage: "reading", percent: 3 });

      try {
        const parsed = await parseSaveFileInWorker(file, {
          signal: ctrl.signal,
          onProgress: (p) => setProgress(p),
        });
        await setSnapshot(parsed);
        trackToolAction({ siteId: manifest.id, locale, tool: "save_import", action: "save_loaded", throttleMs: 0 });
        setParsing(false);
        setProgress(null);
        setActiveTab("report");
      } catch (err) {
        setParsing(false);
        setProgress(null);
        if (err instanceof SaveParseError) {
          if (err.code === "CANCELLED") return;
          setErrorPayload(err.toPayload());
        } else {
          setErrorPayload({
            code: "PARSE_FAILED",
            message: err instanceof Error ? err.message : "Failed to parse save file.",
          });
        }
      } finally {
        if (abortRef.current === ctrl) abortRef.current = null;
      }
    },
    [setSnapshot, manifest.id, locale],
  );

  // Auto-process files dropped onto the global window overlay
  useEffect(() => {
    if (!dialogOpen || !pendingFile) return;
    const queued = consumePendingFile();
    if (queued) {
      setActiveTab("import");
      void handleFile(queued);
    }
  }, [dialogOpen, pendingFile, consumePendingFile, handleFile]);

  // Load reference chunks on demand when viewing the Import Report so unknown-entity audit is accurate
  useEffect(() => {
    if (!dialogOpen || activeTab !== "report" || !snapshot) return;
    let cancelled = false;
    setAuditLoading(true);
    ensureChunks(["country", "building", "company", "technology", "law", "region", "goods"])
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setAuditLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dialogOpen, activeTab, snapshot, ensureChunks]);

  const onDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (file) void handleFile(file);
    },
    [handleFile],
  );

  const auditCoverageCount = useMemo(() => {
    if (!dataset) return 0;
    let n = 0;
    if (dataset.buildings?.length) n += 1;
    if (dataset.companies?.length) n += 1;
    if (dataset.technologies?.length) n += 1;
    if (dataset.laws?.length) n += 1;
    if (dataset.stateRegions?.length) n += 1;
    if (dataset.goods?.length) n += 1;
    return n;
  }, [dataset]);

  const liveUnknown = useMemo(() => {
    if (!snapshot || !dataset || auditCoverageCount === 0) return null;
    return auditSnapshotUnknownEntities(snapshot, {
      buildings: dataset.buildings?.length ? new Set(dataset.buildings.map((b) => b.key)) : undefined,
      productionMethods: dataset.productionMethods?.length
        ? new Set(dataset.productionMethods.map((p) => p.key))
        : undefined,
      companies: dataset.companies?.length ? new Set(dataset.companies.map((c) => c.key)) : undefined,
      technologies: dataset.technologies?.length
        ? new Set(dataset.technologies.map((tech) => tech.key))
        : undefined,
      laws: dataset.laws?.length ? new Set(dataset.laws.map((l) => l.key)) : undefined,
      regions: dataset.stateRegions?.length
        ? new Set(dataset.stateRegions.map((s) => s.key))
        : undefined,
      goods: dataset.goods?.length ? new Set(dataset.goods.map((g) => g.key)) : undefined,
    });
  }, [snapshot, dataset, auditCoverageCount]);

  const unknownList = useMemo(() => {
    if (!liveUnknown) return [];
    return [
      ...liveUnknown.buildings,
      ...liveUnknown.productionMethods,
      ...liveUnknown.companies,
      ...liveUnknown.technologies,
      ...liveUnknown.laws,
      ...liveUnknown.regions,
      ...liveUnknown.goods,
    ];
  }, [liveUnknown]);

  const nonProductiveList = liveUnknown?.nonProductiveBuildings ?? [];

  const countryByTag = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of dataset?.countries || []) {
      map.set(c.tag, entityText(i18n, c, "name", c.tag));
    }
    return map;
  }, [dataset?.countries, i18n]);

  const sortedCountries = useMemo(() => {
    if (!snapshot) return [];
    const playerIds = new Set(snapshot.players.map((p) => p.countryId));
    return Object.values(snapshot.countries)
      .filter(
        (c) =>
          c.ownedStateIds.length > 0 ||
          playerIds.has(c.id) ||
          c.id === selectedCountryId,
      )
      .sort((a, b) => {
        const aP = playerIds.has(a.id) ? 1 : 0;
        const bP = playerIds.has(b.id) ? 1 : 0;
        if (aP !== bP) return bP - aP;
        return b.ownedStateIds.length - a.ownedStateIds.length || a.tag.localeCompare(b.tag);
      });
  }, [snapshot, selectedCountryId]);

  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim();
    if (!q) return sortedCountries;
    return sortedCountries.filter((c) => {
      const name = countryByTag.get(c.tag) || "";
      return (
        c.id === selectedCountryId ||
        matchesSearchWithPinyin(q, name || c.tag, c.tag, `#${c.id}`)
      );
    });
  }, [sortedCountries, countrySearch, countryByTag, selectedCountryId, pinyinReady]);

  const otherHistorySlots = useMemo(
    () => (snapshot ? history.filter((s) => s.id !== snapshot.id) : []),
    [history, snapshot],
  );

  const effectiveCompareId = useMemo(() => {
    if (otherHistorySlots.length === 0) return "";
    if (compareSlotId && otherHistorySlots.some((s) => s.id === compareSlotId)) {
      return compareSlotId;
    }
    return otherHistorySlots[0].id;
  }, [otherHistorySlots, compareSlotId]);

  // Lazily load ONLY the chosen comparison slot snapshot from IndexedDB on demand
  useEffect(() => {
    if (!dialogOpen || activeTab !== "report" || !effectiveCompareId) {
      setCompareBaselineSnap(null);
      return;
    }
    let cancelled = false;
    void loadHistorySnapshot(effectiveCompareId).then((loaded) => {
      if (!cancelled) setCompareBaselineSnap(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [dialogOpen, activeTab, effectiveCompareId, loadHistorySnapshot]);

  const timelineComparison = useMemo(() => {
    if (!snapshot || selectedCountryId === null || !compareBaselineSnap) return null;
    if (compareBaselineSnap.id !== effectiveCompareId) return null;
    return compareSaveSnapshots(snapshot, compareBaselineSnap, selectedCountryId);
  }, [snapshot, selectedCountryId, compareBaselineSnap, effectiveCompareId]);

  const renderLocalizedWarning = useCallback(
    (item: SaveWarningItem): string => {
      switch (item.code) {
        case "MULTIPLE_PLAYERS":
          return t(
            "v2.save.warnMultiplePlayers",
            "Multiple player records detected; you can switch the active country in the status bar.",
          );
        case "MISSING_COUNTRY_MANAGER":
          return t("v2.save.warnMissingCountries", "Missing country_manager block in text save.");
        case "MISSING_STATES":
          return t("v2.save.warnMissingStates", "Missing states block in text save.");
        case "UNKNOWN_COUNTRY_MARKETS":
          return t(
            "v2.save.warnUnknownMarkets",
            "{count} countries have no explicit market reference.",
            item.args,
          );
        case "UNKNOWN_INCORPORATION":
          return t(
            "v2.save.warnUnknownIncorporation",
            "{count} states omit explicit incorporation progress (typically unincorporated).",
            item.args,
          );
        case "BINARY_NO_LIVE_PRICES":
          return t(
            "v2.save.warnBinaryNoPrices",
            "Binary 1.15.3 reader does not decode live market prices; market price offsets default to 0%.",
          );
        default:
          return item.fallback;
      }
    },
    [t],
  );

  const recommendedManifest =
    snapshot?.modHint.recommendedSiteId && snapshot.modHint.recommendedSiteId !== manifest.id
      ? getSiteManifest(snapshot.modHint.recommendedSiteId)
      : null;

  const progressStageLabel = (stage: SaveParseProgress["stage"]): string => {
    switch (stage) {
      case "reading":
        return t("v2.save.stageReading", "Reading local .v3 file…");
      case "extracting":
        return t("v2.save.stageExtracting", "Decompressing save archive in Web Worker…");
      case "parsing":
        return t("v2.save.stageParsing", "Streaming gamestate and skipping cold blocks…");
      case "finalizing":
        return t("v2.save.stageFinalizing", "Building clean in-game snapshot…");
    }
  };

  const jumpToTool = (routePath: string) => {
    closeDialog();
    navigate(routePath);
  };

  return (
    <WideDialog
      open={dialogOpen}
      onClose={closeDialog}
      title={t("v2.save.dialogTitle", "Local .v3 Save Advisor")}
      subtitle={t(
        "v2.save.dialogSubtitle",
        "100% browser-local Web Worker parsing · zero file uploads",
      )}
      icon="file-up"
      maxWidth={860}
      headerActions={
        snapshot ? (
          <div className="v2-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "import"}
              className={`v2-tab-btn ${activeTab === "import" ? "is-active" : ""}`}
              onClick={() => setActiveTab("import")}
            >
              {t("v2.save.tabImport", "Import .v3")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "report"}
              className={`v2-tab-btn ${activeTab === "report" ? "is-active" : ""}`}
              onClick={() => setActiveTab("report")}
            >
              {t("v2.save.tabReport", "Import Report")}
            </button>
          </div>
        ) : null
      }
    >
      <div
        className="v2-save-dialog-stack"
        role={snapshot ? "tabpanel" : undefined}
        aria-label={
          activeTab === "import" || !snapshot
            ? t("v2.save.tabImport", "Import .v3")
            : t("v2.save.tabReport", "Import Report")
        }
      >
        {activeTab === "import" || !snapshot ? (
          <>
            <div
              className={`v2-save-dropzone ${dragging ? "is-dragging" : ""}`}
              tabIndex={0}
              role="button"
              aria-label={t("v2.save.chooseFile", "Choose .v3 File")}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " ") && !parsing) {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
            >
              <LucideIcon name="hard-drive-upload" size={28} />
              <p className="v2-save-dropzone-title">
                {t("v2.save.dropTitle", "Drop a Victoria 3 (.v3) save file here, or choose from disk")}
              </p>
              <p className="v2-save-dropzone-sub">
                {t(
                  "v2.save.dropSubtitle",
                  "Supports text saves (text / zip_text_all / zip_text_split) and default Victoria 3 1.15.3 binary saves. Cold blocks (pops, characters, history) are streamed past in a background Web Worker.",
                )}
              </p>
              <div className="v2-save-privacy-pill">
                <LucideIcon name="shield-check" size={14} />
                <span>
                  {t(
                    "v2.save.privacyNote",
                    "Parsed locally in your browser only — never uploaded to any server",
                  )}
                </span>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".v3"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void handleFile(file);
                }}
              />
              <button
                type="button"
                className="v2-btn is-primary"
                disabled={parsing}
                onClick={() => fileInputRef.current?.click()}
              >
                <LucideIcon name="folder-open" size={15} />
                <span>{t("v2.save.chooseFile", "Choose .v3 File")}</span>
              </button>
            </div>

            {parsing && progress ? (
              <div className="v2-save-progress-card">
                <div className="v2-save-progress-head">
                  <span>{progressStageLabel(progress.stage)}</span>
                  <div className="v2-save-progress-right">
                    <strong className="tnum">{progress.percent}%</strong>
                    <button type="button" className="v2-save-bar-btn" onClick={handleCancelParse}>
                      <LucideIcon name="x" size={13} />
                      <span>{t("ui.cancel", "Cancel")}</span>
                    </button>
                  </div>
                </div>
                <div className="v2-save-progress-track">
                  <div
                    className="v2-save-progress-fill"
                    style={{ width: `${Math.max(4, Math.min(100, progress.percent))}%` }}
                  />
                </div>
              </div>
            ) : null}

            {errorPayload ? (
              <div className="v2-save-error-box" role="alert">
                <div className="v2-save-error-title">
                  <LucideIcon name="triangle-alert" size={16} />
                  <span>
                    {errorPayload.code === "BINARY_UNSUPPORTED"
                      ? t(
                          "v2.save.errBinaryTitle",
                          "Default binary save format is not supported for this game version",
                        )
                      : errorPayload.code === "INVALID_HEADER"
                        ? t("v2.save.errInvalidHeader", "Unrecognized .v3 save file header")
                        : errorPayload.code === "FILE_TOO_LARGE"
                          ? t("v2.save.errTooLarge", "Save file exceeds local browser memory limit")
                          : t("v2.save.errGeneric", "Unable to parse this .v3 save file")}
                  </span>
                </div>
                <p className="v2-save-error-msg">{errorPayload.message}</p>

                {errorPayload.code === "BINARY_UNSUPPORTED" ? (
                  <div className="v2-save-guide-box">
                    <strong>
                      {t(
                        "v2.save.binaryGuideTitle",
                        "How to export a text-format .v3 save (zero-data-loss workaround)",
                      )}
                    </strong>
                    <ol>
                      <li>
                        {t(
                          "v2.save.binaryGuideStep1",
                          "Open Documents/Paradox Interactive/Victoria 3/pdx_settings.txt and set save_file_format to zip_text_all (or text), then re-save in game.",
                        )}
                      </li>
                      <li>
                        {t(
                          "v2.save.binaryGuideStep2",
                          "Or launch Victoria 3 with -debug_mode, load your campaign, and save once — debug saves are automatically written in readable text format.",
                        )}
                      </li>
                      <li>
                        {t(
                          "v2.save.binaryGuideStep3",
                          "Tip: Default binary saves from Victoria 3 1.15.3 are supported directly; newer binary versions will be supported via WASM in Phase 2.",
                        )}
                      </li>
                    </ol>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="v2-save-guide-box">
              <strong>{t("v2.save.pathHintTitle", "Where are Victoria 3 save files stored?")}</strong>
              <div>
                <code>Documents/Paradox Interactive/Victoria 3/save games/</code>
              </div>
              <span className="v2-muted">
                {t(
                  "v2.save.pathHintDesc",
                  "Text saves (zip_text_all / text) also unlock live market prices and military formation summaries. 1.15.3 default binary saves work out of the box.",
                )}
              </span>
            </div>
          </>
        ) : (
          <>
            {recommendedManifest ? (
              <div className="v2-save-tool-bar is-active is-in-dialog">
                <div className="v2-save-tool-bar-left">
                  <LucideIcon name="sparkles" size={16} />
                  <div>
                    <div className="v2-save-tool-bar-title">
                      {t("v2.save.modDetectedTitle", "Mod subsite detected: {site}", {
                        site: siteShortLabel(recommendedManifest, locale),
                      })}
                    </div>
                    <div className="v2-save-tool-bar-sub">
                      {t(
                        "v2.save.modDetectedDesc",
                        "Switch to the matching database edition for accurate Mod buildings, companies, and state definitions. Your imported save stays active across subsites.",
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="v2-btn is-primary"
                  onClick={() => {
                    closeDialog();
                    switchSite(recommendedManifest.id);
                  }}
                >
                  <LucideIcon name="arrow-up-right" size={14} />
                  <span>
                    {t("v2.save.switchModSubsite", "Switch to {site}", {
                      site: siteShortLabel(recommendedManifest, locale),
                    })}
                  </span>
                </button>
              </div>
            ) : null}

            <div className="v2-save-kpi-grid tnum">
              <div className="v2-save-kpi">
                <span className="v2-save-kpi-label">{t("v2.save.kpiDate", "In-Game Date")}</span>
                <span className="v2-save-kpi-val">{snapshot.date}</span>
              </div>
              <div className="v2-save-kpi">
                <span className="v2-save-kpi-label">{t("v2.save.kpiVersion", "Game Version")}</span>
                <span className="v2-save-kpi-val">v{snapshot.source.gameVersion}</span>
              </div>
              <div className="v2-save-kpi">
                <span className="v2-save-kpi-label">{t("v2.save.kpiParseTime", "Parse Time")}</span>
                <span className="v2-save-kpi-val">{snapshot.report.elapsedMs} ms</span>
              </div>
              <div className="v2-save-kpi">
                <span className="v2-save-kpi-label">{t("v2.save.kpiCountries", "Countries / States")}</span>
                <span className="v2-save-kpi-val">
                  {sortedCountries.length} / {Object.keys(snapshot.states).length}
                </span>
              </div>
              <div className="v2-save-kpi">
                <span className="v2-save-kpi-label">{t("v2.save.kpiBuildings", "Buildings / Companies")}</span>
                <span className="v2-save-kpi-val">
                  {Object.keys(snapshot.buildings).length} / {snapshot.companies.length}
                </span>
              </div>
              <div className="v2-save-kpi">
                <span className="v2-save-kpi-label">{t("v2.save.kpiSize", "File / Gamestate")}</span>
                <span className="v2-save-kpi-val">
                  {formatBytesMb(snapshot.report.fileSizeBytes)} → {formatBytesMb(snapshot.report.gamestateBytes)}
                </span>
              </div>
            </div>

            {selectedCountry ? (
              <div className="v2-save-section-card">
                <div className="v2-save-section-head">
                  <h3 className="v2-save-section-title">
                    <LucideIcon name="flag" size={15} />
                    <span>{t("v2.save.activeCountry", "Observed Country")}</span>
                  </h3>
                  <div className="v2-save-country-controls">
                    <input
                      type="search"
                      className="v2-save-country-search"
                      value={countrySearch}
                      onChange={(e) => setCountrySearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && countrySearch.trim()) {
                          const firstMatch = filteredCountries.find((c) => c.id !== selectedCountryId) || filteredCountries[0];
                          if (firstMatch) selectCountry(firstMatch.id);
                        }
                      }}
                      placeholder={t("v2.save.searchCountry", "Filter TAG / name…")}
                      aria-label={t("v2.save.searchCountry", "Filter TAG / name…")}
                    />
                    <select
                      className="v2-save-country-select tnum"
                      aria-label={t("v2.save.switchCountry", "Switch observed country")}
                      value={selectedCountryId ?? ""}
                      onChange={(e) => {
                        const cid = Number(e.target.value);
                        if (Number.isInteger(cid)) selectCountry(cid);
                      }}
                    >
                      {filteredCountries.map((c) => {
                        const name = countryByTag.get(c.tag);
                        const label = name && name !== c.tag ? `${c.tag} · ${name}` : c.tag;
                        return (
                          <option key={c.id} value={c.id}>
                            {label} (#{c.id}, {c.ownedStateIds.length})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>

                <div className="v2-save-chip-flow tnum">
                  <span className="v2-save-chip">
                    {t("v2.save.statStates", "Owned states: {count}", {
                      count: selectedCountry.ownedStateIds.length,
                    })}
                  </span>
                  <span className="v2-save-chip">
                    {t("v2.save.statTechs", "Technologies: {count}", {
                      count: selectedCountry.technologies?.length ?? 0,
                    })}
                  </span>
                  <span className="v2-save-chip">
                    {t("v2.save.statLaws", "Active laws: {count}", {
                      count: selectedCountry.laws.length,
                    })}
                  </span>
                  <span className="v2-save-chip">
                    {t("v2.save.statCompanies", "Companies: {count}", {
                      count: selectedCountry.companyIds.length,
                    })}
                  </span>
                  {selectedCountry.militarySummary ? (
                    <span className="v2-save-chip">
                      {t("v2.save.statMilitary", "Armies: {armies} · Fleets: {fleets}", {
                        armies: selectedCountry.militarySummary.armyFormations,
                        fleets: selectedCountry.militarySummary.navyFormations,
                      })}
                    </span>
                  ) : null}
                </div>

                <div className="v2-save-quick-links">
                  <button
                    type="button"
                    className="v2-btn is-primary"
                    onClick={() => jumpToTool("/company/solver")}
                  >
                    <LucideIcon name="building-2" size={14} />
                    <span>{t("board.company.solverEntry", "Company Solver")}</span>
                  </button>
                  <button
                    type="button"
                    className="v2-btn is-primary"
                    onClick={() => jumpToTool("/building/planner")}
                  >
                    <LucideIcon name="factory" size={14} />
                    <span>{t("v2.nav.industryPlanner", "Industry Planner")}</span>
                  </button>
                  <button
                    type="button"
                    className="v2-btn"
                    onClick={() => jumpToTool("/culture/incorporation")}
                  >
                    <LucideIcon name="clock" size={14} />
                    <span>{t("nav.cultureIncorporationEntry", "Incorporation Calculator")}</span>
                  </button>
                  <button
                    type="button"
                    className="v2-btn"
                    onClick={() => jumpToTool("/region/statistics")}
                  >
                    <LucideIcon name="bar-chart-3" size={14} />
                    <span>{t("nav.stateStatisticsCalculator", "State Statistics")}</span>
                  </button>
                  <button
                    type="button"
                    className="v2-btn"
                    onClick={() => jumpToTool("/company/composer")}
                  >
                    <LucideIcon name="combine" size={14} />
                    <span>{t("board.company.composer.entry", "Company Composer")}</span>
                  </button>
                  <button
                    type="button"
                    className="v2-btn"
                    onClick={() => jumpToTool("/technology/simulator")}
                  >
                    <LucideIcon name="flask-conical" size={14} />
                    <span>{t("v2.nav.techSimulator", "Tech Simulator")}</span>
                  </button>
                </div>
              </div>
            ) : null}

            <div className="v2-save-section-card">
              <h3 className="v2-save-section-title">
                <LucideIcon name="cpu" size={15} />
                <span>
                  {t("v2.save.reportMetaTitle", "Parser Diagnostics ({mode} · {skipped} cold blocks skipped)", {
                    mode: snapshot.report.parserMode,
                    skipped: snapshot.report.skippedColdBlocks.length,
                  })}
                </span>
              </h3>
              {snapshot.report.warningItems && snapshot.report.warningItems.length > 0 ? (
                <ul className="v2-save-warning-list">
                  {snapshot.report.warningItems.map((item, idx) => (
                    <li key={`${item.code}_${idx}`}>{renderLocalizedWarning(item)}</li>
                  ))}
                </ul>
              ) : snapshot.report.warnings.length > 0 ? (
                <ul className="v2-save-warning-list">
                  {snapshot.report.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              ) : null}
              {auditLoading || auditCoverageCount === 0 ? (
                <div className="v2-save-audit-pending">
                  {t("v2.save.auditLoading", "Cross-checking save entries against database definitions…")}
                </div>
              ) : unknownList.length > 0 ? (
                <div>
                  <div className="v2-save-audit-label">
                    {t("v2.save.unknownEntitiesCount", "Unknown / Mod entries safely skipped ({count}):", {
                      count: unknownList.length,
                    })}
                  </div>
                  <div className="v2-save-chip-flow">
                    {unknownList.slice(0, 24).map((k) => (
                      <span key={k} className="v2-save-chip is-warn">
                        {k}
                      </span>
                    ))}
                    {unknownList.length > 24 ? (
                      <span className="v2-save-chip is-warn">+{unknownList.length - 24}</span>
                    ) : null}
                  </div>
                </div>
              ) : (
                <div className="v2-save-audit-ok">
                  {t("v2.save.noUnknownEntities", "All mapped entries match the currently loaded database definitions.")}
                </div>
              )}
              {!auditLoading && auditCoverageCount > 0 && nonProductiveList.length > 0 ? (
                <details className="v2-save-excluded-details">
                  <summary className="tnum">
                    {t(
                      "v2.save.nonProductiveSummary",
                      "Ignored {count} non-productive monuments / company HQs (no economic impact)",
                      { count: nonProductiveList.length },
                    )}
                  </summary>
                  <div className="v2-save-chip-flow">
                    {nonProductiveList.slice(0, 32).map((k) => (
                      <span key={k} className="v2-save-chip">
                        {k}
                      </span>
                    ))}
                    {nonProductiveList.length > 32 ? (
                      <span className="v2-save-chip">+{nonProductiveList.length - 32}</span>
                    ) : null}
                  </div>
                </details>
              ) : null}
            </div>

            {history.length > 0 ? (
              <div className="v2-save-section-card">
                <div className="v2-save-section-head">
                  <h3 className="v2-save-section-title">
                    <LucideIcon name="history" size={15} />
                    <span>
                      {t("v2.save.historyTitle", "Recent Save Slots ({count}/{max})", {
                        count: history.length,
                        max: MAX_SAVE_HISTORY_SLOTS,
                      })}
                    </span>
                  </h3>
                </div>
                <div className="v2-save-history-list tnum">
                  {history.map((slot) => {
                    const isCur = slot.id === snapshot.id;
                    return (
                      <div key={slot.id} className={`v2-save-history-row ${isCur ? "is-active" : ""}`}>
                        <div className="v2-save-history-meta">
                          <strong>{slot.date}</strong>
                          <span>v{slot.gameVersion}</span>
                          <span className="v2-muted">{slot.fileName}</span>
                        </div>
                        <div className="v2-save-history-actions">
                          {isCur ? (
                            <span className="v2-tag is-accent">
                              {t("v2.save.historyActive", "Active")}
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="v2-save-bar-btn"
                              onClick={() => void switchFromHistory(slot.id)}
                            >
                              {t("v2.save.historySwitch", "Load")}
                            </button>
                          )}
                          <button
                            type="button"
                            className="v2-save-bar-btn is-danger"
                            aria-label={t("v2.save.historyDelete", "Remove slot")}
                            onClick={() => void removeFromHistory(slot.id)}
                          >
                            <LucideIcon name="x" size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {otherHistorySlots.length > 0 && timelineComparison ? (
                  <div className="v2-save-compare-box tnum">
                    <div className="v2-save-section-head">
                      <span className="v2-save-delta-label">
                        {t("v2.save.compareTitle", "Compare {tag} against slot:", {
                          tag: timelineComparison.countryTag,
                        })}
                      </span>
                      <select
                        className="v2-save-country-select"
                        aria-label={t("v2.save.compareSelect", "Baseline save slot")}
                        value={effectiveCompareId}
                        onChange={(e) => setCompareSlotId(e.target.value)}
                      >
                        {otherHistorySlots.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.date} · {s.fileName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="v2-save-delta-items">
                      <span className="v2-save-delta-pill">
                        <span>{t("v2.save.compareDateSpan", "Span")}</span>
                        <strong>
                          {timelineComparison.fromDate} → {timelineComparison.toDate}
                        </strong>
                      </span>
                      <span className="v2-save-delta-pill">
                        <span>{t("v2.save.compareStates", "Δ States")}</span>
                        <span
                          className={`v2-save-delta-val ${
                            timelineComparison.stateDelta > 0
                              ? "is-pos"
                              : timelineComparison.stateDelta < 0
                                ? "is-neg"
                                : "is-neu"
                          }`}
                        >
                          {timelineComparison.stateDelta > 0 ? "+" : ""}
                          {timelineComparison.stateDelta}
                        </span>
                      </span>
                      <span className="v2-save-delta-pill">
                        <span>{t("v2.save.compareTechs", "Δ Techs")}</span>
                        <span
                          className={`v2-save-delta-val ${
                            timelineComparison.techDelta > 0
                              ? "is-pos"
                              : timelineComparison.techDelta < 0
                                ? "is-neg"
                                : "is-neu"
                          }`}
                        >
                          {timelineComparison.techDelta > 0 ? "+" : ""}
                          {timelineComparison.techDelta}
                        </span>
                      </span>
                      <span className="v2-save-delta-pill">
                        <span>{t("v2.save.compareCompanies", "Δ Companies")}</span>
                        <span
                          className={`v2-save-delta-val ${
                            timelineComparison.companyDelta > 0
                              ? "is-pos"
                              : timelineComparison.companyDelta < 0
                                ? "is-neg"
                                : "is-neu"
                          }`}
                        >
                          {timelineComparison.companyDelta > 0 ? "+" : ""}
                          {timelineComparison.companyDelta}
                        </span>
                      </span>
                      <span className="v2-save-delta-pill">
                        <span>{t("v2.save.compareBuildingLvls", "Δ Building Levels")}</span>
                        <span
                          className={`v2-save-delta-val ${
                            timelineComparison.buildingLevelDelta > 0
                              ? "is-pos"
                              : timelineComparison.buildingLevelDelta < 0
                                ? "is-neg"
                                : "is-neu"
                          }`}
                        >
                          {timelineComparison.buildingLevelDelta > 0 ? "+" : ""}
                          {timelineComparison.buildingLevelDelta}
                        </span>
                      </span>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="v2-save-dialog-footer">
              <button type="button" className="v2-btn" onClick={() => setActiveTab("import")}>
                <LucideIcon name="upload" size={14} />
                <span>{t("v2.save.changeSave", "Import another .v3 save")}</span>
              </button>
              <button
                type="button"
                className="v2-btn"
                onClick={() => {
                  void clearSnapshot();
                  setActiveTab("import");
                }}
              >
                <LucideIcon name="trash-2" size={14} />
                <span>{t("v2.save.clearSave", "Clear save")}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </WideDialog>
  );
}
