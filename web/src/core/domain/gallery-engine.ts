import type { Locale, SiteId } from "../types";
import { tLocale } from "../i18n";

export type GalleryTabKey =
  | "loadingscreen"
  | "video"
  | "illustration"
  | "portrait"
  | "military";

export type GalleryAspectFilter = "all" | "landscape" | "portrait" | "square" | "banner";

export type GalleryVideoSubFilter = "all" | "event" | "menu";

export interface GalleryManifestItem {
  id: string;
  category: "loadingscreen" | "video" | "illustration";
  subCategory?: string;
  mediaType: "image" | "video";
  siteScope?: "all" | "vc";
  dlcId: string;
  fileName: string;
  sourceRelPath: string;
  videoKey?: string;
  videoAliases?: string[];
  thumbUrl: string;
  fullUrl: string;
  posterUrl?: string;
  ready?: boolean;
  width: number;
  height: number;
  aspectRatio: number;
  aspectBucket: "landscape" | "portrait" | "square" | "banner";
  durationSec?: number;
  fileSizeBytes?: number;
  titleEn?: string;
  eventIds?: string[];
  journalIds?: string[];
}

export interface GalleryManifest {
  version: string;
  generatedAt: string;
  counts: {
    total: number;
    loadingscreen: number;
    video: number;
    videoReady: number;
    illustration: number;
    vcExclusive: number;
  };
  items: GalleryManifestItem[];
}

export interface GalleryDlcOption {
  id: string;
  name: string;
  iconUrl?: string;
}

/**
 * Official Victoria 3 DLC catalog strictly preserving official English titles
 * (never fabricated Chinese translations, per AGENTS.md / AGENT_WORKFLOW.md §2.4).
 */
export const GALLERY_DLC_CATALOG: Readonly<Record<string, GalleryDlcOption>> = Object.freeze({
  base: { id: "base", name: "Victoria 3", iconUrl: "/assets/dlc/v3.webp" },
  dlc003: { id: "dlc003", name: "Melodies for the Masses", iconUrl: "/assets/dlc/dlc003.webp" },
  dlc004: { id: "dlc004", name: "Voice of the People", iconUrl: "/assets/dlc/dlc004.webp" },
  dlc007: { id: "dlc007", name: "Dawn of Wonder", iconUrl: "/assets/dlc/dlc007.webp" },
  dlc008: { id: "dlc008", name: "Colossus of the South", iconUrl: "/assets/dlc/dlc008.webp" },
  dlc010: { id: "dlc010", name: "Sphere of Influence", iconUrl: "/assets/dlc/dlc010.webp" },
  dlc011: { id: "dlc011", name: "Pivot of Empire", iconUrl: "/assets/dlc/dlc011.webp" },
  dlc013: { id: "dlc013", name: "Charters of Commerce", iconUrl: "/assets/dlc/dlc013.webp" },
  dlc014: { id: "dlc014", name: "National Awakening", iconUrl: "/assets/dlc/dlc014.webp" },
  dlc015: { id: "dlc015", name: "Songs of the Homeland", iconUrl: "/assets/dlc/dlc015.webp" },
  dlc016: { id: "dlc016", name: "Iberian Twilight", iconUrl: "/assets/dlc/dlc016.webp" },
  dlc018: { id: "dlc018", name: "The Great Wave", iconUrl: "/assets/dlc/dlc018.webp" },
  dlc019: { id: "dlc019", name: "State and Revolution", iconUrl: "/assets/dlc/dlc019.webp" },
  vc: { id: "vc", name: "Victorian Century" },
});

export function getGalleryDlcLabel(dlcId: string, locale: Locale): string {
  if (dlcId === "base") {
    return tLocale(locale, "v2.gallery.dlcBase", "Base Game");
  }
  return GALLERY_DLC_CATALOG[dlcId]?.name || dlcId;
}

export function getGalleryDlcIcon(dlcId: string): string | undefined {
  return GALLERY_DLC_CATALOG[dlcId]?.iconUrl;
}

