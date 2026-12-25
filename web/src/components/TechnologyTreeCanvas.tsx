import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LucideIcon } from "@/components/LucideIcon";
import { TechnologyTooltipBody } from "@/components/TechnologyTooltipBody";
import {
  getCountryDisplayName,
  type CountryEngineContext,
} from "@/core/domain/country-engine";
import {
  TECH_NODE_HEIGHT,
  TECH_NODE_WIDTH,
  getTechCountryResearchStatus,
  getTechnologyEraLabel,
  resolveTechnologyIconUrl,
  type TechLineageGraph,
  type TechnologyGraphEdge,
  type TechnologyGraphLayout,
  type TechnologyTreeOrientation,
  type TechnologyViewMode,
} from "@/core/domain/technology-engine";
import { entityText, formatNumber, type I18nRuntime, tLocale } from "@/core/i18n";
import { normalizeModChange } from "@/core/site-manifest";
import type {
  CountryRecord,
  Locale,
  SiteId,
  SiteManifest,
  TechnologyEraRecord,
  TechnologyRecord,
} from "@/core/types";

export interface TreeViewportTransform {
  x: number;
  y: number;
  scale: number;
  fitted: boolean;
  smooth?: boolean;
}

export interface SortedTreeEdge {
  edge: TechnologyGraphEdge;
  tier:
    | "direct-prereq"
    | "direct-unlock"
    | "indirect-prereq"
    | "indirect-unlock"
    | "normal"
    | "dimmed";
  priority: number;
}

export interface EraGroupedTechList {
  era: TechnologyEraRecord;
  items: TechnologyRecord[];
}

export interface TechnologyTreeCanvasProps {
  viewportRef: React.RefObject<HTMLDivElement | null>;
  countryPickerRef: React.RefObject<HTMLDivElement | null>;
  viewportState: TreeViewportTransform;
  isDragging: boolean;
  treeOrientation: TechnologyTreeOrientation;
  treeDrawerOpen: boolean;
  graphLayout: TechnologyGraphLayout;
  sortedEdgesForRender: readonly SortedTreeEdge[];
  focusLineage: TechLineageGraph | null;
  effectiveFocusKey: string;
  activeTech: TechnologyRecord | null;
  hasActiveSearchOrFilter: boolean;
  filteredKeySet: ReadonlySet<string>;
  eraGroupedList: readonly EraGroupedTechList[];
  eras: readonly TechnologyEraRecord[];
  techByKey: ReadonlyMap<string, TechnologyRecord>;
  startingCountriesSorted: readonly CountryRecord[];
  pickerCountries: readonly CountryRecord[];
  selectedOverlayCountry: CountryRecord | null;
  countryOverlayTag: string;
  countryOwnedTechSet: ReadonlySet<string> | null;
  countryPickerOpen: boolean;
  countrySearch: string;
  countryNameCtx: Pick<
    CountryEngineContext,
    "byTag" | "byStateRegion" | "byGeographicRegion" | "byLaw" | "i18n"
  >;
  locale: Locale;
  isEn: boolean;
  siteId: SiteId;
  manifest: SiteManifest;
  i18n: I18nRuntime;
  t: (key: string, fallback: string) => string;
  buildHref: (path: string, opts?: { query?: Record<string, string> }) => string;
  techDetailRoute: (
    techKey: string,
    modeOverride?: TechnologyViewMode,
  ) => { path: string; query?: Record<string, string> };
  onSpaLinkClick: (
    e: React.MouseEvent<HTMLAnchorElement>,
    path: string,
    query?: Record<string, string>,
  ) => void;
  onFitAll: () => void;
  onCenterSelected: (techKey: string) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onSwitchOrientation: (next: TechnologyTreeOrientation) => void;
  onToggleCountryPicker: () => void;
  onSelectCountryOverlay: (tag: string) => void;
  onCountrySearchChange: (val: string) => void;
  onClearFocusDimming: () => void;
  onToggleDrawer: () => void;
  onCanvasPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onCanvasPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onCanvasPointerEnd: () => void;
  onScheduleHoverFocus: (techKey: string) => void;
  onClearHoverFocus: () => void;
  onNodeClick: (
    e: React.MouseEvent<HTMLAnchorElement>,
    path: string,
    query?: Record<string, string>,
  ) => void;
}

