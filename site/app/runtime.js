// 站点能力清单函数由 app/site-manifest.js 提供；此处保留版本号配置与数据运行时状态。
const versionConfig = (standaloneSiteConfig || window.VICTORIAN_CENTURY_SITE_CONFIG) ? null : (window.VIC3_VERSION_CONFIG || null);
const standaloneWebpAssetPaths = new Set(getSiteManifest().data?.webpAssetPaths || standaloneSiteConfig?.webpAssetPaths || []);
let countryFlagData = {};

let data = {};
let dataIndex = null;
let loadedDataVersion = "";
const loadedDataChunks = new Set();
let dataChunkLoadPromise = null;
let countries = [];
let cultures = [];
let cultureTraits = [];
let cultureTraitGroups = [];
let cultureHomelandEffects = [];
let stateRegions = [];
let strategicRegions = [];
let geographicRegions = [];
let companies = [];
let companyCharterTypes = [];
let interestGroups = [];
let parties = [];
let interestGroupTraits = [];
let ideologies = [];
let religions = [];
let laws = [];
let lawGroups = [];
let lawAmendments = [];
let technologies = [];
let technologyEras = [];
let achievements = [];
let events = [];
let journalEntries = [];
let journalEntryGroups = [];
let contentEvents = [];
let decisions = [];
let contentByCountry = {};
let buildings = [];
let buildingGroups = [];
let productionMethodGroups = [];
let productionMethods = [];
let goods = [];
let prestigeGoods = [];
let combatUnitGroups = [];
let combatUnitTypes = [];
let mobilizationOptionGroups = [];
let mobilizationOptions = [];
let shipGroups = [];
let shipModificationSlots = [];
let shipModifications = [];
let shipTypes = [];
let diplomaticActions = [];
let treatyArticles = [];
let needsData = null;
let popsData = null;
let characterRecords = [];
let characterTraits = [];
let characterRefs = { byCountry: {}, byCompany: {}, byJournal: {}, byEvent: {}, byDecision: {} };
let allCharacterRecords = [];
let allCharacterTraits = [];
let allCharacterRefs = null;
let characterPortraits = {};
let characterStats = {};
let historicalCharacters = [];
let historicalCharacterStats = {};
let historicalCharacterImages = [];
let historicalCharacterImageStats = {};
let namePools = [];
let namePoolDictionary = { zh: {}, en: {}, nativeOverrides: {}, missingZh: [], missingEn: [] };
let namePoolStats = {};
let mapData = null;
let siteTitle = "Vic3database";
let globalSearchDetailCache = null;

let byTag = new Map();
let byCulture = new Map();
let byStateRegion = new Map();
let byStrategicRegion = new Map();
let byGeographicRegion = new Map();
let byCompany = new Map();
let byInterestGroup = new Map();
let byParty = new Map();
let interestGroupTraitByKey = new Map();
let ideologyByKey = new Map();
let religionByKey = new Map();
let lawByKey = new Map();
let lawGroupByKey = new Map();
let amendmentByKey = new Map();
let technologyByKey = new Map();
let achievementByKey = new Map();
let eventByKey = new Map();
let buildingRecordByKey = new Map();
let buildingGroupByKey = new Map();
let productionMethodGroupByKey = new Map();
let productionMethodByKey = new Map();
let goodByKey = new Map();
let prestigeGoodByKey = new Map();
let stateTraitByKey = new Map();
let stateTraitRegionsByKey = new Map();
let buildingByKey = new Map();
let goodsByKey = new Map();
const ideologyUsageCache = new Map();
let cultureTraitByKey = new Map();
let cultureTraitGroupByKey = new Map();
let byCharacter = new Map();
let characterTraitByKey = new Map();
let journalByKey = new Map();
let decisionByKey = new Map();
let combatUnitGroupByKey = new Map();
let combatUnitByKey = new Map();
let mobilizationOptionGroupByKey = new Map();
let mobilizationOptionByKey = new Map();
let shipGroupByKey = new Map();
let shipModificationSlotByKey = new Map();
let shipModificationByKey = new Map();
let shipTypeByKey = new Map();
let diplomaticActionByKey = new Map();
let treatyArticleByKey = new Map();
let popTypeByKey = new Map();
let byHistoricalCharacter = new Map();
let byHistoricalCharacterImage = new Map();
let byNamePool = new Map();
let changelogData = { baseVersion: "", targetVersion: "", boards: [], changes: [] };
let changelogBoardOrder = ["all"];
let changelogLoadedPair = "";
const announcementItems = Array.isArray(window.VICDATA_ANNOUNCEMENTS) ? window.VICDATA_ANNOUNCEMENTS : [];
const newsItems = Array.isArray(window.VIC3_NEWS_DATA) ? window.VIC3_NEWS_DATA : [];
let stateKeyByProvinceColor = new Map();
let landStrategicRegions = [];
let seaStrategicRegions = [];
let seaStateRegionKeys = new Set();
let landStateRegions = [];
let landGeographicRegions = [];
let groupedGeographicRegions = [];
const MAP_SEA_COLOR = "#c9dde2";
const MAP_OCEAN_BASE_COLOR = "#dce7eb";
const MAP_SEA_BORDER_COLOR = "#7f9ba6";
const MAP_MUTED_COLOR = "#e4e8e3";
const MAP_CULTURE_MATCH_COLOR = "#2f7f64";
const MAP_LAYER_CACHE_LIMIT = 5;
const MAP_LAND_ALPHA = 255;
const MAP_RESOURCE_LAND_ALPHA = 255;
const MAP_SEA_ALPHA = 0;
const MAP_MUTED_ALPHA = 255;
const MAP_LABEL_FONT_FAMILY = "\"Microsoft YaHei UI\", \"Microsoft YaHei\", \"PingFang SC\", \"Noto Sans CJK SC\", Arial, sans-serif";
const MAP_NUMERIC_LABEL_FONT_FAMILY = "\"VicdataMapInter\", Tahoma, Arial, sans-serif";
const VICTORIAN_CENTURY_SOURCE_MARKER = "workshop/content/529340/3219394272";
const CONCEPT_TOOLTIP_DELAY_MS = 120;
const CONCEPT_TOOLTIP_LOCK_MS = 900;
const CONCEPT_TOOLTIP_LEAVE_GRACE_MS = 260;
const CONCEPT_TOOLTIP_MAX_NESTED = 4;

let conceptTooltipTimer = 0;
let conceptTooltipLockTimer = 0;
let conceptTooltipCloseTimer = 0;
let pendingConceptTooltipTarget = null;
let pendingConceptTooltipPoint = null;
let pendingConceptTooltipDepth = 0;
let pendingCloseFromDepth = -1;
let activeConceptTooltipTarget = null;
let activeConceptTooltipPoint = null;
let conceptTooltipLocked = false;
let conceptTooltipChunkRefreshSeq = 0;

const mapRuntime = {
  imageUrl: "assets/map/provinces.png",
  image: null,
  provinceMapImage: null,
  provinceSampleContext: null,
  stateTraitIconImages: new Map(),
  stateTraitIconLoading: null,
  sourcePixels: null,
  width: 4096,
  height: 1808,
  ready: false,
  loading: false,
  error: "",
  transform: {
    scale: 1,
    x: 0,
    y: 0,
  },
  drag: null,
  visibleStateKeys: new Set(),
  stateKeysByIndex: [""],
  ownerKeysByIndex: [""],
  terrainKeysByIndex: [""],
  pixelStateIndexes: null,
  pixelOwnerIndexes: null,
  pixelTerrainIndexes: null,
  filteredCountryTags: new Set(),
  countrySearchMatchedTags: new Set(),
  layerCache: new Map(),
  layerSignature: "",
  tooltipLocked: false,
  tooltipEnteredAfterLock: false,
  tooltipSignature: "",
  tooltipLockTimer: 0,
  tooltipCloseTimer: 0,
  tooltipAnchorPoint: null,
  stateCenters: null,
  statePoles: null,
  worldLabelLayout: null,
};

