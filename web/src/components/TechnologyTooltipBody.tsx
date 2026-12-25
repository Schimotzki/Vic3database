import {
  cleanTechnologyText,
  dedupeTechnologyReferences,
  formatTechnologyModifierName,
  formatTechnologyModifierValue,
  getTechnologyCategoryLabel,
  getTechnologyEraCost,
  getTechnologyEraLabel,
  isTechnologyUnresearchable,
  resolveTechnologyModifierTone,
  resolveTechnologyReferenceLabel,
} from "@/core/domain/technology-engine";
import { entityText, formatNumber, type I18nRuntime, tLocale, pickBilingualText } from "@/core/i18n";
import { normalizeModChange } from "@/core/site-manifest";
import type { SiteId, TechnologyEraRecord, TechnologyRecord } from "@/core/types";
import "@/styles/technology.css";

interface TechnologyTooltipBodyProps {
  tech: TechnologyRecord | undefined;
  fallbackKey: string;
  eras: readonly TechnologyEraRecord[];
  techByKey?: ReadonlyMap<string, TechnologyRecord>;
  i18n: I18nRuntime;
  siteId: SiteId;
}

function toneColor(tone: "positive" | "negative" | "neutral"): string {
  if (tone === "positive") return "var(--vic-positive)";
  if (tone === "negative") return "var(--vic-negative)";
  return "var(--vic-num-base)";
}

/**
 * Rich Paradox-style hover card for any Technology EntityPill (used across
 * TechnologyBoardPage prerequisites/unlocks, LawBoardPage required techs, etc.).
 */
export function TechnologyTooltipBody({
  tech,
  fallbackKey,
  eras,
  techByKey,
  i18n,
  siteId,
}: TechnologyTooltipBodyProps) {
  if (!tech) {
    return (
      <div className="v2-tech-tip">
        <code className="v2-muted">{fallbackKey}</code>
      </div>
    );
  }

  const catLabel = getTechnologyCategoryLabel(tech.category, i18n.locale);
  const eraLabel = getTechnologyEraLabel(tech.era, eras, i18n);
  const eraCost = getTechnologyEraCost(tech, eras);
  const unresearchable = isTechnologyUnresearchable(tech);
  const modChange = normalizeModChange(tech, siteId);
  const desc = cleanTechnologyText(entityText(i18n, tech, "description", ""), i18n);

  const prereqNames = (tech.prerequisites || []).map((k) => {
    const t = techByKey?.get(k);
    return t ? entityText(i18n, t, "name", k) : k;
  });

  const mods = tech.modifiers || [];
  const visibleMods = mods.slice(0, 5);
  const extraModCount = Math.max(0, mods.length - visibleMods.length);

  const refs = tech.references || {};
  const unlockSummaries: Array<{ label: string; names: string[]; total: number }> = [];
  const pushRefSummary = (
    zh: string,
    en: string,
    items: readonly { key: string; loc?: Record<string, string | undefined> }[] | undefined,
    kind: Parameters<typeof dedupeTechnologyReferences>[1],
  ) => {
    const deduped = dedupeTechnologyReferences(items, kind, i18n);
    if (deduped.length === 0) return;
    unlockSummaries.push({
      label: pickBilingualText(i18n.locale, zh, en),
      names: deduped.slice(0, 3).map((it) => resolveTechnologyReferenceLabel(it, kind, i18n)),
      total: deduped.length,
    });
  };
  pushRefSummary("法律", "Laws", refs.laws, "law");
  pushRefSummary("建筑", "Buildings", refs.buildings, "building");
  pushRefSummary("生产方式", "PMs", refs.production_methods, "production-method");
  pushRefSummary("陆军", "Units", refs.combat_units, "combat-unit");
  pushRefSummary("海军", "Ships", refs.ship_types, "ship-type");
  pushRefSummary("动员", "Mobilization", refs.mobilization_options, "mobilization-option");
  pushRefSummary("政党", "Parties", refs.parties, "party");
  pushRefSummary("公司", "Companies", refs.companies, "company");
  pushRefSummary("外交", "Diplomacy", refs.diplomatic_actions, "diplomatic-action");
  pushRefSummary("条约", "Treaties", refs.treaty_articles, "treaty-article");

  const outcomeCount = tech.research_results?.length ?? 0;

  return (
    <div className="v2-tech-tip">
      <div className="v2-tech-tip-meta">
        {catLabel ? <span className="v2-tech-tip-pill is-cat">{catLabel}</span> : null}
        {eraLabel ? (
          <span className="v2-tech-tip-pill tnum">
            {eraLabel}
            {eraCost !== null
              ? ` · ${formatNumber(eraCost, i18n.locale, 0)} ${tLocale(i18n.locale, "v2.ui.49f86f1f", "Innov.")}`
              : ""}
          </span>
        ) : null}
        {unresearchable ? (
          <span className="v2-tech-tip-pill is-special">
            {tLocale(i18n.locale, "v2.ui.1feb4a1e", "Special")}
          </span>
        ) : null}
        {modChange ? (
          <span className="v2-tech-tip-pill is-mod">{modChange.source}</span>
        ) : null}
      </div>

      {prereqNames.length > 0 ? (
        <div className="v2-tech-tip-line">
          <span className="v2-muted">{tLocale(i18n.locale, "v2.ui.4f97295b", "Prerequisites:")}</span>
          <span>{prereqNames.join(tLocale(i18n.locale, "ui.listSeparator", ", "))}</span>
        </div>
      ) : null}

      {visibleMods.length > 0 ? (
        <div className="v2-tech-tip-mods">
          {visibleMods.map((mod, idx) => {
            const tone = resolveTechnologyModifierTone(mod);
            return (
              <div key={`${mod.key}-${idx}`} className="v2-tech-tip-mod-row">
                <span>{formatTechnologyModifierName(mod, i18n)}</span>
                <strong className="tnum" style={{ color: toneColor(tone) }}>
                  {formatTechnologyModifierValue(mod, i18n)}
                </strong>
              </div>
            );
          })}
          {extraModCount > 0 ? (
            <div className="v2-muted" style={{ fontSize: "12px" }}>
              {tLocale(i18n.locale, "v2.ui.ad161bea", "+{v0} more modifiers", { v0: extraModCount })}
            </div>
          ) : null}
        </div>
      ) : null}

      {unlockSummaries.length > 0 || outcomeCount > 0 ? (
        <div className="v2-tech-tip-unlocks">
          {unlockSummaries.slice(0, 4).map((s) => (
            <div key={s.label} className="v2-tech-tip-line">
              <span className="v2-muted">
                {s.label}
                {tLocale(i18n.locale, "ui.colon", ": ")}
              </span>
              <span>
                {s.names.join(tLocale(i18n.locale, "ui.listSeparator", ", "))}
                {s.total > s.names.length
                  ? tLocale(i18n.locale, "v2.ui.b75c74f5", " (+{v0})", { v0: s.total - s.names.length, v1: s.total })
                  : ""}
              </span>
            </div>
          ))}
          {outcomeCount > 0 ? (
            <div className="v2-tech-tip-line">
              <span className="v2-muted">{tLocale(i18n.locale, "v2.ui.76dcee60", "Outcomes:")}</span>
              <span>
                {tLocale(i18n.locale, "v2.ui.77f02317", "{v0} scripted outcomes", { v0: outcomeCount })}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      {desc ? <p className="v2-tech-tip-desc">{desc}</p> : null}
    </div>
  );
}
