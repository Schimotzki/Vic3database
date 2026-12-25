import { useMemo, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard } from "@/components/PdxScriptCard";
import { WideDialog } from "@/components/WideDialog";
import { DynamicContentText } from "@/components/society/DynamicContentText";
import { useApp } from "@/core/app-context";
import { getCountryDisplayName } from "@/core/domain/country-engine";
import {
  extractJournalMechanicsSummary,
  formatContentScript,
  formatTimeoutLabel,
  getDecisionName,
  getEventDlcInfo,
  getEventTitle,
  getJournalActivatedJournalIds,
  getJournalDlcIds,
  getJournalGroupKey,
  getJournalGroupName,
  getJournalId,
  getJournalLocaleField,
  getJournalTitle,
  getSocietyModChange,
  resolveContentIconUrl,
  type JournalActivationSourceRef,
  type UnifiedEventRecord,
} from "@/core/domain/society-engine";
import { entityText, formatNumber, tLocale } from "@/core/i18n";
import { isRouteSupportedBySite } from "@/core/site-manifest";
import type {
  CharacterRecord,
  CharacterRefs,
  CountryRecord,
  DecisionRecord,
  JournalEntryRecord,
  LawRecord,
  StateRegionRecord,
  GeographicRegionRecord,
} from "@/core/types";

interface JournalDetailViewProps {
  journal: JournalEntryRecord;
  journalEntryGroups: ReadonlyArray<Record<string, unknown>>;
  byTag: ReadonlyMap<string, CountryRecord>;
  byJournal: ReadonlyMap<string, JournalEntryRecord>;
  byEvent: ReadonlyMap<string, UnifiedEventRecord>;
  byDecision: ReadonlyMap<string, DecisionRecord>;
  activatedBy: ReadonlyArray<JournalActivationSourceRef>;
  byCharacter: ReadonlyMap<string, CharacterRecord>;
  characterRefs: CharacterRefs | null;
  byStateRegion: ReadonlyMap<string, StateRegionRecord>;
  byGeoRegion: ReadonlyMap<string, GeographicRegionRecord>;
  byLaw: ReadonlyMap<string, LawRecord>;
  onFilterByGroup: (groupKey: string) => void;
  onBack: () => void;
}