const state = {
  view: "home",
  mapFullscreen: false,
  mapFullscreenReturn: null,
  mapFullscreenSnapshot: null,
  search: "",
  globalSearch: "",
  globalSearchDialogOpen: false,
  infoDialog: "",
  globalSearchIncludeLegacy: false,
  globalSearchDetailed: false,
  globalSearchActiveIndex: 0,
  changelogBoard: "all",
  changelogSearch: "",
  changelogPair: "",
  changelogLoading: false,
  changelogError: "",
  newsCategory: "all",
  newsPage: 1,
  newsQuery: "",
  newsYear: "all",
  newsSelected: "",
  homeNewsCategory: "all",
  flags: new Set(),
  tiers: new Set(),
  types: new Set(),
  strategicRegions: new Set(),
  heritageGroups: new Set(),
  heritages: new Set(),
  languageGroups: new Set(),
  languages: new Set(),
  resourceFilters: new Set(),
  stateTraitFilters: new Set(),
  companyKinds: new Set(),
  companyCategories: new Set(),
  companyRestrictionFilter: "",
  companyUnincorporatedOnly: false,
  companyRecentUpdateVersions: new Set(),
  companyCrossStrategicRegion: false,
  companyViewMode: "",
  companyFiltersCollapsed: false,
  includeIndustryCharter: false,
  companyPrestigeGoods: new Set(),
  companyDlcs: new Set(),
  ideologyTypes: new Set(),
  ideologyGroups: new Set(),
  ideologyOccurrences: new Set(),
  ideologyLawGroups: new Set(),
  lawGroups: new Set(),
  lawAmendmentFeatures: new Set(),
  commonLawIdeologyOnly: false,
  victorianCenturyChangeKinds: new Set(),
  resultsPanelMode: "side",
  countryMobileFiltersOpen: false,
  countryMobileMapOpen: true,
  countryMobileListScrollTop: 0,
  countryMobileSearchDraft: "",
  countryMobileFilterCategory: "type",
  countryMobileRestoreScrollPending: false,
  cultureMobileFiltersOpen: false,
  cultureMobileMapOpen: true,
  cultureMobileListScrollTop: 0,
  cultureMobileSearchDraft: "",
  cultureMobileFilterCategory: "heritage",
  cultureMobileExpandedHeritageGroup: "",
  cultureMobileExpandedLanguageGroup: "",
  cultureMobileExpandedStrategicRegionContinent: "",
  cultureMobileRestoreScrollPending: false,
  whiteDecentralized: false,
  subjectOverlordColors: true,
  omitIndigenousLanguagesCultures: true,
  omitDecentralizedTags: false,
  hidePlayerEasterEggs: Boolean(getSiteManifest().settings?.hidePlayerEasterEggsDefault),
  dimUnfilteredCountries: false,
  tradition: "",
  sort: "key",
  selectedTag: "",
  countryDetailTab: "variants",
  countryDetailSubtab: "",
  countryDetailFlavorTab: "journal",
  selectedCulture: "",
  selectedStateRegion: "",
  mapSelectedStateRegion: "",
  selectedStrategicRegion: "",
  selectedGeographicRegion: "",
  selectedCompany: "",
  companySolver: {
    selectedBuildings: new Set(),
    status: "idle",
    requestId: 0,
    page: 1,
    pageCount: 0,
    total: 0,
    truncated: false,
    maxResults: 5000,
    solutions: [],
    allSolutions: [],
    companyUsage: [],
    usageOpen: false,
    selectedPrestigeGoods: new Set(),
    buildingPickerOpen: true,
    prestigeFilterOpen: false,
    advancedFilterOpen: false,
    constraintsOpen: false,
    companyConstraintSearch: "",
    requiredCompanies: new Set(),
    excludedCompanies: new Set(),
    selectedKinds: new Set(),
    selectedDlcs: new Set(),
    selectedVcChanges: new Set(),
    companyCount: 1,
    autoCompanyCount: true,
    unrestrictedOnly: false,
    excludeConstructionCompany: false,
    excludeGenericCompanies: false,
    excludeEasterEggCompanies: false,
    selectedCountryTag: "",
    countrySearch: "",
    sortBy: "default",
    progress: { visited: 0, solutions: 0, found: 0 },
    selectedSolution: null,
    error: "",
  },
  companyComposer: {
    selectedCompanyKeys: [],
    selectedExtensions: {},
    selectedCountryTag: "",
    countrySearch: "",
  },
  outputCalculator: {
    initialized: false,
    scenarios: [],
    nextSeq: 1,
    activeIndex: 0,
    baselineIndex: 0,
    priceOffsets: {},
    globalThroughput: 0,
    globalOutputBonus: 0,
    globalEmployeeBonus: 0,
    avgWeeklyWage: 0,
    decreeTier: 20,
    countryRank: "great_power",
    prestigeRank: 1,
    activePrinciples: [],
    buildingPickerOpen: false,
    buildingSearch: "",
    buildingGroupFilter: "all",
    buffsOpen: false,
    stateSearch: "",
    companySearch: "",
    prosperitySearch: "",
    sensitivityGoodKey: "",
    matrixRowGoodKey: "",
    matrixColGoodKey: "",
    compareTargetIndex: 1,
    openPmGroupKey: "",
  },
  industryPlanner: {
    initialized: false,
    entries: [],
    nextEntrySeq: 1,
    globalThroughput: 0,
    globalOutputBonus: 0,
    globalEmployeeBonus: 0,
    economyOfScaleCap: 20,
    techEraPreset: "",
    automationPreset: "keep",
    efficiencySortBy: "gdp",
    statePanelOpen: false,
    advancedPanelOpen: false,
    routesPanelOpen: false,
    selectedStateKeys: [],
    stateSearch: "",
    stateCountryTag: "",
    buildingSearch: "",
    buildingGroupFilter: "all",
    showSpecialBuildings: false,
    addGridMode: "square",
    addCatalogCollapsed: false,
    goodsFilter: "all",
    producerOverrides: {},
    priceOffsets: {},
    avgWeeklyWage: 0,
    lastSolvePreview: null,
    undoSnapshot: null,
    openPmRowId: "",
    openPmGroupKey: "",
    guideOpen: false,
    buffsPanelOpen: false,
    activeDecrees: [],
    decreeTier: 20,
    countryRank: "great_power",
    prestigeRank: 1,
    activePrinciples: [],
    companyOwnSearch: "",
    companyProsperitySearch: "",
    companyThroughputConfigs: [],
    companyProsperityKeys: [],
    activeTechnologyKeys: [],
    importedCompanyKeys: [],
    importedCompanyExtensions: {},
    importedCountryTag: "",
    applyStateTraitsMode: "auto",
    includeAutoSubsistence: false,
    entriesSortBy: "order",
    compareSnapshot: null,
  },
  selectedIdeology: "",
  selectedReligion: "",
  selectedInterestGroup: "",
  selectedInterestGroupFlavor: "",
  selectedParty: "",
  selectedPartyFlavor: "",
  selectedLaw: "",
  selectedLawAmendment: "",
  lawTab: "laws",
  selectedTechnology: "",
  selectedAchievement: "",
  selectedEvent: "",
  selectedJournal: "",
  selectedDecision: "",
  journalSourceKinds: new Set(),
  journalChangeKinds: new Set(),
  eventChangeKinds: new Set(),
  decisionSourceKinds: new Set(),
  eventTypes: new Set(),
  eventFlavorKinds: new Set(),
  selectedBuilding: "",
  selectedGood: "",
  selectedPrestigeGood: "",
  selectedCharacter: "",
  selectedCharacterTrait: "",
  characterTab: "characters",
  characterViewMode: "list",
  characterFiltersCollapsed: false,
  characterPage: 1,
  characterSearch: "",
  characterTraitSearch: "",
  characterAppearances: new Set(),
  characterRoles: new Set(),
  characterCountries: new Set(),
  characterRegions: new Set(),
  characterCultures: new Set(),
  characterReligions: new Set(),
  characterInterestGroups: new Set(),
  characterIdeologies: new Set(),
  characterDlcs: new Set(),
  characterEra: "",
  characterYearStart: "",
  characterYearEnd: "",
  characterOnlyValidDna: false,
  characterOnlyPortrait: false,
  characterChangeKinds: new Set(),
  characterTraitTypes: new Set(),
  characterTraitModifierScopes: new Set(),
  characterTraitChangeKinds: new Set(),
  characterSources: new Set(),
  characterGenders: new Set(),
  selectedNamePool: "",
  namePoolSearch: "",
  namePoolDetailSearch: "",
  namePoolDetailPool: "all",
  namePoolShowEmpty: false,
  namePoolVisibleFields: new Set(["zh", "en", "native", "key"]),
  namePoolGenerator: {
    open: false,
    cultureKey: "__filtered__",
    gender: "random",
    rank: "random",
    count: 5,
    results: [],
    detailGender: "random",
    detailRank: "random",
    detailLockedFirst: null,
    detailLockedLast: null,
    detailResult: null,
  },
  economySearch: "",
  militaryBranch: "army",
  militaryTopic: "units",
  militarySearch: "",
  militaryCultureGraphics: "default",
  militaryShipConfigByKey: {},
  selectedCombatUnit: "",
  selectedMobilizationOption: "",
  selectedShipType: "",
  selectedShipModification: "",
  goodsPanel: "list",
  prestigeGoodsSearch: "",
  prestigeGoodsKind: "all",
  prestigeGoodsCategory: "all",
  prestigeGoodsEffect: "all",
  prestigeGoodsGroupBy: "baseGood",
  prestigeGoodsSort: "name",
  needsTable: "substitutes",
  needsCompareBaseline: false,
  needsLoadError: "",
  popTab: "professions",
  selectedPopType: "",
  selectedPopModifier: "",
  popQualSearch: "",
  popQualStrata: "all",
  popQualMode: "all",
  popQualExpandedKeys: new Set(),
  popQualExpandedRelatedMods: new Set(),
  popQualShowAllGlobalMods: false,
  popQualModSearch: "",
  popQualModCategory: "all",
  popQualModVcOnly: false,
  popQualCalcSort: "monthly",
  popQualCalcTargetCount: 1000,
  popQualCalcFocusPop: "",
  popFallbackBaselineVersion: "",
  popLoadError: "",
  popCultureLoadError: "",
  popPrimaryCultureSearch: "",
  popTargetCultureSearch: "",
  popStateReligionSearch: "",
  popTargetReligionSearch: "",
  popQualCalcShowAllMods: false,
  popQualCalc: {
    sourcePop: "peasants",
    workforce: 10000,
    literacy: 30,
    wealth: 15,
    acceptanceMode: "relations",
    citizenshipLaw: "law_national_supremacy",
    churchLaw: "law_freedom_of_conscience",
    acceptanceBonusIds: [],
    isPrimaryCulture: true,
    heritageMatch: "same",
    languageMatch: "same",
    traditionMatch: "none",
    isHomeland: true,
    religionMatch: "state",
    primaryCultureKey: "",
    primaryCultureKeys: [],
    popCultureKey: "",
    stateReligionKey: "",
    prevStateReligionKey: "",
    popReligionKey: "",
    culturalAcceptance: 80,
    religiousAcceptance: "high",
    isSerfdomPeasant: false,
    totalSeparation: false,
    peasantLevies: false,
    warriorCaste: false,
    isAtheist: false,
    deployedWar: false,
    stateMultPct: 0,
    activeModifierIds: [],
    socialHierarchyLaw: "",
  },
  selectedProductionMethods: new Map(),
  openProductionMethodGroup: "",
  achievementSearch: "",
  achievementWallScrollTop: 0,
  technologyMode: "home",
  technologyCategory: "production",
  technologySearch: "",
  technologyEraFilter: "",
  technologyListChangeKinds: new Set(),
  technologyViewport: { x: 0, y: 0, scale: 1 },
  selectedGlobalResult: "",
  globalSearchColorRestoreTag: "",
  detailKind: "country",
  regionListMode: "state",
  regionMapView: "default",
  mapMode: "resource",
  mapSubject: "",
  countryIncorporationMapEnabled: false,
  incorporationCalculatorCultures: new Set(),
  incorporationCalculatorAppliedCultures: new Set(),
  incorporationCalculatorHomelandEffects: new Set(),
  incorporationCalculatorAppliedHomelandEffects: new Set(),
  incorporationCalculatorTraditionEffects: new Set(),
  incorporationCalculatorAppliedTraditionEffects: new Set(),
  incorporationCalculatorManualTraditions: new Map(),
  incorporationCalculatorAppliedManualTraditions: new Map(),
  incorporationCalculatorFilterHeritageGroups: new Set(),
  incorporationCalculatorFilterHeritages: new Set(),
  incorporationCalculatorFilterLanguageGroups: new Set(),
  incorporationCalculatorFilterLanguages: new Set(),
  incorporationCalculatorFilterTradition: "",
  incorporationCalculatorFiltersOpen: false,
  incorporationCalculatorFilterGroupsOpen: {
    heritage: false,
    language: false,
    tradition: false,
  },
  incorporationCalculatorCandidateCultures: new Map(),
  incorporationCalculatorSearch: "",
  incorporationCalculatorCountryTag: "",
  incorporationCalculatorCountrySearch: "",
  incorporationCalculatorEffectSearch: "",
  incorporationCalculatorYearFilter: null,
  incorporationCalculatorInspectedState: "",
  incorporationCalculatorGuideOpen: false,
  incorporationCalculatorDynamicOpen: false,
  incorporationCalculatorEffectsOpen: null,
  incorporationCalculatorTraditionEffectsOpen: null,
  incorporationCalculatorManualTraditionsOpen: false,
  stateStatisticsCalculatorSelected: new Set(),
  stateStatisticsCalculatorApplied: new Set(),
  stateStatisticsCalculatorSearch: "",
  stateStatisticsCalculatorDirty: false,
  stateStatisticsCalculatorCountryTag: "",
  stateStatisticsCalculatorCountrySearch: "",
  stateStatisticsCalculatorBatchTab: "country",
  stateStatisticsCalculatorBatchSearch: "",
  stateStatisticsCalculatorIncludeSplitResources: false,
  stateStatisticsCalculatorHighlightResource: "",
  stateStatisticsCalculatorExpandedResources: new Set(),
  stateStatisticsCalculatorRegionSort: "population",
  stateStatisticsCalculatorSelectedExpanded: false,
  stateStatisticsCalculatorGuideOpen: false,
  theme: "votp",
};

