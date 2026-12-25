import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard, type ScriptSectionInput } from "@/components/PdxScriptCard";
import { StateTraitDetailBlock } from "@/components/StateTraitTooltipBody";
import {
  compareStateResourcesWithBaseline,
  getStateMapiBonus,
  getStateTraitRecords,
  summarizeStateResources,
} from "@/core/domain/region-resource-engine";
import { entityText, formatNumber, type I18nRuntime, tLocale } from "@/core/i18n";
import {
  buildingIconUrlByKey,
  getResourceDisplayName,
  stateTraitIconUrl,
} from "@/core/map/map-layers";
import { buildCleanUrl } from "@/core/router";
import { isRouteSupportedBySite, normalizeModChange } from "@/core/site-manifest";
import type {
  Locale,
  SiteManifest,
  StateRegionRecord,
  TechnologyRecord,
  VanillaRegionBaselineEntry,
} from "@/core/types";

export interface StateRegionDetailViewProps {
  detailStateKey: string;
  detailRecord: StateRegionRecord | null;
  chunksLoading: boolean;
  landStateRegions: readonly StateRegionRecord[];
  preferredResourceOrder: readonly string[];
  manifest: SiteManifest;
  locale: Locale;
  version: string;
  i18n: I18nRuntime;
  hasVanillaBaseline: boolean;
  vanillaBaseline: Record<string, VanillaRegionBaselineEntry> | null;
  buildingsByKey: ReadonlyMap<string, { key: string; loc?: Record<string, string | undefined> }>;
  technologiesByKey: ReadonlyMap<string, TechnologyRecord>;
  countryNameByTag: ReadonlyMap<string, string>;
  statesByTraitKey: ReadonlyMap<string, StateRegionRecord[]>;
  t: (key: string, fallback?: string) => string;
  navigate: (path: string, options?: { query?: Record<string, string> }) => void;
  onReturn: () => void;
}

