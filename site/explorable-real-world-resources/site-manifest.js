window.VICDATA_SITE_MANIFEST = Object.freeze({
  "id": "real-world-resources",
  "slug": "explorable-real-world-resources",
  "slugAliases": [
    "real-resources"
  ],
  "basePath": "/explorable-real-world-resources/",
  "isStandalone": true,
  "siteVersion": "1.17.000",
  "victoria3Version": "1.15.3",
  "title": {
    "zh-Hans": "真实资源储量 & 耕地 资料站",
    "en": "Explorable Real-World Resources"
  },
  "bodyClasses": [
    "resources-only"
  ],
  "theme": {
    "cornerIcon": "assets/dlc/dlc_vc.png",
    "badgeIcon": ""
  },
  "features": {
    "resourceSubsiteDetail": true,
    "singleRowTraitFamily": false
  },
  "data": {
    "dataIndex": "data-index.js",
    "mapData": "map-data.js?v=site-1.14.003",
    "provinceMap": "assets/map/provinces.png?v=site-1.16.000",
    "dataRoot": ".",
    "localeRoot": "locales",
    "preloadAllChunks": false,
    "webpAssetPaths": [],
    "supportsVersionSwitch": false
  },
  "modules": {
    "views": [
      "home",
      "region",
      "settings",
      "about"
    ],
    "routes": [
      "",
      "home",
      "region",
      "state-region",
      "strategic-region",
      "geographic-region",
      "settings",
      "about"
    ],
    "characterTabs": [],
    "showNews": false,
    "showMap": true,
    "skipNonCharacterFilters": false
  },
  "entities": {
    "linkable": [
      "region",
      "stateRegion",
      "strategicRegion",
      "geographicRegion",
      "stateTrait"
    ],
    "fallbackMode": "disable",
    "filterRoutes": []
  },
  "search": {
    "kinds": [
      "region",
      "stateRegion",
      "strategicRegion",
      "geographicRegion",
      "stateTrait"
    ]
  },
  "home": {
    "mode": "resources"
  },
  "about": {
    "mode": "standard",
    "siteName": "Explorable Real-World Resources",
    "sourceKey": "about.sourceVc",
    "tagGroupIds": "*",
    "showSpecialRule": true,
    "statusDemoMode": "standard",
    "stats": [
      {
        "type": "version",
        "labelKey": "about.currentVersion"
      },
      {
        "type": "count",
        "field": "countries",
        "labelKey": "nav.country"
      },
      {
        "type": "landStateRegions",
        "labelKey": "nav.region",
        "statKey": "region"
      },
      {
        "type": "count",
        "field": "cultures",
        "labelKey": "nav.culture"
      },
      {
        "type": "count",
        "field": "companies",
        "labelKey": "nav.company"
      },
      {
        "type": "count",
        "field": "ideologies",
        "labelKey": "nav.ideology"
      }
    ]
  },
  "settings": {
    "mode": "standard",
    "hidePlayerEasterEggsDefault": false
  },
  "localeOverrides": {
    "zh-Hans": {
      "erwr.siteTitle": "真实资源储量 & 耕地 资料站",
      "erwr.hero.title": "真实资源储量&耕地模组资料站",
      "erwr.hero.intro1": "本模组原为《维多利亚世纪》中的真实地图资源模块，现以独立形式发布，兼容所有未修改地图的模组。",
      "erwr.hero.intro2": "模组依据现实储量清单与历史产量记录（如 FAOSTAT、BGS 等统计），结合矿石品位与开采条件系数，重制了全球耕地以及煤、铁、铜、铅、硫、金、石油、渔业、捕鲸等资源分布；同时让铁矿、煤矿、铜矿等常规矿产与石油、橡胶一样，可随进程逐步被勘探发现。",
      "erwr.search.placeholder": "搜索地域、战略区域、地区特质……",
      "erwr.hero.navRegion": "地区资源地图",
      "erwr.hero.navRegionDesc": "按资源潜力、MAPI 与地形浏览全球各州分布",
      "erwr.hero.navStats": "资源与人口统计器",
      "erwr.hero.navStatsDesc": "按多州组合汇总矿产储量、耕地与可发现资源",
      "erwr.hero.navSteam": "Steam 模组页",
      "erwr.hero.navSteamDesc": "查看模组订阅、更新日志与兼容性说明",
      "erwr.hero.navDownload": "下载高清资源分布图",
      "erwr.hero.navDownloadDesc": "打包获取 12 张 8K 全球矿产与耕地分布图",
      "erwr.diff.toggle": "对比原版",
      "erwr.diff.added": "mod新增",
      "erwr.diff.removed": "mod删除",
      "erwr.diff.adjusted": "mod调整",
      "erwr.diff.vanillaEffect": "原版效果",
      "erwr.siteVersionBadge": "v1.17.000",
      "erwr.siteVersionLine": "站点 v1.17.000 · 游戏基线 1.15.3"
    },
    "en": {
      "erwr.siteTitle": "Explorable Real-World Resources",
      "erwr.hero.title": "Explorable Real-World Resources Database",
      "erwr.hero.intro1": "Originally the real-world map resource module of Victorian Century, this standalone mod is compatible with all mods that do not alter the map.",
      "erwr.hero.intro2": "Built from real-world resource inventories and historical production records (such as FAOSTAT and BGS) weighted by ore grade and extraction conditions, it rebuilds global arable land alongside coal, iron, copper, lead, sulfur, gold, oil, fisheries, and whaling—while making everyday ores like iron, coal, and copper discoverable over time just like oil and rubber.",
      "erwr.search.placeholder": "Search regions, strategic regions, state traits…",
      "erwr.hero.navRegion": "Resource Map",
      "erwr.hero.navRegionDesc": "Browse global state deposits, MAPI, and terrain layers",
      "erwr.hero.navStats": "Resource & Population Statistics",
      "erwr.hero.navStatsDesc": "Aggregate mineral reserves, arable land, and discoverables across states",
      "erwr.hero.navSteam": "Steam Workshop Page",
      "erwr.hero.navSteamDesc": "Open the Steam Workshop page for downloads and changelogs",
      "erwr.hero.navDownload": "Download High-Res Resource Map",
      "erwr.hero.navDownloadDesc": "Download the complete pack of twelve 8K global resource maps",
      "erwr.diff.toggle": "Compare Vanilla",
      "erwr.diff.added": "mod added",
      "erwr.diff.removed": "mod removed",
      "erwr.diff.adjusted": "mod modified",
      "erwr.diff.vanillaEffect": "vanilla effect",
      "erwr.siteVersionBadge": "v1.17.000",
      "erwr.siteVersionLine": "Site v1.17.000 · Base Game 1.15.3"
    }
  }
});