const tierOrder = ["hegemony", "empire", "kingdom", "grand_principality", "principality", "city_state"];

const countryTypeOrder = ["recognized", "colonial", "company", "unrecognized", "decentralized"];

function hasVictorianCenturyChange(item) {
  return Boolean(item?.vc_change_kind);
}

function companyRecentUpdates(item) {
  if (Array.isArray(item?.recent_updates) && item.recent_updates.length) return item.recent_updates;
  if (!item?.recent_update_kind) return [];
  const version = String(typeof data !== "undefined" ? (data.meta?.victoria3_version || "") : "").trim()
    || (typeof loadedDataVersion !== "undefined" ? String(loadedDataVersion || "").trim() : "");
  const from = String(typeof data !== "undefined" ? (data.meta?.recent_update_from || "") : "").trim();
  return [{
    version,
    from,
    kind: item.recent_update_kind,
    fields: item.recent_update_fields || [],
    ...(item.recent_update_before ? { before: item.recent_update_before } : {}),
  }];
}

function hasRecentUpdate(item) {
  return companyRecentUpdates(item).length > 0;
}

function toggleVictorianCenturyChangeKind(kind) {
  if (state.victorianCenturyChangeKinds.has(kind)) state.victorianCenturyChangeKinds.delete(kind);
  else state.victorianCenturyChangeKinds.add(kind);
}

