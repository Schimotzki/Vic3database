import { useMemo, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard } from "@/components/PdxScriptCard";
import { WideDialog } from "@/components/WideDialog";
import { DynamicContentText } from "@/components/society/DynamicContentText";
import { useApp } from "@/core/app-context";
import { getCountryDisplayName } from "@/core/domain/country-engine";
import {
  formatContentScript,
  getDecisionActivatedJournalIds,
  getDecisionDlcIds,
  getDecisionGroupKey,
  getDecisionGroupLabel,
  getDecisionId,
  getDecisionLocaleField,
  getDecisionName,
  getEventDlcInfo,
  getEventTitle,
  getJournalTitle,
  getSocietyModChange,
  resolveContentIconUrl,
  type UnifiedEventRecord,
} from "@/core/domain/society-engine";
import { entityText, formatNumber, tLocale } from "@/core/i18n";
import { isRouteSupportedBySite } from "@/core/site-manifest";
import type {
  CharacterRecord,
  CharacterRefs,
  CountryRecord,
  DecisionRecord,
  GeographicRegionRecord,
  JournalEntryRecord,
  LawRecord,
  StateRegionRecord,
} from "@/core/types";

interface DecisionDetailViewProps {
  decision: DecisionRecord;
  byTag: ReadonlyMap<string, CountryRecord>;
  byJournal: ReadonlyMap<string, JournalEntryRecord>;
  byEvent: ReadonlyMap<string, UnifiedEventRecord>;
  byCharacter: ReadonlyMap<string, CharacterRecord>;
  characterRefs: CharacterRefs | null;
  byStateRegion: ReadonlyMap<string, StateRegionRecord>;
  byGeoRegion: ReadonlyMap<string, GeographicRegionRecord>;
  byLaw: ReadonlyMap<string, LawRecord>;
  onFilterByGroup: (groupKey: string) => void;
  onBack: () => void;
}

