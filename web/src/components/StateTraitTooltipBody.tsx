import { entityText, type I18nRuntime, tLocale } from "@/core/i18n";
import {
  extractTraitTechRules,
  formatTraitModifier,
  getTraitSubtypeKeys,
  getTraitSubtypeLabel,
  getTraitTechSectionLabels,
} from "@/core/domain/state-trait-engine";
import { stateTraitIconUrl } from "@/core/map/map-layers";
import type { SiteId, StateRegionRecord, StateTraitRecord, TechnologyRecord } from "@/core/types";

export interface StateTraitDetailBlockProps {
  trait: StateTraitRecord;
  i18n: I18nRuntime;
  siteId?: SiteId;
  technologiesByKey?: ReadonlyMap<string, TechnologyRecord>;
  /** Whether to show the trait icon + name header inside the block (false when NestedTooltip already shows title) */
  showHeader?: boolean;
  /** Whether to display category chips */
  showCategories?: boolean;
  /** Optional list of states that own this trait (for pill tooltip summary) */
  ownerStates?: readonly StateRegionRecord[];
  /** Exclude current state when listing "other states with this trait" */
  excludeStateKey?: string;
  /** Optional interactive action hint at bottom */
  actionHint?: string;
  /** Highlight border when matched by active map/board filter */
  highlighted?: boolean;
  /** Dimmed state when another trait filter is active */
  dimmed?: boolean;
  compact?: boolean;
  /** Optional callback when header is clicked (used in locked map tooltips) */
  onSelectTrait?: (traitKey: string) => void;
}