const countryTypeTagLabels = {
  recognized: "受认可国家",
  colonial: "殖民国家",
  unrecognized: "未受认可国家",
  decentralized: "松散政权",
  company: "公司国家",
};

function formatTooltipDescription(template, values = {}) {
  return String(template || "").replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ""));
}

const buildingIconFileByKey = {
  building_coal_mine: "coal_mine.png",
  building_iron_mine: "iron_mine.png",
  building_copper_mine: "copper_mine.png",
  building_lead_mine: "lead_mine.png",
  building_sulfur_mine: "sulfur_mine.png",
  building_gold_mine: "gold_mine.png",
  building_gold_field: "gold_fields.png",
  building_logging_camp: "logging_camp.png",
  building_whaling_station: "whaling_station.png",
  building_rubber_plantation: "rubber_lodge.png",
  building_oil_rig: "oil_rig.png",
  building_fishing_wharf: "fishing_wharf.png",
  building_silk_plantation: "silk_plantation.png",
  building_coffee_plantation: "coffee_plantation.png",
  building_wheat_farm: "wheat_farm.png",
  building_millet_farm: "millet_farm.png",
  building_dye_plantation: "dye_plantation.png",
  building_cotton_plantation: "cotton_plantation.png",
  building_rice_farm: "rice_farm.png",
  building_tobacco_plantation: "tobacco_plantation.png",
  building_maize_farm: "maize_farm.png",
  building_livestock_ranch: "cattle_ranch.png",
  building_sugar_plantation: "sugar_plantation.png",
  building_tea_plantation: "tea_plantation.png",
  building_vineyard: "vineyards.png",
  building_banana_plantation: "banana_plantation.png",
  building_opium_plantation: "opium_plantation.png",
  building_rye_farm: "rye_farm.png",
  building_power_plant: "power_plant.png",
  building_port: "building_port.png",
  building_trade_center: "building_trade_center.png",
  building_railway: "building_railway.png",
  building_art_academy: "building_arts_academy.png",
  building_university: "building_university.png",
  building_panama_canal: "panama_canal.png",
  building_suez_canal: "suez_canal.png",
  building_skyscraper: "skyscraper.png",
  building_glassworks: "glassworks.png",
  building_textile_mill: "textile_industry.png",
  building_tooling_workshop: "tooling_workshops.png",
  building_furniture_manufactory: "furniture_manufacturies.png",
  building_food_industry: "food_industry.png",
  building_shipyard: "shipyards.png",
  building_paper_mill: "paper_mills.png",
  building_electrics_industry: "electrics_industry.png",
  building_motor_industry: "motor_industry.png",
  building_chemical_plant: "chemicals_industry.png",
  building_synthetics_plant: "synthetics_plants.png",
  building_steel_mill: "steel_mills.png",
  building_automotive_industry: "vehicles_industry.png",
  building_explosives_factory: "explosives_factory.png",
  building_munition_plant: "munition_plants.png",
  building_artillery_foundry: "artillery_foundry.png",
  building_arms_industry: "arms_industry.png",
  building_military_shipyards: "military_shipyards.png",
};

const strategicRegionOrder = [
  "region_western_europe",
  "region_southern_europe",
  "region_central_europe",
  "region_northern_europe",
  "region_balkans",
  "region_eastern_europe",
  "region_russia",
  "region_central_asia",
  "region_greater_persia",
  "region_near_east",
  "region_arabia",
  "region_india",
  "region_north_india",
  "region_south_india",
  "region_himalayas",
  "region_indochina",
  "region_indonesia",
  "region_south_china",
  "region_north_china",
  "region_northeast_asia",
  "region_siberia",
  "region_canada",
  "region_atlantic_coast",
  "region_great_plains",
  "region_pacific_coast",
  "region_mexico",
  "region_central_america",
  "region_caribbean",
  "region_gran_colombia",
  "region_andes",
  "region_la_plata",
  "region_brazil",
  "region_oceania",
  "region_north_africa",
  "region_nile_basin",
  "region_west_africa",
  "region_niger",
  "region_equatorial_africa",
  "region_east_africa",
  "region_southern_africa",
];

const strategicRegionOrderByKey = new Map(strategicRegionOrder.map((key, index) => [key, index]));

const strategicRegionContinentGroups = [
  {
    key: "europe",
    name: "欧洲",
    regions: [
      "region_western_europe",
      "region_southern_europe",
      "region_central_europe",
      "region_northern_europe",
      "region_balkans",
      "region_eastern_europe",
      "region_russia",
    ],
  },
  {
    key: "asia",
    name: "亚洲",
    regions: [
      "region_central_asia",
      "region_greater_persia",
      "region_near_east",
      "region_arabia",
      "region_india",
      "region_north_india",
      "region_south_india",
      "region_himalayas",
      "region_indochina",
      "region_indonesia",
      "region_south_china",
      "region_north_china",
      "region_northeast_asia",
      "region_siberia",
    ],
  },
  {
    key: "americas_oceania",
    name: "美洲与大洋洲",
    regions: [
      "region_canada",
      "region_atlantic_coast",
      "region_great_plains",
      "region_pacific_coast",
      "region_mexico",
      "region_central_america",
      "region_caribbean",
      "region_gran_colombia",
      "region_andes",
      "region_la_plata",
      "region_brazil",
      "region_oceania",
    ],
  },
  {
    key: "africa",
    name: "非洲",
    regions: [
      "region_north_africa",
      "region_nile_basin",
      "region_west_africa",
      "region_niger",
      "region_equatorial_africa",
      "region_east_africa",
      "region_southern_africa",
    ],
  },
];

const strategicRegionContinentByKey = new Map(strategicRegionContinentGroups.flatMap((group) => (
  group.regions.map((regionKey) => [regionKey, group.key])
)));

const heritageGroupOrder = [
  "heritage_group_european",
  "heritage_group_middle_eastern",
  "heritage_group_central_asian",
  "heritage_group_south_asian",
  "heritage_group_east_asian",
  "heritage_group_southeast_asian",
  "heritage_group_indigenous_american",
  "heritage_group_indigenous_oceanic",
  "heritage_group_african",
];

const heritageGroupOrderByKey = new Map(heritageGroupOrder.map((key, index) => [key, index]));

const stateTraitFilterOptions = [
  { key: "all", labelKey: "filter.stateTrait.all" },
  { key: "waterways", labelKey: "filter.stateTrait.waterways" },
  { key: "land", labelKey: "filter.stateTrait.land" },
  { key: "resources", labelKey: "filter.stateTrait.resources" },
  { key: "colonial_environment", labelKey: "filter.stateTrait.colonialEnvironment" },
  { key: "mapi", labelKey: "filter.stateTrait.mapi" },
];

