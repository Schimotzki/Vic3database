import React from "react";
import { NestedTooltip } from "./NestedTooltip";

export type EntityColorGroup = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

export interface EntityPillProps {
  label: string;
  colorGroup: EntityColorGroup;
  iconSrc?: string;
  iconFallbackSrc?: string;
  tagPrefix?: string;
  href?: string;
  onClick?: (event: React.MouseEvent) => void;
  /** Set to false inside calculator/tool parameter zones to strictly forbid navigation links */
  interactive?: boolean;
  tooltipTitle?: string;
  tooltipContent?: React.ReactNode;
  className?: string;
}

/**
 * Frozen Entity Pill component (docs/DESIGN_LANGUAGE.md).
 * Strictly enforces 26px height, pixel-accurate CJK vertical centering,
 * 19px-height borderless native icons, and 11-color semantic palette.
 */
export function EntityPill({
  label,
  colorGroup,
  iconSrc,
  iconFallbackSrc,
  tagPrefix,
  href,
  onClick,
  interactive = true,
  tooltipTitle,
  tooltipContent,
  className = "",
}: EntityPillProps) {
  const inner = (
    <>
      {tagPrefix ? (
        <span
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: "12px",
            letterSpacing: "0.04em",
            opacity: 0.85,
          }}
        >
          {tagPrefix}
        </span>
      ) : null}
      {iconSrc ? (
        <img
          src={iconSrc}
          alt=""
          loading="lazy"
          onError={(e) => {
            const img = e.currentTarget;
            if (iconFallbackSrc && img.dataset.fallbackTried !== "1") {
              img.dataset.fallbackTried = "1";
              img.src = iconFallbackSrc;
              return;
            }
            if (img.dataset.webpFallbackTried !== "1" && /\.webp(?:[?#]|$)/i.test(img.src)) {
              img.dataset.webpFallbackTried = "1";
              img.src = img.src.replace(/\.webp(\?.*)?$/i, ".png$1");
              return;
            }
            img.style.display = "none";
          }}
        />
      ) : null}
      <span>{label}</span>
    </>
  );

  let pillNode: React.ReactNode;
  if (interactive && (href || onClick)) {
    pillNode = (
      <a
        className={`pdx-pill pdx-pill-link ${className}`.trim()}
        data-color-group={colorGroup}
        href={href || "#"}
        onClick={(e) => {
          if (href && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)) {
            return;
          }
          if (onClick) {
            e.preventDefault();
            onClick(e);
          }
        }}
      >
        {inner}
      </a>
    );
  } else {
    pillNode = (
      <span
        className={`pdx-pill ${className}`.trim()}
        data-color-group={colorGroup}
      >
        {inner}
      </span>
    );
  }

  if (tooltipContent) {
    return (
      <NestedTooltip title={tooltipTitle || label} content={tooltipContent}>
        {pillNode}
      </NestedTooltip>
    );
  }

  return <>{pillNode}</>;
}
