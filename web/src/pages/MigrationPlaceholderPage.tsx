import { tLocale, pickBilingualText } from "@/core/i18n";
import { useEffect } from "react";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import { buildCleanUrl } from "@/core/router";
import { isRouteSupportedBySite, siteDisplayTitle } from "@/core/site-manifest";

const KNOWN_MAIN_SITE_PREFIXES = new Set([
  "law",
  "country",
  "region",
  "state-region",
  "strategic-region",
  "geographic-region",
  "culture",
  "religion",
  "interest-group",
  "ideology",
  "party",
  "building",
  "goods",
  "company",
  "journal",
  "event",
  "decision",
  "content",
  "technology",
  "character",
  "military",
  "achievement",
  "pops",
  "pop",
  "qualifications",
  "news",
  "changelog",
  "modifiers",
  "search",
  "gallery",
  "diff",
  "loc",
]);

export function MigrationPlaceholderPage() {
  const { route, manifest, locale, navigate, buildHref, i18n } = useApp();

  const firstSeg = route.routePath.replace(/^\/+/, "").split("/")[0] || "";
  const isUnsupportedInSubsite =
    manifest.id !== "vic3" &&
    (!isRouteSupportedBySite(manifest, route.routePath) ||
      ((firstSeg === "news" || firstSeg === "changelog") && !manifest.modules.showNews)) &&
    KNOWN_MAIN_SITE_PREFIXES.has(firstSeg);

  useEffect(() => {
    const label = isUnsupportedInSubsite
      ? tLocale(locale, "v2.ui.8ce5659b", "Module Not Included")
      : tLocale(locale, "v2.ui.35b30de3", "Page Not Found");
    document.title = `${label} - ${siteDisplayTitle(manifest, locale)}`;
  }, [manifest, locale, isUnsupportedInSubsite, i18n]);

  const quickRoutes = [
    { path: "/region", zh: "地域与地图", en: "State Regions & Map", icon: "map" },
    { path: "/region/statistics", zh: "地域资源与人口统计", en: "State Statistics", icon: "bar-chart-3" },
    { path: "/country", zh: "国家档案", en: "Countries", icon: "flag" },
    { path: "/character", zh: "历史人物", en: "Characters", icon: "users" },
    { path: "/law", zh: "法律与修正案", en: "Laws", icon: "scale" },
    { path: "/building/planner", zh: "产业链规划器", en: "Industry Planner", icon: "factory" },
  ]
    .filter((item) => isRouteSupportedBySite(manifest, item.path))
    .slice(0, 3);

  const mainSiteUrl = buildCleanUrl({
    siteId: "vic3",
    locale,
    routePath: route.routePath,
    query: route.query,
  });

  return (
    <section
      className="v2-card"
      style={{ maxWidth: 720, margin: "28px auto", padding: 24, display: "flex", flexDirection: "column", gap: 14 }}
      aria-label={isUnsupportedInSubsite ? (tLocale(locale, "v2.ui.34dcc37e", "Unsupported route")) : (tLocale(locale, "v2.ui.ada3b8f2", "Page not found"))}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <LucideIcon name="compass" size={20} />
        <h1 style={{ fontSize: "var(--text-lg)", margin: 0 }}>
          {isUnsupportedInSubsite
            ? tLocale(locale, "v2.ui.f8ca0ce7", "This module is not included in the current database")
            : tLocale(locale, "v2.ui.2baa9249", "Page Not Found (404)")}
        </h1>
      </div>

      <p className="v2-muted" style={{ margin: 0, fontSize: "var(--text-sm)", lineHeight: 1.62 }}>
        {isUnsupportedInSubsite
          ? tLocale(locale, "v2.ui.faa2cc3c", "\"{v0}\" focuses on its dedicated module scope and does not include this board. You can return to the current database home or open this route in the Victoria 3 base database.", { v0: siteDisplayTitle(manifest, locale) })
          : tLocale(locale, "v2.ui.d89bb9d5", "The requested path does not match any board or entry in Vic3database. Please check the URL or choose a module below.")}
      </p>

      <div>
        <span className="v2-tag" style={{ fontFamily: "var(--font-mono)" }}>
          {route.routePath}
        </span>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        <a
          href={buildHref("/")}
          className="v2-btn is-primary"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            navigate("/");
          }}
        >
          <LucideIcon name="home" size={14} />
          <span>{tLocale(locale, "v2.ui.53c01726", "Back to Home")}</span>
        </a>

        {isUnsupportedInSubsite ? (
          <a
            href={mainSiteUrl}
            className="v2-btn"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              navigate(route.routePath, { query: route.query, siteId: "vic3" });
            }}
          >
            <LucideIcon name="external-link" size={14} />
            <span>{tLocale(locale, "v2.ui.964ee1b2", "Open in Vanilla Database")}</span>
          </a>
        ) : null}

        {quickRoutes.map((item) => (
          <a
            key={item.path}
            href={buildHref(item.path)}
            className="v2-btn"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              navigate(item.path);
            }}
          >
            <LucideIcon name={item.icon} size={14} />
            <span>{pickBilingualText(locale, item.zh, item.en)}</span>
          </a>
        ))}
      </div>
    </section>
  );
}