const resourceFilterGroups = [
  {
    key: "mines",
    filters: [
      { key: "building_coal_mine", label: "煤矿", resources: ["building_coal_mine"] },
      { key: "building_iron_mine", label: "铁矿", resources: ["building_iron_mine"] },
      { key: "building_copper_mine", label: "铜矿", resources: ["building_copper_mine"] },
      { key: "building_lead_mine", label: "铅矿", resources: ["building_lead_mine"] },
      { key: "building_sulfur_mine", label: "硫矿", resources: ["building_sulfur_mine"] },
      { key: "building_gold_mine", label: "金矿", resources: ["building_gold_mine"] },
      { key: "building_gold_field", label: "金矿区", resources: ["building_gold_field"] },
    ],
  },
  {
    key: "resources",
    filters: [
      { key: "building_fishing_wharf", label: "渔业码头", resources: ["building_fishing_wharf"] },
      { key: "building_whaling_station", label: "捕鲸站", resources: ["building_whaling_station"] },
      { key: "building_logging_camp", label: "伐木营地", resources: ["building_logging_camp"] },
      { key: "building_rubber_plantation", label: "橡胶种植园", resources: ["building_rubber_plantation"] },
      { key: "building_oil_rig", label: "油井", resources: ["building_oil_rig"] },
    ],
  },
  {
    key: "agriculture",
    filters: [
      { key: "building_wheat_farm", label: "小麦农场", arableResources: ["building_wheat_farm"] },
      { key: "building_rye_farm", label: "黑麦农场", arableResources: ["building_rye_farm"] },
      { key: "building_rice_farm", label: "水稻农场", arableResources: ["building_rice_farm"] },
      { key: "building_maize_farm", label: "玉米农场", arableResources: ["building_maize_farm"] },
      { key: "building_millet_farm", label: "杂谷农场", arableResources: ["building_millet_farm"] },
      { key: "building_livestock_ranch", label: "畜牧场", arableResources: ["building_livestock_ranch"] },
      { key: "building_vineyard", label: "葡萄园", arableResources: ["building_vineyard"] },
      { key: "building_coffee_plantation", label: "咖啡种植园", arableResources: ["building_coffee_plantation"] },
      { key: "building_tea_plantation", label: "茶叶种植园", arableResources: ["building_tea_plantation"] },
      { key: "building_tobacco_plantation", label: "烟草种植园", arableResources: ["building_tobacco_plantation"] },
      { key: "building_opium_plantation", label: "鸦片种植园", arableResources: ["building_opium_plantation"] },
      { key: "building_banana_plantation", label: "香蕉种植园", arableResources: ["building_banana_plantation"] },
      { key: "building_sugar_plantation", label: "糖料作物种植园", arableResources: ["building_sugar_plantation"] },
      { key: "building_silk_plantation", label: "丝绸种植园", arableResources: ["building_silk_plantation"] },
      { key: "building_cotton_plantation", label: "棉花种植园", arableResources: ["building_cotton_plantation"] },
      { key: "building_dye_plantation", label: "染料作物种植园", arableResources: ["building_dye_plantation"] },
    ],
  },
  {
    key: "subsistence",
    filters: [
      { key: "subsistence_buildings", labelKey: "filter.subsistenceBuildings", icon: "pops/peasants.webp", mapMode: "subsistenceBuildings", mapOnly: true },
    ],
  },
  {
    key: "light_industry",
    companyOnly: true,
    filters: [
      { key: "building_glassworks", label: "玻璃厂", companyBuildings: ["building_glassworks"] },
      { key: "building_textile_mill", label: "纺织厂", companyBuildings: ["building_textile_mill"] },
      { key: "building_tooling_workshop", label: "工艺装备工坊", companyBuildings: ["building_tooling_workshop"] },
      { key: "building_furniture_manufactory", label: "家具制造厂", companyBuildings: ["building_furniture_manufactory"] },
      { key: "building_food_industry", label: "食品厂", companyBuildings: ["building_food_industry"] },
      { key: "building_shipyard", label: "造船厂", companyBuildings: ["building_shipyard"] },
      { key: "building_paper_mill", label: "造纸厂", companyBuildings: ["building_paper_mill"] },
    ],
  },
  {
    key: "heavy_industry",
    companyOnly: true,
    filters: [
      { key: "building_electrics_industry", label: "电子厂", companyBuildings: ["building_electrics_industry"] },
      { key: "building_motor_industry", label: "动力机械厂", companyBuildings: ["building_motor_industry"] },
      { key: "building_chemical_plant", label: "肥料厂", companyBuildings: ["building_chemical_plant"] },
      { key: "building_synthetics_plant", label: "化学合成厂", companyBuildings: ["building_synthetics_plant"] },
      { key: "building_steel_mill", label: "炼钢厂", companyBuildings: ["building_steel_mill"] },
      { key: "building_automotive_industry", label: "汽车工业", companyBuildings: ["building_automotive_industry"] },
      { key: "building_explosives_factory", label: "炸药厂", companyBuildings: ["building_explosives_factory"] },
    ],
  },
  {
    key: "military_industry",
    companyOnly: true,
    filters: [
      { key: "building_munition_plant", label: "弹药厂", companyBuildings: ["building_munition_plant"] },
      { key: "building_artillery_foundry", label: "火炮铸造厂", companyBuildings: ["building_artillery_foundry"] },
      { key: "building_arms_industry", label: "武器厂", companyBuildings: ["building_arms_industry"] },
    ],
  },
  {
    key: "infrastructure",
    companyOnly: true,
    filters: [
      { key: "building_power_plant", label: "发电厂", companyBuildings: ["building_power_plant"] },
      { key: "building_port", label: "港口", companyBuildings: ["building_port"] },
      { key: "building_trade_center", label: "贸易中心", companyBuildings: ["building_trade_center"] },
      { key: "building_railway", label: "铁路", companyBuildings: ["building_railway"] },
      { key: "building_art_academy", label: "艺术学院", companyBuildings: ["building_art_academy"] },
    ],
  },
];

const companySolverBuildingGroups = [
  { key: "resources", labelKey: "board.company.solverGroup.resources", filters: ["building_coal_mine", "building_iron_mine", "building_copper_mine", "building_lead_mine", "building_sulfur_mine", "building_gold_mine", "building_fishing_wharf", "building_whaling_station", "building_logging_camp", "building_rubber_plantation", "building_oil_rig"] },
  { key: "agriculture", labelKey: "board.company.solverGroup.agriculture", filters: ["building_wheat_farm", "building_rye_farm", "building_rice_farm", "building_maize_farm", "building_millet_farm", "building_livestock_ranch", "building_vineyard", "building_coffee_plantation", "building_tea_plantation", "building_tobacco_plantation", "building_opium_plantation", "building_banana_plantation", "building_sugar_plantation", "building_silk_plantation", "building_cotton_plantation", "building_dye_plantation"] },
  { key: "light_industry", labelKey: "board.company.solverGroup.lightIndustry", filters: ["building_glassworks", "building_textile_mill", "building_tooling_workshop", "building_furniture_manufactory", "building_food_industry", "building_shipyard", "building_paper_mill"] },
  { key: "heavy_military", labelKey: "board.company.solverGroup.heavyMilitary", filters: ["building_electrics_industry", "building_motor_industry", "building_chemical_plant", "building_synthetics_plant", "building_steel_mill", "building_automotive_industry", "building_explosives_factory", "building_munition_plant", "building_artillery_foundry", "building_arms_industry"] },
  { key: "infrastructure", labelKey: "board.company.solverGroup.infrastructure", filters: ["building_power_plant", "building_port", "building_trade_center", "building_railway", "building_art_academy"] },
].map((group) => ({ ...group, items: group.filters.map((buildingKey) => ({ buildingKey })) }));

const companySolverBuildingByKey = new Map(companySolverBuildingGroups.flatMap((group) => group.items.map((item) => [item.buildingKey, item])));

const companyToolDefaultGroupByBuildingKey = new Map(
  companySolverBuildingGroups.flatMap((group, groupIndex) => (
    group.filters.map((buildingKey, itemIndex) => [buildingKey, { groupKey: group.key, order: itemIndex, groupIndex }])
  )),
);

function companyToolsFeatureAvailable() {
  return Boolean(
    standaloneSiteConfig
    || (typeof companies !== "undefined" && companies.length > 0)
    || (typeof dataIndex !== "undefined" && dataIndex?.chunks?.company),
  );
}