export function formatGalleryFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatGalleryDuration(sec?: number): string {
  if (!sec || sec <= 0) return "";
  const total = Math.round(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return mins > 0 ? `${mins}:${String(rem).padStart(2, "0")}` : `${sec.toFixed(1)}s`;
}

export function getGallerySubCategoryLabel(subCategory: string | undefined, locale: Locale): string {
  switch (subCategory) {
    case "event":
      return tLocale(locale, "v2.gallery.sub.eventVideo", "Event Animation");
    case "menu":
      return tLocale(locale, "v2.gallery.sub.menuVideo", "Main Menu Background");
    case "event_picture":
      return tLocale(locale, "v2.gallery.sub.eventPicture", "Event Artwork");
    case "journal":
      return tLocale(locale, "v2.gallery.sub.journal", "Journal Illustration");
    case "top_illus":
      return tLocale(locale, "v2.gallery.sub.topIllus", "Panel Illustration");
    case "institutions":
      return tLocale(locale, "v2.gallery.sub.institutions", "Institution");
    case "music_player":
      return tLocale(locale, "v2.gallery.sub.musicPlayer", "Music Cover");
    case "mobilization_options":
      return tLocale(locale, "v2.gallery.sub.mobilization", "Mobilization");
    case "war":
      return tLocale(locale, "v2.gallery.sub.war", "Warfare");
    case "diplomatic_plays":
      return tLocale(locale, "v2.gallery.sub.diplomaticPlays", "Diplomatic Play");
    case "tech_tree":
      return tLocale(locale, "v2.gallery.sub.techTree", "Tech Tree");
    case "military_panel":
      return tLocale(locale, "v2.gallery.sub.militaryPanel", "Military Panel");
    case "government":
      return tLocale(locale, "v2.gallery.sub.government", "Government");
    case "treaties":
      return tLocale(locale, "v2.gallery.sub.treaties", "Treaties");
    case "vc_music":
      return tLocale(locale, "v2.gallery.sub.vcMusic", "VC Music Cover");
    default:
      return subCategory || "";
  }
}

export interface GalleryFilterInput {
  items: readonly GalleryManifestItem[];
  category: "loadingscreen" | "video" | "illustration";
  siteId: SiteId;
  dlc: string;
  aspect: GalleryAspectFilter;
  videoSub?: GalleryVideoSubFilter;
  illustrationSub?: string;
  query: string;
  extraSearchText?: (item: GalleryManifestItem) => string;
}

export function filterGalleryManifestItems(input: GalleryFilterInput): GalleryManifestItem[] {
  const q = input.query.trim().toLowerCase();
  const isVc = input.siteId === "victorian-century";

  return input.items.filter((item) => {
    if (item.category !== input.category) return false;
    if (item.siteScope === "vc" && !isVc) return false;
    if (input.dlc && input.dlc !== "all" && item.dlcId !== input.dlc) return false;
    if (input.aspect && input.aspect !== "all" && item.aspectBucket !== input.aspect) return false;
    if (
      input.category === "video" &&
      input.videoSub &&
      input.videoSub !== "all" &&
      item.subCategory !== input.videoSub
    ) {
      return false;
    }
    if (
      input.category === "illustration" &&
      input.illustrationSub &&
      input.illustrationSub !== "all" &&
      item.subCategory !== input.illustrationSub
    ) {
      return false;
    }
    if (q) {
      const dlcName = GALLERY_DLC_CATALOG[item.dlcId]?.name || "";
      const hay = [
        item.id,
        item.titleEn || "",
        item.fileName,
        item.videoKey || "",
        ...(item.videoAliases || []),
        ...(item.eventIds || []),
        ...(item.journalIds || []),
        item.dlcId,
        dlcName,
        item.subCategory || "",
        input.extraSearchText ? input.extraSearchText(item) : "",
      ]
        .join("\n")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

let cachedManifestPromise: Promise<GalleryManifest | null> | null = null;

export function loadGalleryManifest(): Promise<GalleryManifest | null> {
  if (!cachedManifestPromise) {
    cachedManifestPromise = fetch("/assets/gallery/gallery-manifest.json")
      .then((res) => (res.ok ? (res.json() as Promise<GalleryManifest>) : null))
      .catch(() => null);
  }
  return cachedManifestPromise;
}

export function findGalleryItemByEventMedia(
  manifest: GalleryManifest | null,
  mediaValue: string,
  kind: "video" | "texture",
): GalleryManifestItem | null {
  if (!manifest || !mediaValue) return null;
  const norm = mediaValue.trim().replace(/\\/g, "/").toLowerCase();
  const normBase = norm.slice(norm.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");

  for (const item of manifest.items) {
    if (kind === "video" && item.category === "video") {
      if (item.videoKey?.toLowerCase() === norm) return item;
      if (item.videoAliases?.some((a) => a.toLowerCase() === norm)) return item;
      const itemBase = item.fileName.toLowerCase().replace(/\.[^.]+$/, "");
      if (itemBase === norm || itemBase === normBase) return item;
    } else if (kind === "texture" && item.mediaType === "image") {
      if (item.sourceRelPath.toLowerCase() === norm) return item;
      const itemBase = item.fileName.toLowerCase().replace(/\.[^.]+$/, "");
      if (itemBase === normBase) return item;
    }
  }
  return null;
}
