import { useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { StateTraitDetailBlock } from "@/components/StateTraitTooltipBody";
import {
  getStateTraitRecords,
  type MultiStateAggregate,
} from "@/core/domain/region-resource-engine";
import {
  traitMatchesCriteria,
  type TraitFilterSelection,
} from "@/core/domain/state-trait-engine";
import { entityText, formatNumber, type I18nRuntime, tLocale } from "@/core/i18n";
import {
  buildingIconUrlByKey,
  getResourceDisplayName,
  stateTraitIconUrl,
} from "@/core/map/map-layers";
import type {
  Locale,
  SiteId,
  StateRegionRecord,
  StateTraitRecord,
  TechnologyRecord,
} from "@/core/types";

export interface RegionSelectionPanelProps {
  isEn: boolean;
  locale: Locale;
  siteId: SiteId;
  i18n: I18nRuntime;
  t: (key: string, fallback?: string) => string;
  selectedStateRecords: readonly StateRegionRecord[];
  selectionAggregate: MultiStateAggregate;
  selectionVanillaDeltaByResource: ReadonlyMap<string, number>;
  hasVanillaBaseline: boolean;
  showVanillaDelta: boolean;
  buildingsByKey: ReadonlyMap<string, { key: string; loc?: Record<string, string | undefined> }>;
  technologiesByKey: ReadonlyMap<string, TechnologyRecord>;
  traitRecordByKey: ReadonlyMap<string, StateTraitRecord>;
  statesByTraitKey: ReadonlyMap<string, StateRegionRecord[]>;
  selectedTraitFilters: readonly string[];
  activeTraitSelection: TraitFilterSelection;
  hasTraitHighlightActive: boolean;
  plannerToast: string;
  selectedExcelFeedback: boolean;
  onClearSelection: () => void;
  onRemoveState: (stateKey: string) => void;
  onOpenStateDetail: (stateKey: string) => void;
  onFocusTraitFromPill: (traitKey: string) => void;
  onExportSelectedExcel: () => void;
  onImportToPlanner: () => void;
}

export function RegionSelectionPanel({
  isEn: _isEn,
  locale,
  siteId,
  i18n,
  t,
  selectedStateRecords,
  selectionAggregate,
  selectionVanillaDeltaByResource,
  hasVanillaBaseline,
  showVanillaDelta,
  buildingsByKey,
  technologiesByKey,
  traitRecordByKey,
  statesByTraitKey,
  selectedTraitFilters,
  activeTraitSelection,
  hasTraitHighlightActive,
  plannerToast,
  selectedExcelFeedback,
  onClearSelection,
  onRemoveState,
  onOpenStateDetail,
  onFocusTraitFromPill,
  onExportSelectedExcel,
  onImportToPlanner,
}: RegionSelectionPanelProps) {
  const [showAllSelectedChips, setShowAllSelectedChips] = useState(false);
  const CHIP_COLLAPSE_LIMIT = 24;
  const visibleSelectedChips =
    showAllSelectedChips || selectedStateRecords.length <= CHIP_COLLAPSE_LIMIT
      ? selectedStateRecords
      : selectedStateRecords.slice(0, CHIP_COLLAPSE_LIMIT);
  const hiddenChipCount = selectedStateRecords.length - visibleSelectedChips.length;

  return (
    <aside className="v2-selection-panel" aria-label={tLocale(locale, "v2.ui.1909fe72", "Selected States Summary")}>
      <div className="v2-selection-head">
        <strong style={{ fontSize: "var(--text-base)" }}>
          {tLocale(locale, "v2.ui.df034124", "Selected States ({v0})", { v0: selectionAggregate.stateCount })}
        </strong>
        <button type="button" className="v2-btn is-sm" onClick={onClearSelection}>
          <LucideIcon name="x" size={13} />
          <span>{tLocale(locale, "board.prestige.clearSearch", "Clear")}</span>
        </button>
      </div>

      <div className="v2-selection-states">
        {visibleSelectedChips.map((st) => (
          <span key={st.key} className="v2-selection-state-chip">
            <button
              type="button"
              style={{ color: "inherit", fontWeight: 700 }}
              onClick={() => onOpenStateDetail(st.key)}
              title={tLocale(locale, "v2.ui.112fddd0", "Open state details")}
            >
              {entityText(i18n, st, "name", st.key)}
            </button>
            <button
              type="button"
              aria-label={tLocale(locale, "v2.ui.0d851419", "Remove {v0}", { v0: st.key })}
              onClick={() => onRemoveState(st.key)}
            >
              <LucideIcon name="x" size={12} />
            </button>
          </span>
        ))}
        {hiddenChipCount > 0 ? (
          <button
            type="button"
            className="v2-selection-state-chip"
            style={{ cursor: "pointer", color: "var(--vic-num-accent)", fontWeight: 700 }}
            onClick={() => setShowAllSelectedChips(true)}
          >
            +{hiddenChipCount} {tLocale(locale, "v2.ui.4408ff22", "more")}
          </button>
        ) : showAllSelectedChips && selectedStateRecords.length > CHIP_COLLAPSE_LIMIT ? (
          <button
            type="button"
            className="v2-selection-state-chip"
            style={{ cursor: "pointer" }}
            onClick={() => setShowAllSelectedChips(false)}
          >
            {tLocale(locale, "board.stateStatistics.collapseSelected", "Collapse")}
          </button>
        ) : null}
      </div>

      <div className="v2-selection-kpis">
        <div className="v2-selection-kpi">
          <span className="v2-kpi-label">{tLocale(locale, "v2.ui.9a8a3704", "Total Population")}</span>
          <strong className="tnum">
            {formatNumber(selectionAggregate.totalPopulation, locale, 0)}
          </strong>
        </div>
        <div className="v2-selection-kpi">
          <span className="v2-kpi-label">{tLocale(locale, "v2.ui.028d9db1", "Total Arable")}</span>
          <strong className="tnum" style={{ color: "var(--vic-num-accent)" }}>
            {formatNumber(selectionAggregate.totalArableLand, locale, 0)}
          </strong>
        </div>
        <div className="v2-selection-kpi">
          <span className="v2-kpi-label">{tLocale(locale, "v2.ui.5fe93925", "MAPI States")}</span>
          <strong className="tnum">{selectionAggregate.mapiStateCount}</strong>
        </div>
        <div className="v2-selection-kpi">
          <span className="v2-kpi-label">{tLocale(locale, "tooltip.section.stateTraits", "State Traits")}</span>
          <strong className="tnum">{Object.keys(selectionAggregate.traitCounts).length}</strong>
        </div>
      </div>

      {/* Selected State(s) Traits & Modifiers Section */}
      <div className="v2-selection-traits-section">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
          <span className="v2-filter-group-label">
            {selectedStateRecords.length === 1
              ? tLocale(locale, "v2.ui.3289d8c0", "State Traits & Modifiers")
              : tLocale(locale, "v2.ui.e3145a95", "State Traits Summary ({v0})", { v0: Object.keys(selectionAggregate.traitCounts).length })}
          </span>
        </div>
        {selectedStateRecords.length === 1 ? (
          (() => {
            const singleTraits = getStateTraitRecords(selectedStateRecords[0]);
            if (singleTraits.length === 0) {
              return (
                <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                  {t("board.region.noTraits", "No state traits.")}
                </span>
              );
            }
            return (
              <div className="v2-selection-trait-list">
                {singleTraits.map((tr) => {
                  const trName = entityText(i18n, tr, "name", tr.key);
                  const isTraitActive = selectedTraitFilters.includes(tr.key);
                  const isTraitMatched =
                    hasTraitHighlightActive &&
                    traitMatchesCriteria(tr, activeTraitSelection, i18n);
                  return (
                    <div key={tr.key} className="v2-selection-trait-card">
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                        <EntityPill
                          label={trName}
                          colorGroup={2}
                          iconSrc={stateTraitIconUrl(tr, siteId)}
                          className={
                            isTraitMatched
                              ? "v2-trait-pill-active"
                              : hasTraitHighlightActive
                                ? "v2-trait-pill-dimmed"
                                : ""
                          }
                          onClick={() => onFocusTraitFromPill(tr.key)}
                          tooltipTitle={trName}
                          tooltipContent={
                            <StateTraitDetailBlock
                              trait={tr}
                              i18n={i18n}
                              siteId={siteId}
                              technologiesByKey={technologiesByKey}
                              showHeader={false}
                              showCategories
                              ownerStates={statesByTraitKey.get(tr.key)}
                              excludeStateKey={selectedStateRecords[0].key}
                              actionHint={
                                isTraitActive
                                  ? tLocale(locale, "v2.ui.5d5fbf81", "Click to remove filter")
                                  : tLocale(locale, "v2.ui.2eab11d2", "Click to highlight all states with this trait")
                              }
                            />
                          }
                        />
                        {tr.has_mapi ? <span className="v2-tag is-accent">MAPI</span> : null}
                      </div>
                      <StateTraitDetailBlock
                        trait={tr}
                        i18n={i18n}
                        siteId={siteId}
                        technologiesByKey={technologiesByKey}
                        showHeader={false}
                        showCategories={false}
                      />
                    </div>
                  );
                })}
              </div>
            );
          })()
        ) : Object.keys(selectionAggregate.traitCounts).length > 0 ? (
          <div className="v2-pill-flow">
            {Object.entries(selectionAggregate.traitCounts)
              .sort((a, b) => b[1] - a[1])
              .map(([tKey, count]) => {
                const tr = traitRecordByKey.get(tKey) || { key: tKey };
                const trName = entityText(i18n, tr, "name", tKey);
                const isTraitActive = selectedTraitFilters.includes(tKey);
                const isTraitMatched =
                  hasTraitHighlightActive &&
                  traitMatchesCriteria(tr, activeTraitSelection, i18n);
                return (
                  <EntityPill
                    key={tKey}
                    label={count > 1 ? `${trName} ×${count}` : trName}
                    colorGroup={2}
                    iconSrc={stateTraitIconUrl(tr, siteId)}
                    className={
                      isTraitMatched
                        ? "v2-trait-pill-active"
                        : hasTraitHighlightActive
                          ? "v2-trait-pill-dimmed"
                          : ""
                    }
                    onClick={() => onFocusTraitFromPill(tKey)}
                    tooltipTitle={trName}
                    tooltipContent={
                      <StateTraitDetailBlock
                        trait={tr}
                        i18n={i18n}
                        siteId={siteId}
                        technologiesByKey={technologiesByKey}
                        showHeader={false}
                        showCategories
                        ownerStates={statesByTraitKey.get(tKey)}
                        actionHint={
                          isTraitActive
                            ? tLocale(locale, "v2.ui.5d5fbf81", "Click to remove filter")
                            : tLocale(locale, "v2.ui.2eab11d2", "Click to highlight all states with this trait")
                        }
                      />
                    }
                  />
                );
              })}
          </div>
        ) : (
          <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
            {t("board.region.noTraits", "No state traits.")}
          </span>
        )}
      </div>

      <div className="v2-table-wrap">
        <table className="v2-table">
          <thead>
            <tr>
              <th>{tLocale(locale, "v2.ui.30ada672", "Resource")}</th>
              <th className="is-num">{tLocale(locale, "v2.ui.49e796c3", "Total")}</th>
            </tr>
          </thead>
          <tbody>
            {Object.values(selectionAggregate.resources)
              .sort((a, b) => b.totalPotential - a.totalPotential)
              .map((item) => {
                const icon = buildingIconUrlByKey(item.key);
                const aggDelta = selectionVanillaDeltaByResource.get(item.key) ?? 0;
                return (
                  <tr key={item.key}>
                    <td>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        {icon ? (
                          <img
                            src={icon}
                            alt=""
                            style={{ height: 16, width: "auto" }}
                            onError={(e) => {
                              e.currentTarget.style.display = "none";
                            }}
                          />
                        ) : null}
                        <span>{getResourceDisplayName(item.key, i18n, buildingsByKey)}</span>
                      </span>
                    </td>
                    <td className="is-num" style={{ fontWeight: 700 }}>
                      {formatNumber(item.totalPotential, locale, 0)}
                      {hasVanillaBaseline && showVanillaDelta && aggDelta !== 0 ? (
                        <span
                          className={`v2-inline-delta ${
                            aggDelta > 0 ? "v2-delta-pos" : "v2-delta-neg"
                          }`}
                        >
                          ({aggDelta > 0 ? `+${aggDelta}` : aggDelta})
                        </span>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <button
          type="button"
          className="v2-btn is-sm"
          onClick={onExportSelectedExcel}
          title={
            tLocale(locale, "v2.ui.73f78d14", "Export selected states with active columns to Excel (.xlsx)")
          }
        >
          <LucideIcon name="download" size={14} />
          <span>
            {selectedExcelFeedback
              ? tLocale(locale, "v2.ui.dcba6bdb", "Exported Selected")
              : tLocale(locale, "v2.ui.fb181f31", "Export Selected Excel ({v0})", { v0: selectionAggregate.stateCount })}
          </span>
        </button>
        <button type="button" className="v2-btn is-primary" onClick={onImportToPlanner}>
          <LucideIcon name="factory" size={15} />
          <span>{tLocale(locale, "v2.ui.428e21bd", "Import to Industry Planner")}</span>
        </button>
        {selectedStateRecords.length === 1 ? (
          <button
            type="button"
            className="v2-btn is-sm"
            onClick={() => onOpenStateDetail(selectedStateRecords[0].key)}
          >
            <LucideIcon name="external-link" size={14} />
            <span>{tLocale(locale, "v2.ui.755fc0e8", "Open State Details")}</span>
          </button>
        ) : null}
        {plannerToast ? (
          <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-xs)" }}>
            {plannerToast}
          </p>
        ) : null}
      </div>
    </aside>
  );
}
