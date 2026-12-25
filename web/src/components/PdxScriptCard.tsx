import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/core/app-context";
import {
  loadPdxInterpreter,
  loadStylesheetOnce,
  syncPdxInterpreterBridge,
  type PdxInterpreterRuntime,
} from "@/core/pdx-interpreter";
import { parseLocationUrl } from "@/core/router";
import { LucideIcon } from "./LucideIcon";
import { WideDialog } from "./WideDialog";

export interface ScriptSectionInput {
  key: string;
  title: string;
  raw?: string | null;
  scope?: string;
  unwrap?: string;
  mode?: "trigger" | "effect" | "weight";
}

export interface ScriptSectionGroupInput {
  key: string;
  title: string;
  sections: ScriptSectionInput[];
}

export interface PdxScriptModalMeta {
  title?: string;
  subtitle?: string;
  imageSrc?: string;
  badges?: string[];
}

interface PdxScriptCardProps {
  sections: ScriptSectionInput[];
  /** Optional logical grouping rendered as visually separated sub-cards inside the same fold */
  groups?: ScriptSectionGroupInput[];
  /** Optional specialized interpreter renderer (e.g. journal / event / option / decision) sharing a single toolbar */
  customRenderer?: (runtime: PdxInterpreterRuntime) => string;
  /** Stable cache/dependency key paired with customRenderer */
  renderKey?: string;
  scope?: string;
  selfEntityKey?: string;
  defaultOpen?: boolean;
  /** Optional short summary title (e.g. "触发条件") for compact cards */
  summaryLabel?: string;
  /** Compact single-line fold styling for dense card grids */
  compact?: boolean;
  /** Render inline without an outer <details> fold wrapper (ideal for party condition & W2 weight sections) */
  inline?: boolean;
  /** Optional extra CSS class passed to renderParadoxConditionCardHtml (e.g. "pdx-card-wide-label") */
  extraClass?: string;
  /** Fallback text when interpreter determines condition is trivial (e.g. always = yes) */
  trivialFallback?: string;
  /** Enable wide-dialog expand trigger in the card toolbar (default true across all script cards) */
  expandable?: boolean;
  /** Optional context metadata displayed in the expanded modal header */
  modalMeta?: PdxScriptModalMeta;
}

const EXPAND_ICON_SVG =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';