function classifyDynamicCompanyBuildingGroup(buildingKey, buildingRecord) {
  const mapped = companyToolDefaultGroupByBuildingKey.get(buildingKey);
  if (mapped) return mapped.groupKey;
  const boardGroupKey = String(buildingRecord?.board_group?.key || "").toLowerCase();
  const categoryKey = String(buildingRecord?.building_group?.category_key || "").toLowerCase();
  const bgKey = String(buildingRecord?.building_group?.key || "").toLowerCase();
  const key = String(buildingKey || "").toLowerCase();
  if (/mine|resource|extract|logging|fishing|whal|oil|rubber/.test(boardGroupKey) || /mine|resource|extract/.test(bgKey) || /_mine$|_oil_rig$|_logging_camp$/.test(key)) {
    return "resources";
  }
  if (/agri|farm|ranch|plantation|agro/.test(boardGroupKey) || /agri|agro|plantation/.test(bgKey) || /_farm$|_ranch$|_plantation$|_vineyard$/.test(key)) {
    return "agriculture";
  }
  if (/light/.test(boardGroupKey) || /textile|glass|tooling|furniture|food|shipyard|paper/.test(key)) {
    return "light_industry";
  }
  if (/heavy|military|defense|munition/.test(boardGroupKey) || /military/.test(categoryKey) || /steel|motor|chemical|synthetic|electric|automotive|explosive|munition|artillery|arms/.test(key)) {
    return "heavy_military";
  }
  return "infrastructure";
}

function buildCompanyToolBuildingGroups(companyList = typeof companies !== "undefined" ? companies : [], buildingMap = typeof buildingRecordByKey !== "undefined" ? buildingRecordByKey : null) {
  if (!Array.isArray(companyList) || !companyList.length) {
    return companySolverBuildingGroups;
  }
  const referencedKeys = new Set();
  const extractKey = (item) => (typeof item === "string" ? item : item?.key || item?.id?.replace(/^building:/, "") || "");
  for (const company of companyList) {
    for (const item of company?.building_types || []) {
      const key = extractKey(item);
      if (key) referencedKeys.add(key);
    }
    for (const item of company?.extension_building_types || []) {
      const key = extractKey(item);
      if (key) referencedKeys.add(key);
    }
    for (const group of company?.choice_groups || company?.choiceGroups || []) {
      for (const item of group?.options || []) {
        const key = extractKey(item);
        if (key) referencedKeys.add(key);
      }
    }
  }
  if (!referencedKeys.size) return companySolverBuildingGroups;

  const groupedKeys = new Map(companySolverBuildingGroups.map((group) => [group.key, []]));
  for (const buildingKey of referencedKeys) {
    const record = buildingMap?.get ? buildingMap.get(buildingKey) : null;
    const groupKey = classifyDynamicCompanyBuildingGroup(buildingKey, record);
    if (!groupedKeys.has(groupKey)) groupedKeys.set(groupKey, []);
    groupedKeys.get(groupKey).push(buildingKey);
  }

  return companySolverBuildingGroups
    .map((template) => {
      const keys = (groupedKeys.get(template.key) || []).slice().sort((left, right) => {
        const leftOrder = companyToolDefaultGroupByBuildingKey.get(left)?.order ?? Number.MAX_SAFE_INTEGER;
        const rightOrder = companyToolDefaultGroupByBuildingKey.get(right)?.order ?? Number.MAX_SAFE_INTEGER;
        if (leftOrder !== rightOrder) return leftOrder - rightOrder;
        const leftRecord = buildingMap?.get ? buildingMap.get(left) : null;
        const rightRecord = buildingMap?.get ? buildingMap.get(right) : null;
        const leftBoardOrder = Number(leftRecord?.board_group?.item_order ?? Number.MAX_SAFE_INTEGER);
        const rightBoardOrder = Number(rightRecord?.board_group?.item_order ?? Number.MAX_SAFE_INTEGER);
        if (leftBoardOrder !== rightBoardOrder) return leftBoardOrder - rightBoardOrder;
        return left.localeCompare(right);
      });
      return {
        key: template.key,
        labelKey: template.labelKey,
        filters: keys,
        items: keys.map((buildingKey) => ({ buildingKey })),
      };
    })
    .filter((group) => group.items.length > 0);
}

const resourceFilterByKey = new Map(resourceFilterGroups.flatMap((group) => (
  group.filters.map((filter) => [filter.key, filter])
)));

if (typeof getSiteManifest === "function") {
  for (const res of getSiteManifest().extraResources || []) {
    if (!res?.key) continue;
    if (res.icon) buildingIconFileByKey[res.key] = res.icon;
    const targetGroup = resourceFilterGroups.find((group) => group.key === (res.group || "mines"));
    if (targetGroup && !targetGroup.filters.some((filter) => filter.key === res.key)) {
      const filterObj = {
        key: res.key,
        label: res.label || res.key,
        labelEn: res.labelEn || res.label || res.key,
        resources: [res.key],
      };
      targetGroup.filters.push(filterObj);
      resourceFilterByKey.set(res.key, filterObj);
    }
  }
}

const companyKindOptions = [
  { key: "historical", label: "史实公司" },
  { key: "easter_egg", label: "彩蛋公司" },
  { key: "generic", label: "通用公司" },
];

const companyCategoryOptions = [
  { key: "capitalist_owned", label: "资本家完全控股", labelEn: "Capitalist Full Ownership", popIcon: "capitalists.webp" },
  { key: "bureaucrat_owned", label: "官僚部分控股", labelEn: "Partial Bureaucrat Ownership", popIcon: "bureaucrats.webp" },
  { key: "aristocrat_owned", label: "贵族部分控股", labelEn: "Partial Aristocratic Ownership", popIcon: "aristocrats.webp" },
  { key: "shopkeeper_owned", label: "店主部分控股", labelEn: "Partial Shopkeeper Ownership", popIcon: "shopkeepers.webp" },
  { key: "academic_owned", label: "学者部分控股", labelEn: "Partial Academic Ownership", popIcon: "academics.webp" },
];

const industryCharterOption = { key: "include", label: "包含产业特许" };

const companyPrestigeOptions = [
  { key: "none", label: "无名贵商品" },
  { key: "any", label: "有名贵商品" },
  { key: "generic_only", label: "仅通用名贵商品" },
  { key: "special_only", label: "仅特殊名贵商品" },
];

const companyDlcOptions = [
  { key: "base", label: "本体", title: "Victoria 3", icon: "v3.png" },
  { key: "dlc008", label: "Colossus of the South", title: "Colossus of the South", icon: "dlc008.png" },
  { key: "dlc010", label: "Sphere of Influence", title: "Sphere of Influence", icon: "dlc010.png" },
  { key: "dlc011", label: "Pivot of Empire", title: "Pivot of Empire", icon: "dlc011.png" },
  { key: "dlc013", label: "Charters of Commerce", title: "Charters of Commerce", icon: "dlc013.png" },
  { key: "dlc014", label: "National Awakening", title: "National Awakening", icon: "dlc014.png" },
  { key: "dlc016", label: "Iberian Twilight", title: "Iberian Twilight", icon: "dlc016.png" },
  { key: "dlc018", label: "The Great Wave", title: "The Great Wave", icon: "dlc018.png" },
  { key: "dlc019", label: "State and Revolution", title: "State and Revolution", icon: "dlc019.png" },
];

const prestigeGoodIconOverrides = new Map([
  ["prestige_good_fiskars_tools", "fiskars_tools.png"],
  ["prestige_good_maslosoyuz_butter", "maslosoyuz_butter.png"],
  ["prestige_good_sateen_clothes", "sateen_clothes.png"],
  ["prestige_good_sikorsky_aeroplanes", "sikorsky_aeroplanes.png"],
  ["prestige_good_brunn_type_engines", "brunn_type_engine_prestige.png"],
  ["prestige_good_havana_sugar", "generic_sugar_prestige.png"],
  ["prestige_good_kikkoman_soy_sauce", "kikkoman_soy_sauce.png"],
]);

const ideologyTypeOptions = [
  { key: "interestGroup", label: "利益集团", shortLabel: "利益集团", className: "tag-ideology" },
  { key: "character", label: "角色", shortLabel: "角色", className: "tag-tradition" },
  { key: "movement", label: "运动", shortLabel: "运动", className: "tag-special" },
];