interface HoveredTooltipState {
  tech: TechnologyRecord;
  anchorRect: { left: number; right: number; top: number; bottom: number };
}

const NODE_TOOLTIP_DELAY_MS = 350;

export function TechnologyTreeCanvas({
  viewportRef,
  countryPickerRef,
  viewportState,
  isDragging,
  treeOrientation,
  treeDrawerOpen,
  graphLayout,
  sortedEdgesForRender,
  focusLineage,
  effectiveFocusKey,
  activeTech,
  hasActiveSearchOrFilter,
  filteredKeySet,
  eraGroupedList,
  eras,
  techByKey,
  startingCountriesSorted,
  pickerCountries,
  selectedOverlayCountry,
  countryOverlayTag,
  countryOwnedTechSet,
  countryPickerOpen,
  countrySearch,
  countryNameCtx,
  locale,
  isEn: _isEn,
  siteId,
  manifest,
  i18n,
  t,
  buildHref,
  techDetailRoute,
  onSpaLinkClick,
  onFitAll,
  onCenterSelected,
  onZoomIn,
  onZoomOut,
  onSwitchOrientation,
  onToggleCountryPicker,
  onSelectCountryOverlay,
  onCountrySearchChange,
  onClearFocusDimming,
  onToggleDrawer,
  onCanvasPointerDown,
  onCanvasPointerMove,
  onCanvasPointerEnd,
  onScheduleHoverFocus,
  onClearHoverFocus,
  onNodeClick,
}: TechnologyTreeCanvasProps) {
  // Single shared delayed rich tooltip portal for all tree nodes (350ms delay, zero per-node overhead)
  const tooltipTimerRef = useRef<number | null>(null);
  const tooltipCardRef = useRef<HTMLDivElement | null>(null);
  const [tooltipState, setTooltipState] = useState<HoveredTooltipState | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  const hideNodeTooltip = useCallback(() => {
    if (tooltipTimerRef.current !== null) {
      window.clearTimeout(tooltipTimerRef.current);
      tooltipTimerRef.current = null;
    }
    setTooltipState(null);
  }, []);

  const computeTooltipPosition = useCallback(
    (
      anchor: { left: number; right: number; top: number; bottom: number },
      cardWidth = 340,
      cardHeight = 240,
    ) => {
      const margin = 12;
      const gap = 10;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      // Prefer right side of the card; flip to left if clipped on the right
      let left = anchor.right + gap;
      if (left + cardWidth > vw - margin) {
        left = anchor.left - cardWidth - gap;
      }
      left = Math.max(margin, Math.min(vw - cardWidth - margin, left));

      // Align vertically near top of node and clamp inside viewport
      let top = anchor.top - 6;
      if (top + cardHeight > vh - margin) {
        top = vh - cardHeight - margin;
      }
      top = Math.max(margin, top);
      return { left: Math.round(left), top: Math.round(top) };
    },
    [],
  );

  const scheduleNodeTooltip = useCallback(
    (tech: TechnologyRecord, el: HTMLElement) => {
      if (isDragging || countryPickerOpen) return;
      if (tooltipTimerRef.current !== null) {
        window.clearTimeout(tooltipTimerRef.current);
      }
      tooltipTimerRef.current = window.setTimeout(() => {
        if (!el.isConnected) return;
        const rect = el.getBoundingClientRect();
        const anchorRect = {
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
        };
        setTooltipPos(computeTooltipPosition(anchorRect));
        setTooltipState({ tech, anchorRect });
      }, NODE_TOOLTIP_DELAY_MS);
    },
    [isDragging, countryPickerOpen, computeTooltipPosition],
  );

  // Refine tooltip coordinates after portal renders with exact measured size
  useLayoutEffect(() => {
    if (!tooltipState || !tooltipCardRef.current) return;
    const measured = tooltipCardRef.current.getBoundingClientRect();
    if (measured.width > 0 && measured.height > 0) {
      setTooltipPos(
        computeTooltipPosition(tooltipState.anchorRect, measured.width, measured.height),
      );
    }
  }, [tooltipState, computeTooltipPosition]);

  // Immediately dismiss rich tooltip on drag, zoom, country popover, or Esc
  useEffect(() => {
    if (isDragging || countryPickerOpen) {
      hideNodeTooltip();
    }
  }, [isDragging, countryPickerOpen, hideNodeTooltip]);

  useEffect(() => {
    hideNodeTooltip();
  }, [viewportState.scale, treeOrientation, hideNodeTooltip]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") hideNodeTooltip();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      hideNodeTooltip();
    };
  }, [hideNodeTooltip]);

  return (
    <section className="v2-card v2-tech-canvas-card">
      {/* Solid Professional Canvas Controls Bar (Zero Blur, Single-Row at 1440px) */}
      <div className="v2-tech-canvas-controls">
        <div className="v2-tech-canvas-ctrl-group">
          <button
            type="button"
            className="v2-tech-canvas-btn"
            title={t("board.technology.fitView", "Fit all technologies")}
            aria-label={t("board.technology.fitView", "Fit all technologies")}
            onClick={onFitAll}
          >
            <LucideIcon name="maximize" size={14} />
            <span>{tLocale(locale, "v2.ui.368e4b51", "Fit")}</span>
          </button>
          {activeTech && graphLayout.nodes.has(activeTech.key) ? (
            <button
              type="button"
              className="v2-tech-canvas-btn"
              title={tLocale(locale, "v2.ui.730d5560", "Center on selected")}
              aria-label={tLocale(locale, "v2.ui.730d5560", "Center on selected")}
              onClick={() => onCenterSelected(activeTech.key)}
            >
              <LucideIcon name="crosshair" size={14} />
            </button>
          ) : null}
          <button
            type="button"
            className="v2-tech-canvas-btn"
            title={t("board.technology.zoomOut", "Zoom out")}
            aria-label={t("board.technology.zoomOut", "Zoom out")}
            onClick={onZoomOut}
          >
            <LucideIcon name="zoom-out" size={14} />
          </button>
          <output className="v2-tech-zoom-readout tnum" aria-live="polite">
            {Math.round(viewportState.scale * 100)}%
          </output>
          <button
            type="button"
            className="v2-tech-canvas-btn"
            title={t("board.technology.zoomIn", "Zoom in")}
            aria-label={t("board.technology.zoomIn", "Zoom in")}
            onClick={onZoomIn}
          >
            <LucideIcon name="zoom-in" size={14} />
          </button>

          <span className="v2-tech-ctrl-divider" aria-hidden="true" />

          {/* Orientation Switcher: Horizontal (Default) vs Vertical (Classic) */}
          <button
            type="button"
            className={`v2-tech-canvas-btn ${treeOrientation === "horizontal" ? "is-active" : ""}`}
            aria-pressed={treeOrientation === "horizontal"}
            title={tLocale(locale, "v2.ui.fe45c79e", "Horizontal layout (Left to Right)")}
            onClick={() => onSwitchOrientation("horizontal")}
          >
            <LucideIcon name="columns-3" size={14} />
            <span>{tLocale(locale, "v2.ui.56dde3e0", "Horizontal")}</span>
          </button>
          <button
            type="button"
            className={`v2-tech-canvas-btn ${treeOrientation === "vertical" ? "is-active" : ""}`}
            aria-pressed={treeOrientation === "vertical"}
            title={tLocale(locale, "v2.ui.5f5ccb7f", "Vertical layout (Classic Top-Down)")}
            onClick={() => onSwitchOrientation("vertical")}
          >
            <LucideIcon name="rows-3" size={14} />
            <span>{tLocale(locale, "v2.ui.759b2272", "Vertical")}</span>
          </button>
        </div>

        <div className="v2-tech-canvas-ctrl-group">
          {/* 1836 Starting Country Research Status Overlay Picker */}
          {startingCountriesSorted.length > 0 ? (
            <div ref={countryPickerRef} className="v2-tech-country-picker">
              <button
                type="button"
                className={`v2-tech-canvas-btn ${selectedOverlayCountry ? "is-active" : ""}`}
                aria-expanded={countryPickerOpen}
                title={tLocale(locale, "v2.ui.5e265c9e", "Highlight 1836 starting country tech state")}
                onClick={onToggleCountryPicker}
              >
                <LucideIcon name="flag" size={14} />
                <span>
                  {selectedOverlayCountry
                    ? `${selectedOverlayCountry.tag} ${getCountryDisplayName(selectedOverlayCountry, countryNameCtx).displayName}`
                    : tLocale(locale, "v2.ui.46a1edc1", "1836 Country")}
                </span>
                <LucideIcon name="chevron-down" size={13} />
              </button>
              {selectedOverlayCountry ? (
                <button
                  type="button"
                  className="v2-tech-canvas-btn"
                  aria-label={tLocale(locale, "v2.ui.2ea5d2b0", "Clear country overlay")}
                  title={tLocale(locale, "v2.ui.2ea5d2b0", "Clear country overlay")}
                  onClick={() => onSelectCountryOverlay("")}
                >
                  <LucideIcon name="x" size={13} />
                </button>
              ) : null}

              {countryPickerOpen ? (
                <div className="v2-tech-country-popover" role="listbox">
                  <div className="v2-tech-country-search-box">
                    <LucideIcon name="search" size={13} />
                    <input
                      type="search"
                      value={countrySearch}
                      placeholder={tLocale(locale, "v2.ui.03ce10d3", "Search TAG or country…")}
                      onChange={(e) => onCountrySearchChange(e.target.value)}
                      autoFocus
                    />
                  </div>
                  <div className="v2-tech-country-options">
                    {selectedOverlayCountry ? (
                      <button
                        type="button"
                        className="v2-tech-country-opt is-clear"
                        onClick={() => onSelectCountryOverlay("")}
                      >
                        {tLocale(locale, "v2.ui.d293512a", "None (Default Tree)")}
                      </button>
                    ) : null}
                    {pickerCountries.map((c) => {
                      const name = getCountryDisplayName(c, countryNameCtx).displayName;
                      const active = c.tag === countryOverlayTag;
                      return (
                        <button
                          key={c.tag}
                          type="button"
                          role="option"
                          aria-selected={active}
                          className={`v2-tech-country-opt ${active ? "is-active" : ""}`}
                          onClick={() => onSelectCountryOverlay(c.tag)}
                        >
                          <code className="v2-tech-country-tag">{c.tag}</code>
                          <span className="v2-tech-country-name">{name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {focusLineage ? (
            <>
              <span className="v2-tech-ctrl-divider" aria-hidden="true" />
              <button
                type="button"
                className="v2-tech-canvas-btn"
                title={tLocale(locale, "v2.ui.e2b93090", "Clear focus dimming (Esc)")}
                onClick={onClearFocusDimming}
              >
                <LucideIcon name="eye" size={14} />
                <span>{tLocale(locale, "v2.ui.c717c65e", "Show All")}</span>
              </button>
            </>
          ) : null}

          <button
            type="button"
            className="v2-tech-canvas-btn"
            aria-pressed={treeDrawerOpen}
            title={
              treeDrawerOpen
                ? tLocale(locale, "v2.ui.1052233c", "Hide detail panel")
                : tLocale(locale, "v2.ui.054058db", "Show detail panel")
            }
            onClick={onToggleDrawer}
          >
            <LucideIcon
              name={treeDrawerOpen ? "panel-right-close" : "panel-right-open"}
              size={14}
            />
            <span>{treeDrawerOpen ? (tLocale(locale, "v2.ui.718f6efe", "Hide")) : tLocale(locale, "ui.detail", "Details")}</span>
          </button>
        </div>
      </div>

      {/* Interactive Pan/Zoom Tree Canvas (Desktop) */}
      <div
        ref={viewportRef}
        className={`v2-tech-graph-viewport ${isDragging ? "is-dragging" : ""}`}
        onPointerDown={(e) => {
          hideNodeTooltip();
          onCanvasPointerDown(e);
        }}
        onPointerMove={onCanvasPointerMove}
        onPointerUp={onCanvasPointerEnd}
        onPointerCancel={onCanvasPointerEnd}
        onLostPointerCapture={onCanvasPointerEnd}
      >
        <div
          className={`v2-tech-graph-canvas ${viewportState.smooth ? "is-smooth" : ""} is-${treeOrientation}`}
          style={{
            width: `${graphLayout.width}px`,
            height: `${graphLayout.height}px`,
            transform: `translate(${viewportState.x}px, ${viewportState.y}px) scale(${viewportState.scale})`,
          }}
        >
          {/* Era Swimlanes */}
          <div className="v2-tech-era-lanes" aria-hidden="true">
            {graphLayout.eraLanes.map((lane, idx) => (
              <div
                key={lane.era.key}
                className={`v2-tech-era-lane is-${lane.orientation} ${idx % 2 === 1 ? "is-alt" : ""}`}
                style={{
                  left: `${lane.left}px`,
                  top: `${lane.top}px`,
                  width: `${lane.width}px`,
                  height: `${lane.height}px`,
                }}
              >
                <div className="v2-tech-era-lane-header">
                  <strong>{getTechnologyEraLabel(lane.era.key, eras, i18n)}</strong>
                  {lane.era.cost ? (
                    <span className="v2-tech-era-lane-cost tnum">
                      {formatNumber(lane.era.cost, locale, 0)}{" "}
                      {tLocale(locale, "v2.ui.49f86f1f", "Innov.")}
                    </span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          {/* Orthogonal SmoothStep SVG Edges (layered: dimmed -> normal -> indirect -> direct) */}
          <svg
            className="v2-tech-graph-edges"
            width={graphLayout.width}
            height={graphLayout.height}
            aria-hidden="true"
          >
            <defs>
              <marker
                id="v2-tech-arrow-prereq"
                viewBox="0 0 8 8"
                refX="7"
                refY="4"
                markerWidth="6.5"
                markerHeight="6.5"
                markerUnits="userSpaceOnUse"
                orient="auto"
              >
                <path d="M1 1.2 L7 4 L1 6.8 Z" fill="var(--v2-pdx-c7)" />
              </marker>
              <marker
                id="v2-tech-arrow-prereq-soft"
                viewBox="0 0 8 8"
                refX="7"
                refY="4"
                markerWidth="5.5"
                markerHeight="5.5"
                markerUnits="userSpaceOnUse"
                orient="auto"
              >
                <path
                  d="M1 1.4 L7 4 L1 6.6 Z"
                  fill="color-mix(in srgb, var(--v2-pdx-c7) 75%, #d8e9f5)"
                  opacity="0.82"
                />
              </marker>
              <marker
                id="v2-tech-arrow-unlock"
                viewBox="0 0 8 8"
                refX="7"
                refY="4"
                markerWidth="6.5"
                markerHeight="6.5"
                markerUnits="userSpaceOnUse"
                orient="auto"
              >
                <path d="M1 1.2 L7 4 L1 6.8 Z" fill="var(--vic-accent)" />
              </marker>
              <marker
                id="v2-tech-arrow-unlock-soft"
                viewBox="0 0 8 8"
                refX="7"
                refY="4"
                markerWidth="5.5"
                markerHeight="5.5"
                markerUnits="userSpaceOnUse"
                orient="auto"
              >
                <path
                  d="M1 1.4 L7 4 L1 6.6 Z"
                  fill="color-mix(in srgb, var(--vic-accent) 76%, #f0e3c4)"
                  opacity="0.82"
                />
              </marker>
            </defs>
            {sortedEdgesForRender.map(({ edge, tier }) => {
              const markerEnd =
                tier === "direct-prereq"
                  ? "url(#v2-tech-arrow-prereq)"
                  : tier === "indirect-prereq"
                    ? "url(#v2-tech-arrow-prereq-soft)"
                    : tier === "direct-unlock"
                      ? "url(#v2-tech-arrow-unlock)"
                      : tier === "indirect-unlock"
                        ? "url(#v2-tech-arrow-unlock-soft)"
                        : undefined;
              return (
                <path
                  key={edge.id}
                  d={edge.path}
                  className={`v2-tech-edge-path is-${tier}`}
                  markerEnd={markerEnd}
                />
              );
            })}
          </svg>

          {/* Horizontal Compact Technology Cards */}
          {graphLayout.orderedNodes.map((node) => {
            const tech = node.technology;
            const isSelected = activeTech?.key === tech.key;
            const isFocused = effectiveFocusKey === tech.key;
            const isDirectPrereq = Boolean(focusLineage?.directPrereqKeys.has(tech.key));
            const isIndirectPrereq = Boolean(focusLineage?.indirectPrereqKeys.has(tech.key));
            const isDirectUnlock = Boolean(focusLineage?.directUnlockKeys.has(tech.key));
            const isIndirectUnlock = Boolean(focusLineage?.indirectUnlockKeys.has(tech.key));
            const isInFocusChain =
              isFocused ||
              isDirectPrereq ||
              isIndirectPrereq ||
              isDirectUnlock ||
              isIndirectUnlock;

            const isSearchMatch = hasActiveSearchOrFilter && filteredKeySet.has(tech.key);
            const dimmed =
              (Boolean(focusLineage) && !isInFocusChain) ||
              (!focusLineage && hasActiveSearchOrFilter && !isSearchMatch);

            const countryStatus = countryOwnedTechSet
              ? getTechCountryResearchStatus(tech, countryOwnedTechSet)
              : null;

            const modChange = normalizeModChange(tech, manifest.id);
            const label = entityText(i18n, tech, "name", tech.key);
            const next = techDetailRoute(tech.key, "tree");

            const roleClass = isFocused
              ? "is-selected"
              : isDirectPrereq
                ? "is-direct-prereq"
                : isIndirectPrereq
                  ? "is-indirect-prereq"
                  : isDirectUnlock
                    ? "is-direct-unlock"
                    : isIndirectUnlock
                      ? "is-indirect-unlock"
                      : "";

            const countryClass = countryStatus ? `is-country-${countryStatus}` : "";

            return (
              <a
                key={tech.key}
                href={buildHref(next.path, next.query ? { query: next.query } : undefined)}
                onMouseEnter={(e) => {
                  onScheduleHoverFocus(tech.key);
                  scheduleNodeTooltip(tech, e.currentTarget);
                }}
                onMouseLeave={() => {
                  onClearHoverFocus();
                  hideNodeTooltip();
                }}
                onClick={(e) => {
                  hideNodeTooltip();
                  onNodeClick(e, next.path, next.query);
                }}
                className={`v2-tech-node ${roleClass} ${isSelected ? "is-route-selected" : ""} ${
                  isSearchMatch ? "is-search-match" : ""
                } ${countryClass} ${dimmed ? "is-dimmed" : ""}`}
                aria-current={isSelected ? "page" : undefined}
                aria-label={label}
                style={{
                  left: `${node.x}px`,
                  top: `${node.y}px`,
                  width: `${TECH_NODE_WIDTH}px`,
                  height: `${TECH_NODE_HEIGHT}px`,
                }}
              >
                <span className="v2-tech-node-icon-wrap">
                  <img
                    className="v2-tech-node-icon"
                    src={resolveTechnologyIconUrl(tech.icon, tech.key, siteId)}
                    alt=""
                    onError={(e) => {
                      e.currentTarget.style.visibility = "hidden";
                    }}
                  />
                </span>
                <span className="v2-tech-node-body">
                  <span className="v2-tech-node-name">{label}</span>
                </span>

                {modChange ? (
                  <span className="v2-tech-node-badge">{modChange.source}</span>
                ) : null}
                {countryStatus === "researched" ? (
                  <span
                    className="v2-tech-node-status-mark is-researched"
                    aria-label={tLocale(locale, "v2.ui.e96aea86", "Researched at 1836 start")}
                  >
                    <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
                      <path
                        d="M2.2 6.3 4.8 8.9 9.8 3.3"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                ) : countryStatus === "available" ? (
                  <span
                    className="v2-tech-node-status-mark is-available"
                    aria-label={tLocale(locale, "v2.ui.12757fc2", "Directly researchable")}
                  />
                ) : null}
              </a>
            );
          })}
        </div>
      </div>

      {/* Bottom-Left Compact Dual-Dimension Legend Pill */}
      <div className="v2-tech-canvas-legend" aria-label={tLocale(locale, "v2.ui.e6471f79", "Tree Legend")}>
        <span className="v2-tech-legend-inline">
          {selectedOverlayCountry ? (
            <>
              <span className="v2-tech-legend-dot">
                <span className="v2-tech-legend-swatch is-researched" />
                <span className="v2-muted">{tLocale(locale, "v2.ui.140a3d2b", "Owned")}</span>
              </span>
              <span className="v2-tech-legend-dot">
                <span className="v2-tech-legend-swatch is-available" />
                <span className="v2-muted">{tLocale(locale, "v2.ui.3035c36d", "Ready")}</span>
              </span>
              <span className="v2-tech-legend-dot">
                <span className="v2-tech-legend-swatch is-locked" />
                <span className="v2-muted">{tLocale(locale, "v2.ui.db3e9a90", "Locked")}</span>
              </span>
              <span className="v2-tech-ctrl-divider" aria-hidden="true" />
            </>
          ) : null}
          <span className="v2-tech-legend-dot">
            <span className="v2-tech-legend-swatch is-current" />
            <span className="v2-muted">{tLocale(locale, "v2.ui.0bcb8dac", "Current")}</span>
          </span>
          <span className="v2-tech-legend-dot">
            <span className="v2-tech-legend-swatch is-prereq" />
            <span className="v2-muted">{tLocale(locale, "v2.ui.0e1b1291", "Prereq")}</span>
          </span>
          <span className="v2-tech-legend-dot">
            <span className="v2-tech-legend-swatch is-unlock" />
            <span className="v2-muted">{tLocale(locale, "v2.ui.d6688062", "Unlocks")}</span>
          </span>
        </span>
      </div>

      {/* Mobile Fallback Era Accordion for Tree View (<= 900px) */}
      <div className="v2-tech-tree-mobile-list">
        {eraGroupedList.length === 0 ? (
          <p className="v2-muted" style={{ padding: 10, margin: 0, fontSize: "var(--text-sm)" }}>
            {t("board.technology.empty", "No matching technologies.")}
          </p>
        ) : (
          eraGroupedList.map(({ era, items }) => (
            <details key={era.key} className="v2-tech-era-details" open>
              <summary className="v2-tech-era-summary">
                <span>{getTechnologyEraLabel(era.key, eras, i18n)}</span>
                <span className="v2-tech-era-summary-meta tnum">
                  {era.cost ? (
                    <>
                      <span>{formatNumber(era.cost, locale, 0)}</span>
                      <span aria-hidden="true">·</span>
                    </>
                  ) : null}
                  <span>{items.length}</span>
                </span>
              </summary>
              <div className="v2-tech-era-body">
                {items.map((tech) => {
                  const selected = activeTech?.key === tech.key;
                  const modChange = normalizeModChange(tech, manifest.id);
                  const next = techDetailRoute(tech.key, "tree");
                  return (
                    <a
                      key={tech.key}
                      href={buildHref(next.path, next.query ? { query: next.query } : undefined)}
                      onClick={(e) => onSpaLinkClick(e, next.path, next.query)}
                      className={`v2-tech-list-row ${selected ? "is-active" : ""}`}
                    >
                      <img
                        className="v2-tech-list-icon"
                        src={resolveTechnologyIconUrl(tech.icon, tech.key, siteId)}
                        alt=""
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.style.visibility = "hidden";
                        }}
                      />
                      <span className="v2-tech-list-copy">
                        <span className="v2-tech-list-name">
                          {entityText(i18n, tech, "name", tech.key)}
                        </span>
                      </span>
                      {modChange ? (
                        <span className="v2-tech-list-badges">
                          <span className="v2-tech-mini-badge is-mod">{modChange.source}</span>
                        </span>
                      ) : null}
                    </a>
                  );
                })}
              </div>
            </details>
          ))
        )}
      </div>

      {/* Delayed Rich Hover Preview Card Portal (350ms, non-blocking, auto-dismissed on drag/zoom) */}
      {tooltipState && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={tooltipCardRef}
              className="v2-tooltip-card v2-tech-tree-hover-card"
              role="tooltip"
              style={{
                top: `${tooltipPos.top}px`,
                left: `${tooltipPos.left}px`,
                pointerEvents: "none",
              }}
            >
              <div className="v2-tooltip-title">
                {entityText(i18n, tooltipState.tech, "name", tooltipState.tech.key)}
              </div>
              <div className="v2-tooltip-body">
                <TechnologyTooltipBody
                  tech={tooltipState.tech}
                  fallbackKey={tooltipState.tech.key}
                  eras={eras}
                  techByKey={techByKey}
                  i18n={i18n}
                  siteId={manifest.id}
                />
              </div>
            </div>,
            document.body,
          )
        : null}
    </section>
  );
}
