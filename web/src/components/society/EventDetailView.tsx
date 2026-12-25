import { isChineseLocale } from "@/core/locales-config";
import { useMemo, useRef, useState } from "react";
import { EntityPill } from "@/components/EntityPill";
import { LucideIcon } from "@/components/LucideIcon";
import { PdxScriptCard } from "@/components/PdxScriptCard";
import { WideDialog } from "@/components/WideDialog";
import { DynamicContentText } from "@/components/society/DynamicContentText";
import { useApp } from "@/core/app-context";
import { getCountryDisplayName } from "@/core/domain/country-engine";
import {
  formatContentScript,
  formatEventPlacement,
  formatReadableContentText,
  getDecisionName,
  getEventActivatedJournalIds,
  getEventDlcInfo,
  getEventFlavorKind,
  getEventGroupKey,
  getEventGroupTitle,
  getEventOptionRaw,
  getEventTextRaw,
  getEventTitle,
  getEventTypeLabel,
  getJournalTitle,
  getSocietyModChange,
  resolveContentIconUrl,
  type EventTriggerSourceRef,
  type UnifiedEventRecord,
} from "@/core/domain/society-engine";
import {
  findGalleryItemByEventMedia,
  getGalleryDlcIcon,
  getGalleryDlcLabel,
  loadGalleryManifest,
} from "@/core/domain/gallery-engine";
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

interface EventDetailViewProps {
  event: UnifiedEventRecord;
  byTag: ReadonlyMap<string, CountryRecord>;
  byEvent: ReadonlyMap<string, UnifiedEventRecord>;
  byJournal: ReadonlyMap<string, JournalEntryRecord>;
  byDecision: ReadonlyMap<string, DecisionRecord>;
  triggeredBy: ReadonlyArray<EventTriggerSourceRef>;
  byCharacter: ReadonlyMap<string, CharacterRecord>;
  characterRefs: CharacterRefs | null;
  byStateRegion: ReadonlyMap<string, StateRegionRecord>;
  byGeoRegion: ReadonlyMap<string, GeographicRegionRecord>;
  byLaw: ReadonlyMap<string, LawRecord>;
  onFilterByGroup: (groupKey: string) => void;
  onBack: () => void;
}

