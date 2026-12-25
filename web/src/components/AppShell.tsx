import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/core/app-context";
import {
  dismissModLocBanner,
  isModLocBannerDismissed,
  MOD_NATIVE_LOCALES,
} from "@/core/custom-loc-store";
import { getLocaleConfig, LOCALE_LIST, type Locale } from "@/core/locales-config";
import { buildLibrarySwitchUrl, routePrimarySection } from "@/core/router";
import { SITE_MANIFESTS, isRouteSupportedBySite, siteDisplayTitle, siteShortLabel } from "@/core/site-manifest";
import type { LightboxImageItem } from "./ImageLightbox";
import { LucideIcon } from "./LucideIcon";
import { SaveStatusBar } from "./save/SaveStatusBar";
import { SaveTopbarTrigger } from "./save/SaveTopbarTrigger";
import { useSaveAdvisor } from "@/core/save-parser/save-store";

const GlobalSearchModal = React.lazy(() =>
  import("./GlobalSearchModal").then((m) => ({ default: m.GlobalSearchModal })),
);
const ImageLightbox = React.lazy(() =>
  import("./ImageLightbox").then((m) => ({ default: m.ImageLightbox })),
);
const SaveImportDialog = React.lazy(() =>
  import("./save/SaveImportDialog").then((m) => ({ default: m.SaveImportDialog })),
);