export function StateTraitDetailBlock({
  trait,
  i18n,
  siteId,
  technologiesByKey,
  showHeader = false,
  showCategories = true,
  ownerStates,
  excludeStateKey,
  actionHint,
  highlighted = false,
  dimmed = false,
  compact = false,
  onSelectTrait,
}: StateTraitDetailBlockProps) {
  const iconUrl = stateTraitIconUrl(trait, siteId);
  const title = entityText(i18n, trait, "name", trait.key);
  const modifiers = (trait.modifiers || []).map((mod) => formatTraitModifier(mod, i18n));
  const techRules = extractTraitTechRules(trait, i18n, technologiesByKey);
  const techLabels = getTraitTechSectionLabels(i18n);
  const subtypeKeys = getTraitSubtypeKeys(trait, i18n);

  const otherStates = ownerStates
    ? ownerStates.filter((st) => st.key !== excludeStateKey)
    : [];

  return (
    <div
      className={`v2-trait-detail-block ${compact ? "is-compact" : ""} ${
        highlighted ? "is-highlighted" : ""
      } ${dimmed ? "is-dimmed" : ""}`.trim()}
    >
      {showHeader ? (
        <div className="v2-trait-detail-head">
          {iconUrl ? (
            <img
              src={iconUrl}
              alt={title}
              data-lightbox="true"
              data-lightbox-caption={title}
              className="v2-trait-native-icon"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          ) : null}
          {onSelectTrait ? (
            <button
              type="button"
              className="v2-trait-detail-name-btn"
              title={
                tLocale(i18n.locale, "v2.ui.3b5a6da0", "Click to filter & highlight all states with this trait")
              }
              onClick={() => onSelectTrait(trait.key)}
            >
              {title}
            </button>
          ) : (
            <span className="v2-trait-detail-name">{title}</span>
          )}
          {trait.has_mapi ? <span className="v2-tag is-accent">MAPI</span> : null}
        </div>
      ) : null}

      {showCategories && subtypeKeys.length > 0 ? (
        <div className="v2-trait-cat-row">
          {subtypeKeys.map((subKey) => (
            <span
              key={subKey}
              className={`v2-tag ${subKey === "sub_mapi" ? "is-accent" : ""}`}
            >
              {getTraitSubtypeLabel(subKey, i18n)}
            </span>
          ))}
        </div>
      ) : null}

      {modifiers.length > 0 ? (
        <div className="v2-trait-mod-list">
          {modifiers.map((mod, idx) => (
            <div key={`${mod.key}-${idx}`} className="v2-trait-mod-line">
              <span className="v2-trait-mod-label">{mod.name}</span>
              <span
                className={`tnum v2-trait-mod-num ${
                  mod.tone === "positive"
                    ? "v2-delta-pos"
                    : mod.tone === "negative"
                      ? "v2-delta-neg"
                      : mod.isMapi
                        ? "v2-trait-val-accent"
                        : ""
                }`}
              >
                {mod.valueText}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {techRules.technologyModifiers.length > 0 ? (
        <div className="v2-trait-tech-block">
          {techRules.technologyModifiers.map((group, gIdx) => (
            <div key={`${group.techKeys.join(",")}-${gIdx}`} className="v2-trait-tech-group">
              <div className="v2-trait-tech-heading">
                <span className="v2-trait-tech-badge">{techLabels.techMod}</span>
                <span>{group.techNames.join(tLocale(i18n.locale, "ui.listSeparator", ", "))}</span>
              </div>
              <div className="v2-trait-mod-list">
                {group.modifiers.map((mod, mIdx) => (
                  <div key={`${mod.key}-${mIdx}`} className="v2-trait-mod-line">
                    <span className="v2-trait-mod-label">{mod.name}</span>
                    <span
                      className={`tnum v2-trait-mod-num ${
                        mod.tone === "positive"
                          ? "v2-delta-pos"
                          : mod.tone === "negative"
                            ? "v2-delta-neg"
                            : ""
                      }`}
                    >
                      {mod.valueText}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {techRules.disablingTechnologies.length > 0 ? (
        <div className="v2-trait-tech-rule-line">
          <span className="v2-trait-tech-badge is-disabling">{techLabels.disabling}</span>
          <span>
            {techRules.disablingTechnologies.map((item) => item.name).join(tLocale(i18n.locale, "ui.listSeparator", ", "))}
          </span>
        </div>
      ) : null}

      {techRules.colonizationTechnologies.length > 0 ? (
        <div className="v2-trait-tech-rule-line">
          <span className="v2-trait-tech-badge is-colonize">{techLabels.colonization}</span>
          <span>
            {techRules.colonizationTechnologies.map((item) => item.name).join(tLocale(i18n.locale, "ui.listSeparator", ", "))}
          </span>
        </div>
      ) : null}

      {ownerStates && ownerStates.length > 0 ? (
        <div className="v2-trait-owner-foot">
          <span className="v2-muted">
            {tLocale(i18n.locale, "v2.ui.34c391dd", "Found in {v0} state{v1}", { v0: ownerStates.length, v1: ownerStates.length > 1 ? "s" : "" })}
          </span>
          {otherStates.length > 0 && otherStates.length <= 8 ? (
            <span className="v2-trait-owner-names">
              {otherStates
                .slice(0, 6)
                .map((st) => entityText(i18n, st, "name", st.key))
                .join(tLocale(i18n.locale, "ui.listSeparator", ", "))}
              {otherStates.length > 6 ? "…" : ""}
            </span>
          ) : null}
        </div>
      ) : null}

      {actionHint ? <div className="v2-trait-action-hint">{actionHint}</div> : null}
    </div>
  );
}

export interface StateTraitsHoverListProps {
  traits: readonly StateTraitRecord[];
  matchedTraitKeys?: readonly string[];
  specificFilterActive?: boolean;
  i18n: I18nRuntime;
  siteId?: SiteId;
  technologiesByKey?: ReadonlyMap<string, TechnologyRecord>;
  twoColumn?: boolean;
  onSelectTrait?: (traitKey: string) => void;
}

export function StateTraitsHoverList({
  traits,
  matchedTraitKeys,
  specificFilterActive = false,
  i18n,
  siteId,
  technologiesByKey,
  twoColumn = false,
  onSelectTrait,
}: StateTraitsHoverListProps) {
  if (!traits.length) {
    return (
      <div className="v2-muted" style={{ fontSize: "13px" }}>
        {tLocale(i18n.locale, "v2.ui.6b914545", "No state traits in this region.")}
      </div>
    );
  }
  const matchedSet = new Set(matchedTraitKeys || []);
  // Put matched traits first so active filter matches appear immediately at top of hover card
  const ordered = specificFilterActive
    ? [...traits].sort((a, b) => (matchedSet.has(b.key) ? 1 : 0) - (matchedSet.has(a.key) ? 1 : 0))
    : traits;

  const renderCard = (tr: StateTraitRecord) => {
    const isMatched = !specificFilterActive || matchedSet.has(tr.key);
    return (
      <StateTraitDetailBlock
        key={tr.key}
        trait={tr}
        i18n={i18n}
        siteId={siteId}
        technologiesByKey={technologiesByKey}
        showHeader
        showCategories={false}
        highlighted={specificFilterActive && isMatched}
        dimmed={specificFilterActive && !isMatched}
        compact
        onSelectTrait={onSelectTrait}
      />
    );
  };

  if (twoColumn && ordered.length >= 3) {
    // Balance traits into two independent vertical flex columns so short cards never leave grid row gaps
    const leftCol: StateTraitRecord[] = [];
    const rightCol: StateTraitRecord[] = [];
    let leftWeight = 0;
    let rightWeight = 0;
    for (const tr of ordered) {
      const weight =
        2 +
        (tr.modifiers?.length || 0) +
        (tr.technology_modifiers?.length || 0) * 2 +
        ((tr.disabling_technologies?.length || 0) > 0 ? 1 : 0) +
        ((tr.required_techs_for_colonization?.length || 0) > 0 ? 1 : 0);
      if (leftWeight <= rightWeight) {
        leftCol.push(tr);
        leftWeight += weight;
      } else {
        rightCol.push(tr);
        rightWeight += weight;
      }
    }
    return (
      <div className="v2-map-trait-hover-cols">
        <div className="v2-map-trait-hover-col">{leftCol.map(renderCard)}</div>
        <div className="v2-map-trait-hover-col">{rightCol.map(renderCard)}</div>
      </div>
    );
  }

  return <div className="v2-map-trait-hover-list">{ordered.map(renderCard)}</div>;
}
