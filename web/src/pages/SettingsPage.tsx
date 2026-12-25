import { tLocale, pickBilingualText } from "@/core/i18n";
import { useEffect, useRef, useState } from "react";
import { CustomLocImportCard } from "@/components/CustomLocImportCard";
import { SaveSettingsCard } from "@/components/save/SaveSettingsCard";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import { LOCALE_LIST, isChineseLocale } from "@/core/locales-config";
import { isRouteSupportedBySite, SITE_MANIFESTS, siteDisplayTitle, siteShortLabel } from "@/core/site-manifest";
import {
  clearSiteLocalCache,
  inspectLocalStorageCache,
  useAchievedAchievements,
  useSitePreferences,
  type LocalCacheStats,
  type SitePreferences,
} from "@/core/site-preferences";
import "@/styles/light-pages.css";

export function SettingsPage() {
  const { manifest, locale, switchLocale, switchSite, navigate, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const isRaSite = manifest.id === "realism-ai";
  const supportsAchievement = isRouteSupportedBySite(manifest, "/achievement");

  const { prefs, setPref, resetPrefs } = useSitePreferences();
  const { achievedKeys, clearAchieved } = useAchievedAchievements();
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmClearAch, setConfirmClearAch] = useState(false);
  const [confirmClearCache, setConfirmClearCache] = useState(false);
  const [cacheStats, setCacheStats] = useState<LocalCacheStats>(() => inspectLocalStorageCache());
  const savedTimerRef = useRef<number | null>(null);
  const confirmTimerRef = useRef<number | null>(null);
  const cacheTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current);
      if (confirmTimerRef.current !== null) window.clearTimeout(confirmTimerRef.current);
      if (cacheTimerRef.current !== null) window.clearTimeout(cacheTimerRef.current);
    };
  }, []);

  const flashSaved = () => {
    setCacheStats(inspectLocalStorageCache());
    setSavedNotice(true);
    if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current);
    savedTimerRef.current = window.setTimeout(() => {
      setSavedNotice(false);
      savedTimerRef.current = null;
    }, 1800);
  };

  useEffect(() => {
    const title = t("ui.settings", "Settings");
    document.title = `${title} - ${siteDisplayTitle(manifest, locale)}`;
  }, [manifest, locale, isEn, t]);

  const updatePref = <K extends keyof SitePreferences>(field: K, value: SitePreferences[K]) => {
    setPref(field, value);
    flashSaved();
  };

  const resetAll = () => {
    resetPrefs();
    flashSaved();
  };

  const handleClearAchievedClick = () => {
    if (!confirmClearAch) {
      setConfirmClearAch(true);
      if (confirmTimerRef.current !== null) window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = window.setTimeout(() => {
        setConfirmClearAch(false);
        confirmTimerRef.current = null;
      }, 3500);
      return;
    }
    clearAchieved();
    setConfirmClearAch(false);
    if (confirmTimerRef.current !== null) {
      window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
    flashSaved();
  };

  const handleClearCacheClick = () => {
    if (!confirmClearCache) {
      setConfirmClearCache(true);
      if (cacheTimerRef.current !== null) window.clearTimeout(cacheTimerRef.current);
      cacheTimerRef.current = window.setTimeout(() => {
        setConfirmClearCache(false);
        cacheTimerRef.current = null;
      }, 3500);
      return;
    }
    clearSiteLocalCache({ keepAchievements: true });
    setConfirmClearCache(false);
    if (cacheTimerRef.current !== null) {
      window.clearTimeout(cacheTimerRef.current);
      cacheTimerRef.current = null;
    }
    flashSaved();
  };

  return (
    <section className="v2-light-shell" aria-label={tLocale(locale, "v2.ui.b9cfa54b", "Settings")}>
      <header className="v2-light-header">
        <div>
          <h1 className="v2-light-title">{t("ui.settings", "Settings")}</h1>
          <p className="v2-muted" style={{ margin: "4px 0 0", fontSize: "var(--text-sm)" }}>
            {tLocale(locale, "v2.ui.ad99ecf3", "Preferences are stored locally in your browser and shared cleanly across boards.")}
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {savedNotice ? (
            <span className="v2-tag is-positive">{tLocale(locale, "v2.ui.0a6bf62b", "Saved")}</span>
          ) : null}
          <button type="button" className="v2-btn" onClick={resetAll}>
            <LucideIcon name="rotate-ccw" size={14} />
            <span>{tLocale(locale, "v2.ui.d014b891", "Reset Defaults")}</span>
          </button>
        </div>
      </header>

      <div className="v2-settings-grid">
        {/* Language & Database */}
        <section className="v2-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <h2 className="v2-section-title">
            <LucideIcon name="languages" size={18} />
            <span>{tLocale(locale, "v2.ui.9f5f776b", "Language & Active Database")}</span>
          </h2>

          <div className="v2-lang-grid" role="radiogroup" aria-label={t("ui.language", "Language")}>
            {LOCALE_LIST.map((item) => {
              const active = locale === item.code;
              return (
                <button
                  key={item.code}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`v2-lang-grid-btn ${active ? "is-active" : ""}`}
                  onClick={() => switchLocale(item.code)}
                >
                  <span className="v2-lang-option-text">
                    <span className="v2-lang-native">{item.nativeName}</span>
                    <span className="v2-lang-code">{item.code}</span>
                  </span>
                  {active ? <LucideIcon name="check" size={14} /> : null}
                </button>
              );
            })}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {SITE_MANIFESTS.map((site) => (
              <button
                key={site.id}
                type="button"
                className={`v2-btn ${site.id === manifest.id ? "is-primary" : ""}`}
                onClick={() => {
                  if (site.id !== manifest.id) switchSite(site.id);
                }}
              >
                <span>{siteShortLabel(site, locale)}</span>
              </button>
            ))}
          </div>
          <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-xs)" }}>
            {tLocale(locale, "v2.ui.7467d377", "Each database edition carries its own curated dark theme palette (Vanilla Brass, VC Crimson, ERWR Pine, RA Amber, TR-RR Indigo).")}
          </p>
        </section>

        {/* Custom Local Mod Localization Pack Importer (.yml / folder, IndexedDB) */}
        <CustomLocImportCard onSaved={flashSaved} />

        {/* Pure-Frontend .v3 Save Advisor Snapshot Manager */}
        <SaveSettingsCard />

        {/* Typography & Reading Comfort */}
        <section className="v2-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <h2 className="v2-section-title">
            <LucideIcon name="type" size={18} />
            <span>{tLocale(locale, "v2.ui.5de671be", "Typography & Reading Scale")}</span>
          </h2>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div>
              <strong style={{ display: "block", fontSize: "var(--text-sm)" }}>
                {tLocale(locale, "v2.ui.40d61056", "Body Font Family")}
              </strong>
              <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                {tLocale(locale, "v2.ui.22fcfb31", "Default classical serif matches historical archival aesthetics; switch to sans-serif for compact screen reading.")}
              </span>
            </div>
            <div className="v2-tabs" role="radiogroup" aria-label={tLocale(locale, "v2.ui.ed35bcbe", "Font family")}>
              <button
                type="button"
                className={`v2-tab-btn ${prefs.fontStyle === "serif" ? "is-active" : ""}`}
                aria-pressed={prefs.fontStyle === "serif"}
                onClick={() => updatePref("fontStyle", "serif")}
              >
                {tLocale(locale, "v2.ui.31544e1f", "Classical Serif")}
              </button>
              <button
                type="button"
                className={`v2-tab-btn ${prefs.fontStyle === "sans" ? "is-active" : ""}`}
                aria-pressed={prefs.fontStyle === "sans"}
                onClick={() => updatePref("fontStyle", "sans")}
              >
                {tLocale(locale, "v2.ui.6f7d45e2", "Modern Sans")}
              </button>
            </div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div>
              <strong style={{ display: "block", fontSize: "var(--text-sm)" }}>
                {tLocale(locale, "v2.ui.243094a5", "Text Scale")}
              </strong>
              <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                {tLocale(locale, "v2.ui.33c77154", "Adjusts base reading text size across boards and detail sheets.")}
              </span>
            </div>
            <div className="v2-tabs" role="radiogroup" aria-label={tLocale(locale, "v2.ui.2fdc587f", "Text scale")}>
              {(
                [
                  { id: "compact", zh: "紧凑", en: "Compact" },
                  { id: "normal", zh: "标准", en: "Standard" },
                  { id: "large", zh: "舒适", en: "Large" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`v2-tab-btn ${prefs.fontScale === opt.id ? "is-active" : ""}`}
                  aria-pressed={prefs.fontScale === opt.id}
                  onClick={() => updatePref("fontScale", opt.id)}
                >
                  {pickBilingualText(locale, opt.zh, opt.en)}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Display Preferences */}
        <section className="v2-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 className="v2-section-title">
            <LucideIcon name="sliders-horizontal" size={18} />
            <span>{tLocale(locale, "v2.ui.5599b785", "Display & Map Options")}</span>
          </h2>

          {isRaSite ? (
            <label className="v2-settings-toggle">
              <div>
                <strong style={{ display: "block", fontSize: "var(--text-sm)" }}>
                  {t(
                    "settings.hidePlayerEasterEggs",
                    "Hide player easter-egg characters and traits",
                  )}
                </strong>
                <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                  {t(
                    "settings.hidePlayerEasterEggsDesc",
                    "Enabled by default: hides community, sponsor, and challenge-winner easter-egg characters and their exclusive traits.",
                  )}
                </span>
              </div>
              <input
                type="checkbox"
                checked={prefs.hidePlayerEasterEggs}
                onChange={(e) => updatePref("hidePlayerEasterEggs", e.target.checked)}
              />
            </label>
          ) : (
            <>
              <label className="v2-settings-toggle">
                <div>
                  <strong style={{ display: "block", fontSize: "var(--text-sm)" }}>
                    {t(
                      "settings.whiteDecentralized",
                      "Render decentralized nations in white on map",
                    )}
                  </strong>
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "v2.ui.4b923fb5", "Displays decentralized nations with a neutral off-white fill on the political owner map layer.")}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.whiteDecentralized}
                  onChange={(e) => updatePref("whiteDecentralized", e.target.checked)}
                />
              </label>

              <label className="v2-settings-toggle">
                <div>
                  <strong style={{ display: "block", fontSize: "var(--text-sm)" }}>
                    {t(
                      "settings.subjectOverlordColors",
                      "Color lower subjects with overlord map color",
                    )}
                  </strong>
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "v2.ui.e9ef0c7c", "Matches in-game map behavior where vassals and puppets inherit their overlord's color.")}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.subjectOverlordColors}
                  onChange={(e) => updatePref("subjectOverlordColors", e.target.checked)}
                />
              </label>

              <label className="v2-settings-toggle">
                <div>
                  <strong style={{ display: "block", fontSize: "var(--text-sm)" }}>
                    {t(
                      "settings.omitIndigenous",
                      "Omit indigenous languages & cultures from default filter lists",
                    )}
                  </strong>
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "v2.ui.13602e5f", "Keeps long culture and language dropdowns compact when browsing major playable nations.")}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.omitIndigenous}
                  onChange={(e) => updatePref("omitIndigenous", e.target.checked)}
                />
              </label>

              <label className="v2-settings-toggle">
                <div>
                  <strong style={{ display: "block", fontSize: "var(--text-sm)" }}>
                    {t(
                      "settings.omitDecentralizedTags",
                      "Filter out decentralized nation tags",
                    )}
                  </strong>
                  <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                    {tLocale(locale, "v2.ui.8a903a43", "Hides decentralized powers from country list presets and quick filters.")}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.omitDecentralizedTags}
                  onChange={(e) => updatePref("omitDecentralizedTags", e.target.checked)}
                />
              </label>
            </>
          )}
        </section>

        {/* Browser Cache & Local Storage */}
        <section className="v2-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 className="v2-section-title">
            <LucideIcon name="hard-drive" size={18} />
            <span>{tLocale(locale, "v2.ui.274c10f0", "Local Storage & Cache")}</span>
          </h2>
          <div className="v2-settings-toggle" style={{ cursor: "default" }}>
            <div>
              <strong style={{ display: "block", fontSize: "var(--text-sm)" }}>
                {tLocale(locale, "v2.ui.a3ec389c", "Saved Site Preferences & Table Cache ({v0} keys · {v1} KB)", { v0: cacheStats.entryCount, v1: (cacheStats.totalBytes / 1024).toFixed(1) })}
              </strong>
              <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                {tLocale(locale, "v2.ui.a3009cd3", "Clears saved display preferences, column selections, and board drafts while preserving your achievement checklist.")}
              </span>
            </div>
            <button
              type="button"
              className={`v2-btn ${confirmClearCache ? "is-primary" : ""}`}
              disabled={cacheStats.entryCount === 0}
              onClick={handleClearCacheClick}
              style={{ flexShrink: 0 }}
            >
              <LucideIcon name="trash-2" size={14} />
              <span>
                {confirmClearCache
                  ? tLocale(locale, "v2.ui.f4b5742d", "Click Again to Clear Cache")
                  : tLocale(locale, "v2.ui.f8757259", "Clear Local Cache")}
              </span>
            </button>
          </div>
          {supportsAchievement ? (
            <div className="v2-settings-toggle" style={{ cursor: "default" }}>
              <div>
                <strong style={{ display: "block", fontSize: "var(--text-sm)" }}>
                  {tLocale(locale, "v2.ui.8b1aca06", "Achievement Progress ({v0} marked)", { v0: achievedKeys.size })}
                </strong>
                <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                  {tLocale(locale, "v2.ui.a0a7a5d8", "Stored only in this browser. Use JSON export/import on the Achievements page to back up.")}
                </span>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, flexShrink: 0 }}>
                <button
                  type="button"
                  className="v2-btn"
                  onClick={() => navigate("/achievement")}
                >
                  <span>{tLocale(locale, "v2.ui.3302dbe5", "Open Achievements")}</span>
                </button>
                <button
                  type="button"
                  className={`v2-btn ${confirmClearAch ? "is-primary" : ""}`}
                  disabled={achievedKeys.size === 0}
                  onClick={handleClearAchievedClick}
                >
                  <LucideIcon name="trash-2" size={14} />
                  <span>
                    {confirmClearAch
                      ? tLocale(locale, "v2.ui.775217d6", "Click Again to Clear")
                      : tLocale(locale, "v2.ui.86f067e1", "Clear Progress")}
                  </span>
                </button>
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </section>
  );
}
