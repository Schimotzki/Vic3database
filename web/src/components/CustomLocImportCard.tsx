import React, { useCallback, useEffect, useRef, useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import {
  deleteCustomLocPack,
  listCustomLocPacks,
  makeCustomLocPackId,
  saveCustomLocPack,
  type CustomLocPackMeta,
} from "@/core/custom-loc-store";
import { formatNumber } from "@/core/i18n";
import { getLocaleConfig, LOCALE_LIST, type Locale } from "@/core/locales-config";
import { siteShortLabel } from "@/core/site-manifest";
import type { SiteId } from "@/core/types";

const WORKSHOP_HINT_BY_SITE: Readonly<Record<SiteId, string>> = {
  vic3: "Steam\\steamapps\\common\\Victoria 3\\game\\localization\\<language>\\",
  "victorian-century": "Steam\\steamapps\\workshop\\content\\529340\\<Submod_ID>\\localization\\<language>\\",
  "real-world-resources": "Steam\\steamapps\\workshop\\content\\529340\\<Submod_ID>\\localization\\<language>\\",
  "realism-ai": "Steam\\steamapps\\workshop\\content\\529340\\<Submod_ID>\\localization\\<language>\\",
  "tr-rr-compat": "Steam\\steamapps\\workshop\\content\\529340\\<Submod_ID>\\localization\\<language>\\",
};

interface CustomLocImportCardProps {
  onSaved?: () => void;
}

/**
 * Pure client-side Paradox `.yml` / `localization` folder importer backed by IndexedDB.
 * Lazily imports `custom-loc-parser.ts` only when the user actually triggers an import
 * so the initial bundle pays zero extra bytes.
 */
export function CustomLocImportCard({ onSaved }: CustomLocImportCardProps) {
  const { manifest, locale, route, switchLocale, customLocRevision, t } = useApp();
  const [packs, setPacks] = useState<CustomLocPackMeta[]>([]);
  const [targetLocale, setTargetLocale] = useState<Locale>(locale);
  const [autoDetectLocale, setAutoDetectLocale] = useState(true);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    tone: "positive" | "negative" | "neutral";
    text: string;
    importedLocale?: Locale;
  } | null>(null);

  const cardRef = useRef<HTMLElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTargetLocale(locale);
  }, [locale]);

  useEffect(() => {
    if (route.query.get("focus") === "custom-loc" && cardRef.current) {
      cardRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [route.query]);

  const refreshPacks = useCallback(async () => {
    const list = await listCustomLocPacks(manifest.id);
    setPacks(list);
  }, [manifest.id]);

  useEffect(() => {
    void refreshPacks();
  }, [refreshPacks, customLocRevision]);

  const processFiles = useCallback(
    async (files: FileList | File[]) => {
      if (!files || files.length === 0) return;
      setBusy(true);
      setStatusMsg(null);
      try {
        const { parseParadoxYmlFiles } = await import("@/core/custom-loc-parser");
        const initialParsed = await parseParadoxYmlFiles(files);
        if (initialParsed.fileCount === 0 || Object.keys(initialParsed.entries).length === 0) {
          setStatusMsg({
            tone: "negative",
            text: t(
              "v2.customLoc.emptyError",
              "No valid Paradox localization (.yml) entries were found in the selected files.",
            ),
          });
          return;
        }

        const resolvedLocale: Locale =
          autoDetectLocale && initialParsed.detectedLocale
            ? initialParsed.detectedLocale
            : targetLocale;

        const finalParsed =
          resolvedLocale === "zh-Hant" && initialParsed.detectedHeaderLang === "l_simp_chinese"
            ? await parseParadoxYmlFiles(files, "zh-Hant")
            : initialParsed;

        const entryCount = Object.keys(finalParsed.entries).length;
        const record = {
          id: makeCustomLocPackId(manifest.id, resolvedLocale),
          siteId: manifest.id,
          locale: resolvedLocale,
          sourceName: finalParsed.sourceName,
          detectedHeaderLang: finalParsed.detectedHeaderLang,
          fileCount: finalParsed.fileCount,
          entryCount,
          sizeBytes: finalParsed.sizeBytes,
          updatedAt: Date.now(),
          entries: finalParsed.entries,
        };

        await saveCustomLocPack(record);
        await refreshPacks();
        onSaved?.();

        const targetCfg = getLocaleConfig(resolvedLocale);
        setStatusMsg({
          tone: "positive",
          importedLocale: resolvedLocale,
          text: t(
            "v2.customLoc.importSuccess",
            "Imported {entries} entries from {files} .yml files into {lang} ({site}).",
            {
              entries: formatNumber(entryCount, locale, 0),
              files: formatNumber(finalParsed.fileCount, locale, 0),
              lang: targetCfg.nativeName,
              site: siteShortLabel(manifest, locale),
            },
          ),
        });
      } catch (err) {
        setStatusMsg({
          tone: "negative",
          text: err instanceof Error ? err.message : String(err),
        });
      } finally {
        setBusy(false);
        if (folderInputRef.current) folderInputRef.current.value = "";
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    },
    [autoDetectLocale, targetLocale, manifest, locale, refreshPacks, onSaved, t],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setDragOver(false);
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        void processFiles(e.dataTransfer.files);
      }
    },
    [processFiles],
  );

  const handleDelete = useCallback(
    async (pack: CustomLocPackMeta) => {
      await deleteCustomLocPack(pack.siteId, pack.locale);
      await refreshPacks();
      onSaved?.();
      setStatusMsg({
        tone: "neutral",
        text: t("v2.customLoc.removedNotice", "Removed local localization pack for {lang}.", {
          lang: getLocaleConfig(pack.locale).nativeName,
        }),
      });
    },
    [refreshPacks, onSaved, t],
  );

  const isHighlighted = route.query.get("focus") === "custom-loc";

  return (
    <section
      id="custom-loc"
      ref={cardRef}
      className={`v2-card v2-custom-loc-card ${isHighlighted ? "is-focused" : ""}`.trim()}
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
    >
      <div className="v2-custom-loc-head">
        <h2 className="v2-section-title">
          <LucideIcon name="folder-up" size={18} />
          <span>{t("v2.customLoc.title", "Custom Local Localization Pack (.yml)")}</span>
        </h2>
        <span className="v2-tag">{siteShortLabel(manifest, locale)}</span>
      </div>

      <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)", lineHeight: 1.55 }}>
        {t(
          "v2.customLoc.desc",
          "Import a Steam Workshop translation submod or local Paradox localization folder (.yml) to overlay missing or Mod-specific entries directly in your browser. Files stay 100% local in IndexedDB and are never uploaded.",
        )}
      </p>

      <div className="v2-custom-loc-controls">
        <label className="v2-custom-loc-auto">
          <input
            type="checkbox"
            checked={autoDetectLocale}
            onChange={(e) => setAutoDetectLocale(e.target.checked)}
          />
          <span>
            {t(
              "v2.customLoc.autoDetect",
              "Auto-detect target language from .yml header (e.g. l_turkish, l_russian)",
            )}
          </span>
        </label>

        <div className="v2-custom-loc-target-row">
          <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
            {t("v2.customLoc.targetSlot", "Target language slot")}
          </span>
          <div className="v2-select-wrap">
            <select
              value={targetLocale}
              aria-label={t("v2.customLoc.targetSlot", "Target language slot")}
              onChange={(e) => setTargetLocale(e.target.value as Locale)}
            >
              {LOCALE_LIST.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.nativeName} ({item.code})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div
        className={`v2-custom-loc-dropzone ${dragOver ? "is-dragover" : ""}`.trim()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
      >
        <div className="v2-custom-loc-actions">
          <button
            type="button"
            className="v2-btn is-primary"
            disabled={busy}
            onClick={() => folderInputRef.current?.click()}
          >
            <LucideIcon name="folder-open" size={15} />
            <span>
              {busy
                ? t("v2.customLoc.parsing", "Parsing .yml files…")
                : t("v2.customLoc.pickFolder", "Select localization Folder")}
            </span>
          </button>
          <button
            type="button"
            className="v2-btn"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
          >
            <LucideIcon name="file-text" size={15} />
            <span>{t("v2.customLoc.pickFiles", "Select .yml Files")}</span>
          </button>
        </div>

        <input
          ref={folderInputRef}
          type="file"
          multiple
          webkitdirectory=""
          style={{ display: "none" }}
          onChange={(e) => {
            if (e.target.files) void processFiles(e.target.files);
          }}
        />
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".yml,.yaml"
          style={{ display: "none" }}
          onChange={(e) => {
            if (e.target.files) void processFiles(e.target.files);
          }}
        />

        <div className="v2-custom-loc-hint">
          <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
            {t(
              "v2.customLoc.pathHintLabel",
              "Tip: Drag .yml files here, or pick your Workshop submod's localization folder:",
            )}
          </span>
          <code className="v2-news-inline-code v2-code-break">{WORKSHOP_HINT_BY_SITE[manifest.id]}</code>
        </div>
      </div>

      {statusMsg ? (
        <div className={`v2-custom-loc-status is-${statusMsg.tone}`.trim()} role="status">
          <span>{statusMsg.text}</span>
          {statusMsg.importedLocale && statusMsg.importedLocale !== locale ? (
            <button
              type="button"
              className="v2-btn"
              style={{ height: 28, fontSize: "var(--text-xs)", padding: "0 10px" }}
              onClick={() => switchLocale(statusMsg.importedLocale!)}
            >
              <span>
                {t("v2.customLoc.switchNow", "Switch to {lang}", {
                  lang: getLocaleConfig(statusMsg.importedLocale).nativeName,
                })}
              </span>
            </button>
          ) : null}
        </div>
      ) : null}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <strong style={{ fontSize: "var(--text-sm)" }}>
          {t("v2.customLoc.activePacksTitle", "Imported Packs for {site}", {
            site: siteShortLabel(manifest, locale),
          })}
        </strong>
        {packs.length === 0 ? (
          <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-xs)" }}>
            {t(
              "v2.customLoc.noPacks",
              "No custom local localization packs imported for this database yet.",
            )}
          </p>
        ) : (
          <div className="v2-custom-loc-list">
            {packs.map((pack) => {
              const locCfg = getLocaleConfig(pack.locale);
              const isCurrent = pack.locale === locale;
              return (
                <div key={pack.id} className="v2-custom-loc-row">
                  <div className="v2-custom-loc-row-info">
                    <div className="v2-custom-loc-row-head">
                      <strong>{locCfg.nativeName}</strong>
                      <span className="v2-tag">{pack.locale}</span>
                      {isCurrent ? (
                        <span className="v2-tag is-positive">{t("v2.customLoc.activeTag", "Active")}</span>
                      ) : null}
                    </div>
                    <div className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
                      {pack.sourceName} ·{" "}
                      {t("v2.customLoc.packStats", "{entries} entries · {files} files · {kb} KB", {
                        entries: formatNumber(pack.entryCount, locale, 0),
                        files: formatNumber(pack.fileCount, locale, 0),
                        kb: formatNumber(pack.sizeBytes / 1024, locale, 1),
                      })}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                    {!isCurrent ? (
                      <button
                        type="button"
                        className="v2-btn"
                        style={{ height: 30, fontSize: "var(--text-xs)", padding: "0 10px" }}
                        onClick={() => switchLocale(pack.locale)}
                      >
                        <span>{t("v2.customLoc.useLang", "Use")}</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="v2-btn"
                      style={{ height: 30, fontSize: "var(--text-xs)", padding: "0 10px" }}
                      onClick={() => void handleDelete(pack)}
                    >
                      <LucideIcon name="trash-2" size={13} />
                      <span>{t("v2.removeScenario", "Remove")}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
