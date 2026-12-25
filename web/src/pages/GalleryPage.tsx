import { useCallback, useEffect, useMemo, useState } from "react";
import type { LightboxImageItem, LightboxRelatedLink } from "@/components/ImageLightbox";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import { resolveCharacterPortrait } from "@/core/domain/character-engine";
import {
  filterGalleryManifestItems,
  formatGalleryDuration,
  formatGalleryFileSize,
  GALLERY_DLC_CATALOG,
  getGalleryDlcIcon,
  getGalleryDlcLabel,
  getGallerySubCategoryLabel,
  loadGalleryManifest,
  type GalleryAspectFilter,
  type GalleryManifest,
  type GalleryManifestItem,
  type GalleryTabKey,
  type GalleryVideoSubFilter,
} from "@/core/domain/gallery-engine";
import {
  getCombatUnitImageUrl,
  getMilitaryDisplayName,
  getShipImageUrl,
} from "@/core/domain/military-engine";
import { getEventTitle, getJournalTitle, mergeUnifiedEvents } from "@/core/domain/society-engine";
import { assetUrl, entityText, formatNumber, tLocale } from "@/core/i18n";
import { isRouteSupportedBySite, siteDisplayTitle } from "@/core/site-manifest";
import type {
  CharacterRecord,
  CombatUnitTypeRecord,
  JournalEntryRecord,
  ShipTypeRecord,
} from "@/core/types";
import "@/styles/gallery.css";

const VALID_TABS: readonly GalleryTabKey[] = [
  "loadingscreen",
  "video",
  "illustration",
  "portrait",
  "military",
];

const PAGE_BATCH_SIZE = 48;

interface PortraitGalleryEntry {
  key: string;
  name: string;
  countryTag: string;
  countryName: string;
  thumbUrl: string;
  fullUrl: string;
  roles: string[];
  score: number;
}

interface MilitaryGalleryEntry {
  id: string;
  branch: "army" | "navy";
  unitKey: string;
  name: string;
  subLabel: string;
  imageUrl: string;
  routePath: string;
}

interface VideoCardProps {
  item: GalleryManifestItem;
  title: string;
  dlcLabel: string;
  dlcIcon?: string;
  subLabel: string;
  relatedEventLinks: LightboxRelatedLink[];
  onOpen: () => void;
  onNavigateLink: (routePath: string) => void;
  buildHref: (routePath: string) => string;
  t: (key: string, fallback?: string) => string;
}