const characterDlcOptions = [
  { key: "base", label: "本体", title: "Victoria 3", icon: "v3.png" },
  { key: "dlc003", label: "Voice of the People (Preorder)", title: "Voice of the People (Preorder)", icon: "dlc003.png" },
  { key: "dlc004", label: "Voice of the People", title: "Voice of the People", icon: "dlc004.png" },
  ...companyDlcOptions.filter((item) => item.key !== "base"),
];

const viewLabels = {
  home: "nav.home",
  country: "nav.country",
  culture: "nav.culture",
  region: "nav.region",
  company: "nav.company",
  ideology: "nav.ideology",
  religion: "nav.religion",
  "interest-group": "nav.interestGroup",
  party: "nav.party",
  law: "nav.law",
  lawAmendment: "board.law.tab.amendments",
  technology: "nav.technology",
  achievement: "nav.achievement",
  event: "nav.event",
  journal: "nav.journal",
  decision: "nav.decision",
  building: "nav.building",
  goods: "nav.goods",
  military: "nav.military",
  pop: "nav.popQualifications",
  character: "nav.character",
  changelog: "nav.changelog",
  news: "nav.news",
};

function viewLabel(view) {
  return t(viewLabels[view] || "nav.country");
}

const feedbackEmail = "vic3database@outlook.com";
const feedbackMailto = "mailto:vic3database@outlook.com?subject=Vic3database%20feature%20request";

const ideologyOccurrenceOptions = [
  { key: "default", label: "默认" },
  { key: "flavor", label: "风味" },
  { key: "technology", label: "科技" },
  { key: "journal", label: "日志" },
];

const ideologyLawGroupOrder = [
  "lawgroup_governance_principles",
  "lawgroup_distribution_of_power",
  "lawgroup_citizenship",
  "lawgroup_caste_hegemony",
  "lawgroup_edo_social_system",
  "lawgroup_church_and_state",
  "lawgroup_bureaucracy",
  "lawgroup_army_model",
  "lawgroup_navy_model",
  "lawgroup_internal_security",
  "lawgroup_economic_system",
  "lawgroup_trade_policy",
  "lawgroup_taxation",
  "lawgroup_land_reform",
  "lawgroup_colonization",
  "lawgroup_policing",
  "lawgroup_education_system",
  "lawgroup_health_system",
  "lawgroup_free_speech",
  "lawgroup_labor_rights",
  "lawgroup_childrens_rights",
  "lawgroup_rights_of_women",
  "lawgroup_welfare",
  "lawgroup_migration",
  "lawgroup_slavery",
  "lawgroup_labour_associations",
];

const ideologyLawGroupOrderMap = new Map(ideologyLawGroupOrder.map((key, index) => [key, index]));
const ideologyLawUnknownFilterGroup = { key: "uncategorized", label: "未分类" };

const ideologyLawFilterGroups = [
  {
    key: "power",
    label: "权力结构",
    lawGroups: [
      "lawgroup_governance_principles",
      "lawgroup_distribution_of_power",
      "lawgroup_citizenship",
      "lawgroup_caste_hegemony",
      "lawgroup_edo_social_system",
      "lawgroup_church_and_state",
      "lawgroup_bureaucracy",
      "lawgroup_army_model",
      "lawgroup_navy_model",
      "lawgroup_internal_security",
    ],
  },
  {
    key: "economy",
    label: "经济",
    lawGroups: [
      "lawgroup_economic_system",
      "lawgroup_trade_policy",
      "lawgroup_taxation",
      "lawgroup_land_reform",
      "lawgroup_colonization",
      "lawgroup_policing",
      "lawgroup_education_system",
      "lawgroup_health_system",
    ],
  },
  {
    key: "rights",
    label: "人权",
    lawGroups: [
      "lawgroup_free_speech",
      "lawgroup_labor_rights",
      "lawgroup_childrens_rights",
      "lawgroup_rights_of_women",
      "lawgroup_welfare",
      "lawgroup_migration",
      "lawgroup_slavery",
      "lawgroup_labour_associations",
    ],
  },
];

const ideologyLawFilterGroupByLawKey = new Map(ideologyLawFilterGroups.flatMap((group) => (
  group.lawGroups.map((lawKey) => [lawKey, group.key])
)));

const lawStanceLabels = {
  strongly_approve: "强烈支持",
  approve: "支持",
  neutral: "中立",
  disapprove: "反对",
  strongly_disapprove: "强烈反对",
};

const lawStanceDisplayOrder = ["strongly_approve", "approve", "neutral", "disapprove", "strongly_disapprove"];

const companyKindLabels = new Map(companyKindOptions.map((item) => [item.key, item.label]));
const companyPrestigeLabels = new Map([
  ...companyPrestigeOptions,
  { key: "generic_only", label: "通用名贵商品" },
  { key: "special_only", label: "特殊名贵商品" },
  { key: "mixed", label: "通用和特殊名贵商品" },
].map((item) => [item.key, item.label]));
const companyDlcLabels = new Map(companyDlcOptions.map((item) => [item.key, item.label]));
const ideologyTypeLabels = new Map(ideologyTypeOptions.map((item) => [item.key, item.label]));
const ideologyTypeShortLabels = new Map(ideologyTypeOptions.map((item) => [item.key, item.shortLabel]));
const ideologyTypeClassNames = new Map(ideologyTypeOptions.map((item) => [item.key, item.className]));
const ideologyTypeOrder = new Map(ideologyTypeOptions.map((item, index) => [item.key, index]));
let hasInitializedFilterSections = false;

const geographicRegionGroupOrder = ["natural", "history", "culture", "world", "economy", "pending", "old_strategic"];
const geographicRegionGroupLabels = new Map([
  ["old_strategic", "旧战略区域"],
  ["natural", "自然地理区域"],
  ["history", "历史地理区域"],
  ["culture", "文化地理区域"],
  ["world", "世界与大区"],
  ["economy", "经济地理区域"],
  ["pending", "暂置"],
]);

