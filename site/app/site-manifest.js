// 声明式站点能力清单（Site Manifest）运行时
// 统一管理站点标识、启用模块、实体链接白名单、搜索范围、首页/关于/设置策略、主题 Token 与文案覆写。

const DEFAULT_VICDATA_LIBRARIES = Object.freeze([
  {
    id: "vic3",
    slug: "",
    slugAliases: [],
    href: "/",
    staticHref: "/index.html",
    legacyHref: "../index.html",
    rootHref: "./index.html",
    label: "Victoria 3 1.15.3",
    labelKey: "library.vic3",
    fallbackLabel: "原版 1.15.3",
  },
  {
    id: "victorian-century",
    slug: "vc",
    slugAliases: [],
    href: "/vc/",
    staticHref: "/vc/index.html",
    legacyHref: "../vc/index.html",
    rootHref: "vc/index.html",
    label: "Victorian Century",
    labelKey: "library.victorianCentury",
    fallbackLabel: "维多利亚世纪",
  },
  {
    id: "real-world-resources",
    slug: "explorable-real-world-resources",
    slugAliases: ["real-resources"],
    href: "/explorable-real-world-resources/",
    staticHref: "/explorable-real-world-resources/index.html",
    legacyHref: "../explorable-real-world-resources/index.html",
    rootHref: "explorable-real-world-resources/index.html",
    label: "Explorable Real-World Resources",
    labelKey: "library.realWorldResources",
    fallbackLabel: "真实资源储量&耕地",
  },
  {
    id: "realism-ai",
    slug: "ra",
    slugAliases: [],
    href: "/ra/",
    staticHref: "/ra/index.html",
    legacyHref: "../ra/index.html",
    rootHref: "ra/index.html",
    label: "Realism AI History Line",
    labelKey: "library.realismAi",
    fallbackLabel: "RA历史时间线 人物站",
  },
  {
    id: "tr-rr-compat",
    slug: "tr-rr-compat",
    slugAliases: [],
    href: "/tr-rr-compat/",
    staticHref: "/tr-rr-compat/index.html",
    legacyHref: "../tr-rr-compat/index.html",
    rootHref: "tr-rr-compat/index.html",
    label: "Tech&Res - Real Resources Compat",
    labelKey: "library.trRrCompat",
    fallbackLabel: "Tech&Res - 真实资源兼容包",
  },
]);

const DEFAULT_STANDARD_ABOUT_STATS = Object.freeze([
  { type: "version", labelKey: "about.currentVersion" },
  { type: "count", field: "countries", labelKey: "nav.country" },
  { type: "landStateRegions", labelKey: "nav.region", statKey: "region" },
  { type: "count", field: "cultures", labelKey: "nav.culture" },
  { type: "count", field: "companies", labelKey: "nav.company" },
  { type: "count", field: "ideologies", labelKey: "nav.ideology" },
]);

function cloneSiteManifestData(value) {
  if (Array.isArray(value)) return value.map((item) => cloneSiteManifestData(item));
  if (value && typeof value === "object") {
    const copy = {};
    for (const [k, v] of Object.entries(value)) copy[k] = cloneSiteManifestData(v);
    return copy;
  }
  return value;
}