function toLightboxItem(img: HTMLImageElement): LightboxImageItem | null {
  const rawSrc = img.getAttribute("data-lightbox-src") || img.currentSrc || img.getAttribute("src") || "";
  if (!rawSrc || rawSrc.startsWith("data:image/svg") || rawSrc.endsWith(".svg")) return null;
  let src = rawSrc;
  let fallbackSrc: string | undefined;
  if (/\/character-portraits\/thumbs\//i.test(rawSrc)) {
    src = rawSrc.replace(/\/character-portraits\/thumbs\//i, "/character-portraits/portraits/");
    fallbackSrc = rawSrc;
  }
  const caption =
    img.getAttribute("data-lightbox-caption") ||
    img.getAttribute("alt") ||
    img.getAttribute("title") ||
    "";
  return { src, fallbackSrc, caption };
}

function isLightboxEligibleImage(img: HTMLImageElement): boolean {
  if (img.hasAttribute("data-no-lightbox")) return false;
  if (img.hasAttribute("data-lightbox") || img.hasAttribute("data-lightbox-src")) return true;
  if (img.closest("a[href], button, .pdx-pill, .v2-modal, .v2-lightbox-backdrop, .v2-brand-btn")) {
    return false;
  }
  if (img.naturalWidth < 48 && img.naturalHeight < 48) return false;
  const rect = img.getBoundingClientRect();
  if (Math.max(rect.width, rect.height) < 36) return false;
  return true;
}

interface NavItemDef {
  route: string;
  labelKey: string;
  fallback: string;
  sub?: boolean;
  ready?: boolean;
}

interface NavGroupDef {
  id: string;
  labelKey: string;
  fallback: string;
  items: NavItemDef[];
}

const NAV_GROUPS: NavGroupDef[] = [
  {
    id: "domestic",
    labelKey: "v2.nav.group.domestic",
    fallback: "Domestic",
    items: [
      { route: "/law", labelKey: "nav.law", fallback: "Laws", ready: true },
      { route: "/law/amendments", labelKey: "board.law.tab.amendments", fallback: "Law Amendments", sub: true, ready: true },
      { route: "/country", labelKey: "nav.country", fallback: "Countries", ready: true },
      { route: "/ideology", labelKey: "nav.ideology", fallback: "Ideologies", ready: true },
      { route: "/interest-group", labelKey: "nav.interestGroup", fallback: "Interest Groups", ready: true },
      { route: "/party", labelKey: "nav.party", fallback: "Parties", ready: true },
    ],
  },
  {
    id: "economy",
    labelKey: "v2.nav.group.economy",
    fallback: "Economy",
    items: [
      { route: "/building/output", labelKey: "v2.nav.outputCalc", fallback: "Output Calculator", ready: true },
      { route: "/building/planner", labelKey: "v2.nav.industryPlanner", fallback: "Industry Planner", ready: true },
      { route: "/building", labelKey: "nav.building", fallback: "Buildings", ready: true },
      { route: "/goods", labelKey: "nav.goods", fallback: "Goods", ready: true },
      { route: "/company", labelKey: "nav.company", fallback: "Companies", ready: true },
      { route: "/region", labelKey: "v2.nav.regionsMap", fallback: "State Regions & Map", ready: true },
    ],
  },
  {
    id: "society",
    labelKey: "v2.nav.group.society",
    fallback: "Society & Content",
    items: [
      { route: "/culture", labelKey: "nav.culture", fallback: "Cultures", ready: true },
      { route: "/religion", labelKey: "nav.religion", fallback: "Religions", ready: true },
      { route: "/character", labelKey: "nav.character", fallback: "Characters", ready: true },
      { route: "/technology", labelKey: "nav.technology", fallback: "Technologies", ready: true },
      { route: "/military/army", labelKey: "nav.military", fallback: "Military", ready: true },
      { route: "/journal", labelKey: "nav.journal", fallback: "Journals", ready: true },
      { route: "/event", labelKey: "nav.event", fallback: "Events", sub: true, ready: true },
      { route: "/decision", labelKey: "nav.decision", fallback: "Decisions", sub: true, ready: true },
      { route: "/achievement", labelKey: "nav.achievement", fallback: "Achievements", ready: true },
      { route: "/pops", labelKey: "v2.nav.popsProfessions", fallback: "Pops & Professions", ready: true },
      { route: "/gallery", labelKey: "v2.nav.gallery", fallback: "Art Gallery", ready: true },
    ],
  },
  {
    id: "tools",
    labelKey: "v2.nav.group.tools",
    fallback: "Tools",
    items: [
      { route: "/building/output", labelKey: "v2.nav.outputCalc", fallback: "Output Calculator", ready: true },
      { route: "/technology/simulator", labelKey: "v2.nav.techSimulator", fallback: "Tech Simulator", ready: true },
      { route: "/building/planner", labelKey: "v2.nav.industryPlanner", fallback: "Industry Planner", ready: true },
      { route: "/company/solver", labelKey: "board.company.solverEntry", fallback: "Company Solver", ready: true },
      { route: "/company/composer", labelKey: "board.company.composer.entry", fallback: "Company Composer", ready: true },
      { route: "/culture/incorporation", labelKey: "nav.cultureIncorporationEntry", fallback: "Incorporation Calculator", ready: true },
      { route: "/region/statistics", labelKey: "nav.stateStatisticsCalculator", fallback: "State Statistics", ready: true },
      { route: "/pops/calculator", labelKey: "v2.nav.qualificationCalc", fallback: "Qualification Calculator", ready: true },
      { route: "/diff", labelKey: "v2.nav.patchDiff", fallback: "Version & Mod Diff", ready: true },
      { route: "/loc", labelKey: "v2.nav.locLookup", fallback: "Localization Lookup", ready: true },
      { route: "/modifiers", labelKey: "v2.nav.modifiersLookup", fallback: "Modifier Lookup", ready: true },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    route,
    manifest,
    locale,
    version,
    versionConfig,
    isSearchOpen,
    setSearchOpen,
    lightbox,
    setLightbox,
    activeCustomLocPack,
    navigate,
    buildHref,
    switchLocale,
    switchSite,
    switchVersion,
    t,
  } = useApp();

  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [siteMenuOpen, setSiteMenuOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { dialogOpen: saveDialogOpen } = useSaveAdvisor();
  const [modBannerDismissed, setModBannerDismissed] = useState(() =>
    isModLocBannerDismissed(manifest.id, locale),
  );

  const handleMainImageClick = useCallback((event: React.MouseEvent<HTMLElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target.closest("[data-custom-lightbox]")) return;

    // Support explicit zoom trigger buttons inside linked gallery cards (e.g. Character Portrait Gallery)
    const triggerBtn = target.closest("[data-lightbox-trigger]") as HTMLElement | null;
    let img: HTMLImageElement | null = null;
    if (triggerBtn) {
      const container = triggerBtn.parentElement;
      img = container ? (container.querySelector("img") as HTMLImageElement | null) : null;
      if (!img) return;
    } else if (target.tagName === "IMG") {
      img = target as HTMLImageElement;
      if (!isLightboxEligibleImage(img)) return;
    } else {
      return;
    }

    const primary = toLightboxItem(img);
    if (!primary) return;

    event.preventDefault();
    event.stopPropagation();

    const galleryRoot = img.closest(".v2-flag-grid, .v2-char-gallery-grid, .v2-unit-gallery, .v2-ship-gallery");
    if (galleryRoot) {
      const allImgs = Array.from(galleryRoot.querySelectorAll("img")).filter(
        (el) => Boolean(triggerBtn) || isLightboxEligibleImage(el),
      );
      const items: LightboxImageItem[] = [];
      let activeIndex = 0;
      for (const el of allImgs) {
        const mapped = toLightboxItem(el);
        if (!mapped) continue;
        if (el === img) activeIndex = items.length;
        items.push(mapped);
      }
      if (items.length > 0) {
        setLightbox({ items, index: activeIndex });
        return;
      }
    }

    setLightbox({ items: [primary], index: 0 });
  }, []);
  const navRef = useRef<HTMLElement | null>(null);
  const siteMenuRef = useRef<HTMLDivElement | null>(null);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const primarySection = routePrimarySection(route.routePath);
  const currentLocaleCfg = getLocaleConfig(locale);

  useEffect(() => {
    setModBannerDismissed(isModLocBannerDismissed(manifest.id, locale));
  }, [manifest.id, locale]);

  const showModLocBanner =
    manifest.id !== "vic3" &&
    !MOD_NATIVE_LOCALES.has(locale) &&
    !activeCustomLocPack &&
    !modBannerDismissed &&
    route.routePath !== "/settings";

  useEffect(() => {
    const onOutsideClick = (event: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) {
        setOpenGroup(null);
      }
      if (siteMenuRef.current && !siteMenuRef.current.contains(event.target as Node)) {
        setSiteMenuOpen(false);
      }
      if (langMenuRef.current && !langMenuRef.current.contains(event.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenGroup(null);
        setSiteMenuOpen(false);
        setLangMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutsideClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onOutsideClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => isRouteSupportedBySite(manifest, item.route)),
  })).filter((group) => group.items.length > 0);

  const toolRoutes = new Set(
    (NAV_GROUPS.find((g) => g.id === "tools")?.items || []).map((it) => it.route),
  );
  const isToolRouteActive = Array.from(toolRoutes).some(
    (tr) => route.routePath === tr || route.routePath.startsWith(`${tr}/`),
  );

  const isNavItemActive = (itemRoute: string, groupItems: NavItemDef[]) => {
    const cur = route.routePath;
    if (cur === itemRoute) return true;
    if (!cur.startsWith(`${itemRoute}/`)) return false;
    // Do not highlight a parent item (e.g. /law or /building) when a more specific sibling route matches
    return !groupItems.some(
      (other) =>
        other.route !== itemRoute &&
        other.route.length > itemRoute.length &&
        (cur === other.route || cur.startsWith(`${other.route}/`)),
    );
  };

  const handleNav = (targetRoute: string) => {
    setOpenGroup(null);
    setDrawerOpen(false);
    navigate(targetRoute);
  };

  return (
    <div className="v2-app">
      <header className="v2-topbar">
        <div className="v2-topbar-inner">
          <div className="v2-topbar-left">
            <button
              type="button"
              className="v2-brand-btn"
              onClick={() => handleNav("/")}
              aria-label={t("ui.homeAria", "Vic3database Home")}
            >
              <img
                className="v2-brand-logo"
                src={manifest.icon}
                alt=""
                aria-hidden="true"
                onError={(e) => {
                  e.currentTarget.src = "/assets/brand/vicdata-icon-compact.svg";
                }}
              />
              <span className="v2-brand-name">
                {siteDisplayTitle(manifest, locale)}
              </span>
            </button>

            <nav ref={navRef} className="v2-nav" aria-label={t("ui.boards", "Boards")}>
              {visibleGroups.map((group) => {
                const isOpen = openGroup === group.id;
                const isGroupActive =
                  group.id === "tools"
                    ? isToolRouteActive
                    : !isToolRouteActive &&
                      group.items.some(
                        (item) => routePrimarySection(item.route) === primarySection && primarySection !== "home",
                      );
                return (
                  <div key={group.id} className="v2-nav-group">
                    <button
                      type="button"
                      className={`v2-nav-trigger ${isGroupActive ? "is-active" : ""}`}
                      aria-expanded={isOpen}
                      onClick={() => setOpenGroup(isOpen ? null : group.id)}
                    >
                      <span>{t(group.labelKey, group.fallback)}</span>
                      <LucideIcon name="chevron-down" size={14} />
                    </button>
                    {isOpen ? (
                      <div className="v2-nav-popover" role="menu">
                        {group.items.map((item) => {
                          const active = isNavItemActive(item.route, group.items);
                          return (
                            <button
                              key={`${group.id}:${item.route}`}
                              type="button"
                              role="menuitem"
                              className={`v2-nav-item ${item.sub ? "is-sub" : ""} ${active ? "is-active" : ""}`}
                              onClick={() => handleNav(item.route)}
                            >
                              <span>{t(item.labelKey, item.fallback)}</span>
                              {item.ready ? (
                                <span className="v2-tag is-accent">2.x</span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </nav>
          </div>

          <div className="v2-topbar-right">
            <button
              type="button"
              className="v2-search-trigger"
              onClick={() => setSearchOpen(true)}
              aria-label={t("ui.search", "Global Search")}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                <LucideIcon name="search" size={15} />
                <span className="v2-search-label">
                  {t("v2.searchShort", "Search…")}
                </span>
              </span>
              <span className="v2-kbd">Ctrl+K</span>
            </button>

            <SaveTopbarTrigger />

            <div ref={siteMenuRef} className="v2-site-switcher is-desktop-only">
              <button
                type="button"
                className={`v2-site-trigger ${siteMenuOpen ? "is-open" : ""}`}
                aria-haspopup="menu"
                aria-expanded={siteMenuOpen}
                aria-label={t("ui.librarySwitch", "Database")}
                title={t("v2.libraryLabel")}
                onClick={() => setSiteMenuOpen((v) => !v)}
              >
                <img
                  className="v2-site-logo-sm"
                  src={manifest.icon}
                  alt=""
                  aria-hidden="true"
                  onError={(e) => {
                    e.currentTarget.src = "/assets/brand/vicdata-icon-compact.svg";
                  }}
                />
                <span className="v2-site-trigger-label">{siteShortLabel(manifest, locale)}</span>
                <LucideIcon name="chevron-down" size={14} />
              </button>
              {siteMenuOpen ? (
                <div className="v2-nav-popover v2-site-popover" role="menu">
                  {SITE_MANIFESTS.map((site) => {
                    const active = site.id === manifest.id;
                    return (
                      <button
                        key={site.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        className={`v2-nav-item v2-site-option ${active ? "is-active" : ""}`}
                        onClick={() => {
                          setSiteMenuOpen(false);
                          if (!active) switchSite(site.id);
                        }}
                      >
                        <span className="v2-site-option-left">
                          <img
                            className="v2-site-logo-sm"
                            src={site.icon}
                            alt=""
                            aria-hidden="true"
                            onError={(e) => {
                              e.currentTarget.src = "/assets/brand/vicdata-icon-compact.svg";
                            }}
                          />
                          <span>{siteShortLabel(site, locale)}</span>
                        </span>
                        {active ? <LucideIcon name="check" size={14} /> : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            {manifest.data.supportsVersionSwitch && versionConfig?.versions?.length ? (
              <label className="v2-select-wrap is-desktop-only" title={t("v2.versionLabel")}>
                <select
                  aria-label={t("v2.versionLabel")}
                  value={version}
                  onChange={(e) => switchVersion(e.target.value)}
                >
                  {versionConfig.versions.map((ver) => (
                    <option key={ver.version} value={ver.version}>
                      v{ver.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {manifest.modules.showNews ? (
              <button
                type="button"
                className={`v2-icon-btn is-desktop-only ${route.routePath.startsWith("/news") || route.routePath.startsWith("/changelog") ? "is-active" : ""}`}
                aria-current={route.routePath.startsWith("/news") || route.routePath.startsWith("/changelog") ? "page" : undefined}
                onClick={() => handleNav("/news")}
                aria-label={t("nav.news", "News")}
                title={t("v2.nav.newsUpdates", "News & Updates")}
              >
                <LucideIcon name="newspaper" size={15} />
              </button>
            ) : null}

            <button
              type="button"
              className={`v2-icon-btn is-desktop-only ${route.routePath.startsWith("/settings") ? "is-active" : ""}`}
              aria-current={route.routePath.startsWith("/settings") ? "page" : undefined}
              onClick={() => handleNav("/settings")}
              aria-label={t("ui.settings", "Settings")}
              title={t("ui.settings", "Settings")}
            >
              <LucideIcon name="settings" size={15} />
            </button>

            <button
              type="button"
              className={`v2-icon-btn is-desktop-only ${route.routePath.startsWith("/about") ? "is-active" : ""}`}
              aria-current={route.routePath.startsWith("/about") ? "page" : undefined}
              onClick={() => handleNav("/about")}
              aria-label={t("ui.about", "About")}
              title={t("ui.about", "About")}
            >
              <LucideIcon name="info" size={15} />
            </button>

            <div ref={langMenuRef} className="v2-lang-switcher">
              <button
                type="button"
                className={`v2-lang-trigger ${langMenuOpen ? "is-open" : ""}`}
                aria-haspopup="menu"
                aria-expanded={langMenuOpen}
                aria-label={t("ui.language", "Language")}
                title={`${t("ui.language", "Language")}: ${currentLocaleCfg.nativeName}`}
                onClick={() => setLangMenuOpen((v) => !v)}
              >
                <LucideIcon name="languages" size={15} />
                <span>{currentLocaleCfg.shortLabel}</span>
                <LucideIcon name="chevron-down" size={13} />
              </button>
              {langMenuOpen ? (
                <div
                  className="v2-nav-popover v2-lang-popover"
                  role="menu"
                  aria-label={t("ui.language", "Language")}
                >
                  {LOCALE_LIST.map((item) => {
                    const active = item.code === locale;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        className={`v2-nav-item v2-lang-option ${active ? "is-active" : ""}`}
                        onClick={() => {
                          setLangMenuOpen(false);
                          if (!active) switchLocale(item.code);
                        }}
                      >
                        <span className="v2-lang-option-text">
                          <span className="v2-lang-native">{item.nativeName}</span>
                          <span className="v2-lang-code">{item.code}</span>
                        </span>
                        {active ? <LucideIcon name="check" size={14} /> : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <button
              type="button"
              className="v2-icon-btn v2-mobile-menu-btn"
              onClick={() => setDrawerOpen(true)}
              aria-label={t("ui.boards", "Menu")}
            >
              <LucideIcon name="menu" size={16} />
            </button>
          </div>
        </div>
      </header>

      <SaveStatusBar />

      {showModLocBanner ? (
        <div className="v2-mod-loc-banner" role="note">
          <div className="v2-mod-loc-banner-inner">
            <div className="v2-mod-loc-banner-text">
              <LucideIcon name="folder-up" size={15} />
              <span>
                {t(
                  "v2.customLoc.bannerText",
                  "Unchanged vanilla entries use official translations; Mod-authored entries fall back to English. You can import a local Workshop .yml language pack to translate them.",
                )}
              </span>
            </div>
            <div className="v2-mod-loc-banner-actions">
              <button
                type="button"
                className="v2-btn v2-mod-loc-banner-cta"
                onClick={() => navigate("/settings", { query: { focus: "custom-loc" } })}
              >
                <span>{t("v2.customLoc.bannerCta", "Import Local Pack")}</span>
              </button>
              <button
                type="button"
                className="v2-icon-btn v2-mod-loc-banner-close"
                aria-label={t("ui.close", "Close")}
                onClick={() => {
                  dismissModLocBanner(manifest.id, locale);
                  setModBannerDismissed(true);
                }}
              >
                <LucideIcon name="x" size={14} />
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <main className="v2-main" onClick={handleMainImageClick}>{children}</main>

      <footer className="v2-footer">
        <div className="v2-footer-inner">
          <div className="v2-footer-brand">
            <strong>{siteDisplayTitle(manifest, locale)}</strong>
            <span className="v2-muted tnum">v{version}</span>
          </div>

          <nav className="v2-footer-links" aria-label={t("v2.footer.siteLinks", "Site links")}>
            <a
              href={buildHref("/")}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                handleNav("/");
              }}
            >
              {t("nav.home", "Home")}
            </a>
            {manifest.modules.showNews ? (
              <a
                href={buildHref("/news")}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  handleNav("/news");
                }}
              >
                {t("v2.nav.newsUpdates", "News & Updates")}
              </a>
            ) : null}
            <a
              href={buildHref("/settings")}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                handleNav("/settings");
              }}
            >
              {t("ui.settings", "Settings")}
            </a>
            <a
              href={buildHref("/about")}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                handleNav("/about");
              }}
            >
              {t("ui.about", "About")}
            </a>
          </nav>

          <nav className="v2-footer-sites" aria-label={t("v2.footer.databases", "Databases")}>
            {SITE_MANIFESTS.map((site) => {
              const active = site.id === manifest.id;
              const siteHref = buildLibrarySwitchUrl(site.id, route);
              return (
                <a
                  key={site.id}
                  href={siteHref}
                  className={active ? "is-active" : undefined}
                  aria-current={active ? "page" : undefined}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    if (!active) switchSite(site.id);
                  }}
                >
                  {siteShortLabel(site, locale)}
                </a>
              );
            })}
          </nav>
        </div>
      </footer>

      {isSearchOpen ? (
        <Suspense fallback={null}>
          <GlobalSearchModal />
        </Suspense>
      ) : null}

      {saveDialogOpen ? (
        <Suspense fallback={null}>
          <SaveImportDialog />
        </Suspense>
      ) : null}

      {lightbox ? (
        <Suspense fallback={null}>
          <ImageLightbox
            state={lightbox}
            onClose={() => setLightbox(null)}
            onIndexChange={(nextIndex) =>
              setLightbox((prev) => (prev ? { ...prev, index: nextIndex } : null))
            }
          />
        </Suspense>
      ) : null}

      {drawerOpen ? (
        <div
          className="v2-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="v2-drawer">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <strong>{t("ui.boards", "Navigation")}</strong>
              <button
                type="button"
                className="v2-icon-btn"
                onClick={() => setDrawerOpen(false)}
                aria-label={t("ui.close", "Close")}
              >
                <LucideIcon name="x" size={16} />
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div className="v2-muted" style={{ fontSize: "var(--text-xs)", padding: "2px 6px" }}>
                {t("ui.language", "Language")}
              </div>
              <label className="v2-select-wrap" style={{ width: "100%" }}>
                <LucideIcon name="languages" size={15} />
                <select
                  aria-label={t("ui.language", "Language")}
                  style={{ width: "100%", maxWidth: "none" }}
                  value={locale}
                  onChange={(e) => {
                    setDrawerOpen(false);
                    switchLocale(e.target.value as Locale);
                  }}
                >
                  {LOCALE_LIST.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.nativeName} ({item.code})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div className="v2-muted" style={{ fontSize: "var(--text-xs)", padding: "2px 6px" }}>
                {t("ui.librarySwitch", "Database")}
              </div>
              {SITE_MANIFESTS.map((site) => {
                const active = site.id === manifest.id;
                return (
                  <button
                    key={site.id}
                    type="button"
                    className={`v2-nav-item v2-site-option ${active ? "is-active" : ""}`}
                    onClick={() => {
                      setDrawerOpen(false);
                      if (!active) switchSite(site.id);
                    }}
                  >
                    <span className="v2-site-option-left">
                      <img
                        className="v2-site-logo-sm"
                        src={site.icon}
                        alt=""
                        aria-hidden="true"
                        onError={(e) => {
                          e.currentTarget.src = "/assets/brand/vicdata-icon-compact.svg";
                        }}
                      />
                      <span>{siteShortLabel(site, locale)}</span>
                    </span>
                    {active ? <LucideIcon name="check" size={14} /> : null}
                  </button>
                );
              })}
            </div>

            {manifest.data.supportsVersionSwitch && versionConfig?.versions?.length ? (
              <label className="v2-select-wrap" style={{ width: "100%" }}>
                <select
                  style={{ width: "100%", maxWidth: "none" }}
                  value={version}
                  onChange={(e) => {
                    setDrawerOpen(false);
                    switchVersion(e.target.value);
                  }}
                >
                  {versionConfig.versions.map((ver) => (
                    <option key={ver.version} value={ver.version}>
                      Victoria 3 v{ver.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {visibleGroups.map((group) => (
              <div key={group.id} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div className="v2-muted" style={{ fontSize: "var(--text-xs)", padding: "4px 6px" }}>
                  {t(group.labelKey, group.fallback)}
                </div>
                {group.items.map((item) => (
                  <button
                    key={`${group.id}:${item.route}`}
                    type="button"
                    className={`v2-nav-item ${item.sub ? "is-sub" : ""} ${isNavItemActive(item.route, group.items) ? "is-active" : ""}`}
                    onClick={() => handleNav(item.route)}
                  >
                    <span>{t(item.labelKey, item.fallback)}</span>
                    {item.ready ? <span className="v2-tag is-accent">2.x</span> : null}
                  </button>
                ))}
              </div>
            ))}
            <div style={{ display: "flex", flexDirection: "column", gap: 4, borderTop: "1px solid var(--vic-border-subtle)", paddingTop: 8 }}>
              {manifest.modules.showNews ? (
                <button type="button" className="v2-nav-item" onClick={() => handleNav("/news")}>
                  <span>{t("v2.nav.newsUpdates", "News & Updates")}</span>
                </button>
              ) : null}
              <button type="button" className="v2-nav-item" onClick={() => handleNav("/settings")}>
                <span>{t("ui.settings", "Settings")}</span>
              </button>
              <button type="button" className="v2-nav-item" onClick={() => handleNav("/about")}>
                <span>{t("ui.about", "About")}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
