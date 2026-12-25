import { useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard } from "@/components/PdxScriptCard";
import { WideDialog } from "@/components/WideDialog";
import { useApp } from "@/core/app-context";
import {
  getSortedCountryFlagVariants,
  isCountryFlagTrue,
} from "@/core/domain/country-engine";
import { entityText, formatNumber, tLocale } from "@/core/i18n";
import type {
  CountryFlagEntry,
  CountryFlagVariant,
  CountryRecord,
} from "@/core/types";

interface CountryVariantsTabProps {
  country: CountryRecord;
  flagMap: Readonly<Record<string, CountryFlagEntry>>;
}

const FLAG_PREVIEW_LIMIT = 12;

const FLAG_TRIGGER_SUMMARY_KEY_MAP: Readonly<Record<string, { key: string; enFallback: string }>> = {
  默认候选: { key: "board.country.flags.defaultCandidate", enFallback: "Default candidate" },
  控制印度的一部分地区: { key: "board.country.flags.controlsPartOfIndia", enFallback: "Controls part of India" },
  使用英国旗帜: { key: "board.country.flags.usesBritishFlag", enFallback: "Uses the British flag" },
  君主制: { key: "board.country.flags.monarchy", enFallback: "Monarchy" },
  共和制: { key: "board.country.flags.republic", enFallback: "Republic" },
  委员会共和制: { key: "board.country.flags.councilRepublic", enFallback: "Council republic" },
  神权制: { key: "board.country.flags.theocracy", enFallback: "Theocracy" },
};

function fallbackFlagUrl(src: string): string {
  if (src.startsWith("/vc/assets/")) {
    return src.slice(3);
  }
  return "";
}

function FlagVariantCard({
  country,
  variant,
}: {
  country: CountryRecord;
  variant: CountryFlagVariant;
}) {
  const { i18n, locale, t } = useApp();
  const [imgHidden, setImgHidden] = useState(false);

  const countryName = entityText(i18n, country, "name", country.tag);
  const alt = `${countryName} ${variant.key || variant.exportKey || ""}`.trim();
  const hasTrigger = Boolean(variant.triggerRaw && variant.triggerRaw.trim());
  const showOverlord = isCountryFlagTrue(variant.allowOverlordCanton);

  return (
    <article className="v2-flag-card">
      <div className="v2-flag-media">
        {variant.image && !imgHidden ? (
          <img
            className="v2-flag-img"
            src={variant.image}
            alt={alt}
            loading="lazy"
            onError={(e) => {
              const fb = fallbackFlagUrl(e.currentTarget.getAttribute("src") || "");
              if (fb && e.currentTarget.dataset.fbTried !== "1") {
                e.currentTarget.dataset.fbTried = "1";
                e.currentTarget.src = fb;
              } else {
                setImgHidden(true);
              }
            }}
          />
        ) : (
          <div className="v2-flag-fallback">
            <LucideIcon name="flag" size={20} />
            <span>{variant.key}</span>
          </div>
        )}
      </div>
      <div className="v2-flag-body">
        <div className="v2-flag-head">
          <strong className="v2-flag-key">{variant.key}</strong>
          {variant.exportKey && variant.exportKey !== variant.key ? (
            <span className="v2-tag">{variant.exportKey}</span>
          ) : null}
        </div>
        <dl className="v2-flag-meta-list">
          <div className="v2-flag-meta-row">
            <dt>{t("board.country.dynamic.priority", "Priority")}</dt>
            <dd className="v2-num">{String(variant.priority ?? 0)}</dd>
          </div>
          {!hasTrigger && variant.triggerSummary ? (
            <div className="v2-flag-meta-row">
              <dt>{t("board.country.flags.trigger", "Trigger")}</dt>
              <dd>
                {(() => {
                  const mapped = FLAG_TRIGGER_SUMMARY_KEY_MAP[variant.triggerSummary];
                  return mapped ? t(mapped.key, mapped.enFallback) : variant.triggerSummary;
                })()}
              </dd>
            </div>
          ) : null}
          {variant.subjectCanton ? (
            <div className="v2-flag-meta-row">
              <dt>{t("board.country.flags.subjectCanton", "Subject Canton")}</dt>
              <dd className="v2-mono v2-code-break">{variant.subjectCanton}</dd>
            </div>
          ) : null}
          {showOverlord ? (
            <div className="v2-flag-meta-row">
              <dt>{t("board.country.flags.overlordCanton", "Overlord Canton")}</dt>
              <dd>{tLocale(locale, "ui.yes", "Yes")}</dd>
            </div>
          ) : null}
        </dl>
        {hasTrigger ? (
          <PdxScriptCard
            scope="country"
            selfEntityKey={country.tag}
            compact
            summaryLabel={t("board.country.flags.triggerCondition", "Trigger Condition")}
            modalMeta={{
              title: variant.key || variant.exportKey || countryName,
              subtitle: `${countryName} · ${t("board.country.flags.triggerCondition", "Trigger Condition")}`,
              imageSrc: variant.image || undefined,
              badges: [
                `${t("board.country.dynamic.priority", "Priority")} ${String(variant.priority ?? 0)}`,
                ...(variant.subjectCanton ? [variant.subjectCanton] : []),
              ],
            }}
            sections={[
              {
                key: "trigger",
                title: t("board.country.flags.triggerCondition", "Trigger Condition"),
                raw: variant.triggerRaw,
                unwrap: "trigger",
                mode: "trigger",
              },
            ]}
          />
        ) : null}
      </div>
    </article>
  );
}