function VideoGalleryCard({
  item,
  title,
  dlcLabel,
  dlcIcon,
  subLabel,
  relatedEventLinks,
  onOpen,
  onNavigateLink,
  buildHref,
  t,
}: VideoCardProps) {
  const [hovered, setHovered] = useState(false);
  const canPreview = Boolean(item.ready && item.fullUrl);
  const durationLabel = formatGalleryDuration(item.durationSec);
  const sizeLabel = formatGalleryFileSize(item.fileSizeBytes);

  return (
    <article
      className={`v2-gallery-card is-video ${item.subCategory === "menu" ? "is-menu-video" : ""}`}
      data-custom-lightbox="1"
    >
      <button
        type="button"
        className="v2-gallery-media-btn"
        aria-label={title}
        onMouseEnter={() => {
          if (canPreview) setHovered(true);
        }}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => {
          if (canPreview) setHovered(true);
        }}
        onBlur={() => setHovered(false)}
        onClick={onOpen}
      >
        {item.thumbUrl || item.posterUrl ? (
          <img
            className="v2-gallery-media-img"
            src={item.thumbUrl || item.posterUrl}
            alt={title}
            loading="lazy"
          />
        ) : (
          <div className="v2-gallery-placeholder">
            <LucideIcon name="film" size={22} />
            <span>{t("v2.gallery.videoPending", "Video encoding pending")}</span>
          </div>
        )}
        {hovered && canPreview ? (
          <video
            className="v2-gallery-media-video"
            src={item.fullUrl}
            poster={item.posterUrl || item.thumbUrl || undefined}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
          />
        ) : null}
        <div className="v2-gallery-badges-tl">
          <span className="v2-gallery-badge is-mp4">MP4</span>
          {durationLabel ? (
            <span className="v2-gallery-badge tnum">{durationLabel}</span>
          ) : null}
        </div>
        {sizeLabel ? (
          <div className="v2-gallery-badges-tr">
            <span className="v2-gallery-badge tnum">{sizeLabel}</span>
          </div>
        ) : null}
        <span className="v2-gallery-play-hint" aria-hidden="true">
          <LucideIcon name="play" size={14} />
        </span>
      </button>

      <div className="v2-gallery-card-body">
        <h3 className="v2-gallery-card-title" title={title}>
          {title}
        </h3>
        <div className="v2-gallery-card-meta">
          <span className="v2-gallery-dlc-chip">
            {dlcIcon ? <img src={dlcIcon} alt="" loading="lazy" /> : null}
            <span>{dlcLabel}</span>
          </span>
          {subLabel ? <span>· {subLabel}</span> : null}
          {item.width && item.height ? (
            <span className="tnum">
              · {item.width}×{item.height}
            </span>
          ) : null}
        </div>
        {relatedEventLinks.length > 0 ? (
          <div className="v2-gallery-card-links">
            <a
              href={buildHref(relatedEventLinks[0].routePath)}
              className="v2-gallery-entity-link"
              title={relatedEventLinks[0].label}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onNavigateLink(relatedEventLinks[0].routePath);
              }}
            >
              <LucideIcon name="scroll-text" size={12} />
              <span>{relatedEventLinks[0].label}</span>
            </a>
            {relatedEventLinks.length > 1 ? (
              <span className="v2-muted tnum" style={{ fontSize: "12px" }}>
                +{relatedEventLinks.length - 1}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}

export function GalleryPage() {
  const {
    route,
    manifest: siteManifest,
    locale,
    dataset,
    i18n,
    ensureChunks,
    navigate,
    buildHref,
    openLightbox,
    t,
  } = useApp();

  const initialTab = (() => {
    const raw = (route.query.get("tab") || "").trim() as GalleryTabKey;
    return VALID_TABS.includes(raw) ? raw : "loadingscreen";
  })();

  const [activeTab, setActiveTab] = useState<GalleryTabKey>(initialTab);
  const [query, setQuery] = useState(() => route.query.get("q") || "");
  const [dlcFilter, setDlcFilter] = useState(() => route.query.get("dlc") || "all");
  const [aspectFilter, setAspectFilter] = useState<GalleryAspectFilter>(
    () => (route.query.get("aspect") as GalleryAspectFilter) || "all",
  );
  const [videoSubFilter, setVideoSubFilter] = useState<GalleryVideoSubFilter>("all");
  const [illSubFilter, setIllSubFilter] = useState<string>("all");
  const [militaryBranch, setMilitaryBranch] = useState<"all" | "army" | "navy">("all");
  const [portraitLimit, setPortraitLimit] = useState(PAGE_BATCH_SIZE);

  const [galleryManifest, setGalleryManifest] = useState<GalleryManifest | null>(null);
  const [loadingManifest, setLoadingManifest] = useState(true);
  const [chunkLoading, setChunkLoading] = useState(false);

  // Sync tab/query when URL changes externally (e.g. jump from EventDetailView)
  useEffect(() => {
    const qTab = (route.query.get("tab") || "").trim() as GalleryTabKey;
    if (qTab && VALID_TABS.includes(qTab) && qTab !== activeTab) {
      setActiveTab(qTab);
    }
    const qSearch = route.query.get("q");
    if (qSearch !== null && qSearch !== query) {
      setQuery(qSearch);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.query]);

  // Document title per AGENTS.md / AGENT_WORKFLOW.md §3.4
  useEffect(() => {
    const pageLabel = t("v2.gallery.pageTitle", "Art Gallery & Wallpapers");
    document.title = `${pageLabel} - ${siteDisplayTitle(siteManifest, locale)}`;
  }, [siteManifest, locale, t]);

  // Load gallery manifest lazily on mount
  useEffect(() => {
    let cancelled = false;
    setLoadingManifest(true);
    loadGalleryManifest().then((data) => {
      if (cancelled) return;
      setGalleryManifest(data);
      setLoadingManifest(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Lazily ensure relevant data chunks only when needed
  useEffect(() => {
    let cancelled = false;
    const needed: string[] = [];
    if (activeTab === "video" || activeTab === "illustration") {
      needed.push("content", "events");
    } else if (activeTab === "portrait") {
      needed.push("character", "country");
    } else if (activeTab === "military") {
      needed.push("military");
    }
    if (needed.length === 0) return;
    setChunkLoading(true);
    ensureChunks(needed)
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setChunkLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, ensureChunks]);

  const canNavEvent = isRouteSupportedBySite(siteManifest, "/event");
  const canNavJournal = isRouteSupportedBySite(siteManifest, "/journal");
  const canNavCharacter = isRouteSupportedBySite(siteManifest, "/character");
  const canNavMilitary = isRouteSupportedBySite(siteManifest, "/military/army");

  const eventsById = useMemo(() => {
    const list = mergeUnifiedEvents(dataset?.events || [], dataset?.contentEvents || []);
    return new Map(list.map((ev) => [ev.key, ev]));
  }, [dataset?.events, dataset?.contentEvents]);

  const journalsById = useMemo(() => {
    const map = new Map<string, JournalEntryRecord>();
    for (const j of dataset?.journalEntries || []) {
      if (j.id) map.set(j.id, j);
    }
    return map;
  }, [dataset?.journalEntries]);

  const countriesByTag = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of dataset?.countries || []) {
      map.set(c.tag, entityText(i18n, c, "name", c.tag));
    }
    return map;
  }, [dataset?.countries, i18n]);

  const isVcSite = siteManifest.id === "victorian-century";

  // Build available DLC dropdown options for the current manifest tab
  const dlcOptions = useMemo(() => {
    if (!galleryManifest || (activeTab !== "loadingscreen" && activeTab !== "video" && activeTab !== "illustration")) {
      return [];
    }
    const ids = new Set<string>();
    for (const item of galleryManifest.items) {
      if (item.category !== activeTab) continue;
      if (item.siteScope === "vc" && !isVcSite) continue;
      ids.add(item.dlcId);
    }
    return [...ids].sort((a, b) => {
      if (a === "base") return -1;
      if (b === "base") return 1;
      return a.localeCompare(b);
    });
  }, [galleryManifest, activeTab, isVcSite]);

  const illustrationSubOptions = useMemo(() => {
    if (!galleryManifest) return [];
    const subs = new Set<string>();
    for (const item of galleryManifest.items) {
      if (item.category !== "illustration") continue;
      if (item.siteScope === "vc" && !isVcSite) continue;
      if (item.subCategory) subs.add(item.subCategory);
    }
    return [...subs].sort();
  }, [galleryManifest, isVcSite]);

  const getItemRelatedLinks = useCallback(
    (item: GalleryManifestItem): LightboxRelatedLink[] => {
      const links: LightboxRelatedLink[] = [];
      if (canNavEvent && item.eventIds?.length) {
        for (const eid of item.eventIds) {
          const ev = eventsById.get(eid);
          links.push({
            label: ev ? getEventTitle(ev, locale, i18n) : eid,
            routePath: `/event/${encodeURIComponent(eid)}`,
            badge: t("board.event.kind", "Event"),
          });
        }
      }
      if (canNavJournal && item.journalIds?.length) {
        for (const jid of item.journalIds) {
          const je = journalsById.get(jid);
          links.push({
            label: je ? getJournalTitle(je, locale, i18n.dataMessages) : jid,
            routePath: `/journal/${encodeURIComponent(jid)}`,
            badge: t("entity.journal", "Journal"),
          });
        }
      }
      return links;
    },
    [canNavEvent, canNavJournal, eventsById, journalsById, locale, i18n, t],
  );

  // Filtered manifest items (loadingscreen / video / illustration)
  const filteredManifestItems = useMemo(() => {
    if (!galleryManifest) return [];
    if (activeTab !== "loadingscreen" && activeTab !== "video" && activeTab !== "illustration") {
      return [];
    }
    return filterGalleryManifestItems({
      items: galleryManifest.items,
      category: activeTab,
      siteId: route.siteId,
      dlc: dlcFilter,
      aspect: aspectFilter,
      videoSub: videoSubFilter,
      illustrationSub: illSubFilter,
      query,
      extraSearchText: (item) => {
        const parts: string[] = [];
        for (const eid of item.eventIds || []) {
          const ev = eventsById.get(eid);
          if (ev) parts.push(getEventTitle(ev, locale, i18n));
        }
        for (const jid of item.journalIds || []) {
          const je = journalsById.get(jid);
          if (je) parts.push(getJournalTitle(je, locale, i18n.dataMessages));
        }
        return parts.join(" ");
      },
    });
  }, [
    galleryManifest,
    activeTab,
    route.siteId,
    dlcFilter,
    aspectFilter,
    videoSubFilter,
    illSubFilter,
    query,
    eventsById,
    journalsById,
    locale,
    i18n,
  ]);

  // Portrait gallery items (reusing existing site character portraits)
  const portraitEntries = useMemo<PortraitGalleryEntry[]>(() => {
    if (activeTab !== "portrait" || !dataset?.characters || !dataset?.characterPortraits) return [];
    const portraitsMap = dataset.characterPortraits;
    const refs = dataset.characterRefs;
    const seen = new Set<string>();
    const out: PortraitGalleryEntry[] = [];
    for (const ch of dataset.characters as CharacterRecord[]) {
      const resolved = resolveCharacterPortrait(ch, portraitsMap, route.siteId);
      if (!resolved) continue;
      if (seen.has(resolved.portrait)) continue;
      seen.add(resolved.portrait);

      const name = entityText(i18n, ch, "name", ch.key);
      const tag = String(ch.country_tag || ch.country || "").trim();
      const countryName = tag ? countriesByTag.get(tag) || tag : "";
      const roles = Array.isArray(ch.roles) ? ch.roles : [];
      const refWeight =
        (refs?.byEvent ? Object.values(refs.byEvent).filter((arr) => arr.includes(ch.key)).length : 0) +
        (ch.is_ruler || roles.includes("ruler") ? 3 : 0) +
        (roles.includes("agitator") ? 2 : 0) +
        (ch.historical ? 1 : 0);

      out.push({
        key: ch.key,
        name,
        countryTag: tag,
        countryName,
        thumbUrl: resolved.thumb,
        fullUrl: resolved.portrait,
        roles,
        score: refWeight,
      });
    }
    out.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    return out;
  }, [activeTab, dataset?.characters, dataset?.characterPortraits, dataset?.characterRefs, route.siteId, i18n, countriesByTag]);

  const filteredPortraits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return portraitEntries;
    return portraitEntries.filter((p) =>
      `${p.name}\n${p.key}\n${p.countryTag}\n${p.countryName}\n${p.roles.join(" ")}`
        .toLowerCase()
        .includes(q),
    );
  }, [portraitEntries, query]);

  // Military gallery items (Army cultural unit illustrations + Naval ship class illustrations)
  const militaryEntries = useMemo<MilitaryGalleryEntry[]>(() => {
    if (activeTab !== "military") return [];
    const out: MilitaryGalleryEntry[] = [];
    const seenSrc = new Set<string>();

    for (const unit of (dataset?.combatUnitTypes || []) as CombatUnitTypeRecord[]) {
      const unitName = getMilitaryDisplayName(unit, i18n);
      const images = unit.combat_unit_images || [];
      if (images.length > 0) {
        for (const img of images) {
          if (!img.site_path) continue;
          const url = assetUrl(img.site_path);
          if (seenSrc.has(url)) continue;
          seenSrc.add(url);
          const variantTag =
            img.is_fallback || !img.graphics?.length
              ? t("v2.gallery.militaryDefault", "Default")
              : img.graphics.join(", ");
          out.push({
            id: `army:${unit.key}:${variantTag}`,
            branch: "army",
            unitKey: unit.key,
            name: unitName,
            subLabel: variantTag,
            imageUrl: url,
            routePath: `/military/army/${encodeURIComponent(unit.key)}`,
          });
        }
      } else {
        const url = getCombatUnitImageUrl(unit);
        if (url && !seenSrc.has(url)) {
          seenSrc.add(url);
          out.push({
            id: `army:${unit.key}`,
            branch: "army",
            unitKey: unit.key,
            name: unitName,
            subLabel: t("v2.gallery.branchArmy", "Army"),
            imageUrl: url,
            routePath: `/military/army/${encodeURIComponent(unit.key)}`,
          });
        }
      }
    }

    for (const ship of (dataset?.shipTypes || []) as ShipTypeRecord[]) {
      const shipName = getMilitaryDisplayName(ship, i18n);
      const url = getShipImageUrl(ship);
      if (!url || seenSrc.has(url)) continue;
      seenSrc.add(url);
      out.push({
        id: `navy:${ship.key}`,
        branch: "navy",
        unitKey: ship.key,
        name: shipName,
        subLabel: t("v2.gallery.branchNavy", "Navy"),
        imageUrl: url,
        routePath: `/military/navy/${encodeURIComponent(ship.key)}`,
      });
    }
    return out;
  }, [activeTab, dataset?.combatUnitTypes, dataset?.shipTypes, i18n, t]);

  const filteredMilitary = useMemo(() => {
    const q = query.trim().toLowerCase();
    return militaryEntries.filter((m) => {
      if (militaryBranch !== "all" && m.branch !== militaryBranch) return false;
      if (q) {
        return `${m.name}\n${m.unitKey}\n${m.subLabel}\n${m.branch}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [militaryEntries, militaryBranch, query]);

  const tabCounts = useMemo(() => {
    const ls = galleryManifest?.counts.loadingscreen ?? 0;
    const vid = galleryManifest?.counts.video ?? 0;
    const ill =
      (galleryManifest?.counts.illustration ?? 0) -
      (isVcSite ? 0 : (galleryManifest?.counts.vcExclusive ?? 0));
    const port =
      portraitEntries.length ||
      dataset?.index?.chunks?.character?.counts?.characterPortraits ||
      0;
    const mil = militaryEntries.length || 0;
    return { loadingscreen: ls, video: vid, illustration: Math.max(0, ill), portrait: port, military: mil };
  }, [galleryManifest, isVcSite, portraitEntries.length, dataset?.index?.chunks?.character?.counts?.characterPortraits, militaryEntries.length]);

  const handleTabSwitch = (nextTab: GalleryTabKey) => {
    setActiveTab(nextTab);
    setDlcFilter("all");
    setAspectFilter("all");
    setVideoSubFilter("all");
    setIllSubFilter("all");
    setMilitaryBranch("all");
    setPortraitLimit(PAGE_BATCH_SIZE);
  };

  const openManifestLightbox = (index: number) => {
    const lbItems: LightboxImageItem[] = filteredManifestItems
      .filter((it) => Boolean(it.fullUrl))
      .map((it) => {
        const dlcLabel = getGalleryDlcLabel(it.dlcId, locale);
        const dlcIconUrl = getGalleryDlcIcon(it.dlcId);
        const relatedLinks = getItemRelatedLinks(it);
        const caption =
          it.category === "loadingscreen"
            ? `${dlcLabel} · ${it.titleEn || it.fileName}`
            : it.titleEn || it.fileName;
        return {
          src: it.fullUrl,
          fallbackSrc: it.thumbUrl || undefined,
          posterSrc: it.posterUrl || it.thumbUrl || undefined,
          caption,
          mediaType: it.mediaType,
          width: it.width,
          height: it.height,
          durationSec: it.durationSec,
          fileSizeBytes: it.fileSizeBytes,
          dlcLabel,
          dlcIconUrl,
          subtitle: it.sourceRelPath,
          relatedLinks,
        };
      });
    const clickedItem = filteredManifestItems[index];
    if (!clickedItem || !clickedItem.fullUrl) return;
    const targetIdx = lbItems.findIndex((x) => x.src === clickedItem.fullUrl);
    openLightbox({ items: lbItems, index: Math.max(0, targetIdx) });
  };

  const openPortraitLightbox = (index: number) => {
    const slice = filteredPortraits.slice(0, portraitLimit);
    const lbItems: LightboxImageItem[] = slice.map((p) => ({
      src: p.fullUrl,
      fallbackSrc: p.thumbUrl,
      caption: p.countryName ? `${p.name} · ${p.countryName}` : p.name,
      mediaType: "image",
      subtitle: p.key,
      relatedLinks: canNavCharacter
        ? [
            {
              label: p.name,
              routePath: `/character/${encodeURIComponent(p.key)}`,
              badge: t("nav.character", "Character"),
            },
          ]
        : undefined,
    }));
    openLightbox({ items: lbItems, index });
  };

  const openMilitaryLightbox = (index: number) => {
    const lbItems: LightboxImageItem[] = filteredMilitary.map((m) => ({
      src: m.imageUrl,
      caption: `${m.name} · ${m.subLabel}`,
      mediaType: "image",
      subtitle: m.unitKey,
      relatedLinks: canNavMilitary
        ? [
            {
              label: m.name,
              routePath: m.routePath,
              badge:
                m.branch === "army"
                  ? t("v2.gallery.branchArmy", "Army")
                  : t("v2.gallery.branchNavy", "Navy"),
            },
          ]
        : undefined,
    }));
    openLightbox({ items: lbItems, index });
  };

  const activeCount =
    activeTab === "portrait"
      ? filteredPortraits.length
      : activeTab === "military"
        ? filteredMilitary.length
        : filteredManifestItems.length;

  const isManifestTab =
    activeTab === "loadingscreen" || activeTab === "video" || activeTab === "illustration";

  return (
    <div className="v2-gallery-page">
      <header className="v2-gallery-header">
        <div className="v2-gallery-header-copy">
          <h1 className="v2-gallery-title">
            <LucideIcon name="images" size={22} />
            <span>{t("v2.gallery.pageTitle", "Art Gallery & Wallpapers")}</span>
          </h1>
          <p className="v2-gallery-subtitle">
            {t(
              "v2.gallery.pageLead",
              "Browse 4K loading screen wallpapers, animated event MP4 clips, concept illustrations, historical character portraits, and military unit artwork with lossless PNG/MP4 download.",
            )}
          </p>
        </div>
        {galleryManifest ? (
          <div className="v2-gallery-stats">
            <span className="v2-tag tnum">
              {t("v2.gallery.tab.loadingscreen", "Wallpapers")}{" "}
              {formatNumber(tabCounts.loadingscreen, locale, 0)}
            </span>
            <span className="v2-tag is-accent tnum">
              {t("v2.gallery.tab.video", "Animated Events")}{" "}
              {formatNumber(galleryManifest.counts.videoReady, locale, 0)}/
              {formatNumber(tabCounts.video, locale, 0)}
            </span>
            <span className="v2-tag tnum">
              {t("v2.gallery.tab.illustration", "Illustrations")}{" "}
              {formatNumber(tabCounts.illustration, locale, 0)}
            </span>
          </div>
        ) : null}
      </header>

      <section className="v2-gallery-controls" aria-label={t("v2.gallery.filtersLabel", "Gallery filters")}>
        <div className="v2-gallery-tabs" role="tablist">
          {(
            [
              {
                key: "loadingscreen" as const,
                icon: "monitor",
                label: t("v2.gallery.tab.loadingscreen", "Loading Screens"),
                count: tabCounts.loadingscreen,
              },
              {
                key: "video" as const,
                icon: "film",
                label: t("v2.gallery.tab.video", "Animated Events (MP4)"),
                count: tabCounts.video,
              },
              {
                key: "illustration" as const,
                icon: "palette",
                label: t("v2.gallery.tab.illustration", "Illustrations"),
                count: tabCounts.illustration,
              },
              {
                key: "portrait" as const,
                icon: "user-round",
                label: t("v2.gallery.tab.portrait", "Historical Portraits"),
                count: tabCounts.portrait,
              },
              {
                key: "military" as const,
                icon: "shield",
                label: t("v2.gallery.tab.military", "Army & Navy Art"),
                count: tabCounts.military,
              },
            ]
          ).map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                className={`v2-gallery-tab ${active ? "is-active" : ""}`}
                onClick={() => handleTabSwitch(tab.key)}
              >
                <LucideIcon name={tab.icon} size={15} />
                <span>{tab.label}</span>
                {tab.count > 0 ? (
                  <span className="v2-gallery-tab-count tnum">
                    {formatNumber(tab.count, locale, 0)}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="v2-gallery-filter-row">
          <div className="v2-gallery-search-wrap">
            <span className="v2-gallery-search-icon" aria-hidden="true">
              <LucideIcon name="search" size={15} />
            </span>
            <input
              type="search"
              className="v2-gallery-search-input"
              value={query}
              placeholder={t(
                "v2.gallery.searchPlaceholder",
                "Search by name, DLC, linked event, or file key…",
              )}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query ? (
              <button
                type="button"
                className="v2-gallery-clear-btn"
                aria-label={t("ui.clear", "Clear")}
                onClick={() => setQuery("")}
              >
                <LucideIcon name="x" size={14} />
              </button>
            ) : null}
          </div>

          {isManifestTab && dlcOptions.length > 1 ? (
            <select
              className="v2-gallery-select"
              aria-label={t("v2.gallery.filterDlc", "DLC / Expansion")}
              value={dlcFilter}
              onChange={(e) => setDlcFilter(e.target.value)}
            >
              <option value="all">{t("v2.gallery.allDlc", "All Expansions")}</option>
              {dlcOptions.map((id) => (
                <option key={id} value={id}>
                  {getGalleryDlcLabel(id, locale)}
                </option>
              ))}
            </select>
          ) : null}

          {activeTab === "video" ? (
            <select
              className="v2-gallery-select"
              aria-label={t("v2.gallery.filterVideoType", "Video Type")}
              value={videoSubFilter}
              onChange={(e) => setVideoSubFilter(e.target.value as GalleryVideoSubFilter)}
            >
              <option value="all">{t("v2.gallery.allTypes", "All Types")}</option>
              <option value="event">{t("v2.gallery.sub.eventVideo", "Event Animation")}</option>
              <option value="menu">{t("v2.gallery.sub.menuVideo", "Main Menu Background")}</option>
            </select>
          ) : null}

          {activeTab === "illustration" && illustrationSubOptions.length > 1 ? (
            <select
              className="v2-gallery-select"
              aria-label={t("v2.gallery.filterSubCategory", "Artwork Category")}
              value={illSubFilter}
              onChange={(e) => setIllSubFilter(e.target.value)}
            >
              <option value="all">{t("v2.gallery.allTypes", "All Types")}</option>
              {illustrationSubOptions.map((sub) => (
                <option key={sub} value={sub}>
                  {getGallerySubCategoryLabel(sub, locale)}
                </option>
              ))}
            </select>
          ) : null}

          {isManifestTab && activeTab !== "loadingscreen" ? (
            <select
              className="v2-gallery-select"
              aria-label={t("v2.gallery.filterAspect", "Aspect Ratio")}
              value={aspectFilter}
              onChange={(e) => setAspectFilter(e.target.value as GalleryAspectFilter)}
            >
              <option value="all">{t("v2.gallery.aspectAll", "All Ratios")}</option>
              <option value="landscape">{t("v2.gallery.aspectLandscape", "Landscape")}</option>
              <option value="portrait">{t("v2.gallery.aspectPortrait", "Portrait")}</option>
              <option value="square">{t("v2.gallery.aspectSquare", "Square")}</option>
              <option value="banner">{t("v2.gallery.aspectBanner", "Wide Banner")}</option>
            </select>
          ) : null}

          {activeTab === "military" ? (
            <select
              className="v2-gallery-select"
              aria-label={t("v2.gallery.filterBranch", "Military Branch")}
              value={militaryBranch}
              onChange={(e) => setMilitaryBranch(e.target.value as "all" | "army" | "navy")}
            >
              <option value="all">{t("v2.gallery.allTypes", "All Types")}</option>
              <option value="army">{t("v2.gallery.branchArmy", "Army")}</option>
              <option value="navy">{t("v2.gallery.branchNavy", "Navy")}</option>
            </select>
          ) : null}

          <div className="v2-gallery-result-meta tnum">
            <span>
              {t("v2.gallery.showingCount", "{count} items", {
                count: formatNumber(activeCount, locale, 0),
              })}
            </span>
          </div>
        </div>
      </section>

      {loadingManifest && isManifestTab ? (
        <div className="v2-gallery-empty">
          {tLocale(locale, "v2.ui.a75d7df7", "Loading module…")}
        </div>
      ) : null}

      {!loadingManifest && activeTab === "video" ? (
        filteredManifestItems.length === 0 ? (
          <div className="v2-gallery-empty">
            {t("v2.gallery.empty", "No matching artworks found.")}
          </div>
        ) : (
          <div className="v2-gallery-grid">
            {filteredManifestItems.map((item, idx) => (
              <VideoGalleryCard
                key={item.id}
                item={item}
                title={item.titleEn || item.fileName}
                dlcLabel={getGalleryDlcLabel(item.dlcId, locale)}
                dlcIcon={getGalleryDlcIcon(item.dlcId)}
                subLabel={getGallerySubCategoryLabel(item.subCategory, locale)}
                relatedEventLinks={getItemRelatedLinks(item)}
                onOpen={() => openManifestLightbox(idx)}
                onNavigateLink={(p) => navigate(p)}
                buildHref={buildHref}
                t={t}
              />
            ))}
          </div>
        )
      ) : null}

      {!loadingManifest && (activeTab === "loadingscreen" || activeTab === "illustration") ? (
        filteredManifestItems.length === 0 ? (
          <div className="v2-gallery-empty">
            {t("v2.gallery.empty", "No matching artworks found.")}
          </div>
        ) : (
          <div
            className={`v2-gallery-grid ${
              activeTab === "loadingscreen" ? "is-loadingscreen" : ""
            }`}
          >
            {filteredManifestItems.map((item, idx) => {
              const dlcLabel = getGalleryDlcLabel(item.dlcId, locale);
              const dlcIcon = getGalleryDlcIcon(item.dlcId);
              const subLabel =
                activeTab === "illustration"
                  ? getGallerySubCategoryLabel(item.subCategory, locale)
                  : "";
              const sizeLabel = formatGalleryFileSize(item.fileSizeBytes);
              const relatedLinks = getItemRelatedLinks(item);
              const title =
                activeTab === "loadingscreen"
                  ? `${dlcLabel} · ${item.titleEn || item.fileName}`
                  : item.titleEn || item.fileName;

              return (
                <article
                  key={item.id}
                  className={`v2-gallery-card ${
                    item.aspectBucket === "banner" ? "is-banner" : ""
                  }`}
                  data-custom-lightbox="1"
                >
                  <button
                    type="button"
                    className="v2-gallery-media-btn"
                    aria-label={title}
                    onClick={() => openManifestLightbox(idx)}
                  >
                    <img
                      className="v2-gallery-media-img"
                      src={item.thumbUrl}
                      alt={title}
                      loading="lazy"
                    />
                    <div className="v2-gallery-badges-tl">
                      {item.siteScope === "vc" ? (
                        <span className="v2-gallery-badge is-vc">VC</span>
                      ) : null}
                      {item.width >= 3800 ? (
                        <span className="v2-gallery-badge is-mp4">4K</span>
                      ) : null}
                    </div>
                    {sizeLabel ? (
                      <div className="v2-gallery-badges-tr">
                        <span className="v2-gallery-badge tnum">{sizeLabel}</span>
                      </div>
                    ) : null}
                  </button>
                  <div className="v2-gallery-card-body">
                    <h3 className="v2-gallery-card-title" title={title}>
                      {title}
                    </h3>
                    <div className="v2-gallery-card-meta">
                      <span className="v2-gallery-dlc-chip">
                        {dlcIcon ? <img src={dlcIcon} alt="" loading="lazy" /> : null}
                        <span>{dlcLabel}</span>
                      </span>
                      {subLabel ? <span>· {subLabel}</span> : null}
                      {item.width && item.height ? (
                        <span className="tnum">
                          · {item.width}×{item.height}
                        </span>
                      ) : null}
                    </div>
                    {relatedLinks.length > 0 ? (
                      <div className="v2-gallery-card-links">
                        <a
                          href={buildHref(relatedLinks[0].routePath)}
                          className="v2-gallery-entity-link"
                          title={relatedLinks[0].label}
                          onClick={(e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)
                              return;
                            e.preventDefault();
                            navigate(relatedLinks[0].routePath);
                          }}
                        >
                          <LucideIcon name="book-open" size={12} />
                          <span>{relatedLinks[0].label}</span>
                        </a>
                        {relatedLinks.length > 1 ? (
                          <span className="v2-muted tnum" style={{ fontSize: "12px" }}>
                            +{relatedLinks.length - 1}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : null}

      {activeTab === "portrait" ? (
        chunkLoading && portraitEntries.length === 0 ? (
          <div className="v2-gallery-empty">
            {tLocale(locale, "v2.ui.a75d7df7", "Loading module…")}
          </div>
        ) : filteredPortraits.length === 0 ? (
          <div className="v2-gallery-empty">
            {t("v2.gallery.empty", "No matching artworks found.")}
          </div>
        ) : (
          <>
            <div className="v2-gallery-grid is-portrait">
              {filteredPortraits.slice(0, portraitLimit).map((p, idx) => (
                <article key={p.key} className="v2-gallery-card is-portrait" data-custom-lightbox="1">
                  <button
                    type="button"
                    className="v2-gallery-media-btn"
                    aria-label={p.name}
                    onClick={() => openPortraitLightbox(idx)}
                  >
                    <img
                      className="v2-gallery-media-img"
                      src={p.thumbUrl}
                      alt={p.name}
                      loading="lazy"
                    />
                  </button>
                  <div className="v2-gallery-card-body">
                    <h3 className="v2-gallery-card-title" title={p.name}>
                      {p.name}
                    </h3>
                    {p.countryName ? (
                      <div className="v2-gallery-card-meta">
                        <span>{p.countryName}</span>
                      </div>
                    ) : null}
                    {canNavCharacter ? (
                      <div className="v2-gallery-card-links">
                        <a
                          href={buildHref(`/character/${encodeURIComponent(p.key)}`)}
                          className="v2-gallery-entity-link"
                          onClick={(e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)
                              return;
                            e.preventDefault();
                            navigate(`/character/${encodeURIComponent(p.key)}`);
                          }}
                        >
                          <LucideIcon name="user-round" size={12} />
                          <span>{t("v2.gallery.viewProfile", "Character Profile")}</span>
                        </a>
                      </div>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
            {filteredPortraits.length > portraitLimit ? (
              <div className="v2-gallery-more-bar">
                <button
                  type="button"
                  className="v2-btn"
                  onClick={() => setPortraitLimit((prev) => prev + PAGE_BATCH_SIZE)}
                >
                  {t("v2.gallery.loadMore", "Load more ({remaining} remaining)", {
                    remaining: formatNumber(filteredPortraits.length - portraitLimit, locale, 0),
                  })}
                </button>
              </div>
            ) : null}
          </>
        )
      ) : null}

      {activeTab === "military" ? (
        chunkLoading && militaryEntries.length === 0 ? (
          <div className="v2-gallery-empty">
            {tLocale(locale, "v2.ui.a75d7df7", "Loading module…")}
          </div>
        ) : filteredMilitary.length === 0 ? (
          <div className="v2-gallery-empty">
            {t("v2.gallery.empty", "No matching artworks found.")}
          </div>
        ) : (
          <div className="v2-gallery-grid is-military">
            {filteredMilitary.map((m, idx) => (
              <article key={m.id} className="v2-gallery-card is-military" data-custom-lightbox="1">
                <button
                  type="button"
                  className="v2-gallery-media-btn"
                  aria-label={`${m.name} (${m.subLabel})`}
                  onClick={() => openMilitaryLightbox(idx)}
                >
                  <img
                    className="v2-gallery-media-img"
                    src={m.imageUrl}
                    alt={`${m.name} (${m.subLabel})`}
                    loading="lazy"
                  />
                  <div className="v2-gallery-badges-tl">
                    <span className="v2-gallery-badge">
                      {m.branch === "army"
                        ? t("v2.gallery.branchArmy", "Army")
                        : t("v2.gallery.branchNavy", "Navy")}
                    </span>
                  </div>
                </button>
                <div className="v2-gallery-card-body">
                  <h3 className="v2-gallery-card-title" title={m.name}>
                    {m.name}
                  </h3>
                  <div className="v2-gallery-card-meta">
                    <span>{m.subLabel}</span>
                  </div>
                  {canNavMilitary ? (
                    <div className="v2-gallery-card-links">
                      <a
                        href={buildHref(m.routePath)}
                        className="v2-gallery-entity-link"
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)
                            return;
                          e.preventDefault();
                          navigate(m.routePath);
                        }}
                      >
                        <LucideIcon name="shield" size={12} />
                        <span>{t("v2.gallery.viewUnitDetails", "Unit Details")}</span>
                      </a>
                    </div>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )
      ) : null}

      <footer className="v2-gallery-copyright" role="note">
        <LucideIcon name="info" size={16} />
        <p>
          {t(
            "v2.gallery.copyrightNotice",
            "All Victoria 3 loading screens, animated event clips, concept illustrations, character portraits, and military unit artwork are the copyright of Paradox Interactive AB (mod-exclusive artwork belongs to its respective authors). Provided strictly for non-commercial encyclopedic reference and personal wallpaper appreciation.",
          )}
        </p>
      </footer>
    </div>
  );
}

// Keep reference to GALLERY_DLC_CATALOG for tree-shaking clarity in tests
export { GALLERY_DLC_CATALOG };
