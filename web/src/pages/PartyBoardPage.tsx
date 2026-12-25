import { isChineseLocale } from "@/core/locales-config";
import type React from "react";
import { useEffect, useMemo, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard } from "@/components/PdxScriptCard";
import { useApp } from "@/core/app-context";
import { getCountryDisplayName, technologyIconUrl } from "@/core/domain/country-engine";
import {
  PARTY_DYNAMIC_NAME_MECHANISMS,
  computePartyTone,
  formatPartyVariantName,
  getPartyDynamicMechanismNote,
  groupUniquePartyVariants,
  resolvePartyIconUrl,
  sortPartiesForBoard,
} from "@/core/domain/politics-engine";
import { entityText, fileBaseName, formatNumber, tLocale } from "@/core/i18n";
import { isRouteSupportedBySite, normalizeModChange, siteDisplayTitle } from "@/core/site-manifest";
import type { PartyRecord } from "@/core/types";
import "@/styles/politics.css";

function parsePartyRoute(routePath: string): { partyKey: string; flavorKey: string } {
  const parts = routePath
    .replace(/^\/+|\/+$/g, "")
    .split("/")
    .map((p) => {
      try {
        return decodeURIComponent(p);
      } catch {
        return p;
      }
    });
  if (parts[0] !== "party" || !parts[1]) return { partyKey: "", flavorKey: "" };
  if (parts[2] === "flavor" && parts[3]) {
    return { partyKey: parts[1], flavorKey: parts.slice(3).join("/") };
  }
  return { partyKey: parts[1], flavorKey: "" };
}

function partyToneCssVars(party: PartyRecord): React.CSSProperties {
  const tone = computePartyTone(party);
  return {
    "--party-color": tone.glow,
    "--party-hex": tone.hex,
    "--party-stroke": tone.stroke,
    "--party-glow": tone.glow,
    "--party-ink": tone.ink,
  } as React.CSSProperties;
}

