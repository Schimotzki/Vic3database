import React, { useEffect, useMemo, useRef, useState } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import { copyTextToClipboard } from "@/core/clipboard";
import { loadAnnouncements, loadNews } from "@/core/data-loader";
import { formatNumber, tLocale, pickBilingualText } from "@/core/i18n";
import { siteDisplayTitle } from "@/core/site-manifest";
import { isChineseLocale } from "@/core/locales-config";
import type { AnnouncementItem, Locale, NewsItem, NewsLink } from "@/core/types";
import "@/styles/light-pages.css";

const NEWS_PAGE_SIZE = 25;
const NEWS_CATEGORIES = ["all", "site", "patch", "diary", "special"] as const;

interface UnifiedNewsEntry {
  id: string;
  category: string;
  date: string;
  titleZh: string;
  titleEn: string;
  bodyZh: string;
  bodyEn: string;
  links: NewsLink[];
}

const EXTERNAL_LINK_GROUPS: Partial<
  Record<
    Locale,
    Array<{ titleZh: string; titleEn: string; links: Array<{ labelZh: string; labelEn: string; url: string }> }>
  >
> = {
  "zh-Hans": [
    {
      titleZh: "官方渠道",
      titleEn: "Official",
      links: [
        { labelZh: "Steam 商店页面", labelEn: "Steam Store", url: "https://store.steampowered.com/app/529340/" },
        { labelZh: "官方 Bilibili 频道", labelEn: "Official Bilibili", url: "https://space.bilibili.com/3546875974126422" },
        { labelZh: "Paradox 官方论坛", labelEn: "Paradox Forum", url: "https://forum.paradoxplaza.com/forum/forums/victoria-3.1095/" },
      ],
    },
    {
      titleZh: "资料与社区",
      titleEn: "Wiki & Community",
      links: [
        { labelZh: "Victoria 3 官方 Wiki", labelEn: "Victoria 3 Wiki", url: "https://vic3.paradoxwikis.com/Victoria_3_Wiki" },
        { labelZh: "维多利亚3 百度贴吧", labelEn: "Baidu Tieba", url: "https://tieba.baidu.com/f?kw=%E7%BB%B4%E5%A4%9A%E5%88%A9%E4%BA%9A3" },
        { labelZh: "QQ 频道社区", labelEn: "QQ Channel", url: "https://pd.qq.com/s/dv1dyvjbh" },
        { labelZh: "Steam 创意工坊", labelEn: "Steam Workshop", url: "https://steamcommunity.com/app/529340/workshop/" },
      ],
    },
  ],
  en: [
    {
      titleZh: "官方渠道",
      titleEn: "Official Channels",
      links: [
        { labelZh: "Steam Store", labelEn: "Steam Store", url: "https://store.steampowered.com/app/529340/" },
        { labelZh: "Official Discord", labelEn: "Official Discord", url: "https://discord.gg/victoriagamepdx" },
        { labelZh: "Official YouTube", labelEn: "Official YouTube", url: "https://www.youtube.com/@Victoria3Official" },
      ],
    },
    {
      titleZh: "资料与社区",
      titleEn: "Wiki & Modding",
      links: [
        { labelZh: "Victoria 3 Wiki", labelEn: "Victoria 3 Wiki", url: "https://vic3.paradoxwikis.com/Victoria_3_Wiki" },
        { labelZh: "r/victoria3", labelEn: "r/victoria3", url: "https://www.reddit.com/r/victoria3/" },
        { labelZh: "Steam Workshop", labelEn: "Steam Workshop", url: "https://steamcommunity.com/app/529340/workshop/" },
        { labelZh: "Paradox Mods", labelEn: "Paradox Mods", url: "https://mods.paradoxplaza.com/games/victoria3" },
      ],
    },
  ],
};

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const re = /(`[^`\n]+`|\*\*[^*\n]+?\*\*)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) {
      parts.push(text.slice(last, match.index));
    }
    const token = match[0];
    if (token.startsWith("`")) {
      parts.push(
        <code key={`c-${idx++}`} className="v2-news-inline-code">
          {token.slice(1, -1)}
        </code>,
      );
    } else {
      parts.push(<strong key={`b-${idx++}`}>{token.slice(2, -2)}</strong>);
    }
    last = re.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function renderNewsBody(raw: string): React.ReactNode {
  const lines = String(raw || "").replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let bIdx = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`ul-${bIdx++}`}>
        {listItems.map((li, i) => (
          <li key={i}>{renderInlineMarkdown(li)}</li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
    } else if (/^[【\[].+[】\]]$/u.test(line)) {
      flushList();
      blocks.push(
        <div key={`h-${bIdx++}`} className="v2-news-section-head">
          {renderInlineMarkdown(line)}
        </div>,
      );
    } else if (/^[·•\-]\s+/u.test(line)) {
      listItems.push(line.replace(/^[·•\-]\s+/u, ""));
    } else {
      flushList();
      blocks.push(<p key={`p-${bIdx++}`}>{renderInlineMarkdown(line)}</p>);
    }
  }
  flushList();
  return blocks;
}

