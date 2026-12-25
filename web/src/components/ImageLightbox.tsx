import { useCallback, useEffect, useRef, useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import { formatGalleryDuration, formatGalleryFileSize } from "@/core/domain/gallery-engine";

export interface LightboxRelatedLink {
  label: string;
  routePath: string;
  badge?: string;
}

export interface LightboxImageItem {
  src: string;
  fallbackSrc?: string;
  caption: string;
  mediaType?: "image" | "video";
  posterSrc?: string;
  downloadSrc?: string;
  downloadFilename?: string;
  width?: number;
  height?: number;
  durationSec?: number;
  fileSizeBytes?: number;
  dlcLabel?: string;
  dlcIconUrl?: string;
  subtitle?: string;
  relatedLinks?: LightboxRelatedLink[];
}

export interface LightboxState {
  items: LightboxImageItem[];
  index: number;
}

interface ImageLightboxProps {
  state: LightboxState;
  onClose: () => void;
  onIndexChange: (nextIndex: number) => void;
}

type ZoomMode = "auto" | "1x" | "1.5x" | "2x" | "3x";
const ZOOM_STEPS: ZoomMode[] = ["auto", "1x", "1.5x", "2x", "3x"];

function deriveFilename(src: string, caption: string, targetExt: string): string {
  const cleanUrl = src.split("?")[0].split("#")[0];
  const baseFromUrl = decodeURIComponent(cleanUrl.slice(cleanUrl.lastIndexOf("/") + 1))
    .replace(/\.(webp|png|jpe?g|gif|avif|dds|mp4|webm)$/i, "")
    .trim();
  const raw = baseFromUrl || caption || "vic3database-media";
  const safe = raw.replace(/[<>:"/\\|?*\x00-\x1f]+/g, "_").replace(/\s+/g, "_").slice(0, 96);
  return `${safe || "media"}.${targetExt}`;
}

async function triggerDirectDownload(src: string, filename: string): Promise<void> {
  const clickLink = (href: string, revokeAfter = false) => {
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (revokeAfter) {
      window.setTimeout(() => URL.revokeObjectURL(href), 2000);
    }
  };
  try {
    const res = await fetch(src);
    if (res.ok) {
      const blob = await res.blob();
      clickLink(URL.createObjectURL(blob), true);
      return;
    }
  } catch {
    // Fall back to anchor download
  }
  clickLink(src);
}

async function downloadImageAsPng(
  imgEl: HTMLImageElement | null,
  src: string,
  caption: string,
): Promise<void> {
  const filename = deriveFilename(src, caption, "png");
  const triggerDownload = (href: string, revokeAfter = false) => {
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (revokeAfter) {
      window.setTimeout(() => URL.revokeObjectURL(href), 2000);
    }
  };

  if (/\.png(?:[?#]|$)/i.test(src)) {
    await triggerDirectDownload(src, filename);
    return;
  }

  try {
    let sourceImg = imgEl && imgEl.complete && imgEl.naturalWidth > 0 ? imgEl : null;
    if (!sourceImg) {
      sourceImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const loader = new Image();
        loader.crossOrigin = "anonymous";
        loader.onload = () => resolve(loader);
        loader.onerror = () => reject(new Error("Image load failed"));
        loader.src = src;
      });
    }
    const canvas = document.createElement("canvas");
    canvas.width = sourceImg.naturalWidth;
    canvas.height = sourceImg.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.drawImage(sourceImg, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (blob) {
      triggerDownload(URL.createObjectURL(blob), true);
      return;
    }
  } catch {
    // Fall back to direct download
  }
  triggerDownload(src);
}

export function ImageLightbox({ state, onClose, onIndexChange }: ImageLightboxProps) {
  const { t, navigate, buildHref } = useApp();
  const current = state.items[state.index] || state.items[0];
  const isVideo = current?.mediaType === "video";

  const [imgSrc, setImgSrc] = useState(current?.src || "");
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(
    current?.width && current?.height ? { w: current.width, h: current.height } : null,
  );
  const [zoom, setZoom] = useState<ZoomMode>("auto");
  const [downloadingPng, setDownloadingPng] = useState(false);
  const [downloadingRaw, setDownloadingRaw] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [videoPaused, setVideoPaused] = useState(false);
  const [videoLoop, setVideoLoop] = useState(true);

  const imgElRef = useRef<HTMLImageElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setImgSrc(current?.src || "");
    setNaturalSize(
      current?.width && current?.height ? { w: current.width, h: current.height } : null,
    );
    setZoom("auto");
    setVideoPaused(false);
    setVideoLoop(true);
    setCopiedLink(false);
  }, [current?.src, current?.width, current?.height, state.index]);

  const hasMulti = state.items.length > 1;
  const goPrev = useCallback(() => {
    if (!hasMulti) return;
    onIndexChange((state.index - 1 + state.items.length) % state.items.length);
  }, [hasMulti, onIndexChange, state.index, state.items.length]);

  const goNext = useCallback(() => {
    if (!hasMulti) return;
    onIndexChange((state.index + 1) % state.items.length);
  }, [hasMulti, onIndexChange, state.index, state.items.length]);

  const stepZoom = useCallback((delta: number) => {
    setZoom((prev) => {
      const idx = ZOOM_STEPS.indexOf(prev);
      const next = Math.max(0, Math.min(ZOOM_STEPS.length - 1, (idx < 0 ? 0 : idx) + delta));
      return ZOOM_STEPS[next];
    });
  }, []);

  const toggleVideoPlay = useCallback(() => {
    const v = videoElRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => undefined);
      setVideoPaused(false);
    } else {
      v.pause();
      setVideoPaused(true);
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      } else if (isVideo && e.key === " ") {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== "BUTTON" && tag !== "A") {
          e.preventDefault();
          toggleVideoPlay();
        }
      } else if (!isVideo && (e.key === "+" || e.key === "=")) {
        e.preventDefault();
        stepZoom(1);
      } else if (!isVideo && e.key === "-") {
        e.preventDefault();
        stepZoom(-1);
      } else if (!isVideo && e.key === "0") {
        e.preventDefault();
        setZoom("auto");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, goPrev, goNext, stepZoom, isVideo, toggleVideoPlay]);

  if (!current) return null;

  const isWebpImage = !isVideo && /\.webp(?:[?#]|$)/i.test(imgSrc);
  const directSrc = current.downloadSrc || imgSrc;
  const sizeLabel = formatGalleryFileSize(current.fileSizeBytes);
  const durationLabel = isVideo ? formatGalleryDuration(current.durationSec) : "";

  const handleCopyDirectLink = () => {
    if (!directSrc) return;
    const abs = /^https?:/i.test(directSrc)
      ? directSrc
      : `${window.location.origin}${directSrc.startsWith("/") ? directSrc : `/${directSrc}`}`;
    navigator.clipboard?.writeText(abs).then(() => {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1600);
    }).catch(() => undefined);
  };

  const imgStyle: React.CSSProperties = {};
  if (zoom === "auto") {
    imgStyle.maxWidth = "min(90vw, 1120px)";
    imgStyle.maxHeight = "72vh";
    imgStyle.width = "auto";
    imgStyle.height = "auto";
  } else if (naturalSize) {
    const mult = zoom === "1x" ? 1 : zoom === "1.5x" ? 1.5 : zoom === "2x" ? 2 : 3;
    imgStyle.width = `${Math.round(naturalSize.w * mult)}px`;
    imgStyle.height = `${Math.round(naturalSize.h * mult)}px`;
    imgStyle.maxWidth = "none";
    imgStyle.maxHeight = "none";
  }

  const hasFooter = Boolean(
    current.dlcLabel ||
      current.subtitle ||
      (current.relatedLinks && current.relatedLinks.length > 0),
  );

  return (
    <div
      className="v2-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={current.caption || t("v2.lightbox.title", "Media Preview")}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="v2-lightbox-shell">
        <div className="v2-lightbox-toolbar">
          <div className="v2-lightbox-title-wrap">
            {isVideo ? (
              <span className="v2-tag is-accent">MP4</span>
            ) : null}
            <strong className="v2-lightbox-caption">
              {current.caption || t("v2.lightbox.title", "Image Preview")}
            </strong>
            {naturalSize ? (
              <span className="v2-tag tnum">
                {naturalSize.w} × {naturalSize.h}
              </span>
            ) : null}
            {durationLabel ? (
              <span className="v2-tag tnum">{durationLabel}</span>
            ) : null}
            {sizeLabel ? (
              <span className="v2-tag tnum">{sizeLabel}</span>
            ) : null}
            {hasMulti ? (
              <span className="v2-tag tnum">
                {state.index + 1} / {state.items.length}
              </span>
            ) : null}
          </div>

          <div className="v2-lightbox-actions">
            {isVideo ? (
              <>
                <button
                  type="button"
                  className="v2-icon-btn"
                  title={videoPaused ? t("v2.lightbox.play", "Play") : t("v2.lightbox.pause", "Pause")}
                  aria-label={videoPaused ? t("v2.lightbox.play", "Play") : t("v2.lightbox.pause", "Pause")}
                  onClick={toggleVideoPlay}
                >
                  <LucideIcon name={videoPaused ? "play" : "pause"} size={15} />
                </button>
                <button
                  type="button"
                  className={`v2-icon-btn ${videoLoop ? "is-active" : ""}`}
                  aria-pressed={videoLoop}
                  title={t("v2.lightbox.loop", "Loop playback")}
                  aria-label={t("v2.lightbox.loop", "Loop playback")}
                  onClick={() => setVideoLoop((prev) => !prev)}
                >
                  <LucideIcon name="repeat" size={15} />
                </button>
                <button
                  type="button"
                  className="v2-btn v2-lightbox-zoom-btn"
                  disabled={downloadingRaw || !directSrc}
                  title={t("v2.lightbox.downloadMp4", "Download MP4")}
                  onClick={async () => {
                    if (!directSrc || downloadingRaw) return;
                    setDownloadingRaw(true);
                    try {
                      await triggerDirectDownload(
                        directSrc,
                        current.downloadFilename || deriveFilename(directSrc, current.caption, "mp4"),
                      );
                    } finally {
                      setDownloadingRaw(false);
                    }
                  }}
                >
                  <LucideIcon name="download" size={14} />
                  <span>
                    {downloadingRaw
                      ? t("v2.lightbox.downloading", "Exporting…")
                      : t("v2.lightbox.downloadMp4", "Download MP4")}
                  </span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="v2-icon-btn"
                  title={t("v2.lightbox.zoomOut", "Zoom out (-)")}
                  aria-label={t("v2.lightbox.zoomOut", "Zoom out (-)")}
                  disabled={zoom === "auto"}
                  onClick={() => stepZoom(-1)}
                >
                  <LucideIcon name="zoom-out" size={15} />
                </button>
                <button
                  type="button"
                  className="v2-btn v2-lightbox-zoom-btn tnum"
                  onClick={() => setZoom((z) => (z === "auto" ? "2x" : "auto"))}
                >
                  {zoom === "auto" ? t("v2.lightbox.fit", "Fit / 1:1") : zoom.toUpperCase()}
                </button>
                <button
                  type="button"
                  className="v2-icon-btn"
                  title={t("v2.lightbox.zoomIn", "Zoom in (+)")}
                  aria-label={t("v2.lightbox.zoomIn", "Zoom in (+)")}
                  disabled={zoom === "3x"}
                  onClick={() => stepZoom(1)}
                >
                  <LucideIcon name="zoom-in" size={15} />
                </button>
                <button
                  type="button"
                  className="v2-btn v2-lightbox-zoom-btn"
                  disabled={downloadingPng || !imgSrc}
                  title={t("v2.lightbox.downloadPng", "Download PNG")}
                  onClick={async () => {
                    if (!imgSrc || downloadingPng) return;
                    setDownloadingPng(true);
                    try {
                      await downloadImageAsPng(imgElRef.current, imgSrc, current.caption);
                    } finally {
                      setDownloadingPng(false);
                    }
                  }}
                >
                  <LucideIcon name="download" size={14} />
                  <span>
                    {downloadingPng
                      ? t("v2.lightbox.downloading", "Exporting…")
                      : t("v2.lightbox.downloadPng", "Download PNG")}
                  </span>
                </button>
                {isWebpImage ? (
                  <button
                    type="button"
                    className="v2-btn v2-lightbox-zoom-btn"
                    disabled={downloadingRaw || !imgSrc}
                    title={t("v2.lightbox.downloadWebp", "Download WebP")}
                    onClick={async () => {
                      if (!imgSrc || downloadingRaw) return;
                      setDownloadingRaw(true);
                      try {
                        await triggerDirectDownload(
                          imgSrc,
                          current.downloadFilename || deriveFilename(imgSrc, current.caption, "webp"),
                        );
                      } finally {
                        setDownloadingRaw(false);
                      }
                    }}
                  >
                    <span>WebP</span>
                  </button>
                ) : null}
              </>
            )}

            <button
              type="button"
              className="v2-icon-btn"
              title={copiedLink ? t("v2.copied", "Copied") : t("v2.lightbox.copyLink", "Copy direct link")}
              aria-label={copiedLink ? t("v2.copied", "Copied") : t("v2.lightbox.copyLink", "Copy direct link")}
              onClick={handleCopyDirectLink}
            >
              <LucideIcon name={copiedLink ? "check" : "link"} size={15} />
            </button>
            <a
              className="v2-icon-btn"
              href={directSrc}
              target="_blank"
              rel="noopener noreferrer"
              title={t("v2.lightbox.openOriginal", "Open original file")}
              aria-label={t("v2.lightbox.openOriginal", "Open original file")}
            >
              <LucideIcon name="external-link" size={15} />
            </a>
            <button
              type="button"
              className="v2-icon-btn"
              title={t("ui.close", "Close")}
              aria-label={t("ui.close", "Close")}
              onClick={onClose}
            >
              <LucideIcon name="x" size={16} />
            </button>
          </div>
        </div>

        <div
          className="v2-lightbox-stage"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          {hasMulti ? (
            <button
              type="button"
              className="v2-lightbox-nav is-prev"
              aria-label={t("v2.lightbox.prev", "Previous")}
              onClick={goPrev}
            >
              <LucideIcon name="chevron-left" size={20} />
            </button>
          ) : null}

          <div className="v2-lightbox-scroll">
            {isVideo ? (
              <video
                ref={videoElRef}
                key={imgSrc}
                className="v2-lightbox-video"
                src={imgSrc}
                poster={current.posterSrc}
                controls
                autoPlay
                loop={videoLoop}
                muted
                playsInline
                onLoadedMetadata={(e) => {
                  const el = e.currentTarget;
                  if (el.videoWidth > 0 && el.videoHeight > 0) {
                    setNaturalSize({ w: el.videoWidth, h: el.videoHeight });
                  }
                }}
                onPlay={() => setVideoPaused(false)}
                onPause={() => setVideoPaused(true)}
              />
            ) : (
              <img
                ref={imgElRef}
                className="v2-lightbox-img"
                src={imgSrc}
                alt={current.caption}
                style={imgStyle}
                onClick={() => setZoom((z) => (z === "auto" ? "2x" : "auto"))}
                onLoad={(e) => {
                  const el = e.currentTarget;
                  if (el.naturalWidth > 0 && el.naturalHeight > 0) {
                    setNaturalSize({ w: el.naturalWidth, h: el.naturalHeight });
                  }
                }}
                onError={() => {
                  if (current.fallbackSrc && imgSrc !== current.fallbackSrc) {
                    setImgSrc(current.fallbackSrc);
                  } else if (/\.webp(?:[?#]|$)/i.test(imgSrc)) {
                    setImgSrc(imgSrc.replace(/\.webp(\?.*)?$/i, ".png$1"));
                  }
                }}
              />
            )}
          </div>

          {hasMulti ? (
            <button
              type="button"
              className="v2-lightbox-nav is-next"
              aria-label={t("v2.lightbox.next", "Next")}
              onClick={goNext}
            >
              <LucideIcon name="chevron-right" size={20} />
            </button>
          ) : null}
        </div>

        {hasFooter ? (
          <div className="v2-lightbox-footer">
            <div className="v2-lightbox-meta-row">
              {current.dlcLabel ? (
                <span className="v2-tag is-dlc-inline">
                  {current.dlcIconUrl ? (
                    <img src={current.dlcIconUrl} alt="" className="v2-lightbox-dlc-ico" />
                  ) : null}
                  <span>{current.dlcLabel}</span>
                </span>
              ) : null}
              {current.subtitle ? (
                <code className="v2-mono v2-muted" style={{ fontSize: "12px" }}>
                  {current.subtitle}
                </code>
              ) : null}
            </div>
            {current.relatedLinks && current.relatedLinks.length > 0 ? (
              <div className="v2-lightbox-links">
                <span className="v2-muted" style={{ fontSize: "var(--text-xs)", flexShrink: 0 }}>
                  {t("v2.lightbox.relatedEntries", "Related:")}
                </span>
                <div className="v2-lightbox-link-flow">
                  {current.relatedLinks.slice(0, 10).map((link) => (
                    <a
                      key={link.routePath}
                      href={buildHref(link.routePath)}
                      className="v2-lightbox-link-pill"
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                        e.preventDefault();
                        onClose();
                        navigate(link.routePath);
                      }}
                    >
                      {link.badge ? <span className="v2-lightbox-link-badge">{link.badge}</span> : null}
                      <span>{link.label}</span>
                      <LucideIcon name="arrow-up-right" size={12} />
                    </a>
                  ))}
                  {current.relatedLinks.length > 10 ? (
                    <span className="v2-muted tnum" style={{ fontSize: "12px" }}>
                      +{current.relatedLinks.length - 10}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
