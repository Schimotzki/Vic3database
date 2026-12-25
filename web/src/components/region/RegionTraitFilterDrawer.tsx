import type { RefObject } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { NestedTooltip } from "@/components/NestedTooltip";
import { StateTraitDetailBlock } from "@/components/StateTraitTooltipBody";
import {
  getTraitSubtypeLabel,
  STATE_TRAIT_SUBTYPE_GROUPS,
  type TraitSubtypeGroupId,
} from "@/core/domain/state-trait-engine";
import { entityText, type I18nRuntime, tLocale } from "@/core/i18n";
import { stateTraitIconUrl, type MapLayerMode } from "@/core/map/map-layers";
import type { SiteId, StateRegionRecord, StateTraitRecord, TechnologyRecord } from "@/core/types";

export interface TraitSubtypeOption {
  key: string;
  group: TraitSubtypeGroupId;
  count: number;
  showOnMapBar?: boolean;
}

export interface RegionTraitFilterDrawerProps {
  drawerRef: RefObject<HTMLDivElement | null>;
  isEn: boolean;
  siteId: SiteId;
  i18n: I18nRuntime;
  layerMode: MapLayerMode;
  activeTraitFilterCount: number;
  availableTraits: readonly StateTraitRecord[];
  availableTraitSubtypes: readonly TraitSubtypeOption[];
  selectedTraitSubtypes: readonly string[];
  selectedTraitFilters: readonly string[];
  traitSearch: string;
  traitPickerTab: string;
  filteredTraitsForPicker: readonly StateTraitRecord[];
  statesByTraitKey: ReadonlyMap<string, StateRegionRecord[]>;
  technologiesByKey: ReadonlyMap<string, TechnologyRecord>;
  onHighlightOnTraitMap: () => void;
  onClearTraitFilters: () => void;
  onToggleTraitSubtype: (subKey: string) => void;
  onTraitSearchChange: (value: string) => void;
  onTraitPickerTabChange: (tabKey: string) => void;
  onToggleTraitFilter: (traitKey: string) => void;
}