export function PartyBoardPage() {
  const { route, manifest, locale, dataset, i18n, ensureChunks, navigate, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const parsed = useMemo(() => parsePartyRoute(route.routePath), [route.routePath]);
  const [loading, setLoading] = useState(true);
  const [flavorQuery, setFlavorQuery] = useState("");

  useEffect(() => {
    setFlavorQuery("");
  }, [parsed.partyKey, parsed.flavorKey]);

  const onSpaLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, targetPath: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(targetPath);
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    ensureChunks(["party", "technology", "ideology", "law", "country", "region"])
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ensureChunks, route.siteId, route.versionParam]);

  const parties = dataset?.parties ?? [];
  const technologies = dataset?.technologies ?? [];
  const countries = dataset?.countries ?? [];
  const stateRegions = dataset?.stateRegions ?? [];
  const geographicRegions = dataset?.geographicRegions ?? [];
  const laws = dataset?.laws ?? [];

  const byParty = useMemo(() => new Map(parties.map((p) => [p.key, p])), [parties]);
  const byTech = useMemo(() => new Map(technologies.map((tc) => [tc.key, tc])), [technologies]);
  const byTag = useMemo(() => new Map(countries.map((c) => [c.tag, c])), [countries]);
  const byStateRegion = useMemo(() => new Map(stateRegions.map((s) => [s.key, s])), [stateRegions]);
  const byGeoRegion = useMemo(
    () => new Map(geographicRegions.map((g) => [g.key, g])),
    [geographicRegions],
  );
  const byLaw = useMemo(() => new Map(laws.map((l) => [l.key, l])), [laws]);

  const orderedParties = useMemo(() => sortPartiesForBoard(parties), [parties]);
  const selectedParty = parsed.partyKey ? byParty.get(parsed.partyKey) || null : null;
  const selectedFlavorBranches = useMemo(() => {
    if (!selectedParty || !parsed.flavorKey) return [];
    return (selectedParty.name_variants || []).filter((v) => v.key === parsed.flavorKey);
  }, [selectedParty, parsed.flavorKey]);
  const selectedFlavor = selectedFlavorBranches[0] || null;

  // Dynamic tab title
  useEffect(() => {
    const siteName = siteDisplayTitle(manifest, locale);
    const boardLabel = t("nav.party", "Parties");
    if (selectedParty && selectedFlavor) {
      const fName = formatPartyVariantName(selectedFlavor, i18n);
      const pName = entityText(i18n, selectedParty, "name", selectedParty.name_zh || selectedParty.key);
      document.title = `${fName} - ${pName} - ${siteName}`;
    } else if (selectedParty) {
      const pName = entityText(i18n, selectedParty, "name", selectedParty.name_zh || selectedParty.key);
      document.title = `${pName} - ${boardLabel} - ${siteName}`;
    } else {
      document.title = `${boardLabel} - ${siteName}`;
    }
  }, [manifest, locale, isEn, t, i18n, selectedParty, selectedFlavor]);

  const countryNameCtx = useMemo(
    () => ({ i18n, byTag, byStateRegion, byGeographicRegion: byGeoRegion, byLaw }),
    [i18n, byTag, byStateRegion, byGeoRegion, byLaw],
  );
  const canNavCountry = isRouteSupportedBySite(manifest, "/country");

  const getPartyName = (party: PartyRecord) =>
    entityText(i18n, party, "name", party.name_zh || party.key);

  const renderModBadge = (party: PartyRecord) => {
    if (route.siteId === "vic3") return null;
    const mc = normalizeModChange(party, route.siteId);
    if (!mc) return null;
    return (
      <span className="v2-tag is-mod">
        {mc.kind === "added"
          ? t("vc.badge.added", `${mc.source}${tLocale(locale, "v2.ui.5aee164e", " New")}`)
          : t("vc.badge.adjusted", `${mc.source}${tLocale(locale, "v2.ui.edae8b6a", " Adjusted")}`)}
      </span>
    );
  };

  if (loading && parties.length === 0) {
    return (
      <div className="v2-card">
        <p className="v2-muted" style={{ margin: 0 }}>
          {tLocale(locale, "v2.ui.2b91c289", "Loading political parties…")}
        </p>
      </div>
    );
  }

  // =========================================================================
  // VIEW C: PARTY FLAVOR SUBPAGE (Frozen Redesign Spec)
  // =========================================================================
  if (selectedParty && selectedFlavor) {
    const pName = getPartyName(selectedParty);
    const fName = formatPartyVariantName(selectedFlavor, i18n);
    const iconUrl = resolvePartyIconUrl(selectedParty.icon);
    const isDynamic = Boolean(PARTY_DYNAMIC_NAME_MECHANISMS[selectedFlavor.key]);
    const dynamicNote = getPartyDynamicMechanismNote(selectedFlavor.key, locale);

    return (
      <section
        className="v2-party-shell v2-party-detail v2-party-flavor-detail"
        style={partyToneCssVars(selectedParty)}
      >
        <div className="v2-party-detail-topbar">
          <button
            type="button"
            className="v2-btn is-sm v2-party-back-btn"
            onClick={() => navigate(`/party/${encodeURIComponent(selectedParty.key)}`)}
          >
            <LucideIcon name="arrow-left" size={14} />
            <span>{t("party.backToParty", tLocale(locale, "v2.ui.f63d46ff", "Back to {v0}", { v0: pName }), { name: pName })}</span>
          </button>
          <nav className="v2-pol-crumbs" aria-label="breadcrumb">
            <a
              href={buildHref("/party")}
              onClick={(e) => onSpaLinkClick(e, "/party")}
            >
              {t("nav.party", "Parties")}
            </a>
            <span aria-hidden="true">/</span>
            <a
              href={buildHref(`/party/${encodeURIComponent(selectedParty.key)}`)}
              onClick={(e) => onSpaLinkClick(e, `/party/${encodeURIComponent(selectedParty.key)}`)}
            >
              {pName}
            </a>
            <span aria-hidden="true">/</span>
            <span>{fName}</span>
          </nav>
        </div>

        {/* B2 + H1 Hero */}
        <header className="v2-party-hero">
          {iconUrl ? (
            <img className="v2-party-watermark-icon" src={iconUrl} alt="" aria-hidden="true" />
          ) : null}
          <div className="v2-party-hero-main">
            <span className="v2-party-hero-badge">
              {iconUrl ? <img className="v2-party-detail-icon" src={iconUrl} alt="" /> : null}
            </span>
            <div className="v2-party-hero-title">
              <h1>{fName}</h1>
              <div className="v2-party-hero-sub">
                <a
                  className="v2-party-flavor-parent"
                  href={buildHref(`/party/${encodeURIComponent(selectedParty.key)}`)}
                  onClick={(e) => onSpaLinkClick(e, `/party/${encodeURIComponent(selectedParty.key)}`)}
                >
                  {pName}
                </a>
                <code className="v2-mono">{selectedFlavor.key}</code>
                {isDynamic ? (
                  <span className="v2-party-hero-signal is-dynamic">
                    {t("party.dynamicBadge", "Runtime dynamic name")}
                  </span>
                ) : selectedFlavorBranches.length > 1 ? (
                  <span className="v2-party-hero-signal">
                    {t(
                      "party.mergedBranches",
                      tLocale(locale, "v2.ui.da132a4c", "{v0} trigger branches merged", { v0: selectedFlavorBranches.length }),
                      { count: String(selectedFlavorBranches.length) },
                    )}
                  </span>
                ) : null}
                {renderModBadge(selectedParty)}
              </div>
            </div>
          </div>
        </header>

        {dynamicNote ? (
          <p className="v2-party-dynamic-note">
            <strong>{t("party.dynamicName", "Dynamic name: ")}</strong>
            {dynamicNote}
          </p>
        ) : null}

        <section className="v2-party-detail-section">
          <h2>{t("party.triggerConditions", "Trigger Conditions")}</h2>
          <div className="v2-party-branch-list">
            {selectedFlavorBranches.map((branch, idx) => {
              const sourceTag = branch.source_file
                ? `${fileBaseName(branch.source_file)}${branch.source_line ? `:${branch.source_line}` : ""}`
                : "";
              const rawTrigger = branch.trigger?.raw || branch.trigger_raw || "";
              const countryTags = branch.country_tags || [];
              return (
                <article key={`${branch.id || branch.key}:${idx}`} className="v2-party-flavor-branch">
                  <header className="v2-party-flavor-branch-head">
                    <span className="v2-party-branch-index v2-num">{idx + 1}</span>
                    <h3>
                      {t("party.branchN", tLocale(locale, "v2.ui.07648006", "Trigger Branch {v0}", { v0: idx + 1 }), {
                        n: String(idx + 1),
                      })}
                    </h3>
                    {sourceTag ? <code className="v2-party-source-tag v2-mono">{sourceTag}</code> : null}
                  </header>
                  <PdxScriptCard
                    scope="country"
                    inline
                    trivialFallback={t("party.noCondition", "No additional conditions.")}
                    sections={[
                      {
                        key: `branch-trigger-${idx}`,
                        title: t("party.conditionLabel", "Condition"),
                        raw: rawTrigger,
                        scope: "country",
                        mode: "trigger",
                      },
                    ]}
                  />
                  {countryTags.length > 0 ? (
                    <div className="v2-party-branch-countries">
                      <span className="v2-muted">
                        {t("party.countryReferences", "Referenced Countries")}
                      </span>
                      <div className="v2-pill-flow">
                        {countryTags.map((tag) => {
                          const c = byTag.get(tag);
                          const cLabel = c
                            ? getCountryDisplayName(c, countryNameCtx).displayName || entityText(i18n, c, "name", tag)
                            : tag;
                          return (
                            <EntityPill
                              key={tag}
                              colorGroup={1}
                              tagPrefix={tag}
                              label={cLabel}
                              interactive={canNavCountry}
                              href={canNavCountry ? buildHref(`/country/${encodeURIComponent(tag)}`) : undefined}
                              onClick={
                                canNavCountry
                                  ? () => navigate(`/country/${encodeURIComponent(tag)}`)
                                  : undefined
                              }
                            />
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        </section>
      </section>
    );
  }

  // =========================================================================
  // VIEW B: PARTY DETAIL PAGE (Frozen H1 Hero + C2 Flavor Panel + W2 Weight)
  // =========================================================================
  if (selectedParty) {
    const pName = getPartyName(selectedParty);
    const iconUrl = resolvePartyIconUrl(selectedParty.icon);
    const uniqueVariants = groupUniquePartyVariants(selectedParty);
    const baseVal = selectedParty.join_weight?.base;
    const baseNum = Number(baseVal);
    const baseTone =
      Number.isFinite(baseNum) && baseNum < 0
        ? "is-negative"
        : Number.isFinite(baseNum) && baseNum > 0
          ? "is-positive"
          : "";
    const unlockTechs = selectedParty.unlocking_technologies || [];
    const rgbText = Array.isArray(selectedParty.color?.rgb)
      ? `RGB(${selectedParty.color!.rgb!.join(", ")})`
      : "";

    return (
      <section className="v2-party-shell v2-party-detail" style={partyToneCssVars(selectedParty)}>
        <div className="v2-party-detail-topbar">
          <button
            type="button"
            className="v2-btn is-sm v2-party-back-btn"
            onClick={() => navigate("/party")}
          >
            <LucideIcon name="arrow-left" size={14} />
            <span>{t("party.backToList", "Back to Parties")}</span>
          </button>
          <nav className="v2-pol-crumbs" aria-label="breadcrumb">
            <a
              href={buildHref("/party")}
              onClick={(e) => onSpaLinkClick(e, "/party")}
            >
              {t("nav.party", "Parties")}
            </a>
            <span aria-hidden="true">/</span>
            <span>{pName}</span>
          </nav>
        </div>

        {/* H1 Party Hero */}
        <header className="v2-party-hero">
          {iconUrl ? (
            <img className="v2-party-watermark-icon" src={iconUrl} alt="" aria-hidden="true" />
          ) : null}
          <div className="v2-party-hero-main">
            <span className="v2-party-hero-badge">
              {iconUrl ? <img className="v2-party-detail-icon" src={iconUrl} alt="" /> : null}
            </span>
            <div className="v2-party-hero-title">
              <h1>{pName}</h1>
              <div className="v2-party-hero-sub">
                <code className="v2-mono">{selectedParty.key}</code>
                {renderModBadge(selectedParty)}
              </div>
            </div>
          </div>
          <div className="v2-party-meta-strip">
            <span className="v2-party-meta-item">
              <span>{t("party.unlockingTechnologies", "Unlocking Tech")}</span>
              {unlockTechs.length > 0 ? (
                <span className="v2-pill-flow">
                  {unlockTechs.map((item) => {
                    const key = typeof item === "string" ? item : item.key;
                    const tech = byTech.get(key);
                    const label = entityText(
                      i18n,
                      tech || (typeof item === "string" ? { key } : item),
                      "name",
                      key,
                    );
                    return (
                      <EntityPill
                        key={key}
                        colorGroup={7}
                        iconSrc={technologyIconUrl(tech?.icon)}
                        label={label}
                        interactive={false}
                      />
                    );
                  })}
                </span>
              ) : (
                <span className="v2-muted">{t("party.noUnlock", "No prerequisite tech")}</span>
              )}
            </span>

            {selectedParty.color?.hex ? (
              <>
                <i className="v2-party-meta-sep" aria-hidden="true" />
                <span className="v2-party-meta-item">
                  <span>{t("party.standardColor", "Standard Color")}</span>
                  <span className="v2-party-color-val v2-mono">
                    <i
                      className="v2-party-swatch"
                      style={{ background: selectedParty.color.hex }}
                      aria-hidden="true"
                    />
                    <span>{selectedParty.color.hex}</span>
                    {rgbText ? <small className="v2-muted">{rgbText}</small> : null}
                  </span>
                </span>
              </>
            ) : null}

            {baseVal != null ? (
              <>
                <i className="v2-party-meta-sep" aria-hidden="true" />
                <span className="v2-party-meta-item">
                  <span>{t("party.baseValueFull", "Base Join Weight")}</span>
                  <strong className={`v2-party-base-value v2-num ${baseTone}`}>{String(baseVal)}</strong>
                </span>
              </>
            ) : null}
          </div>
        </header>

        {/* C2 Standalone Flavor Names Panel */}
        {uniqueVariants.length > 0
          ? (() => {
              const q = flavorQuery.trim().toLowerCase();
              const filteredVariants = q
                ? uniqueVariants.filter((branchGroup) => {
                    const variant = branchGroup[0];
                    const fName = formatPartyVariantName(variant, i18n).toLowerCase();
                    if (fName.includes(q) || variant.key.toLowerCase().includes(q)) return true;
                    return branchGroup.some((b) =>
                      (b.country_tags || []).some((tag) => {
                        if (tag.toLowerCase().includes(q)) return true;
                        const c = byTag.get(tag);
                        if (!c) return false;
                        const cName = (
                          getCountryDisplayName(c, countryNameCtx).displayName ||
                          entityText(i18n, c, "name", tag)
                        ).toLowerCase();
                        return cName.includes(q);
                      }),
                    );
                  })
                : uniqueVariants;

              return (
                <section className="v2-party-detail-section v2-party-flavor-panel">
                  <header className="v2-party-flavor-panel-head">
                    <h2>{t("party.flavorNames", "Flavor Names")}</h2>
                    <span className="v2-party-flavor-panel-count v2-num">
                      {q
                        ? tLocale(locale, "v2.ui.d134f73b", "{v0} / {v1}", { v0: filteredVariants.length, v1: uniqueVariants.length, v2: formatNumber(filteredVariants.length, locale, 0), v3: formatNumber(uniqueVariants.length, locale, 0) })
                        : t("party.flavorTotal", tLocale(locale, "v2.ui.9019a7e6", "{v0} total", { v0: uniqueVariants.length }), {
                            count: formatNumber(uniqueVariants.length, locale, 0),
                          })}
                    </span>
                    <span className="v2-party-flavor-panel-note">
                      {t(
                        "party.firstValidNote",
                        "Matched in first_valid order from source script; the first satisfied condition takes effect.",
                      )}
                    </span>
                    {uniqueVariants.length >= 15 ? (
                      <div className="v2-party-flavor-filter">
                        <LucideIcon name="search" size={13} />
                        <input
                          type="text"
                          value={flavorQuery}
                          onChange={(e) => setFlavorQuery(e.target.value)}
                          placeholder={tLocale(locale, "v2.ui.94240109", "Filter flavor or country…")}
                          aria-label={tLocale(locale, "v2.ui.6c21d2ea", "Filter flavor names")}
                        />
                        {flavorQuery ? (
                          <button
                            type="button"
                            className="v2-party-flavor-filter-clear"
                            aria-label={tLocale(locale, "v2.ui.db6561b4", "Clear filter")}
                            onClick={() => setFlavorQuery("")}
                          >
                            <LucideIcon name="x" size={11} />
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </header>
                  {filteredVariants.length === 0 ? (
                    <p className="v2-muted" style={{ margin: 0, padding: "14px 16px", fontSize: "var(--text-sm)" }}>
                      {tLocale(locale, "v2.ui.068c3453", "No matching flavor names.")}
                    </p>
                  ) : (
                    <nav
                      className="v2-party-flavor-name-links"
                      aria-label={t("party.flavorNames", "Flavor Names")}
                    >
                      {filteredVariants.map((branchGroup) => {
                        const variant = branchGroup[0];
                        const isDynamic = Boolean(PARTY_DYNAMIC_NAME_MECHANISMS[variant.key]);
                        const fName = formatPartyVariantName(variant, i18n);
                        const flavorPath = `/party/${encodeURIComponent(selectedParty.key)}/flavor/${encodeURIComponent(variant.key)}`;
                        return (
                          <a
                            key={variant.key}
                            href={buildHref(flavorPath)}
                            className={isDynamic ? "is-dynamic" : undefined}
                            title={
                              isDynamic
                                ? t("party.dynamicNameTitle", "Generated dynamically at runtime")
                                : undefined
                            }
                            onClick={(e) => onSpaLinkClick(e, flavorPath)}
                          >
                            <span>{fName}</span>
                            {branchGroup.length > 1 ? (
                              <sup className="v2-party-flavor-multi v2-num">×{branchGroup.length}</sup>
                            ) : null}
                          </a>
                        );
                      })}
                    </nav>
                  )}
                </section>
              );
            })()
          : null}

        {/* Country Availability */}
        <section className="v2-party-detail-section">
          <h2>{t("party.countryAvailability", "Country Availability")}</h2>
          <PdxScriptCard
            scope="country"
            inline
            trivialFallback={t("party.noCondition", "No additional conditions.")}
            sections={[
              {
                key: "valid-for-country",
                title: t("party.conditionLabel", "Condition"),
                raw: selectedParty.valid_for_country?.raw || "",
                scope: "country",
                mode: "trigger",
              },
            ]}
          />
        </section>

        {/* Interest Group Availability */}
        <section className="v2-party-detail-section">
          <h2>{t("party.interestGroupAvailability", "Interest Group Availability")}</h2>
          <PdxScriptCard
            scope="ig"
            inline
            trivialFallback={t("party.noCondition", "No additional conditions.")}
            sections={[
              {
                key: "available-for-ig",
                title: t("party.conditionLabel", "Condition"),
                raw: selectedParty.available_for_interest_group?.raw || "",
                scope: "ig",
                mode: "trigger",
              },
            ]}
          />
        </section>

        {/* Join Weight W2 Card */}
        <section className="v2-party-detail-section">
          <h2>{t("party.joinWeight", "Join Weight")}</h2>
          <PdxScriptCard
            scope="ig"
            inline
            trivialFallback={t("party.noCondition", "No additional conditions.")}
            sections={[
              {
                key: "join-weight",
                title: t("party.weightLabel", "Weight"),
                raw: selectedParty.join_weight?.raw || "",
                scope: "ig",
                mode: "weight",
                unwrap: "join_weight",
              },
            ]}
          />
        </section>

        {/* Runtime Fields Note */}
        <section className="v2-party-detail-section v2-party-runtime-note">
          <h2>{t("party.runtimeFields", "Runtime Fields")}</h2>
          <p className="v2-muted">
            {t(
              "party.runtimeFieldsDescription",
              "Members, government status, momentum, projected votes, and voter counts belong to runtime Party objects and have no fixed values in static scripts.",
            )}
          </p>
        </section>
      </section>
    );
  }

  // =========================================================================
  // VIEW A: PARTY BOARD LIST (Frozen B2 Desktop / M1 Mobile)
  // =========================================================================
  return (
    <section className="v2-party-shell">
      <header className="v2-party-board-heading">
        <h1>{t("nav.party", "Parties")}</h1>
        <p className="v2-muted">
          {t(
            "party.description",
            "Party types, availability conditions, interest group join weights, and country flavor names.",
          )}
        </p>
        <p className="v2-party-order-note">
          {t(
            "party.colorOrder",
            "Cards are ordered by party color for display only and do not imply an ideological spectrum.",
          )}
        </p>
      </header>

      <div className="v2-party-board-grid">
        {orderedParties.map((party) => {
          const pName = getPartyName(party);
          const iconUrl = resolvePartyIconUrl(party.icon);
          const flavorCount = groupUniquePartyVariants(party).length;
          const unlockTechs = party.unlocking_technologies || [];

          return (
            <button
              key={party.key}
              type="button"
              className="v2-party-board-card"
              data-party-key={party.key}
              style={partyToneCssVars(party)}
              onClick={() => navigate(`/party/${encodeURIComponent(party.key)}`)}
            >
              {iconUrl ? (
                <img className="v2-party-watermark-icon" src={iconUrl} alt="" aria-hidden="true" />
              ) : null}
              <span className="v2-party-card-top">
                <span className="v2-party-card-badge">
                  {iconUrl ? <img className="v2-party-board-icon" src={iconUrl} alt="" loading="lazy" /> : null}
                </span>
                <span className="v2-party-card-flavor-mini v2-num">
                  {t("party.flavorCountShort", tLocale(locale, "v2.ui.f72a117c", "{v0} names", { v0: flavorCount }), {
                    count: String(flavorCount),
                  })}
                </span>
                <span className="v2-party-card-title">
                  <strong>{pName}</strong>
                  <span className="v2-party-card-subline">
                    <small className="v2-mono">
                      <i className="v2-party-key-swatch" aria-hidden="true" />
                      <span>{party.key}</span>
                    </small>
                    {renderModBadge(party)}
                  </span>
                </span>
              </span>

              <span className="v2-party-card-foot">
                <span className="v2-party-card-tech">
                  {unlockTechs.length > 0 ? (
                    unlockTechs.map((item) => {
                      const key = typeof item === "string" ? item : item.key;
                      const tech = byTech.get(key);
                      const label = entityText(
                        i18n,
                        tech || (typeof item === "string" ? { key } : item),
                        "name",
                        key,
                      );
                      const tIcon = technologyIconUrl(tech?.icon);
                      return (
                        <span key={key} className="v2-party-tech-chip">
                          {tIcon ? (
                            <img
                              src={tIcon}
                              alt=""
                              loading="lazy"
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                              }}
                            />
                          ) : null}
                          <span>{label}</span>
                        </span>
                      );
                    })
                  ) : (
                    <span className="v2-party-tech-none">
                      {t("party.noUnlock", "No prerequisite tech")}
                    </span>
                  )}
                </span>
                <span className="v2-party-card-flavor-count v2-num">
                  {t("party.flavorCount", tLocale(locale, "v2.ui.a3d38014", "{v0} flavor names", { v0: flavorCount }), {
                    count: String(flavorCount),
                  })}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