const els = {
  pageTitle: document.querySelector("#pageTitle"),
  metaLine: document.querySelector("#metaLine"),
  globalSearchButton: document.querySelector("#globalSearchButton"),
  languageMenuButton: document.querySelector("#languageMenuButton"),
  languageMenu: document.querySelector("#languageMenu"),
  globalSearchDialog: document.querySelector("#globalSearchDialog"),
  globalSearchDialogInput: document.querySelector("#globalSearchDialogInput"),
  globalSearchDialogResults: document.querySelector("#globalSearchDialogResults"),
  globalSearchDetailedToggle: document.querySelector("#globalSearchDetailedToggle"),
  globalSearchLegacyToggle: document.querySelector("#globalSearchLegacyToggle"),
  globalSearchCloseButton: document.querySelector("#globalSearchCloseButton"),
  settingsNavButton: document.querySelector("#settingsNavButton"),
  aboutNavButton: document.querySelector("#aboutNavButton"),
  backToTopButton: document.querySelector("#backToTopButton"),
  infoDialog: document.querySelector("#infoDialog"),
  infoDialogTitle: document.querySelector("#infoDialogTitle"),
  infoDialogBody: document.querySelector("#infoDialogBody"),
  infoDialogCloseButton: document.querySelector("#infoDialogCloseButton"),
  viewSelect: document.querySelector("#viewSelect"),
  librarySelect: document.querySelector("#librarySelect"),
  standaloneLibrarySelect: document.querySelector("#standaloneLibrarySelect"),
  resetButton: document.querySelector("#resetButton"),
  filterPanelTitle: document.querySelector("#filterPanelTitle"),
  countryViewButton: document.querySelector("#countryViewButton"),
  cultureViewButton: document.querySelector("#cultureViewButton"),
  regionViewButton: document.querySelector("#regionViewButton"),
  companyViewButton: document.querySelector("#companyViewButton"),
  ideologyViewButton: document.querySelector("#ideologyViewButton"),
  lawViewButton: document.querySelector("#lawViewButton"),
  searchInput: document.querySelector("#searchInput"),
  cultureIncorporationEntry: document.querySelector("#cultureIncorporationEntry"),
  stateStatisticsEntry: document.querySelector("#stateStatisticsEntry"),
  mobileCountryToolbar: document.querySelector("#mobileCountryToolbar"),
  mobileCountryFilterPanel: document.querySelector("#mobileCountryFilterPanel"),
  mobileCultureToolbar: document.querySelector("#mobileCultureToolbar"),
  mobileCultureFilterPanel: document.querySelector("#mobileCultureFilterPanel"),
  mobileLawFilterPanel: document.querySelector("#mobileLawFilterPanel"),
  cultureIncorporationPanel: document.querySelector("#cultureIncorporationPanel"),
  stateStatisticsPanel: document.querySelector("#stateStatisticsPanel"),
  companySolverFilterPanel: document.querySelector("#companySolverFilterPanel"),
  tierFilters: document.querySelector("#tierFilters"),
  countryTypeFilters: document.querySelector("#countryTypeFilters"),
  filteredCountryMapToggle: document.querySelector("#filteredCountryMapToggle"),
  strategicRegionFilterTitle: document.querySelector("#strategicRegionFilterTitle"),
  strategicRegionFilters: document.querySelector("#strategicRegionFilters"),
  geographicRegionFilters: document.querySelector("#geographicRegionFilters"),
  resourceFilterTitle: document.querySelector("#resourceFilterTitle"),
  industryCharterFilters: document.querySelector("#industryCharterFilters"),
  resourceFilters: document.querySelector("#resourceFilters"),
  stateTraitFilters: document.querySelector("#stateTraitFilters"),
  companyKindFilters: document.querySelector("#companyKindFilters"),
  companyCategoryFilters: document.querySelector("#companyCategoryFilters"),
  companyConditionFilters: document.querySelector("#companyConditionFilters"),
  companyFilterCollapseButton: document.querySelector("#companyFilterCollapseButton"),
  companyViewModeSwitch: document.querySelector("#companyViewModeSwitch"),
  companyPrestigeFilters: document.querySelector("#companyPrestigeFilters"),
  companyDlcFilters: document.querySelector("#companyDlcFilters"),
  ideologyTypeFilters: document.querySelector("#ideologyTypeFilters"),
  ideologyGroupFilters: document.querySelector("#ideologyGroupFilters"),
  ideologyOccurrenceFilters: document.querySelector("#ideologyOccurrenceFilters"),
  ideologyLawGroupFilters: document.querySelector("#ideologyLawGroupFilters"),
  lawGroupFilters: document.querySelector("#lawGroupFilters"),
  lawAmendmentFeatureFilters: document.querySelector("#lawAmendmentFeatureFilters"),
  eventTypeFilters: document.querySelector("#eventTypeFilters"),
  eventFlavorFilters: document.querySelector("#eventFlavorFilters"),
  journalFilters: document.querySelector("#journalFilters"),
  journalSearchInput: document.querySelector("#journalSearchInput"),
  journalResetButton: document.querySelector("#journalResetButton"),
  journalSourceFilters: document.querySelector("#journalSourceFilters"),
  journalChangeFilters: document.querySelector("#journalChangeFilters"),
  journalGroupNav: document.querySelector("#journalGroupNav"),
  decisionFilters: document.querySelector("#decisionFilters"),
  decisionSearchInput: document.querySelector("#decisionSearchInput"),
  decisionResetButton: document.querySelector("#decisionResetButton"),
  decisionSourceFilters: document.querySelector("#decisionSourceFilters"),
  decisionGroupNav: document.querySelector("#decisionGroupNav"),
  eventFilters: document.querySelector("#eventFilters"),
  eventSearchInput: document.querySelector("#eventSearchInput"),
  eventResetButton: document.querySelector("#eventResetButton"),
  eventCoverage: document.querySelector("#eventCoverage"),
  eventChangeFilters: document.querySelector("#eventChangeFilters"),
  eventGroupNav: document.querySelector("#eventGroupNav"),
  characterFilters: document.querySelector("#characterFilters"),
  commonLawIdeologyFilter: document.querySelector("#commonLawIdeologyFilter"),
  victorianCenturyChangeFilterSection: document.querySelector("#victorianCenturyChangeFilterSection"),
  victorianCenturyAddedFilter: document.querySelector("#victorianCenturyAddedFilter"),
  victorianCenturyAdjustedFilter: document.querySelector("#victorianCenturyAdjustedFilter"),
  companyRecentUpdateFilterSection: document.querySelector("#companyRecentUpdateFilterSection"),
  companyRecentUpdateFilters: document.querySelector("#companyRecentUpdateFilters"),
  heritageGroupFilters: document.querySelector("#heritageGroupFilters"),
  heritageFilters: document.querySelector("#heritageFilters"),
  languageGroupFilters: document.querySelector("#languageGroupFilters"),
  languageFilters: document.querySelector("#languageFilters"),
  traditionFilters: document.querySelector("#traditionFilters"),
  sortSelect: document.querySelector("#sortSelect"),
  resultCount: document.querySelector("#resultCount"),
  activeHint: document.querySelector("#activeHint"),
  homeWelcome: document.querySelector("#homeWelcome"),
  homeGuideButton: document.querySelector("#homeGuideButton"),
  mapPanel: document.querySelector("#mapPanel"),
  mapModeSelect: document.querySelector("#mapModeSelect"),
  mapSubjectSelect: document.querySelector("#mapSubjectSelect"),
  mapFitWidthButton: document.querySelector("#mapFitWidthButton"),
  mapExportButton: document.querySelector("#mapExportButton"),
  mapFullscreenButton: document.querySelector("#mapFullscreenButton"),
  mapCollapseButton: document.querySelector("#mapCollapseButton"),
  countryIncorporationMapButton: document.querySelector("#countryIncorporationMapButton"),
  mapCountryContext: document.querySelector("#mapCountryContext"),
  mapCultureContext: document.querySelector("#mapCultureContext"),
  mapResourceContext: document.querySelector("#mapResourceContext"),
  terrainMapViewButton: document.querySelector("#terrainMapViewButton"),
  mapiViewButton: document.querySelector("#mapiViewButton"),
  terrainMapLegend: document.querySelector("#terrainMapLegend"),
  mapiMapLegend: document.querySelector("#mapiMapLegend"),
  resourceMapLegend: document.querySelector("#resourceMapLegend"),
  subsistenceBuildingMapLegend: document.querySelector("#subsistenceBuildingMapLegend"),
  countryIncorporationMapLegend: document.querySelector("#countryIncorporationMapLegend"),
  mapViewport: document.querySelector("#mapViewport"),
  mapCanvas: document.querySelector("#mapCanvas"),
  mapTooltip: document.querySelector("#mapTooltip"),
  leftPanelToggle: document.querySelector("#leftPanelToggle"),
  bottomPanelToggle: document.querySelector("#bottomPanelToggle"),
  companySolverEntry: document.querySelector("#companySolverEntry"),
  companyComposerEntry: document.querySelector("#companyComposerEntry"),
  companyToolbar: document.querySelector("#companyToolbar"),
  lawBoardSubnav: document.querySelector("#lawBoardSubnav"),
  boardSubnav: document.querySelector("#boardSubnav"),
  characterSubbar: document.querySelector("#characterSubbar"),
  characterViewModeSwitch: document.querySelector("#characterViewModeSwitch"),
  namePoolResultSearch: document.querySelector("#namePoolResultSearch"),
  namePoolSearchInput: document.querySelector("#namePoolSearchInput"),
  namePoolClearSearch: document.querySelector("#namePoolClearSearch"),
  companySolverDetailPane: document.querySelector("#companySolverDetailPane"),
  countryList: document.querySelector("#countryList"),
  detail: document.querySelector("#detail"),
  conceptTooltip: document.querySelector("#conceptTooltip"),
};
