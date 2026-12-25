import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";

export interface WideDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: string;
  thumbSrc?: string;
  badges?: string[];
  /** Maximum dialog width in px (default 960) */
  maxWidth?: number;
  /** Optional extra action buttons placed on the right before the Close button */
  headerActions?: React.ReactNode;
  bodyClassName?: string;
  bodyRef?: React.Ref<HTMLDivElement>;
  children: React.ReactNode;
}

/**
 * Shared wide-view inspection modal (DESIGN.md dark-gold hairline surface).
 * Used across compact/inline PDX script cards, full raw scripts, wide calculator tables,
 * and multi-column overview panels without altering underlying page layouts.
 */
export function WideDialog({
  open,
  onClose,
  title,
  subtitle,
  icon = "maximize-2",
  thumbSrc,
  badges,
  maxWidth = 960,
  headerActions,
  bodyClassName = "",
  bodyRef,
  children,
}: WideDialogProps) {
  const { t } = useApp();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="v2-wide-dialog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="v2-wide-dialog-shell"
        style={{ width: `min(94vw, ${maxWidth}px)` }}
      >
        <header className="v2-wide-dialog-header">
          <div className="v2-wide-dialog-title-wrap">
            {thumbSrc ? (
              <img
                className="v2-wide-dialog-thumb"
                src={thumbSrc}
                alt=""
                onError={(e) => {
                  const img = e.currentTarget;
                  if (img.dataset.fb !== "1" && /\.webp(?:[?#]|$)/i.test(img.src)) {
                    img.dataset.fb = "1";
                    img.src = img.src.replace(/\.webp(\?.*)?$/i, ".png$1");
                    return;
                  }
                  img.style.display = "none";
                }}
              />
            ) : (
              <LucideIcon name={icon} size={17} />
            )}
            <div className="v2-wide-dialog-heading">
              <strong className="v2-wide-dialog-title">{title}</strong>
              {subtitle ? (
                <span className="v2-wide-dialog-subtitle">{subtitle}</span>
              ) : null}
            </div>
            {badges && badges.length > 0
              ? badges.map((b) => (
                  <span key={b} className="v2-tag tnum">
                    {b}
                  </span>
                ))
              : null}
          </div>

          <div className="v2-wide-dialog-actions">
            {headerActions}
            <button
              type="button"
              className="v2-icon-btn"
              title={t("ui.close", "Close")}
              aria-label={t("ui.close", "Close")}
              onClick={onClose}
            >
              <LucideIcon name="x" size={16} />
            </button>
          </div>
        </header>

        <div
          className={`v2-wide-dialog-body ${bodyClassName}`.trim()}
          ref={bodyRef}
        >
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
