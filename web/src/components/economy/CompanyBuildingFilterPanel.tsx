import { useMemo, useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { EconomyImg } from "@/components/economy/EconomyImg";
import {
  buildingIconUrls,
  type CompanyBuildingFilterGroup,
} from "@/core/domain/economy-boards-engine";
import { entityText, pickBilingualText, type I18nRuntime } from "@/core/i18n";
import type { BuildingRecord, Locale, SiteId } from "@/core/types";
import "@/styles/economy-boards.css";

interface CompanyBuildingFilterPanelProps {
  groups: readonly CompanyBuildingFilterGroup[];
  selectedBuildings: ReadonlySet<string>;
  includeIndustryCharter: boolean;
  buildingByKey: ReadonlyMap<string, BuildingRecord>;
  siteId: SiteId;
  i18n: I18nRuntime;
  locale: Locale;
  t: (key: string, fallback?: string) => string;
  compact?: boolean;
  onToggleBuilding: (buildingKey: string) => void;
  onToggleIndustryCharter: () => void;
  onClearBuildings: () => void;
}

export function CompanyBuildingFilterPanel({
  groups,
  selectedBuildings,
  includeIndustryCharter,
  buildingByKey,
  siteId,
  i18n,
  locale,
  t,
  compact = false,
  onToggleBuilding,
  onToggleIndustryCharter,
  onClearBuildings,
}: CompanyBuildingFilterPanelProps) {
  const [showLabels, setShowLabels] = useState(false);

  const selectedOrderedKeys = useMemo(() => {
    if (selectedBuildings.size === 0) return [];
    const ordered: string[] = [];
    const seen = new Set<string>();
    for (const group of groups) {
      for (const key of group.buildingKeys) {
        if (selectedBuildings.has(key) && !seen.has(key)) {
          ordered.push(key);
          seen.add(key);
        }
      }
    }
    for (const key of selectedBuildings) {
      if (!seen.has(key)) ordered.push(key);
    }
    return ordered;
  }, [groups, selectedBuildings]);

  const getBuildingName = (buildingKey: string): string => {
    const rec = buildingByKey.get(buildingKey);
    return rec ? entityText(i18n, rec, "name", buildingKey) : buildingKey;
  };

  const getGroupLabel = (group: CompanyBuildingFilterGroup): string => {
    const fallback = pickBilingualText(locale, group.labelZh, group.labelEn);
    if (group.labelKey) {
      return t(group.labelKey, fallback);
    }
    return fallback;
  };

  const charterLabel = t(
    "board.company.includeIndustryCharter",
    pickBilingualText(locale, "包含产业特许", "Include industry charters"),
  );
  const charterTitle = pickBilingualText(
    locale,
    "开启后同时匹配公司的扩展建筑（产业特许）；关闭时仅匹配主营建筑",
    "When enabled, also matches company extension buildings (industry charters); otherwise matches primary buildings only.",
  );

  return (
    <div
      className={`v2-co-bld-filter ${compact ? "is-compact" : ""}`}
      data-company-building-filter-panel
    >
      <div className="v2-co-bld-filter-bar">
        <div className="v2-co-bld-filter-controls">
          <button
            type="button"
            className="v2-econ-chip"
            data-company-industry-charter-toggle
            aria-pressed={includeIndustryCharter}
            title={charterTitle}
            onClick={onToggleIndustryCharter}
          >
            <LucideIcon name="layers" size={13} />
            <span>{charterLabel}</span>
          </button>

          <button
            type="button"
            className="v2-econ-chip"
            aria-pressed={showLabels}
            onClick={() => setShowLabels((v) => !v)}
          >
            <LucideIcon name="tag" size={13} />
            <span>{pickBilingualText(locale, "显示名称", "Show names")}</span>
          </button>
        </div>

        {selectedBuildings.size > 0 ? (
          <div className="v2-co-bld-filter-meta">
            <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
              {pickBilingualText(
                locale,
                `已选 ${selectedBuildings.size} 项（满足任一）`,
                `${selectedBuildings.size} selected (match any)`,
              )}
            </span>
            <button
              type="button"
              className="v2-econ-chip"
              onClick={onClearBuildings}
            >
              <LucideIcon name="rotate-ccw" size={12} />
              <span>{pickBilingualText(locale, "清空建筑", "Clear")}</span>
            </button>
          </div>
        ) : (
          <span className="v2-muted" style={{ fontSize: "var(--text-xs)" }}>
            {includeIndustryCharter
              ? pickBilingualText(
                  locale,
                  "点击图标多选筛选（含主营与扩展建筑）",
                  "Click icons to filter (primary & extension buildings)",
                )
              : pickBilingualText(
                  locale,
                  "点击图标多选筛选（默认仅主营建筑）",
                  "Click icons to filter (primary buildings only)",
                )}
          </span>
        )}
      </div>

      {selectedOrderedKeys.length > 0 ? (
        <div className="v2-co-bld-selected-strip" aria-label={pickBilingualText(locale, "已选建筑", "Selected buildings")}>
          {selectedOrderedKeys.map((bKey) => {
            const label = getBuildingName(bKey);
            const rec = buildingByKey.get(bKey);
            const removeLabel = pickBilingualText(locale, `取消筛选：${label}`, `Remove filter: ${label}`);
            return (
              <button
                key={bKey}
                type="button"
                className="v2-co-bld-selected-pill"
                title={removeLabel}
                aria-label={removeLabel}
                onClick={() => onToggleBuilding(bKey)}
              >
                <EconomyImg icon={buildingIconUrls(rec, siteId, bKey)} />
                <span>{label}</span>
                <LucideIcon name="x" size={12} />
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="v2-co-bld-groups">
        {groups.map((group) => (
          <div key={group.key} className="v2-co-bld-row" data-building-group={group.key}>
            <span className="v2-co-bld-row-label">{getGroupLabel(group)}</span>
            <div className={`v2-co-bld-grid ${showLabels ? "is-labeled" : ""}`}>
              {group.buildingKeys.map((bKey) => {
                const rec = buildingByKey.get(bKey);
                const label = getBuildingName(bKey);
                const pressed = selectedBuildings.has(bKey);
                return (
                  <button
                    key={bKey}
                    type="button"
                    className={`v2-co-bld-btn ${showLabels ? "is-labeled" : ""} ${pressed ? "is-active" : ""}`}
                    data-company-building-filter={bKey}
                    aria-pressed={pressed}
                    aria-label={label}
                    title={label}
                    onClick={() => onToggleBuilding(bKey)}
                  >
                    <EconomyImg icon={buildingIconUrls(rec, siteId, bKey)} />
                    {showLabels ? <span>{label}</span> : null}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
