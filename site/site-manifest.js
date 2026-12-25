window.VICDATA_SITE_MANIFEST = Object.freeze({
  id: "vic3",
  slug: "",
  slugAliases: [],
  basePath: "/",
  isStandalone: false,
  victoria3Version: "1.15.3",
  title: {
    "zh-Hans": "Vic3database",
    en: "Vic3database",
  },
  bodyClasses: [],
  theme: {
    cornerIcon: "assets/dlc/dlc_vc.png",
    badgeIcon: "",
  },
  features: {
    resourceSubsiteDetail: false,
    singleRowTraitFamily: false,
  },
  data: {
    dataIndex: "data-index.js",
    mapData: "",
    provinceMap: "assets/map/provinces.png",
    dataRoot: ".",
    localeRoot: "locales",
    preloadAllChunks: false,
    webpAssetPaths: [],
    supportsVersionSwitch: true,
  },
  modules: {
    views: "*",
    routes: "*",
    characterTabs: "*",
    showNews: true,
    showMap: true,
    skipNonCharacterFilters: false,
  },
  entities: {
    linkable: "*",
    fallbackMode: "text",
    filterRoutes: [],
  },
  search: {
    kinds: "*",
  },
  home: {
    mode: "standard",
  },
  about: {
    mode: "standard",
    siteName: "Vic3database",
    sourceKey: "about.sourceMain",
    tagGroupIds: "*",
    showSpecialRule: true,
    statusDemoMode: "standard",
    stats: [
      { type: "version", labelKey: "about.currentVersion" },
      { type: "count", field: "countries", labelKey: "nav.country" },
      { type: "landStateRegions", labelKey: "nav.region", statKey: "region" },
      { type: "count", field: "cultures", labelKey: "nav.culture" },
      { type: "count", field: "companies", labelKey: "nav.company" },
      { type: "count", field: "ideologies", labelKey: "nav.ideology" },
    ],
  },
  settings: {
    mode: "standard",
    hidePlayerEasterEggsDefault: false,
  },
  localeOverrides: {
    "zh-Hans": {},
    en: {},
  },
});
