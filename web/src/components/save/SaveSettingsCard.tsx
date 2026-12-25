import { useEffect, useRef, useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import { useSaveAdvisor } from "@/core/save-parser/save-store";
import "./save-advisor.css";

/**
 * Settings page card for managing the browser-local .v3 Save Advisor snapshot.
 */
export function SaveSettingsCard() {
  const { t } = useApp();
  const { snapshot, selectedCountry, openDialog, clearSnapshot } = useSaveAdvisor();
  const [confirmClear, setConfirmClear] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleClear = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        setConfirmClear(false);
        timerRef.current = null;
      }, 3500);
      return;
    }
    setConfirmClear(false);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    void clearSnapshot();
  };

  return (
    <section className="v2-card v2-save-settings-card">
      <h2 className="v2-section-title">
        <LucideIcon name="file-up" size={18} />
        <span>{t("v2.save.dialogTitle", "Local .v3 Save Advisor")}</span>
      </h2>
      <p className="v2-muted v2-save-settings-desc">
        {t(
          "v2.save.settingsDesc",
          "Import a Victoria 3 (.v3) save locally in a Web Worker to prefill Company Solver, Industry Planner, Incorporation Calculator, and State Statistics. Saved only in your browser IndexedDB.",
        )}
      </p>

      {snapshot && selectedCountry ? (
        <div className="v2-settings-toggle v2-save-settings-row">
          <div>
            <strong className="tnum v2-save-settings-title">
              {selectedCountry.tag} · {snapshot.date} · v{snapshot.source.gameVersion}
            </strong>
            <span className="v2-muted v2-save-settings-sub">{snapshot.source.fileName}</span>
          </div>
          <div className="v2-save-settings-actions">
            <button type="button" className="v2-btn" onClick={() => openDialog("report")}>
              <LucideIcon name="file-text" size={14} />
              <span>{t("v2.save.importReport", "Report")}</span>
            </button>
            <button type="button" className="v2-btn" onClick={() => openDialog("import")}>
              <LucideIcon name="upload" size={14} />
              <span>{t("v2.save.replaceSave", "Replace")}</span>
            </button>
            <button
              type="button"
              className={`v2-btn ${confirmClear ? "is-primary" : ""}`}
              onClick={handleClear}
            >
              <LucideIcon name="trash-2" size={14} />
              <span>
                {confirmClear
                  ? t("v2.save.confirmClear", "Confirm Clear")
                  : t("v2.save.clearShort", "Clear")}
              </span>
            </button>
          </div>
        </div>
      ) : (
        <div>
          <button type="button" className="v2-btn is-primary" onClick={() => openDialog("import")}>
            <LucideIcon name="upload" size={14} />
            <span>{t("v2.save.importButton", "Import .v3 Save")}</span>
          </button>
        </div>
      )}
    </section>
  );
}
