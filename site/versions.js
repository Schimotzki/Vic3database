window.VIC3_VERSION_CONFIG = {
  site_title: "Vic3database",
  default_version: "1.15.3",
  libraries: [
    { id: "vic3", label: "Victoria 3 1.15.3", labelKey: "library.vic3", href: "/" },
    { id: "victorian-century", label: "Victorian Century", labelKey: "library.victorianCentury", href: "/vc/" },
    { id: "real-world-resources", label: "Explorable Real-World Resources", labelKey: "library.realWorldResources", href: "/explorable-real-world-resources/" },
    { id: "realism-ai", label: "Realism AI History Line", labelKey: "library.realismAi", href: "/ra/" },
    { id: "tr-rr-compat", label: "Tech & Res - Real Resources Compat", labelKey: "library.trRrCompat", href: "/tr-rr-compat/" },
  ],
  version_groups: [
    { id: "1.15", label: "1.15", major: 1, min_minor: 15, max_minor: 15 },
  ],
  versions: [
    {
      version: "1.15.3",
      label: "1.15.3",
      data_index: "versions/1.15.3/data-index.js?v=site-1.17.000",
      map_data: "versions/1.15.3/map-data.js?v=site-1.12.000",
      province_map: "versions/1.15.3/provinces.png",
      country_flags: "versions/1.15.3/country-flags.js",
    },
    {
      version: "1.15.2",
      label: "1.15.2",
      data_index: "versions/1.15.2/data-index.js?v=site-1.8.003",
      map_data: "versions/1.15.2/map-data.js?v=20261120-1.15.2",
      province_map: "versions/1.15.2/provinces.png",
      country_flags: "versions/1.15.2/country-flags.js",
    },
    {
      version: "1.15.1",
      label: "1.15.1",
      data_index: "versions/1.15.1/data-index.js?v=site-1.8.003",
      map_data: "versions/1.15.1/map-data.js?v=20261113-1.15.1",
      province_map: "versions/1.15.1/provinces.png",
      country_flags: "versions/1.15.1/country-flags.js",
    },
    {
      version: "1.15.0",
      label: "1.15.0",
      data_index: "versions/1.15.0/data-index.js?v=site-1.8.003",
      map_data: "versions/1.15.0/map-data.js?v=20261105-1.15.0",
      province_map: "versions/1.15.0/provinces.png",
      country_flags: "versions/1.15.0/country-flags.js",
    },
  ],
  changelogs: [],
};
