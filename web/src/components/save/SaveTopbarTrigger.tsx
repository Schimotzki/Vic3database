import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import { useSaveAdvisor } from "@/core/save-parser/save-store";
import "./save-advisor.css";

/**
 * Compact topbar button that opens the lazy-loaded .v3 Save Import Dialog.
 * Imports only save-store so zero parser / fflate code enters the initial bundle.
 */
export function SaveTopbarTrigger() {
  const { t } = useApp();
  const { snapshot, selectedCountry, openDialog } = useSaveAdvisor();

  return (
    <button
      type="button"
      className={`v2-save-trigger ${snapshot ? "is-loaded" : ""}`}
      onClick={() => openDialog(snapshot ? "report" : "import")}
      aria-label={
        snapshot
          ? t("v2.save.topbarLoadedAria", "Active .v3 save: {tag}", {
              tag: selectedCountry?.tag || "",
            })
          : t("v2.save.importButton", "Import .v3 Save")
      }
      title={t("v2.save.dialogTitle", "Local .v3 Save Advisor")}
    >
      <LucideIcon name={snapshot ? "file-check-2" : "file-up"} size={15} />
      {snapshot ? <span className="v2-save-trigger-dot" aria-hidden="true" /> : null}
      <span className="v2-save-trigger-text">
        {snapshot && selectedCountry
          ? selectedCountry.tag
          : t("v2.save.topbarShort", "Save")}
      </span>
    </button>
  );
}