function escHtmlAttr(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Strips shared nested source indentation from extracted Paradox script snippets
 * (e.g. `trigger = {\n\t\t\tfoo = yes\n\t\t}` -> `trigger = {\n\tfoo = yes\n}`)
 * without altering script semantics or relative inner indentation.
 */
export function dedentParadoxScript(raw: string): string {
  const normalized = String(raw || "").replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  while (lines.length > 0 && !lines[0].trim()) lines.shift();
  while (lines.length > 0 && !lines[lines.length - 1].trim()) lines.pop();
  if (lines.length <= 1) return lines[0]?.trim() || "";

  const leadingWs = (line: string) => /^[ \t]*/.exec(line)?.[0] || "";
  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  const firstIndent = leadingWs(lines[0]);

  if (firstIndent.length > 0) {
    let common = firstIndent;
    for (const line of nonEmpty) {
      const ws = leadingWs(line);
      let i = 0;
      while (i < common.length && i < ws.length && common[i] === ws[i]) i++;
      common = common.slice(0, i);
      if (!common) break;
    }
    if (common.length > 0) {
      return lines.map((l) => (l.startsWith(common) ? l.slice(common.length) : l)).join("\n");
    }
    return lines.join("\n");
  }

  const tailNonEmpty = lines.slice(1).filter((l) => l.trim().length > 0);
  if (tailNonEmpty.length === 0) return lines.join("\n");

  let tailCommon = leadingWs(tailNonEmpty[0]);
  for (const line of tailNonEmpty.slice(1)) {
    const ws = leadingWs(line);
    let i = 0;
    while (i < tailCommon.length && i < ws.length && tailCommon[i] === ws[i]) i++;
    tailCommon = tailCommon.slice(0, i);
    if (!tailCommon) break;
  }
  if (!tailCommon) return lines.join("\n");

  const lastLine = tailNonEmpty[tailNonEmpty.length - 1];
  const lastIsCloser = lastLine.trim().startsWith("}");
  const stripPrefix = lastIsCloser
    ? tailCommon
    : tailCommon.length > 1
      ? tailCommon.slice(0, -1)
      : "";
  if (!stripPrefix) return lines.join("\n");

  return [
    lines[0],
    ...lines.slice(1).map((l) => (l.startsWith(stripPrefix) ? l.slice(stripPrefix.length) : l)),
  ].join("\n");
}

function injectToolbarExpandButton(html: string, label: string): string {
  if (!html || !html.includes("pdx-toolbar") || html.includes("data-pdx-expand")) {
    return html;
  }
  const safeLabel = escHtmlAttr(label);
  const expandBtn = `<button type="button" class="pdx-tool pdx-expand-btn" data-pdx-expand="1" title="${safeLabel}" aria-label="${safeLabel}">${EXPAND_ICON_SVG}</button>`;
  // Insert right after the copy button inside each .pdx-toolbar
  return html.replace(
    /(<button\b[^>]*class="[^"]*\bpdx-copy-btn\b[^"]*"[^>]*>[\s\S]*?<\/button>)/g,
    `$1${expandBtn}`,
  );
}

function stripCompactCardClass(html: string): string {
  return html.replace(/\bpdx-card-compact\b/g, "").replace(/class="\s+/g, 'class="');
}

function applyInitialPdxView(html: string, view: string | null): string {
  if (!view) return html;
  const withCard = html.replace(
    /(<div\b[^>]*class="[^"]*\bpdx-card\b[^"]*"[^>]*data-pdx-view=")[^"]*(")/g,
    `$1${view}$2`,
  );
  return withCard.replace(
    /<button\b([^>]*class="[^"]*\bpdx-view-btn\b[^"]*"[^>]*)>/g,
    (full, attrs: string) => {
      const m = /data-pdx-view="([^"]+)"/.exec(attrs);
      if (!m) return full;
      const on = m[1] === view;
      let next = attrs.replace(/\bis-active\b/g, "").replace(/\s{2,}/g, " ");
      if (on) {
        next = next.replace(/class="([^"]*)"/, 'class="$1 is-active"');
      }
      next = next.replace(/aria-pressed="(?:true|false)"/, `aria-pressed="${String(on)}"`);
      return `<button${next}>`;
    },
  );
}

/**
 * Layer 3 (Verification) lazy-loaded Paradox script interpreter container.
 * Keeps the 3.36 MB interpreter trio completely out of the initial bundle;
 * fetches it on demand when opened (or mounted with inline/defaultOpen),
 * and uniformly provides wide-dialog script inspection across the entire site.
 */