function getCategoryLabel(cat: string, isEn: boolean): string {
  const map: Record<string, { zh: string; en: string }> = {
    all: { zh: "全部", en: "All" },
    site: { zh: "站内公告", en: "Site Updates" },
    patch: { zh: "游戏更新", en: "Patch Notes" },
    diary: { zh: "开发日志", en: "Dev Diaries" },
    special: { zh: "专题", en: "Special" },
  };
  return (isEn ? map[cat]?.en : map[cat]?.zh) || cat;
}

function getLinkSourceLabel(source: string, isEn: boolean): string {
  const map: Record<string, { zh: string; en: string }> = {
    steam: { zh: "Steam", en: "Steam" },
    bilibili: { zh: "B站", en: "Bilibili" },
    forum: { zh: "官方论坛", en: "Forum" },
    paradox: { zh: "Paradox", en: "Paradox" },
    youtube: { zh: "YouTube", en: "YouTube" },
  };
  return (isEn ? map[source]?.en : map[source]?.zh) || source;
}

function buildUnifiedEntries(
  announcements: readonly AnnouncementItem[],
  externalNews: readonly NewsItem[],
): UnifiedNewsEntry[] {
  const perDateTotal = new Map<string, number>();
  for (const item of announcements) {
    perDateTotal.set(item.date, (perDateTotal.get(item.date) || 0) + 1);
  }
  const perDateSeen = new Map<string, number>();
  const siteEntries: UnifiedNewsEntry[] = announcements.map((item) => {
    const ver = String(item.title).match(/站点\s*(\d+(?:\.\d+)+)/)?.[1];
    const pos = (perDateSeen.get(item.date) || 0) + 1;
    perDateSeen.set(item.date, pos);
    const id = ver ? `site-${ver}` : `site-${item.date}-${(perDateTotal.get(item.date) || 1) - pos + 1}`;
    return {
      id,
      category: "site",
      date: item.date,
      titleZh: item.title,
      titleEn: item.title_en || item.title,
      bodyZh: item.body,
      bodyEn: item.body_en || item.body,
      links: [],
    };
  });

  const extEntries: UnifiedNewsEntry[] = externalNews.map((item) => {
    const titleObj = typeof item.title === "object" ? item.title : { zh: item.title, en: item.title };
    const bodyObj = typeof item.body === "object" ? item.body : { zh: item.body || "", en: item.body || "" };
    return {
      id: item.id,
      category: item.category || "patch",
      date: item.date,
      titleZh: titleObj?.zh || titleObj?.en || item.id,
      titleEn: titleObj?.en || titleObj?.zh || item.id,
      bodyZh: bodyObj?.zh || "",
      bodyEn: bodyObj?.en || "",
      links: (item.links || []).filter((l) => /^https?:\/\//i.test(String(l?.url || ""))),
    };
  });

  return [...siteEntries, ...extEntries].sort((a, b) => b.date.localeCompare(a.date));
}

export function NewsBoardPage() {
  const { route, manifest, locale, navigate, buildHref, t } = useApp();
  const isEn = !isChineseLocale(locale);

  const isChangelogRoute =
    route.routePath === "/changelog" || route.routePath.startsWith("/changelog/");
  const [loading, setLoading] = useState(true);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [externalNews, setExternalNews] = useState<NewsItem[]>([]);
  const [category, setCategory] = useState<string>(() => (isChangelogRoute ? "site" : "all"));
  const [year, setYear] = useState<string>("all");
  const [query, setQuery] = useState<string>("");
  const [page, setPage] = useState<number>(1);
  const [copiedId, setCopiedId] = useState<string>("");
  const readerRef = useRef<HTMLElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isChangelogRoute) {
      setCategory("site");
      setPage(1);
    }
  }, [isChangelogRoute]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const selectedId = useMemo(() => {
    const segs = route.routePath.replace(/\/+$/, "").split("/").filter(Boolean);
    return (segs[0] === "news" || segs[0] === "changelog") && segs[1]
      ? decodeURIComponent(segs[1])
      : "";
  }, [route.routePath]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([loadAnnouncements(route.siteId), loadNews(route.siteId)])
      .then(([anns, news]) => {
        if (cancelled) return;
        setAnnouncements(anns);
        setExternalNews(news);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [route.siteId]);

  const allItems = useMemo(
    () => buildUnifiedEntries(announcements, externalNews),
    [announcements, externalNews],
  );

  const siteItems = useMemo(() => allItems.filter((i) => i.category === "site"), [allItems]);

  const years = useMemo(
    () => [...new Set(allItems.map((i) => i.date.slice(0, 4)).filter(Boolean))].sort().reverse(),
    [allItems],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allItems.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (year !== "all" && !item.date.startsWith(year)) return false;
      if (q) {
        const hay = `${item.id} ${item.date} ${item.titleZh} ${item.titleEn}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allItems, category, year, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / NEWS_PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageItems = useMemo(
    () => filtered.slice((safePage - 1) * NEWS_PAGE_SIZE, safePage * NEWS_PAGE_SIZE),
    [filtered, safePage],
  );

  const activeArticle = useMemo(() => {
    if (selectedId) {
      return siteItems.find((s) => s.id === selectedId) || null;
    }
    if (category === "site") return filtered[0] || null;
    return null;
  }, [selectedId, siteItems, category, filtered]);

  useEffect(() => {
    const siteTitle = siteDisplayTitle(manifest, locale);
    const boardTitle = isChangelogRoute
      ? tLocale(locale, "nav.changelog", "Changelog")
      : t("nav.news", "News & Updates");
    if (activeArticle) {
      const title = pickBilingualText(locale, activeArticle.titleZh, activeArticle.titleEn);
      document.title = `${title} - ${boardTitle} - ${siteTitle}`;
    } else {
      document.title = `${boardTitle} - ${siteTitle}`;
    }
  }, [manifest, locale, activeArticle, isChangelogRoute, isEn, t]);

  const preferredLang = isChineseLocale(locale) ? "zh" : "en";
  const sortedLinks = (links: NewsLink[]) =>
    [...links].sort((a, b) => Number(b.lang === preferredLang) - Number(a.lang === preferredLang));

  const activeIdx = activeArticle ? siteItems.indexOf(activeArticle) : -1;
  const newerArticle = activeIdx > 0 ? siteItems[activeIdx - 1] : null;
  const olderArticle = activeIdx >= 0 && activeIdx < siteItems.length - 1 ? siteItems[activeIdx + 1] : null;

  return (
    <section className="v2-light-shell" aria-label={tLocale(locale, "v2.ui.1e5a5df7", "News & Updates")}>
      <header className="v2-light-header">
        <div>
          <h1 className="v2-light-title">{t("nav.news", "News & Updates")}</h1>
          <p className="v2-muted" style={{ margin: "4px 0 0", fontSize: "var(--text-sm)" }}>
            {tLocale(locale, "v2.ui.3f5564cd", "Site release changelogs, Victoria 3 official patch notes, and developer diaries.")}
          </p>
        </div>
        <span className="v2-tag tnum" style={{ height: "var(--chip-height)" }}>
          {tLocale(locale, "v2.ui.a25d28e6", "{v0} entries", { v0: formatNumber(filtered.length, locale, 0) })}
        </span>
      </header>

      <section className="v2-news-controls">
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <div className="v2-tabs" role="tablist">
            {NEWS_CATEGORIES.map((cat) => {
              const cnt =
                cat === "all"
                  ? allItems.length
                  : allItems.filter((i) => i.category === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={category === cat}
                  className={`v2-tab-btn ${category === cat ? "is-active" : ""}`}
                  onClick={() => {
                    setCategory(cat);
                    setPage(1);
                    if (selectedId) navigate("/news");
                  }}
                >
                  <span>{getCategoryLabel(cat, isEn)}</span>
                  <span className="tnum">({cnt})</span>
                </button>
              );
            })}
          </div>

          <input
            type="search"
            className="v2-input"
            style={{ maxWidth: 280, flex: "1 1 200px" }}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder={tLocale(locale, "v2.ui.1514a62d", "Search title, date, or version…")}
          />

          <label className="v2-select-wrap" aria-label={tLocale(locale, "v2.ui.5e6a2491", "Filter by year")}>
            <select
              value={year}
              onChange={(e) => {
                setYear(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">{tLocale(locale, "v2.ui.39e1a8cb", "All Years")}</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {loading && allItems.length === 0 ? (
        <div className="v2-card">
          <p className="v2-muted" style={{ margin: 0 }}>
            {tLocale(locale, "v2.ui.7e7ef522", "Loading news and changelogs…")}
          </p>
        </div>
      ) : (
        <div className="v2-news-split">
          {/* Left list */}
          <div>
            <div className="v2-news-list">
              {pageItems.length === 0 ? (
                <p className="v2-muted" style={{ padding: 20, margin: 0 }}>
                  {tLocale(locale, "v2.ui.718ca9c8", "No matching news items.")}
                </p>
              ) : (
                pageItems.map((item) => {
                  const title = pickBilingualText(locale, item.titleZh, item.titleEn);
                  if (item.category === "site") {
                    const active = activeArticle?.id === item.id;
                    return (
                      <a
                        key={item.id}
                        href={buildHref(`/news/${encodeURIComponent(item.id)}`)}
                        className={`v2-news-row ${active ? "is-selected" : ""}`}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                          e.preventDefault();
                          navigate(`/news/${encodeURIComponent(item.id)}`);
                          if (typeof window !== "undefined" && window.innerWidth <= 960) {
                            window.requestAnimationFrame(() => {
                              readerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                            });
                          }
                        }}
                      >
                        <div className="v2-news-row-main">
                          <time className="v2-news-date" dateTime={item.date}>
                            {item.date}
                          </time>
                          <span className="v2-news-row-title">{title}</span>
                        </div>
                        <span className="v2-tag is-accent">{getCategoryLabel("site", isEn)}</span>
                      </a>
                    );
                  }
                  const links = sortedLinks(item.links);
                  const primary = links[0];
                  return (
                    <div key={item.id} className="v2-news-row">
                      <div className="v2-news-row-main">
                        <time className="v2-news-date" dateTime={item.date}>
                          {item.date}
                        </time>
                        {primary ? (
                          <a
                            className="v2-news-row-title"
                            href={primary.url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {title}
                          </a>
                        ) : (
                          <span className="v2-news-row-title">{title}</span>
                        )}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span className="v2-tag">{getCategoryLabel(item.category, isEn)}</span>
                        {links.map((l, idx) => (
                          <a
                            key={`${item.id}-${idx}`}
                            className="v2-btn"
                            style={{ height: 26, fontSize: 12, padding: "0 8px", textDecoration: "none" }}
                            href={l.url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <span>{getLinkSourceLabel(l.source, isEn)}</span>
                            <LucideIcon name="external-link" size={12} />
                          </a>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {pageCount > 1 ? (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 10 }}>
                <button
                  type="button"
                  className="v2-btn"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  {tLocale(locale, "news.previous", "Previous")}
                </button>
                <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
                  {safePage} / {pageCount}
                </span>
                <button
                  type="button"
                  className="v2-btn"
                  disabled={safePage >= pageCount}
                  onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                >
                  {tLocale(locale, "news.next", "Next")}
                </button>
              </div>
            ) : null}
          </div>

          {/* Right Reader or External Links Rail */}
          <aside className="v2-news-reader" ref={readerRef}>
            {activeArticle ? (
              <>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <button
                    type="button"
                    className="v2-btn"
                    style={{ height: 30, fontSize: "var(--text-xs)" }}
                    onClick={() => navigate("/news")}
                  >
                    <LucideIcon name="arrow-left" size={13} />
                    <span>{tLocale(locale, "v2.ui.5310f492", "Back to Rail")}</span>
                  </button>
                  <button
                    type="button"
                    className="v2-btn"
                    style={{ height: 30, fontSize: "var(--text-xs)" }}
                    onClick={() => {
                      const fullUrl = `${window.location.origin}${buildHref(`/news/${encodeURIComponent(activeArticle.id)}`)}`;
                      void copyTextToClipboard(fullUrl).then((ok) => {
                        if (!ok) return;
                        setCopiedId(activeArticle.id);
                        if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
                        copyTimerRef.current = window.setTimeout(() => {
                          setCopiedId("");
                          copyTimerRef.current = null;
                        }, 2000);
                      });
                    }}
                  >
                    <LucideIcon name="link" size={13} />
                    <span>{copiedId === activeArticle.id ? (tLocale(locale, "ui.copied", "Copied")) : tLocale(locale, "v2.ui.0d260eb7", "Copy Link")}</span>
                  </button>
                </div>

                <h2 style={{ fontSize: "var(--text-lg)" }}>
                  {pickBilingualText(locale, activeArticle.titleZh, activeArticle.titleEn)}
                </h2>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span className="v2-tag is-accent">{getCategoryLabel("site", isEn)}</span>
                  <span className="v2-muted tnum" style={{ fontSize: "var(--text-xs)" }}>
                    {activeArticle.date} · {activeArticle.id}
                  </span>
                </div>

                <div className="v2-news-body">
                  {renderNewsBody(pickBilingualText(locale, activeArticle.bodyZh, activeArticle.bodyEn))}
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    paddingTop: 12,
                    borderTop: "1px solid var(--vic-border-subtle)",
                    fontSize: "var(--text-xs)",
                  }}
                >
                  {olderArticle ? (
                    <button
                      type="button"
                      className="v2-btn"
                      style={{ height: 30, fontSize: "var(--text-xs)" }}
                      onClick={() => navigate(`/news/${encodeURIComponent(olderArticle.id)}`)}
                    >
                      <LucideIcon name="arrow-left" size={13} />
                      <span>{tLocale(locale, "v2.ui.c2565995", "Older")}</span>
                    </button>
                  ) : (
                    <span className="v2-muted">{tLocale(locale, "news.earliest", "Earliest")}</span>
                  )}
                  {newerArticle ? (
                    <button
                      type="button"
                      className="v2-btn"
                      style={{ height: 30, fontSize: "var(--text-xs)" }}
                      onClick={() => navigate(`/news/${encodeURIComponent(newerArticle.id)}`)}
                    >
                      <span>{tLocale(locale, "v2.ui.54b01c89", "Newer")}</span>
                      <LucideIcon name="arrow-right" size={13} />
                    </button>
                  ) : (
                    <span className="v2-muted">{tLocale(locale, "news.latest", "Latest")}</span>
                  )}
                </div>
              </>
            ) : (
              <>
                <h2 style={{ fontSize: "var(--text-lg)" }}>
                  {tLocale(locale, "v2.ui.09459ab4", "Official & Community Links")}
                </h2>
                {(EXTERNAL_LINK_GROUPS[locale] || (isChineseLocale(locale) ? EXTERNAL_LINK_GROUPS["zh-Hans"] : EXTERNAL_LINK_GROUPS.en) || []).map((grp) => (
                  <div key={grp.titleEn} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div className="v2-muted" style={{ fontSize: "var(--text-xs)", fontWeight: 700 }}>
                      {pickBilingualText(locale, grp.titleZh, grp.titleEn)}
                    </div>
                    <ul className="v2-news-ext-list">
                      {grp.links.map((link) => (
                        <li key={link.url}>
                          <a className="v2-news-ext-link" href={link.url} target="_blank" rel="noreferrer">
                            <span>{pickBilingualText(locale, link.labelZh, link.labelEn)}</span>
                            <LucideIcon name="external-link" size={14} />
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