export function StateRegionDetailView({
  detailStateKey,
  detailRecord,
  chunksLoading,
  landStateRegions,
  preferredResourceOrder,
  manifest,
  locale,
  version,
  i18n,
  hasVanillaBaseline,
  vanillaBaseline,
  buildingsByKey,
  technologiesByKey,
  countryNameByTag,
  statesByTraitKey,
  t,
  navigate,
  onReturn,
}: StateRegionDetailViewProps) {

  if (chunksLoading && !detailRecord) {
    return (
      <div className="v2-card">
        <p className="v2-muted" style={{ margin: 0 }}>
          {tLocale(locale, "v2.ui.8ef070a5", "Loading state region data…")}
        </p>
      </div>
    );
  }

  if (!detailRecord) {
    const normalizedNeedle = detailStateKey.replace(/^STATE_/i, "").toLowerCase();
    const suggestions = landStateRegions
      .filter(
        (s) =>
          s.key.toLowerCase().includes(normalizedNeedle) ||
          entityText(i18n, s, "name", "").toLowerCase().includes(normalizedNeedle),
      )
      .slice(0, 8);

    return (
      <div className="v2-detail-stack">
        <div className="v2-board-bar">
          <button type="button" className="v2-btn is-sm" onClick={onReturn}>
            <LucideIcon name="arrow-left" size={15} />
            <span>{tLocale(locale, "v2.ui.090f0252", "Back to State Regions & Map")}</span>
          </button>
        </div>
        <section className="v2-detail-layer">
          <h1 style={{ fontSize: "var(--text-title)", marginBottom: 8 }}>
            {tLocale(locale, "v2.ui.3bd8d0fe", "State Region Not Found: {v0}", { v0: detailStateKey })}
          </h1>
          <p className="v2-muted" style={{ margin: "0 0 14px", fontSize: "var(--text-sm)" }}>
            {tLocale(locale, "v2.ui.43f887fe", "In Victoria 3 v{v0}, this state key may have been renamed or split. Suggested matches:", { v0: version })}
          </p>
          {suggestions.length > 0 ? (
            <div className="v2-pill-flow">
              {suggestions.map((s) => (
                <EntityPill
                  key={s.key}
                  label={`${entityText(i18n, s, "name", s.key)} (${s.key})`}
                  colorGroup={2}
                  iconSrc="/assets/concept-icons/state.png"
                  onClick={() => navigate(`/state-region/${encodeURIComponent(s.key)}`)}
                />
              ))}
            </div>
          ) : (
            <p className="v2-muted" style={{ margin: 0 }}>
              {t("v2.noResults")}
            </p>
          )}
        </section>
      </div>
    );
  }

  const summary = summarizeStateResources(detailRecord);
  const mapiBonus = getStateMapiBonus(detailRecord);
  const traits = getStateTraitRecords(detailRecord);
  const modChange = normalizeModChange(detailRecord, manifest.id);
  const baselineDiff = hasVanillaBaseline
    ? compareStateResourcesWithBaseline(detailRecord, vanillaBaseline?.[detailRecord.key])
    : null;
  const baselineByResKey = new Map(
    (baselineDiff?.resources || []).map((item) => [item.key, item]),
  );

  const allResourceKeysForDetail = [
    ...new Set([
      ...Object.keys(summary.resources),
      ...(baselineDiff?.resources.map((r) => r.key) || []),
    ]),
  ].sort((a, b) => {
    const ia = preferredResourceOrder.indexOf(a);
    const ib = preferredResourceOrder.indexOf(b);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return a.localeCompare(b);
  });

  const scriptSections: ScriptSectionInput[] = (detailRecord.dynamic_name_variants || [])
    .filter((variant) => Boolean(variant.trigger_raw?.trim()))
    .map((variant, idx) => ({
      key: `${variant.name_key}_${idx}`,
      title: entityText(i18n, variant, "name", variant.name_key),
      raw: variant.trigger_raw,
      scope: "state",
      mode: "trigger",
    }));

  return (
    <div className="v2-detail-stack">
      <div className="v2-board-bar">
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="v2-btn is-sm" onClick={onReturn}>
            <LucideIcon name="arrow-left" size={15} />
            <span>{tLocale(locale, "v2.ui.4d589982", "State Regions & Map")}</span>
          </button>
          <button
            type="button"
            className="v2-btn is-sm"
            onClick={() => navigate("/region", { query: { focus: detailRecord.key } })}
          >
            <LucideIcon name="map" size={15} />
            <span>{tLocale(locale, "v2.ui.97b12d28", "Locate on Map")}</span>
          </button>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <span className="v2-tag tnum" style={{ fontFamily: "var(--font-mono)" }}>
            {detailRecord.key}
          </span>
          {modChange ? (
            <span className="v2-tag is-accent">
              {modChange.source} · {modChange.kind}
            </span>
          ) : null}
        </div>
      </div>

      {/* Layer 1: Glanceable Core Metrics */}
      <section className="v2-detail-layer">
        <div className="v2-detail-layer-label">{t("v2.layerSummary")}</div>
        <div className="v2-region-detail-head" style={{ marginBottom: 14 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <h1 style={{ fontSize: "var(--text-title)" }}>
              {entityText(i18n, detailRecord, "name", detailRecord.key)}
            </h1>
            <div className="v2-pill-flow">
              {(detailRecord.strategic_regions || []).map((sr) => (
                <EntityPill
                  key={sr.key}
                  label={entityText(i18n, sr, "name", sr.key)}
                  colorGroup={2}
                  iconSrc="/assets/concept-icons/active_interest.png"
                  href={buildCleanUrl({
                    siteId: manifest.id,
                    locale,
                    routePath: "/region",
                    query: { sr: sr.key },
                  })}
                  onClick={() => navigate("/region", { query: { sr: sr.key } })}
                />
              ))}
              {(detailRecord.starting_owners || []).map((owner) => {
                const ownerLabel =
                  countryNameByTag.get(owner.tag) ||
                  entityText(i18n, owner, "name", owner.tag);
                return (
                  <EntityPill
                    key={owner.tag}
                    tagPrefix={owner.tag}
                    label={ownerLabel}
                    colorGroup={1}
                    href={buildCleanUrl({
                      siteId: manifest.id,
                      locale,
                      routePath: `/country/${encodeURIComponent(owner.tag)}`,
                    })}
                    onClick={() => navigate(`/country/${encodeURIComponent(owner.tag)}`)}
                    tooltipTitle={`${ownerLabel} (${owner.tag})`}
                    tooltipContent={
                      <span className="v2-muted" style={{ fontSize: "12.5px" }}>
                        {tLocale(locale, "v2.ui.a0f741d3", "Click to open this country's 1836 profile.")}
                      </span>
                    }
                  />
                );
              })}
            </div>
          </div>
        </div>

        <div className="v2-kpi-grid">
          <div className="v2-kpi-tile">
            <span className="v2-kpi-label">{tLocale(locale, "v2.ui.e5b0a466", "Starting Population")}</span>
            <span className="v2-kpi-val">
              {formatNumber(Number(detailRecord.starting_population || 0), locale, 0)}
            </span>
          </div>
          <div className="v2-kpi-tile">
            <span className="v2-kpi-label">{tLocale(locale, "v2.ui.d32f1ac5", "Arable Land")}</span>
            <span className="v2-kpi-val is-accent">
              {formatNumber(summary.arableLand, locale, 0)}
            </span>
          </div>
          <div className="v2-kpi-tile">
            <span className="v2-kpi-label">MAPI</span>
            <span className={`v2-kpi-val ${mapiBonus > 0 ? "is-positive" : mapiBonus < 0 ? "is-negative" : ""}`}>
              {mapiBonus !== 0
                ? `${mapiBonus > 0 ? "+" : ""}${formatNumber(mapiBonus * 100, locale, 1)}%`
                : "0%"}
            </span>
          </div>
          <div className="v2-kpi-tile">
            <span className="v2-kpi-label">{tLocale(locale, "v2.ui.c57f8737", "Resource Deposits")}</span>
            <span className="v2-kpi-val">{Object.keys(summary.resources).length}</span>
          </div>
        </div>
      </section>

      {/* Layer 2: Detailed Resources, Traits, Agriculture & Cultures */}
      <section className="v2-detail-layer">
        <div className="v2-detail-layer-label">{t("v2.layerDetails")}</div>

        <h2 style={{ fontSize: "var(--text-lg)", marginBottom: 10 }}>
          {hasVanillaBaseline
            ? tLocale(locale, "v2.ui.a6f65b54", "Resource Potential & Vanilla Baseline Delta")
            : tLocale(locale, "v2.ui.977e0fdc", "Resource Potential (Capped & Discoverable)")}
        </h2>

        {allResourceKeysForDetail.length > 0 ? (
          <div className="v2-table-wrap" style={{ marginBottom: 18 }}>
            <table className="v2-table">
              <thead>
                <tr>
                  <th>{tLocale(locale, "v2.ui.edd82693", "Resource")}</th>
                  <th className="is-num">{tLocale(locale, "v2.ui.f1beef72", "Capped")}</th>
                  <th className="is-num">{tLocale(locale, "v2.ui.7d74c059", "Discovered")}</th>
                  <th className="is-num">{tLocale(locale, "v2.ui.20b9f96a", "Undiscovered")}</th>
                  <th className="is-num">{tLocale(locale, "v2.ui.fdef4452", "Total Potential")}</th>
                  {hasVanillaBaseline ? (
                    <>
                      <th className="is-num">{tLocale(locale, "v2.ui.0c90b6e8", "Vanilla")}</th>
                      <th className="is-num">{tLocale(locale, "v2.ui.74f4ae87", "Delta")}</th>
                    </>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {allResourceKeysForDetail.map((rKey) => {
                  const row = summary.resources[rKey] || {
                    key: rKey,
                    capped: 0,
                    discovered: 0,
                    undiscovered: 0,
                    totalPotential: 0,
                  };
                  const diffRow = baselineByResKey.get(rKey);
                  const icon = buildingIconUrlByKey(rKey);
                  return (
                    <tr key={rKey}>
                      <td>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                          {icon ? (
                            <img
                              src={icon}
                              alt=""
                              className="pdx-ico-img"
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                              }}
                            />
                          ) : null}
                          <span>{getResourceDisplayName(rKey, i18n, buildingsByKey)}</span>
                        </span>
                      </td>
                      <td className="is-num">{formatNumber(row.capped, locale, 0)}</td>
                      <td className="is-num">{formatNumber(row.discovered, locale, 0)}</td>
                      <td className="is-num">{formatNumber(row.undiscovered, locale, 0)}</td>
                      <td className="is-num" style={{ fontWeight: 700, color: "var(--vic-num-accent)" }}>
                        {formatNumber(row.totalPotential, locale, 0)}
                      </td>
                      {hasVanillaBaseline ? (
                        <>
                          <td className="is-num">
                            {formatNumber(diffRow?.baseline ?? 0, locale, 0)}
                          </td>
                          <td
                            className={`is-num ${
                              (diffRow?.delta ?? 0) > 0
                                ? "v2-delta-pos"
                                : (diffRow?.delta ?? 0) < 0
                                  ? "v2-delta-neg"
                                  : ""
                            }`}
                          >
                            {diffRow
                              ? diffRow.delta > 0
                                ? `+${diffRow.delta}`
                                : String(diffRow.delta)
                              : "0"}
                          </td>
                        </>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="v2-muted" style={{ margin: "0 0 18px", fontSize: "var(--text-sm)" }}>
            {tLocale(locale, "v2.ui.40225b5c", "No capped or discoverable mineral deposits.")}
          </p>
        )}

        <h2 style={{ fontSize: "var(--text-lg)", marginBottom: 10 }}>
          {tLocale(locale, "v2.ui.3289d8c0", "State Traits & Modifiers")}
        </h2>
        {traits.length > 0 ? (
          <div className="v2-trait-card-grid" style={{ marginBottom: 18 }}>
            {traits.map((tr) => {
              const owners = statesByTraitKey.get(tr.key);
              return (
                <div key={tr.key} className="v2-trait-card">
                  <div className="v2-trait-card-head">
                    <EntityPill
                      label={entityText(i18n, tr, "name", tr.key)}
                      colorGroup={2}
                      iconSrc={stateTraitIconUrl(tr, manifest.id)}
                      href={buildCleanUrl({
                        siteId: manifest.id,
                        locale,
                        routePath: "/region",
                        query: { trait: tr.key },
                      })}
                      onClick={() => navigate("/region", { query: { trait: tr.key } })}
                    />
                    {tr.has_mapi ? <span className="v2-tag is-accent">MAPI</span> : null}
                  </div>
                  <StateTraitDetailBlock
                    trait={tr}
                    i18n={i18n}
                    siteId={manifest.id}
                    technologiesByKey={technologiesByKey}
                    showHeader={false}
                    showCategories
                    ownerStates={owners}
                    excludeStateKey={detailRecord.key}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <p className="v2-muted" style={{ margin: "0 0 18px", fontSize: "var(--text-sm)" }}>
            {t("board.region.noTraits", "No state traits.")}
          </p>
        )}

        <div className="v2-field-grid">
          <div>
            <h3 style={{ fontSize: "var(--text-sm)", color: "var(--vic-text-muted)", marginBottom: 8 }}>
              {tLocale(locale, "v2.ui.0bd4c743", "Subsistence & Arable Buildings")}
            </h3>
            <div className="v2-pill-flow">
              {detailRecord.subsistence_building ? (() => {
                const subKey = detailRecord.subsistence_building;
                const bPath = `/building/${encodeURIComponent(subKey)}`;
                const canNavB = isRouteSupportedBySite(manifest, bPath);
                return (
                  <EntityPill
                    label={getResourceDisplayName(subKey, i18n, buildingsByKey)}
                    colorGroup={3}
                    iconSrc={buildingIconUrlByKey(subKey)}
                    href={canNavB ? buildCleanUrl({ siteId: manifest.id, locale, routePath: bPath }) : undefined}
                    interactive={canNavB}
                    onClick={
                      canNavB
                        ? (e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                            e.preventDefault();
                            navigate(bPath);
                          }
                        : undefined
                    }
                  />
                );
              })() : null}
              {(detailRecord.arable_resources || []).map((ar) => {
                const key = typeof ar === "string" ? ar : ar.key;
                const label =
                  typeof ar === "string"
                    ? getResourceDisplayName(key, i18n, buildingsByKey)
                    : entityText(i18n, ar, "name", getResourceDisplayName(key, i18n, buildingsByKey));
                const bPath = `/building/${encodeURIComponent(key)}`;
                const canNavB = isRouteSupportedBySite(manifest, bPath);
                return (
                  <EntityPill
                    key={key}
                    label={label}
                    colorGroup={3}
                    iconSrc={buildingIconUrlByKey(key)}
                    href={canNavB ? buildCleanUrl({ siteId: manifest.id, locale, routePath: bPath }) : undefined}
                    interactive={canNavB}
                    onClick={
                      canNavB
                        ? (e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                            e.preventDefault();
                            navigate(bPath);
                          }
                        : undefined
                    }
                  />
                );
              })}
            </div>
          </div>

          <div>
            <h3 style={{ fontSize: "var(--text-sm)", color: "var(--vic-text-muted)", marginBottom: 8 }}>
              {tLocale(locale, "tooltip.section.homelandCultures", "Homeland Cultures")}
            </h3>
            <div className="v2-pill-flow">
              {(detailRecord.homeland_cultures || []).length > 0 ? (
                (detailRecord.homeland_cultures || []).map((c) => {
                  const key = typeof c === "string" ? c : c.key;
                  const label = typeof c === "string" ? c : entityText(i18n, c, "name", key);
                  return (
                    <EntityPill
                      key={key}
                      label={label}
                      colorGroup={10}
                      iconSrc="/assets/concept-icons/state_homelands.png"
                      interactive={isRouteSupportedBySite(manifest, "/culture")}
                      onClick={
                        isRouteSupportedBySite(manifest, "/culture")
                          ? () => navigate(`/culture/${encodeURIComponent(key)}`)
                          : undefined
                      }
                    />
                  );
                })
              ) : (
                <span className="v2-muted" style={{ fontSize: "var(--text-sm)" }}>
                  —
                </span>
              )}
            </div>
          </div>
        </div>

        {(detailRecord.starting_population_by_owner || []).length > 1 ? (
          <div style={{ marginTop: 18 }}>
            <h3 style={{ fontSize: "var(--text-sm)", color: "var(--vic-text-muted)", marginBottom: 8 }}>
              {tLocale(locale, "v2.ui.f294d533", "Split State Population by Owner")}
            </h3>
            <div className="v2-table-wrap">
              <table className="v2-table">
                <thead>
                  <tr>
                    <th>{tLocale(locale, "board.economy.scope.country", "Country")}</th>
                    <th className="is-num">{tLocale(locale, "v2.ui.0cf8703b", "Population")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(detailRecord.starting_population_by_owner || []).map((row) => (
                    <tr key={row.tag}>
                      <td>
                        <EntityPill
                          tagPrefix={row.tag}
                          label={countryNameByTag.get(row.tag) || row.tag}
                          colorGroup={1}
                          href={buildCleanUrl({
                            siteId: manifest.id,
                            locale,
                            routePath: `/country/${encodeURIComponent(row.tag)}`,
                          })}
                          onClick={() => navigate(`/country/${encodeURIComponent(row.tag)}`)}
                        />
                      </td>
                      <td className="is-num">{formatNumber(row.population, locale, 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </section>

      {/* Layer 3: Lazy-Loaded Dynamic State Name Script Interpreter */}
      {scriptSections.length > 0 ? (
        <PdxScriptCard
          sections={scriptSections}
          scope="state"
          selfEntityKey={detailRecord.key}
          defaultOpen={false}
        />
      ) : (
        <section className="v2-detail-layer">
          <div className="v2-detail-layer-label">{t("v2.layerVerify")}</div>
          <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
            {t("board.region.noNameVariants", "No dynamic state-name script conditions.")}
          </p>
        </section>
      )}
    </div>
  );
}
