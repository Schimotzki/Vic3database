import { useEffect, useMemo, useRef, useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import { loadCountryFlags } from "@/core/data-loader";
import { getCountryDefaultFlagUrl } from "@/core/country-flag-url";
import { entityText } from "@/core/i18n";
import { useSaveAdvisor } from "@/core/save-parser/save-store";
import { getSiteManifest, siteShortLabel } from "@/core/site-manifest";
import type { CountryFlagEntry } from "@/core/types";
import "./save-advisor.css";

function formatCountryOptionLabel(
  tag: string,
  localizedName: string | undefined,
  id: number,
  stateCount: number,
  playerPrefix: string,
): string {
  const hasDistinctName = Boolean(localizedName && localizedName !== tag);
  const namePart = hasDistinctName ? `${tag} · ${localizedName}` : tag;
  return `${playerPrefix}${namePart} (#${id}, ${stateCount})`;
}

/**
 * Compact persistent bar rendered right below the topbar whenever a local .v3 save is active,
 * plus a zero-dependency global window drag-and-drop listener for .v3 files.
 */
export function SaveStatusBar() {
  const { route, manifest, locale, version, versionConfig, dataset, i18n, ensureChunks, switchSite, t } =
    useApp();
  const {
    snapshot,
    selectedCountryId,
    selectedCountry,
    dialogOpen,
    selectCountry,
    openDialog,
    queueFile,
    clearSnapshot,
  } = useSaveAdvisor();

  const [flagMap, setFlagMap] = useState<Record<string, CountryFlagEntry>>({});
  const [flagBroken, setFlagBroken] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [globalDragActive, setGlobalDragActive] = useState(false);
  const confirmTimerRef = useRef<number | null>(null);
  const dragDepthRef = useRef(0);

  // Global window drag-and-drop for .v3 files (yields to /settings custom .yml dropzone)
  const isSettingsRoute = route.routePath === "/settings" || route.routePath.startsWith("/settings/");
  useEffect(() => {
    if (typeof window === "undefined") return;
    const hasFiles = (ev: DragEvent) =>
      Boolean(ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes("Files"));

    const onDragEnter = (ev: DragEvent) => {
      if (dialogOpen || isSettingsRoute || !hasFiles(ev)) return;
      ev.preventDefault();
      dragDepthRef.current += 1;
      setGlobalDragActive(true);
    };
    const onDragOver = (ev: DragEvent) => {
      if (dialogOpen || isSettingsRoute || !hasFiles(ev)) return;
      ev.preventDefault();
    };
    const onDragLeave = (ev: DragEvent) => {
      if (dialogOpen || isSettingsRoute || !hasFiles(ev)) return;
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setGlobalDragActive(false);
    };
    const onDrop = (ev: DragEvent) => {
      if (dialogOpen || isSettingsRoute || !hasFiles(ev)) return;
      dragDepthRef.current = 0;
      setGlobalDragActive(false);
      const file = ev.dataTransfer?.files?.[0];
      if (file && /\.v3$/i.test(file.name)) {
        ev.preventDefault();
        queueFile(file);
      }
    };

    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [dialogOpen, isSettingsRoute, queueFile]);

  // Lazily load country names & flags ONLY once a save is active (zero extra cost when idle)
  useEffect(() => {
    if (!snapshot) return;
    let cancelled = false;
    void ensureChunks(["country"]).catch(() => {});
    loadCountryFlags(manifest.id, version, versionConfig).then((flags) => {
      if (!cancelled) setFlagMap(flags);
    });
    return () => {
      cancelled = true;
    };
  }, [snapshot, manifest.id, version, versionConfig, ensureChunks]);

  useEffect(() => {
    setFlagBroken(false);
  }, [selectedCountry?.tag, manifest.id]);

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current !== null) window.clearTimeout(confirmTimerRef.current);
    };
  }, []);

  const countryByTag = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of dataset?.countries || []) {
      map.set(c.tag, entityText(i18n, c, "name", c.tag));
    }
    return map;
  }, [dataset?.countries, i18n]);

  // Filter out 0-state extinct/empty tags unless they are a player candidate or currently selected
  const sortedCountries = useMemo(() => {
    if (!snapshot) return [];
    const playerCountryIds = new Set(snapshot.players.map((p) => p.countryId));
    return Object.values(snapshot.countries)
      .filter(
        (c) =>
          c.ownedStateIds.length > 0 ||
          playerCountryIds.has(c.id) ||
          c.id === selectedCountryId,
      )
      .sort((a, b) => {
        const aP = playerCountryIds.has(a.id) ? 1 : 0;
        const bP = playerCountryIds.has(b.id) ? 1 : 0;
        if (aP !== bP) return bP - aP;
        if (b.ownedStateIds.length !== a.ownedStateIds.length) {
          return b.ownedStateIds.length - a.ownedStateIds.length;
        }
        return a.tag.localeCompare(b.tag) || a.id - b.id;
      });
  }, [snapshot, selectedCountryId]);

  const handleClearClick = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      if (confirmTimerRef.current !== null) window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = window.setTimeout(() => {
        setConfirmClear(false);
        confirmTimerRef.current = null;
      }, 3500);
      return;
    }
    setConfirmClear(false);
    if (confirmTimerRef.current !== null) {
      window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
    void clearSnapshot();
  };

  const globalDropOverlay = globalDragActive ? (
    <div className="v2-save-global-drop" role="status" aria-live="polite">
      <div className="v2-save-global-drop-card">
        <LucideIcon name="hard-drive-upload" size={32} />
        <strong className="v2-save-dropzone-title">
          {t("v2.save.globalDropTitle", "Drop .v3 save file to analyze locally")}
        </strong>
        <p className="v2-save-dropzone-sub">
          {t("v2.save.privacyNote", "Parsed locally in your browser only — never uploaded to any server")}
        </p>
      </div>
    </div>
  ) : null;

  if (!snapshot || !selectedCountry) {
    return globalDropOverlay;
  }

  const flagUrl = getCountryDefaultFlagUrl(selectedCountry.tag, flagMap);
  const localizedName =
    countryByTag.get(selectedCountry.tag) ||
    (snapshot.players.some((p) => p.countryId === selectedCountry.id) && snapshot.source.countryName
      ? snapshot.source.countryName
      : selectedCountry.tag);

  const recommendedSiteId =
    snapshot.modHint.recommendedSiteId && snapshot.modHint.recommendedSiteId !== manifest.id
      ? snapshot.modHint.recommendedSiteId
      : null;
  const recommendedManifest = recommendedSiteId ? getSiteManifest(recommendedSiteId) : null;
  const playerIds = new Set(snapshot.players.map((p) => p.countryId));

  return (
    <>
      {globalDropOverlay}
      <div className="v2-save-bar" role="region" aria-label={t("v2.save.barAria", "Active save context")}>
        <div className="v2-save-bar-inner">
          <div className="v2-save-bar-identity">
            <LucideIcon name="file-check-2" size={15} />
            {flagUrl && !flagBroken ? (
              <img
                className="v2-save-bar-flag"
                src={flagUrl}
                alt=""
                data-no-lightbox="1"
                onError={(e) => {
                  const img = e.currentTarget;
                  if (img.dataset.fb !== "1" && /\.webp(?:[?#]|$)/i.test(img.src)) {
                    img.dataset.fb = "1";
                    img.src = img.src.replace(/\.webp(\?.*)?$/i, ".png$1");
                    return;
                  }
                  setFlagBroken(true);
                }}
              />
            ) : null}
            <span className="v2-save-tag-badge">{selectedCountry.tag}</span>
            <span className="v2-save-bar-country-name" title={localizedName}>
              {localizedName}
            </span>
            <span className="v2-save-bar-meta tnum">
              <span>{snapshot.date}</span>
              <span className="v2-save-bar-meta-extra">·</span>
              <span className="v2-save-bar-meta-extra">v{snapshot.source.gameVersion}</span>
              <span>·</span>
              <span>
                {t("v2.save.stateCountShort", "{count} states", {
                  count: selectedCountry.ownedStateIds.length,
                })}
              </span>
            </span>
          </div>

          <div className="v2-save-bar-controls">
            <select
              className="v2-save-country-select tnum"
              aria-label={t("v2.save.switchCountry", "Switch observed country")}
              value={selectedCountryId ?? ""}
              onChange={(e) => {
                const cid = Number(e.target.value);
                if (Number.isInteger(cid)) selectCountry(cid);
              }}
            >
              {sortedCountries.map((c) => {
                const name = countryByTag.get(c.tag);
                const prefix = playerIds.has(c.id) ? `[${t("v2.save.playerTag", "Player")}] ` : "";
                return (
                  <option key={c.id} value={c.id}>
                    {formatCountryOptionLabel(c.tag, name, c.id, c.ownedStateIds.length, prefix)}
                  </option>
                );
              })}
            </select>

            {recommendedManifest ? (
              <button
                type="button"
                className="v2-save-bar-btn is-mod-jump"
                onClick={() => switchSite(recommendedManifest.id)}
              >
                <LucideIcon name="arrow-up-right" size={14} />
                <span className="v2-save-bar-btn-label">
                  {t("v2.save.switchModSubsite", "Switch to {site}", {
                    site: siteShortLabel(recommendedManifest, locale),
                  })}
                </span>
              </button>
            ) : null}

            <button
              type="button"
              className="v2-save-bar-btn"
              onClick={() => openDialog("report")}
              aria-label={t("v2.save.importReport", "Report")}
              title={t("v2.save.importReport", "Report")}
            >
              <LucideIcon name="file-text" size={14} />
              <span className="v2-save-bar-btn-label">{t("v2.save.importReport", "Report")}</span>
            </button>

            <button
              type="button"
              className="v2-save-bar-btn"
              onClick={() => openDialog("import")}
              aria-label={t("v2.save.changeSave", "Import another .v3 save")}
              title={t("v2.save.changeSave", "Import another .v3 save")}
            >
              <LucideIcon name="upload" size={14} />
              <span className="v2-save-bar-btn-label">{t("v2.save.replaceSave", "Replace")}</span>
            </button>

            <button
              type="button"
              className={`v2-save-bar-btn ${confirmClear ? "is-confirm-danger" : "is-danger"}`}
              onClick={handleClearClick}
              aria-label={
                confirmClear
                  ? t("v2.save.confirmClear", "Confirm Clear")
                  : t("v2.save.clearSave", "Clear save")
              }
              title={
                confirmClear
                  ? t("v2.save.confirmClear", "Confirm Clear")
                  : t("v2.save.clearSave", "Clear save")
              }
            >
              <LucideIcon name={confirmClear ? "trash-2" : "x"} size={14} />
              <span className="v2-save-bar-btn-label">
                {confirmClear
                  ? t("v2.save.confirmClear", "Confirm Clear")
                  : t("v2.save.clearShort", "Clear")}
              </span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