export function EventDetailView({
  event,
  byTag,
  byEvent,
  byJournal,
  byDecision,
  triggeredBy,
  byCharacter,
  characterRefs,
  byStateRegion,
  byGeoRegion,
  byLaw,
  onFilterByGroup,
  onBack,
}: EventDetailViewProps) {
  const { locale, route, manifest, i18n, navigate, buildHref, openLightbox, t } = useApp();
  const isEn = !isChineseLocale(locale);
  const [copiedRaw, setCopiedRaw] = useState(false);
  const [rawModalOpen, setRawModalOpen] = useState(false);
  const [flashedOptionIdx, setFlashedOptionIdx] = useState<number | null>(null);
  const optionCardRefs = useRef<Array<HTMLElement | null>>([]);
  const flashTimerRef = useRef<number | null>(null);

  const jumpToOption = (idx: number) => {
    const el = optionCardRefs.current[idx];
    if (!el) return;
    const scrollToCard = (behavior: ScrollBehavior) => {
      const node = optionCardRefs.current[idx];
      if (!node) return;
      const targetTop = Math.max(0, node.getBoundingClientRect().top + window.scrollY - 76);
      window.scrollTo({ top: targetTop, behavior });
    };
    const initialTop = Math.max(0, el.getBoundingClientRect().top + window.scrollY - 76);
    const distance = Math.abs(initialTop - window.scrollY);
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    scrollToCard(reduceMotion || distance > 2400 ? "auto" : "smooth");
    // Re-settle after any lazy PdxScriptCard blocks above this option expand on scroll
    for (const delay of [180, 460]) {
      window.setTimeout(() => {
        const node = optionCardRefs.current[idx];
        if (!node) return;
        const rect = node.getBoundingClientRect();
        if (Math.abs(rect.top - 76) > 80) {
          scrollToCard("auto");
        }
      }, delay);
    }
    setFlashedOptionIdx(idx);
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setFlashedOptionIdx(null), 1600);
  };

  const titleRaw = getEventTextRaw(event, "title", locale, i18n, event.key);
  const descRaw = getEventTextRaw(event, "desc", locale, i18n, "");
  const flavorRaw = getEventTextRaw(event, "flavor", locale, i18n, "");
  const groupKey = getEventGroupKey(event);
  const groupTitle = getEventGroupTitle(groupKey, event, locale, i18n);
  const typeLabel = getEventTypeLabel(event.event_type, locale, i18n);
  const flavorKind = getEventFlavorKind(event);
  const flavorKindShort =
    flavorKind === "flavor"
      ? tLocale(locale, "v2.ui.24224889", "Flavor Event")
      : tLocale(locale, "v2.ui.d49d5ff0", "Generic Event");
  const flavorKindFull =
    flavorKind === "flavor"
      ? t("board.event.flavorEvent", "Flavor event")
      : t("board.event.genericEvent", "Generic event");
  const iconUrl = resolveContentIconUrl(event.icon, route.siteId);
  const modChange = getSocietyModChange(event, route.siteId);
  const placementText = formatEventPlacement(event.placement, locale, byStateRegion, byTag, i18n);

  const canNavCountry = isRouteSupportedBySite(manifest, "/country");
  const canNavEvent = isRouteSupportedBySite(manifest, "/event");
  const canNavJournal = isRouteSupportedBySite(manifest, "/journal");
  const canNavDecision = isRouteSupportedBySite(manifest, "/decision");
  const canNavCharacter = isRouteSupportedBySite(manifest, "/character");
  const activatedJournalIds = useMemo(() => getEventActivatedJournalIds(event), [event]);

  const countryNameCtx = useMemo(
    () => ({ i18n, byTag, byStateRegion, byGeographicRegion: byGeoRegion, byLaw }),
    [i18n, byTag, byStateRegion, byGeoRegion, byLaw],
  );

  const relatedCharacters = useMemo(() => {
    const keys = characterRefs?.byEvent?.[event.key] || [];
    return keys
      .map((k) => byCharacter.get(k))
      .filter((ch): ch is CharacterRecord => Boolean(ch));
  }, [characterRefs, event.key, byCharacter]);

  const mediaItems = useMemo(() => {
    const out: Array<{ kind: "video" | "texture"; label: string; value: string }> = [];
    if (event.event_image?.video) {
      out.push({
        kind: "video",
        label: t("board.event.video", "Event Video"),
        value: event.event_image.video,
      });
    }
    if (event.event_image?.texture) {
      out.push({
        kind: "texture",
        label: t("board.event.texture", "Event Texture"),
        value: event.event_image.texture,
      });
    }
    return out;
  }, [event.event_image, isEn, t]);

  const handleOpenEventMedia = async (item: { kind: "video" | "texture"; value: string }) => {
    const galleryManifest = await loadGalleryManifest();
    const matched = findGalleryItemByEventMedia(galleryManifest, item.value, item.kind);
    if (matched && matched.fullUrl) {
      const relatedLinks = [
        {
          label: t("v2.gallery.openInGallery", "View in Art Gallery"),
          routePath: `/gallery?tab=${matched.category}&q=${encodeURIComponent(matched.videoKey || matched.fileName)}`,
          badge: t("v2.nav.gallery", "Art Gallery"),
        },
        ...(matched.eventIds || [])
          .filter((id) => id !== event.key)
          .slice(0, 6)
          .map((id) => {
            const evObj = byEvent.get(id);
            return {
              label: evObj ? getEventTitle(evObj, locale, i18n) : id,
              routePath: `/event/${encodeURIComponent(id)}`,
              badge: t("board.event.kind", "Event"),
            };
          }),
      ];
      openLightbox({
        items: [
          {
            src: matched.fullUrl,
            posterSrc: matched.posterUrl || matched.thumbUrl || undefined,
            caption: matched.titleEn || item.value,
            mediaType: matched.mediaType,
            width: matched.width,
            height: matched.height,
            durationSec: matched.durationSec,
            fileSizeBytes: matched.fileSizeBytes,
            dlcLabel: getGalleryDlcLabel(matched.dlcId, locale),
            dlcIconUrl: getGalleryDlcIcon(matched.dlcId),
            subtitle: matched.sourceRelPath,
            relatedLinks,
          },
        ],
        index: 0,
      });
      return;
    }
    navigate(`/gallery?tab=${item.kind === "video" ? "video" : "illustration"}&q=${encodeURIComponent(item.value)}`);
  };

  const rawScript = String(event.raw || "");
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

      {/* Layer 1: Scan Hero */}
      <header className="v2-soc-hero">
        <div className="v2-soc-hero-head">
          {iconUrl ? (
            <img className="v2-soc-hero-icon" src={iconUrl} alt="" />
          ) : null}
          <div className="v2-soc-hero-copy">
            <div className="v2-soc-hero-eyebrow">
              <span>{t("board.event.kind", "Event")}</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                className="v2-soc-eyebrow-btn"
                title={tLocale(locale, "v2.ui.46ad9db8", "Filter list to this event group")}
                onClick={() => onFilterByGroup(groupKey)}
              >
                {groupTitle}
              </button>
            </div>
            <h1>
              <DynamicContentText text={titleRaw} />
            </h1>
            {/* Strictly 26px aligned metadata strip; no 11 event theme tags per DESIGN_LANGUAGE 4.1.4 */}
            <div className="v2-soc-hero-meta">
              <code className="v2-mono">{event.key}</code>
              <span className="v2-soc-meta-chip">{typeLabel}</span>
              <span className="v2-soc-meta-chip" title={flavorKindFull}>
                {flavorKindShort}
              </span>
              <span className="v2-soc-meta-chip">
                {tLocale(locale, "v2.ui.dd5643f5", "Placement: ")}
                {placementText}
              </span>
              {event.duration ? (
                <span className="v2-soc-meta-chip v2-num">
                  {t("board.event.duration", tLocale(locale, "v2.ui.dfe8086c", "Duration: {v0}", { v0: event.duration }), {
                    value: event.duration,
                  })}
                </span>
              ) : null}
              {event.fire_only_once ? (
                <span className="v2-soc-meta-chip is-accent">
                  {tLocale(locale, "v2.ui.7ec03fb4", "One-time")}
                </span>
              ) : null}
              {event.dlc_ids.map((dlcId) => {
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
              {event.hidden ? (
                <span className="v2-soc-meta-chip is-hidden">
                  {t("board.event.hiddenMarker", "Hidden Event")}
                </span>
              ) : null}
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

      {event.hidden ? (
        <p className="v2-soc-callout">
          <LucideIcon name="eye-off" size={15} />
          <span>
            {t(
              "board.event.hiddenNote",
              "This is a hidden background event: it executes effects automatically without showing a popup dialog to the player.",
            )}
          </span>
        </p>
      ) : null}

      {/* Layer 2: Narrative Description, Flavor Quote & Visual Media Metadata */}
      {descRaw || flavorRaw || mediaItems.length > 0 ? (
        <section className="v2-soc-section">
          <h2>{tLocale(locale, "v2.ui.63130e3f", "Event Description")}</h2>
          {descRaw ? (
            <p className="v2-soc-prose">
              <DynamicContentText text={descRaw} />
            </p>
          ) : null}
          {flavorRaw ? (
            <blockquote className="v2-soc-flavor-quote">
              <DynamicContentText text={flavorRaw} />
            </blockquote>
          ) : null}
          {mediaItems.length > 0 ? (
            <div className="v2-soc-media-strip">
              {mediaItems.map((m) => (
                <button
                  key={`${m.label}:${m.value}`}
                  type="button"
                  className="v2-soc-media-chip is-interactive"
                  title={t("v2.gallery.previewEventMedia", "Preview in Media Lightbox")}
                  onClick={() => void handleOpenEventMedia(m)}
                >
                  <LucideIcon name={m.kind === "video" ? "play" : "image"} size={13} />
                  <span className="v2-muted">{m.label}:</span>
                  <code className="v2-mono">{m.value}</code>
                  <LucideIcon name="maximize-2" size={12} />
                </button>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Layer 2: Related Countries, Characters, Upstream Trigger Sources & Follow-Up Events */}
      {event.country_scope.length > 0 ||
      relatedCharacters.length > 0 ||
      triggeredBy.length > 0 ||
      activatedJournalIds.length > 0 ||
      event.triggered_event_ids.length > 0 ? (
        <section className="v2-soc-section">
          <h2>{tLocale(locale, "v2.ui.f529cae5", "Related Entities & Event Chain")}</h2>
          <dl className="v2-field-dl">
            {triggeredBy.length > 0 ? (
              <div className="v2-field-row">
                <dt>
                  {tLocale(locale, "v2.ui.66fdbbce", "Triggered By")}{" "}
                  <span className="v2-muted v2-num">
                    ({formatNumber(triggeredBy.length, locale, 0)})
                  </span>
                </dt>
                <dd>
                  <div className="v2-pill-flow">
                    {triggeredBy.map((src) => {
                      if (src.kind === "journal") {
                        const j = byJournal.get(src.id);
                        const label = j ? getJournalTitle(j, locale, i18n.dataMessages) : src.id;
                        const icon = j ? resolveContentIconUrl(j.icon, route.siteId) : "";
                        const targetPath = `/journal/${encodeURIComponent(src.id)}`;
                        return (
                          <EntityPill
                            key={`j:${src.id}`}
                            colorGroup={11}
                            iconSrc={icon || undefined}
                            label={label}
                            interactive={canNavJournal}
                            href={canNavJournal ? buildHref(targetPath) : undefined}
                            onClick={canNavJournal ? () => navigate(targetPath) : undefined}
                            tooltipTitle={`${tLocale(locale, "entity.journal", "Journal")} · ${label}`}
                            tooltipContent={<code className="v2-mono">{src.id}</code>}
                          />
                        );
                      }
                      if (src.kind === "decision") {
                        const d = byDecision.get(src.id);
                        const label = d ? getDecisionName(d, locale, i18n.dataMessages) : src.id;
                        const targetPath = `/decision/${encodeURIComponent(src.id)}`;
                        return (
                          <EntityPill
                            key={`d:${src.id}`}
                            colorGroup={11}
                            label={label}
                            interactive={canNavDecision}
                            href={canNavDecision ? buildHref(targetPath) : undefined}
                            onClick={canNavDecision ? () => navigate(targetPath) : undefined}
                            tooltipTitle={`${tLocale(locale, "entity.decision", "Decision")} · ${label}`}
                            tooltipContent={<code className="v2-mono">{src.id}</code>}
                          />
                        );
                      }
                      const upEv = byEvent.get(src.id);
                      const label = upEv ? getEventTitle(upEv, locale, i18n) : src.id;
                      const icon = upEv ? resolveContentIconUrl(upEv.icon, route.siteId) : "";
                      const targetPath = `/event/${encodeURIComponent(src.id)}`;
                      return (
                        <EntityPill
                          key={`e:${src.id}`}
                          colorGroup={11}
                          iconSrc={icon || undefined}
                          label={label}
                          interactive={canNavEvent}
                          href={canNavEvent ? buildHref(targetPath) : undefined}
                          onClick={canNavEvent ? () => navigate(targetPath) : undefined}
                          tooltipTitle={`${tLocale(locale, "v2.ui.4e89e8c3", "Event")} · ${label}`}
                          tooltipContent={<code className="v2-mono">{src.id}</code>}
                        />
                      );
                    })}
                  </div>
                </dd>
              </div>
            ) : null}
            {event.country_scope.length > 0 ? (
              <div className="v2-field-row">
                <dt>{t("board.event.countryScope", "Country Scope")}</dt>
                <dd>
                  <div className="v2-pill-flow">
                    {event.country_scope.map((tag) => {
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

            {event.triggered_event_ids.length > 0 ? (
              <div className="v2-field-row">
                <dt>
                  {t("board.event.triggeredEvents", "Triggered Events")}{" "}
                  <span className="v2-muted v2-num">
                    ({formatNumber(event.triggered_event_ids.length, locale, 0)})
                  </span>
                </dt>
                <dd>
                  <div className="v2-pill-flow">
                    {event.triggered_event_ids.map((evId) => {
                      const target = byEvent.get(evId);
                      const evExists = Boolean(target);
                      const evTitle = target ? getEventTitle(target, locale, i18n) : evId;
                      const evIcon = target ? resolveContentIconUrl(target.icon, route.siteId) : "";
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

      {/* Layer 3: Event Triggers & Immediate / After Effects (Single Shared Toolbar) */}
      <section className="v2-soc-section">
        <h2>{t("board.event.interpretedScript", "Mechanics & Trigger Script")}</h2>
        <PdxScriptCard
          sections={[]}
          scope={event.event_type === "state_event" ? "state" : "country"}
          selfEntityKey={event.key}
          inline
          renderKey={`event:${route.siteId}:${locale}:${event.key}`}
          customRenderer={(runtime) => runtime.renderEventInterpreterHtml?.(event) || ""}
          trivialFallback={t(
            "board.event.noScripts",
            "No standalone trigger or immediate script blocks (typically fired by a journal, decision, or another event).",
          )}
        />
      </section>

      {/* Layer 2/3: Event Options with Effects & AI Weights (W2) */}
      <section className="v2-soc-section">
        <div className="v2-soc-section-head">
          <h2>
            {t(
              "board.event.optionsTitle",
              tLocale(locale, "v2.ui.3b07502a", "Options ({v0})", { v0: event.options.length }),
              { count: formatNumber(event.options.length, locale, 0) },
            )}
          </h2>
        </div>

        {event.options.length >= 5 ? (
          <nav
            className="v2-soc-opt-nav"
            aria-label={tLocale(locale, "v2.ui.9060e0fc", "Quick jump to option")}
          >
            {event.options.map((option, idx) => {
              const optRaw = getEventOptionRaw(event, option, idx, locale, i18n);
              const optPlain = formatReadableContentText(optRaw, locale, i18n.dataMessages);
              return (
                <button
                  key={`jump:${option.name_key || idx}`}
                  type="button"
                  className={`v2-soc-opt-jump-btn ${option.default_option ? "is-default" : ""}`}
                  title={`${idx + 1}. ${optPlain}`}
                  onClick={() => jumpToOption(idx)}
                >
                  <span className="v2-soc-opt-jump-num v2-num">{idx + 1}</span>
                  <span className="v2-soc-opt-jump-label">{optPlain}</span>
                </button>
              );
            })}
          </nav>
        ) : null}

        {event.options.length === 0 ? (
          <p className="v2-muted" style={{ margin: 0 }}>
            {t("board.event.noOptions", "No selectable options.")}
          </p>
        ) : (
          <div className="v2-soc-option-stack">
            {event.options.map((option, idx) => {
              const optRaw = getEventOptionRaw(event, option, idx, locale, i18n);
              const optScript = String(option.script || option.raw || "").trim();
              return (
                <article
                  key={`${option.name_key || "opt"}:${idx}`}
                  ref={(node) => {
                    optionCardRefs.current[idx] = node;
                  }}
                  className={`v2-soc-option-card ${flashedOptionIdx === idx ? "is-flash" : ""}`}
                >
                  <header className="v2-soc-option-head">
                    <span className="v2-soc-option-num v2-num">{idx + 1}</span>
                    <strong className="v2-soc-option-title">
                      <DynamicContentText text={optRaw} />
                    </strong>
                    {option.default_option ? (
                      <span className="v2-tag is-accent">
                        {t("board.event.defaultOption", "Default Option")}
                      </span>
                    ) : null}
                    {option.name_key ? <code className="v2-mono v2-soc-option-key">{option.name_key}</code> : null}
                  </header>
                  <div className="v2-soc-option-body">
                    {optScript ? (
                      <PdxScriptCard
                        sections={[]}
                        scope={event.event_type === "state_event" ? "state" : "country"}
                        selfEntityKey={event.key}
                        inline
                        renderKey={`event-opt:${route.siteId}:${locale}:${event.key}:${idx}`}
                        customRenderer={(runtime) =>
                          runtime.renderEventOptionInterpreterHtml?.(event, option) || ""
                        }
                        trivialFallback={t(
                          "board.event.noOptionEffects",
                          "No additional script effects.",
                        )}
                      />
                    ) : (
                      <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                        {t("board.event.noOptionEffects", "No additional script effects.")}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Layer 3: Source & Collapsible Full Raw Script */}
      <section className="v2-soc-section v2-soc-verify-section">
        <div className="v2-soc-source-row">
          <span className="v2-muted">{t("board.event.source", "Source")}</span>
          <code className="v2-mono">
            {event.source_file || "—"}
            {event.source_line ? `:${event.source_line}` : ""}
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
              title={`${event.key} · ${t("board.content.raw", "Full Raw Script")}`}
              subtitle={
                event.source_file
                  ? `${event.source_file}${event.source_line ? `:${event.source_line}` : ""}`
                  : undefined
              }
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