function normalizeSiteManifest(rawManifest, legacyStandaloneConfig) {
  const raw = rawManifest && typeof rawManifest === "object" ? rawManifest : {};
  const legacy = legacyStandaloneConfig && typeof legacyStandaloneConfig === "object" ? legacyStandaloneConfig : null;
  const inferredResourcesOnly = raw.home?.mode === "resources" || legacy?.resourcesOnly === true;
  const inferredCharactersOnly = raw.home?.mode === "characters" || legacy?.charactersOnly === true;
  const isStandalone = typeof raw.isStandalone === "boolean" ? raw.isStandalone : Boolean(legacy);

  const id = raw.id || (
    inferredCharactersOnly
      ? "realism-ai"
      : inferredResourcesOnly
        ? "real-world-resources"
        : (isStandalone ? "victorian-century" : "vic3")
  );
  const slug = raw.slug !== undefined
    ? String(raw.slug)
    : (id === "victorian-century"
      ? "vc"
      : id === "real-world-resources"
        ? "explorable-real-world-resources"
        : id === "realism-ai"
          ? "ra"
          : id === "tr-rr-compat"
            ? "tr-rr-compat"
            : "");
  const basePath = raw.basePath || (slug ? `/${slug}/` : "/");
  const slugAliases = Array.isArray(raw.slugAliases)
    ? raw.slugAliases.map(String)
    : (id === "real-world-resources" ? ["real-resources"] : []);

  const defaultViews = inferredCharactersOnly
    ? ["home", "character", "settings", "about"]
    : (inferredResourcesOnly ? ["home", "region", "settings", "about"] : "*");
  const defaultRoutes = inferredCharactersOnly
    ? ["", "home", "character", "settings", "about", "search"]
    : (inferredResourcesOnly
      ? ["", "home", "region", "state-region", "strategic-region", "geographic-region", "settings", "about"]
      : "*");
  const defaultSearchKinds = inferredCharactersOnly
    ? ["character", "characterTrait"]
    : (inferredResourcesOnly
      ? ["region", "stateRegion", "strategicRegion", "geographicRegion", "stateTrait"]
      : "*");
  const defaultEntityLinkable = inferredCharactersOnly
    ? ["character", "characterTrait"]
    : (inferredResourcesOnly
      ? ["stateRegion", "strategicRegion", "geographicRegion", "stateTrait"]
      : "*");

  const modules = {
    views: raw.modules?.views !== undefined ? raw.modules.views : defaultViews,
    routes: raw.modules?.routes !== undefined ? raw.modules.routes : defaultRoutes,
    characterTabs: raw.modules?.characterTabs !== undefined
      ? raw.modules.characterTabs
      : (inferredCharactersOnly ? ["characters", "traits"] : "*"),
    showNews: raw.modules?.showNews !== undefined ? Boolean(raw.modules.showNews) : (!inferredResourcesOnly && !inferredCharactersOnly),
    showMap: raw.modules?.showMap !== undefined ? Boolean(raw.modules.showMap) : (!inferredCharactersOnly),
    skipNonCharacterFilters: raw.modules?.skipNonCharacterFilters !== undefined
      ? Boolean(raw.modules.skipNonCharacterFilters)
      : inferredCharactersOnly,
  };

  const entities = {
    linkable: raw.entities?.linkable !== undefined ? raw.entities.linkable : defaultEntityLinkable,
    fallbackMode: raw.entities?.fallbackMode || (inferredCharactersOnly ? "filter-character" : (inferredResourcesOnly ? "disable" : "text")),
    filterRoutes: Array.isArray(raw.entities?.filterRoutes)
      ? raw.entities.filterRoutes.slice()
      : (inferredCharactersOnly ? ["country", "culture", "religion", "ideology", "interest-group"] : []),
  };

  const search = {
    kinds: raw.search?.kinds !== undefined ? raw.search.kinds : defaultSearchKinds,
  };

  const data = {
    dataIndex: raw.data?.dataIndex ?? legacy?.dataIndex ?? "data-index.js",
    mapData: raw.data?.mapData !== undefined ? raw.data.mapData : (legacy?.mapData ?? ""),
    provinceMap: raw.data?.provinceMap !== undefined ? raw.data.provinceMap : (legacy?.provinceMap ?? "assets/map/provinces.png"),
    dataRoot: raw.data?.dataRoot ?? legacy?.dataRoot ?? ".",
    localeRoot: raw.data?.localeRoot ?? legacy?.localeRoot ?? "locales",
    preloadAllChunks: raw.data?.preloadAllChunks !== undefined ? Boolean(raw.data.preloadAllChunks) : inferredCharactersOnly,
    webpAssetPaths: Array.isArray(raw.data?.webpAssetPaths)
      ? raw.data.webpAssetPaths.slice()
      : (Array.isArray(legacy?.webpAssetPaths) ? legacy.webpAssetPaths.slice() : []),
    supportsVersionSwitch: raw.data?.supportsVersionSwitch !== undefined ? Boolean(raw.data.supportsVersionSwitch) : !isStandalone,
  };

  const home = {
    mode: raw.home?.mode || (inferredCharactersOnly ? "characters" : (inferredResourcesOnly ? "resources" : "standard")),
  };

  const about = {
    mode: raw.about?.mode || (inferredCharactersOnly ? "characters" : "standard"),
    siteName: raw.about?.siteName || (inferredCharactersOnly
      ? "Realism AI History Line — Characters"
      : (isStandalone ? "Victorian Century" : "Vic3database")),
    sourceKey: raw.about?.sourceKey || (inferredCharactersOnly ? "about.sourceRa" : (isStandalone ? "about.sourceVc" : "about.sourceMain")),
    tagGroupIds: raw.about?.tagGroupIds !== undefined
      ? raw.about.tagGroupIds
      : (inferredCharactersOnly ? [1, 5, 9, 10, 11] : "*"),
    showSpecialRule: raw.about?.showSpecialRule !== undefined ? Boolean(raw.about.showSpecialRule) : !inferredCharactersOnly,
    statusDemoMode: raw.about?.statusDemoMode || (inferredCharactersOnly ? "ra" : "standard"),
    stats: Array.isArray(raw.about?.stats) && raw.about.stats.length
      ? raw.about.stats.map((item) => ({ ...item }))
      : cloneSiteManifestData(DEFAULT_STANDARD_ABOUT_STATS),
  };

  const settings = {
    mode: raw.settings?.mode || (inferredCharactersOnly ? "characters-easter-egg" : "standard"),
    hidePlayerEasterEggsDefault: raw.settings?.hidePlayerEasterEggsDefault !== undefined
      ? Boolean(raw.settings.hidePlayerEasterEggsDefault)
      : inferredCharactersOnly,
    easterEggCharacterFileRe: raw.settings?.easterEggCharacterFileRe || "(?:^|\\/)dsk_leaders_asia\\.txt$",
    easterEggTraitFileRe: raw.settings?.easterEggTraitFileRe || "(?:^|\\/)(?:dsk_winner_traits|ra_sponsor_traits)\\.txt$",
  };

  const titleZh = raw.title?.["zh-Hans"] || legacy?.siteTitle || (isStandalone ? "Victorian Century Database" : "Vic3database");
  const titleEn = raw.title?.en || legacy?.siteTitleEn || legacy?.siteTitle || titleZh;

  const bodyClasses = Array.isArray(raw.bodyClasses)
    ? raw.bodyClasses.slice()
    : [
        ...(inferredResourcesOnly ? ["resources-only"] : []),
        ...(inferredCharactersOnly ? ["characters-only"] : []),
      ];

  const theme = {
    cornerIcon: raw.theme?.cornerIcon || "assets/dlc/dlc_vc.png",
    badgeIcon: raw.theme?.badgeIcon || "",
    accentTokens: raw.theme?.accentTokens && typeof raw.theme.accentTokens === "object"
      ? { ...raw.theme.accentTokens }
      : {},
  };

  const features = {
    resourceSubsiteDetail: raw.features?.resourceSubsiteDetail !== undefined
      ? Boolean(raw.features.resourceSubsiteDetail)
      : inferredResourcesOnly,
    singleRowTraitFamily: raw.features?.singleRowTraitFamily !== undefined
      ? Boolean(raw.features.singleRowTraitFamily)
      : inferredCharactersOnly,
  };

  const localeOverrides = {
    "zh-Hans": raw.localeOverrides?.["zh-Hans"] ? { ...raw.localeOverrides["zh-Hans"] } : {},
    en: raw.localeOverrides?.en ? { ...raw.localeOverrides.en } : {},
  };

  const extraResources = Array.isArray(raw.extraResources)
    ? raw.extraResources.map((item) => cloneSiteManifestData(item))
    : [];

  return Object.freeze({
    id,
    slug,
    slugAliases,
    basePath,
    isStandalone,
    resourcesOnly: inferredResourcesOnly,
    charactersOnly: inferredCharactersOnly,
    siteVersion: raw.siteVersion || legacy?.siteVersion || "",
    victoria3Version: raw.victoria3Version || legacy?.victoria3Version || "1.15.3",
    title: {
      "zh-Hans": titleZh,
      en: titleEn,
    },
    bodyClasses,
    theme,
    features,
    data,
    modules,
    entities,
    search,
    home,
    about,
    settings,
    extraResources,
    libraries: Array.isArray(raw.libraries) && raw.libraries.length
      ? raw.libraries.map((entry) => ({ ...entry }))
      : DEFAULT_VICDATA_LIBRARIES,
    localeOverrides,
  });
}