export function PdxScriptCard({
  sections,
  groups,
  customRenderer,
  renderKey,
  scope = "country",
  selfEntityKey = "",
  defaultOpen = false,
  summaryLabel,
  compact = false,
  inline = false,
  extraClass = "",
  trivialFallback,
  expandable = true,
  modalMeta,
}: PdxScriptCardProps) {
  const { dataset, locale, route, i18n, navigate, buildHref, t, customLocRevision } = useApp();
  const [open, setOpen] = useState(defaultOpen || inline);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalInitialView, setModalInitialView] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [renderedBlocks, setRenderedBlocks] = useState<Array<{ key: string; title: string; html: string }>>([]);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const modalHostRef = useRef<HTMLDivElement | null>(null);
  const customRendererRef = useRef(customRenderer);
  customRendererRef.current = customRenderer;

  useEffect(() => {
    if (inline && !open) setOpen(true);
  }, [inline, open]);

  const normalizedGroups = useMemo(() => {
    if (groups && groups.length > 0) {
      return groups
        .map((grp) => ({
          key: grp.key,
          title: grp.title,
          sections: grp.sections
            .map((s) => ({ ...s, raw: dedentParadoxScript(String(s.raw || "")) }))
            .filter((s) => s.raw.length > 0),
        }))
        .filter((grp) => grp.sections.length > 0);
    }
    const valid = sections
      .map((s) => ({ ...s, raw: dedentParadoxScript(String(s.raw || "")) }))
      .filter((s) => s.raw.length > 0);
    return valid.length > 0 ? [{ key: "default", title: "", sections: valid }] : [];
  }, [groups, sections]);

  const hasCustomRenderer = Boolean(customRenderer);
  const totalSectionCount = useMemo(
    () =>
      hasCustomRenderer
        ? Math.max(1, normalizedGroups.reduce((sum, g) => sum + g.sections.length, 0))
        : normalizedGroups.reduce((sum, g) => sum + g.sections.length, 0),
    [hasCustomRenderer, normalizedGroups],
  );
  const useMultiGroupLayout = !hasCustomRenderer && normalizedGroups.length > 1;
  const shouldRender = open || modalOpen;

  useEffect(() => {
    if (!shouldRender || (!hasCustomRenderer && normalizedGroups.length === 0)) return;
    let cancelled = false;
    setLoading(true);
    setError("");

    loadStylesheetOnce("/styles/pdx-interpreter.css");
    syncPdxInterpreterBridge(dataset, locale, i18n.dataMessages, route.siteId, i18n.uiMessages);

    Promise.all([
      loadPdxInterpreter(locale, route.siteId),
      locale === "zh-Hant"
        ? import("@/core/zh-hant-runtime").then((m) => m.convertInterpreterHtmlToZhHant)
        : Promise.resolve(null),
    ])
      .then(([runtime, toHantHtml]) => {
        if (cancelled) return;
        syncPdxInterpreterBridge(dataset, locale, i18n.dataMessages, route.siteId, i18n.uiMessages);
        const normalizeAssetUrls = (html: string): string => {
          let rewritten = html;
          if (route.siteId === "realism-ai") {
            rewritten = rewritten.replace(
              /(src|href)=(["'])assets\/(character-traits|character-portraits|event-icons\/religion_icons|technologies)\//gi,
              "$1=$2/ra/assets/$3/",
            );
          } else if (route.siteId === "victorian-century") {
            rewritten = rewritten.replace(
              /(src|href)=(["'])assets\/(character-traits|character-portraits|diplomatic-actions|treaty-articles|production-methods|prestige-goods)\//gi,
              "$1=$2/vc/assets/$3/",
            );
          } else if (route.siteId === "tr-rr-compat") {
            rewritten = rewritten
              .replace(
                /(src|href)=(["'])assets\/state-traits\/hydroelectric_water\.(?:png|webp)\2/gi,
                "$1=$2/tr-rr-compat/assets/state-traits/hydroelectric_water.webp$2",
              )
              .replace(
                /(src|href)=(["'])assets\/buildings\//gi,
                "$1=$2/tr-rr-compat/assets/buildings/",
              );
          }
          rewritten = rewritten
            .replace(/(src|href)=(["'])assets\//gi, "$1=$2/assets/")
            .replace(/url\((["']?)assets\//gi, "url($1/assets/")
            .replace(/href=(["'])#(\/[^"']*)\1/gi, (_match, quote: string, hashPath: string) => {
              const parsed = parseLocationUrl("/", "", `#${hashPath}`, locale);
              return `href=${quote}${buildHref(parsed.routePath, { query: parsed.query })}${quote}`;
            });
          return toHantHtml ? toHantHtml(rewritten) : rewritten;
        };
        if (customRendererRef.current) {
          const html = normalizeAssetUrls(customRendererRef.current(runtime) || "");
          setRenderedBlocks(html.trim() ? [{ key: renderKey || "custom", title: "", html }] : []);
          return;
        }
        const blocks = normalizedGroups.map((grp) => {
          const allWeight =
            grp.sections.length === 1 &&
            grp.sections[0].mode === "weight" &&
            typeof runtime.renderParadoxWeightBlockHtml === "function";
          let rendered = "";
          if (allWeight) {
            const s = grp.sections[0];
            rendered =
              runtime.renderParadoxWeightBlockHtml?.({
                key: s.key,
                title: s.title,
                raw: s.raw,
                scope: s.scope || scope,
                unwrap: s.unwrap || "",
              }) || "";
          } else {
            const mergedExtraClass =
              [compact && grp.sections.length === 1 ? "pdx-card-compact" : "", extraClass]
                .filter(Boolean)
                .join(" ") || undefined;
            rendered = runtime.renderParadoxConditionCardHtml({
              sections: grp.sections.map((s) => ({
                key: s.key,
                title: s.title,
                raw: s.raw,
                scope: s.scope || scope,
                unwrap: s.unwrap,
                mode: s.mode,
              })),
              scope,
              extraClass: mergedExtraClass,
              selfEntityKey,
            });
          }
          return { key: grp.key, title: grp.title, html: normalizeAssetUrls(rendered) };
        });
        setRenderedBlocks(blocks);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    shouldRender,
    hasCustomRenderer,
    renderKey,
    normalizedGroups,
    dataset,
    locale,
    route.siteId,
    i18n.dataMessages,
    i18n.uiMessages,
    scope,
    selfEntityKey,
    buildHref,
    customLocRevision,
    compact,
    extraClass,
  ]);

  // Intercept toolbar expand button + internal pill links (inline & modal)
  useEffect(() => {
    const bindHost = (el: HTMLDivElement | null, isModal: boolean) => {
      if (!el) return undefined;
      const onClick = (event: MouseEvent) => {
        const target = event.target as HTMLElement | null;

        if (!isModal && expandable) {
          const expandBtn = target?.closest?.("[data-pdx-expand]") as HTMLElement | null;
          if (expandBtn) {
            event.preventDefault();
            event.stopPropagation();
            const card = expandBtn.closest(".pdx-card") as HTMLElement | null;
            setModalInitialView(card?.getAttribute("data-pdx-view") || null);
            setModalOpen(true);
            return;
          }
        }

        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
          return;
        }
        const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
        if (!anchor) return;
        const href = anchor.getAttribute("href") || "";
        if (!href || /^https?:\/\//i.test(href)) return;
        event.preventDefault();
        const parsed = href.startsWith("#")
          ? parseLocationUrl("/", "", href, locale)
          : (() => {
              const url = new URL(href, window.location.origin);
              return parseLocationUrl(url.pathname, url.search, url.hash, locale);
            })();
        if (isModal) setModalOpen(false);
        navigate(parsed.routePath, { query: parsed.query });
      };
      el.addEventListener("click", onClick);
      return () => el.removeEventListener("click", onClick);
    };

    const cleanupMain = bindHost(hostRef.current, false);
    const cleanupModal = modalOpen ? bindHost(modalHostRef.current, true) : undefined;
    return () => {
      cleanupMain?.();
      cleanupModal?.();
    };
  }, [navigate, locale, modalOpen, expandable]);

  if (totalSectionCount === 0) {
    if (inline && trivialFallback) {
      return (
        <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
          {trivialFallback}
        </p>
      );
    }
    return null;
  }

  const expandLabel = t("v2.script.expandModal", "Expand script in wide dialog");
  const nonEmptyBlocks = renderedBlocks.filter((b) => b.html.trim().length > 0);
  const inlineBlocks = expandable
    ? nonEmptyBlocks.map((b) => ({ ...b, html: injectToolbarExpandButton(b.html, expandLabel) }))
    : nonEmptyBlocks;

  const firstSectionTitle = normalizedGroups[0]?.sections[0]?.title || "";
  const modalTitle =
    modalMeta?.title ||
    summaryLabel ||
    firstSectionTitle ||
    selfEntityKey ||
    t("v2.script.modalTitle", "Script Details");

  const modalNode = expandable ? (
    <WideDialog
      open={modalOpen}
      onClose={() => setModalOpen(false)}
      title={modalTitle}
      subtitle={modalMeta?.subtitle}
      icon="code-xml"
      thumbSrc={modalMeta?.imageSrc}
      badges={modalMeta?.badges}
      maxWidth={980}
      bodyRef={modalHostRef}
    >
      {loading ? (
        <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
          {t("v2.scriptLoading")}
        </p>
      ) : error ? (
        <p style={{ margin: 0, color: "var(--vic-negative)", fontSize: "var(--text-sm)" }}>
          {error}
        </p>
      ) : nonEmptyBlocks.length > 0 ? (
        <div className="v2-script-group-stack">
          {nonEmptyBlocks.map((block) => {
            const wideHtml = applyInitialPdxView(
              stripCompactCardClass(block.html),
              modalInitialView,
            );
            return (
              <div key={block.key} className="v2-script-group-block">
                {useMultiGroupLayout && block.title ? (
                  <div className="v2-script-group-title">{block.title}</div>
                ) : null}
                <div dangerouslySetInnerHTML={{ __html: wideHtml }} />
              </div>
            );
          })}
        </div>
      ) : (
        <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
          {trivialFallback || t("v2.scriptEmpty")}
        </p>
      )}
    </WideDialog>
  ) : null;

  const bodyNode = (
    <div className={inline ? "v2-script-inline-body" : "v2-script-fold-body"} ref={hostRef}>
      {loading ? (
        <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
          {t("v2.scriptLoading")}
        </p>
      ) : error ? (
        <p style={{ margin: 0, color: "var(--vic-negative)", fontSize: "var(--text-sm)" }}>
          {error}
        </p>
      ) : inlineBlocks.length > 0 ? (
        useMultiGroupLayout ? (
          <div className="v2-script-group-stack">
            {inlineBlocks.map((block) => (
              <div key={block.key} className="v2-script-group-block">
                {block.title ? (
                  <div className="v2-script-group-title">{block.title}</div>
                ) : null}
                <div dangerouslySetInnerHTML={{ __html: block.html }} />
              </div>
            ))}
          </div>
        ) : (
          <div dangerouslySetInnerHTML={{ __html: inlineBlocks[0].html }} />
        )
      ) : (
        <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)" }}>
          {trivialFallback || t("v2.scriptEmpty")}
        </p>
      )}
    </div>
  );

  if (inline) {
    return (
      <>
        {bodyNode}
        {modalNode}
      </>
    );
  }

  const handleOpenModalFromSummary = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const activeCard = hostRef.current?.querySelector(".pdx-card") as HTMLElement | null;
    setModalInitialView(activeCard?.getAttribute("data-pdx-view") || null);
    setModalOpen(true);
  };

  const badgeCount = useMultiGroupLayout ? normalizedGroups.length : totalSectionCount;

  return (
    <>
      <details
        className={`v2-script-fold ${compact ? "is-compact" : ""}`.trim()}
        open={open}
        onToggle={(e) => setOpen(e.currentTarget.open)}
      >
        <summary className="v2-script-fold-summary">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
            <LucideIcon name="code-xml" size={compact ? 14 : 16} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {summaryLabel || t("v2.scriptFoldTitle")}
            </span>
            {!compact || badgeCount > 1 ? (
              <span className="v2-tag">{badgeCount}</span>
            ) : null}
          </span>
          <span className="v2-script-summary-actions">
            {expandable ? (
              <button
                type="button"
                className="v2-script-expand-btn"
                title={expandLabel}
                aria-label={expandLabel}
                onClick={handleOpenModalFromSummary}
              >
                <LucideIcon name="maximize-2" size={13} />
              </button>
            ) : null}
            <LucideIcon name={open ? "chevron-up" : "chevron-down"} size={compact ? 14 : 16} />
          </span>
        </summary>
        {bodyNode}
      </details>
      {modalNode}
    </>
  );
}