export function CountryVariantsTab({ country, flagMap }: CountryVariantsTabProps) {
  const { i18n, locale, t } = useApp();
  const [showAllFlags, setShowAllFlags] = useState(false);
  const [dynNamesModalOpen, setDynNamesModalOpen] = useState(false);

  const flagVariants = getSortedCountryFlagVariants(country.tag, flagMap);
  const visibleFlags = showAllFlags ? flagVariants : flagVariants.slice(0, FLAG_PREVIEW_LIMIT);
  const hiddenFlagCount = Math.max(0, flagVariants.length - FLAG_PREVIEW_LIMIT);

  const dynamicNames = [...(country.dynamicNameVariants || [])].sort(
    (a, b) => Number(b.priority || 0) - Number(a.priority || 0) || Number(a.order || 0) - Number(b.order || 0),
  );

  const colorRules = country.dynamicMapColorRules || [];

  return (
    <div className="v2-country-tab-stack">
      {/* 国旗变体 */}
      <section className="v2-card v2-country-section">
        <div className="v2-country-section-head">
          <h3>{t("board.country.flags.title", "Flag Variants")}</h3>
          <span className="v2-muted v2-num">
            {t("board.country.flags.count", "{count} variants", {
              count: formatNumber(flagVariants.length, locale, 0),
            })}
          </span>
        </div>
        {flagVariants.length === 0 ? (
          <p className="v2-muted v2-compact-empty">
            {tLocale(locale, "v2.ui.2838afce", "No flag variants exported for this country.")}
          </p>
        ) : (
          <>
            <div className="v2-flag-grid">
              {visibleFlags.map((variant) => (
                <FlagVariantCard
                  key={`${variant.key}:${variant.sourceLine ?? 0}`}
                  country={country}
                  variant={variant}
                />
              ))}
            </div>
            {hiddenFlagCount > 0 ? (
              <button
                type="button"
                className="v2-country-expand-btn"
                aria-expanded={showAllFlags}
                onClick={() => setShowAllFlags((v) => !v)}
              >
                <LucideIcon name={showAllFlags ? "chevron-up" : "chevron-down"} size={14} />
                <span>
                  {showAllFlags
                    ? tLocale(locale, "v2.ui.7cf82a15", "Collapse extra flag variants")
                    : tLocale(locale, "v2.ui.ebbb0e22", "Show {v0} more flag variants", { v0: hiddenFlagCount, v1: formatNumber(hiddenFlagCount, locale, 0) })}
                </span>
              </button>
            ) : null}
          </>
        )}
      </section>

      {/* 动态国名变体 */}
      <section className="v2-card v2-country-section">
        <div className="v2-country-section-head">
          <h3>{t("board.country.section.dynamicNames", "Dynamic Country Names")}</h3>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span className="v2-muted v2-num">{formatNumber(dynamicNames.length, locale, 0)}</span>
            {dynamicNames.length > 0 ? (
              <button
                type="button"
                className="v2-wide-expand-btn"
                title={t("v2.dialog.expandOverview", "Open wide overview")}
                onClick={() => setDynNamesModalOpen(true)}
              >
                <LucideIcon name="maximize-2" size={13} />
                <span>{t("v2.dialog.expandView", "Wide View")}</span>
              </button>
            ) : null}
          </div>
        </div>
        {dynamicNames.length === 0 ? (
          <p className="v2-muted v2-compact-empty">
            {t("board.country.dynamic.noNames", "No dynamic country name variants.")}
          </p>
        ) : (
          <div className="v2-rule-list">
            {dynamicNames.map((variant, idx) => {
              const nameText = entityText(i18n, variant, "name", variant.name_key) || variant.name_key;
              const adjText =
                entityText(i18n, variant, "adjective", "") || variant.adjective_key || "";
              const isRev = isCountryFlagTrue(variant.is_revolutionary);
              return (
                <article
                  key={`${variant.id || variant.name_key}:${idx}`}
                  className="v2-rule-card"
                >
                  <div className="v2-rule-card-head">
                    <strong>{nameText}</strong>
                    <span className="v2-mono v2-muted">{variant.name_key}</span>
                  </div>
                  <dl className="v2-mini-dl is-inline">
                    {adjText ? (
                      <div>
                        <dt>{t("board.country.dynamic.adjective", "Adjective")}</dt>
                        <dd>{adjText}</dd>
                      </div>
                    ) : null}
                    <div>
                      <dt>{t("board.country.dynamic.priority", "Priority")}</dt>
                      <dd className="v2-num">{String(variant.priority ?? 0)}</dd>
                    </div>
                    {isRev ? (
                      <div>
                        <dt>{t("board.country.dynamic.revolutionary", "Revolutionary")}</dt>
                        <dd>
                          <span className="v2-tag is-negative">{tLocale(locale, "ui.yes", "Yes")}</span>
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                  {variant.trigger_raw ? (
                    <PdxScriptCard
                      scope="country"
                      selfEntityKey={country.tag}
                      compact
                      summaryLabel={t(
                        "board.country.flags.triggerCondition",
                        "Trigger Condition",
                      )}
                      modalMeta={{
                        title: nameText,
                        subtitle: variant.name_key,
                        badges: [
                          `${t("board.country.dynamic.priority", "Priority")} ${String(variant.priority ?? 0)}`,
                        ],
                      }}
                      sections={[
                        {
                          key: "trigger",
                          title: t(
                            "board.country.flags.triggerCondition",
                            "Trigger Condition",
                          ),
                          raw: variant.trigger_raw,
                          unwrap: "trigger",
                          mode: "trigger",
                        },
                      ]}
                    />
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
        <WideDialog
          open={dynNamesModalOpen}
          onClose={() => setDynNamesModalOpen(false)}
          title={`${entityText(i18n, country, "name", country.tag)} · ${t("board.country.section.dynamicNames", "Dynamic Country Names")}`}
          subtitle={country.tag}
          icon="tag"
          badges={[`${formatNumber(dynamicNames.length, locale, 0)}`]}
          maxWidth={1120}
        >
          <div className="v2-wide-amendment-grid">
            {dynamicNames.map((variant, idx) => {
              const nameText = entityText(i18n, variant, "name", variant.name_key) || variant.name_key;
              const adjText =
                entityText(i18n, variant, "adjective", "") || variant.adjective_key || "";
              const isRev = isCountryFlagTrue(variant.is_revolutionary);
              return (
                <article key={`wide-dn:${variant.id || variant.name_key}:${idx}`} className="v2-wide-amendment-card">
                  <div className="v2-wide-amendment-card-head">
                    <strong>{nameText}</strong>
                    <span className="v2-tag tnum">
                      {t("board.country.dynamic.priority", "Priority")} {String(variant.priority ?? 0)}
                    </span>
                  </div>
                  <div className="v2-mono v2-muted" style={{ fontSize: "12px" }}>
                    {variant.name_key}
                    {adjText ? ` · ${adjText}` : ""}
                  </div>
                  {isRev ? (
                    <div>
                      <span className="v2-tag is-negative">
                        {t("board.country.dynamic.revolutionary", "Revolutionary")}
                      </span>
                    </div>
                  ) : null}
                  {variant.trigger_raw ? (
                    <PdxScriptCard
                      scope="country"
                      selfEntityKey={country.tag}
                      compact
                      defaultOpen
                      summaryLabel={t("board.country.flags.triggerCondition", "Trigger Condition")}
                      modalMeta={{ title: nameText, subtitle: variant.name_key }}
                      sections={[
                        {
                          key: "trigger",
                          title: t("board.country.flags.triggerCondition", "Trigger Condition"),
                          raw: variant.trigger_raw,
                          unwrap: "trigger",
                          mode: "trigger",
                        },
                      ]}
                    />
                  ) : null}
                </article>
              );
            })}
          </div>
        </WideDialog>
      </section>

      {/* 动态地图色 */}
      <section className="v2-card v2-country-section">
        <div className="v2-country-section-head">
          <h3>{t("board.country.section.mapColors", "Dynamic Map Colors")}</h3>
          <span className="v2-muted v2-num">{formatNumber(colorRules.length, locale, 0)}</span>
        </div>
        {colorRules.length === 0 ? (
          <p className="v2-muted v2-compact-empty">
            {t("board.country.dynamic.noMapColors", "No dynamic map color rules.")}
          </p>
        ) : (
          <div className="v2-rule-list">
            {colorRules.map((rule, idx) => {
              const rgbText = Array.isArray(rule.color_rgb)
                ? rule.color_rgb.join(", ")
                : String(rule.color_rgb || "").trim();
              return (
                <article key={`${rule.id || rule.key}:${idx}`} className="v2-rule-card">
                  <div className="v2-rule-card-head">
                    <span className="v2-color-chip-inline">
                      {rule.color_hex ? (
                        <span
                          className="v2-color-swatch"
                          style={{ backgroundColor: rule.color_hex }}
                          aria-hidden="true"
                        />
                      ) : null}
                      <strong>{rule.key}</strong>
                    </span>
                    <span className="v2-mono v2-muted">
                      {[rule.color_key, rule.color_hex?.toUpperCase(), rgbText ? `RGB(${rgbText})` : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                  {rule.possible_raw ? (
                    <PdxScriptCard
                      scope="country"
                      selfEntityKey={country.tag}
                      compact
                      summaryLabel={t(
                        "board.country.flags.triggerCondition",
                        "Trigger Condition",
                      )}
                      sections={[
                        {
                          key: "possible",
                          title: t(
                            "board.country.flags.triggerCondition",
                            "Trigger Condition",
                          ),
                          raw: rule.possible_raw,
                          unwrap: "possible",
                          mode: "trigger",
                        },
                      ]}
                    />
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