let cachedSiteManifest = null;

function getSiteManifest() {
  if (!cachedSiteManifest) {
    cachedSiteManifest = normalizeSiteManifest(
      typeof window !== "undefined" ? window.VICDATA_SITE_MANIFEST : null,
      typeof window !== "undefined" ? window.VICTORIAN_CENTURY_SITE_CONFIG : null,
    );
    if (typeof document !== "undefined" && document.documentElement && cachedSiteManifest.theme?.accentTokens) {
      for (const [token, value] of Object.entries(cachedSiteManifest.theme.accentTokens)) {
        if (token.startsWith("--") && value) {
          document.documentElement.style.setProperty(token, String(value));
        }
      }
    }
  }
  return cachedSiteManifest;
}

function resetSiteManifestCache() {
  cachedSiteManifest = null;
}

const activeSiteManifest = getSiteManifest();

// 兼容现有全局引用，统一由声明式 Manifest 派生
const standaloneSiteConfig = activeSiteManifest.isStandalone
  ? (window.VICTORIAN_CENTURY_SITE_CONFIG || Object.freeze({
      siteTitle: activeSiteManifest.title["zh-Hans"],
      siteTitleEn: activeSiteManifest.title.en,
      siteVersion: activeSiteManifest.siteVersion,
      victoria3Version: activeSiteManifest.victoria3Version,
      resourcesOnly: activeSiteManifest.resourcesOnly,
      charactersOnly: activeSiteManifest.charactersOnly,
      provinceMap: activeSiteManifest.data.provinceMap,
      dataIndex: activeSiteManifest.data.dataIndex,
      mapData: activeSiteManifest.data.mapData,
      dataRoot: activeSiteManifest.data.dataRoot,
      localeRoot: activeSiteManifest.data.localeRoot,
      webpAssetPaths: activeSiteManifest.data.webpAssetPaths,
    }))
  : null;
