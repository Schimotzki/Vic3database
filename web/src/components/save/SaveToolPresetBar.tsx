import React from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import { useSaveAdvisor } from "@/core/save-parser/save-store";
import "./save-advisor.css";

export interface SaveToolPresetBarProps {
  /** Short localized summary of what will be filled when a save is active */
  summaryText: string;
  /** Primary button label when applying the active save preset */
  applyLabel: string;
  /** Called when user clicks the one-click apply button */
  onApply: () => void;
  /** Optional extra inline controls (e.g. target state picker for Industry Planner) — never include <a> tags */
  extraControls?: React.ReactNode;
  /** Optional restore button when user has applied a save preset and wants to revert to static mode */
  canRestoreStatic?: boolean;
  onRestoreStatic?: () => void;
  /** Optional feedback message rendered below the bar after applying */
  feedback?: string;
  /** Optional secondary warning/guidance note (amber accent) */
  warningNote?: string;
  /** Optional collapsible details node (e.g. excluded Mod buildings list) */
  detailsNode?: React.ReactNode;
}

/**
 * Lightweight, uniform "Import from current save" bar embedded into tool pages.
 * Quiet single-row hairline when idle (DESIGN.md Layer 3); accented when a save is active.
 * Strictly avoids <a> links inside tool control areas.
 */
export function SaveToolPresetBar({
  summaryText,
  applyLabel,
  onApply,
  extraControls,
  canRestoreStatic,
  onRestoreStatic,
  feedback,
  warningNote,
  detailsNode,
}: SaveToolPresetBarProps) {
  const { t } = useApp();
  const { snapshot, selectedCountry, openDialog } = useSaveAdvisor();

  if (!snapshot || !selectedCountry) {
    return (
      <div className="v2-save-tool-bar">
        <div className="v2-save-tool-bar-left">
          <LucideIcon name="file-up" size={15} />
          <span className="v2-save-tool-bar-title">
            {t("v2.save.toolEmptyTitle", "In-Game Save Advisor Mode")}
          </span>
          <span className="v2-save-tool-bar-sub">
            {t(
              "v2.save.toolEmptyDesc",
              "Load a local .v3 save to prefill this tool with your campaign's states, technologies, companies, and buildings.",
            )}
          </span>
        </div>
        <div className="v2-save-tool-bar-actions">
          <button
            type="button"
            className="v2-btn is-sm"
            onClick={() => openDialog("import")}
          >
            <LucideIcon name="upload" size={13} />
            <span>{t("v2.save.importButton", "Import .v3 Save")}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="v2-save-tool-bar is-active">
      <div className="v2-save-tool-bar-left">
        <span className="v2-save-tag-badge">{selectedCountry.tag}</span>
        <div>
          <div className="v2-save-tool-bar-title tnum">
            {t("v2.save.toolReadyTitle", "Active Save: {tag} ({date})", {
              tag: selectedCountry.tag,
              date: snapshot.date,
            })}
          </div>
          <div className="v2-save-tool-bar-sub">{summaryText}</div>
        </div>
      </div>

      <div className="v2-save-tool-bar-actions">
        {extraControls}
        <button type="button" className="v2-btn is-primary" onClick={onApply}>
          <LucideIcon name="download" size={14} />
          <span>{applyLabel}</span>
        </button>
        {canRestoreStatic && onRestoreStatic ? (
          <button type="button" className="v2-btn" onClick={onRestoreStatic}>
            <LucideIcon name="rotate-ccw" size={14} />
            <span>{t("v2.save.restoreStatic", "Restore Static")}</span>
          </button>
        ) : null}
      </div>

      {feedback || warningNote ? (
        <div className="v2-save-tool-feedback">
          {feedback ? <span>{feedback}</span> : null}
          {warningNote ? <span className="v2-save-tool-warning">{warningNote}</span> : null}
        </div>
      ) : null}

      {detailsNode}
    </div>
  );
}