export function RegionTraitFilterDrawer({
  drawerRef,
  isEn,
  siteId,
  i18n,
  layerMode,
  activeTraitFilterCount,
  availableTraits,
  availableTraitSubtypes,
  selectedTraitSubtypes,
  selectedTraitFilters,
  traitSearch,
  traitPickerTab,
  filteredTraitsForPicker,
  statesByTraitKey,
  technologiesByKey,
  onHighlightOnTraitMap,
  onClearTraitFilters,
  onToggleTraitSubtype,
  onTraitSearchChange,
  onTraitPickerTabChange,
  onToggleTraitFilter,
}: RegionTraitFilterDrawerProps) {
  return (
    <div ref={drawerRef} className="v2-filter-drawer">
      <div className="v2-trait-filter-box">
        <div className="v2-trait-filter-head">
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span className="v2-filter-group-label">
              {tLocale(i18n.locale, "v2.ui.15874d3b", "State Traits Filter (Category · Modifier · Trait)")}
            </span>
            {activeTraitFilterCount > 0 ? (
              <span className="v2-tag is-accent tnum">
                {tLocale(i18n.locale, "v2.ui.f2f2105a", "{v0} active", { v0: activeTraitFilterCount })}
              </span>
            ) : null}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {activeTraitFilterCount > 0 && layerMode !== "trait" ? (
              <button
                type="button"
                className="v2-btn is-sm is-primary"
                onClick={onHighlightOnTraitMap}
              >
                <LucideIcon name="layers" size={13} />
                <span>{tLocale(i18n.locale, "v2.ui.0d911c94", "Highlight on Trait Map")}</span>
              </button>
            ) : null}
            {activeTraitFilterCount > 0 ? (
              <button type="button" className="v2-btn is-sm" onClick={onClearTraitFilters}>
                <LucideIcon name="x" size={13} />
                <span>{tLocale(i18n.locale, "v2.ui.5c47711e", "Clear Traits")}</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* 1. Pure content-based modifier & rule groups (5 groups × 25 real effect types) */}
        <div className="v2-filter-group">
          <span className="v2-trait-sublabel">
            {tLocale(i18n.locale, "v2.ui.db55d443", "By Actual Modifier Effects & Rules")}
          </span>
          <div className="v2-trait-subtype-groups">
            {STATE_TRAIT_SUBTYPE_GROUPS.map((grp) => {
              const items = availableTraitSubtypes.filter((s) => s.group === grp.id);
              if (items.length === 0) return null;
              return (
                <div key={grp.id} className="v2-trait-subtype-row">
                  <span className="v2-trait-subtype-group-name">
                    {isEn ? grp.en : grp.zh}
                  </span>
                  <div className="v2-chip-grid">
                    {items.map((sub) => {
                      const active = selectedTraitSubtypes.includes(sub.key);
                      const label = getTraitSubtypeLabel(sub.key, i18n);
                      return (
                        <button
                          key={sub.key}
                          type="button"
                          className={`v2-filter-chip ${active ? "is-active" : ""}`}
                          aria-pressed={active}
                          title={
                            tLocale(i18n.locale, "v2.ui.1fbed4a4", "{v0} ({v1} traits)", { v0: label, v1: sub.count })
                          }
                          onClick={() => onToggleTraitSubtype(sub.key)}
                        >
                          <span>{label}</span>
                          <span className="v2-muted tnum" style={{ fontSize: "12px" }}>
                            {sub.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 2. Content-grouped specific trait picker + keyword search (name, modifier, or tech) */}
        <div className="v2-filter-group">
          <div className="v2-trait-filter-head">
            <span className="v2-trait-sublabel">
              {tLocale(i18n.locale, "v2.ui.a2b6d44c", "Browse Specific Traits by Effect ({v0} total · hover to inspect)", { v0: availableTraits.length })}
            </span>
            <input
              type="search"
              className="v2-input"
              style={{ height: 28, width: "min(290px, 100%)", fontSize: "var(--text-xs)" }}
              value={traitSearch}
              onChange={(e) => onTraitSearchChange(e.target.value)}
              placeholder={
                tLocale(i18n.locale, "v2.ui.34aaa962", "Search trait, modifier, or tech…")
              }
              aria-label={tLocale(i18n.locale, "v2.ui.fab448b7", "Search state traits")}
            />
          </div>

          {!traitSearch.trim() ? (
            <div className="v2-trait-picker-tabs" role="tablist">
              {selectedTraitFilters.length > 0 ? (
                <button
                  type="button"
                  role="tab"
                  aria-selected={traitPickerTab === "__selected"}
                  className={`v2-trait-tab-btn ${traitPickerTab === "__selected" ? "is-active" : ""}`}
                  onClick={() => onTraitPickerTabChange("__selected")}
                >
                  <span>{tLocale(i18n.locale, "v2.ui.5eadfa5c", "Selected")}</span>
                  <span className="tnum">({selectedTraitFilters.length})</span>
                </button>
              ) : null}
              {availableTraitSubtypes.map((sub) => {
                const activeTab =
                  traitPickerTab === sub.key ||
                  (traitPickerTab !== "__selected" &&
                    !availableTraitSubtypes.some((s) => s.key === traitPickerTab) &&
                    availableTraitSubtypes[0]?.key === sub.key);
                return (
                  <button
                    key={sub.key}
                    type="button"
                    role="tab"
                    aria-selected={activeTab}
                    className={`v2-trait-tab-btn ${activeTab ? "is-active" : ""}`}
                    onClick={() => onTraitPickerTabChange(sub.key)}
                  >
                    <span>{getTraitSubtypeLabel(sub.key, i18n)}</span>
                    <span className="tnum" style={{ opacity: 0.72 }}>
                      {sub.count}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}

          <div className="v2-trait-picker-scroll">
            {filteredTraitsForPicker.length > 0 ? (
              filteredTraitsForPicker.map((tr) => {
                const active = selectedTraitFilters.includes(tr.key);
                const trName = entityText(i18n, tr, "name", tr.key);
                const ownerList = statesByTraitKey.get(tr.key);
                return (
                  <NestedTooltip
                    key={tr.key}
                    title={trName}
                    content={
                      <StateTraitDetailBlock
                        trait={tr}
                        i18n={i18n}
                        siteId={siteId}
                        technologiesByKey={technologiesByKey}
                        showHeader={false}
                        showCategories
                        ownerStates={ownerList}
                      />
                    }
                  >
                    <button
                      type="button"
                      className={`v2-filter-chip ${active ? "is-active" : ""}`}
                      aria-pressed={active}
                      onClick={() => onToggleTraitFilter(tr.key)}
                    >
                      <img
                        src={stateTraitIconUrl(tr, siteId)}
                        alt=""
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                      />
                      <span>{trName}</span>
                    </button>
                  </NestedTooltip>
                );
              })
            ) : (
              <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
                {tLocale(i18n.locale, "v2.ui.f9b53aae", "No matching state traits.")}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