export function DecisionDetailView({
  decision,
  byTag,
  byJournal,
  byEvent,
  byCharacter,
  characterRefs,
  byStateRegion,
  byGeoRegion,
  byLaw,
  onFilterByGroup,
  onBack,
}: DecisionDetailViewProps) {
  const { locale, route, manifest, i18n, navigate, buildHref, t } = useApp();
  const [copiedRaw, setCopiedRaw] = useState(false);
  const [rawModalOpen, setRawModalOpen] = useState(false);

  const id = getDecisionId(decision);
  const nameRaw = getDecisionLocaleField(decision, "name", locale, i18n.dataMessages, id);
  const namePlain = getDecisionName(decision, locale, i18n.dataMessages);
  const descRaw = getDecisionLocaleField(decision, "desc", locale, i18n.dataMessages, "");
  const groupKey = getDecisionGroupKey(decision);
  const groupLabel = getDecisionGroupLabel(groupKey, decision, locale, i18n.dataMessages);
  const modChange = getSocietyModChange(decision, route.siteId);

  const countryScope = useMemo(
    () =>
      Array.isArray((decision as { country_scope?: string[] }).country_scope)
        ? [...new Set((decision as { country_scope?: string[] }).country_scope || [])]
        : [],
    [decision],
  );
  const triggeredEventIds = useMemo(
    () =>
      Array.isArray((decision as { triggered_event_ids?: string[] }).triggered_event_ids)
        ? [...new Set((decision as { triggered_event_ids?: string[] }).triggered_event_ids || [])]
        : [],
    [decision],
  );

  const canNavCountry = isRouteSupportedBySite(manifest, "/country");
  const canNavJournal = isRouteSupportedBySite(manifest, "/journal");
  const canNavEvent = isRouteSupportedBySite(manifest, "/event");
  const canNavCharacter = isRouteSupportedBySite(manifest, "/character");
  const dlcIds = useMemo(() => getDecisionDlcIds(decision), [decision]);
  const activatedJournalIds = useMemo(() => getDecisionActivatedJournalIds(decision), [decision]);

  const countryNameCtx = useMemo(
    () => ({ i18n, byTag, byStateRegion, byGeographicRegion: byGeoRegion, byLaw }),
    [i18n, byTag, byStateRegion, byGeoRegion, byLaw],
  );

  const relatedCharacters = useMemo(() => {
    const mapAny = characterRefs as (CharacterRefs & { byDecision?: Record<string, string[]> }) | null;
    const keys = mapAny?.byDecision?.[id] || [];
    return keys
      .map((k) => byCharacter.get(k))
      .filter((ch): ch is CharacterRecord => Boolean(ch));
  }, [characterRefs, id, byCharacter]);

  const sourceFile = String((decision as { source_file?: string }).source_file || "");
  const sourceLine = (decision as { source_line?: number | string }).source_line;
  const rawScript = String((decision as { raw?: string }).raw || "");
  const formattedRaw = useMemo(() => formatContentScript(rawScript), [rawScript]);

  const handleCopyRaw = () => {
    if (!formattedRaw) return;
    navigator.clipboard?.writeText(formattedRaw).then(() => {
      setCopiedRaw(true);
      window.setTimeout(() => setCopiedRaw(false), 1600);
    }).catch(() => undefined);
  };

  return (
    <article className="v2-soc-detail">
      <div className="v2-soc-detail-mobile-bar">
        <button type="button" className="v2-btn is-sm" onClick={onBack}>
          <LucideIcon name="arrow-left" size={14} />
          <span>{t("board.content.back", "Back to list")}</span>
        </button>
      </div>

      {/* Layer 1: Scan Hero (Decisions have no native game icon; do not invent fallback icons) */}
      <header className="v2-soc-hero">
        <div className="v2-soc-hero-head">
          <div className="v2-soc-hero-copy">
            <div className="v2-soc-hero-eyebrow">
              <span>{t("board.decision.kind", "Decision")}</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                className="v2-soc-eyebrow-btn"
                title={tLocale(locale, "v2.ui.abaebbf9", "Filter list to this decision group")}
                onClick={() => onFilterByGroup(groupKey)}
              >
                {groupLabel}
              </button>
            </div>
            <h1>
              <DynamicContentText text={nameRaw || namePlain} />
            </h1>
            <div className="v2-soc-hero-meta">
              <code className="v2-mono">{id}</code>
              {Boolean((decision as { ai_chance_raw?: string }).ai_chance_raw?.trim()) ? (
                <span className="v2-soc-meta-chip">
                  {tLocale(locale, "v2.ui.34c622aa", "Has AI Weight")}
                </span>
              ) : null}
              {dlcIds.map((dlcId) => {
                const dlc = getEventDlcInfo(dlcId, i18n);
                return (
                  <span
                    key={dlcId}
                    className="v2-soc-meta-chip is-dlc"
                    title={tLocale(locale, "v2.ui.e805d8b6", "Requires DLC: {v0}", { v0: dlc.name })}
                  >
                    {dlc.iconUrl ? <img src={dlc.iconUrl} alt="" /> : null}
                    <span>{dlc.name}</span>
                  </span>
                );
              })}
              {modChange ? (
                <span
                  className={`v2-soc-meta-chip ${
                    modChange.kind === "added" ? "is-mod-added" : "is-mod-adjusted"
                  }`}
                >
                  {modChange.source}{" "}
                  {modChange.kind === "added"
                    ? tLocale(locale, "v2.ui.7bbf0212", "New")
                    : tLocale(locale, "v2.ui.064b1dc6", "Adjusted")}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      {/* Layer 2: Description */}
      {descRaw ? (
        <section className="v2-soc-section">
          <h2>{t("board.content.description", "Description")}</h2>
          <p className="v2-soc-prose">
            <DynamicContentText text={descRaw} />
          </p>
        </section>
      ) : null}

      {/* Layer 2: Related Countries, Characters & Triggered Events */}
      {countryScope.length > 0 ||
      relatedCharacters.length > 0 ||
      activatedJournalIds.length > 0 ||
      triggeredEventIds.length > 0 ? (
        <section className="v2-soc-section">
          <h2>{tLocale(locale, "v2.ui.262b6748", "Related Entities & Trigger Chain")}</h2>
          <dl className="v2-field-dl">
            {countryScope.length > 0 ? (
              <div className="v2-field-row">
                <dt>{t("board.event.countryScope", "Country Scope")}</dt>
                <dd>
                  <div className="v2-pill-flow">
                    {countryScope.map((tag) => {
                      const c = byTag.get(tag);
                      const label = c
                        ? getCountryDisplayName(c, countryNameCtx).displayName || entityText(i18n, c, "name", tag)
                        : tag;
                      const href = canNavCountry ? buildHref(`/country/${encodeURIComponent(tag)}`) : undefined;
                      return (
                        <EntityPill
                          key={tag}
                          colorGroup={1}
                          tagPrefix={tag}
                          label={label}
                          interactive={canNavCountry}
                          href={href}
                          onClick={
                            canNavCountry ? () => navigate(`/country/${encodeURIComponent(tag)}`) : undefined
                          }
                        />
                      );
                    })}
                  </div>
                </dd>
              </div>
            ) : null}

            {relatedCharacters.length > 0 ? (
              <div className="v2-field-row">
                <dt>{tLocale(locale, "board.content.relatedCharacters", "Related Characters")}</dt>
                <dd>
                  <div className="v2-pill-flow">
                    {relatedCharacters.map((ch) => {
                      const cName = entityText(i18n, ch, "name", ch.key);
                      const charPath = `/character/${encodeURIComponent(ch.key)}`;
                      return (
                        <EntityPill
                          key={ch.key}
                          colorGroup={9}
                          iconSrc="/assets/concept-icons/character.png"
                          label={cName}
                          interactive={canNavCharacter}
                          href={canNavCharacter ? buildHref(charPath) : undefined}
                          onClick={canNavCharacter ? () => navigate(charPath) : undefined}
                          tooltipTitle={cName}
                          tooltipContent={<code className="v2-mono">{ch.key}</code>}
                        />
                      );
                    })}
                  </div>
                </dd>
              </div>
            ) : null}

            {activatedJournalIds.length > 0 ? (
              <div className="v2-field-row">
                <dt>
                  {tLocale(locale, "v2.ui.32d133dd", "Activated Journals")}{" "}
                  <span className="v2-muted v2-num">
                    ({formatNumber(activatedJournalIds.length, locale, 0)})
                  </span>
                </dt>
                <dd>
                  <div className="v2-pill-flow">
                    {activatedJournalIds.map((jId) => {
                      const targetJ = byJournal.get(jId);
                      const exists = Boolean(targetJ);
                      const label = targetJ ? getJournalTitle(targetJ, locale, i18n.dataMessages) : jId;
                      const icon = targetJ ? resolveContentIconUrl(targetJ.icon, route.siteId) : "";
                      const interactive = canNavJournal && exists;
                      const targetPath = `/journal/${encodeURIComponent(jId)}`;
                      return (
                        <EntityPill
                          key={`aj:${jId}`}
                          colorGroup={11}
                          iconSrc={icon || undefined}
                          label={label}
                          interactive={interactive}
                          href={interactive ? buildHref(targetPath) : undefined}
                          onClick={interactive ? () => navigate(targetPath) : undefined}
                          tooltipTitle={label}
                          tooltipContent={<code className="v2-mono">{jId}</code>}
                        />
                      );
                    })}
                  </div>
                </dd>
              </div>
            ) : null}

            {triggeredEventIds.length > 0 ? (
              <div className="v2-field-row">
                <dt>
                  {t("board.decision.triggeredEvents", "Triggered Events")}{" "}
                  <span className="v2-muted v2-num">
                    ({formatNumber(triggeredEventIds.length, locale, 0)})
                  </span>
                </dt>
                <dd>
                  <div className="v2-pill-flow">
                    {triggeredEventIds.map((evId) => {
                      const ev = byEvent.get(evId);
                      const evExists = Boolean(ev);
                      const evTitle = ev ? getEventTitle(ev, locale, i18n) : evId;
                      const evIcon = ev ? resolveContentIconUrl(ev.icon, route.siteId) : "";
                      const evInteractive = canNavEvent && evExists;
                      const evHref = evInteractive ? buildHref(`/event/${encodeURIComponent(evId)}`) : undefined;
                      return (
                        <EntityPill
                          key={evId}
                          colorGroup={11}
                          iconSrc={evIcon || undefined}
                          label={evTitle}
                          interactive={evInteractive}
                          href={evHref}
                          onClick={
                            evInteractive ? () => navigate(`/event/${encodeURIComponent(evId)}`) : undefined
                          }
                          tooltipTitle={evTitle}
                          tooltipContent={
                            <>
                              <code className="v2-mono">{evId}</code>
                              {!evExists ? (
                                <p className="v2-muted" style={{ margin: "4px 0 0", fontSize: "12px" }}>
                                  {tLocale(locale, "v2.ui.6f530405", "Referenced in script, but no event definition exists in this dataset.")}
                                </p>
                              ) : null}
                            </>
                          }
                        />
                      );
                    })}
                  </div>
                </dd>
              </div>
            ) : null}
          </dl>
        </section>
      ) : null}

      {/* Layer 3: Mechanics & Script Interpreter (Single Shared Toolbar: Shown / Possible / When Taken / AI Weight) */}
      <section className="v2-soc-section">
        <h2>{t("board.decision.interpretedScript", "Mechanics & Script")}</h2>
        <PdxScriptCard
          sections={[]}
          scope="country"
          selfEntityKey={id}
          inline
          renderKey={`decision:${route.siteId}:${locale}:${id}`}
          customRenderer={(runtime) => runtime.renderDecisionInterpreterHtml?.(decision) || ""}
          trivialFallback={
            tLocale(locale, "v2.ui.f05a58dc", "No structured visibility, condition, or effect blocks on this decision.")
          }
        />
      </section>

      {/* Layer 3: Source & Collapsible Raw Script */}
      <section className="v2-soc-section v2-soc-verify-section">
        <div className="v2-soc-source-row">
          <span className="v2-muted">{t("board.content.source", "Source")}</span>
          <code className="v2-mono">
            {sourceFile || "—"}
            {sourceLine ? `:${sourceLine}` : ""}
          </code>
        </div>

        {formattedRaw ? (
          <>
            <details className="v2-soc-raw-fold">
              <summary className="v2-soc-raw-summary">
                <span>{t("board.content.raw", "Full Raw Script")}</span>
                <span className="v2-script-summary-actions">
                  <button
                    type="button"
                    className="v2-script-expand-btn"
                    title={t("v2.dialog.expandRawScript", "View full script in wide dialog")}
                    aria-label={t("v2.dialog.expandRawScript", "View full script in wide dialog")}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setRawModalOpen(true);
                    }}
                  >
                    <LucideIcon name="maximize-2" size={13} />
                  </button>
                  <LucideIcon name="code-xml" size={14} />
                </span>
              </summary>
              <div className="v2-soc-raw-body">
                <div className="v2-soc-raw-actions">
                  <button type="button" className="v2-btn is-sm" onClick={handleCopyRaw}>
                    <LucideIcon name={copiedRaw ? "check" : "copy"} size={13} />
                    <span>{copiedRaw ? t("v2.copied", "Copied") : tLocale(locale, "v2.ui.d1e448a8", "Copy script")}</span>
                  </button>
                  <button
                    type="button"
                    className="v2-btn is-sm"
                    onClick={() => setRawModalOpen(true)}
                  >
                    <LucideIcon name="maximize-2" size={13} />
                    <span>{t("v2.dialog.expandView", "Wide View")}</span>
                  </button>
                </div>
                <pre className="v2-soc-pre">{formattedRaw}</pre>
              </div>
            </details>
            <WideDialog
              open={rawModalOpen}
              onClose={() => setRawModalOpen(false)}
              title={`${namePlain} · ${t("board.content.raw", "Full Raw Script")}`}
              subtitle={sourceFile ? `${sourceFile}${sourceLine ? `:${sourceLine}` : ""}` : id}
              icon="code-xml"
              maxWidth={1080}
              headerActions={
                <button type="button" className="v2-btn is-sm" onClick={handleCopyRaw}>
                  <LucideIcon name={copiedRaw ? "check" : "copy"} size={13} />
                  <span>{copiedRaw ? t("v2.copied", "Copied") : tLocale(locale, "v2.ui.d1e448a8", "Copy script")}</span>
                </button>
              }
            >
              <pre className="v2-wide-raw-pre">{formattedRaw}</pre>
            </WideDialog>
          </>
        ) : null}
      </section>
    </article>
  );
}