const resourcesOnlySite = activeSiteManifest.resourcesOnly === true;
const charactersOnlySite = activeSiteManifest.charactersOnly === true;

function siteId() {
  return getSiteManifest().id;
}

function siteSlug() {
  return getSiteManifest().slug;
}

function siteBasePath() {
  return getSiteManifest().basePath;
}

function siteDisplayTitle(locale = "zh-Hans") {
  const manifest = getSiteManifest();
  if (!manifest.isStandalone) {
    return typeof siteTitle !== "undefined" && siteTitle ? siteTitle : (manifest.title["zh-Hans"] || "Vic3database");
  }
  return (locale === "en" && manifest.title.en) ? manifest.title.en : (manifest.title["zh-Hans"] || manifest.title.en || "Vic3database");
}

// Only indexed data declares version capabilities; do not infer availability from loaded rows.
function datasetCapabilityChunk(kindOrRoute) {
  if (["culture", "cultureTrait", "cultureTraitGroup"].includes(kindOrRoute)) return "culture";
  return kindOrRoute === "religion" ? "religion" : "";
}

function datasetCapabilityAvailable(kindOrRoute) {
  const chunk = datasetCapabilityChunk(kindOrRoute);
  return !chunk || typeof dataIndex === "undefined" || !dataIndex || Boolean(dataIndex.chunks?.[chunk]);
}

function siteDatasetUnavailableMessage(kindOrRoute) {
  if (datasetCapabilityAvailable(kindOrRoute)) return "";
  return t("ui.datasetModuleUnavailable", { module: t(`nav.${datasetCapabilityChunk(kindOrRoute)}`) });
}

function siteViewAvailable(view) {
  const allowed = getSiteManifest().modules.views;
  return datasetCapabilityAvailable(view) && (allowed === "*" || (Array.isArray(allowed) && allowed.includes(view)));
}

function siteRouteAvailable(route) {
  const allowed = getSiteManifest().modules.routes;
  return datasetCapabilityAvailable(route) && (allowed === "*" || (Array.isArray(allowed) && allowed.includes(route)));
}

function siteSearchKindAvailable(kind) {
  const allowed = getSiteManifest().search.kinds;
  return datasetCapabilityAvailable(kind) && (allowed === "*" || (Array.isArray(allowed) && allowed.includes(kind)));
}

function siteEntityLinkable(kind) {
  const allowed = getSiteManifest().entities.linkable;
  return datasetCapabilityAvailable(kind) && (allowed === "*" || (Array.isArray(allowed) && allowed.includes(kind)));
}

function siteCharacterTabAvailable(tab) {
  const allowed = getSiteManifest().modules.characterTabs;
  return allowed === "*" || (Array.isArray(allowed) && allowed.includes(tab));
}

function siteLocaleOverrides(locale) {
  return getSiteManifest().localeOverrides?.[locale] || null;
}

function siteLibraries() {
  return getSiteManifest().libraries || DEFAULT_VICDATA_LIBRARIES;
}