export function JournalDetailView({
  journal,
  journalEntryGroups,
  byTag,
  byJournal,
  byEvent,
  byDecision,
  activatedBy,
  byCharacter,
  characterRefs,
  byStateRegion,
  byGeoRegion,
  byLaw,
  onFilterByGroup,
  onBack,
}: JournalDetailViewProps) {
  const { locale, route, manifest, i18n, navigate, buildHref, t } = useApp();
  const [copiedRaw, setCopiedRaw] = useState(false);
  const [rawModalOpen, setRawModalOpen] = useState(false);

  const id = getJournalId(journal);
  const titleRaw = getJournalLocaleField(journal, "name", locale, i18n.dataMessages, id);
  const titlePlain = getJournalTitle(journal, locale, i18n.dataMessages);
  const reasonRaw = getJournalLocaleField(journal, "reason", locale, i18n.dataMessages, "");
  const groupKey = getJournalGroupKey(journal);
  const groupName = getJournalGroupName(groupKey, journalEntryGroups, locale, i18n.dataMessages);
  const iconUrl = resolveContentIconUrl(journal.icon, route.siteId);
  const modChange = getSocietyModChange(journal, route.siteId);
  const mechanics = useMemo(() => extractJournalMechanicsSummary(journal), [journal]);
  const dlcIds = useMemo(() => getJournalDlcIds(journal), [journal]);
  const activatedJournalIds = useMemo(() => getJournalActivatedJournalIds(journal), [journal]);

  const canNavCountry = isRouteSupportedBySite(manifest, "/country");
  const canNavJournal = isRouteSupportedBySite(manifest, "/journal");
  const canNavEvent = isRouteSupportedBySite(manifest, "/event");
  const canNavDecision = isRouteSupportedBySite(manifest, "/decision");
  const canNavCharacter = isRouteSupportedBySite(manifest, "/character");

  const countryNameCtx = useMemo(
    () => ({ i18n, byTag, byStateRegion, byGeographicRegion: byGeoRegion, byLaw }),
    [i18n, byTag, byStateRegion, byGeoRegion, byLaw],
  );

  const relatedCharacters = useMemo(() => {
    const keys = characterRefs?.byJournal?.[id] || [];
    return keys
      .map((k) => byCharacter.get(k))
      .filter((ch): ch is CharacterRecord => Boolean(ch));
  }, [characterRefs, id, byCharacter]);

  const sourceFile = String((journal as { source_file?: string }).source_file || "");
  const sourceLine = (journal as { source_line?: number | string }).source_line;
  const rawScript = String((journal as { raw?: string }).raw || "");
  const formattedRaw = useMemo(() => formatContentScript(rawScript), [rawScript]);

  const pulseLabels = mechanics.pulses.map((p) => {
    if (p === "weekly") return tLocale(locale, "v2.ui.08780907", "Weekly pulse");
    if (p === "monthly") return tLocale(locale, "v2.ui.86ebba06", "Monthly pulse");
    return tLocale(locale, "v2.ui.4bd5ea91", "Yearly pulse");
  });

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

      {/* Layer 1: Scan Hero */}
      <header className="v2-soc-hero">
        <div className="v2-soc-hero-head">
          {iconUrl ? (
            <img className="v2-soc-hero-icon" src={iconUrl} alt="" />
          ) : null}
          <div className="v2-soc-hero-copy">
            <div className="v2-soc-hero-eyebrow">
              <span>{t("board.journal.kind", "Journal Entry")}</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                className="v2-soc-eyebrow-btn"
                title={tLocale(locale, "v2.ui.5a48cbc2", "Filter list to this journal group")}
                onClick={() => onFilterByGroup(groupKey)}
              >
                {groupName}
              </button>
            </div>
            <h1>
              <DynamicContentText text={titleRaw || titlePlain} />
            </h1>
            <div className="v2-soc-hero-meta">
              <code className="v2-mono">{id}</code>
              {mechanics.hasProgressbar ? (
                <span className="v2-soc-meta-chip is-accent">
                  {tLocale(locale, "v2.ui.deb1de53", "Progress Bar")}
                </span>
              ) : null}
              {mechanics.timeoutRaw ? (
                <span className="v2-soc-meta-chip">
                  {tLocale(locale, "v2.ui.a81ac344", "Timeout: ")}
                  {formatTimeoutLabel(mechanics.timeoutDays, mechanics.timeoutRaw, locale)}
                </span>
              ) : null}
              {pulseLabels.map((lbl) => (
                <span key={lbl} className="v2-soc-meta-chip">
                  {lbl}
                </span>
              ))}
              {mechanics.outcomeCount > 0 ? (
                <span className="v2-soc-meta-chip v2-num">
                  {tLocale(locale, "v2.ui.55e420eb", "{v0} outcome{v1}", { v0: mechanics.outcomeCount, v1: mechanics.outcomeCount > 1 ? "s" : "" })}
                </span>
              ) : null}
              {mechanics.scriptedButtons.length > 0 ? (
                <span className="v2-soc-meta-chip v2-num">
                  {tLocale(locale, "v2.ui.111fcf96", "{v0} button{v1}", { v0: mechanics.scriptedButtons.length, v1: mechanics.scriptedButtons.length > 1 ? "s" : "" })}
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

      {/* Layer 2: Narrative & Related Entities */}
      {reasonRaw ? (
        <section className="v2-soc-section">
          <h2>{t("board.journal.reason", "Description")}</h2>
          <p className="v2-soc-prose">
            <DynamicContentText text={reasonRaw} />
          </p>
        </section>
      ) : null}

      {activatedBy.length > 0 ||
      mechanics.countryScope.length > 0 ||
      relatedCharacters.length > 0 ||
      activatedJournalIds.length > 0 ||
      mechanics.triggeredEventIds.length > 0 ? (
        <section className="v2-soc-section">
          <h2>{tLocale(locale, "v2.ui.6be472a3", "Related Entities & Event Chain")}</h2>
          <dl className="v2-field-dl">
            {activatedBy.length > 0 ? (
              <div className="v2-field-row">
                <dt>
                  {tLocale(locale, "v2.ui.676ed6db", "Activated By")}{" "}
                  <span className="v2-muted v2-num">
                    ({formatNumber(activatedBy.length, locale, 0)})
                  </span>
                </dt>
                <dd>
                  <div className="v2-pill-flow">
                    {activatedBy.map((src) => {
                      if (src.kind === "decision") {
                        const d = byDecision.get(src.id);
                        const label = d ? getDecisionName(d, locale, i18n.dataMessages) : src.id;
                        const interactive = canNavDecision && Boolean(d);
                        const targetPath = `/decision/${encodeURIComponent(src.id)}`;
                        return (
                          <EntityPill
                            key={`d:${src.id}`}
                            colorGroup={11}
                            label={label}
                            interactive={interactive}
                            href={interactive ? buildHref(targetPath) : undefined}
                            onClick={interactive ? () => navigate(targetPath) : undefined}
                            tooltipTitle={`${tLocale(locale, "entity.decision", "Decision")} · ${label}`}
                            tooltipContent={<code className="v2-mono">{src.id}</code>}
                          />
                        );
                      }
                      if (src.kind === "journal") {
                        const upJ = byJournal.get(src.id);
                        const label = upJ ? getJournalTitle(upJ, locale, i18n.dataMessages) : src.id;
                        const icon = upJ ? resolveContentIconUrl(upJ.icon, route.siteId) : "";
                        const interactive = canNavJournal && Boolean(upJ);
                        const targetPath = `/journal/${encodeURIComponent(src.id)}`;
                        return (
                          <EntityPill
                            key={`j:${src.id}`}
                            colorGroup={11}
                            iconSrc={icon || undefined}
                            label={label}
                            interactive={interactive}
                            href={interactive ? buildHref(targetPath) : undefined}
                            onClick={interactive ? () => navigate(targetPath) : undefined}
                            tooltipTitle={`${tLocale(locale, "v2.ui.e7460236", "Journal")} · ${label}`}
                            tooltipContent={<code className="v2-mono">{src.id}</code>}
                          />
                        );
                      }
                      const upEv = byEvent.get(src.id);
                      const label = upEv ? getEventTitle(upEv, locale, i18n) : src.id;
                      const icon = upEv ? resolveContentIconUrl(upEv.icon, route.siteId) : "";
                      const interactive = canNavEvent && Boolean(upEv);
                      const targetPath = `/event/${encodeURIComponent(src.id)}`;
                      return (
                        <EntityPill
                          key={`e:${src.id}`}
                          colorGroup={11}
                          iconSrc={icon || undefined}
                          label={label}
                          interactive={interactive}
                          href={interactive ? buildHref(targetPath) : undefined}
                          onClick={interactive ? () => navigate(targetPath) : undefined}
                          tooltipTitle={`${tLocale(locale, "v2.ui.049a7f60", "Event")} · ${label}`}
                          tooltipContent={<code className="v2-mono">{src.id}</code>}
                        />
                      );
                    })}
                  </div>
                </dd>
              </div>
            ) : null}

            {mechanics.countryScope.length > 0 ? (
              <div className="v2-field-row">
                <dt>{t("board.event.countryScope", "Country Scope")}</dt>
                <dd>
                  <div className="v2-pill-flow">
                    {mechanics.countryScope.map((tag) => {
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

            {mechanics.triggeredEventIds.length > 0 ? (
              <div className="v2-field-row">
                <dt>
                  {t("board.journal.triggeredEvents", "Triggered Events")}{" "}
                  <span className="v2-muted v2-num">
                    ({formatNumber(mechanics.triggeredEventIds.length, locale, 0)})
                  </span>
                </dt>
                <dd>
                  <div className="v2-pill-flow">
                    {mechanics.triggeredEventIds.map((evId) => {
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

      {/* Layer 3: Mechanics & Script Interpreter (Single Shared Toolbar) */}
      <section className="v2-soc-section">
        <h2>{t("board.journal.interpretedScript", "Mechanics & Script")}</h2>
        <PdxScriptCard
          sections={[]}
          scope="country"
          selfEntityKey={id}
          inline
          renderKey={`journal:${route.siteId}:${locale}:${id}`}
          customRenderer={(runtime) => runtime.renderJournalInterpreterHtml?.(journal) || ""}
          trivialFallback={
            tLocale(locale, "v2.ui.5eeebd38", "No structured trigger or effect script blocks defined on this journal entry.")
          }
        />
      </section>

      {/* Layer 3: Source File & Collapsible Raw Script */}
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
              title={`${titlePlain} · ${t("board.content.raw", "Full Raw Script")}`}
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
