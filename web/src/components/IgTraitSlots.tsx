import { NestedTooltip } from "@/components/NestedTooltip";
import { useApp } from "@/core/app-context";
import {
  formatIgTraitModifierValue,
  interestGroupTraitIconUrl,
  sortIgTraitsForCountry,
  type IgTraitSlotKey,
} from "@/core/domain/country-engine";
import { cleanGameDescriptionText } from "@/core/domain/politics-engine";
import { getModifierEffectTone } from "@/core/domain/state-trait-engine";
import { entityText, tLocale } from "@/core/i18n";
import { normalizeModChange } from "@/core/site-manifest";
import type { InterestGroupTraitRecord } from "@/core/types";

export interface IgTraitSlotsProps {
  traits: InterestGroupTraitRecord[] | undefined;
  /** Optional lookup table to enrich partial trait references with full modifiers/description */
  byIgTrait?: ReadonlyMap<string, InterestGroupTraitRecord>;
  /** Card layout (default) for IG & Country details; compact pill layout for dense rows */
  variant?: "cards" | "pills";
}

/**
 * Shared Interest Group Trait display component.
 * Strictly orders traits Red (unhappy) -> Green (happy) -> Gold (loyal),
 * renders native icons, approval badges, modifier values with polarity colors,
 * and rich hover tooltips.
 */
export function IgTraitSlots({ traits, byIgTrait, variant = "cards" }: IgTraitSlotsProps) {
  const { i18n, locale, route, t } = useApp();

  const hydrated: InterestGroupTraitRecord[] = (traits || [])
    .filter((tr): tr is InterestGroupTraitRecord => Boolean(tr?.key))
    .map((tr) => {
      const full = byIgTrait?.get(tr.key);
      if (!full) return tr;
      return {
        ...full,
        ...tr,
        icon: tr.icon || full.icon,
        min_approval: tr.min_approval || full.min_approval,
        max_approval: tr.max_approval || full.max_approval,
        modifiers: tr.modifiers && tr.modifiers.length > 0 ? tr.modifiers : full.modifiers,
        loc: { ...full.loc, ...tr.loc },
      };
    });

  const sorted = sortIgTraitsForCountry(hydrated);
  if (sorted.length === 0) return null;

  const slotLabel = (slot: IgTraitSlotKey): string => {
    if (slot === "loyal") return t("interestGroup.approval.loyal", "Loyal");
    if (slot === "happy") return t("interestGroup.approval.happy", "Happy");
    return t("interestGroup.approval.unhappy", "Unhappy");
  };

  const renderTooltipBody = (trait: InterestGroupTraitRecord, slot: IgTraitSlotKey) => {
    const desc = cleanGameDescriptionText(entityText(i18n, trait, "description", ""), i18n);
    const mods = trait.modifiers || [];
    return (
      <div className="v2-religion-trait-tip-body">
        <div className="v2-religion-trait-tip-approval">
          <span className="v2-muted">{tLocale(locale, "v2.ui.3094dbee", "Approval")}</span>
          <span className={`v2-ig-approval-badge is-${slot}`}>{slotLabel(slot)}</span>
        </div>
        {mods.length > 0 ? (
          <ul className="v2-religion-trait-tip-mods">
            {mods.map((mod, idx) => {
              const mName = entityText(i18n, mod, "name", mod.key);
              const valText = formatIgTraitModifierValue(mod, i18n);
              const rawTone = getModifierEffectTone(mod);
              const tone =
                rawTone !== "neutral"
                  ? rawTone
                  : slot === "unhappy"
                    ? "negative"
                    : "positive";
              return (
                <li key={`${mod.key}:${idx}`}>
                  <span>{mName}</span>
                  {valText ? (
                    <strong
                      className={`v2-num ${
                        tone === "positive" ? "is-pos" : tone === "negative" ? "is-neg" : ""
                      }`}
                    >
                      {valText}
                    </strong>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
        {desc ? <p className="v2-ig-trait-tip-desc">{desc}</p> : null}
      </div>
    );
  };

  if (variant === "pills") {
    return (
      <div className="v2-ig-trait-pills">
        {sorted.map(({ slot, trait }) => {
          const icon = interestGroupTraitIconUrl(trait.icon);
          const name = entityText(i18n, trait, "name", trait.key);
          return (
            <NestedTooltip
              key={`${slot}:${trait.key}`}
              title={name}
              content={renderTooltipBody(trait, slot)}
            >
              <span className={`v2-ig-trait-pill is-${slot}`}>
                {icon ? (
                  <img
                    src={icon}
                    alt=""
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                ) : null}
                <span>{name}</span>
              </span>
            </NestedTooltip>
          );
        })}
      </div>
    );
  }

  return (
    <div className="v2-ig-trait-slots">
      {sorted.map(({ slot, trait }) => {
        const icon = interestGroupTraitIconUrl(trait.icon);
        const name = entityText(i18n, trait, "name", trait.key);
        const modChange = route.siteId !== "vic3" ? normalizeModChange(trait, route.siteId) : null;
        return (
          <NestedTooltip
            key={`${slot}:${trait.key}`}
            title={name}
            content={renderTooltipBody(trait, slot)}
          >
            <div className={`v2-ig-trait-slot is-${slot}`}>
              <div className="v2-ig-trait-head">
                {icon ? (
                  <img
                    className="v2-ig-trait-icon"
                    src={icon}
                    alt=""
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                ) : null}
                <strong>{name}</strong>
                {modChange ? (
                  <span className="v2-tag is-mod v2-ig-trait-mod-tag">
                    {modChange.kind === "added"
                      ? t("vc.badge.added", `${modChange.source}${tLocale(locale, "v2.ui.5aee164e", " New")}`)
                      : t("vc.badge.adjusted", `${modChange.source}${tLocale(locale, "v2.ui.edae8b6a", " Adjusted")}`)}
                  </span>
                ) : null}
                <span className={`v2-ig-approval-badge is-${slot}`}>{slotLabel(slot)}</span>
              </div>
              {trait.modifiers && trait.modifiers.length > 0 ? (
                <ul className="v2-ig-trait-mods">
                  {trait.modifiers.map((mod, idx) => {
                    const mName = entityText(i18n, mod, "name", mod.key);
                    const valText = formatIgTraitModifierValue(mod, i18n);
                    const rawTone = getModifierEffectTone(mod);
                    const tone =
                      rawTone !== "neutral"
                        ? rawTone
                        : slot === "unhappy"
                          ? "negative"
                          : "positive";
                    return (
                      <li key={`${mod.key}:${idx}`}>
                        <span>{mName}</span>
                        {valText ? (
                          <strong
                            className={`v2-num ${
                              tone === "positive" ? "is-pos" : tone === "negative" ? "is-neg" : ""
                            }`}
                          >
                            {valText}
                          </strong>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          </NestedTooltip>
        );
      })}
    </div>
  );
}
